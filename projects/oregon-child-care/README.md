# Oregon's Child Care Landscape (36 Counties)

This folder contains a reproducible R data pipeline and `36counties.org` Quarto data brief examining regulated child care supply, infant and toddler scarcity, family cost burden, and local provider and funding models across all 36 Oregon counties.

## Data Sources

1. **U.S. Census Bureau — 2020–2024 American Community Survey (ACS) 5-Year Estimates**
   - Retrieved via the keyless `data.census.gov` JSON table endpoint (`ACSDT5Y2024.B09001`, `ACSDT5Y2024.B01001`, `ACSDT5Y2024.B19125`).
   - Provides county child populations (ages 0–2, 3–5, and under 5) and median family income with own children under 18 (`B19125_002E`, plus 90% margins of error `B19125_002M`).
2. **U.S. Office of Management and Budget (OMB) Bulletin No. 23-01 (July 2023)**
   - `list1_2023.xlsx` CBSA delineation file (`https://www2.census.gov/programs-surveys/metro-micro/geographies/reference-files/2023/delineation-files/list1_2023.xlsx`).
   - Maps all 36 counties to **Urban (Metropolitan)** (15 counties), **Micropolitan** (13 counties), and **Rural-Frontier** (8 noncore counties).
3. **OSU Oregon Child Care Research Partnership (OCCRP) & Oregon DELC (2024 Reports)**
   - *Oregon's Child Care Deserts 2024* (`https://health.oregonstate.edu/sites/health.oregonstate.edu/files/oregon-child-care-desert-report-2024.pdf`): Regulated access percentages (Table 1), publicly funded slots by age group (Table 2), and 2018–2024 access history (Appendix 1).
   - *2024 Estimated Supply of Child Care and Early Education Programs in Oregon* (`https://health.oregonstate.edu/sites/health.oregonstate.edu/files/estimated-supply-of-oregon-child-care-2024.pdf`): County provider counts and slots by licensing type (Certified Centers, Exempt Centers, Recorded Programs, Certified Family, Registered Family, Exempt Family).
   - *2024 Oregon Child Care Market Price Study* (`https://health.oregonstate.edu/sites/health.oregonstate.edu/files/2024-oregon-market-price-study-main-report.pdf`): County median monthly prices by setting and age (Appendix C, Tables C1–C3) and Geographic Price Cluster medians and ZIP crosswalks (Appendices E & F).
4. **Oregon Department of Early Learning and Care (DELC) Data & Research Portal**
   - `https://www.oregon.gov/delc/data/Pages/default.aspx`
   - Hosts live licensing (CCLD), Preschool Promise, and OPK/Head Start metrics inside embedded Microsoft Power BI Government dashboards (`app.powerbigov.us`) that do not expose public CSV or REST API endpoints.

## Manual DELC Power BI Download Steps (Optional Refresh)

By default, `data_prep.R` uses OSU OCCRP's official December 2024 DELC/R&R compiled benchmark figures (flagged in `delc_ccld_source` and `delc_public_source`). To override those benchmarks with a newer manual export from DELC's live Power BI dashboards:

1. Open [DELC Data and Research](https://www.oregon.gov/delc/data/Pages/default.aspx) in a browser.
2. Open the **CCLD Program Data**, **Preschool Promise**, and **OPK / Head Start** Power BI dashboards.
3. Hover over the county-level table visual in each dashboard, click **More options (`...`) -> Export data -> Summarized data**, and save as CSV.
4. Format the exported files to match the header schemas already scaffolded in `raw/delc_manual/`:
   - `raw/delc_manual/delc_ccld_licensing.csv` (matching `delc_ccld_licensing_template.csv`)
   - `raw/delc_manual/delc_preschool_promise.csv` (matching `delc_preschool_promise_template.csv`)
   - `raw/delc_manual/delc_opk_head_start.csv` (matching `delc_opk_head_start_template.csv`)
5. Re-run `data_prep.R`; `scripts/04_ingest_delc_programs.R` validates the FIPS/county keys and ingests the manual files automatically.

## Exported Reporter-Ready CSVs (`data/` & `/data/oregon-child-care/`)

| File | Rows | Description |
| :--- | ---: | :--- |
| `../../data/oregon-child-care/oregon-child-care.csv` | 36 | Canonical master 36-county dataset with FIPS (`fips`), county name (`county_name`), Early Learning Hub, peer tier, ACS child pop & family income, OCCRP supply, desert flags, infant tuition, HHS 7% burden, and composition shares. |
| `data/oregon_child_care_hubs.csv` | 16 | Regional aggregates across Oregon's 16 Early Learning Hubs. |
| `data/oregon_child_care_provider_mix.csv` | 180 | Long-format composition shares for Funding Mix (ages 0–5) and Provider Setting Mix (all ages). |
| `data/oregon_child_care_deserts_history.csv` | 144 | 2018, 2020, 2022, and 2024 regulated access percentages by county and age group. |
| `data/oregon_statewide_benchmarks.csv` | 1 | Official Oregon statewide totals and medians used for inline report callouts. |

## Reproducing the Pipeline

```powershell
$env:R_LIBS_USER = "C:/Users/brian/AppData/Local/R/win-library/4.6"
& "C:\Program Files\R\R-4.6.1\bin\x64\Rscript.exe" projects/oregon-child-care/data_prep.R
```
