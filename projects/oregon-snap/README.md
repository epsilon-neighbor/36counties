# Oregon SNAP Participation and Food Benefits by County

Published interactive dashboard and reproducible data pipeline for `https://36counties.org/projects/oregon-snap/` (companion dataset at `https://36counties.org/data/oregon-snap/`).

## Data Sources (SNAP-Only)
1. **Oregon ODHS SNAP Public Dashboard:** Monthly 36-county general caseload, benefit dollars, and November 2026 age brackets (Aug 2025–Nov 2026; latest county unemployment rate from Oct 2026).
2. **USDA FNS Monthly Tables (Western Regional Office):** Oregon statewide monthly recipients and benefit issuance (FY 2019–FY 2026, excluding Jan–Feb 2019 federal shutdown early issuance).
3. **U.S. Census Bureau:** SAIPE county SNAP history (July 2019–July 2024), Population Estimates Program (PEP) Vintage 2025 age-group denominators, OMB 2023 metro/micro/rural peer tiers, and ACS 2020–2024 5-Year household estimates (`S2201`, `B22002`).

## Reproducible Pipeline Order
```powershell
Rscript projects/oregon-snap/01_download_data.R
Rscript projects/oregon-snap/data_prep.R
Rscript projects/oregon-snap/build_data_bundle.R
quarto render projects/oregon-snap/index.qmd
```

## Key Outputs
- `oregon_snap_county.csv` — Clean 36-county SNAP-only master table (`fips` `41001`–`41071`; canonical copy published at `data/oregon-snap/oregon-snap.csv`).
- `oregon_snap_county_history.csv` — Combined SAIPE (2019–2024) and ODHS (2025–2026) county history.
- `oregon_snap_statewide_fns_monthly.csv` — USDA FNS Oregon statewide monthly series (FY 2019–FY 2026).
- `snap_audit.rds` — Audit and reconciliation objects consumed by `build_data_bundle.R`.
- `food_bundle.js` — R-computed client bundle powering the 4-view dashboard (`index.qmd`, `dashboard.js`, `dashboard.css`).
