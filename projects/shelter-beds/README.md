# Oregon Homelessness Across 8 Regions (HUD PIT & HIC, 2007–2024)

**Status:** Published (`projects/shelter-beds/`)  
**Sources:**
- U.S. Department of Housing and Urban Development (HUD), *Annual Homelessness Assessment Report (AHAR)*:
  - `raw/2007-2024-PIT-Counts-by-CoC.xlsb` (Point-in-Time counts by CoC)
  - `raw/2007-2024-HIC-Counts-by-CoC.xlsx` (Housing Inventory Count beds by CoC)
  - `raw/2024-HIC-Counts-by-State.csv` (2024 project-level HIC inventory)
- U.S. Census Bureau, *Population Estimates Program (PEP) Vintage 2025* (`cc-est2025-agesex-41.csv`, 2020–2024 Oregon county population).

## Reproducing the Clean Data
1. Extract Oregon CoC rows from the binary `.xlsb` PIT workbook:
   ```bash
   python projects/shelter-beds/extract_pit_xlsb.py
   ```
2. Run the R preparation script to join PIT, HIC, project-level shelter utilization, sub-CoC geography, and Census county populations:
   ```bash
   Rscript projects/shelter-beds/data_prep.R
   ```
3. Render `index.qmd` with Quarto:
   ```bash
   quarto render projects/shelter-beds/index.qmd
   ```
