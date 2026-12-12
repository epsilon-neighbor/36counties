# ---------------------------------------------------------------------------
# theme_36counties.R — house style for ggplot2, ggiraph, reactable, flextable
#
# Colors are READ FROM styles/theme.scss so the site and charts never drift.
# To change the palette, edit theme.scss, not this file.
# ---------------------------------------------------------------------------

read_palette <- function(path = file.path(SITE_ROOT, "styles", "theme.scss")) {
  lines <- readLines(path, warn = FALSE)
  m <- regmatches(lines, regexec("^\\s*\\$(c-[a-z0-9-]+|bar-alpha)\\s*:\\s*([^;]+);", lines))
  m <- m[lengths(m) == 3]
  setNames(trimws(vapply(m, `[`, "", 3)), vapply(m, `[`, "", 2))
}

.p <- read_palette()

pal_36 <- list(
  ink            = .p[["c-ink"]],
  ink_muted      = .p[["c-ink-muted"]],
  canvas         = .p[["c-canvas"]],
  card           = .p[["c-card"]],
  surface_alt    = .p[["c-surface-alt"]],
  border         = .p[["c-border"]],
  navy           = .p[["c-navy"]],
  slate          = .p[["c-slate"]],
  slate_bar      = .p[["c-slate-bar"]],
  apricot        = .p[["c-apricot"]],
  apricot_bar    = .p[["c-apricot-bar"]],
  context        = .p[["c-context"]],
  alpha          = as.numeric(.p[["bar-alpha"]]),
  p2_anchor      = .p[["c-p2-anchor"]],
  p2_compare     = .p[["c-p2-compare"]],
  p2_compare_bar = .p[["c-p2-compare-bar"]],
  p2_focal       = .p[["c-p2-focal"]],
  p2_focal_bar   = .p[["c-p2-focal-bar"]],
  p3_anchor      = .p[["c-p3-anchor"]],
  p3_compare     = .p[["c-p3-compare"]],
  p3_compare_bar = .p[["c-p3-compare-bar"]],
  p3_focal       = .p[["c-p3-focal"]],
  p3_focal_bar   = .p[["c-p3-focal-bar"]]
)
rm(.p)

# Default ggplot2 fill/colour so geoms pick up the house palette ------------
update_geom_defaults("col",  list(fill = pal_36$slate_bar, alpha = pal_36$alpha))
update_geom_defaults("bar",  list(fill = pal_36$slate_bar, alpha = pal_36$alpha))
update_geom_defaults("point", list(colour = pal_36$slate))
update_geom_defaults("line",  list(colour = pal_36$slate, linewidth = 1))

# ggplot2 theme -------------------------------------------------------------
theme_36counties <- function(base_size = 13, base_family = "sans") {
  theme_minimal(base_size = base_size, base_family = base_family) %+replace%
    theme(
      text               = element_text(colour = pal_36$ink),
      plot.title         = element_text(face = "bold", size = rel(1.2), hjust = 0,
                                        margin = margin(b = 4)),
      plot.subtitle      = element_text(colour = pal_36$ink_muted, hjust = 0,
                                        margin = margin(b = 10)),
      plot.caption       = element_text(colour = pal_36$ink_muted, size = rel(0.75),
                                        hjust = 0, margin = margin(t = 10)),
      plot.title.position   = "plot",
      plot.caption.position = "plot",
      axis.text          = element_text(colour = pal_36$ink_muted),
      axis.title         = element_text(colour = pal_36$ink_muted, size = rel(0.85)),
      panel.grid.minor   = element_blank(),
      panel.grid.major   = element_line(colour = "#ECECEE", linewidth = 0.4),
      legend.position    = "top",
      legend.justification = "left",
      legend.title       = element_blank(),
      plot.background    = element_rect(fill = "transparent", colour = NA),
      panel.background   = element_rect(fill = "transparent", colour = NA)
    )
}

# Focus / compare / context fill scale --------------------------------------
# Map a column with values "focus", "compare", "context" (or name your own).
# Supports palette = "default" (Slate/Apricot), "palette2", or "palette3".
scale_fill_36 <- function(focus = "focus", compare = "compare", context = "context",
                          palette = c("default", "palette2", "palette3"),
                          labels = waiver(), ...) {
  palette <- match.arg(palette)
  pair <- switch(
    palette,
    default  = c(pal_36$apricot_bar, pal_36$slate_bar),
    palette2 = c(pal_36$p2_focal_bar, pal_36$p2_compare_bar),
    palette3 = c(pal_36$p3_focal_bar, pal_36$p3_compare_bar)
  )
  vals <- setNames(c(pair[1], pair[2], pal_36$context),
                   c(focus, compare, context))
  scale_fill_manual(values = vals, labels = labels, ...)
}

# ggiraph wrapper: consistent tooltips + hover ------------------------------
girafe_36 <- function(gg, width_svg = 8, height_svg = 5, ...) {
  girafe(
    ggobj = gg, width_svg = width_svg, height_svg = height_svg, ...,
    options = list(
      opts_tooltip(
        css = sprintf(paste0(
          "background:%s;color:#fff;padding:6px 10px;border-radius:4px;",
          "font-family:system-ui,sans-serif;font-size:13px;line-height:1.4;max-width:260px;"),
          pal_36$ink),
        opacity = 0.96, use_fill = FALSE
      ),
      opts_hover(css = sprintf("stroke:%s;stroke-width:1.2px;", pal_36$ink)),
      opts_hover_inv(css = "opacity:0.45;"),
      opts_selection(type = "none"),
      opts_toolbar(saveaspng = FALSE),
      opts_sizing(rescale = TRUE)
    )
  )
}

# reactable wrapper: searchable lookup tables -------------------------------
reactable_36 <- function(data, searchable = TRUE, search_placeholder = "Search…",
                         defaultPageSize = 12, ...) {
  reactable(
    data,
    searchable = searchable,
    highlight = TRUE,
    compact = TRUE,
    defaultPageSize = defaultPageSize,
    language = reactableLang(searchPlaceholder = search_placeholder),
    theme = reactableTheme(
      color = pal_36$ink,
      backgroundColor = pal_36$card,
      borderColor = "#ECECEE",
      highlightColor = "#F4F4F5",
      headerStyle = list(
        fontSize = "0.75rem", textTransform = "uppercase", letterSpacing = "0.06em",
        color = pal_36$ink_muted, borderBottom = paste("2px solid", pal_36$ink)
      ),
      searchInputStyle = list(width = "100%", maxWidth = "22rem",
                              borderColor = pal_36$border, marginBottom = "0.5rem")
    ),
    ...
  )
}

# Inline bar for reactable cells (e.g., cell = bar_cell_36(max_value))
bar_cell_36 <- function(max_value, fill = pal_36$slate_bar, digits = 1) {
  function(value) {
    width <- paste0(round(100 * value / max_value), "%")
    div(style = "display:flex;align-items:center;gap:8px;",
        div(style = "flex:1;background:#F4F4F5;border-radius:2px;height:10px;",
            div(style = sprintf("width:%s;height:100%%;background:%s;opacity:%s;border-radius:2px;",
                                width, fill, pal_36$alpha))),
        span(style = "font-variant-numeric:tabular-nums;min-width:2.5em;text-align:right;",
             format(round(value, digits), nsmall = digits)))
  }
}

# flextable house style ------------------------------------------------------
flextable_36 <- function(ft) {
  ft |>
    theme_vanilla() |>
    font(fontname = "Arial", part = "all") |>
    fontsize(size = 10.5, part = "body") |>
    fontsize(size = 9.5, part = "header") |>
    color(color = pal_36$ink, part = "body") |>
    color(color = pal_36$ink_muted, part = "header") |>
    bold(part = "header") |>
    border_outer(border = officer::fp_border(color = pal_36$border), part = "all") |>
    hline_top(border = officer::fp_border(color = pal_36$ink, width = 1.5), part = "header") |>
    padding(padding = 5, part = "all") |>
    autofit()
}
