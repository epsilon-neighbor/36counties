# ---------------------------------------------------------------------------
# data_prep.R — Northern Pikeminnow Harvest & Columbia River Salmon Returns
#
# Fetches, parses, cleans, and validates two public datasets:
#   1. PSMFC/WDFW pikeminnow.org All-Stations basin harvest (2000-2026) +
#      1991-1999 annual harvest from ODFW/WDFW 2025 Annual Progress Report Fig. 1.4
#   2. UW Columbia River DART adult salmon & steelhead counts (1980-2026)
#      at Bonneville (BON), The Dalles (TDA), John Day (JDA), McNary (MCN),
#      and Lower Granite (LWG) dams
#
# Output CSVs:
#   - pikeminnow_basin_history.csv
#   - salmon_dam_passage_annual.csv
#   - pikeminnow-salmon-returns.csv (joined Open Data Repository dataset)
# ---------------------------------------------------------------------------

suppressPackageStartupMessages({
  library(tidyverse)
  library(rvest)
})

is_in_folder <- basename(getwd()) == "pikeminnow-salmon-returns"
out_dir <- if (is_in_folder) "." else file.path("projects", "pikeminnow-salmon-returns")
dir.create(out_dir, recursive = TRUE, showWarnings = FALSE)

repo_csv_dir <- if (is_in_folder) {
  file.path("..", "..", "data", "pikeminnow-salmon-returns")
} else {
  file.path("data", "pikeminnow-salmon-returns")
}

parse_num <- function(x) {
  x <- gsub(",", "", trimws(as.character(x)))
  x[x %in% c("", "-", "NA", "N/A")] <- NA_character_
  suppressWarnings(as.numeric(x))
}

roll_mean_k <- function(x, k = 5L) {
  n <- length(x)
  out <- rep(NA_real_, n)
  for (i in seq_len(n)) {
    if (i >= k) {
      out[i] <- mean(x[(i - k + 1L):i], na.rm = TRUE)
    }
  }
  round(out, 1)
}

# ---------------------------------------------------------------------------
# 1. Full 36-year basin harvest history (1991-2026)
#    1991-1999 from 2025 Annual Progress Report Figure 1.4 (p. 23)
#    2000-2026 from pikeminnow.org All-Stations table
# ---------------------------------------------------------------------------
scrape_station_page <- function(url) {
  doc <- read_html(url)
  tbls <- html_elements(doc, "table")
  rows_out <- list()

  for (tbl in tbls) {
    trs <- html_elements(tbl, "tr")
    if (length(trs) < 5) next

    cell_mat <- lapply(trs, function(tr) {
      html_text2(html_elements(tr, "th, td"))
    })

    title_txt <- paste(unlist(cell_mat[1:min(3, length(cell_mat))]), collapse = " ")
    m <- regmatches(title_txt, regexec("Catch Data for\\s+(.+?):\\s*(20[0-9]{2})", title_txt))[[1]]
    if (length(m) < 3) next
    yr <- as.integer(m[3])

    extract_total <- function(label_pattern) {
      idx <- which(vapply(cell_mat, function(r) length(r) >= 2 && grepl(label_pattern, r[1], ignore.case = TRUE), logical(1)))
      if (length(idx) == 0) return(NA_real_)
      r <- cell_mat[[idx[1]]]
      parse_num(r[length(r)])
    }

    rows_out[[length(rows_out) + 1L]] <- tibble::tibble(
      year          = yr,
      catch         = extract_total("^Catch$"),
      effort        = extract_total("^Effort$"),
      tags          = extract_total("^Tags$"),
      cpue_reported = extract_total("^CPUE")
    )
  }

  dplyr::bind_rows(rows_out) |> dplyr::distinct(year, .keep_all = TRUE)
}

message("Scraping All-Stations summary from pikeminnow.org...")
all_stations_raw <- scrape_station_page(
  "https://www.pikeminnow.org/catch-data/catch-data-by-station/catch-data-all-stations/"
) |>
  dplyr::arrange(year) |>
  dplyr::mutate(
    cpue = dplyr::if_else(effort > 0, round(catch / effort, 2), cpue_reported)
  )

history_1991_1999 <- tibble::tribble(
  ~year, ~catch,  ~source_note,
  1991L, 159162,  "2025 Annual Report Fig. 1.4",
  1992L, 186904,  "2025 Annual Report Fig. 1.4",
  1993L, 104536,  "2025 Annual Report Fig. 1.4",
  1994L, 129434,  "2025 Annual Report Fig. 1.4",
  1995L, 199788,  "2025 Annual Report Fig. 1.4",
  1996L, 157230,  "2025 Annual Report Fig. 1.4",
  1997L, 119488,  "2025 Annual Report Fig. 1.4",
  1998L, 108903,  "2025 Annual Report Fig. 1.4",
  1999L, 114687,  "2025 Annual Report Fig. 1.4"
) |>
  dplyr::mutate(effort = NA_real_, tags = NA_real_, cpue = NA_real_)

history_2000_2026 <- all_stations_raw |>
  dplyr::transmute(
    year,
    catch,
    effort,
    tags,
    cpue,
    source_note = "pikeminnow.org All-Stations"
  )

basin_history <- dplyr::bind_rows(history_1991_1999, history_2000_2026) |>
  dplyr::arrange(year) |>
  dplyr::mutate(
    cumulative_catch = cumsum(catch),
    rolling_5yr_avg  = roll_mean_k(catch, 5L)
  )

readr::write_csv(basin_history, file.path(out_dir, "pikeminnow_basin_history.csv"))

# ---------------------------------------------------------------------------
# 2. Columbia River DART Adult Salmon & Steelhead Passage (1980-2026)
# ---------------------------------------------------------------------------
dart_dams <- tibble::tribble(
  ~dam_code, ~dam_name,       ~region_label,                                  ~dam_order,
  "BON",     "Bonneville",    "Bonneville Dam (Lower Columbia Gateway)",      1L,
  "TDA",     "The Dalles",    "The Dalles Dam (Western Gorge)",               2L,
  "JDA",     "John Day",      "John Day Dam (Mid-Gorge)",                     3L,
  "MCN",     "McNary",        "McNary Dam (Mid-Columbia / Snake Split)",      4L,
  "LWG",     "Lower Granite", "Lower Granite Dam (Upper Snake Gateway)",      5L
)

fetch_dart <- function(code) {
  u <- sprintf(
    "https://www.cbr.washington.edu/dart/cs/php/rpt/adult_annual.php?outputFormat=csv&proj=%s&startdate=1/1&enddate=12/31",
    code
  )
  raw <- readr::read_csv(u, col_types = readr::cols(.default = readr::col_character()), show_col_types = FALSE)
  raw |>
    dplyr::mutate(year = suppressWarnings(as.integer(trimws(Year)))) |>
    dplyr::filter(!is.na(year), year >= 1980L, year <= 2026L) |>
    dplyr::transmute(
      dam_code       = code,
      year           = year,
      chinook        = parse_num(Chinook),
      jack_chinook   = parse_num(`Jack Chinook`),
      steelhead      = parse_num(Steelhead),
      wild_steelhead = parse_num(`Wild Steelhead`),
      sockeye        = parse_num(Sockeye),
      coho           = parse_num(Coho)
    )
}

message("Fetching DART adult salmon passage CSVs (BON, TDA, JDA, MCN, LWG)...")
salmon_passage <- purrr::map(dart_dams$dam_code, fetch_dart) |>
  purrr::list_rbind() |>
  dplyr::left_join(dart_dams, by = "dam_code") |>
  dplyr::arrange(dam_order, year) |>
  dplyr::group_by(dam_code) |>
  dplyr::mutate(
    total_salmonids      = rowSums(dplyr::across(c(chinook, steelhead, sockeye, coho)), na.rm = TRUE),
    chinook_roll5        = roll_mean_k(chinook, 5L),
    steelhead_roll5      = roll_mean_k(steelhead, 5L),
    wild_steelhead_roll5 = roll_mean_k(wild_steelhead, 5L)
  ) |>
  dplyr::ungroup() |>
  dplyr::select(dam_code, dam_name, region_label, dam_order, year,
                chinook, jack_chinook, steelhead, wild_steelhead, sockeye, coho,
                total_salmonids, chinook_roll5, steelhead_roll5, wild_steelhead_roll5)

readr::write_csv(salmon_passage, file.path(out_dir, "salmon_dam_passage_annual.csv"))

# ---------------------------------------------------------------------------
# 3. Joined Open Data Repository dataset (235 rows x 15 cols)
# ---------------------------------------------------------------------------
if (dir.exists(repo_csv_dir)) {
  combined_repo <- salmon_passage |>
    dplyr::select(dam_code, dam_name, region_label, year,
                  chinook, jack_chinook, steelhead, wild_steelhead, sockeye, coho,
                  total_salmonids) |>
    dplyr::left_join(
      basin_history |>
        dplyr::select(
          year,
          basin_pikeminnow_catch      = catch,
          basin_pikeminnow_effort     = effort,
          basin_pikeminnow_cpue       = cpue,
          basin_pikeminnow_cumulative = cumulative_catch
        ),
      by = "year"
    )
  readr::write_csv(combined_repo, file.path(repo_csv_dir, "pikeminnow-salmon-returns.csv"))
}

message("Cleaned CSVs written successfully to ", out_dir)
