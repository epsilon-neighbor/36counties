Oregon DELC Manual Power BI Export Dropzone
------------------------------------------
DELC publishes live licensing (CCLD), Preschool Promise (PSP), and OPK/Head Start
counts via Power BI Government dashboards at: https://www.oregon.gov/delc/data/Pages/default.aspx

To override the December 2024 OSU OCCRP/DELC benchmark figures with a newer snapshot:
1. Export county tables from Power BI ('Export data -> Summarized data' as CSV/XLSX).
2. Save populated CSVs matching the *_template.csv headers without '_template' in the filename:
   - delc_ccld_licensing.csv
   - delc_preschool_promise.csv
   - delc_opk_head_start.csv
3. Re-run data_prep.R; the pipeline will validate FIPS/county keys and ingest them automatically.
