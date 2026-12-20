# Northern Pikeminnow Harvest and Columbia River Salmon Returns

This folder contains the data preparation script, cleaned source CSVs, and Quarto source for the `36counties.org` brief on annual Northern Pikeminnow Sport-Reward Program harvest (1991–2026) and returning adult Chinook and steelhead counts at Bonneville, McNary, and Lower Granite dams (1980–2026).

## Data Sources

1. **PSMFC / WDFW Northern Pikeminnow Sport-Reward Program** (`https://www.pikeminnow.org/catch-data/catch-data-by-station/`) and **ODFW / WDFW / PSMFC 2025 Annual Progress Report** (`https://www.pikeminnow.org/wp-content/uploads/2026/06/2025-Pikeminnow-AR.pdf`, BPA Project No. 1990-077-00, May 15, 2026)
   - Historical basin harvest totals for 1991–1999 (Figure 1.4, p. 23).
   - All-Stations basin harvest totals for 2000–2026 (`catch-data-all-stations`).
   - Modeled 2025 exploitation rate (11.6%) and predation reduction estimate (~25% below pre-program levels).
2. **UW Columbia Basin Research — Columbia River DART** (`https://www.cbr.washington.edu/dart/query/adult_all`)
   - Annual adult Chinook and steelhead passage counts (1980–2026) at Bonneville (`BON`), The Dalles (`TDA`), John Day (`JDA`), McNary (`MCN`), and Lower Granite (`LWG`) dams.

## Cleaned CSVs

| File | Description |
| :--- | :--- |
| `pikeminnow_basin_history.csv` | Full 36-year basin harvest series (1991–2026) with cumulative catch and 5-year rolling average. |
| `salmon_dam_passage_annual.csv` | Annual adult Chinook, Jack Chinook, Steelhead, Wild Steelhead, Sockeye, and Coho counts at 5 dams (1980–2026). |

## Reproducing the Data

Run `data_prep.R` from the repository root:

```bash
Rscript projects/pikeminnow-salmon-returns/data_prep.R
```
