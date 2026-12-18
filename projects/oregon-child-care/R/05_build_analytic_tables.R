# ---------------------------------------------------------------------------
# 05_build_analytic_tables.R — Join, Compute R-Auditable Metrics & Export CSVs
# ---------------------------------------------------------------------------

build_and_export_tables <- function(spine, acs_list, occrp_list, delc_df, out_dir = "data") {
  dir.create(out_dir, recursive = TRUE, showWarnings = FALSE)

  counties <- spine |>
    dplyr::left_join(acs_list$counties |> dplyr::select(-county_acs), by = "fips") |>
    dplyr::left_join(occrp_list$counties, by = "county") |>
    dplyr::left_join(delc_df, by = c("fips", "county")) |>
    dplyr::mutate(
      # Implied children per regulated slot (100 / access_pct)
      children_per_slot_0_2 = dplyr::if_else(access_pct_0_2 > 0, round(100 / access_pct_0_2, 1), NA_real_),
      children_per_slot_3_5 = dplyr::if_else(access_pct_3_5 > 0, round(100 / access_pct_3_5, 1), NA_real_),
      children_per_slot_0_5 = dplyr::if_else(access_pct_0_5 > 0, round(100 / access_pct_0_5, 1), NA_real_),
      access_gap_pp         = access_pct_3_5 - access_pct_0_2,

      # Official OSU OCCRP 2024 Desert Classifications (3:1 threshold = 33.3% access):
      # Rounded integer percentages at 33% (Marion/Morrow for 3-5; Jefferson/Klamath for 0-5)
      # fall just below 33.33% in OSU Figure 3 (34 0-2 deserts; 9 3-5 deserts; 23 0-5 deserts).
      desert_0_2 = access_pct_0_2 <= 33,
      desert_3_5 = access_pct_3_5 <= 33,
      desert_0_5 = access_pct_0_5 <= 33,
      desert_severity_0_2 = dplyr::case_when(
        access_pct_0_2 <= 10 ~ "Severe Desert (0-10%)",
        access_pct_0_2 <= 33 ~ "Desert (11-33%)",
        TRUE                 ~ "Non-Desert (>33%)"
      ),

      # Infant Center Monthly Tuition: County Table C2 median where reported,
      # otherwise OSU Appendix E/F Geographic Price Cluster 50th-percentile benchmark.
      infant_center_monthly_eff = dplyr::coalesce(center_infant_monthly, cluster_center_infant_monthly),
      price_source_flag = dplyr::if_else(
        !is.na(center_infant_monthly),
        "County center median",
        paste0("OSU Cluster ", price_cluster_cc, " benchmark")
      ),
      infant_home_monthly_eff = dplyr::coalesce(
        large_home_infant_monthly,
        small_home_infant_monthly,
        cluster_small_home_infant_monthly
      ),

      infant_center_annual  = infant_center_monthly_eff * 12,
      infant_burden_pct     = round(100 * infant_center_annual / acs_mfi_with_children, 1),
      infant_home_burden_pct = round(100 * (infant_home_monthly_eff * 12) / acs_mfi_with_children, 1),
      hhs_multiple          = round(infant_burden_pct / 7.0, 2),
      meets_hhs_7pct        = infant_burden_pct <= 7.0,

      # Regulated 0-5 Funding Mix (OSU Table 2)
      private_slots_0_5 = reg_slots_0_5 - public_slots_0_5,
      share_public_0_5  = round(100 * public_slots_0_5 / reg_slots_0_5, 1),
      share_private_0_5 = round(100 * private_slots_0_5 / reg_slots_0_5, 1),

      # All-Age Provider Setting Mix (OSU Supply p. 3)
      home_based_slots      = cert_family_slots + reg_family_slots,
      exempt_recorded_slots = exempt_center_slots + recorded_slots + exempt_family_slots,
      share_cert_center     = round(100 * cert_center_slots / total_all_slots, 1),
      share_home_based      = round(100 * home_based_slots / total_all_slots, 1),
      share_exempt_recorded = round(100 * exempt_recorded_slots / total_all_slots, 1),
      licensed_total_slots  = cert_center_slots + home_based_slots,
      home_share_of_licensed = dplyr::if_else(
        licensed_total_slots > 0,
        round(100 * home_based_slots / licensed_total_slots, 1),
        NA_real_
      )
    )

  burden_median_ref <- stats::median(counties$infant_burden_pct)

  counties <- counties |>
    dplyr::mutate(
      affordability_quadrant = dplyr::case_when(
        access_pct_0_5 <= 33 & infant_burden_pct >= burden_median_ref ~ "Scarce supply, higher cost burden",
        access_pct_0_5 >  33 & infant_burden_pct >= burden_median_ref ~ "Stronger supply, higher cost burden",
        access_pct_0_5 <= 33 & infant_burden_pct <  burden_median_ref ~ "Scarce supply, lower relative burden",
        TRUE                                                          ~ "Stronger supply, lower relative burden"
      )
    ) |>
    dplyr::arrange(county)

  # Verify exact match with OSU Deserts 2024 Figure 3 & HHS 7% check
  stopifnot(
    nrow(counties) == 36L,
    sum(counties$desert_0_2) == 34L,
    sum(counties$desert_3_5) == 9L,
    sum(counties$desert_0_5) == 23L,
    sum(counties$meets_hhs_7pct) == 0L,
    !any(is.na(counties$infant_burden_pct))
  )

  # --- Export 1: County Master CSV -----------------------------------------
  readr::write_csv(counties, file.path(out_dir, "oregon_child_care_counties.csv"))

  # --- Export 2: Early Learning Hub Summary CSV (16 rows) -------------------
  hubs <- counties |>
    dplyr::group_by(early_learning_hub) |>
    dplyr::summarise(
      n_counties                = dplyr::n(),
      counties_list             = paste(county, collapse = ", "),
      acs_pop_under_5           = sum(acs_pop_under_5),
      reg_slots_0_2             = sum(reg_slots_0_2),
      public_slots_0_2          = sum(public_slots_0_2),
      reg_slots_3_5             = sum(reg_slots_3_5),
      public_slots_3_5          = sum(public_slots_3_5),
      reg_slots_0_5             = sum(reg_slots_0_5),
      public_slots_0_5          = sum(public_slots_0_5),
      pct_public_0_5            = round(100 * sum(public_slots_0_5) / sum(reg_slots_0_5), 1),
      cert_center_slots         = sum(cert_center_slots),
      home_based_slots          = sum(home_based_slots),
      exempt_recorded_slots     = sum(exempt_recorded_slots),
      total_all_slots           = sum(total_all_slots),
      median_access_0_2         = round(stats::median(access_pct_0_2), 1),
      median_access_3_5         = round(stats::median(access_pct_3_5), 1),
      median_infant_monthly_eff = round(stats::median(infant_center_monthly_eff), 0),
      median_mfi_with_children  = round(stats::median(acs_mfi_with_children), 0),
      median_infant_burden_pct  = round(stats::median(infant_burden_pct), 1),
      n_infant_deserts          = sum(desert_0_2),
      n_preschool_deserts       = sum(desert_3_5),
      .groups = "drop"
    ) |>
    dplyr::arrange(early_learning_hub)

  stopifnot(nrow(hubs) == 16L)
  readr::write_csv(hubs, file.path(out_dir, "oregon_child_care_hubs.csv"))

  # --- Export 3: Long Provider & Funding Mix CSV (180 rows) -----------------
  funding_long <- counties |>
    dplyr::select(
      fips, county, early_learning_hub, peer_tier,
      `Publicly funded`     = public_slots_0_5,
      `Private-pay regulated` = private_slots_0_5
    ) |>
    tidyr::pivot_longer(
      cols      = c(`Publicly funded`, `Private-pay regulated`),
      names_to  = "category",
      values_to = "slots"
    ) |>
    dplyr::group_by(fips) |>
    dplyr::mutate(
      panel     = "Regulated Funding Mix (Ages 0-5)",
      tot_slots = sum(slots),
      share_pct = round(100 * slots / tot_slots, 1)
    ) |>
    dplyr::ungroup()

  setting_long <- counties |>
    dplyr::select(
      fips, county, early_learning_hub, peer_tier,
      `Certified Centers`            = cert_center_slots,
      `Home-Based Family (Cert/Reg)` = home_based_slots,
      `Exempt & Recorded Programs`   = exempt_recorded_slots
    ) |>
    tidyr::pivot_longer(
      cols      = c(`Certified Centers`, `Home-Based Family (Cert/Reg)`, `Exempt & Recorded Programs`),
      names_to  = "category",
      values_to = "slots"
    ) |>
    dplyr::group_by(fips) |>
    dplyr::mutate(
      panel     = "Provider Setting Mix (All Ages)",
      tot_slots = sum(slots),
      share_pct = round(100 * slots / tot_slots, 1)
    ) |>
    dplyr::ungroup()

  provider_mix <- dplyr::bind_rows(funding_long, setting_long) |>
    dplyr::select(fips, county, early_learning_hub, peer_tier, panel, category, slots, tot_slots, share_pct) |>
    dplyr::arrange(panel, county, category)

  stopifnot(nrow(provider_mix) == 180L)
  readr::write_csv(provider_mix, file.path(out_dir, "oregon_child_care_provider_mix.csv"))

  # --- Export 4: Deserts 2018-2024 History CSV (144 rows) -------------------
  deserts_hist <- occrp_list$history |>
    dplyr::left_join(spine |> dplyr::select(fips, county, early_learning_hub, peer_tier), by = "county") |>
    dplyr::select(fips, county, early_learning_hub, peer_tier, year, access_pct_0_2, access_pct_3_5, access_pct_0_5) |>
    dplyr::arrange(county, year)

  stopifnot(nrow(deserts_hist) == 144L)
  readr::write_csv(deserts_hist, file.path(out_dir, "oregon_child_care_deserts_history.csv"))

  # --- Export 5: Statewide Benchmarks CSV (1 row) ---------------------------
  state_bench <- dplyr::bind_cols(occrp_list$state, acs_list$state) |>
    dplyr::mutate(
      or_infant_burden_pct = round(100 * (or_center_infant_monthly * 12) / acs_or_mfi_with_children, 1),
      or_burden_median_36  = burden_median_ref,
      n_infant_deserts     = sum(counties$desert_0_2),
      n_preschool_deserts  = sum(counties$desert_3_5),
      n_overall_deserts    = sum(counties$desert_0_5),
      n_meet_hhs_7pct      = sum(counties$meets_hhs_7pct)
    )
  readr::write_csv(state_bench, file.path(out_dir, "oregon_statewide_benchmarks.csv"))

  message(
    "Exported 5 CSVs to ", out_dir, "/ | Deserts: ",
    sum(counties$desert_0_2), " (0-2), ",
    sum(counties$desert_3_5), " (3-5), ",
    sum(counties$desert_0_5), " (0-5) | Meet HHS 7%: ",
    sum(counties$meets_hhs_7pct)
  )

  invisible(list(counties = counties, hubs = hubs, provider_mix = provider_mix, history = deserts_hist, state = state_bench))
}
