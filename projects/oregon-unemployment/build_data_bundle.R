# ==============================================================================
# projects/oregon-unemployment/build_data_bundle.R
# Pre-computes a compact, self-contained browser data bundle (unemp_bundle.js)
# for the Oregon Unemployment & Labor Force 3-view Core Tracker dashboard.
#
# All statistical metrics, ranks, medians, seasonal profiles, and cycle labels
# are computed strictly in R; dashboard.js is purely a display layer.
# ==============================================================================

build_unemp_bundle <- function(
  draft_dir = if (file.exists("clean/oregon_county_summary.csv")) getwd() else "projects/oregon-unemployment",
  out_js    = NULL
) {
  suppressPackageStartupMessages({
    library(dplyr)
    library(tidyr)
    library(readr)
    library(jsonlite)
  })

  if (is.null(out_js)) out_js <- file.path(draft_dir, "unemp_bundle.js")
  clean_dir <- file.path(draft_dir, "clean")

  cty_s <- readr::read_csv(file.path(clean_dir, "oregon_county_summary.csv"),
                           col_types = readr::cols(fips = readr::col_character()), show_col_types = FALSE) |>
    dplyr::arrange(county_name)
  cty_a <- readr::read_csv(file.path(clean_dir, "oregon_laus_county_annual.csv"),
                           col_types = readr::cols(fips = readr::col_character()), show_col_types = FALSE) |>
    dplyr::arrange(fips, year)
  cty_m <- readr::read_csv(file.path(clean_dir, "oregon_laus_county_monthly.csv"),
                           col_types = readr::cols(fips = readr::col_character()), show_col_types = FALSE) |>
    dplyr::arrange(fips, date)
  st_m  <- readr::read_csv(file.path(clean_dir, "oregon_state_us_monthly.csv"), show_col_types = FALSE) |>
    dplyr::arrange(date)
  u6_df <- readr::read_csv(file.path(clean_dir, "oregon_u6_underutilization.csv"), show_col_types = FALSE) |>
    dplyr::arrange(geography, end_date)

  stopifnot(nrow(cty_s) == 36L, !anyNA(cty_s$tile_x), !anyNA(cty_s$abbr))

  # Shared county monthly date axis (YYYY-MM)
  cty_dates_all <- sort(unique(cty_m$date))
  dates_cty_ym  <- format(cty_dates_all, "%Y-%m")
  latest_cty_dt <- max(cty_m$date[!is.na(cty_m$unemp_rate_pct)])
  latest_st_dt  <- max(st_m$date[!is.na(st_m$or_sa_unemp_rate_pct)])

  # Statewide summary benchmarks
  st_latest <- st_m |> dplyr::filter(date == latest_st_dt) |> dplyr::slice(1)
  st_2019   <- st_m |> dplyr::filter(year == 2019L) |> dplyr::summarise(
    or_sa = round(mean(or_sa_unemp_rate_pct, na.rm = TRUE), 1),
    us_sa = round(mean(us_unemp_sa_pct, na.rm = TRUE), 1)
  )
  st_gr  <- st_m |> dplyr::filter(year >= 2008L, year <= 2011L) |> dplyr::slice_max(or_sa_unemp_rate_pct, n = 1, with_ties = FALSE)
  st_cov <- st_m |> dplyr::filter(year == 2020L) |> dplyr::slice_max(or_sa_unemp_rate_pct, n = 1, with_ties = FALSE)
  st_low <- st_m |> dplyr::filter(year >= 2021L, year <= 2024L) |> dplyr::slice_min(or_sa_unemp_rate_pct, n = 1, with_ties = FALSE)
  st_p25 <- st_m |> dplyr::filter(year == 2025L, !is.na(or_sa_unemp_rate_pct)) |> dplyr::slice_max(or_sa_unemp_rate_pct, n = 1, with_ties = FALSE)
  st_gap <- st_m |> dplyr::filter(!is.na(or_minus_us_unemp_sa_pp)) |> dplyr::summarise(
    mean_gap = round(mean(or_minus_us_unemp_sa_pp), 2),
    pct_above = round(mean(or_minus_us_unemp_sa_pp > 0) * 100, 1)
  )
  st_12mo_nsa <- st_m |>
    dplyr::filter(date <= latest_cty_dt) |>
    dplyr::slice_tail(n = 12) |>
    dplyr::summarise(
      avg = round(mean(or_nsa_unemp_rate_pct, na.rm = TRUE), 2),
      n   = as.integer(sum(!is.na(or_nsa_unemp_rate_pct)))
    )

  # Statewide normal-year 12-month NSA seasonal curve (2015-19 & 2022-24)
  st_seas_curve <- st_m |>
    dplyr::filter(year %in% c(2015:2019, 2022:2024)) |>
    dplyr::group_by(month) |>
    dplyr::summarise(med_rate = round(median(or_nsa_unemp_rate_pct, na.rm = TRUE), 2), .groups = "drop") |>
    dplyr::arrange(month) |>
    dplyr::pull(med_rate)

  # U-6 benchmarks & series
  u6_or <- u6_df |> dplyr::filter(geography == "Oregon") |> dplyr::arrange(end_date)
  u6_us <- u6_df |> dplyr::filter(geography != "Oregon") |> dplyr::arrange(end_date)
  u6_latest_or <- u6_or |> dplyr::slice_tail(n = 1)
  u6_latest_us <- u6_us |> dplyr::filter(end_date == u6_latest_or$end_date[1]) |> dplyr::slice(1)
  u6_peak_or   <- u6_or |> dplyr::slice_max(u6_pct, n = 1, with_ties = FALSE)

  u6_joined <- u6_or |>
    dplyr::left_join(u6_us |> dplyr::select(end_date, us_u3 = u3_pct, us_u6 = u6_pct), by = "end_date") |>
    dplyr::arrange(end_date)

  # Peer tier summary medians
  tier_order <- c("Urban (Metropolitan)", "Micropolitan", "Rural-Frontier")
  peer_tiers <- lapply(tier_order, function(tr) {
    sub <- cty_s |> dplyr::filter(peer_tier == tr)
    list(
      tier         = tr,
      n            = as.integer(nrow(sub)),
      med_12mo     = round(median(sub$latest_12mo_avg_pct), 2),
      med_2019     = round(median(sub$unemp_2019_avg), 2),
      med_chg_2019 = round(median(sub$chg_2019_to_latest12mo_pp), 2),
      med_swing    = round(median(sub$typical_seasonal_swing_pp), 2),
      med_lf_10yr  = round(median(sub$lf_10yr_pct_chg_2015_2025), 1),
      med_lf_19_25 = round(median(sub$lf_pct_chg_2019_2025, na.rm = TRUE), 1)
    )
  })

  # Per-county payload
  counties <- lapply(seq_len(nrow(cty_s)), function(i) {
    r <- cty_s[i, ]
    cm <- cty_m |> dplyr::filter(fips == r$fips) |> dplyr::arrange(date)
    # Reindex to shared dates_cty_ym vector
    idx <- match(cty_dates_all, cm$date)
    seas_cols <- sprintf("seas_m%02d", 1:12)
    seas_vec  <- as.numeric(unlist(r[1, seas_cols]))

    list(
      fips          = r$fips,
      name          = r$county_name,
      slug          = r$slug,
      abbr          = r$abbr,
      tx            = as.integer(r$tile_x),
      ty            = as.integer(r$tile_y),
      region        = r$region,
      peer          = r$peer_tier,
      small_flag    = isTRUE(r$small_county_flag),
      pop_2026      = as.integer(r$pop_psu_2026),
      pop_10yr_pct  = round(r$pop_10yr_pct_chg_pct, 1),
      rate_12mo     = round(r$latest_12mo_avg_pct, 2),
      n_mo_12mo     = as.integer(r$latest_n_months_12mo),
      rank_12mo     = as.integer(r$rank_latest_12mo_avg),
      latest_rate   = round(r$latest_unemp_rate_pct, 1),
      latest_prelim = isTRUE(r$latest_is_prelim),
      latest_lf     = as.integer(round(r$latest_labor_force)),
      latest_unemp  = as.integer(round(r$latest_unemployed)),
      latest_yoy_pp = if (is.na(r$latest_yoy_pp)) NULL else round(r$latest_yoy_pp, 2),
      gap_state_pp  = round(r$latest_12mo_avg_pct - st_12mo_nsa$avg[1], 2),
      rate_2019     = round(r$unemp_2019_avg, 1),
      chg_2019_pp   = round(r$chg_2019_to_latest12mo_pp, 2),
      rate_2025     = round(r$unemp_2025_11mo_avg_pct, 1),
      gr_peak       = round(r$gr_peak_pct, 1),
      gr_peak_ym    = format(r$gr_peak_date, "%b %Y"),
      cov_peak      = round(r$covid_peak_pct, 1),
      cov_peak_ym   = format(r$covid_peak_date, "%b %Y"),
      trough_rate   = round(r$postcovid_trough_pct, 1),
      trough_ym     = format(r$postcovid_trough_date, "%b %Y"),
      lf_2015       = as.integer(round(r$lf_2015_avg)),
      lf_2025       = as.integer(round(r$lf_2025_avg)),
      lf_10yr_pct   = round(r$lf_10yr_pct_chg_2015_2025, 1),
      lf_19_25_pct  = round(r$lf_pct_chg_2019_2025, 1),
      swing_pp      = round(r$typical_seasonal_swing_pp, 2),
      peak_mo       = as.integer(r$typical_peak_month),
      trough_mo     = as.integer(r$typical_trough_month),
      seas_curve    = seas_vec,
      series        = round(cm$unemp_rate_pct[idx], 1),
      series_12mo   = round(cm$unemp_rate_12mo_avg[idx], 2)
    )
  })

  # Statewide monthly series (aligned to st_m dates 1990-01 .. 2026-11)
  state_monthly <- list(
    dates      = format(st_m$date, "%Y-%m"),
    or_sa      = round(st_m$or_sa_unemp_rate_pct, 1),
    or_nsa     = round(st_m$or_nsa_unemp_rate_pct, 1),
    us_sa      = round(st_m$us_unemp_sa_pct, 1),
    or_lfpr_sa = round(st_m$or_sa_lfpr_16p_pct, 1),
    us_lfpr_sa = round(st_m$us_lfpr_16p_sa_pct, 1)
  )

  u6_series <- list(
    dates    = format(u6_joined$end_date, "%Y-%m"),
    labels   = u6_joined$period_label,
    or_u3    = round(u6_joined$u3_pct, 1),
    or_u6    = round(u6_joined$u6_pct, 1),
    or_gap   = round(u6_joined$u6_minus_u3_pp, 1),
    us_u3    = round(u6_joined$us_u3, 1),
    us_u6    = round(u6_joined$us_u6, 1),
    is_11mo  = u6_joined$is_11mo_shutdown_window
  )

  # Seasonality deep-dive payload (100% R-computed)
  seas_cols <- sprintf("seas_m%02d", 1:12)
  tier_monthly <- lapply(c("Rural-Frontier", "Micropolitan", "Urban (Metropolitan)"), function(tr) {
    sub <- cty_s |> dplyr::filter(peer_tier == tr)
    mo_vals <- vapply(seas_cols, function(col) round(median(sub[[col]], na.rm = TRUE), 2), numeric(1))
    list(
      tier      = tr,
      n         = as.integer(nrow(sub)),
      months    = unname(mo_vals),
      jan       = unname(mo_vals[1]),
      sep       = unname(mo_vals[9]),
      med_swing = round(median(sub$typical_seasonal_swing_pp, na.rm = TRUE), 2)
    )
  })
  names(tier_monthly) <- c("frontier", "micro", "metro")

  benton_row <- cty_s |> dplyr::filter(county_name == "Benton") |> dplyr::slice(1)
  grant_row  <- cty_s |> dplyr::filter(county_name == "Grant") |> dplyr::slice(1)
  spotlight_curves <- list(
    benton                   = as.numeric(unlist(benton_row[1, seas_cols])),
    grant                    = as.numeric(unlist(grant_row[1, seas_cols])),
    jan_metro_frontier_gap   = round(tier_monthly$frontier$jan - tier_monthly$metro$jan, 2),
    sep_metro_frontier_gap   = round(tier_monthly$frontier$sep - tier_monthly$metro$sep, 2)
  )

  ann_yrs <- 1990:2024
  ann_tier_df <- cty_a |>
    dplyr::filter(year %in% ann_yrs) |>
    dplyr::group_by(year, peer_tier) |>
    dplyr::summarise(med_swing = round(median(seasonal_swing_pp, na.rm = TRUE), 2), .groups = "drop") |>
    tidyr::pivot_wider(names_from = peer_tier, values_from = med_swing) |>
    dplyr::arrange(year)

  f_hi_idx <- which.max(ann_tier_df[["Rural-Frontier"]])
  f_lo_idx <- which.min(ann_tier_df[["Rural-Frontier"]])

  annual_tier_swings <- list(
    years         = as.integer(ann_tier_df$year),
    frontier      = as.numeric(ann_tier_df[["Rural-Frontier"]]),
    micro         = as.numeric(ann_tier_df[["Micropolitan"]]),
    metro         = as.numeric(ann_tier_df[["Urban (Metropolitan)"]]),
    shock_years   = c(2008L, 2009L, 2020L),
    frontier_high = list(
      year  = as.integer(ann_tier_df$year[f_hi_idx]),
      swing = as.numeric(ann_tier_df[["Rural-Frontier"]][f_hi_idx])
    ),
    frontier_low  = list(
      year  = as.integer(ann_tier_df$year[f_lo_idx]),
      swing = as.numeric(ann_tier_df[["Rural-Frontier"]][f_lo_idx])
    )
  )

  calc_era_row <- function(df_sub, label, row_type, fips = NULL) {
    s90 <- round(median(df_sub$seasonal_swing_pp[df_sub$year %in% 1990:1999], na.rm = TRUE), 2)
    s00 <- round(median(df_sub$seasonal_swing_pp[df_sub$year %in% 2000:2007], na.rm = TRUE), 2)
    sre <- round(median(df_sub$seasonal_swing_pp[df_sub$year %in% c(2015:2019, 2022:2024)], na.rm = TRUE), 2)
    s24 <- round(median(df_sub$seasonal_swing_pp[df_sub$year == 2024L], na.rm = TRUE), 2)
    list(
      label                 = label,
      row_type              = row_type,
      fips                  = fips,
      sw_1990s              = s90,
      sw_2000_07            = s00,
      sw_recent             = sre,
      sw_2024               = s24,
      pct_chg_90s_to_recent = round((sre - s90) / s90 * 100, 0)
    )
  }

  frontier_names <- cty_s |>
    dplyr::filter(peer_tier == "Rural-Frontier") |>
    dplyr::arrange(dplyr::desc(typical_seasonal_swing_pp)) |>
    dplyr::pull(county_name)
  county_era_rows <- lapply(frontier_names, function(nm) {
    sub <- cty_a |> dplyr::filter(county_name == nm)
    f_id <- cty_s$fips[cty_s$county_name == nm][1]
    calc_era_row(sub, nm, "county", f_id)
  })
  # Compute tier header row as the median of the 8 county medians below it
  # so KPI #1, KPI #4, and the Era Table header agree identically (3.3 pp).
  tier_s90 <- round(median(vapply(county_era_rows, `[[`, numeric(1), "sw_1990s")), 2)
  tier_s00 <- round(median(vapply(county_era_rows, `[[`, numeric(1), "sw_2000_07")), 2)
  tier_sre <- round(median(vapply(county_era_rows, `[[`, numeric(1), "sw_recent")), 2)
  tier_s24 <- round(median(vapply(county_era_rows, `[[`, numeric(1), "sw_2024")), 2)
  tier_era_rows <- list(list(
    label                 = "Rural-Frontier (8 counties)",
    row_type              = "tier",
    fips                  = NULL,
    sw_1990s              = tier_s90,
    sw_2000_07            = tier_s00,
    sw_recent             = tier_sre,
    sw_2024               = tier_s24,
    pct_chg_90s_to_recent = round((tier_sre - tier_s90) / tier_s90 * 100, 0)
  ))

  seasonality <- list(
    tier_monthly        = tier_monthly,
    spotlight_curves    = spotlight_curves,
    n_jan_peaks         = as.integer(sum(cty_s$typical_peak_month == 1L)),
    non_jan_peak_county = paste(cty_s$county_name[cty_s$typical_peak_month != 1L], collapse = ", "),
    annual_tier_swings  = annual_tier_swings,
    era_table           = c(tier_era_rows, county_era_rows)
  )

  payload <- list(
    meta = list(
      county_latest_ym    = format(latest_cty_dt, "%Y-%m"),
      county_latest_label = paste0(format(latest_cty_dt, "%b %Y"), " (prelim)"),
      state_latest_ym     = format(latest_st_dt, "%Y-%m"),
      state_latest_label  = format(latest_st_dt, "%b %Y"),
      u6_latest_label     = u6_latest_or$period_label[1],
      shutdown_ym         = "2025-10"
    ),
    statewide = list(
      or_sa_latest       = round(st_latest$or_sa_unemp_rate_pct, 1),
      us_sa_latest       = round(st_latest$us_unemp_sa_pct, 1),
      gap_vs_us_latest   = round(st_latest$or_minus_us_unemp_sa_pp, 1),
      or_lfpr_latest     = round(st_latest$or_sa_lfpr_16p_pct, 1),
      us_lfpr_latest     = round(st_latest$us_lfpr_16p_sa_pct, 1),
      or_lf_latest       = as.integer(round(st_latest$or_sa_labor_force)),
      or_12mo_nsa_avg    = st_12mo_nsa$avg[1],
      or_12mo_nsa_n      = as.integer(st_12mo_nsa$n[1]),
      or_2019_sa_avg     = st_2019$or_sa,
      us_2019_sa_avg     = st_2019$us_sa,
      mean_gap_1990_2026 = st_gap$mean_gap,
      pct_mo_above_us    = st_gap$pct_above,
      gr_peak            = round(st_gr$or_sa_unemp_rate_pct, 1),
      gr_peak_ym         = format(st_gr$date, "%b %Y"),
      cov_peak           = round(st_cov$or_sa_unemp_rate_pct, 1),
      cov_peak_ym        = format(st_cov$date, "%b %Y"),
      postcov_low        = round(st_low$or_sa_unemp_rate_pct, 1),
      postcov_low_ym     = format(st_low$date, "%b %Y"),
      peak_2025          = round(st_p25$or_sa_unemp_rate_pct, 1),
      peak_2025_ym       = format(st_p25$date, "%b %Y"),
      u6_latest          = round(u6_latest_or$u6_pct[1], 1),
      u3_in_u6_latest    = round(u6_latest_or$u3_pct[1], 1),
      u6_gap_latest      = round(u6_latest_or$u6_minus_u3_pp[1], 1),
      u6_us_latest       = round(u6_latest_us$u6_pct[1], 1),
      u6_peak            = round(u6_peak_or$u6_pct[1], 1),
      u6_peak_label      = u6_peak_or$period_label[1],
      seas_curve         = st_seas_curve
    ),
    peer_tiers    = peer_tiers,
    seasonality   = seasonality,
    dates_cty     = dates_cty_ym,
    counties      = counties,
    state_monthly = state_monthly,
    u6_series     = u6_series
  )

  json_txt <- jsonlite::toJSON(payload, auto_unbox = TRUE, null = "null", na = "null", digits = 2)
  writeLines(paste0("window.UNEMP_DATA = ", json_txt, ";"), out_js, useBytes = TRUE)
  message(sprintf("Wrote %s (%.1f KB)", out_js, file.info(out_js)$size / 1024))
  invisible(out_js)
}

if (sys.nframe() == 0L) {
  build_unemp_bundle()
}
