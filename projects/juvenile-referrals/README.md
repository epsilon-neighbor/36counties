# Oregon Juvenile Referrals (OYA JJIS)

**What this is:** Tidy county-level counts of juvenile referrals received by Oregon's 36 county juvenile departments, broken down by most severe original allegation and youth demographics (gender, age at referral, and race/ethnicity).
**Source:** Oregon Youth Authority (OYA), Juvenile Justice Information System (JJIS) Annual [Youth and Referrals Reports](https://www.oregon.gov/oya/jjis/pages/reports.aspx) and [Youth & Referrals Archive](https://www.oregon.gov/oya/jjis/Pages/YouthReferralsReports.aspx), Referrals section (2023–2025).
**Snapshot:** December 2026 (2025 annual report published March 2026)

## Files

| File | What it is |
| --- | --- |
| `../../data/oregon-juvenile-referrals/oregon-juvenile-referrals.csv` | Canonical long tidy dataset of leaf-level referral counts across all 36 Oregon counties (published at `/data/oregon-juvenile-referrals/`) |
| `oregon_youth_pop_10_17.csv` | Oregon county youth population (ages 10–17) by sex and Hispanic-exclusive race/ethnicity for 2023–2025 (U.S. Census PEP Vintage 2025) |
| `data_prep.R` | Pure-R script that downloads (if missing), parses, cross-checks, and tidies the JJIS county PDFs |
| `census_pop_prep.R` | R script that downloads and tidies Census PEP Vintage 2025 county youth population (ages 10–17) |
| `build_data_bundle.R` / `referrals_bundle.js` | Pre-computes all rates, relative rate indices, and client-side data bundle for the dashboard |
| `index.qmd`, `dashboard.js`, `dashboard.css` | Quarto brief and interactive 36-county dashboard |
| `raw/<year>/` | Downloaded source PDFs from OYA JJIS (cached locally, gitignored) |

## Columns (`oregon-juvenile-referrals.csv`)

| Column | Description |
| --- | --- |
| `year` | Calendar reporting year (`2023`, `2024`, `2025`) |
| `county` | Oregon county responsible for handling the referral (36 counties; counties with 0 referrals in a given year have no offense rows) |
| `offense_group` | Top-level grouping (`Criminal`, `Non-Criminal`, `Dependency Status`, `Not Applicable`) |
| `severity_class` | Severity tier (`Felony`, `Misdemeanor`, `Violation`, `Dependency Status`, `Not Applicable`) |
| `crime_category` | Crime category (`Person`, `Property`, `Public Order`, `Substance/Alcohol`, `Criminal Other`, `Marijuana Offenses`, `Violation`, `Dependency Status`, `Not Applicable`) |
| `offense` | Specific leaf offense allegation (e.g., `Assault`, `Theft`, `Runaway`, `Alcohol/MIP`) |
| `demographic_group` | Metric dimension (`Gender`, `Age at Referral`, `Race/Ethnicity`) |
| `demographic_value` | Category within `demographic_group` (e.g., `Female`, `Male`, `12 and Under`, `Asian`, `Hispanic`, `White`) |
| `referrals` | Number of referrals (retains `0` counts for observed offenses) |

## Notes & Caveats

- **Filter to one `demographic_group` when summing:** Each offense row is repeated across three `demographic_group` views (`Gender`, `Age at Referral`, `Race/Ethnicity`). Filter to a single `demographic_group` (e.g., `demographic_group == "Gender"` or `demographic_group == "Race/Ethnicity"`) before summing `referrals` to avoid triple-counting.
- **Unknown age:** A small number of referrals statewide have missing/unknown age at referral, so `Age at Referral` categories can sum to slightly less than `Gender` or `Race/Ethnicity` totals.
- **Dependency status reporting:** Per OYA JJIS methodology, not all Oregon counties enter Dependency status offenses (such as Runaway) into JJIS.
- **Duplicate source labels:** Where JJIS prints two separate rows with the same label under the same parent category (e.g., `Tobacco` under `Violation`), counts are summed so every row key is unique.
