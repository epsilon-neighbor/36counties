# ==============================================================================
# projects/oregon-unemployment/data_prep.R
# Pure-BLS pipeline for the Oregon Unemployment & Labor Force Core Tracker.
# Joins BLS LAUS (1990-2026), BLS State U-1 to U-6 (2003-2026 Q3), and FRED
# U.S. benchmarks onto data/_spines/oregon_county_spine.csv (41001-41071).
#
# All rates are stored as percentages on a 0-100 scale (*_pct).
#
# Outputs written to projects/oregon-unemployment/clean/:
#   1. oregon_laus_county_monthly.csv  (36 counties x 1990-latest monthly NSA)
#   2. oregon_laus_county_annual.csv   (36 counties x 1990-2025 annual M13)
#   3. oregon_county_summary.csv       (36-row county master incl. seas_m01..m12)
#   4. oregon_state_us_monthly.csv     (1990-latest OR SA/NSA + US FRED monthly)
#   5. oregon_u6_underutilization.csv  (2003-2026 Q3 OR & US U-1 through U-6)
#
# Also writes projects/oregon-unemployment/unemp_data_audit.rds
# ==============================================================================

suppressPackageStartupMessages({
  library(dplyr)
  library(tidyr)
  library(readr)
  library(stringr)
  library(tibble)
  library(readxl)
})

get_project_dir <- function() {
  if (file.exists("data_prep.R") && grepl("oregon-unemployment", getwd())) {
    return(normalizePath(getwd(), winslash = "/"))
  }
  if (dir.exists("projects/oregon-unemployment")) {
    return(normalizePath("projects/oregon-unemployment", winslash = "/"))
  }
  stop("Run from the 36counties repo root or projects/oregon-unemployment/.")
}

project_dir <- get_project_dir()
repo_root   <- normalizePath(file.path(project_dir, "..", ".."), winslash = "/")
raw_dir     <- file.path(project_dir, "raw")
clean_dir   <- file.path(project_dir, "clean")
dir.create(clean_dir, recursive = TRUE, showWarnings = FALSE)

assert_no_nan_inf <- function(df, name) {
  num_cols <- names(df)[vapply(df, is.numeric, logical(1))]
  for (col in num_cols) {
    v <- df[[col]]
    if (any(is.nan(v), na.rm = TRUE) || any(is.infinite(v), na.rm = TRUE)) {
      stop(sprintf("[%s] Found NaN/Inf in column '%s'", name, col))
    }
  }
}

# ------------------------------------------------------------------------------
# 0. Load Canonical 36-County Oregon Spine
# ------------------------------------------------------------------------------
spine <- read_csv(
  file.path(repo_root, "data", "_spines", "oregon_county_spine.csv"),
  col_types = cols(fips = col_character(), fips3 = col_character()),
  show_col_types = FALSE
)
stopifnot(nrow(spine) == 36L, n_distinct(spine$fips) == 36L)

# ------------------------------------------------------------------------------
# 1. BLS LAUS Flat Files (Oregon Statewide + 36 Counties, 1990-latest)
# ------------------------------------------------------------------------------
message("Parsing BLS LAUS flat files...")
la_series <- read_tsv(
  file.path(raw_dir, "la.series"),
  col_types = cols(.default = "c"),
  trim_ws = TRUE,
  show_col_types = FALSE
) |>
  select(series_id, area_type_code, area_code, measure_code, seasonal, begin_year, end_year, end_period)

la_raw <- read_tsv(
  file.path(raw_dir, "la.data.44.Oregon"),
  col_types = cols(
    series_id      = col_character(),
    year           = col_integer(),
    period         = col_character(),
    value          = col_character(),
    footnote_codes = col_character()
  ),
  trim_ws = TRUE,
  show_col_types = FALSE
) |>
  mutate(
    value_num      = suppressWarnings(as.numeric(na_if(na_if(str_trim(value), "-"), ""))),
    footnote_codes = na_if(str_trim(coalesce(footnote_codes, "")), "")
  ) |>
  inner_join(
    la_series |> filter(area_type_code %in% c("A", "F")),
    by = "series_id"
  ) |>
  mutate(
    measure_name = case_when(
      measure_code == "03" ~ "unemp_rate_pct",
      measure_code == "04" ~ "unemployed",
      measure_code == "05" ~ "employed",
      measure_code == "06" ~ "labor_force",
      measure_code == "07" ~ "emppop_ratio_pct",
      measure_code == "08" ~ "lfpr_16p_pct",
      measure_code == "09" ~ "civ_noninst_pop",
      TRUE ~ NA_character_
    )
  ) |>
  filter(!is.na(measure_name), year >= 1990L)

# 1A. Oregon Statewide Monthly (1990-latest, SA + NSA)
state_laus_long <- la_raw |>
  filter(area_type_code == "A", str_detect(period, "^M(0[1-9]|1[0-2])$")) |>
  mutate(
    month = as.integer(substr(period, 2, 3)),
    date  = as.Date(sprintf("%04d-%02d-01", year, month))
  )

state_sa_wide <- state_laus_long |>
  filter(seasonal == "S") |>
  select(date, year, month, measure_name, value_num) |>
  pivot_wider(names_from = measure_name, values_from = value_num, names_prefix = "or_sa_")

state_nsa_wide <- state_laus_long |>
  filter(seasonal == "U") |>
  group_by(date, year, month) |>
  mutate(state_footnote = paste(sort(unique(na.omit(footnote_codes))), collapse = ";")) |>
  ungroup() |>
  select(date, year, month, state_footnote, measure_name, value_num) |>
  pivot_wider(names_from = measure_name, values_from = value_num, names_prefix = "or_nsa_") |>
  mutate(state_footnote = na_if(state_footnote, ""))

# Statewide Annual M13 NSA
state_annual <- la_raw |>
  filter(area_type_code == "A", seasonal == "U", period == "M13") |>
  group_by(year) |>
  mutate(state_footnote = paste(sort(unique(na.omit(footnote_codes))), collapse = ";")) |>
  ungroup() |>
  select(year, state_footnote, measure_name, value_num) |>
  pivot_wider(names_from = measure_name, values_from = value_num, names_prefix = "or_nsa_") |>
  mutate(state_footnote = na_if(state_footnote, ""))

# 1B. County Monthly (36 counties x 1990-latest, NSA)
cty_monthly_long <- la_raw |>
  filter(area_type_code == "F", seasonal == "U", str_detect(period, "^M(0[1-9]|1[0-2])$")) |>
  mutate(
    fips  = substr(area_code, 3, 7),
    month = as.integer(substr(period, 2, 3)),
    date  = as.Date(sprintf("%04d-%02d-01", year, month))
  )

stopifnot(n_distinct(cty_monthly_long$fips) == 36L)
stopifnot(all(sort(unique(cty_monthly_long$fips)) == sort(spine$fips)))

cty_flags <- cty_monthly_long |>
  group_by(fips, date, year, month) |>
  summarise(
    footnote_codes = na_if(paste(sort(unique(na.omit(footnote_codes))), collapse = ";"), ""),
    .groups = "drop"
  ) |>
  mutate(
    is_preliminary  = coalesce(str_detect(footnote_codes, "P"), FALSE),
    is_shutdown_gap = coalesce(str_detect(footnote_codes, "X"), FALSE)
  )

cty_monthly <- cty_monthly_long |>
  select(fips, date, year, month, measure_name, value_num) |>
  pivot_wider(names_from = measure_name, values_from = value_num) |>
  left_join(cty_flags, by = c("fips", "date", "year", "month")) |>
  left_join(
    state_nsa_wide |> select(date, state_unemp_rate_nsa_pct = or_nsa_unemp_rate_pct),
    by = "date"
  ) |>
  arrange(fips, date) |>
  group_by(fips) |>
  mutate(
    unemp_rate_12mo_avg = vapply(seq_along(unemp_rate_pct), function(i) {
      if (i < 12L) return(NA_real_)
      lo <- i - 11L
      vals <- unemp_rate_pct[lo:i]
      if (all(is.na(vals))) NA_real_ else round(mean(vals, na.rm = TRUE), 2)
    }, numeric(1)),
    n_months_12mo = vapply(seq_along(unemp_rate_pct), function(i) {
      lo <- max(1L, i - 11L)
      as.integer(sum(!is.na(unemp_rate_pct[lo:i])))
    }, integer(1)),
    unemp_rate_yoy_pp   = round(unemp_rate_pct - lag(unemp_rate_pct, 12L), 2),
    labor_force_yoy_pct = round((labor_force - lag(labor_force, 12L)) / lag(labor_force, 12L) * 100, 2),
    gap_vs_state_pp     = round(unemp_rate_pct - state_unemp_rate_nsa_pct, 2)
  ) |>
  ungroup() |>
  left_join(
    spine |> select(fips, county_name, region, peer_tier, small_county_flag),
    by = "fips"
  ) |>
  select(
    fips, county_name, region, peer_tier, small_county_flag,
    date, year, month,
    labor_force, employed, unemployed, unemp_rate_pct,
    unemp_rate_12mo_avg, n_months_12mo,
    unemp_rate_yoy_pp, labor_force_yoy_pct,
    state_unemp_rate_nsa_pct, gap_vs_state_pp,
    footnote_codes, is_preliminary, is_shutdown_gap
  )

oct25 <- cty_monthly |> filter(date == as.Date("2025-10-01"))
stopifnot(nrow(oct25) == 36L, all(oct25$is_shutdown_gap), all(is.na(oct25$unemp_rate_pct)))

# 1C. County Annual M13 (36 counties x 1990-2025)
cty_annual_long <- la_raw |>
  filter(area_type_code == "F", seasonal == "U", period == "M13") |>
  mutate(fips = substr(area_code, 3, 7))

cty_annual_flags <- cty_annual_long |>
  group_by(fips, year) |>
  summarise(
    footnote_codes = na_if(paste(sort(unique(na.omit(footnote_codes))), collapse = ";"), ""),
    .groups = "drop"
  ) |>
  mutate(is_11mo_2025_avg = year == 2025L & coalesce(str_detect(footnote_codes, "G"), FALSE))

cty_seasonal_yr <- cty_monthly |>
  filter(year <= 2025L) |>
  group_by(fips, year) |>
  summarise(
    n_valid_months        = as.integer(sum(!is.na(unemp_rate_pct))),
    peak_unemp_rate_pct   = if (all(is.na(unemp_rate_pct))) NA_real_ else max(unemp_rate_pct, na.rm = TRUE),
    peak_month            = if (all(is.na(unemp_rate_pct))) NA_integer_ else month[which.max(unemp_rate_pct)],
    trough_unemp_rate_pct = if (all(is.na(unemp_rate_pct))) NA_real_ else min(unemp_rate_pct, na.rm = TRUE),
    trough_month          = if (all(is.na(unemp_rate_pct))) NA_integer_ else month[which.min(unemp_rate_pct)],
    seasonal_swing_pp     = round(peak_unemp_rate_pct - trough_unemp_rate_pct, 2),
    .groups = "drop"
  )

cty_annual <- cty_annual_long |>
  select(fips, year, measure_name, value_num) |>
  pivot_wider(names_from = measure_name, values_from = value_num) |>
  left_join(cty_annual_flags, by = c("fips", "year")) |>
  left_join(cty_seasonal_yr, by = c("fips", "year")) |>
  left_join(state_annual |> select(year, state_unemp_rate_pct = or_nsa_unemp_rate_pct), by = "year") |>
  arrange(fips, year) |>
  group_by(fips) |>
  mutate(
    labor_force_yoy_pct = round((labor_force - lag(labor_force, 1L)) / lag(labor_force, 1L) * 100, 2),
    gap_vs_state_pp     = round(unemp_rate_pct - state_unemp_rate_pct, 2)
  ) |>
  ungroup() |>
  group_by(year) |>
  mutate(rank_unemp_rate = min_rank(desc(unemp_rate_pct))) |>
  ungroup() |>
  left_join(spine |> select(fips, county_name, region, peer_tier, small_county_flag), by = "fips") |>
  select(
    fips, county_name, region, peer_tier, small_county_flag, year,
    labor_force, employed, unemployed, unemp_rate_pct,
    rank_unemp_rate, state_unemp_rate_pct, gap_vs_state_pp,
    labor_force_yoy_pct,
    n_valid_months, peak_month, peak_unemp_rate_pct, trough_month, trough_unemp_rate_pct, seasonal_swing_pp,
    footnote_codes, is_11mo_2025_avg
  )

ann25 <- cty_annual |> filter(year == 2025L)
stopifnot(nrow(ann25) == 36L, all(ann25$is_11mo_2025_avg))

spine_cmp <- ann25 |>
  left_join(spine |> select(fips, bls_unemp_rate_2025), by = "fips") |>
  mutate(rate_diff_pp = abs(unemp_rate_pct - bls_unemp_rate_2025 * 100))
stopifnot(max(spine_cmp$rate_diff_pp) <= 0.05)

cty_sum_vs_state <- cty_monthly |>
  filter(!is_shutdown_gap) |>
  group_by(date) |>
  summarise(
    sum_lf  = sum(labor_force, na.rm = TRUE),
    sum_emp = sum(employed, na.rm = TRUE),
    sum_unp = sum(unemployed, na.rm = TRUE),
    .groups = "drop"
  ) |>
  left_join(state_nsa_wide |> select(date, or_nsa_labor_force, or_nsa_employed, or_nsa_unemployed), by = "date") |>
  mutate(
    diff_lf  = sum_lf - or_nsa_labor_force,
    diff_emp = sum_emp - or_nsa_employed,
    diff_unp = sum_unp - or_nsa_unemployed
  )

# ------------------------------------------------------------------------------
# 2. FRED Official BLS U.S. Benchmarks -> oregon_state_us_monthly.csv
# ------------------------------------------------------------------------------
message("Parsing FRED U.S. benchmarks...")
read_fred <- function(filename, col_name) {
  raw_f <- read_csv(file.path(raw_dir, filename), show_col_types = FALSE,
                    col_types = cols(observation_date = col_date(), .default = col_character()))
  tibble(
    date = raw_f$observation_date,
    !!col_name := suppressWarnings(as.numeric(na_if(raw_f[[2]], ".")))
  )
}

fred_all <- read_fred("fred_UNRATE.csv", "us_unemp_sa_pct") |>
  full_join(read_fred("fred_UNRATENSA.csv", "us_unemp_nsa_pct"), by = "date") |>
  full_join(read_fred("fred_CIVPART.csv", "us_lfpr_16p_sa_pct"), by = "date") |>
  full_join(read_fred("fred_U6RATE.csv", "us_u6_sa_pct"), by = "date") |>
  filter(date >= as.Date("1990-01-01"))

state_us_monthly <- state_sa_wide |>
  full_join(state_nsa_wide, by = c("date", "year", "month")) |>
  full_join(fred_all, by = "date") |>
  mutate(
    year  = as.integer(format(date, "%Y")),
    month = as.integer(format(date, "%m")),
    is_shutdown_gap = coalesce(str_detect(state_footnote, "X"), FALSE),
    is_preliminary  = coalesce(str_detect(state_footnote, "P"), FALSE),
    or_minus_us_unemp_sa_pp = round(or_sa_unemp_rate_pct - us_unemp_sa_pct, 2),
    or_minus_us_lfpr_sa_pp  = round(or_sa_lfpr_16p_pct - us_lfpr_16p_sa_pct, 2)
  ) |>
  filter(date >= as.Date("1990-01-01")) |>
  arrange(date) |>
  select(
    date, year, month,
    starts_with("or_sa_"),
    starts_with("or_nsa_"),
    us_unemp_sa_pct, us_unemp_nsa_pct, us_lfpr_16p_sa_pct, us_u6_sa_pct,
    or_minus_us_unemp_sa_pp, or_minus_us_lfpr_sa_pp,
    state_footnote, is_preliminary, is_shutdown_gap
  )

# ------------------------------------------------------------------------------
# 3. BLS State Alternative Measures of Labor Underutilization (U-1 to U-6)
# ------------------------------------------------------------------------------
message("Parsing BLS stalt-moave.xlsx (U-1 to U-6)...")
stalt_path <- file.path(raw_dir, "stalt-moave.xlsx")

clean_stalt <- function(df, window_months) {
  df |>
    filter(State %in% c("Oregon", "United States")) |>
    transmute(
      geography               = State,
      start_year              = as.integer(`Start year`),
      start_quarter           = as.integer(`Start quarter`),
      end_year                = as.integer(`End year`),
      end_quarter             = as.integer(`End quarter`),
      period_label            = str_squish(as.character(`Unique period`)),
      avg_window_months       = as.integer(window_months),
      unemp_15p_weeks         = suppressWarnings(as.numeric(`Unemployed 15+ weeks`)),
      job_losers              = suppressWarnings(as.numeric(`Job losers`)),
      discouraged             = suppressWarnings(as.numeric(`Discouraged workers`)),
      marginally_attached     = suppressWarnings(as.numeric(`All marginally attached`)),
      involuntary_pt          = suppressWarnings(as.numeric(`Involuntary part time employed`)),
      civilian_lf             = suppressWarnings(as.numeric(`Civilian labor force`)),
      employed                = suppressWarnings(as.numeric(Employed)),
      unemployed              = suppressWarnings(as.numeric(Unemployed)),
      u1_pct                  = suppressWarnings(as.numeric(`U-1`)),
      u2_pct                  = suppressWarnings(as.numeric(`U-2`)),
      u3_pct                  = suppressWarnings(as.numeric(`U-3`)),
      u4_pct                  = suppressWarnings(as.numeric(`U-4`)),
      u5_pct                  = suppressWarnings(as.numeric(`U-5`)),
      u6_pct                  = suppressWarnings(as.numeric(`U-6`))
    ) |>
    mutate(
      end_date                = as.Date(sprintf("%04d-%02d-01", end_year, end_quarter * 3L)),
      u6_minus_u3_pp          = round(u6_pct - u3_pct, 2),
      is_11mo_shutdown_window = window_months == 11L
    )
}

u6_all <- bind_rows(
  clean_stalt(suppressMessages(read_excel(stalt_path, sheet = 1, skip = 1)), 12L),
  clean_stalt(suppressMessages(read_excel(stalt_path, sheet = 2, skip = 2)), 11L)
) |>
  arrange(geography, end_date)

if (!("United States" %in% u6_all$geography)) {
  us_qtr <- fred_all |>
    filter(date >= as.Date("2002-04-01"), !is.na(us_u6_sa_pct), !is.na(us_unemp_sa_pct)) |>
    mutate(
      y = as.integer(format(date, "%Y")),
      q = as.integer(ceiling(as.integer(format(date, "%m")) / 3))
    ) |>
    group_by(y, q) |>
    summarise(u3_q = mean(us_unemp_sa_pct, na.rm = TRUE), u6_q = mean(us_u6_sa_pct, na.rm = TRUE), .groups = "drop") |>
    arrange(y, q) |>
    mutate(
      u3_pct = round(vapply(seq_len(n()), function(i) if (i < 4) NA_real_ else mean(u3_q[(i-3):i]), numeric(1)), 1),
      u6_pct = round(vapply(seq_len(n()), function(i) if (i < 4) NA_real_ else mean(u6_q[(i-3):i]), numeric(1)), 1),
      end_year = y,
      end_quarter = q,
      end_date = as.Date(sprintf("%04d-%02d-01", y, q * 3L))
    ) |>
    filter(!is.na(u6_pct), end_date %in% unique(u6_all$end_date)) |>
    transmute(
      geography = "United States (FRED 4-Qtr SA)",
      start_year = NA_integer_, start_quarter = NA_integer_,
      end_year, end_quarter,
      period_label = sprintf("%d Q%d 4-qtr avg", end_year, end_quarter),
      avg_window_months = ifelse(end_date >= as.Date("2025-12-01") & end_date <= as.Date("2026-09-01"), 11L, 12L),
      unemp_15p_weeks = NA_real_, job_losers = NA_real_, discouraged = NA_real_,
      marginally_attached = NA_real_, involuntary_pt = NA_real_,
      civilian_lf = NA_real_, employed = NA_real_, unemployed = NA_real_,
      u1_pct = NA_real_, u2_pct = NA_real_, u3_pct,
      u4_pct = NA_real_, u5_pct = NA_real_, u6_pct,
      end_date,
      u6_minus_u3_pp = round(u6_pct - u3_pct, 2),
      is_11mo_shutdown_window = end_date >= as.Date("2025-12-01") & end_date <= as.Date("2026-09-01")
    )
  u6_all <- bind_rows(u6_all, us_qtr) |> arrange(geography, end_date)
}

# ------------------------------------------------------------------------------
# 4. Build Pure-BLS 36-County Master Summary Table (incl. 12-mo seasonal curve)
# ------------------------------------------------------------------------------
latest_cty_date <- max(cty_monthly$date[!is.na(cty_monthly$unemp_rate_pct)])

cty_latest <- cty_monthly |>
  filter(date == latest_cty_date) |>
  transmute(
    fips,
    latest_month           = date,
    latest_is_prelim       = is_preliminary,
    latest_labor_force     = labor_force,
    latest_employed        = employed,
    latest_unemployed      = unemployed,
    latest_unemp_rate_pct  = unemp_rate_pct,
    latest_yoy_pp          = unemp_rate_yoy_pp,
    latest_12mo_avg_pct    = unemp_rate_12mo_avg,
    latest_n_months_12mo   = n_months_12mo,
    latest_gap_vs_state_pp = gap_vs_state_pp
  ) |>
  mutate(rank_latest_12mo_avg = min_rank(desc(latest_12mo_avg_pct)))

cty_cycles <- cty_monthly |>
  group_by(fips) |>
  summarise(
    gr_peak_pct = max(unemp_rate_pct[year >= 2008 & year <= 2011], na.rm = TRUE),
    gr_peak_date = {
      sub <- pick(date, year, unemp_rate_pct) |> filter(year >= 2008, year <= 2011, !is.na(unemp_rate_pct))
      sub$date[which.max(sub$unemp_rate_pct)]
    },
    covid_peak_pct = max(unemp_rate_pct[year == 2020], na.rm = TRUE),
    covid_peak_date = {
      sub <- pick(date, year, unemp_rate_pct) |> filter(year == 2020, !is.na(unemp_rate_pct))
      sub$date[which.max(sub$unemp_rate_pct)]
    },
    postcovid_trough_pct = min(unemp_rate_pct[year >= 2021 & year <= 2024], na.rm = TRUE),
    postcovid_trough_date = {
      sub <- pick(date, year, unemp_rate_pct) |> filter(year >= 2021, year <= 2024, !is.na(unemp_rate_pct))
      sub$date[which.min(sub$unemp_rate_pct)]
    },
    .groups = "drop"
  )

cty_ann_piv <- cty_annual |>
  filter(year %in% c(1990L, 2000L, 2015L, 2019L, 2024L, 2025L)) |>
  select(fips, year, labor_force, unemp_rate_pct) |>
  pivot_wider(
    names_from = year,
    values_from = c(labor_force, unemp_rate_pct),
    names_glue = "{ifelse(.value=='labor_force','lf','unemp')}_{year}_avg"
  ) |>
  rename(unemp_2025_11mo_avg_pct = unemp_2025_avg) |>
  mutate(
    lf_10yr_pct_chg_2015_2025 = round((lf_2025_avg - lf_2015_avg) / lf_2015_avg * 100, 1),
    lf_pct_chg_2019_2025      = round((lf_2025_avg - lf_2019_avg) / lf_2019_avg * 100, 1)
  )

mode_month <- function(x) {
  ux <- na.omit(x)
  tab <- sort(table(ux), decreasing = TRUE)
  as.integer(names(tab)[1])
}

cty_seasonality <- cty_annual |>
  filter(year %in% c(2015:2019, 2022:2024)) |>
  group_by(fips) |>
  summarise(
    typical_seasonal_swing_pp = round(median(seasonal_swing_pp, na.rm = TRUE), 2),
    typical_peak_month        = mode_month(peak_month),
    typical_trough_month      = mode_month(trough_month),
    .groups = "drop"
  )

# 12-month normal-year median NSA profile (2015-2019 & 2022-2024)
cty_seas_curve <- cty_monthly |>
  filter(year %in% c(2015:2019, 2022:2024)) |>
  group_by(fips, month) |>
  summarise(med_rate = round(median(unemp_rate_pct, na.rm = TRUE), 2), .groups = "drop") |>
  pivot_wider(names_from = month, values_from = med_rate, names_prefix = "seas_m") |>
  rename_with(\(x) sprintf("seas_m%02d", as.integer(sub("seas_m", "", x))), starts_with("seas_m"))

county_summary <- spine |>
  select(
    fips, county_name, slug, abbr, tile_x, tile_y, region, peer_tier, small_county_flag,
    pop_psu_2016, pop_psu_2026, pop_10yr_pct_chg_psu
  ) |>
  mutate(pop_10yr_pct_chg_pct = round(pop_10yr_pct_chg_psu * 100, 1)) |>
  select(-pop_10yr_pct_chg_psu) |>
  left_join(cty_latest, by = "fips") |>
  left_join(cty_ann_piv, by = "fips") |>
  left_join(cty_cycles, by = "fips") |>
  left_join(cty_seasonality, by = "fips") |>
  left_join(cty_seas_curve, by = "fips") |>
  mutate(chg_2019_to_latest12mo_pp = round(latest_12mo_avg_pct - unemp_2019_avg, 2)) |>
  arrange(fips)

stopifnot(
  nrow(county_summary) == 36L,
  n_distinct(county_summary$fips) == 36L,
  all(county_summary$fips == spine$fips),
  !anyNA(county_summary$latest_unemp_rate_pct),
  !anyNA(county_summary$seas_m01),
  !anyNA(county_summary$seas_m12)
)

outputs <- list(
  oregon_laus_county_monthly = cty_monthly,
  oregon_laus_county_annual  = cty_annual,
  oregon_county_summary      = county_summary,
  oregon_state_us_monthly    = state_us_monthly,
  oregon_u6_underutilization = u6_all
)

for (nm in names(outputs)) {
  assert_no_nan_inf(outputs[[nm]], nm)
  write_csv(outputs[[nm]], file.path(clean_dir, paste0(nm, ".csv")))
}

audit_obj <- list(
  latest_county_laus_date  = latest_cty_date,
  latest_state_laus_date   = max(state_us_monthly$date[!is.na(state_us_monthly$or_sa_unemp_rate_pct)]),
  latest_us_fred_date      = max(state_us_monthly$date[!is.na(state_us_monthly$us_unemp_sa_pct)]),
  latest_u6_end_date       = max(u6_all$end_date[u6_all$geography == "Oregon"]),
  spine_reconcile_max_pp   = max(spine_cmp$rate_diff_pp),
  cty_sum_max_abs_diff_lf  = max(abs(cty_sum_vs_state$diff_lf), na.rm = TRUE),
  cty_sum_med_abs_diff_lf  = median(abs(cty_sum_vs_state$diff_lf), na.rm = TRUE),
  oct26_diff_lf            = cty_sum_vs_state$diff_lf[cty_sum_vs_state$date == as.Date("2026-10-01")],
  oct26_diff_emp           = cty_sum_vs_state$diff_emp[cty_sum_vs_state$date == as.Date("2026-10-01")],
  oct26_diff_unp           = cty_sum_vs_state$diff_unp[cty_sum_vs_state$date == as.Date("2026-10-01")],
  dataset_dims             = lapply(outputs, function(d) c(rows = nrow(d), cols = ncol(d)))
)
saveRDS(audit_obj, file.path(project_dir, "unemp_data_audit.rds"))

message("\n=== Pure-BLS Core Tracker Clean Datasets Compiled ===")
for (nm in names(outputs)) {
  d <- outputs[[nm]]
  message(sprintf("  %-32s %6d rows x %3d cols", paste0(nm, ".csv"), nrow(d), ncol(d)))
}
message(sprintf("Spine 2025 avg max |diff|: %.3f pp | Latest: Cty=%s, State=%s, U-6=%s",
                audit_obj$spine_reconcile_max_pp,
                audit_obj$latest_county_laus_date,
                audit_obj$latest_state_laus_date,
                audit_obj$latest_u6_end_date))
