# ---------------------------------------------------------------------------
# components.R — reusable page pieces
# ---------------------------------------------------------------------------

# Read repo-url from _quarto.yml so the GitHub link is configured in one place
site_repo_url <- function() {
  y <- readLines(file.path(SITE_ROOT, "_quarto.yml"), warn = FALSE)
  hit <- regmatches(y, regexpr("repo-url:\\s*\\S+", y, perl = TRUE))
  if (length(hit) == 0) return(NULL)
  sub("repo-url:\\s*", "", hit[1], perl = TRUE)
}

# Read site-url from _quarto.yml so canonical citation URLs stay in one place
site_base_url <- function() {
  y <- readLines(file.path(SITE_ROOT, "_quarto.yml"), warn = FALSE)
  hit <- regmatches(y, regexpr('site-url:\\s*"?([^"\\s]+)"?', y, perl = TRUE))
  if (length(hit) == 0) return("https://36counties.org")
  sub('/+$', "", gsub('"', "", sub("site-url:\\s*", "", hit[1], perl = TRUE)))
}

#' Standard source & snapshot banner for the top of every project page
#'
#' @param snapshot     e.g. "Q3 2026" or "Fall 2026"
#' @param sources      character; plain-language source description (HTML allowed)
#' @param csv          filename of the cleaned CSV in this folder (also list it under
#'                     `resources:` in the page front matter so it gets published)
#' @param short_source optional concise plain-text source line used in chart PNG export
#'                     footers (`Source: <short_source> | 36counties.org`)
#' @param slug         project folder name; defaults to the current folder
#' @param branch       git branch for the GitHub link
#' @param sample       TRUE to show an "illustrative data" warning
#' @param data_slug    optional dataset slug under `/data/<data_slug>/`
source_banner <- function(snapshot, sources, csv = NULL,
                          short_source = NULL,
                          slug = basename(getwd()), branch = "main",
                          sample = FALSE, data_slug = NULL) {
  repo <- site_repo_url()
  gh <- if (!is.null(repo)) paste0(repo, "/tree/", branch, "/projects/", slug)
  data_url <- if (!is.null(data_slug) && nzchar(data_slug)) paste0("/data/", data_slug, "/") else NULL
  csv_href <- if (!is.null(csv)) {
    csv
  } else if (!is.null(data_slug) && nzchar(data_slug)) {
    paste0("/data/", data_slug, "/", data_slug, ".csv")
  } else {
    NULL
  }

  tagList(
    if (sample) div(class = "sample-warning",
      "Illustrative sample data, not real figures. Replace before publishing."),
    div(class = "source-banner",
        `data-source-short` = short_source,
      div(class = "sb-meta",
        div(class = "sb-top-row",
          span(class = "sb-snapshot", paste("Snapshot:", snapshot))
        ),
        span(HTML(paste("<strong>Source:</strong>", sources)))
      ),
      div(class = "sb-links",
        if (!is.null(csv_href)) a(class = "sb-btn", href = csv_href, download = NA, "\u2B07 Download CSV"),
        if (!is.null(data_url)) a(class = "sb-btn", href = data_url, "Dataset & Dictionary"),
        if (!is.null(gh))  a(class = "sb-btn sb-primary", href = gh, target = "_blank",
                             "Data & R code on GitHub \u2197")
      )
    )
  )
}

#' One-click citation box for the bottom of every report or dashboard
#'
#' @param title   brief title
#' @param sources concise plain-text source description (no HTML tags)
#' @param date    publication or update date (YYYY-MM-DD or Date); defaults to current year
#' @param slug    project folder name; defaults to the current folder
citation_box <- function(title, sources, date = NULL,
                         slug = basename(getwd())) {
  yr <- if (!is.null(date)) {
    substr(as.character(date), 1, 4)
  } else {
    format(Sys.Date(), "%Y")
  }
  url <- paste0(site_base_url(), "/projects/", slug, "/")

  div(class = "citation-box",
    div(class = "cite-head",
      span(class = "cite-label", "Cite this brief"),
      tags$button(
        type = "button",
        class = "export-btn cite-copy-btn",
        `data-copy-citation` = "1",
        "Copy citation"
      )
    ),
    p(class = "cite-text",
      HTML(paste0(
        htmltools::htmlEscape(paste0(
          "36 Counties (", yr, "). \"", title, ".\" Based on ", sources, ". ", url
        )),
        '<span data-access-date="1">.</span>'
      ))
    ),
    p(class = "cite-license",
      "Charts and cleaned datasets are free to reuse under CC-BY 4.0 with credit to 36counties.org.")
  )
}

#' Lightweight, cookie-free Buttondown email alert signup box
#'
#' @param username Buttondown username (default: "36counties")
email_signup_box <- function(username = "36counties") {
  action_url <- paste0("https://buttondown.com/api/emails/embed-subscribe/", username)
  input_id   <- paste0("bd-email-", username)

  div(class = "email-signup",
    div(class = "es-copy",
      div(class = "es-kicker", "Publication Alerts"),
      p(class = "es-headline", "Subscribe to receive an email alert when a new data brief is published.")
    ),
    tags$form(
      action = action_url,
      method = "post",
      target = "_blank",
      class  = "es-form",
      tags$label(`for` = input_id, class = "visually-hidden", "Email address"),
      tags$input(
        type        = "email",
        name        = "email",
        id          = input_id,
        class       = "es-input",
        placeholder = "you@example.com",
        required    = NA,
        autocomplete = "email"
      ),
      tags$input(type = "hidden", value = "1", name = "embed"),
      tags$button(type = "submit", class = "es-submit", "Notify Me")
    )
  )
}

# ---------------------------------------------------------------------------
# Data Repository (/data/) helpers
# ---------------------------------------------------------------------------

format_file_size <- function(bytes) {
  if (is.na(bytes) || bytes < 0) return("Unknown")
  if (bytes < 1024) return(paste0(bytes, " B"))
  if (bytes < 1024^2) return(sprintf("%.1f KB", bytes / 1024))
  sprintf("%.2f MB", bytes / (1024^2))
}

#' Reusable callout box for briefs linking to /data/<slug>/
#'
#' @param slug        dataset folder slug under /data/
#' @param title       human-readable dataset title
#' @param csv_file    CSV filename inside /data/<slug>/
#' @param grain       optional geographic grain label
#' @param coverage    optional time coverage label
#' @param description optional plain-language one-liner
data_repo_box <- function(slug, title, csv_file = paste0(slug, ".csv"),
                          grain = NULL, coverage = NULL, description = NULL) {
  page_url <- paste0("/data/", slug, "/")
  csv_url  <- paste0("/data/", slug, "/", csv_file)

  meta_bits <- c(
    if (!is.null(grain) && nzchar(grain)) paste("Grain:", grain),
    if (!is.null(coverage) && nzchar(coverage)) paste("Coverage:", coverage),
    "License: CC-BY 4.0"
  )

  div(class = "data-repo-box",
    div(class = "drb-copy",
      div(class = "drb-kicker", "Open Data Repository"),
      div(class = "drb-title", title),
      if (!is.null(description) && nzchar(description)) p(class = "drb-desc", description),
      div(class = "drb-meta",
        lapply(meta_bits, function(m) span(class = "drb-pill", m))
      )
    ),
    div(class = "drb-actions",
      a(class = "sb-btn", href = page_url, "View dataset & dictionary \u2192"),
      a(class = "sb-btn sb-primary", href = csv_url, download = NA, "\u2B07 Download CSV")
    )
  )
}

#' At-a-glance metadata bar and primary CSV download row for /data/<slug>/ pages
#'
#' @param csv_path     path to the cleaned CSV relative to the dataset page
#' @param agency       source agency name
#' @param coverage     time coverage string (e.g. "2023–2025")
#' @param grain        geographic grain string (e.g. "County (36 Oregon counties)")
#' @param updated      last updated date (YYYY-MM-DD)
#' @param county_spine TRUE if dataset uses standard Oregon county spine (fips, county_name)
#' @param slug         dataset slug (defaults to current folder)
dataset_meta_bar <- function(csv_path, agency, coverage, grain, updated,
                             county_spine = FALSE, slug = basename(getwd())) {
  df <- readr::read_csv(csv_path, show_col_types = FALSE, progress = FALSE)
  n_rows <- nrow(df)
  n_cols <- ncol(df)
  fsize  <- file.info(csv_path)$size
  if (!is.na(fsize) && fsize > 10 * 1024^2) {
    warning(sprintf("Dataset CSV '%s' is %.2f MB (exceeds 10 MB static-hosting threshold).",
                    csv_path, fsize / 1024^2))
  }

  dims_label <- paste0(
    format(n_rows, big.mark = ","), " rows \u00D7 ",
    format(n_cols, big.mark = ","), " cols"
  )

  meta_cell <- function(label, value) {
    div(class = "dm-cell",
      div(class = "dm-label", label),
      div(class = "dm-value", value)
    )
  }

  tagList(
    div(class = "data-meta-bar",
      meta_cell("Source Agency", agency),
      meta_cell("Time Coverage", coverage),
      meta_cell("Geographic Grain", grain),
      meta_cell("Last Updated", as.character(updated)),
      meta_cell("Dimensions", dims_label),
      meta_cell("File Size", format_file_size(fsize))
    ),
    div(class = "data-download-row",
      a(
        href = basename(csv_path),
        download = NA,
        class = "btn btn-primary data-dl-btn",
        "\u2B07 Download CSV"
      ),
      if (county_spine) {
        span(class = "data-spine-badge",
          HTML("Standard Oregon County Spine: <code>fips</code>, <code>county_name</code>")
        )
      }
    )
  )
}

#' Bidirectional linkage box on /data/<slug>/ pages
#'
#' @param briefs       list of list(title = ..., url = ...) for 36counties.org briefs
#' @param script_path  repo-relative path(s) to the cleaning script(s) (character vector)
#' @param source_url   original public agency source URL
#' @param source_label plain-language label for the agency source
#' @param source_date  optional agency release date string
#' @param branch       git branch name (default "main")
dataset_links_box <- function(briefs, script_path, source_url, source_label,
                              source_date = NULL, branch = "main") {
  repo <- site_repo_url()
  script_paths <- as.character(script_path)
  script_label <- if (length(script_paths) > 1) "Cleaning scripts: " else "Cleaning script: "
  script_nodes <- lapply(seq_along(script_paths), function(i) {
    sp <- sub("^/+", "", script_paths[i])
    su <- if (!is.null(repo)) paste0(repo, "/blob/", branch, "/", sp) else sp
    sep <- if (i < length(script_paths)) " \u00B7 " else ""
    tagList(a(href = su, target = "_blank", tags$code(sp), " \u2197"), sep)
  })

  brief_nodes <- if (length(briefs) == 0) {
    list(span(class = "dl-muted", "Not yet linked to a published brief."))
  } else {
    lapply(seq_along(briefs), function(i) {
      b <- briefs[[i]]
      sep <- if (i < length(briefs)) " \u00B7 " else ""
      tagList(a(href = b$url, b$title), sep)
    })
  }

  div(class = "data-links-box",
    div(class = "dl-head", "Provenance & Linked Briefs"),
    tags$ul(class = "dl-list",
      tags$li(
        tags$strong("Used in 36 Counties brief(s): "),
        brief_nodes
      ),
      tags$li(
        tags$strong(script_label),
        script_nodes
      ),
      tags$li(
        tags$strong("Original agency source: "),
        a(href = source_url, target = "_blank", paste0(source_label, " \u2197")),
        if (!is.null(source_date) && nzchar(source_date)) {
          span(class = "dl-muted", paste0(" (", source_date, ")"))
        }
      )
    )
  )
}

#' Render dictionary.csv as a clean, responsive plain-language data dictionary table
#'
#' @param dict_csv path to dictionary.csv
dataset_dictionary <- function(dict_csv = "dictionary.csv") {
  d <- readr::read_csv(dict_csv, show_col_types = FALSE, progress = FALSE,
                       col_types = readr::cols(.default = readr::col_character()))
  d[is.na(d)] <- ""

  rows <- lapply(seq_len(nrow(d)), function(i) {
    tags$tr(
      tags$td(class = "dd-col", tags$code(d$column_name[i])),
      tags$td(class = "dd-type", tags$code(d$type[i])),
      tags$td(class = "dd-desc", d$plain_language_description[i]),
      tags$td(class = "dd-notes", d$notes_or_caveats[i])
    )
  })

  div(class = "data-dict-wrap",
    tags$table(class = "data-dict-table",
      tags$thead(
        tags$tr(
          tags$th("Column Name"),
          tags$th("Type"),
          tags$th("Plain-Language Description"),
          tags$th("Notes or Caveats")
        )
      ),
      tags$tbody(rows)
    )
  )
}

#' One-click CC-BY 4.0 citation box for /data/<slug>/ pages
#'
#' @param title   dataset title
#' @param sources concise plain-text source description (no HTML tags)
#' @param date    publication or update date (YYYY-MM-DD or Date); defaults to current year
#' @param slug    dataset folder name; defaults to current folder
dataset_citation_box <- function(title, sources, date = NULL,
                                 slug = basename(getwd())) {
  yr <- if (!is.null(date)) {
    substr(as.character(date), 1, 4)
  } else {
    format(Sys.Date(), "%Y")
  }
  url <- paste0(site_base_url(), "/data/", slug, "/")

  div(class = "citation-box",
    div(class = "cite-head",
      span(class = "cite-label", "Cite this dataset"),
      tags$button(
        type = "button",
        class = "export-btn cite-copy-btn",
        `data-copy-citation` = "1",
        "Copy citation"
      )
    ),
    p(class = "cite-text",
      HTML(paste0(
        htmltools::htmlEscape(paste0(
          "36 Counties (", yr, "). \"", title, "\" [Dataset]. Cleaned from ", sources, ". ", url
        )),
        '<span data-access-date="1">.</span>'
      ))
    ),
    p(class = "cite-license",
      "Cleaned datasets and documentation are licensed under CC-BY 4.0 with attribution to 36counties.org.")
  )
}
