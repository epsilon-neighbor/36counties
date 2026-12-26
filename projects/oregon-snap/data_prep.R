# ==============================================================================
# data_prep.R
# Cleans, reconciles, joins, and audits all SNAP datasets for:
#   Oregon SNAP Participation and Food Benefits Across Oregon's 36 Counties
#
# All derived metrics, rates, ranks, percent changes, and data-quality flags
# are computed strictly in R on Oregon's canonical 36-county FIPS spine
# (41001-41071). Every rate keeps numerator and denominator strictly within
# source-compatible definitions (no cross-dividing administrative SNAP counts
# by ACS SNAP survey totals).
#
# Outputs written to projects/oregon-snap/:
#   1. oregon_snap_county.csv                (36 rows - clean SNAP-only master table)
#   2. oregon_snap_county_history.csv        (36 counties x SAIPE 2019-24 + ODHS 2025-26)
#   3. oregon_snap_statewide_fns_monthly.csv (Oregon statewide FNS monthly FY19-FY26)
#   4. snap_audit.rds                        (Audit objects for build_data_bundle.R)
# ==============================================================================

suppressPackageStartupMessages({
  library(tidyverse)
  library(readxl)
  library(jsonlite)
  library(scales)
})

get_project_dir <- function() {
  if (file.exists("data_prep.R")) return(getwd())
  if (dir.exists("projects/oregon-snap")) return(normalizePath("projects/oregon-snap"))
  stop("Run from repo root or projects/oregon-snap/")
}

draft_dir <- get_project_dir()
raw_dir   <- file.path(draft_dir, "raw")

message("=== Oregon SNAP Participation: data_prep.R ===")

# ==============================================================================
# 1. CANONICAL 36-COUNTY OREGON SPINE + OMB PEER TIERS
# ==============================================================================
spine_base <- tribble(
  ~fips,   ~county_name, ~region,
  "41001", "Baker",      "Eastern Oregon",
  "41003", "Benton",     "Willamette Valley",
  "41005", "Clackamas",  "Portland Metro",
  "41007", "Clatsop",    "Oregon Coast",
  "41009", "Columbia",   "Portland Metro",
  "41011", "Coos",       "Oregon Coast",
  "41013", "Crook",      "Central Oregon",
  "41015", "Curry",      "Oregon Coast",
  "41017", "Deschutes",  "Central Oregon",
  "41019", "Douglas",    "Southern Oregon",
  "41021", "Gilliam",    "Columbia Gorge & North Central",
  "41023", "Grant",      "Eastern Oregon",
  "41025", "Harney",     "Eastern Oregon",
  "41027", "Hood River", "Columbia Gorge & North Central",
  "41029", "Jackson",    "Southern Oregon",
  "41031", "Jefferson",  "Central Oregon",
  "41033", "Josephine",  "Southern Oregon",
  "41035", "Klamath",    "Southern Oregon",
  "41037", "Lake",       "Eastern Oregon",
  "41039", "Lane",       "Willamette Valley",
  "41041", "Lincoln",    "Oregon Coast",
  "41043", "Linn",       "Willamette Valley",
  "41045", "Malheur",    "Eastern Oregon",
  "41047", "Marion",     "Willamette Valley",
  "41049", "Morrow",     "Eastern Oregon",
  "41051", "Multnomah",  "Portland Metro",
  "41053", "Polk",       "Willamette Valley",
  "41055", "Sherman",    "Columbia Gorge & North Central",
  "41057", "Tillamook",  "Oregon Coast",
  "41059", "Umatilla",   "Eastern Oregon",
  "41061", "Union",      "Eastern Oregon",
  "41063", "Wallowa",    "Eastern Oregon",
  "41065", "Wasco",      "Columbia Gorge & North Central",
  "41067", "Washington", "Portland Metro",
  "41069", "Wheeler",    "Eastern Oregon",
  "41071", "Yamhill",    "Willamette Valley"
)

omb_or <- read_excel(file.path(raw_dir, "list1_2023.xlsx"), skip = 2) |>
  filter(.data[["State Name"]] == "Oregon") |>
  transmute(
    fips = paste0(
      str_pad(.data[["FIPS State Code"]], 2, pad = "0"),
      str_pad(.data[["FIPS County Code"]], 3, pad = "0")
    ),
    cbsa_title = as.character(.data[["CBSA Title"]]),
    cbsa_type  = as.character(.data[["Metropolitan/Micropolitan Statistical Area"]])
  ) |>
  distinct(fips, .keep_all = TRUE)

spine <- spine_base |>
  left_join(omb_or, by = "fips") |>
  mutate(
    cbsa_title = coalesce(cbsa_title, "Noncore (Outside CBSA)"),
    peer_tier = case_when(
      cbsa_type == "Metropolitan Statistical Area" ~ "Urban (Metropolitan)",
      cbsa_type == "Micropolitan Statistical Area" ~ "Micropolitan",
      TRUE ~ "Rural-Frontier"
    )
  ) |>
  arrange(fips)

stopifnot(nrow(spine) == 36L, n_distinct(spine$fips) == 36L)

# ==============================================================================
# 2. CENSUS PEP VINTAGE 2025 POPULATION DENOMINATORS (YEAR == 7 = July 1, 2025)
# ==============================================================================
pep_raw <- read_csv(file.path(raw_dir, "cc-est2025-agesex-41.csv"), show_col_types = FALSE)

# Verify YEAR mapping: 1=Apr 2020 base, 2=Jul 2020 ... 6=Jul 2024, 7=Jul 2025
pep_2025 <- pep_raw |>
  filter(YEAR == 7L) |>
  transmute(
    fips           = paste0(str_pad(STATE, 2, pad = "0"), str_pad(COUNTY, 3, pad = "0")),
    pop_total_2025 = as.integer(POPESTIMATE),
    pop_0_4_2025   = as.integer(UNDER5_TOT),
    pop_5_17_2025  = as.integer(AGE513_TOT + AGE1417_TOT),
    pop_0_17_2025  = as.integer(UNDER5_TOT + AGE513_TOT + AGE1417_TOT),
    pop_18_59_2025 = as.integer(POPESTIMATE - (UNDER5_TOT + AGE513_TOT + AGE1417_TOT) - (AGE6064_TOT + AGE65PLUS_TOT)),
    pop_60p_2025   = as.integer(AGE6064_TOT + AGE65PLUS_TOT)
  )

stopifnot(
  nrow(pep_2025) == 36L,
  all(pep_2025$pop_total_2025 > 0),
  all(pep_2025$pop_0_4_2025 + pep_2025$pop_5_17_2025 + pep_2025$pop_18_59_2025 + pep_2025$pop_60p_2025 == pep_2025$pop_total_2025)
)
message("PEP Vintage 2025 verified: OR total pop = ", comma(sum(pep_2025$pop_total_2025)),
        " | ages 0-17 = ", comma(sum(pep_2025$pop_0_17_2025)),
        " | under 5 = ", comma(sum(pep_2025$pop_0_4_2025)))

# ==============================================================================
# 3A. SNAP — OREGON ODHS MONTHLY COUNTY DATA (Aug 2025 - Nov 2026)
# ==============================================================================
odhs_html <- paste(readLines(file.path(raw_dir, "odhs_snap_2071_dashboard.html"), warn = FALSE), collapse = "\n")
odhs_json <- str_match(odhs_html, '<script type="application/json" id="snap-data">([\\s\\S]*?)</script>')[, 2]
stopifnot(!is.na(odhs_json))
D_odhs <- fromJSON(odhs_json, simplifyDataFrame = TRUE)

odhs_cty_monthly <- as_tibble(D_odhs$cty) |>
  transmute(
    yyyymm      = as.integer(YYYYMM),
    date        = as.Date(sprintf("%04d-%02d-01", yyyymm %/% 100L, yyyymm %% 100L)),
    fips        = as.character(FIPS_Code),
    county_odhs = as.character(CountyName),
    hh          = as.integer(hh),
    ind         = as.integer(ind),
    age0_4      = as.integer(age0_4),
    age5_17     = as.integer(age5_17),
    kids_0_17   = as.integer(age0_4 + age5_17),
    age18_59    = as.integer(age18_59),
    age60p      = as.integer(age60p),
    students    = as.integer(students),
    homeless    = as.integer(homeless),
    disabled    = as.integer(disabled),
    ben_avg_hh  = as.numeric(ben_avg),
    ben_sum     = as.numeric(ben_sum),
    unemp_rate  = as.numeric(unemp) / 100
  )

odhs_sw_monthly <- as_tibble(D_odhs$sw) |>
  transmute(
    yyyymm     = as.integer(YYYYMM),
    date       = as.Date(sprintf("%04d-%02d-01", yyyymm %/% 100L, yyyymm %% 100L)),
    hh         = as.integer(hh),
    ind        = as.integer(ind),
    age0_4     = as.integer(age0_4),
    age5_17    = as.integer(age5_17),
    kids_0_17  = as.integer(age0_4 + age5_17),
    age18_59   = as.integer(age18_59),
    age60p     = as.integer(age60p),
    students   = as.integer(students),
    homeless   = as.integer(homeless),
    disabled   = as.integer(disabled),
    ben_avg_hh = as.numeric(ben_avg),
    ben_sum    = as.numeric(ben_sum),
    unemp_rate = as.numeric(unemp) / 100
  )

# Audit county sum vs ODHS statewide total for latest month (202611)
latest_ym <- max(odhs_cty_monthly$yyyymm)
first_ym  <- min(odhs_cty_monthly$yyyymm)

odhs_recon <- odhs_cty_monthly |>
  filter(yyyymm == latest_ym) |>
  summarise(cty_ind = sum(ind), cty_hh = sum(hh), cty_ben = sum(ben_sum), cty_kids = sum(kids_0_17)) |>
  bind_cols(
    odhs_sw_monthly |>
      filter(yyyymm == latest_ym) |>
      select(sw_ind = ind, sw_hh = hh, sw_ben = ben_sum, sw_kids = kids_0_17)
  ) |>
  mutate(
    unassigned_ind = sw_ind - cty_ind,
    unassigned_hh  = sw_hh - cty_hh,
    unassigned_ben = sw_ben - cty_ben
  )

message(sprintf("ODHS SNAP (%d to %d): Latest county sum = %s ind vs statewide = %s (residual = %s, %.2f%%)",
                first_ym, latest_ym,
                comma(odhs_recon$cty_ind), comma(odhs_recon$sw_ind),
                comma(odhs_recon$unassigned_ind),
                100 * odhs_recon$unassigned_ind / odhs_recon$sw_ind))

# Latest non-NA unemployment rate per county (Oct 2026 in Dec 7, 2026 ODHS extract)
odhs_unemp_latest <- odhs_cty_monthly |>
  filter(!is.na(unemp_rate)) |>
  group_by(fips) |>
  slice_max(yyyymm, n = 1, with_ties = FALSE) |>
  ungroup() |>
  transmute(
    fips,
    unemp_rate_oct26 = round(unemp_rate, 4),
    unemp_latest_ym  = yyyymm
  )

# Wave 1 federal SNAP work-rule counties (Oct 1, 2025 per ODHS events metadata)
wave1_counties <- c("Multnomah", "Washington", "Clackamas", "Yamhill", "Benton", "Hood River")

odhs_latest <- odhs_cty_monthly |>
  filter(yyyymm == latest_ym) |>
  transmute(
    fips,
    snap_hh_nov26                 = hh,
    snap_ind_nov26                = ind,
    snap_age0_4_nov26             = age0_4,
    snap_age5_17_nov26            = age5_17,
    snap_kids_0_17_nov26          = kids_0_17,
    snap_age18_59_nov26           = age18_59,
    snap_age60p_nov26             = age60p,
    snap_students_nov26           = students,
    snap_homeless_nov26           = homeless,
    snap_disabled_nov26           = disabled,
    snap_ben_avg_hh_nov26         = round(ben_avg_hh, 2),
    snap_ben_sum_nov26            = round(ben_sum, 0),
    snap_annualized_dollars_nov26 = round(ben_sum * 12, 0),
    snap_ben_per_person_nov26     = round(ben_sum / ind, 2),
    snap_kids_share_of_caseload   = round(kids_0_17 / ind, 4),
    snap_kids_60p_share_nov26     = round((kids_0_17 + age60p) / ind, 4)
  ) |>
  left_join(odhs_unemp_latest, by = "fips")

odhs_aug25 <- odhs_cty_monthly |>
  filter(yyyymm == first_ym) |>
  transmute(
    fips,
    snap_hh_aug25       = hh,
    snap_ind_aug25      = ind,
    snap_homeless_aug25 = homeless,
    snap_disabled_aug25 = disabled,
    snap_ben_avg_aug25  = round(ben_avg_hh, 2),
    snap_ben_sum_aug25  = round(ben_sum, 0),
    unemp_rate_aug25    = round(unemp_rate, 4)
  )

# ==============================================================================
# 3B. SNAP — CENSUS SAIPE COUNTY SNAP HISTORY (July 2019 - July 2024)
# ==============================================================================
saipe_raw <- read_csv(file.path(raw_dir, "cntysnap.csv"), skip = 2, show_col_types = FALSE,
                      col_types = cols(.default = col_character()))

saipe_or_wide <- saipe_raw |>
  filter(`State FIPS code` == "41", `County FIPS code` != "000") |>
  transmute(
    fips = paste0(str_pad(`State FIPS code`, 2, pad = "0"), str_pad(`County FIPS code`, 3, pad = "0")),
    saipe_snap_2019 = as.integer(gsub("[^0-9]", "", `July 2019`)),
    saipe_snap_2020 = as.integer(gsub("[^0-9]", "", `July 2020`)),
    saipe_snap_2021 = as.integer(gsub("[^0-9]", "", `July 2021`)),
    saipe_snap_2022 = as.integer(gsub("[^0-9]", "", `July 2022`)),
    saipe_snap_2023 = as.integer(gsub("[^0-9]", "", `July 2023`)),
    saipe_snap_2024 = as.integer(gsub("[^0-9]", "", `July 2024`))
  ) |>
  mutate(
    saipe_pct_chg_2019_2024 = round((saipe_snap_2024 - saipe_snap_2019) / saipe_snap_2019, 4)
  )

stopifnot(nrow(saipe_or_wide) == 36L, !any(is.na(saipe_or_wide$saipe_snap_2024)))
message("Census SAIPE county SNAP verified: Jul 2019 OR county sum = ",
        comma(sum(saipe_or_wide$saipe_snap_2019)),
        " -> Jul 2024 OR county sum = ", comma(sum(saipe_or_wide$saipe_snap_2024)))

# Long county SNAP history (SAIPE 2019-2024 + ODHS Aug 2025-Nov 2026, source-tagged)
saipe_long <- saipe_or_wide |>
  select(fips, starts_with("saipe_snap_")) |>
  pivot_longer(-fips, names_to = "col", values_to = "ind") |>
  mutate(
    year   = as.integer(str_extract(col, "\\d{4}")),
    date   = as.Date(sprintf("%04d-07-01", year)),
    yyyymm = year * 100L + 7L,
    source = "Census SAIPE (July Admin)"
  ) |>
  select(fips, date, yyyymm, source, ind)

odhs_long_for_hist <- odhs_cty_monthly |>
  transmute(
    fips,
    date,
    yyyymm,
    source = "Oregon ODHS (Monthly Admin)",
    ind,
    hh,
    ben_avg_hh,
    ben_sum,
    homeless,
    disabled,
    unemp_rate
  )

snap_county_history <- bind_rows(saipe_long, odhs_long_for_hist) |>
  left_join(spine |> select(fips, county_name, region, peer_tier), by = "fips") |>
  arrange(fips, date)

# ==============================================================================
# 3C. SNAP — USDA FNS STATEWIDE MONTHLY SERIES (FY19 - FY26, WRO sheet)
# ==============================================================================
parse_fns_wro_file <- function(path) {
  d <- read_excel(path, sheet = "WRO", col_names = FALSE, .name_repair = "minimal")
  or_i <- which(grepl("^Oregon$", trimws(as.character(d[[1]])), ignore.case = TRUE))
  if (length(or_i) == 0) return(tibble())
  block <- d[(or_i[1] + 1):min(nrow(d), or_i[1] + 14), 1:6]
  names(block) <- c("month_lbl", "hh", "ind", "cost", "cost_per_hh", "cost_per_ind")
  block |>
    mutate(month_lbl = trimws(as.character(month_lbl))) |>
    filter(grepl("^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\s+\\d{4}", month_lbl)) |>
    mutate(
      month_clean = str_extract(month_lbl, "^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\s+\\d{4}"),
      date        = as.Date(paste("01", month_clean), format = "%d %b %Y"),
      yyyymm      = as.integer(format(date, "%Y%m")),
      hh          = suppressWarnings(as.numeric(hh)),
      ind         = suppressWarnings(as.numeric(ind)),
      cost        = suppressWarnings(as.numeric(cost)),
      cost_per_hh = suppressWarnings(as.numeric(cost_per_hh)),
      cost_per_ind = suppressWarnings(as.numeric(cost_per_ind)),
      source_file = basename(path),
      shutdown_early_issuance_flag = yyyymm %in% c(201901L, 201902L),
      ea_active_flag               = date >= as.Date("2020-04-01") & date <= as.Date("2023-02-01")
    ) |>
    filter(!is.na(ind), ind > 0)
}

fns_hist_files   <- sort(list.files(file.path(raw_dir, "fns_fy69_current"), full.names = TRUE))
fns_recent_files <- fns_hist_files[grepl("^FY(19|20|21|22|23|24|25|26)\\.", basename(fns_hist_files))]

fns_sw_monthly <- map_dfr(fns_recent_files, parse_fns_wro_file) |>
  arrange(date, source_file) |>
  distinct(yyyymm, .keep_all = TRUE)

message(sprintf("USDA FNS Oregon statewide monthly verified: %d months (%s to %s) | Peak monthly cost = %s (%s)",
                nrow(fns_sw_monthly),
                format(min(fns_sw_monthly$date), "%b %Y"),
                format(max(fns_sw_monthly$date), "%b %Y"),
                dollar(max(fns_sw_monthly$cost, na.rm = TRUE)),
                format(fns_sw_monthly$date[which.max(fns_sw_monthly$cost)], "%b %Y")))

# ==============================================================================
# 4. CENSUS ACS 2020-2024 5-YEAR HOUSEHOLD PROFILE (S2201, B22002)
#    (B22003 audited below inside snap_audit.rds only — excluded from public CSV)
# ==============================================================================
read_dcg_json <- function(path) {
  j <- fromJSON(path)
  mat <- j$response$data
  df <- as.data.frame(mat[-1, , drop = FALSE], stringsAsFactors = FALSE)
  names(df) <- mat[1, ]
  as_tibble(df)
}

parse_num <- function(x) {
  v <- suppressWarnings(as.numeric(x))
  ifelse(v < -1e7, NA_real_, v)
}

s2201_cty  <- read_dcg_json(file.path(raw_dir, "acs_2024_s2201_counties.json"))
b22002_cty <- read_dcg_json(file.path(raw_dir, "acs_2024_b22002_counties.json"))
b22003_cty <- read_dcg_json(file.path(raw_dir, "acs_2024_b22003_counties.json"))

s2201_st   <- read_dcg_json(file.path(raw_dir, "acs_2024_s2201_state.json"))
b22002_st  <- read_dcg_json(file.path(raw_dir, "acs_2024_b22002_state.json"))
b22003_st  <- read_dcg_json(file.path(raw_dir, "acs_2024_b22003_state.json"))

calc_prop_moe <- function(num, moe_num, den, moe_den) {
  p <- num / den
  rad <- moe_num^2 - (p^2) * (moe_den^2)
  rad_safe <- ifelse(rad >= 0, rad, moe_num^2 + (p^2) * (moe_den^2))
  sqrt(rad_safe) / den
}

acs_county <- s2201_cty |>
  transmute(
    fips = sub("^0500000US", "", GEO_ID),
    acs_hh_total              = parse_num(S2201_C01_001E),
    acs_hh_total_moe          = parse_num(S2201_C01_001M),
    acs_hh_snap               = parse_num(S2201_C03_001E),
    acs_hh_snap_moe           = parse_num(S2201_C03_001M),
    acs_hh_snap_pct           = round(parse_num(S2201_C04_001E) / 100, 4),
    acs_hh_snap_pct_moe       = round(parse_num(S2201_C04_001M) / 100, 4),
    acs_all_median_income     = parse_num(S2201_C01_034E),
    acs_snap_median_income    = parse_num(S2201_C03_034E),
    acs_snap_hh_60p_share     = round(parse_num(S2201_C04_002E) / 100, 4),
    acs_snap_hh_disabled_share = round(parse_num(S2201_C04_023E) / 100, 4),
    acs_snap_fam_total        = parse_num(S2201_C03_035E),
    acs_snap_fam_total_moe    = parse_num(S2201_C03_035M),
    acs_snap_fam_no_worker    = parse_num(S2201_C03_036E),
    acs_snap_fam_1_worker     = parse_num(S2201_C03_037E),
    acs_snap_fam_2p_worker    = parse_num(S2201_C03_038E),
    acs_snap_fam_1_worker_moe = parse_num(S2201_C03_037M),
    acs_snap_fam_2p_worker_moe = parse_num(S2201_C03_038M)
  ) |>
  mutate(
    acs_snap_fam_working     = acs_snap_fam_1_worker + acs_snap_fam_2p_worker,
    acs_snap_fam_working_moe = sqrt(acs_snap_fam_1_worker_moe^2 + acs_snap_fam_2p_worker_moe^2),
    acs_snap_fam_working_pct = round(acs_snap_fam_working / acs_snap_fam_total, 4),
    acs_snap_fam_working_pct_moe = round(calc_prop_moe(
      acs_snap_fam_working, acs_snap_fam_working_moe, acs_snap_fam_total, acs_snap_fam_total_moe
    ), 4),
    acs_hh_snap_rel_moe = round(acs_hh_snap_moe / acs_hh_snap, 3)
  ) |>
  left_join(
    b22002_cty |>
      transmute(
        fips = sub("^0500000US", "", GEO_ID),
        acs_hh_kids_snap           = parse_num(B22002_003E),
        acs_hh_kids_snap_moe       = parse_num(B22002_003M),
        acs_hh_kids_snap_married   = parse_num(B22002_004E),
        acs_hh_kids_snap_single_m  = parse_num(B22002_007E),
        acs_hh_kids_no_snap        = parse_num(B22002_016E),
        acs_hh_kids_no_snap_moe    = parse_num(B22002_016M)
      ) |>
      mutate(
        acs_hh_kids_total          = acs_hh_kids_snap + acs_hh_kids_no_snap,
        acs_hh_kids_total_moe      = sqrt(acs_hh_kids_snap_moe^2 + acs_hh_kids_no_snap_moe^2),
        acs_hh_kids_snap_pct       = round(acs_hh_kids_snap / acs_hh_kids_total, 4),
        acs_hh_kids_snap_pct_moe   = round(calc_prop_moe(
          acs_hh_kids_snap, acs_hh_kids_snap_moe, acs_hh_kids_total, acs_hh_kids_total_moe
        ), 4),
        acs_hh_kids_snap_rel_moe   = round(acs_hh_kids_snap_moe / acs_hh_kids_snap, 3)
      ),
    by = "fips"
  ) |>
  mutate(
    acs_snap_hh_with_kids_share = round(acs_hh_kids_snap / acs_hh_snap, 4),
    acs_working_high_moe_flag   = acs_snap_fam_working_pct_moe >= 0.10
  )

# Audit-only B22003 check (not exported to public SNAP CSV)
b22003_audit <- b22003_cty |>
  transmute(
    fips = sub("^0500000US", "", GEO_ID),
    pov_no_snap     = parse_num(B22003_006E),
    pov_no_snap_moe = parse_num(B22003_006M),
    rel_moe         = pov_no_snap_moe / pov_no_snap
  )
acs_b22003_high_moe_n <- sum(b22003_audit$rel_moe >= 0.20, na.rm = TRUE)

acs_state <- tibble(
  acs_hh_total             = parse_num(s2201_st$S2201_C01_001E),
  acs_hh_snap              = parse_num(s2201_st$S2201_C03_001E),
  acs_hh_snap_pct          = parse_num(s2201_st$S2201_C04_001E) / 100,
  acs_hh_kids_snap         = parse_num(b22002_st$B22002_003E),
  acs_hh_kids_total        = parse_num(b22002_st$B22002_003E) + parse_num(b22002_st$B22002_016E),
  acs_hh_kids_snap_pct     = parse_num(b22002_st$B22002_003E) / (parse_num(b22002_st$B22002_003E) + parse_num(b22002_st$B22002_016E)),
  acs_snap_fam_working_pct = (parse_num(s2201_st$S2201_C03_037E) + parse_num(s2201_st$S2201_C03_038E)) / parse_num(s2201_st$S2201_C03_035E),
  acs_pov_hh_snap          = parse_num(b22003_st$B22003_003E),
  acs_pov_hh_no_snap       = parse_num(b22003_st$B22003_006E)
)

stopifnot(nrow(acs_county) == 36L)
message(sprintf("ACS 2020-2024 verified: OR HH w/ kids on SNAP = %.1f%% | Working SNAP families = %.1f%% | Working MOE >=10pp counties = %d",
                100 * acs_state$acs_hh_kids_snap_pct,
                100 * acs_state$acs_snap_fam_working_pct,
                sum(acs_county$acs_working_high_moe_flag, na.rm = TRUE)))

# ==============================================================================
# 5. ASSEMBLE 36-COUNTY SNAP-ONLY MASTER TABLE & COMPUTE RATES + RANKS
# ==============================================================================
county_master <- spine |>
  left_join(pep_2025, by = "fips") |>
  left_join(odhs_latest, by = "fips") |>
  left_join(odhs_aug25, by = "fips") |>
  left_join(saipe_or_wide, by = "fips") |>
  left_join(acs_county, by = "fips") |>
  mutate(
    odhs_wave1_workrule_county = county_name %in% wave1_counties,

    # Source-matched administrative SNAP rates (ODHS Nov 2026 / PEP Vintage 2025)
    snap_pop_pct_nov26     = round(snap_ind_nov26 / pop_total_2025, 4),
    snap_kids_pct_nov26    = round(snap_kids_0_17_nov26 / pop_0_17_2025, 4),
    snap_age0_4_pct_nov26  = round(snap_age0_4_nov26 / pop_0_4_2025, 4),
    snap_age5_17_pct_nov26 = round(snap_age5_17_nov26 / pop_5_17_2025, 4),
    snap_18_59_pct_nov26   = round(snap_age18_59_nov26 / pop_18_59_2025, 4),
    snap_60p_pct_nov26     = round(snap_age60p_nov26 / pop_60p_2025, 4),
    snap_annual_pc_nov26   = round(snap_annualized_dollars_nov26 / pop_total_2025, 1),

    # 15-Month ODHS Policy-Shift Deltas (Aug 2025 -> Nov 2026)
    snap_ind_chg_aug25_nov26          = snap_ind_nov26 - snap_ind_aug25,
    snap_ind_pct_chg_aug25_nov26      = round((snap_ind_nov26 - snap_ind_aug25) / snap_ind_aug25, 4),
    snap_hh_pct_chg_aug25_nov26       = round((snap_hh_nov26 - snap_hh_aug25) / snap_hh_aug25, 4),
    snap_ben_sum_chg_aug25_nov26      = round(snap_ben_sum_nov26 - snap_ben_sum_aug25, 0),
    snap_ben_sum_pct_chg_aug25_nov26  = round((snap_ben_sum_nov26 - snap_ben_sum_aug25) / snap_ben_sum_aug25, 4),
    snap_homeless_pct_chg_aug25_nov26 = round((snap_homeless_nov26 - snap_homeless_aug25) / snap_homeless_aug25, 4),

    # Small-county & small-count reliability flags
    small_county_flag       = pop_total_2025 < 10000L,
    homeless_small_cnt_flag = snap_homeless_aug25 < 20L
  ) |>
  mutate(
    rank_snap_kids_pct = min_rank(desc(snap_kids_pct_nov26)),
    rank_snap_pop_pct  = min_rank(desc(snap_pop_pct_nov26)),
    rank_ben_pc        = min_rank(desc(snap_annual_pc_nov26)),
    rank_drop_15m      = min_rank(snap_ind_pct_chg_aug25_nov26)
  )

# ==============================================================================
# 6. HARD AUDIT ASSERTIONS
# ==============================================================================
stopifnot(
  nrow(county_master) == 36L,
  n_distinct(county_master$fips) == 36L,
  !any(vapply(county_master, function(x) all(is.na(x)), logical(1))),
  !any(is.na(county_master$snap_kids_pct_nov26)),
  !any(is.infinite(county_master$snap_kids_pct_nov26)),
  !any(is.na(county_master$unemp_rate_oct26)),
  all(county_master$snap_kids_pct_nov26 > 0 & county_master$snap_kids_pct_nov26 < 1),
  all(county_master$snap_pop_pct_nov26 > 0 & county_master$snap_pop_pct_nov26 < 1)
)

# ==============================================================================
# 7. WRITE CLEAN SNAP-ONLY OUTPUTS + AUDIT OBJECT
# ==============================================================================
write_csv(county_master,       file.path(draft_dir, "oregon_snap_county.csv"))
write_csv(snap_county_history, file.path(draft_dir, "oregon_snap_county_history.csv"))
write_csv(fns_sw_monthly,      file.path(draft_dir, "oregon_snap_statewide_fns_monthly.csv"))

audit_obj <- list(
  odhs_recon            = odhs_recon,
  odhs_events           = as_tibble(D_odhs$events),
  odhs_sw_monthly       = odhs_sw_monthly,
  fns_sw_monthly        = fns_sw_monthly,
  acs_state             = acs_state,
  acs_b22003_high_moe_n = acs_b22003_high_moe_n
)
saveRDS(audit_obj, file.path(draft_dir, "snap_audit.rds"))

message("\n=== ALL SNAP DATA ASSERTIONS PASSED ===")
message(sprintf("Wrote oregon_snap_county.csv (%d rows x %d cols), history, FNS monthly, and snap_audit.rds",
                nrow(county_master), ncol(county_master)))
