# ==============================================================================
# build_data_bundle.R
# Pre-computes a compact, self-contained browser data bundle (food_bundle.js)
# for the Oregon SNAP Participation 4-view dashboard.
#
# All statistical calculations, ranks, rates, shares, benchmarks, and flags
# live in R (data_prep.R + this script); dashboard.js is strictly a display layer.
#
# Guardrails enforced:
#   - Focuses strictly on Oregon SNAP (ODHS, USDA FNS, Census SAIPE/PEP/ACS).
#   - Drops exploratory ACS "below-poverty not on SNAP" from public CSV and UI.
#   - Excludes historical ODHS age0_4 / age5_17 series (fixed-extract-date age
#     artifact); exposes age splits ONLY on the accurate Nov 2026 snapshot.
#   - Computes Shock 1 drop directly from raw unrounded USDA FNS dollars.
# ==============================================================================

build_food_bundle <- function(
  draft_dir = if (file.exists("oregon_snap_county.csv")) getwd() else "projects/oregon-snap",
  out_js    = NULL
) {
  suppressPackageStartupMessages({
    library(tidyverse)
    library(jsonlite)
  })

  if (is.null(out_js)) out_js <- file.path(draft_dir, "food_bundle.js")
  repo_root <- normalizePath(file.path(draft_dir, "..", ".."))

  cty   <- read_csv(file.path(draft_dir, "oregon_snap_county.csv"),
                    col_types = cols(fips = col_character()), show_col_types = FALSE)
  hist  <- read_csv(file.path(draft_dir, "oregon_snap_county_history.csv"),
                    col_types = cols(fips = col_character()), show_col_types = FALSE)
  fns   <- read_csv(file.path(draft_dir, "oregon_snap_statewide_fns_monthly.csv"), show_col_types = FALSE)
  audit <- readRDS(file.path(draft_dir, "snap_audit.rds"))

  # Canonical 8x6 Oregon tile cartogram coordinates
  tile_cw <- read_csv(file.path(repo_root, "projects", "shelter-beds", "or_county_coc_crosswalk.csv"),
                      show_col_types = FALSE) |>
    transmute(
      fips = paste0("41", str_pad(fips3, 3, pad = "0")),
      abbr = as.character(abbr),
      tx   = as.integer(x),
      ty   = as.integer(y)
    )

  cty <- cty |>
    left_join(tile_cw, by = "fips") |>
    arrange(county_name)

  stopifnot(nrow(cty) == 36L, !any(is.na(cty$tx)), !any(is.na(cty$abbr)))

  # 1. Statewide summary benchmarks
  sw_pop      <- sum(cty$pop_total_2025)
  sw_kids_pop <- sum(cty$pop_0_17_2025)
  sw_u5_pop   <- sum(cty$pop_0_4_2025)
  sw_5_17_pop <- sum(cty$pop_5_17_2025)
  sw_18_59_pop <- sum(cty$pop_18_59_2025)
  sw_60p_pop  <- sum(cty$pop_60p_2025)

  sw_ind      <- sum(cty$snap_ind_nov26)
  sw_hh       <- sum(cty$snap_hh_nov26)
  sw_kids     <- sum(cty$snap_kids_0_17_nov26)
  sw_u5       <- sum(cty$snap_age0_4_nov26)
  sw_5_17     <- sum(cty$snap_age5_17_nov26)
  sw_18_59    <- sum(cty$snap_age18_59_nov26)
  sw_60p      <- sum(cty$snap_age60p_nov26)
  sw_dis      <- sum(cty$snap_disabled_nov26)
  sw_hom      <- sum(cty$snap_homeless_nov26)
  sw_stu      <- sum(cty$snap_students_nov26)
  sw_ben      <- sum(cty$snap_ben_sum_nov26)

  sw_ind_a25  <- sum(cty$snap_ind_aug25)
  sw_hh_a25   <- sum(cty$snap_hh_aug25)
  sw_ben_a25  <- sum(cty$snap_ben_sum_aug25)
  sw_hom_a25  <- sum(cty$snap_homeless_aug25)
  sw_dis_a25  <- sum(cty$snap_disabled_aug25)

  st_acs      <- audit$acs_state

  statewide <- list(
    pop_total            = as.integer(sw_pop),
    pop_0_17             = as.integer(sw_kids_pop),
    pop_0_4              = as.integer(sw_u5_pop),
    pop_5_17             = as.integer(sw_5_17_pop),
    pop_18_59            = as.integer(sw_18_59_pop),
    pop_60p              = as.integer(sw_60p_pop),
    snap_ind             = as.integer(sw_ind),
    snap_hh              = as.integer(sw_hh),
    snap_kids            = as.integer(sw_kids),
    snap_u5              = as.integer(sw_u5),
    snap_5_17            = as.integer(sw_5_17),
    snap_18_59           = as.integer(sw_18_59),
    snap_60p             = as.integer(sw_60p),
    snap_disabled        = as.integer(sw_dis),
    snap_homeless        = as.integer(sw_hom),
    snap_students        = as.integer(sw_stu),
    snap_u5_share        = round(sw_u5 / sw_ind, 4),
    snap_5_17_share      = round(sw_5_17 / sw_ind, 4),
    snap_18_59_share     = round(sw_18_59 / sw_ind, 4),
    snap_60p_share       = round(sw_60p / sw_ind, 4),
    snap_disabled_share  = round(sw_dis / sw_ind, 4),
    snap_homeless_share  = round(sw_hom / sw_ind, 4),
    snap_pop_pct         = round(sw_ind / sw_pop, 4),
    snap_kids_pct        = round(sw_kids / sw_kids_pop, 4),
    snap_u5_pct          = round(sw_u5 / sw_u5_pop, 4),
    snap_5_17_pct        = round(sw_5_17 / sw_5_17_pop, 4),
    snap_18_59_pct       = round(sw_18_59 / sw_18_59_pop, 4),
    snap_60p_pct         = round(sw_60p / sw_60p_pop, 4),
    snap_kids_60p_share  = round((sw_kids + sw_60p) / sw_ind, 4),
    snap_ben_sum         = round(sw_ben, 0),
    snap_ben_annual      = round(sw_ben * 12, 0),
    snap_annual_pc       = round((sw_ben * 12) / sw_pop, 1),
    snap_ben_avg_hh      = round(sw_ben / sw_hh, 2),
    snap_ben_per_ind     = round(sw_ben / sw_ind, 2),
    snap_ind_aug25       = as.integer(sw_ind_a25),
    snap_ind_chg_15m     = as.integer(sw_ind - sw_ind_a25),
    snap_ind_pct_chg_15m = round((sw_ind - sw_ind_a25) / sw_ind_a25, 4),
    snap_hh_pct_chg_15m  = round((sw_hh - sw_hh_a25) / sw_hh_a25, 4),
    snap_ben_chg_15m     = round(sw_ben - sw_ben_a25, 0),
    snap_ben_ann_chg_15m = round((sw_ben - sw_ben_a25) * 12, 0),
    snap_ben_pct_chg_15m = round((sw_ben - sw_ben_a25) / sw_ben_a25, 4),
    snap_hom_pct_chg_15m = round((sw_hom - sw_hom_a25) / sw_hom_a25, 4),
    snap_dis_pct_chg_15m = round((sw_dis - sw_dis_a25) / sw_dis_a25, 4),
    saipe_2019           = as.integer(sum(cty$saipe_snap_2019)),
    saipe_2024           = as.integer(sum(cty$saipe_snap_2024)),
    acs_hh_kids_snap_pct = round(st_acs$acs_hh_kids_snap_pct, 4),
    acs_working_fam_pct  = round(st_acs$acs_snap_fam_working_pct, 4)
  )

  # 2. Peer-tier benchmarks (OMB 2023)
  peer_tiers <- cty |>
    group_by(peer_tier) |>
    summarise(
      n_counties            = n(),
      pop_total             = as.integer(sum(pop_total_2025)),
      pop_0_17              = as.integer(sum(pop_0_17_2025)),
      snap_kids             = as.integer(sum(snap_kids_0_17_nov26)),
      snap_kids_share_state = round(sum(snap_kids_0_17_nov26) / sw_kids, 4),
      snap_kids_pct         = round(sum(snap_kids_0_17_nov26) / sum(pop_0_17_2025), 4),
      snap_pop_pct          = round(sum(snap_ind_nov26) / sum(pop_total_2025), 4),
      snap_annual_pc        = round(sum(snap_annualized_dollars_nov26) / sum(pop_total_2025), 1),
      snap_pct_chg_15m      = round((sum(snap_ind_nov26) - sum(snap_ind_aug25)) / sum(snap_ind_aug25), 4),
      acs_working_pct       = round(sum(acs_snap_fam_working) / sum(acs_snap_fam_total), 4),
      .groups = "drop"
    ) |>
    mutate(order_k = match(peer_tier, c("Micropolitan", "Rural-Frontier", "Urban (Metropolitan)"))) |>
    arrange(order_k) |>
    select(-order_k)

  # 3. 36 county objects (SNAP-only, clean flat structure)
  counties_list <- lapply(seq_len(nrow(cty)), function(i) {
    r <- cty[i, ]
    list(
      fips       = r$fips,
      name       = r$county_name,
      abbr       = r$abbr,
      tile       = list(x = r$tx, y = r$ty),
      region     = r$region,
      peer_tier  = r$peer_tier,
      small_flag = isTRUE(r$small_county_flag),
      wave1_flag = isTRUE(r$odhs_wave1_workrule_county),
      pop = list(
        total  = as.integer(r$pop_total_2025),
        u18    = as.integer(r$pop_0_17_2025),
        u5     = as.integer(r$pop_0_4_2025),
        a5_17  = as.integer(r$pop_5_17_2025),
        a18_59 = as.integer(r$pop_18_59_2025),
        a60p   = as.integer(r$pop_60p_2025)
      ),
      snap = list(
        ind                 = as.integer(r$snap_ind_nov26),
        hh                  = as.integer(r$snap_hh_nov26),
        kids                = as.integer(r$snap_kids_0_17_nov26),
        u5                  = as.integer(r$snap_age0_4_nov26),
        a5_17               = as.integer(r$snap_age5_17_nov26),
        a18_59              = as.integer(r$snap_age18_59_nov26),
        a60p                = as.integer(r$snap_age60p_nov26),
        disabled            = as.integer(r$snap_disabled_nov26),
        homeless            = as.integer(r$snap_homeless_nov26),
        homeless_aug25      = as.integer(r$snap_homeless_aug25),
        homeless_small_flag = isTRUE(r$snap_homeless_aug25 < 20L),
        students            = as.integer(r$snap_students_nov26),
        pop_pct             = r$snap_pop_pct_nov26,
        kids_pct            = r$snap_kids_pct_nov26,
        u5_pct              = r$snap_age0_4_pct_nov26,
        a5_17_pct           = r$snap_age5_17_pct_nov26,
        a18_59_pct          = r$snap_18_59_pct_nov26,
        a60p_pct            = r$snap_60p_pct_nov26,
        kids_share          = r$snap_kids_share_of_caseload,
        kids_60p_share      = r$snap_kids_60p_share_nov26,
        ben_sum             = round(r$snap_ben_sum_nov26, 0),
        ben_annual          = round(r$snap_annualized_dollars_nov26, 0),
        ben_pc              = r$snap_annual_pc_nov26,
        ben_avg_hh          = r$snap_ben_avg_hh_nov26,
        ben_per_ind         = r$snap_ben_per_person_nov26,
        unemp               = round(r$unemp_rate_oct26, 4),
        ind_aug25           = as.integer(r$snap_ind_aug25),
        ind_chg_15m         = as.integer(r$snap_ind_chg_aug25_nov26),
        ind_pct_15m         = r$snap_ind_pct_chg_aug25_nov26,
        hh_pct_15m          = r$snap_hh_pct_chg_aug25_nov26,
        ben_chg_15m         = round(r$snap_ben_sum_chg_aug25_nov26, 0),
        ben_pct_15m         = r$snap_ben_sum_pct_chg_aug25_nov26,
        hom_pct_15m         = r$snap_homeless_pct_chg_aug25_nov26,
        saipe_19            = as.integer(r$saipe_snap_2019),
        saipe_24            = as.integer(r$saipe_snap_2024)
      ),
      acs = list(
        hh_kids_snap_pct     = r$acs_hh_kids_snap_pct,
        hh_kids_snap_moe     = r$acs_hh_kids_snap_pct_moe,
        working_fam_pct      = r$acs_snap_fam_working_pct,
        working_fam_moe      = r$acs_snap_fam_working_pct_moe,
        working_fam_high_moe = isTRUE(r$acs_snap_fam_working_pct_moe >= 0.10),
        high_moe_flag        = isTRUE(r$acs_hh_kids_snap_rel_moe >= 0.20)
      ),
      ranks = list(
        kids_snap = as.integer(r$rank_snap_kids_pct),
        pop_snap  = as.integer(r$rank_snap_pop_pct),
        ben_pc    = as.integer(r$rank_ben_pc),
        drop_15m  = as.integer(r$rank_drop_15m)
      )
    )
  })

  # 4. USDA FNS Statewide Monthly Series (Oct 2018 - Sep 2026, excluding Jan-Feb 2019 shutdown quirk)
  fns_raw <- fns |>
    filter(!shutdown_early_issuance_flag) |>
    arrange(date)

  fns_monthly <- fns_raw |>
    transmute(
      ym      = as.integer(yyyymm),
      lbl     = format(as.Date(date), "%b %Y"),
      date    = format(as.Date(date), "%Y-%m-%d"),
      ind     = as.integer(round(ind)),
      hh      = as.integer(round(hh)),
      cost_m  = round(cost / 1e6, 2),
      per_hh  = round(cost_per_hh, 2),
      per_ind = round(cost_per_ind, 2),
      ea      = as.logical(ea_active_flag)
    )

  # 5. ODHS Statewide Monthly Series (Aug 2025 - Nov 2026; NO historical age0_4/age5_17)
  odhs_sw <- audit$odhs_sw_monthly |>
    arrange(yyyymm) |>
    transmute(
      ym       = as.integer(yyyymm),
      lbl      = format(as.Date(date), "%b %Y"),
      date     = format(as.Date(date), "%Y-%m-%d"),
      ind      = as.integer(ind),
      hh       = as.integer(hh),
      ben_m    = round(ben_sum / 1e6, 2),
      ben_avg  = round(ben_avg_hh, 2),
      homeless = as.integer(homeless),
      disabled = as.integer(disabled)
    )

  # 6. Per-county SNAP History (SAIPE Jul 2019-2024 + ODHS Monthly Aug 2025-Nov 2026)
  county_series <- list()
  for (fp in cty$fips) {
    sub_s <- hist |> filter(fips == fp, source == "Census SAIPE (July Admin)") |> arrange(date)
    sub_o <- hist |> filter(fips == fp, source == "Oregon ODHS (Monthly Admin)") |> arrange(date)
    county_series[[fp]] <- list(
      saipe = lapply(seq_len(nrow(sub_s)), function(k) {
        list(
          yr  = as.integer(sub_s$yyyymm[k] %/% 100L),
          dt  = format(sub_s$date[k], "%Y-%m-%d"),
          ind = as.integer(sub_s$ind[k])
        )
      }),
      odhs = lapply(seq_len(nrow(sub_o)), function(k) {
        list(
          ym      = as.integer(sub_o$yyyymm[k]),
          dt      = format(sub_o$date[k], "%Y-%m-%d"),
          lbl     = format(sub_o$date[k], "%b %Y"),
          ind     = as.integer(sub_o$ind[k]),
          hh      = as.integer(sub_o$hh[k]),
          ben_sum = round(sub_o$ben_sum[k], 0),
          ben_avg = round(sub_o$ben_avg_hh[k], 2)
        )
      })
    )
  }

  # 7. Shock 1 summary computed directly from raw unrounded USDA FNS dollars
  fy19_raw  <- fns_raw |> filter(yyyymm >= 201810L, yyyymm <= 201909L)
  feb23_raw <- fns_raw |> filter(yyyymm == 202302L)
  mar23_raw <- fns_raw |> filter(yyyymm == 202303L)
  peak_raw  <- fns_raw |> slice_max(ind, n = 1, with_ties = FALSE)

  shock1 <- list(
    fy19_cost_m       = round(mean(fy19_raw$cost) / 1e6, 1),
    fy19_per_hh       = round(mean(fy19_raw$cost_per_hh), 2),
    fy19_ind          = as.integer(round(mean(fy19_raw$ind))),
    feb23_cost_m      = round(feb23_raw$cost[1] / 1e6, 2),
    feb23_per_hh      = round(feb23_raw$cost_per_hh[1], 2),
    feb23_ind         = as.integer(round(feb23_raw$ind[1])),
    mar23_cost_m      = round(mar23_raw$cost[1] / 1e6, 2),
    mar23_per_hh      = round(mar23_raw$cost_per_hh[1], 2),
    mar23_ind         = as.integer(round(mar23_raw$ind[1])),
    drop_cost_m       = round((mar23_raw$cost[1] - feb23_raw$cost[1]) / 1e6, 1),
    drop_cost_pct     = round((mar23_raw$cost[1] - feb23_raw$cost[1]) / feb23_raw$cost[1], 4),
    drop_per_hh       = round(mar23_raw$cost_per_hh[1] - feb23_raw$cost_per_hh[1], 2),
    mar23_ind_chg     = as.integer(round(mar23_raw$ind[1] - feb23_raw$ind[1])),
    peak_ind          = as.integer(round(peak_raw$ind[1])),
    peak_lbl          = format(as.Date(peak_raw$date[1]), "%b %Y"),
    peak_date         = format(as.Date(peak_raw$date[1]), "%Y-%m-%d"),
    saipe_counties_up = as.integer(sum(cty$saipe_snap_2024 > cty$saipe_snap_2019))
  )

  # 8. Shock 2 summary computed directly from ODHS statewide totals
  aug25_ind <- odhs_sw$ind[odhs_sw$ym == 202508L][1]
  dec25_ind <- odhs_sw$ind[odhs_sw$ym == 202512L][1]
  nov26_ind <- odhs_sw$ind[odhs_sw$ym == 202611L][1]
  tot_drop  <- nov26_ind - aug25_ind

  shock2 <- list(
    aug25_ind       = as.integer(aug25_ind),
    dec25_ind       = as.integer(dec25_ind),
    nov26_ind       = as.integer(nov26_ind),
    drop_2025_n     = as.integer(dec25_ind - aug25_ind),
    drop_2025_share = round((dec25_ind - aug25_ind) / tot_drop, 4),
    drop_2026_n     = as.integer(nov26_ind - dec25_ind),
    drop_2026_share = round((nov26_ind - dec25_ind) / tot_drop, 4),
    counties_down   = as.integer(sum(cty$snap_ind_chg_aug25_nov26 < 0)),
    unemp_corr_r    = round(cor(cty$snap_ind_pct_chg_aug25_nov26, cty$unemp_rate_oct26, use = "complete.obs"), 3)
  )

  bundle <- list(
    meta = list(
      generated_at     = format(Sys.Date(), "%Y-%m-%d"),
      odhs_latest      = "November 2026",
      odhs_unemp_month = "October 2026",
      odhs_span        = "Aug 2025 - Nov 2026",
      fns_span         = "Oct 2018 - Sep 2026",
      saipe_span       = "Jul 2019 - Jul 2024",
      acs_span         = "2020-2024 5-Year",
      pep_vintage      = "Vintage 2025"
    ),
    statewide     = statewide,
    shock1        = shock1,
    shock2        = shock2,
    peer_tiers    = peer_tiers,
    counties      = counties_list,
    fns_monthly   = fns_monthly,
    odhs_sw       = odhs_sw,
    county_series = county_series
  )

  js_payload <- paste0(
    "// Auto-generated by projects/oregon-snap/build_data_bundle.R\n",
    "// R-computed Oregon SNAP Participation bundle (36 counties, 4 views).\n",
    "window.FOOD_DATA = ",
    toJSON(bundle, auto_unbox = TRUE, null = "null", na = "null", digits = 4),
    ";\n"
  )

  writeLines(js_payload, out_js, useBytes = TRUE)
  sz_kb <- round(file.info(out_js)$size / 1024, 1)
  message(sprintf("Built %s (%.1f KB) - 36 counties, %d FNS months, %d ODHS months (SNAP-only).",
                  basename(out_js), sz_kb, nrow(fns_monthly), nrow(odhs_sw)))
  invisible(out_js)
}

if (sys.nframe() == 0L) {
  build_food_bundle()
}
