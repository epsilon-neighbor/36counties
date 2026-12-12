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

#' Standard source & snapshot banner for the top of every project page
#'
#' @param snapshot   e.g. "Q3 2026" or "Fall 2026"
#' @param sources    character; plain-language source description (HTML allowed)
#' @param csv        filename of the cleaned CSV in this folder (also list it under
#'                   `resources:` in the page front matter so it gets published)
#' @param slug       project folder name; defaults to the current folder
#' @param branch     git branch for the GitHub link
#' @param sample     TRUE to show an "illustrative data" warning
source_banner <- function(snapshot, sources, csv = NULL,
                          slug = basename(getwd()), branch = "main",
                          sample = FALSE) {
  repo <- site_repo_url()
  gh <- if (!is.null(repo)) paste0(repo, "/tree/", branch, "/projects/", slug)

  tagList(
    if (sample) div(class = "sample-warning",
      "Illustrative sample data, not real figures. Replace before publishing."),
    div(class = "source-banner",
      div(class = "sb-meta",
        span(class = "sb-snapshot", paste("Snapshot:", snapshot)),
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
