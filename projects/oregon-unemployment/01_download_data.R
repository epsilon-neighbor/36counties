# ==============================================================================
# projects/oregon-unemployment/01_download_data.R
# Pure-BLS reproducible download script for Oregon Unemployment & Labor Force
# Core Tracker (1990-2026).
#
# Sources:
#   1. BLS Local Area Unemployment Statistics (LAUS) flat files (1990-2026)
#   2. BLS Alternative Measures of Labor Underutilization (U-1 to U-6)
#   3. FRED official BLS U.S. benchmark CSVs (1948/1994-2026)
#
# Run from repo root or project folder:
#   "C:\Program Files\R\R-4.6.1\bin\Rscript.exe" projects/oregon-unemployment/01_download_data.R
# ==============================================================================

suppressPackageStartupMessages({
  library(httr2)
  library(dplyr)
  library(tibble)
  library(readr)
})

get_project_dir <- function() {
  if (file.exists("01_download_data.R") && grepl("oregon-unemployment", getwd())) {
    return(normalizePath(getwd(), winslash = "/"))
  }
  if (dir.exists("projects/oregon-unemployment")) {
    return(normalizePath("projects/oregon-unemployment", winslash = "/"))
  }
  stop("Run from the 36counties repo root or projects/oregon-unemployment/.")
}

project_dir <- get_project_dir()
raw_dir     <- file.path(project_dir, "raw")
dir.create(raw_dir, recursive = TRUE, showWarnings = FALSE)

force_refresh <- identical(tolower(Sys.getenv("FORCE_REFRESH", "false")), "true")
manifest_rows <- list()

download_cached <- function(id, source_group, url, filename, timeout_sec = 90, force = force_refresh) {
  dest <- file.path(raw_dir, filename)
  status <- "cached"
  if (!file.exists(dest) || file.info(dest)$size < 100 || force) {
    message(sprintf("Downloading [%s] -> %s", id, filename))
    resp <- request(url) |>
      req_headers("User-Agent" = "36counties.org research (contact@36counties.org)") |>
      req_timeout(timeout_sec) |>
      req_retry(max_tries = 3) |>
      req_perform()
    writeBin(resp_body_raw(resp), dest)
    status <- "downloaded"
  } else {
    message(sprintf("Cached [%s] -> %s", id, filename))
  }
  info <- file.info(dest)
  stopifnot(info$size > 0)
  manifest_rows[[length(manifest_rows) + 1L]] <<- tibble(
    id           = id,
    source_group = source_group,
    filename     = filename,
    bytes        = as.numeric(info$size),
    status       = status,
    fetched_utc  = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
    url          = url
  )
  invisible(dest)
}

# 1. BLS LAUS Flat Files (1990-2026, Oregon statewide + 36 counties + MSAs)
laus_files <- tribble(
  ~id,            ~filename,          ~url,                                                            ~timeout,
  "laus_or_data", "la.data.44.Oregon","https://download.bls.gov/pub/time.series/la/la.data.44.Oregon", 120,
  "laus_area",    "la.area",          "https://download.bls.gov/pub/time.series/la/la.area",           60,
  "laus_series",  "la.series",        "https://download.bls.gov/pub/time.series/la/la.series",         90,
  "laus_measure", "la.measure",       "https://download.bls.gov/pub/time.series/la/la.measure",        30,
  "laus_footnote","la.footnote",      "https://download.bls.gov/pub/time.series/la/la.footnote",       30
)
for (i in seq_len(nrow(laus_files))) {
  r <- laus_files[i, ]
  download_cached(r$id, "BLS LAUS Flat Files", r$url, r$filename, timeout_sec = r$timeout)
}

# 2. BLS Alternative Measures of Labor Underutilization (State U-1 to U-6)
download_cached(
  id           = "bls_stalt_moave",
  source_group = "BLS State U-1 to U-6",
  url          = "https://www.bls.gov/lau/stalt-moave.xlsx",
  filename     = "stalt-moave.xlsx",
  timeout_sec  = 90
)
download_cached(
  id           = "bls_stalt_latest_htm",
  source_group = "BLS State U-1 to U-6",
  url          = "https://www.bls.gov/lau/stalt.htm",
  filename     = "stalt.htm",
  timeout_sec  = 60
)

# 3. FRED Official BLS U.S. Benchmark CSVs
fred_series <- tribble(
  ~id,              ~filename,            ~series_id,
  "fred_unrate",    "fred_UNRATE.csv",    "UNRATE",
  "fred_unratensa", "fred_UNRATENSA.csv", "UNRATENSA",
  "fred_civpart",   "fred_CIVPART.csv",   "CIVPART",
  "fred_u6rate",    "fred_U6RATE.csv",    "U6RATE"
)
for (i in seq_len(nrow(fred_series))) {
  r <- fred_series[i, ]
  u <- paste0("https://fred.stlouisfed.org/graph/fredgraph.csv?id=", r$series_id)
  download_cached(r$id, "FRED (BLS US Benchmarks)", u, r$filename, timeout_sec = 60)
}

manifest <- bind_rows(manifest_rows)
write_csv(manifest, file.path(raw_dir, "download_manifest.csv"))
message(sprintf("\nDownload manifest written: %d files verified (%.2f MB total).",
                nrow(manifest), sum(manifest$bytes) / 1e6))
print(manifest |> select(id, filename, bytes, status), n = 20)
