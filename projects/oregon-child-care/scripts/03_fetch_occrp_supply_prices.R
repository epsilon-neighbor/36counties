# ---------------------------------------------------------------------------
# 03_fetch_occrp_supply_prices.R — OSU OCCRP / Oregon DELC 2024 Reports
#   1. Oregon's Child Care Deserts 2024 (Table 1, Table 2, Appendix 1)
#   2. 2024 Estimated Supply of Child Care and Early Education Programs (p. 3, p. 7)
#   3. 2024 Oregon Child Care Market Price Study (Tables C1-C3, App E, App F)
# ---------------------------------------------------------------------------

OR_COUNTIES_36 <- c(
  "Baker", "Benton", "Clackamas", "Clatsop", "Columbia", "Coos", "Crook",
  "Curry", "Deschutes", "Douglas", "Gilliam", "Grant", "Harney", "Hood River",
  "Jackson", "Jefferson", "Josephine", "Klamath", "Lake", "Lane", "Lincoln",
  "Linn", "Malheur", "Marion", "Morrow", "Multnomah", "Polk", "Sherman",
  "Tillamook", "Umatilla", "Union", "Wallowa", "Wasco", "Washington",
  "Wheeler", "Yamhill"
)

download_if_missing <- function(url, dest) {
  if (!file.exists(dest)) {
    message("Downloading ", basename(dest), "...")
    download.file(url, dest, mode = "wb", quiet = TRUE)
  }
  dest
}

parse_county_rows <- function(page_text, ncol_expected) {
  lines <- strsplit(page_text, "\n")[[1]]
  out <- list()
  for (ln in lines) {
    ln_t <- trimws(ln)
    hit <- OR_COUNTIES_36[vapply(
      OR_COUNTIES_36,
      function(cty) grepl(paste0("^", cty, "\\s+"), ln_t),
      logical(1)
    )]
    if (length(hit) == 1L) {
      rest <- trimws(sub(paste0("^", hit, "\\s+"), "", ln_t))
      toks <- strsplit(rest, "\\s+")[[1]]
      if (length(toks) == ncol_expected) {
        out[[hit]] <- c(county = hit, stats::setNames(toks, paste0("v", seq_along(toks))))
      }
    }
  }
  dplyr::bind_rows(lapply(out, tibble::as_tibble_row))
}

parse_num_clean <- function(x) {
  x_clean <- stringr::str_remove_all(x, "[,$%]")
  x_clean[x_clean %in% c("-", "^", "NA", "")] <- NA_character_
  suppressWarnings(as.numeric(x_clean))
}

fetch_occrp_2024_data <- function(raw_dir = "raw") {
  dir.create(raw_dir, recursive = TRUE, showWarnings = FALSE)

  f_deserts <- download_if_missing(
    "https://health.oregonstate.edu/sites/health.oregonstate.edu/files/oregon-child-care-desert-report-2024.pdf",
    file.path(raw_dir, "oregon-child-care-desert-report-2024.pdf")
  )
  f_supply <- download_if_missing(
    "https://health.oregonstate.edu/sites/health.oregonstate.edu/files/estimated-supply-of-oregon-child-care-2024.pdf",
    file.path(raw_dir, "estimated-supply-of-oregon-child-care-2024.pdf")
  )
  f_market <- download_if_missing(
    "https://health.oregonstate.edu/sites/health.oregonstate.edu/files/2024-oregon-market-price-study-main-report.pdf",
    file.path(raw_dir, "2024-oregon-market-price-study-main-report.pdf")
  )

  p_des <- pdftools::pdf_text(f_deserts)
  p_sup <- pdftools::pdf_text(f_supply)
  p_mkt <- pdftools::pdf_text(f_market)

  # --- 1. Deserts 2024: Table 1 (p. 19) & Table 2 (p. 20) -------------------
  des_t1 <- parse_county_rows(p_des[19], 3) |>
    dplyr::transmute(
      county,
      access_pct_0_2 = parse_num_clean(v1),
      access_pct_3_5 = parse_num_clean(v2),
      access_pct_0_5 = parse_num_clean(v3)
    )

  des_t2 <- parse_county_rows(p_des[20], 9) |>
    dplyr::transmute(
      county,
      reg_slots_0_2    = parse_num_clean(v1),
      public_slots_0_2 = parse_num_clean(v2),
      pct_public_0_2   = parse_num_clean(v3),
      reg_slots_3_5    = parse_num_clean(v4),
      public_slots_3_5 = parse_num_clean(v5),
      pct_public_3_5   = parse_num_clean(v6),
      reg_slots_0_5    = parse_num_clean(v7),
      public_slots_0_5 = parse_num_clean(v8),
      pct_public_0_5   = parse_num_clean(v9)
    )

  # Appendix 1: 2018-2024 access history (p. 22 = 0-2 & 3-5; p. 23 = 0-5)
  hist_age <- parse_county_rows(p_des[22], 8) |>
    dplyr::transmute(
      county,
      `2018_0_2` = parse_num_clean(v1), `2020_0_2` = parse_num_clean(v2),
      `2022_0_2` = parse_num_clean(v3), `2024_0_2` = parse_num_clean(v4),
      `2018_3_5` = parse_num_clean(v5), `2020_3_5` = parse_num_clean(v6),
      `2022_3_5` = parse_num_clean(v7), `2024_3_5` = parse_num_clean(v8)
    )
  hist_tot <- parse_county_rows(p_des[23], 4) |>
    dplyr::transmute(
      county,
      `2018_0_5` = parse_num_clean(v1), `2020_0_5` = parse_num_clean(v2),
      `2022_0_5` = parse_num_clean(v3), `2024_0_5` = parse_num_clean(v4)
    )

  deserts_history <- hist_age |>
    dplyr::left_join(hist_tot, by = "county") |>
    tidyr::pivot_longer(-county, names_to = "metric", values_to = "access_pct") |>
    tidyr::separate(metric, into = c("year", "age_group"), sep = "_", extra = "merge") |>
    dplyr::mutate(
      year      = as.integer(year),
      age_group = dplyr::recode(age_group, "0_2" = "0-2", "3_5" = "3-5", "0_5" = "0-5")
    ) |>
    tidyr::pivot_wider(
      names_from  = age_group,
      values_from = access_pct,
      names_prefix = "access_pct_"
    ) |>
    dplyr::rename(
      access_pct_0_2 = `access_pct_0-2`,
      access_pct_3_5 = `access_pct_3-5`,
      access_pct_0_5 = `access_pct_0-5`
    ) |>
    dplyr::arrange(county, year)

  # --- 2. Estimated Supply 2024: p. 3 (by care type) & p. 7 (licensed age) --
  sup_type <- parse_county_rows(p_sup[3], 14) |>
    dplyr::transmute(
      county,
      cert_center_providers   = parse_num_clean(v1),
      cert_center_slots       = parse_num_clean(v2),
      exempt_center_providers = parse_num_clean(v3),
      exempt_center_slots     = parse_num_clean(v4),
      recorded_providers      = parse_num_clean(v5),
      recorded_slots          = parse_num_clean(v6),
      cert_family_providers   = parse_num_clean(v7),
      cert_family_slots       = parse_num_clean(v8),
      reg_family_providers    = parse_num_clean(v9),
      reg_family_slots        = parse_num_clean(v10),
      exempt_family_providers = parse_num_clean(v11),
      exempt_family_slots     = parse_num_clean(v12),
      total_all_providers     = parse_num_clean(v13),
      total_all_slots         = parse_num_clean(v14)
    )

  sup_lic <- parse_county_rows(p_sup[7], 10) |>
    dplyr::transmute(
      county,
      lic_slots_0_2   = dplyr::coalesce(parse_num_clean(v2), 0),
      lic_slots_3_5   = dplyr::coalesce(parse_num_clean(v4), 0),
      lic_slots_6_12  = dplyr::coalesce(parse_num_clean(v6), 0),
      lic_slots_unsp  = dplyr::coalesce(parse_num_clean(v8), 0),
      lic_slots_total = dplyr::coalesce(parse_num_clean(v10), 0)
    )

  # --- 3. Market Price Study 2024: Tables C1, C2, C3 & Appendices E/F -------
  mkt_c1 <- parse_county_rows(p_mkt[49], 6) |>
    dplyr::transmute(
      county,
      small_home_infant_fac     = parse_num_clean(v1),
      small_home_infant_slots   = parse_num_clean(v2),
      small_home_infant_monthly = parse_num_clean(v3),
      small_home_toddler_monthly = parse_num_clean(v6)
    )

  mkt_c2 <- parse_county_rows(p_mkt[52], 6) |>
    dplyr::transmute(
      county,
      center_infant_raw_token = v3,
      center_infant_fac       = parse_num_clean(v1),
      center_infant_slots     = parse_num_clean(v2),
      center_infant_monthly   = parse_num_clean(v3),
      center_toddler_monthly  = parse_num_clean(v6),
      center_infant_price_status = dplyr::case_when(
        v3 == "^" ~ "Suppressed (1 reporting center)",
        v3 == "-" ~ "No reporting infant centers",
        TRUE      ~ "Reported county median"
      )
    )

  mkt_c3 <- parse_county_rows(p_mkt[55], 6) |>
    dplyr::transmute(
      county,
      large_home_infant_fac     = parse_num_clean(v1),
      large_home_infant_slots   = parse_num_clean(v2),
      large_home_infant_monthly = parse_num_clean(v3),
      large_home_toddler_monthly = parse_num_clean(v6)
    )

  # Appendix F (pp. 69-81): Modal 2024 Price Cluster per county
  f_lines <- unlist(strsplit(p_mkt[69:81], "\n"))
  zip_rows <- list()
  for (ln in f_lines) {
    ln_t <- trimws(ln)
    hit <- OR_COUNTIES_36[vapply(
      OR_COUNTIES_36,
      function(cty) grepl(paste0("^", cty, "\\s+"), ln_t),
      logical(1)
    )]
    if (length(hit) == 1L && grepl("\\b97[0-9]{3}\\b", ln_t)) {
      toks <- strsplit(ln_t, "\\s+")[[1]]
      cc_tok <- stringr::str_remove(toks[length(toks)], "\\*$")
      sh_tok <- stringr::str_remove(toks[length(toks) - 4L], "\\*$")
      if (cc_tok %in% c("1", "2", "3", "4") && sh_tok %in% c("1", "2", "3")) {
        zip_rows[[length(zip_rows) + 1L]] <- tibble::tibble(
          county     = hit,
          cc_cluster = as.integer(cc_tok),
          sh_cluster = as.integer(sh_tok)
        )
      }
    }
  }

  cluster_xwalk <- dplyr::bind_rows(zip_rows) |>
    dplyr::group_by(county) |>
    dplyr::summarise(
      price_cluster_cc = as.integer(names(sort(table(cc_cluster), decreasing = TRUE)[1])),
      price_cluster_sh = as.integer(names(sort(table(sh_cluster), decreasing = TRUE)[1])),
      .groups = "drop"
    )

  # Official Appendix E 50th-percentile monthly prices by 2024 cluster
  cluster_cc_infant_map <- c("1" = 1072, "2" = 1350, "3" = 1900, "4" = 2110)
  cluster_sh_infant_map <- c("1" = 833,  "2" = 1150, "3" = 1200)

  occrp_counties <- des_t1 |>
    dplyr::left_join(des_t2, by = "county") |>
    dplyr::left_join(sup_type, by = "county") |>
    dplyr::left_join(sup_lic, by = "county") |>
    dplyr::left_join(mkt_c1, by = "county") |>
    dplyr::left_join(mkt_c2, by = "county") |>
    dplyr::left_join(mkt_c3, by = "county") |>
    dplyr::left_join(cluster_xwalk, by = "county") |>
    dplyr::mutate(
      cluster_center_infant_monthly     = unname(cluster_cc_infant_map[as.character(price_cluster_cc)]),
      cluster_small_home_infant_monthly = unname(cluster_sh_infant_map[as.character(price_cluster_sh)])
    ) |>
    dplyr::arrange(county)

  # Strict reconciliation against published OSU OCCRP statewide totals
  stopifnot(
    nrow(occrp_counties) == 36L,
    nrow(deserts_history) == 144L,
    sum(occrp_counties$reg_slots_0_2) == 27064L,
    sum(occrp_counties$reg_slots_3_5) == 50768L,
    sum(occrp_counties$reg_slots_0_5) == 77832L,
    sum(occrp_counties$public_slots_0_2) == 2802L,
    sum(occrp_counties$public_slots_3_5) == 14745L,
    sum(occrp_counties$public_slots_0_5) == 17547L,
    sum(occrp_counties$cert_center_slots) == 72929L,
    sum(occrp_counties$cert_family_slots) == 15748L,
    sum(occrp_counties$reg_family_slots) == 11306L,
    sum(occrp_counties$total_all_slots) == 129832L
  )

  # Official OSU statewide benchmarks from Deserts Table 1/2 & Market Price Tables C1-C3
  occrp_state <- tibble::tibble(
    or_access_pct_0_2            = 23,
    or_access_pct_3_5            = 42,
    or_access_pct_0_5            = 33,
    or_reg_slots_0_2             = 27064L,
    or_reg_slots_3_5             = 50768L,
    or_reg_slots_0_5             = 77832L,
    or_public_slots_0_2          = 2802L,
    or_public_slots_3_5          = 14745L,
    or_public_slots_0_5          = 17547L,
    or_pct_public_0_2            = 10,
    or_pct_public_3_5            = 29,
    or_pct_public_0_5            = 23,
    or_total_all_slots           = 129832L,
    or_center_infant_monthly     = 1640,
    or_large_home_infant_monthly = 1550,
    or_small_home_infant_monthly = 900
  )

  message("OSU OCCRP 2024 tables parsed & reconciled: 77,832 regulated 0-5 slots (17,547 public), 129,832 all-age slots.")
  list(counties = occrp_counties, history = deserts_history, state = occrp_state)
}
