# 36 Counties

Oregon public data, translated into plain language. Live at **https://36counties.org**.

This is a static [Quarto](https://quarto.org) website built with R. It needs no server. Each project lives in its own folder under `projects/`, and the homepage turns each one into a statement card automatically.

## One-time setup

1. Install the R packages:
   ```r
   install.packages(c("tidyverse", "ggiraph", "reactable", "flextable", "htmltools", "scales", "officer"))
   # optional for maps: install.packages(c("sf", "tigris"))
   ```
2. Open `36counties.Rproj` in RStudio.
3. In `_quarto.yml`, replace `YOUR-USERNAME` with your GitHub username (it appears twice).

## Add a new project

1. Copy `projects/_template-report/` (or `_template-dashboard/`) to `projects/your-topic/`. Folders that start with `_` are never published.
2. Clean your data in `data_prep.R` and write a CSV.
3. Fill in `index.qmd`. These front-matter fields create the homepage card:
   ```yaml
   topic: "Housing"
   so_what: "Only 7 of 36 counties built enough homes…"
   highlight: "Only 7 of 36 counties"   # this phrase is colored on the card
   cta: "See your county →"
   ```
4. Render the site with **Build → Render Website** in RStudio, or run `quarto render` in the Terminal.
5. Commit and push. GitHub Pages publishes the `docs/` folder.

> `freeze: auto` means Quarto only re-runs R code for pages whose `.qmd` changed. If you update only a CSV, re-render that page with `quarto render projects/your-topic/index.qmd`.

## Page building blocks

| Want | Write |
| --- | --- |
| Source / snapshot / CSV / GitHub banner | `source_banner(snapshot = "...", sources = "...", csv = "file.csv")` |
| Plain-language takeaways box | `::: {.takeaways}` … `:::` |
| "How to read this" box under a chart | `::: {.how-to-read}` … `:::` |
| Interactive ggplot | Use `geom_*_interactive()` and wrap the plot with `girafe_36(p)` |
| Searchable lookup table | `reactable_36(df, search_placeholder = "Type your county…")` |
| Styled static table | `flextable(df) |> flextable_36()` |
| House ggplot theme | `+ theme_36counties()` and `scale_fill_36()` |

## Change colors or fonts

Edit the palette block at the top of **`styles/theme.scss`**. The R chart helpers read the same values, so the website and charts change together.

## Publishing (GitHub Pages)

1. Create an empty public repo named `36counties` on GitHub and push this folder to it.
2. In the repo, go to **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, and select `main` / `/docs`.
3. Set the custom domain to `36counties.org` (the `CNAME` file is already included).
4. At your domain registrar, point `36counties.org` to GitHub Pages and set `thirtysixcounties.org` to 301-redirect to it.

## Before going public

- [ ] Delete or replace the two `*-sample` projects. They use **illustrative, made-up numbers**.
