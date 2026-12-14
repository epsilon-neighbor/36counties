# 36 Counties

Oregon public data, translated into plain language. Live at **https://36counties.org**.

This is a static [Quarto](https://quarto.org) website built with R. Every chart, table, and derived metric is generated from documented public data sources and reproducible R/Python scripts.

## Published Data Briefs

Each project lives in its own folder under `projects/` with its data preparation script(s), cleaned CSVs, source notes, and Quarto report (`index.qmd`):

- **`projects/shelter-beds/`** — *Homelessness & Shelter Capacity in Oregon* (HUD Point-in-Time & Housing Inventory Count, 2007–2024)
- **`projects/juvenile-referrals/`** — *Oregon Juvenile Justice Referrals* (Oregon Youth Authority JJIS & U.S. Census population estimates)
- **`projects/oregon-school-enrollment/`** — *Oregon K–12 School Enrollment* (Oregon Department of Education Fall Membership)

## Repository Structure

- `index.qmd`, `about.qmd` — Homepage and About page source files
- `projects/` — Published data briefs (`_template-*` folders are unpublished templates)
- `R/` — Shared UI helpers (`components.R`) and house ggplot2 theme (`theme_36counties.R`)
- `styles/` — Site stylesheet (`theme.scss`) and homepage card template (`statement-cards.ejs`)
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
