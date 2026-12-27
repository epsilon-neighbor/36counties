# 36 Counties

Public data for every Oregon county: interactive dashboards, visual summaries, and cleaned datasets built directly from state and federal records. Live at **https://36counties.org**.

This is a static [Quarto](https://quarto.org) website built with R. Every chart, table, and derived metric is generated from documented public data sources and reproducible R/Python scripts.

## Published Data Briefs

Each project lives in its own folder under `projects/` with its data preparation script(s), cleaned CSVs, source notes, and Quarto report (`index.qmd`):

- **`projects/oregon-snap/`** — *SNAP Participation and Food Benefits Across Oregon's 36 Counties* (Oregon DHS, USDA FNS & U.S. Census Bureau, 2019–2026)
- **`projects/oregon-state-parks-map/`** — *Mapping All 342 Oregon State Park Sites* (Oregon Parks and Recreation Department GIS & U.S. Census Bureau PEP Vintage 2025)
- **`projects/kindergarten-immunizations/`** — *Kindergarten Measles Coverage and Vaccine Exemptions in Oregon* (OHA Oregon Immunization Program, 2019–20 to 2025–26)
- **`projects/pikeminnow-salmon-returns/`** — *Northern Pikeminnow Harvest and Columbia River Salmon Returns* (PSMFC, ODFW, WDFW & Columbia Basin Research DART, 1991–2025)
- **`projects/oregon-child-care/`** — *Oregon's Child Care Landscape: Two Bottlenecks Across 36 Counties* (OSU OCCRP, Oregon DELC & U.S. Census Bureau ACS, 2024)
- **`projects/shelter-beds/`** — *Homelessness & Shelter Capacity in Oregon* (HUD Point-in-Time & Housing Inventory Count, 2007–2024)
- **`projects/juvenile-referrals/`** — *Oregon Juvenile Justice Referrals* (Oregon Youth Authority JJIS & U.S. Census population estimates)
- **`projects/oregon-school-enrollment/`** — *Oregon K–12 School Enrollment* (Oregon Department of Education Fall Membership)

## Oregon County Hubs

All 36 Oregon counties have an evergreen data hub at **https://36counties.org/counties/** pairing annual state and federal baselines (PSU PRC, Census SAIPE/PEP, BLS LAUS) with published 36 Counties datasets, 3-county comparison overlays, un-collapsed public school districts (TIGER 2025 + ODE), and printable 2-page County Fact Sheets.

## Public Data Repository

Cleaned, analysis-ready datasets with plain-language data dictionaries, copy-paste R/Python load snippets, and a machine-readable catalog (`data/catalog.json`) live in `data/` and are published at **https://36counties.org/data/**.

## Repository Structure

- `index.qmd`, `about.qmd` — Homepage and About page source files
- `projects/` — Published data briefs
- `counties/` — Generated Oregon County Hubs (`/counties/` directory, 36 county pages, JSON payloads, CSS/JS)
- `data/` — Public Data Repository entries (`<slug>.csv`, `dictionary.csv`, `index.qmd`), canonical spines (`data/_spines/`), `catalog.json`, and `data/_template/`
- `R/` — Shared UI helpers (`components.R`) and house ggplot2 theme (`theme_36counties.R`)
- `styles/` — Site stylesheet (`theme.scss`) and homepage card template (`statement-cards.ejs`)
- `assets/` — Client-side helpers (`deep-link.js`, `export-helpers.js`), favicons, RSS stylesheet, and OpenGraph cards (`assets/og/`)
- `scripts/` — County Hub & catalog builders (`build_county_spine.R`, `build_district_crosswalk.R`, `build_county_hubs.R`, `build_catalog_json.py`) and post-render automation (`generate_og_cards.py`, `inject_jsonld.py`, `normalize_urls.py`, `style_rss.py`)
- `docs/` — Rendered static website served by GitHub Pages

## Reproducing Locally

1. Install Quarto and R, along with the required R packages:
   ```r
   install.packages(c("tidyverse", "ggiraph", "reactable", "flextable", "htmltools", "scales", "officer", "sf", "tigris"))
   ```
2. Open `36counties.Rproj` in RStudio (or run `quarto render` from the repository root).
3. To re-run data preparation for a specific brief, run its `data_prep.R` script inside that project's folder.

## Reuse & Contact

Cleaned datasets, charts, and code are available under **CC-BY 4.0** with credit to `36counties.org`. If you spot a mistake or want to suggest a public dataset to cover, write to **[contact@36counties.org](mailto:contact@36counties.org)**.
