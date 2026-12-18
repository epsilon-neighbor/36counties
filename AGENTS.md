# 36 Counties (`36counties.org`) — Workspace Guidelines for Antigravity

Always read `drafts/notes/implementation_plan.md` before making structural, visual, or architectural changes, and treat it as the living source of truth for project decisions.

## Core Mission & Editorial Rules
- **Plain language first:** Every project translates Oregon public data for everyday community members. Lead with a bold "so-what" statement and plain-language takeaways before diving into technical details.
- **Minimal parentheses in narrative prose:** In narrative body text (such as "In Plain Language" cards, background definitions, and section summaries), avoid parentheses other than acronym definitions, and avoid em-dashes. Move details inline with commas, semicolons, or separate sentences so narrative text stays easy to read; parentheses remain fine in methodology notes and `.how-to-read` chart guides.
- **Standard trust elements:** Every report page should include `source_banner()` (snapshot date, sources, cleaned CSV download, GitHub folder link, and a concise `short_source` string used in chart PNG export footers), a `::: {.takeaways}` block, a `::: {.how-to-read}` explanation directly underneath any complex or potentially confusing chart, and `citation_box()` (one-click "Copy citation" block) below the Changelog.
- **Report header & methodology conventions:** In `projects/` reports, omit author/contact bylines from snapshot blocks and always title the methodology section `Notes and Data Limitations`.
- **Chart PNG & table CSV exports:** `assets/export-helpers.js` (loaded site-wide via `_quarto.yml`) automatically adds a *"Download PNG"* button (with `Source: ... | 36counties.org` footer) to every chart container (`.girafe_container_std`, `.*-chart-wrap`, or `[data-export-chart]`) and a *"Download CSV"* button to every brief table (`<table>`, `.reactable`, or `[data-export-table]`). For custom JS dashboards, wrap charts in a `*-chart-wrap` (or `data-export-chart`) container and tables in a `data-export-table` container (or keep a single `Download CSV` button) so exports work consistently out of the box.
- **Evergreen URLs:** Update datasets in place with an updated snapshot date and changelog entry rather than creating dated duplicate URLs.
- **Statewide scope:** "36 Counties" is the brand name; projects may cover counties, school districts, cities, watersheds, or statewide data.

## Design & Styling Rules
- **Single source of truth for colors:** All colors and `bar-alpha` live in `styles/theme.scss`. `R/theme_36counties.R` reads those exact values automatically—never hardcode competing hex colors in individual projects.
- **Non-partisan palette:** Avoid red/blue partisan pairings on county maps and charts unless explicitly requested. Default palette is Accessible Neutral with Dusty Slate and Apricot (`alpha = 0.9` on chart fills).
- **Homepage cards:** Keep Style A ("Pure Statement") cards clean and uncluttered via `styles/statement-cards.ejs` using front-matter fields (`topic`, `so_what`, `highlight`, `cta`). Do not add homepage search/filter bars unless asked.

## Technical & Workflow Rules
- **Serverless static Quarto + R:** Never introduce a live R Shiny server. Use `tidyverse`, `ggplot2` + `ggiraph` (`girafe_36()`), `reactable` (`reactable_36()`), and `flextable` (`flextable_36()`).
- **R-first auditability for dashboards:** Compute all derived metrics (`rate_per_1k`, `rri`, `pct_change`, `share`, `small_count_flag`) in R (e.g., `build_data_bundle.R`) rather than JavaScript so all statistical logic is auditable in R. Use pure R (`ggplot2` + `ggiraph` / `reactable_36()`) for static or fixed views, and keep any browser code (`{ojs}` or thin JS) for county-filtered views strictly as a display layer over R-computed values.
- **Drafts-first workflow:** Always create new reports and dashboards in `drafts/<slug>/` first (`drafts/` is gitignored and never rendered or published). Only move a project from `drafts/<slug>/` into `projects/<slug>/` when the user says it is ready to publish.
- **Project structure:** Each published dataset lives in its own folder under `projects/<slug>/` with `data_prep.R`, cleaned CSV(s), `README.md`, and `index.qmd` (either `format: html` or `format: dashboard`). Start new drafts from `projects/_template-report/` or `projects/_template-dashboard/`.
- **Publishing:** Keep `execute: freeze: auto` and `output-dir: docs` in `_quarto.yml` so GitHub Pages serves `docs/` cleanly without re-running untouched projects.
