# Contributing a Dataset to `/data/`

Follow these steps to add a cleaned, analysis-ready dataset to the `36counties.org` Public Data Repository and link it bidirectionally to its brief.

## 1. Scaffold the Dataset Folder
1. Copy `data/_template/` to `data/<dataset-slug>/` (use lowercase kebab-case, e.g. `oregon-juvenile-referrals`).
2. Save the cleaned UTF-8 CSV inside that folder as `data/<dataset-slug>/<dataset-slug>.csv`.
3. Verify the CSV is under **10 MB** so it remains fast and compatible with static hosting (GitHub Pages / Cloudflare Pages).
4. Keep one canonical copy of the CSV in `data/<dataset-slug>/` rather than duplicating it inside `projects/<project-slug>/`. Point the brief's R scripts to `../../data/<dataset-slug>/<dataset-slug>.csv`.

## 2. Standardize Join Keys (County-Level Datasets)
If the dataset is reported at the Oregon county level, include the standard `36counties.org` county spine:
- `fips`: 5-digit character string (`"41001"` through `"41071"`).
- `county_name`: Title Case county name (e.g., `"Baker"`, `"Hood River"`, `"Yamhill"`).

## 3. Fill Out Documentation & Metadata
1. Update `data/<dataset-slug>/dictionary.csv` with every column in the CSV (`column_name`, `type`, `plain_language_description`, `notes_or_caveats`).
2. Update `data/<dataset-slug>/index.qmd`:
   - Frontmatter: `title`, `date`, `topic`, `agency`, `grain`, `coverage`, `categories`, `description`, and `resources: [<dataset-slug>.csv, dictionary.csv]`.
   - `dataset_meta_bar(...)`: set `county_spine = TRUE` if the CSV uses `fips` and `county_name`.
   - `dataset_links_box(...)`: link to every `36counties.org` brief using the dataset, the exact cleaning script path(s) in GitHub (pass a character vector `c("...", "...")` for multi-script pipelines), and the original public agency source URL and release date.
   - Direct R and Python load snippets, Known Limitations and Caveats, Changelog, and `dataset_citation_box(...)`.

## 4. Wire the Bidirectional Link in the Brief
In `projects/<project-slug>/index.qmd`:
1. Pass `data_slug = "<dataset-slug>"` and `csv = "/data/<dataset-slug>/<dataset-slug>.csv"` to `source_banner(...)`.
2. Add `data_repo_box(slug = "<dataset-slug>", title = "...")` inside `## Notes and Data Limitations` (or copy `_includes/data-box.qmd` for plain-Markdown briefs).
3. Remove the old CSV filename from `resources:` in the brief's frontmatter if it was moved to `data/<dataset-slug>/`.

## 5. Render and Verify
Run `quarto render` from the repository root and confirm:
- `docs/data/index.html` lists the new dataset and filters cleanly.
- `docs/data/<dataset-slug>/index.html`, `docs/data/<dataset-slug>/<dataset-slug>.csv`, and `docs/data/<dataset-slug>/dictionary.csv` exist in `docs/`.
- `docs/data/_template/` and `docs/data/CONTRIBUTING_DATA.md` are not rendered into `docs/`.
