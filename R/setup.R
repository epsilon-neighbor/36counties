# ---------------------------------------------------------------------------
# setup.R — load once at the top of every project:
#   source("../../R/setup.R")
# ---------------------------------------------------------------------------

suppressPackageStartupMessages({
  library(tidyverse)
  library(htmltools)
  library(scales)
})

# Load optional interactive/table packages safely so a blocked or missing
# native DLL (e.g. gdtools.dll via ggiraph) does not break briefs that don't use them.
for (.pkg in c("ggiraph", "reactable", "flextable")) {
  tryCatch(
    suppressPackageStartupMessages(library(.pkg, character.only = TRUE)),
    error = function(e) invisible(NULL)
  )
}
rm(.pkg)

# Find the site root (folder containing _quarto.yml), whether rendering
# with Quarto or running chunks interactively in RStudio.
find_site_root <- function() {
  env <- Sys.getenv("QUARTO_PROJECT_DIR")
  if (nzchar(env) && file.exists(file.path(env, "_quarto.yml"))) {
    return(normalizePath(env, winslash = "/"))
  }
  d <- normalizePath(getwd(), winslash = "/")
  repeat {
    if (file.exists(file.path(d, "_quarto.yml"))) return(d)
    parent <- dirname(d)
    if (parent == d) stop("Couldn't find _quarto.yml above ", getwd())
    d <- parent
  }
}

SITE_ROOT <- find_site_root()

source(file.path(SITE_ROOT, "R", "theme_36counties.R"))
source(file.path(SITE_ROOT, "R", "components.R"))
