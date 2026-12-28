# Oregon Kindergarten Immunizations & Non-Medical Exemptions (2019-20 to 2025-26)

Published brief and 36-county interactive explorer for `36counties.org` tracking county-level kindergarten immunization coverage and non-medical exemptions across Oregon.

## Data Provenance

- **Source:** Oregon Health Authority (OHA), Oregon Immunization Program — *Oregon School Immunization and Exemption Rates* Tableau Public workbook (`https://public.tableau.com/app/profile/oregon.immunization.program/viz/OregonSchoolImmunizationandExemptionRates/School-leveldata`, May 2026 release).
- **Views Extracted:**
  - `Kimmunizations` (`vaccine by year`, `census_imm`, `Map-complete`)
  - `Kexemptions-any` (`NME by year`, `2022 nme rates` for medical exemptions, `Map_nme-any`)

## Geographic Standardization

- All 36 Oregon counties are standardized to 5-digit county FIPS codes (`41001`–`41071`).
- OHA reports 35 Local Public Health Authorities (LPHAs) covering Oregon's 36 counties: 34 single-county agencies (normalizing `"HoodRiver"` to `"Hood River"`) plus `North Central (NCPHD)` covering both **Wasco (`41065`)** and **Sherman (`41055`)**. **Gilliam (`41021`)** also reported under NCPHD through `2021-22` before separating into its own LPHA in `2022-23` (flagged via `historical_ncphd_flag` in `oha_kindergarten_county_annual.csv`).
- Since 2015, OHA includes online/virtual schools in Oregon statewide totals (`37,309` kindergarteners across `1,046` sites in `2025-26`) but excludes them from county LPHA totals (`36,626` across `1,031` sites), leaving `683` kindergarteners across `15` online sites (`37.5%` NME) represented only in statewide figures.
- Cohorts with fewer than 10 enrolled kindergarteners are suppressed by OHA (`Wheeler` in `2020-21`).

## Files

- `data_prep.R`: Fetches, caches (`raw/`), cross-checks, and cleans the 7-year county and statewide datasets.
- `oha_kindergarten_county_2026.csv`: 36-row county snapshot for `2025-26` with coverage, NMEs, 6-year shifts, and ranks.
- `oha_kindergarten_county_annual.csv`: 252-row county-by-year table (`2019-20` through `2025-26`, 36 counties × 7 years).
- `oha_kindergarten_statewide_annual.csv`: 7-row Oregon statewide series (`2019-20` through `2025-26`).
- `build_data_bundle.R` / `ki_bundle.js`: Pre-computed browser data bundle for the 36-county explorer.
- `index.qmd`: Unified tabbed narrative brief and 36-county explorer (`page-layout: full`), styled and powered by `dashboard.css` and `dashboard.js`.

## Refresh

Run from the repository root:

```powershell
$env:FORCE_REFRESH = "1"
Rscript projects/kindergarten-immunizations/data_prep.R
Rscript projects/kindergarten-immunizations/build_data_bundle.R
quarto render
```
