# ==============================================================================
# build_data_bundle.R
# Pre-computes a compact, self-contained browser data bundle (ki_bundle.js)
# from oha_kindergarten_county_2026.csv, oha_kindergarten_county_annual.csv,
# and oha_kindergarten_statewide_annual.csv so the Kindergarten Immunization
# County Explorer runs instantaneously in the browser with zero R server.
# ==============================================================================

build_ki_bundle <- function(
  county_2026_csv  = "oha_kindergarten_county_2026.csv",
  county_ann_csv   = "oha_kindergarten_county_annual.csv",
  statewide_csv    = "oha_kindergarten_statewide_annual.csv",
  out_js           = "ki_bundle.js"
) {
  suppressPackageStartupMessages({
    library(dplyr)
    library(readr)
    library(jsonlite)
  })

  c26   <- readr::read_csv(county_2026_csv, show_col_types = FALSE) |> dplyr::arrange(county_name)
  cann  <- readr::read_csv(county_ann_csv,  show_col_types = FALSE) |> dplyr::arrange(county_name, school_year_end)
  swann <- readr::read_csv(statewide_csv,   show_col_types = FALSE) |> dplyr::arrange(school_year_end)

  county_list <- c26 |>
    dplyr::select(
      fips, county_name, lpha_name, is_combined_lpha, county_tier,
      enrollment_2026, n_sites_2026, small_cohort_flag
    )

  sw_2026 <- swann |>
    dplyr::filter(school_year_end == 2026L) |>
    as.list()

  # Clean vaccine metadata list for JS rendering (no hardcoded math in JS)
  vaccine_meta <- list(
    list(key = "mmr2",      label = "MMR (2 doses)",       cov_col = "mmr2_pct",      nme_col = "nme_mmr2_pct",      threshold = 0.95, note = "95% community-protection benchmark"),
    list(key = "mmr1",      label = "MMR (1 dose)",        cov_col = "mmr1_pct",      nme_col = "nme_mmr1_pct",      threshold = 0.95, note = "First measles-mumps-rubella dose"),
    list(key = "dtap",      label = "DTaP (5 doses)",      cov_col = "dtap_pct",      nme_col = "nme_dtap_pct",      threshold = 0.95, note = "Diphtheria, tetanus, pertussis"),
    list(key = "polio",     label = "Polio (4 doses)",     cov_col = "polio_pct",     nme_col = "nme_polio_pct",     threshold = 0.95, note = "Inactivated poliovirus"),
    list(key = "varicella", label = "Varicella (1 dose)",  cov_col = "varicella_pct", nme_col = "nme_varicella_pct", threshold = 0.95, note = "Chickenpox"),
    list(key = "hepb",      label = "Hepatitis B",         cov_col = "hepb_pct",      nme_col = "nme_hepb_pct",      threshold = 0.95, note = "3-dose series"),
    list(key = "hepa",      label = "Hepatitis A",         cov_col = "hepa_pct",      nme_col = "nme_hepa_pct",      threshold = 0.95, note = "2-dose series"),
    list(key = "complete",  label = "All Required (Complete)", cov_col = "complete_pct", nme_col = "nme_any_pct",    threshold = 0.95, note = "Up to date on every required vaccine")
  )

  bundle <- list(
    generated_at     = format(Sys.time(), "%Y-%m-%d %H:%M:%S"),
    years            = swann$school_year,
    county_list      = county_list,
    statewide_2026   = sw_2026,
    statewide_annual = swann,
    counties_2026    = c26,
    county_annual    = cann,
    vaccine_meta     = vaccine_meta
  )

  json_txt <- jsonlite::toJSON(bundle, auto_unbox = TRUE, na = "null", digits = 6)
  writeLines(paste0("window.KI_DATA = ", json_txt, ";"), out_js, useBytes = TRUE)
  message(sprintf("Wrote %s (%.1f KB)", out_js, file.info(out_js)$size / 1024))
  invisible(out_js)
}

if (sys.nframe() == 0L) {
  build_ki_bundle()
}
