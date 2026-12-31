# Oregon Unemployment Core Tracker (`projects/oregon-unemployment/`)

Pure-BLS Core Oregon Tracker covering monthly unemployment rates (1990–2026), broader U-6 labor underutilization (2003–2026 Q3), normal-year rural vs. metro seasonal swings, and post-2019 county shifts across all 36 Oregon counties.

## Public Dataset
- Canonical 36-county summary CSV and plain-language data dictionary live in [`data/oregon-unemployment/`](../../data/oregon-unemployment/) (`https://36counties.org/data/oregon-unemployment/`).

## Execution Order
```powershell
& "C:\Program Files\R\R-4.6.1\bin\Rscript.exe" projects/oregon-unemployment/01_download_data.R
& "C:\Program Files\R\R-4.6.1\bin\Rscript.exe" projects/oregon-unemployment/data_prep.R
& "C:\Program Files\R\R-4.6.1\bin\Rscript.exe" projects/oregon-unemployment/build_data_bundle.R
& "C:\Program Files\RStudio\resources\app\bin\quarto\bin\quarto.exe" render projects/oregon-unemployment/index.qmd
```

## Refresh Cadence
- Quarterly (plus annual BLS benchmark revision in March/April). Set `FORCE_REFRESH=true` before running `01_download_data.R` to pull updated BLS flat files.

## Files
- `01_download_data.R` — Downloads/caches 11 pure-BLS & FRED raw files to `raw/` + `raw/download_manifest.csv`.
- `data_prep.R` — Cleans, reconciles against `data/_spines/oregon_county_spine.csv`, and exports 5 CSVs in `clean/`.
- `build_data_bundle.R` — Pre-computes compact `unemp_bundle.js` (~192 KB; zero statistical math in JS).
- `index.qmd`, `dashboard.css`, `dashboard.js` — 3-tab Pure Dashboard-First prototype (`County Dashboard` · `Statewide Trends` · `Rural Seasonality`).
