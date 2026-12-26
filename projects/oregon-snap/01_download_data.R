# ==============================================================================
# 01_download_data.R
# Reproducible download script for Oregon SNAP Participation and Food Benefits
#
# All raw files are cached in projects/oregon-snap/raw/ alongside a
# manifest CSV recording download URLs, timestamps, and file sizes.
# Sources: USDA FNS, U.S. Census SAIPE, Oregon ODHS, Census PEP Vintage 2025,
# OMB CBSA 2023, and Census ACS 2020-2024 5-Year (S2201, B22002, B22003).
# ==============================================================================

suppressPackageStartupMessages({
  library(httr2)
  library(jsonlite)
  library(dplyr)
  library(tibble)
})

# Resolve script directory so script runs cleanly from repo root or project folder
get_project_dir <- function() {
  if (file.exists("01_download_data.R")) return(getwd())
  if (dir.exists("projects/oregon-snap")) return(normalizePath("projects/oregon-snap"))
  stop("Run from repo root or projects/oregon-snap/")
}

project_dir <- get_project_dir()
raw_dir     <- file.path(project_dir, "raw")
dir.create(raw_dir, recursive = TRUE, showWarnings = FALSE)

manifest_rows <- list()

download_cached <- function(id, source_group, url, filename, force = FALSE) {
  dest <- file.path(raw_dir, filename)
  status <- "cached"
  if (!file.exists(dest) || force) {
    message(sprintf("Downloading [%s] -> %s", id, filename))
    resp <- request(url) |>
      req_headers(`User-Agent` = "Mozilla/5.0 (compatible; 36counties.org research script)") |>
      req_timeout(60) |>
      req_retry(max_tries = 3) |>
      req_perform()
    writeBin(resp_body_raw(resp), dest)
    status <- "downloaded"
  } else {
    message(sprintf("Cached [%s] -> %s", id, filename))
  }
  info <- file.info(dest)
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

# ------------------------------------------------------------------------------
# 1. SNAP — USDA FNS Bi-Annual County Data (FNS-388A) & State Monthly Reference
# ------------------------------------------------------------------------------
fns_zip <- download_cached(
  id           = "usda_fns_388a_zip",
  source_group = "SNAP (USDA FNS)",
  url          = "https://www.fns.usda.gov/sites/default/files/resource-files/snap-zip-fns388a-2.zip",
  filename     = "snap-zip-fns388a-2.zip"
)
fns_unzip_dir <- file.path(raw_dir, "fns_388a")
if (!dir.exists(fns_unzip_dir) || length(list.files(fns_unzip_dir, recursive = TRUE)) == 0) {
  dir.create(fns_unzip_dir, recursive = TRUE, showWarnings = FALSE)
  unzip(fns_zip, exdir = fns_unzip_dir)
  message("Extracted FNS-388A archive -> ", length(list.files(fns_unzip_dir, recursive = TRUE)), " files")
}

download_cached(
  id           = "usda_fns_4fy_monthly",
  source_group = "SNAP (USDA FNS)",
  url          = "https://www.fns.usda.gov/sites/default/files/resource-files/snap-4fymonthly-12.xlsx",
  filename     = "snap-4fymonthly-12.xlsx"
)

fns_hist_zip <- download_cached(
  id           = "usda_fns_fy69_current_zip",
  source_group = "SNAP (USDA FNS)",
  url          = "https://www.fns.usda.gov/sites/default/files/resource-files/snap-zip-fy69tocurrent-12.zip",
  filename     = "snap-zip-fy69tocurrent-12.zip"
)
fns_hist_dir <- file.path(raw_dir, "fns_fy69_current")
if (!dir.exists(fns_hist_dir) || length(list.files(fns_hist_dir, recursive = TRUE)) == 0) {
  dir.create(fns_hist_dir, recursive = TRUE, showWarnings = FALSE)
  unzip(fns_hist_zip, exdir = fns_hist_dir)
  message("Extracted FNS FY69-current archive -> ", length(list.files(fns_hist_dir, recursive = TRUE)), " files")
}

download_cached(
  id           = "census_saipe_cntysnap",
  source_group = "SNAP (Census SAIPE County History)",
  url          = "https://www2.census.gov/programs-surveys/saipe/datasets/time-series/model-tables/cntysnap.csv",
  filename     = "cntysnap.csv"
)

# ------------------------------------------------------------------------------
# 2. SNAP — Oregon ODHS SNAP Public Dashboard (Official Oregon.gov link target)
# ------------------------------------------------------------------------------
download_cached(
  id           = "odhs_snap_dashboard_html",
  source_group = "SNAP (Oregon ODHS)",
  url          = "https://raw.githubusercontent.com/bglass-odhs/SNAP_Dashboard_Page/main/snap_2071_dashboard.html",
  filename     = "odhs_snap_2071_dashboard.html"
)

# ------------------------------------------------------------------------------
# 3. Demographics & Population — Census PEP 2020-2025 + ACS 2020-2024 5-Year
# ------------------------------------------------------------------------------
download_cached(
  id           = "census_pep_2025_or",
  source_group = "Census PEP Vintage 2025",
  url          = "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/asrh/cc-est2025-agesex-41.csv",
  filename     = "cc-est2025-agesex-41.csv"
)

download_cached(
  id           = "omb_cbsa_2023",
  source_group = "OMB Peer Tiers",
  url          = "https://www2.census.gov/programs-surveys/metro-micro/geographies/reference-files/2023/delineation-files/list1_2023.xlsx",
  filename     = "list1_2023.xlsx"
)

acs_tables <- tribble(
  ~id,                 ~table_id,             ~geo,                   ~filename,
  "acs_s2201_cty",     "ACSST5Y2024.S2201",   "040XX00US41$0500000",  "acs_2024_s2201_counties.json",
  "acs_s2201_state",   "ACSST5Y2024.S2201",   "040XX00US41",          "acs_2024_s2201_state.json",
  "acs_b22002_cty",    "ACSDT5Y2024.B22002",  "040XX00US41$0500000",  "acs_2024_b22002_counties.json",
  "acs_b22002_state",  "ACSDT5Y2024.B22002",  "040XX00US41",          "acs_2024_b22002_state.json",
  "acs_b22003_cty",    "ACSDT5Y2024.B22003",  "040XX00US41$0500000",  "acs_2024_b22003_counties.json",
  "acs_b22003_state",  "ACSDT5Y2024.B22003",  "040XX00US41",          "acs_2024_b22003_state.json",
  "acs_b22007_cty",    "ACSDT5Y2024.B22007",  "040XX00US41$0500000",  "acs_2024_b22007_counties.json",
  "acs_b22007_state",  "ACSDT5Y2024.B22007",  "040XX00US41",          "acs_2024_b22007_state.json"
)

for (i in seq_len(nrow(acs_tables))) {
  row <- acs_tables[i, ]
  url <- sprintf("https://data.census.gov/api/access/data/table?id=%s&g=%s", row$table_id, row$geo)
  download_cached(row$id, "Census ACS 2020-2024 5-Year", url, row$filename)
}

# ------------------------------------------------------------------------------
# Write download manifest
# ------------------------------------------------------------------------------
manifest <- bind_rows(manifest_rows)
readr::write_csv(manifest, file.path(raw_dir, "download_manifest.csv"))
message("\nDownload manifest written: ", nrow(manifest), " files verified.")
print(manifest |> select(id, filename, bytes, status), n = 30)
