# ---------------------------------------------------------------------------
# components.R — reusable page pieces
# ---------------------------------------------------------------------------

# Read repo-url from _quarto.yml so the GitHub link is configured in one place
site_repo_url <- function() {
  y <- readLines(file.path(SITE_ROOT, "_quarto.yml"), warn = FALSE)
  hit <- regmatches(y, regexpr("repo-url:\\s*\\S+", y))
  if (length(hit) == 0) return(NULL)
  sub("repo-url:\\s*", "", hit[1])
}

# Read site-url from _quarto.yml so canonical citation URLs stay in one place
site_base_url <- function() {
  y <- readLines(file.path(SITE_ROOT, "_quarto.yml"), warn = FALSE)
  hit <- regmatches(y, regexpr('site-url:\\s*"?([^"\\s]+)"?', y))
  if (length(hit) == 0) return("https://36counties.org")
  sub('/+$', "", gsub('"', "", sub("site-url:\\s*", "", hit[1])))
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
source_banner <- function(snapshot, sources, csv = NULL,
                          short_source = NULL,
                          slug = basename(getwd()), branch = "main",
                          sample = FALSE) {
  repo <- site_repo_url()
  gh <- if (!is.null(repo)) paste0(repo, "/tree/", branch, "/projects/", slug)

  tagList(
    if (sample) div(class = "sample-warning",
      "Illustrative sample data, not real figures. Replace before publishing."),
    div(class = "source-banner",
        `data-source-short` = short_source,
      div(class = "sb-meta",
        div(class = "sb-top-row",
          span(class = "sb-snapshot", paste("Snapshot:", snapshot)),
          span(class = "sb-byline", HTML('By <a href="/about.html">Brian Lee</a> &middot; <a href="mailto:contact@36counties.org">contact@36counties.org</a>'))
        ),
        span(HTML(paste("<strong>Source:</strong>", sources)))
      ),
      div(class = "sb-links",
        if (!is.null(csv)) a(class = "sb-btn", href = csv, download = NA, "\u2B07 Download CSV"),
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
      paste0(
        "36 Counties (", yr, "). \"", title, ".\" Based on ", sources, ". ", url
      ),
      span(`data-access-date` = "1", ".")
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
      div(class = "es-kicker", "Email Alerts"),
      p(class = "es-headline", "Get one plain-language email when a new Oregon data brief drops."),
      p(class = "es-note", "No spam, no ad trackers, unsubscribe anytime. Also available via ",
        a(href = "/index.xml", "RSS"), ".")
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
      tags$button(type = "submit", class = "es-submit", "Subscribe")
    )
  )
}
