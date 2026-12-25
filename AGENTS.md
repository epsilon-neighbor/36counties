# 36 Counties (`36counties.org`) — Workspace Guidelines for Antigravity

## Canonical Knowledge Base & Planning Vault (Obsidian)
- **Canonical location:** `G:\My Drive\main_obs_vault\36counties\` is the single source of truth for all planning documents, architecture blueprints, Evaluation & Growth Plan (EGP) revisions, session notes, editorial copy drafts, living trackers, and backburner ideas.
- **Living implementation plan:** Always read `G:\My Drive\main_obs_vault\36counties\planning\implementation-plan.md` (and check `36counties.md` / active `egp/egp_*.md`) before making structural, visual, or architectural changes.
- **Vault organization:**
  - `36counties.md` — Project Hub / MOC index (keep links and status snapshot current when adding new vault docs)
  - `egp/` — Versioned Evaluation & Growth Plan revisions (`egp_YYYY-MM-DD.md`; link older revisions as superseded rather than overwriting history)
  - `planning/` — Active architecture docs, runbooks, and living trackers (`implementation-plan.md`, `how-to-publish.md`, `dataset-and-report-pipeline.md`, `county-hub-architecture.md`, `outreach-and-distribution.md`, `kpi-scorecard.md`)
  - `notes/` — Dated session summaries, design review notes, and reference guides
  - `drafts/` — Editorial copy drafts and methodology prose drafts
  - `backburner/` — Deferred features and unvetted dataset seeds (`feature-parking-lot.md`)
- **No duplicate planning docs in the repo:** Write all new planning docs, notes, and EGP revisions directly to `G:\My Drive\main_obs_vault\36counties\` rather than `drafts/notes/`. Reserve the gitignored repo `drafts/<slug>/` directory strictly for unpublished Quarto/R report prototypes and interactive HTML mockups.

## Core Mission & Editorial Rules
- **Plain language first:** Every project translates Oregon public data for everyday community members. Lead with a bold "so-what" statement and plain-language takeaways before diving into technical details.
- **Minimal parentheses in narrative prose:** In narrative body text (such as "In Plain Language" cards, background definitions, and section summaries), avoid parentheses other than acronym definitions, and avoid em-dashes. Move details inline with commas, semicolons, or separate sentences so narrative text stays easy to read; parentheses remain fine in methodology notes and `.how-to-read` chart guides.
- **Standard trust elements:** Every report page should include `source_banner()` (snapshot date, sources, cleaned CSV download, `data_slug` link to `/data/<slug>/`, GitHub folder link, and a concise `short_source` string used in chart PNG export footers), a `::: {.takeaways}` block, a `::: {.how-to-read}` explanation directly underneath any complex or potentially confusing chart, a `data_repo_box()` linking to the matching `/data/<slug>/` page, and `citation_box()` (one-click "Copy citation" block) below the Changelog.
- **Report header & methodology conventions:** In `projects/` reports, omit author/contact bylines from snapshot blocks and always title the methodology section `Notes and Data Limitations`.
- **Chart PNG & table CSV exports:** `assets/export-helpers.js` (loaded site-wide via `_quarto.yml`) automatically adds a *"Download PNG"* button (with `Source: ... | 36counties.org` footer) to every chart container (`.girafe_container_std`, `.*-chart-wrap`, or `[data-export-chart]`) and a *"Download CSV"* button to every brief table (`<table>`, `.reactable`, or `[data-export-table]`). For custom JS dashboards, wrap charts in a `*-chart-wrap` (or `data-export-chart`) container and tables in a `data-export-table` container (or keep a single `Download CSV` button) so exports work consistently out of the box.
- **Evergreen URLs:** Update datasets in place with an updated snapshot date and changelog entry rather than creating dated duplicate URLs.
- **Statewide scope:** "36 Counties" is the brand name; projects may cover counties, school districts, cities, watersheds, or statewide data.

## Design & Styling Rules
- **Homepage cards:** Keep Style A ("Pure Statement") cards clean and uncluttered via `styles/statement-cards.ejs` using front-matter fields (`topic`, `so_what`, `highlight`, `cta`). Do not add homepage search/filter bars unless asked.
- **Report chart cards & width:** Wrap each report graphic and its matching `.how-to-read` box together in a subtly tinted card (`background: var(--c-surface-alt)`, `1px solid var(--c-border)`, `border-radius: 8px`, with a white `.how-to-read` box nested inside) capped at `max-width: 920px` (and `width_svg = 7.8` for `girafe_36()` charts on `page-layout: full` reports) so graphics stay cohesive and comfortably sized.

## Brand & Color Palette System
- **Single source of truth for colors:** All colors and `bar-alpha` (`alpha = 0.9` on chart fills) live in `styles/theme.scss`. `R/theme_36counties.R` reads those exact values automatically—never hardcode competing hex colors in individual projects.
- **Non-partisan palette:** Avoid red/blue partisan pairings on county maps and charts unless explicitly requested.

### Warm Paper & Structural Neutrals (Constant Site-Wide)
- **Surfaces & Ink:** Warm archival paper canvas (`#F8F7F4`, `$c-canvas`), crisp white cards (`#FFFFFF`, `$c-card`), secondary surface (`#F2F0EB`, `$c-surface-alt`), warm hairlines (`#E4E1DA`, `$c-border`), primary ink (`#18181B`, `$c-ink`), and muted ink (`#52525B`, `$c-ink-muted`).
- **Structural Anchor — Navy (`#1E293B`, `$c-navy`) & Slate (`#475569`, `$c-slate`):** Use Navy for the top rule, primary buttons, card top borders, and active focus; Slate for links, eyebrow labels, and chart axes.
- **Chart & Map Comparison Neutral — Light Slate (`#94A3B8`, `$c-slate-bar`):** Use `#94A3B8` for comparison/average bars and `#D4D4D8` (`$c-context`) for unselected/peer context bars. Lightening the comparison neutral keeps Track B Oregon Pine bars clearly separated from comparison bars in grayscale and under red-green color blindness.

### Editorial Tracks & Accent Palettes
- **Track A (~70% of briefs — Civic & Policy, default):** **Terracotta / Apricot (`#C05621`, `$c-apricot`)** + bar fill **`#E2875E` (`$c-apricot-bar`)**.
  - *Scope:* Child care, K–12 education, housing/homelessness, juvenile justice, public health, local budgets, and core policy.
  - *Legibility:* `#C05621` has 4.75:1 contrast on white (WCAG AA compliant for text and highlights).
- **Track B (~30% of briefs — Land & Place, plus the Public Data Repository `/data/`):** **Oregon Pine (`#1B5E3F`, `$c-pine`)** + bar fill **`#2E7353` (`$c-pine-bar`)**.
  - *Activation:* Set `track: b` in project front matter for Track B homepage cards, `body-classes: track-b` (or `.track-b`) on Track B reports, and `scale_fill_36(track = "b")` in R charts. The `/data/` repository (`body.data-repo-page`) uses Track B automatically.
  - *Scope:* Natural resources, wildlife/fisheries, water, wildfire, outdoor recreation, place-based Oregon curiosity, and the Public Data Repository.
  - *Legibility:* `#1B5E3F` passes WCAG AA/AAA on white, safe for display highlights, callout rules, and standard text.

### Multi-Category Data Palette & Accessibility Rules
- **Dedicated 7-Color Categorical Palette (`$c-cat-1`–`$c-cat-7` / `pal_36$cat_1`–`pal_36$cat_7`):** Navy (`#1E293B`), Apricot (`#C05621`), Oregon Pine (`#1B5E3F`), Coastal Teal (`#3D6B7E`), Ochre (`#C9923B`), Dusty Plum (`#7C4D6B`), and Slate Indigo (`#6B7294`). Use strictly for maps and 3+ series charts where color encodes distinct groups rather than editorial track.
- **Strict Separation:** Never mix Apricot (`#C05621`) and Oregon Pine (`#1B5E3F`) as editorial accents inside the same report, chart, or map. They should only appear side-by-side across separate editorial cards on the main index page (or inside multi-category series using `$c-cat-*`).
- **No Color-Only Encoding:** In all charts and county maps, pair color with direct data labels, clear annotations, or pattern/lightness differences so insights remain readable in grayscale and for color-blind readers.

## Technical & Workflow Rules
- **Serverless static Quarto + R:** Never introduce a live R Shiny server. Use `tidyverse`, `ggplot2` + `ggiraph` (`girafe_36()`), `reactable` (`reactable_36()`), and `flextable` (`flextable_36()`).
- **R-first auditability for dashboards:** Compute all derived metrics (`rate_per_1k`, `rri`, `pct_change`, `share`, `small_count_flag`) in R (e.g., `build_data_bundle.R`) rather than JavaScript so all statistical logic is auditable in R. Use pure R (`ggplot2` + `ggiraph` / `reactable_36()`) for static or fixed views, and keep any browser code (`{ojs}` or thin JS) for county-filtered views strictly as a display layer over R-computed values.
- **Drafts-first two-stage workflow (`draft` skill):** Always create new reports and dashboards in `drafts/<slug>/` first (`drafts/` is gitignored and never rendered or published), following `.agents/skills/draft/SKILL.md`: **Stage 1** builds reproducible R data scripts (`01_download_data.R`, `data_prep.R`, `02_stage1_analysis.R`) and delivers `stage1_findings_report.md` (exhaustive topic-organized findings rated by **Important** and **Significant**, brief diagnostic charts, a non-narrative point-to-point logic chain, and a non-partisan framing audit) as a review gate before building UI; **Stage 2** builds the default **Pure Dashboard-First** prototype (`build_data_bundle.R`, `index.qmd`, `dashboard.js`, `dashboard.css`, `README.md`) weaving the approved non-partisan logic chain into `In Plain Language` cards and concise chart takeaways. Only move a project from `drafts/<slug>/` into `projects/<slug>/` when the user says it is ready to publish.
- **Project structure & `/data/` repository registration:** Each published brief lives in `projects/<slug>/` with `data_prep.R`, cleaned CSV(s), `README.md`, and `index.qmd` (either `format: html` or `format: dashboard`). Start new drafts from `projects/_template-report/` or `projects/_template-dashboard/`. Each published dataset should also have a matching folder in `data/<slug>/` (started from `data/_template/`) containing `<slug>.csv`, `dictionary.csv`, and `index.qmd` (using `dataset_meta_bar()`, `dataset_links_box()`, `dataset_dictionary()`, and `dataset_citation_box()` from `R/components.R`), which `data/index.qmd` automatically registers in the `/data/` catalog.
- **Publishing:** Keep `execute: freeze: auto` and `output-dir: docs` in `_quarto.yml` so GitHub Pages serves `docs/` cleanly without re-running untouched projects.
