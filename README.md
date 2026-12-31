# 36 Counties

Public data for every Oregon community: interactive dashboards, visual summaries, and cleaned datasets built directly from state and federal records. Live at **https://36counties.org**.

This is a static [Quarto](https://quarto.org) website built with R. Every chart, table, and derived metric is generated from documented public data sources and reproducible R/Python scripts.

## Published Data Briefs

Each brief lives in its own folder under `projects/` with its data preparation script(s), supporting tables, source notes, and Quarto report (`index.qmd`):

- **[`projects/oregon-unemployment/`](projects/oregon-unemployment/)** — *Unemployment Across Oregon's 36 Counties* (U.S. Bureau of Labor Statistics LAUS & State Alternative Measures, and FRED, 1990–2026)
- **[`projects/oregon-snap/`](projects/oregon-snap/)** — *SNAP Participation and Food Benefits Across Oregon's 36 Counties* (Oregon DHS, USDA FNS & U.S. Census Bureau, 2019–2026)
- **[`projects/oregon-state-parks-map/`](projects/oregon-state-parks-map/)** — *Mapping All 342 Oregon State Park Sites* (Oregon Parks and Recreation Department GIS & U.S. Census Bureau PEP Vintage 2025)
- **[`projects/kindergarten-immunizations/`](projects/kindergarten-immunizations/)** — *Kindergarten Measles Coverage and Vaccine Exemptions in Oregon* (OHA Oregon Immunization Program, 2019–20 to 2025–26)
- **[`projects/pikeminnow-salmon-returns/`](projects/pikeminnow-salmon-returns/)** — *Northern Pikeminnow Harvest and Columbia River Salmon Returns* (PSMFC, ODFW, WDFW & Columbia Basin Research DART, 1991–2026)
- **[`projects/oregon-child-care/`](projects/oregon-child-care/)** — *Oregon's Child Care Landscape: Two Bottlenecks Across 36 Counties* (OSU OCCRP, Oregon DELC & U.S. Census Bureau ACS, 2024)
- **[`projects/shelter-beds/`](projects/shelter-beds/)** — *Assessing the Shelter Bed Deficit Among Individuals Experiencing Homelessness in Oregon* (HUD Point-in-Time & Housing Inventory Count, 2007–2024)
- **[`projects/juvenile-referrals/`](projects/juvenile-referrals/)** — *Demographic Breakdown of Oregon's Juvenile Referrals by County* (Oregon Youth Authority JJIS & U.S. Census Bureau PEP Vintage 2025, 2023–2025)
- **[`projects/oregon-school-enrollment/`](projects/oregon-school-enrollment/)** — *Oregon's Neighborhood Schools Are Changing* (Oregon Department of Education Fall Membership, 2016–17 to 2025–26)

## Oregon County Hubs

All 36 Oregon counties have an evergreen data hub at **https://36counties.org/counties/** pairing annual state and federal baselines (PSU PRC, Census SAIPE/PEP, BLS LAUS) with 8 integrated 36 Counties datasets, 3-county comparison overlays, all 196 public school districts (TIGER 2025 + ODE), and printable 2-page County Fact Sheets.

## Public Data Repository

Cleaned, analysis-ready datasets with plain-language data dictionaries, copy-paste R/Python load snippets, and a machine-readable catalog ([`data/catalog.json`](data/catalog.json)) live in [`data/`](data/) and are published at **https://36counties.org/data/**. See [`data/CONTRIBUTING_DATA.md`](data/CONTRIBUTING_DATA.md) for dataset formatting and county spine standards.

## Repository Structure

- `index.qmd`, `about.qmd`, `rss.qmd`, `subscribe.qmd`, `subscribed.qmd` — Site homepage, About, RSS, and publication alert pages
- `projects/` — Published data briefs (plus shared `_metadata.yml` and `_email-footer.lua`)
- `counties/` — Generated Oregon County Hubs (`/counties/` directory, 36 county pages, JSON payloads, CSS/JS)
- `data/` — Public Data Repository entries (`<slug>.csv`, `dictionary.csv`, `index.qmd`), canonical spines (`data/_spines/`), `catalog.json`, `CONTRIBUTING_DATA.md`, and `data/_template/`
- `R/` — Shared project bootstrap (`setup.R`), UI helpers (`components.R`), and house ggplot2 theme (`theme_36counties.R`)
- `styles/` — Site stylesheet (`theme.scss`) and homepage card template (`statement-cards.ejs`)
- `assets/` — Client-side helpers (`deep-link.js`, `export-helpers.js`), self-hosted fonts (`assets/fonts/`), favicons, RSS stylesheet, and OpenGraph cards (`assets/og/`)
- `scripts/` — County Hub & catalog builders (`build_county_spine.R`, `build_district_crosswalk.R`, `build_county_hubs.R`, `build_catalog_json.py`) and post-render automation (`generate_og_cards.py`, `inject_jsonld.py`, `normalize_urls.py`, `style_rss.py`)
- `_includes/` — Shared Markdown callout snippets (`data-box.qmd`)
- `.github/` — GitHub Actions automation (`notify-new-brief.yml` and `buttondown_draft.py`)
- `docs/` — Rendered static website served by GitHub Pages

## Reproducing Locally

1. Install [Quarto](https://quarto.org), R, and Python 3, along with the required R packages:
   ```r
   install.packages(c(
     "tidyverse", "ggiraph", "reactable", "flextable",
     "htmltools", "scales", "officer", "patchwork", "jsonlite", "sf"
   ))
   ```
   Optional data-acquisition packages used by specific project prep scripts: `httr2`, `readxl`, `pdftools`, `janitor`, and `rvest`.
2. Open `36counties.Rproj` in RStudio or run `quarto render` from the repository root.
3. To re-run data preparation for a specific brief, follow the pipeline instructions in that project's `README.md` from the repository root.

## Reuse & Contact

Cleaned datasets, charts, and code are available under **CC-BY 4.0** with credit to `36counties.org`. If you spot a mistake or want to suggest a public dataset to cover, write to **[contact@36counties.org](mailto:contact@36counties.org)**.
