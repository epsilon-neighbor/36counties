# ---------------------------------------------------------------------------
# 04_ingest_delc_programs.R — Oregon DELC CCLD, Preschool Promise & OPK Schema
#
# Oregon DELC hosts live CCLD, Preschool Promise, and OPK/Head Start tables
# inside embedded Power BI Government dashboards (no public CSV/API endpoint).
# This module scaffolds expected schemas in raw/delc_manual/, ingests manual
# exports if supplied, and otherwise flags OSU OCCRP Dec 2024 DELC/R&R
# benchmark figures cleanly.
# ---------------------------------------------------------------------------

scaffold_delc_manual_schemas <- function(manual_dir = file.path("raw", "delc_manual")) {
  dir.create(manual_dir, recursive = TRUE, showWarnings = FALSE)

  ccld_tpl <- file.path(manual_dir, "delc_ccld_licensing_template.csv")
  if (!file.exists(ccld_tpl)) {
    writeLines(
      "fips,county,snapshot_date,certified_center_facilities,certified_center_capacity,certified_family_facilities,certified_family_capacity,registered_family_facilities,registered_family_capacity",
      ccld_tpl
    )
  }

  psp_tpl <- file.path(manual_dir, "delc_preschool_promise_template.csv")
  if (!file.exists(psp_tpl)) {
    writeLines(
      "fips,county,program_year,psp_awarded_slots,psp_enrolled_children",
      psp_tpl
    )
  }

  opk_tpl <- file.path(manual_dir, "delc_opk_head_start_template.csv")
  if (!file.exists(opk_tpl)) {
    writeLines(
      "fips,county,program_year,opk_slots,federal_head_start_slots,early_head_start_slots",
      opk_tpl
    )
  }

  readme_txt <- file.path(manual_dir, "_SCHEMA_README.txt")
  if (!file.exists(readme_txt)) {
    writeLines(c(
      "Oregon DELC Manual Power BI Export Dropzone",
      "------------------------------------------",
      "DELC publishes live licensing (CCLD), Preschool Promise (PSP), and OPK/Head Start",
      "counts via Power BI Government dashboards at: https://www.oregon.gov/delc/data/Pages/default.aspx",
      "",
      "To override the December 2024 OSU OCCRP/DELC benchmark figures with a newer snapshot:",
      "1. Export county tables from Power BI ('Export data -> Summarized data' as CSV/XLSX).",
      "2. Save populated CSVs matching the *_template.csv headers without '_template' in the filename:",
      "   - delc_ccld_licensing.csv",
      "   - delc_preschool_promise.csv",
      "   - delc_opk_head_start.csv",
      "3. Re-run data_prep.R; the pipeline will validate FIPS/county keys and ingest them automatically."
    ), readme_txt)
  }
}

ingest_delc_programs <- function(spine, manual_dir = file.path("raw", "delc_manual")) {
  scaffold_delc_manual_schemas(manual_dir)

  ccld_live <- file.path(manual_dir, "delc_ccld_licensing.csv")
  psp_live  <- file.path(manual_dir, "delc_preschool_promise.csv")
  opk_live  <- file.path(manual_dir, "delc_opk_head_start.csv")

  has_ccld <- file.exists(ccld_live)
  has_psp  <- file.exists(psp_live)
  has_opk  <- file.exists(opk_live)

  out <- spine |>
    dplyr::select(fips, county) |>
    dplyr::mutate(
      delc_ccld_source = if (has_ccld) "Manual DELC Power BI Export" else "OSU OCCRP Dec 2024 Benchmark (DELC/R&R)",
      delc_public_source = if (has_psp && has_opk) "Manual DELC Power BI Export" else "OSU OCCRP Dec 2024 Benchmark (OPK/PSP/Head Start combined)",
      delc_psp_slots = NA_real_,
      delc_opk_hs_slots = NA_real_
    )

  if (has_psp) {
    psp_df <- readr::read_csv(psp_live, show_col_types = FALSE) |>
      dplyr::mutate(fips = as.character(fips))
    stopifnot(all(c("fips", "psp_awarded_slots") %in% names(psp_df)))
    out <- out |>
      dplyr::left_join(psp_df |> dplyr::select(fips, psp_awarded_slots), by = "fips") |>
      dplyr::mutate(delc_psp_slots = psp_awarded_slots) |>
      dplyr::select(-psp_awarded_slots)
  }

  if (has_opk) {
    opk_df <- readr::read_csv(opk_live, show_col_types = FALSE) |>
      dplyr::mutate(fips = as.character(fips))
    stopifnot(all(c("fips", "opk_slots", "federal_head_start_slots") %in% names(opk_df)))
    out <- out |>
      dplyr::left_join(
        opk_df |>
          dplyr::transmute(
            fips,
            opk_hs_tot = dplyr::coalesce(opk_slots, 0) +
              dplyr::coalesce(federal_head_start_slots, 0) +
              dplyr::coalesce(early_head_start_slots, 0)
          ),
        by = "fips"
      ) |>
      dplyr::mutate(delc_opk_hs_slots = opk_hs_tot) |>
      dplyr::select(-opk_hs_tot)
  }

  message("DELC status: ", unique(out$delc_ccld_source), " | ", unique(out$delc_public_source))
  out
}
