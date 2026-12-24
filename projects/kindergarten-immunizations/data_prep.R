# ==============================================================================
# data_prep.R
# Fetches, verifies, and standardizes Oregon Health Authority (OHA) Oregon
# Immunization Program kindergarten vaccination & non-medical exemption data
# (2019-20 through 2025-26 school years) across all 36 Oregon counties.
#
# Source: OHA Tableau Public workbook "OregonSchoolImmunizationandExemptionRates"
#   - View 1: Kimmunizations (vaccine by year, census_imm, Map-complete)
#   - View 2: Kexemptions-any (NME by year, 2022 nme rates, Map_nme-any)
#
# Usage:
#   Rscript data_prep.R           # uses raw/ RDS cache if present
#   FORCE_REFRESH=1 Rscript data_prep.R
# ==============================================================================

suppressPackageStartupMessages({
  library(httr)
  library(jsonlite)
  library(dplyr)
  library(tidyr)
  library(readr)
  library(stringr)
})

dir.create("raw", showWarnings = FALSE, recursive = TRUE)
force_refresh <- identical(Sys.getenv("FORCE_REFRESH"), "1")

# ------------------------------------------------------------------------------
# 1. Oregon 36-County FIPS Spine & OHA LPHA Mapping
# ------------------------------------------------------------------------------
# OHA reports 35 Local Public Health Authorities (LPHAs) for Oregon's 36
# counties: 34 single-county agencies + "North Central (NCPHD)" covering Wasco
# (41065) and Sherman (41055). Note: "HoodRiver" has no space in OHA's raw
# Agency Name (group) field.

or_counties <- tibble::tribble(
  ~fips,   ~county_name,  ~lpha_raw,
  "41001", "Baker",       "Baker",
  "41003", "Benton",      "Benton",
  "41005", "Clackamas",   "Clackamas",
  "41007", "Clatsop",     "Clatsop",
  "41009", "Columbia",    "Columbia",
  "41011", "Coos",        "Coos",
  "41013", "Crook",       "Crook",
  "41015", "Curry",       "Curry",
  "41017", "Deschutes",   "Deschutes",
  "41019", "Douglas",     "Douglas",
  "41021", "Gilliam",     "Gilliam",
  "41023", "Grant",       "Grant",
  "41025", "Harney",      "Harney",
  "41027", "Hood River",  "HoodRiver",
  "41029", "Jackson",     "Jackson",
  "41031", "Jefferson",   "Jefferson",
  "41033", "Josephine",   "Josephine",
  "41035", "Klamath",     "Klamath",
  "41037", "Lake",        "Lake",
  "41039", "Lane",        "Lane",
  "41041", "Lincoln",     "Lincoln",
  "41043", "Linn",        "Linn",
  "41045", "Malheur",     "Malheur",
  "41047", "Marion",      "Marion",
  "41049", "Morrow",      "Morrow",
  "41051", "Multnomah",   "Multnomah",
  "41053", "Polk",        "Polk",
  "41055", "Sherman",     "North Central (NCPHD)",
  "41057", "Tillamook",   "Tillamook",
  "41059", "Umatilla",    "Umatilla",
  "41061", "Union",       "Union",
  "41063", "Wallowa",     "Wallowa",
  "41065", "Wasco",       "North Central (NCPHD)",
  "41067", "Washington",  "Washington",
  "41069", "Wheeler",     "Wheeler",
  "41071", "Yamhill",     "Yamhill"
) |>
  mutate(
    lpha_name        = if_else(lpha_raw == "HoodRiver", "Hood River", lpha_raw),
    is_combined_lpha = lpha_raw == "North Central (NCPHD)"
  )

lpha_list <- unique(or_counties$lpha_raw)
stopifnot(nrow(or_counties) == 36L, length(lpha_list) == 35L)

# ------------------------------------------------------------------------------
# 2. Tableau Public VizQL Session & Decoding Helpers
# ------------------------------------------------------------------------------

build_lookup <- function(data_segments) {
  seg_keys <- names(data_segments)
  ord <- order(as.integer(seg_keys))
  pools <- list(integer = integer(0), real = numeric(0), cstring = character(0))
  for (k in seg_keys[ord]) {
    cols <- data_segments[[k]]$dataColumns
    for (col in cols) {
      dt <- col$dataType
      vals <- unlist(col$dataValues)
      if (dt == "integer") {
        pools$integer <- c(pools$integer, as.integer(vals))
      } else if (dt == "real") {
        pools$real <- c(pools$real, as.numeric(vals))
      } else if (dt == "cstring") {
        pools$cstring <- c(pools$cstring, as.character(vals))
      }
    }
  }
  pools
}

resolve_idx <- function(idx_vec, dtype, pools) {
  idx <- as.integer(unlist(idx_vec))
  out <- character(length(idx))
  for (k in seq_along(idx)) {
    v <- idx[k]
    if (is.na(v)) {
      out[k] <- NA_character_
    } else if (v < 0) {
      out[k] <- pools$cstring[abs(v)]
    } else {
      out[k] <- as.character(pools[[dtype]][v + 1L])
    }
  }
  out
}

extract_sheet <- function(pane, pools) {
  if (is.null(pane) || length(pane$paneColumnsList) == 0L) return(NULL)
  cols <- pane$vizDataColumns
  res  <- list()
  for (i in seq_along(cols)) {
    c   <- cols[[i]]
    cap <- c$fieldCaption
    if (is.null(cap) || !nzchar(cap)) next
    if (length(c$columnIndices) == 0L) next
    pi <- if (length(c$paneIndices) > 0L) as.integer(c$paneIndices[[1]]) + 1L else 1L
    if (pi < 1L || pi > length(pane$paneColumnsList)) next
    pcl <- pane$paneColumnsList[[pi]]$vizPaneColumns
    ci  <- as.integer(c$columnIndices[[1]]) + 1L
    if (ci < 1L || ci > length(pcl)) next
    vp <- pcl[[ci]]
    dt <- c$dataType
    if (length(vp$valueIndices) > 0L) {
      res[[paste0(cap, "_val")]] <- resolve_idx(vp$valueIndices, dt, pools)
    }
    if (length(vp$aliasIndices) > 0L) {
      res[[paste0(cap, "_alias")]] <- resolve_idx(vp$aliasIndices, dt, pools)
    }
  }
  if (length(res) == 0L) return(NULL)
  as.data.frame(res, stringsAsFactors = FALSE, check.names = FALSE)
}

start_tableau_session <- function(view) {
  h  <- handle("https://public.tableau.com")
  u1 <- paste0(
    "https://public.tableau.com/vizql/w/OregonSchoolImmunizationandExemptionRates/v/",
    view, "/startSession/viewing"
  )
  r1 <- POST(url = u1, handle = h, body = list(render = "false"), encode = "form")
  stop_for_status(r1)
  j1  <- fromJSON(content(r1, "text", encoding = "UTF-8"), simplifyVector = FALSE)
  sid <- j1$sessionid
  gsh <- headers(r1)[["global-session-header"]]

  u2 <- paste0("https://public.tableau.com", j1$vizql_root, "/bootstrapSession/sessions/", sid)
  r2 <- POST(
    url = u2, handle = h,
    add_headers("global-session-header" = gsh, "X-Tsi-Active-Tab" = j1$sheetId),
    body = list(sheet_id = URLdecode(j1$sheetId), showParams = "{}"),
    encode = "form"
  )
  stop_for_status(r2)

  txt <- rawToChar(content(r2, "raw"))
  Encoding(txt) <- "UTF-8"
  m1   <- regexpr(";", txt, fixed = TRUE)[1]
  len1 <- as.integer(substr(txt, 1, m1 - 1))
  rest <- substr(txt, m1 + len1 + 1, nchar(txt))
  m2   <- regexpr(";", rest, fixed = TRUE)[1]
  len2 <- as.integer(substr(rest, 1, m2 - 1))
  j2   <- fromJSON(substr(rest, m2 + 1, m2 + len2), simplifyVector = FALSE)

  pres     <- j2$secondaryInfo$presModelMap
  all_segs <- pres$dataDictionary$presModelHolder$genDataDictionaryPresModel$dataSegments
  vd       <- pres$vizData$presModelHolder$genPresModelMapPresModel$presModelMap

  list(
    handle     = h,
    sid        = sid,
    gsh        = gsh,
    vizql_root = j1$vizql_root,
    sheetId    = j1$sheetId,
    all_segs   = all_segs,
    vd         = vd
  )
}

filter_tableau_agency <- function(sess, agency, visual_json, target_sheets, min_cols = 4L) {
  u3 <- paste0("https://public.tableau.com", sess$vizql_root, "/sessions/", sess$sid, "/commands/tabdoc/categorical-filter")
  r3 <- POST(
    url = u3, handle = sess$handle,
    add_headers("global-session-header" = sess$gsh, "X-Tsi-Active-Tab" = sess$sheetId),
    body = list(
      visualIdPresModel = visual_json,
      globalFieldName   = "[federated.114e0190mk51kt1d5kyhi1kgt777].[Agency Name (group)]",
      membershipTarget  = "filter",
      filterUpdateType  = "filter-replace",
      filterValues      = toJSON(agency)
    ),
    encode = "form"
  )
  stop_for_status(r3)
  j3 <- fromJSON(content(r3, "text", encoding = "UTF-8"), simplifyVector = FALSE)

  new_segs <- j3$vqlCmdResponse$layoutStatus$applicationPresModel$dataDictionary$dataSegments
  if ("0" %in% names(new_segs) && length(new_segs) > 1L) {
    sess$all_segs <- new_segs
  } else {
    for (sk in names(new_segs)) {
      sess$all_segs[[sk]] <- new_segs[[sk]]
    }
  }
  pools <- build_lookup(sess$all_segs)
  zones <- j3$vqlCmdResponse$layoutStatus$applicationPresModel$workbookPresModel$dashboardPresModel$zones

  sheets <- list()
  for (zn in names(zones)) {
    z  <- zones[[zn]]
    ws <- z$worksheet
    if (is.null(ws) || !(ws %in% target_sheets)) next
    pane <- z$presModelHolder$visual$vizData$paneColumnsData
    if (!is.null(pane) && length(pane$vizDataColumns) >= min_cols) {
      df <- extract_sheet(pane, pools)
      if (!is.null(df) && nrow(df) > 0L) sheets[[ws]] <- df
    }
  }
  list(sess = sess, sheets = sheets)
}

# ------------------------------------------------------------------------------
# 3. Fetch & Cache Raw OHA Tables
# ------------------------------------------------------------------------------
kimm_rds <- "raw/oha_kimm_raw.rds"
kex_rds  <- "raw/oha_kex_raw.rds"
map_rds  <- "raw/oha_map_checks_raw.rds"

if (force_refresh || !file.exists(kimm_rds) || !file.exists(kex_rds) || !file.exists(map_rds)) {
  message("Fetching OHA Kindergarten Immunization & Exemption data from Tableau Public...")

  # --- View 1: Kimmunizations ---
  s_imm <- start_tableau_session("Kimmunizations")
  pools_imm0 <- build_lookup(s_imm$all_segs)

  or_vby <- extract_sheet(
    s_imm$vd[["vaccine by year"]]$presModelHolder$genVizDataPresModel$paneColumnsData,
    pools_imm0
  ) |> mutate(lpha_raw = "Oregon")

  or_cen <- extract_sheet(
    s_imm$vd[["census_imm"]]$presModelHolder$genVizDataPresModel$paneColumnsData,
    pools_imm0
  ) |> mutate(lpha_raw = "Oregon")

  map_complete <- extract_sheet(
    s_imm$vd[["Map-complete"]]$presModelHolder$genVizDataPresModel$paneColumnsData,
    pools_imm0
  )

  vby_list <- list(Oregon = or_vby)
  cen_list <- list(Oregon = or_cen)
  vis_imm  <- '{"worksheet":"single-year vax rate (2)","dashboard":"K immunizations"}'

  for (ag in lpha_list) {
    res <- filter_tableau_agency(s_imm, ag, vis_imm, target_sheets = c("vaccine by year", "census_imm"), min_cols = 4L)
    s_imm <- res$sess
    vby_list[[ag]] <- res$sheets[["vaccine by year"]] |> mutate(lpha_raw = ag)
    cen_list[[ag]] <- res$sheets[["census_imm"]] |> mutate(lpha_raw = ag)
  }

  kimm_raw <- list(
    vby = bind_rows(vby_list),
    cen = bind_rows(cen_list)
  )
  saveRDS(kimm_raw, kimm_rds)

  # --- View 2: Kexemptions-any ---
  s_ex <- start_tableau_session("Kexemptions-any")
  pools_ex0 <- build_lookup(s_ex$all_segs)

  or_nby <- extract_sheet(
    s_ex$vd[["NME by year"]]$presModelHolder$genVizDataPresModel$paneColumnsData,
    pools_ex0
  ) |> mutate(lpha_raw = "Oregon")

  or_2026_ex <- extract_sheet(
    s_ex$vd[["2022 nme rates"]]$presModelHolder$genVizDataPresModel$paneColumnsData,
    pools_ex0
  ) |> mutate(lpha_raw = "Oregon")

  map_nme <- extract_sheet(
    s_ex$vd[["Map_nme-any"]]$presModelHolder$genVizDataPresModel$paneColumnsData,
    pools_ex0
  )

  nby_list  <- list(Oregon = or_nby)
  ex26_list <- list(Oregon = or_2026_ex)
  vis_ex    <- '{"worksheet":"2022 nme rates","dashboard":"K exemptions-any"}'

  for (ag in lpha_list) {
    res <- filter_tableau_agency(s_ex, ag, vis_ex, target_sheets = c("NME by year", "2022 nme rates"), min_cols = 3L)
    s_ex <- res$sess
    nby_list[[ag]]  <- res$sheets[["NME by year"]] |> mutate(lpha_raw = ag)
    ex26_list[[ag]] <- res$sheets[["2022 nme rates"]] |> mutate(lpha_raw = ag)
  }

  kex_raw <- list(
    nby  = bind_rows(nby_list),
    ex26 = bind_rows(ex26_list)
  )
  saveRDS(kex_raw, kex_rds)

  map_checks <- list(
    map_complete = map_complete,
    map_nme      = map_nme
  )
  saveRDS(map_checks, map_rds)
  message("Saved raw RDS caches under raw/.")
} else {
  message("Using cached raw RDS files in raw/ (set FORCE_REFRESH=1 to re-fetch).")
  kimm_raw   <- readRDS(kimm_rds)
  kex_raw    <- readRDS(kex_rds)
  map_checks <- readRDS(map_rds)
}

# ------------------------------------------------------------------------------
# 4. Reshape, Standardize & Cross-Check
# ------------------------------------------------------------------------------

# 4a. Coverage ("vaccine by year")
imm_map <- c(
  "Complete"    = "complete_pct",
  "DTaP"        = "dtap_pct",
  "MMR1"        = "mmr1_pct",
  "MMR2"        = "mmr2_pct",
  "Varicella"   = "varicella_pct",
  "Polio"       = "polio_pct",
  "Hepatitis B" = "hepb_pct",
  "Hepatitis A" = "hepa_pct"
)

imm_clean <- kimm_raw$vby |>
  transmute(
    lpha_raw        = lpha_raw,
    school_year_end = as.integer(Year_val),
    measure         = imm_map[`Measure Names_alias`],
    value           = suppressWarnings(as.numeric(`Measure Values_val`))
  ) |>
  filter(!is.na(measure), school_year_end %in% 2020:2026) |>
  distinct(lpha_raw, school_year_end, measure, .keep_all = TRUE) |>
  pivot_wider(names_from = measure, values_from = value)

# 4b. Non-Medical Exemptions ("NME by year")
nme_map <- c(
  "NME for any"   = "nme_any_pct",
  "NME for all"   = "nme_all_pct",
  "DTaP NME"      = "nme_dtap_pct",
  "MMR1 NME"      = "nme_mmr1_pct",
  "MMR2 NME"      = "nme_mmr2_pct",
  "Varicella NME" = "nme_varicella_pct",
  "Polio NME"     = "nme_polio_pct",
  "HepB NME"      = "nme_hepb_pct",
  "HepA NME"      = "nme_hepa_pct"
)

ex_clean <- kex_raw$nby |>
  transmute(
    lpha_raw        = lpha_raw,
    school_year_end = as.integer(Year_val),
    measure         = nme_map[`Measure Names_alias`],
    value           = suppressWarnings(as.numeric(`Measure Values_val`))
  ) |>
  filter(!is.na(measure), school_year_end %in% 2020:2026) |>
  distinct(lpha_raw, school_year_end, measure, .keep_all = TRUE) |>
  pivot_wider(names_from = measure, values_from = value)

# 4c. 2025-26 Medical Exemption ("2022 nme rates" -> ME)
me_2026 <- kex_raw$ex26 |>
  filter(`Measure Names_alias` == "ME") |>
  transmute(
    lpha_raw        = lpha_raw,
    school_year_end = 2026L,
    me_pct_2026     = suppressWarnings(as.numeric(`Measure Values_val`))
  ) |>
  distinct(lpha_raw, school_year_end, .keep_all = TRUE)

# 4d. 2025-26 Census & Kindergarten Enrollment ("census_imm")
parse_num <- function(x) suppressWarnings(as.numeric(gsub(",", "", x)))

cen_clean <- kimm_raw$cen |>
  transmute(
    lpha_raw = lpha_raw,
    metric   = case_when(
      `Measure Names_alias` == "Total Population (PSU)"                 ~ "total_pop_psu",
      `Measure Names_alias` == "<5-year-olds (PSU)"                     ~ "under5_pop_psu",
      `Measure Names_alias` == "Kindergarten site enrollment"           ~ "enrollment_2026",
      `Measure Names_alias` == "Number of sites serving kindergartners" ~ "n_sites_2026",
      TRUE ~ NA_character_
    ),
    val = parse_num(`Measure Values_alias`)
  ) |>
  filter(!is.na(metric)) |>
  distinct(lpha_raw, metric, .keep_all = TRUE) |>
  pivot_wider(names_from = metric, values_from = val) |>
  mutate(
    enrollment_2026 = as.integer(round(enrollment_2026)),
    n_sites_2026    = as.integer(round(n_sites_2026)),
    total_pop_psu   = as.integer(round(total_pop_psu)),
    under5_pop_psu  = as.integer(round(under5_pop_psu))
  )

# 4e. Strict Cross-Checks against Map-complete, Map_nme-any, ex26, & PSU totals (2026)
mc_chk <- map_checks$map_complete |>
  transmute(
    lpha_raw      = `Agency Name (group)_alias`,
    map_complete  = as.numeric(`SUM(all_pct)_alias`)
  ) |>
  inner_join(
    imm_clean |> filter(school_year_end == 2026L, lpha_raw != "Oregon") |> select(lpha_raw, complete_pct),
    by = "lpha_raw"
  )
stopifnot(nrow(mc_chk) == 35L)
max_diff_comp <- max(abs(mc_chk$map_complete - mc_chk$complete_pct))
stopifnot(max_diff_comp < 1e-9)

mn_chk <- map_checks$map_nme |>
  transmute(
    lpha_raw = `Agency Name (group)_alias`,
    map_nme  = as.numeric(`SUM(nme_exemption_pct)_alias`)
  ) |>
  inner_join(
    ex_clean |> filter(school_year_end == 2026L, lpha_raw != "Oregon") |> select(lpha_raw, nme_any_pct),
    by = "lpha_raw"
  )
stopifnot(nrow(mn_chk) == 35L)
max_diff_nme <- max(abs(mn_chk$map_nme - mn_chk$nme_any_pct))
stopifnot(max_diff_nme < 1e-9)

# Confirm OHA's legacy-named "2022 nme rates" sheet actually holds 2025-26 data
ex26_chk <- kex_raw$ex26 |>
  filter(`Measure Names_alias` == "NME for any") |>
  transmute(lpha_raw, ex26_nme_any = suppressWarnings(as.numeric(`Measure Values_val`))) |>
  inner_join(
    ex_clean |> filter(school_year_end == 2026L) |> select(lpha_raw, nme_any_pct),
    by = "lpha_raw"
  )
stopifnot(nrow(ex26_chk) == 36L)
max_diff_ex26 <- max(abs(ex26_chk$ex26_nme_any - ex26_chk$nme_any_pct))
stopifnot(max_diff_ex26 < 1e-9)

# Reconciliation: PSU population sums exactly across 35 LPHAs; enrollment/site delta
# reflects online schools (included in Oregon statewide totals but not county LPHAs since 2015)
or_enroll_2026  <- cen_clean$enrollment_2026[cen_clean$lpha_raw == "Oregon"]
lpha_enroll_sum <- sum(cen_clean$enrollment_2026[cen_clean$lpha_raw != "Oregon"])
or_sites_2026   <- cen_clean$n_sites_2026[cen_clean$lpha_raw == "Oregon"]
lpha_sites_sum  <- sum(cen_clean$n_sites_2026[cen_clean$lpha_raw != "Oregon"])
or_pop_psu      <- cen_clean$total_pop_psu[cen_clean$lpha_raw == "Oregon"]
lpha_pop_sum    <- sum(cen_clean$total_pop_psu[cen_clean$lpha_raw != "Oregon"])
stopifnot(or_pop_psu == lpha_pop_sum)
message(sprintf(
  "Cross-checks PASSED: max |Complete diff| = %.2e, max |NME diff| = %.2e, max |ex26 diff| = %.2e, PSU pop diff = 0, Online/statewide-only delta = %d students across %d sites (Oregon=%d vs 35-LPHA sum=%d)",
  max_diff_comp, max_diff_nme, max_diff_ex26,
  or_enroll_2026 - lpha_enroll_sum, or_sites_2026 - lpha_sites_sum,
  or_enroll_2026, lpha_enroll_sum
))

# ------------------------------------------------------------------------------
# 5. Build Clean Statewide & 36-County Tables (2019-20 through 2025-26)
# ------------------------------------------------------------------------------
yr_label <- function(y) sprintf("%d-%02d", y - 1L, y %% 100L)

# 5a. Statewide annual table (7 rows)
statewide_annual <- tibble(school_year_end = 2020:2026) |>
  mutate(school_year = yr_label(school_year_end), lpha_raw = "Oregon") |>
  left_join(imm_clean, by = c("lpha_raw", "school_year_end")) |>
  left_join(ex_clean,  by = c("lpha_raw", "school_year_end")) |>
  left_join(me_2026,   by = c("lpha_raw", "school_year_end")) |>
  left_join(
    cen_clean |> filter(lpha_raw == "Oregon") |> mutate(school_year_end = 2026L),
    by = c("lpha_raw", "school_year_end")
  ) |>
  mutate(
    non_nme_gap_pct = pmax(0, 1 - complete_pct - nme_any_pct)
  ) |>
  select(
    school_year, school_year_end,
    complete_pct, dtap_pct, mmr1_pct, mmr2_pct, varicella_pct, polio_pct, hepb_pct, hepa_pct,
    nme_any_pct, nme_all_pct, nme_dtap_pct, nme_mmr1_pct, nme_mmr2_pct,
    nme_varicella_pct, nme_polio_pct, nme_hepb_pct, nme_hepa_pct,
    me_pct_2026, non_nme_gap_pct,
    enrollment_2026, n_sites_2026, total_pop_psu, under5_pop_psu
  ) |>
  arrange(school_year_end)

# 5b. County annual table (36 counties x 7 years = 252 rows, explicit suppressed & historical NCPHD flags)
county_annual <- tidyr::crossing(
  or_counties,
  school_year_end = 2020:2026
) |>
  mutate(school_year = yr_label(school_year_end)) |>
  left_join(imm_clean, by = c("lpha_raw", "school_year_end")) |>
  left_join(ex_clean,  by = c("lpha_raw", "school_year_end")) |>
  left_join(me_2026,   by = c("lpha_raw", "school_year_end")) |>
  mutate(
    suppressed_flag       = is.na(complete_pct) | is.na(nme_any_pct),
    historical_ncphd_flag = (county_name == "Gilliam" & school_year_end <= 2022L),
    non_nme_gap_pct       = if_else(suppressed_flag, NA_real_, pmax(0, 1 - complete_pct - nme_any_pct))
  ) |>
  select(
    fips, county_name, lpha_name, is_combined_lpha, historical_ncphd_flag,
    school_year, school_year_end, suppressed_flag,
    complete_pct, dtap_pct, mmr1_pct, mmr2_pct, varicella_pct, polio_pct, hepb_pct, hepa_pct,
    nme_any_pct, nme_all_pct, nme_dtap_pct, nme_mmr1_pct, nme_mmr2_pct,
    nme_varicella_pct, nme_polio_pct, nme_hepb_pct, nme_hepa_pct,
    me_pct_2026, non_nme_gap_pct
  ) |>
  arrange(fips, school_year_end)

stopifnot(nrow(county_annual) == 36L * 7L)
stopifnot(all(!is.na(county_annual$fips)), length(unique(county_annual$fips)) == 36L)

# 5c. County 2025-26 snapshot with 6-year shifts (2019-20 -> 2025-26) & ranks
c2020 <- county_annual |>
  filter(school_year_end == 2020L) |>
  select(
    fips,
    nme_any_2020  = nme_any_pct,
    mmr2_2020     = mmr2_pct,
    complete_2020 = complete_pct
  )

county_2026 <- county_annual |>
  filter(school_year_end == 2026L) |>
  left_join(or_counties |> select(fips, lpha_raw), by = "fips") |>
  left_join(cen_clean, by = "lpha_raw") |>
  left_join(c2020, by = "fips") |>
  mutate(
    me_pct                    = me_pct_2026,
    county_tier               = case_when(
      total_pop_psu >= 250000 ~ "Metro (>250k)",
      total_pop_psu >= 50000  ~ "Mid-size (50k-250k)",
      TRUE                    ~ "Rural (<50k)"
    ),
    small_cohort_flag         = enrollment_2026 < 50L,
    est_exempt_2026           = round(enrollment_2026 * nme_any_pct),
    est_unvax_mmr2_2026       = round(enrollment_2026 * (1 - mmr2_pct)),
    est_incomplete_other_2026 = round(enrollment_2026 * non_nme_gap_pct),
    mmr2_above_95             = mmr2_pct >= 0.95,
    mmr2_gap_to_95_pp         = (mmr2_pct - 0.95) * 100,
    nme_change_2020_2026_pp   = (nme_any_pct - nme_any_2020) * 100,
    mmr2_change_2020_2026_pp  = (mmr2_pct - mmr2_2020) * 100,
    complete_change_2020_2026_pp = (complete_pct - complete_2020) * 100,
    rank_nme_high             = min_rank(desc(nme_any_pct)),
    rank_mmr2_low             = min_rank(mmr2_pct),
    rank_complete_low         = min_rank(complete_pct)
  ) |>
  select(
    fips, county_name, lpha_name, is_combined_lpha, county_tier,
    enrollment_2026, n_sites_2026, total_pop_psu, under5_pop_psu, small_cohort_flag,
    complete_pct, dtap_pct, mmr1_pct, mmr2_pct, varicella_pct, polio_pct, hepb_pct, hepa_pct,
    nme_any_pct, nme_all_pct, nme_dtap_pct, nme_mmr1_pct, nme_mmr2_pct,
    nme_varicella_pct, nme_polio_pct, nme_hepb_pct, nme_hepa_pct,
    me_pct, non_nme_gap_pct,
    est_exempt_2026, est_unvax_mmr2_2026, est_incomplete_other_2026,
    mmr2_above_95, mmr2_gap_to_95_pp,
    nme_any_2020, nme_change_2020_2026_pp,
    mmr2_2020, mmr2_change_2020_2026_pp,
    complete_2020, complete_change_2020_2026_pp,
    rank_nme_high, rank_mmr2_low, rank_complete_low
  ) |>
  arrange(fips)

stopifnot(nrow(county_2026) == 36L)
stopifnot(!any(is.na(county_2026$mmr2_pct)), !any(is.na(county_2026$nme_any_pct)))

write_csv(statewide_annual, "oha_kindergarten_statewide_annual.csv")
write_csv(county_annual,    "oha_kindergarten_county_annual.csv")
write_csv(county_2026,      "oha_kindergarten_county_2026.csv")

message("Wrote clean CSVs:")
message("  - oha_kindergarten_statewide_annual.csv (", nrow(statewide_annual), " rows)")
message("  - oha_kindergarten_county_annual.csv (", nrow(county_annual), " rows)")
message("  - oha_kindergarten_county_2026.csv (", nrow(county_2026), " rows)")
