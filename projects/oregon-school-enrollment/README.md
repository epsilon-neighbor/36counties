# Oregon School Enrollment (2016–17 through 2025–26)

**What this is:** A 10-year school- and district-level dataset of official Oregon Department of Education (ODE) Fall Membership K–12 enrollment across all 36 counties and 197 school districts.

**Source:** [Oregon Department of Education (ODE) Fall Membership Reports](https://www.oregon.gov/ode/transparency/Pages/default.aspx) (first school day of October, 2016–2025).

**Snapshot:** Fall 2025–26 (10-year panel: 2016–17 through 2025–26).

## Files

| File | Description |
| :--- | :--- |
| `../../data/oregon-school-enrollment/oregon-school-enrollment.csv` | Canonical cleaned wide panel (14,618 rows × 64 columns), reconciled to 0 students against official ODE statewide totals (published at `/data/oregon-school-enrollment/`) |
| `ode_school_enrollment_panel.rds` | Native R binary version with preserved column types |
| `scripts/01_download_ode_enrollment.R` | Downloads the 10 official ODE Fall Membership `.xlsx` workbooks |
| `scripts/02_clean_ode_enrollment.R` | Tidyverse standardization, school-level classification, and `stopifnot()` reconciliation checks |
| `build_data_bundle.R` | Builds the compact `enrollment_bundle.js` used by the serverless browser dashboard |
| `index.qmd` | The 4-view 36 Counties Quarto page |
