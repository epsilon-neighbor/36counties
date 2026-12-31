# ==============================================================================
# scripts/build_county_hubs.R
# R-First Production Generator for 36 Counties County Hubs (/counties/)
#
# Reads:
#   - data/_spines/oregon_county_spine.csv
#   - data/_spines/oregon_statewide_baseline.csv
#   - data/_spines/baseline_slots.json
#   - data/_spines/oregon_district_county_crosswalk.csv
#   - data/catalog.json
#   - Live county/district/CoC datasets in data/ & statewide benchmarks in projects/
#
# Produces:
#   - counties/data/directory.json          (36-county index + cartogram + benchmarks)
#   - counties/data/<slug>.json             (36 compact per-county JSON payloads)
#   - counties/index.qmd                    (SEO-pre-rendered statewide directory)
#   - counties/<slug>/index.qmd             (36 thin SEO-pre-rendered county profiles
#                                            with static HTML stats & 2-page print table)
#
# Run from repo root:
#   Rscript scripts/build_county_hubs.R
# ==============================================================================

suppressPackageStartupMessages({
  library(dplyr)
  library(tidyr)
  library(readr)
  library(stringr)
  library(tibble)
  library(jsonlite)
})

get_repo_root <- function() {
  if (file.exists("_quarto.yml") && dir.exists("data")) return(normalizePath(getwd(), winslash = "/"))
  if (file.exists("../_quarto.yml") && dir.exists("../data")) return(normalizePath("..", winslash = "/"))
  stop("Run build_county_hubs.R from the 36counties repository root.")
}

repo_root    <- get_repo_root()
counties_dir <- file.path(repo_root, "counties")
out_data_dir <- file.path(counties_dir, "data")
dir.create(out_data_dir, recursive = TRUE, showWarnings = FALSE)

# ------------------------------------------------------------------------------
# Helpers: Formatting, HTML escaping, Ranking, and Outlier Overflow Cap
# ------------------------------------------------------------------------------
esc_html <- function(x) {
  x <- as.character(x)
  x[is.na(x)] <- ""
  x <- gsub("&", "&amp;", x, fixed = TRUE)
  x <- gsub("<", "&lt;", x, fixed = TRUE)
  x <- gsub(">", "&gt;", x, fixed = TRUE)
  x <- gsub('"', "&quot;", x, fixed = TRUE)
  x
}

esc_yaml <- function(x) {
  gsub('"', '\\"', as.character(x), fixed = TRUE)
}

fmt_tier_label <- function(x) {
  ifelse(x == "Urban (Metropolitan)", "Urban/Metropolitan", as.character(x))
}

clean_coc_name <- function(x) {
  str_trim(gsub("\\s*\\([0-9]+\\s+counties\\)$", "", as.character(x)))
}

fmt_val <- function(x, fmt = "dec_1") {
  if (is.null(x) || length(x) == 0 || is.na(x)) return("—")
  v <- as.numeric(x)
  switch(
    fmt,
    "integer"      = format(round(v), big.mark = ",", trim = TRUE, scientific = FALSE),
    "currency_0"   = paste0("$", format(round(v), big.mark = ",", trim = TRUE, scientific = FALSE)),
    "currency_m"   = paste0("$", sprintf("%.1fM", v / 1e6)),
    "pct_0"        = paste0(round(v * 100), "%"),
    "pct_1"        = sprintf("%.1f%%", v * 100),
    "pct_raw_0"    = paste0(round(v), "%"),
    "pct_raw_1"    = sprintf("%.1f%%", v),
    "signed_pct_1" = sprintf("%+.1f%%", v * 100),
    "dec_1"        = sprintf("%.1f", v),
    "dec_2"        = sprintf("%.2f", v),
    as.character(v)
  )
}

# Compute descending ranks (1 = highest) handling NAs cleanly
rank_desc <- function(vals) {
  r <- rep(NA_integer_, length(vals))
  ok <- !is.na(vals)
  if (any(ok)) {
    r[ok] <- as.integer(rank(-vals[ok], ties.method = "min"))
  }
  r
}

# Compute R-audited actual-scale axis bounds + outlier overflow cap.
# If max exceeds BOTH 2.5 * median AND Tukey outer fence (Q3 + 3 * IQR),
# cap the linear axis just above the highest non-outlier value so the other
# ~34 counties spread cleanly across the track while extreme outliers sit
# in a marked right-edge overflow zone with exact printed values.
compute_scale_spec <- function(vals, min_zero = TRUE) {
  clean <- vals[!is.na(vals)]
  if (length(clean) < 4) {
    return(list(
      axis_min = 0, axis_max = max(c(clean, 1)),
      has_overflow = FALSE, axis_cap = NULL, outlier_count = 0L
    ))
  }
  med  <- median(clean)
  q1   <- unname(quantile(clean, 0.25))
  q3   <- unname(quantile(clean, 0.75))
  iqr  <- q3 - q1
  vmax <- max(clean)
  vmin <- if (min_zero) min(0, min(clean)) else min(clean)
  fence <- q3 + 3 * iqr

  has_overflow <- (med > 0) && (vmax > 2.5 * med) && (vmax > fence)
  if (has_overflow) {
    inliers <- clean[clean <= fence]
    cap_val <- if (length(inliers) > 0) max(inliers) * 1.05 else fence
    n_out   <- sum(clean > cap_val)
    list(
      axis_min      = round(vmin, 4),
      axis_max      = round(vmax, 4),
      has_overflow  = n_out > 0L,
      axis_cap      = if (n_out > 0L) round(cap_val, 4) else NULL,
      outlier_count = as.integer(n_out)
    )
  } else {
    list(
      axis_min      = round(vmin, 4),
      axis_max      = round(vmax, 4),
      has_overflow  = FALSE,
      axis_cap      = NULL,
      outlier_count = 0L
    )
  }
}

# ------------------------------------------------------------------------------
# 1. Load Canonical Spines, Baseline Config & Catalog Manifest
# ------------------------------------------------------------------------------
spine <- read_csv(
  file.path(repo_root, "data", "_spines", "oregon_county_spine.csv"),
  col_types = cols(fips = col_character(), fips3 = col_character(), cbsa_code = col_character()),
  show_col_types = FALSE
) |>
  arrange(county_name)

statewide_base <- read_csv(
  file.path(repo_root, "data", "_spines", "oregon_statewide_baseline.csv"),
  col_types = cols(fips = col_character()),
  show_col_types = FALSE
)

slots_cfg <- fromJSON(
  file.path(repo_root, "data", "_spines", "baseline_slots.json"),
  simplifyVector = FALSE
)

dist_xwalk <- read_csv(
  file.path(repo_root, "data", "_spines", "oregon_district_county_crosswalk.csv"),
  col_types = cols(county_fips = col_character(), home_fips = col_character(),
                   nces_geoid = col_character(), district_id = col_integer()),
  show_col_types = FALSE
)

stopifnot(nrow(spine) == 36L)

# ------------------------------------------------------------------------------
# 2. Load & Aggregate All Live Datasets (100% Auditable in R)
# ------------------------------------------------------------------------------

# 2A. Oregon SNAP (Nov 2026 ODHS + 2019-2024 SAIPE + ACS 2020-2024)
snap_df <- read_csv(
  file.path(repo_root, "data", "oregon-snap", "oregon-snap.csv"),
  col_types = cols(fips = col_character()),
  show_col_types = FALSE
)
snap_or_pop_pct  <- round(sum(snap_df$snap_ind_nov26, na.rm = TRUE) / sum(snap_df$pop_total_2025, na.rm = TRUE), 4)
snap_or_kids_pct <- round(sum(snap_df$snap_kids_0_17_nov26, na.rm = TRUE) / sum(snap_df$pop_0_17_2025, na.rm = TRUE), 4)

# 2B. Oregon Child Care (2024 OSU OCCRP / DELC / ACS)
cc_df <- read_csv(
  file.path(repo_root, "data", "oregon-child-care", "oregon-child-care.csv"),
  col_types = cols(fips = col_character()),
  show_col_types = FALSE
)
cc_bench <- read_csv(
  file.path(repo_root, "projects", "oregon-child-care", "data", "oregon_statewide_benchmarks.csv"),
  show_col_types = FALSE
)
# Normalize access_pct_0_2 / 3_5 / infant_burden_pct to decimal (0-1) for uniform formatting
cc_df <- cc_df |>
  mutate(
    access_0_2_dec    = round(access_pct_0_2 / 100, 4),
    access_3_5_dec    = round(access_pct_3_5 / 100, 4),
    infant_burden_dec = round(infant_burden_pct / 100, 4)
  )
cc_or_access_0_2 <- round(cc_bench$or_access_pct_0_2[1] / 100, 4)
cc_or_burden     <- round(cc_bench$or_infant_burden_pct[1] / 100, 4)

# 2C. Oregon Kindergarten Immunizations (OHA 2019-20 to 2025-26)
imm_all <- read_csv(
  file.path(repo_root, "data", "oregon-kindergarten-immunizations", "oregon-kindergarten-immunizations.csv"),
  col_types = cols(fips = col_character()),
  show_col_types = FALSE
)
imm_latest_yr <- max(imm_all$school_year_end, na.rm = TRUE)
imm_latest <- imm_all |> filter(school_year_end == imm_latest_yr)
imm_spark <- imm_all |>
  arrange(fips, school_year_end) |>
  group_by(fips) |>
  summarise(
    imm_years = list(school_year),
    imm_mmr2_series = list(round(mmr2_pct, 4)),
    .groups = "drop"
  )
imm_sw <- read_csv(
  file.path(repo_root, "projects", "kindergarten-immunizations", "oha_kindergarten_statewide_annual.csv"),
  show_col_types = FALSE
) |>
  filter(school_year_end == imm_latest_yr)
imm_or_mmr2     <- round(imm_sw$mmr2_pct[1], 4)
imm_or_complete <- round(imm_sw$complete_pct[1], 4)
imm_or_nme      <- round(imm_sw$nme_any_pct[1], 4)

# 2D. Oregon Juvenile Referrals (OYA JJIS 2023-2025 + Youth Pop 10-17)
# Exact parity with projects/juvenile-referrals/build_data_bundle.R (Gender rows sum == Total)
jr_raw <- read_csv(
  file.path(repo_root, "data", "oregon-juvenile-referrals", "oregon-juvenile-referrals.csv"),
  col_types = cols(fips = col_character()),
  show_col_types = FALSE
)
jr_pop <- read_csv(
  file.path(repo_root, "projects", "juvenile-referrals", "oregon_youth_pop_10_17.csv"),
  show_col_types = FALSE
) |>
  filter(demographic_group == "Total") |>
  select(county_name = county, year, youth_pop_10_17)

jr_years <- sort(unique(jr_raw$year))
jr_latest_yr <- max(jr_years)

jr_yearly <- jr_raw |>
  filter(demographic_group == "Gender") |>
  group_by(fips, county_name, year) |>
  summarise(
    total_referrals    = sum(referrals, na.rm = TRUE),
    criminal_referrals = sum(referrals[offense_group == "Criminal"], na.rm = TRUE),
    felony_referrals   = sum(referrals[severity_class == "Felony"], na.rm = TRUE),
    .groups = "drop"
  ) |>
  right_join(
    tidyr::crossing(spine |> select(fips, county_name), year = jr_years),
    by = c("fips", "county_name", "year")
  ) |>
  mutate(
    total_referrals    = coalesce(total_referrals, 0L),
    criminal_referrals = coalesce(criminal_referrals, 0L),
    felony_referrals   = coalesce(felony_referrals, 0L)
  ) |>
  left_join(jr_pop, by = c("county_name", "year")) |>
  mutate(
    ref_rate_per_1k  = round((total_referrals / youth_pop_10_17) * 1000, 1),
    crim_rate_per_1k = round((criminal_referrals / youth_pop_10_17) * 1000, 1)
  )

jr_latest <- jr_yearly |> filter(year == jr_latest_yr)
jr_first  <- jr_yearly |>
  filter(year == min(jr_years)) |>
  select(fips, first_yr_referrals = total_referrals, first_yr_rate = ref_rate_per_1k)

jr_spark <- jr_yearly |>
  arrange(fips, year) |>
  group_by(fips) |>
  summarise(
    jr_years = list(year),
    jr_rate_series = list(ref_rate_per_1k),
    .groups = "drop"
  )

jr_latest <- jr_latest |>
  left_join(jr_first, by = "fips") |>
  left_join(jr_spark, by = "fips") |>
  mutate(
    jr_3yr_pct_chg = ifelse(first_yr_referrals > 0, round((total_referrals - first_yr_referrals) / first_yr_referrals, 4), NA_real_)
  )

jr_or_rate <- round(
  (sum(jr_latest$total_referrals, na.rm = TRUE) / sum(jr_latest$youth_pop_10_17, na.rm = TRUE)) * 1000,
  1
)

# 2E. Oregon State Parks Map (OPRD GIS 2026 — Benchmark metric = total_acres)
parks_df <- read_csv(
  file.path(repo_root, "data", "oregon-state-parks-map", "oregon-state-parks-map.csv"),
  col_types = cols(fips = col_character()),
  show_col_types = FALSE
)
parks_or_median_acres <- round(median(parks_df$total_acres, na.rm = TRUE), 1)
parks_or_total_acres  <- round(sum(parks_df$total_acres, na.rm = TRUE), 1)
parks_or_total_units  <- 342L  # Official statewide distinct OPRD units

# 2F. Oregon Shelter Beds (HUD PIT & HIC 2024 — Regional CoC)
shelter_all <- read_csv(
  file.path(repo_root, "data", "oregon-shelter-beds", "oregon-shelter-beds.csv"),
  show_col_types = FALSE
)
shelter_latest_yr <- max(shelter_all$year, na.rm = TRUE)
shelter_latest <- shelter_all |>
  filter(year == shelter_latest_yr) |>
  mutate(
    bed_shortfall = pmax(0L, as.integer(overall_homeless) - as.integer(hic_shelter_yr_beds)),
    pct_unsheltered_dec = round(pct_unsheltered / 100, 4)
  )
shelter_or_homeless <- sum(shelter_latest$overall_homeless, na.rm = TRUE)
shelter_or_beds     <- sum(shelter_latest$hic_shelter_yr_beds, na.rm = TRUE)
shelter_or_beds_100 <- round((shelter_or_beds / shelter_or_homeless) * 100, 1)

# 2G. Oregon Public School Enrollment (ODE 2016-17 to 2025-26 — District Level, Option B)
# Brick-and-mortar (is_virtual == FALSE) primary headcount + virtual charter headcount tracked separately.
ode_raw <- read_csv(
  file.path(repo_root, "data", "oregon-school-enrollment", "oregon-school-enrollment.csv"),
  col_types = cols(fips = col_character(), district_id = col_integer()),
  show_col_types = FALSE
) |>
  filter(district_type == "School District")

ode_years     <- sort(unique(ode_raw$fall_year))
ode_latest_fy <- max(ode_years)       # 2025 (2025-26)
ode_5yr_fy    <- ode_latest_fy - 5L   # 2020 (2020-21)
ode_10yr_fy   <- min(ode_years)       # 2016 (2016-17)

ode_dist_yr <- ode_raw |>
  group_by(district_id, district_name_clean, fall_year, school_year) |>
  summarise(
    bm_enroll      = sum(total_enrollment[!is_virtual], na.rm = TRUE),
    virtual_enroll = sum(total_enrollment[is_virtual],  na.rm = TRUE),
    n_schools_bm   = n_distinct(school_id[!is_virtual & total_enrollment > 0]),
    .groups = "drop"
  )

ode_dist_latest <- ode_dist_yr |>
  filter(fall_year == ode_latest_fy) |>
  select(district_id, district_name_clean, school_year_latest = school_year,
         bm_enroll_latest = bm_enroll, virtual_enroll_latest = virtual_enroll, n_schools_bm)

ode_dist_5yr <- ode_dist_yr |>
  filter(fall_year == ode_5yr_fy) |>
  select(district_id, bm_enroll_5yr = bm_enroll)

ode_dist_10yr <- ode_dist_yr |>
  filter(fall_year == ode_10yr_fy) |>
  select(district_id, bm_enroll_10yr = bm_enroll)

ode_dist_spark <- ode_dist_yr |>
  arrange(district_id, fall_year) |>
  group_by(district_id) |>
  summarise(
    bm_series = list(as.integer(bm_enroll)),
    .groups = "drop"
  )

ode_dist_summary <- ode_dist_latest |>
  left_join(ode_dist_5yr,  by = "district_id") |>
  left_join(ode_dist_10yr, by = "district_id") |>
  left_join(ode_dist_spark, by = "district_id") |>
  mutate(
    chg_5yr_pct  = ifelse(!is.na(bm_enroll_5yr)  & bm_enroll_5yr > 0,  round((bm_enroll_latest - bm_enroll_5yr) / bm_enroll_5yr, 4), NA_real_),
    chg_10yr_pct = ifelse(!is.na(bm_enroll_10yr) & bm_enroll_10yr > 0, round((bm_enroll_latest - bm_enroll_10yr) / bm_enroll_10yr, 4), NA_real_)
  )

# Join district summary onto our audited TIGER 2025 + ODE geographic crosswalk
county_districts <- dist_xwalk |>
  inner_join(ode_dist_summary, by = c("district_id", "district_name_clean")) |>
  arrange(county_fips, desc(is_home_county), desc(bm_enroll_latest), district_name_clean)

stopifnot(n_distinct(county_districts$district_id) == 196L)

# 2H. Oregon Unemployment (BLS LAUS 1990-2026)
unemp_df <- read_csv(
  file.path(repo_root, "data", "oregon-unemployment", "oregon-unemployment.csv"),
  col_types = cols(fips = col_character()),
  show_col_types = FALSE
) |>
  mutate(
    unemp_12mo_dec   = round(latest_12mo_avg_pct / 100, 4),
    unemp_latest_dec = round(latest_unemp_rate_pct / 100, 4)
  )
unemp_st <- read_csv(
  file.path(repo_root, "projects", "oregon-unemployment", "clean", "oregon_state_us_monthly.csv"),
  show_col_types = FALSE
) |>
  arrange(date)
unemp_latest_cty_dt <- max(unemp_df$latest_month, na.rm = TRUE)
unemp_or_12mo_dec <- round(
  mean(tail(unemp_st$or_nsa_unemp_rate_pct[unemp_st$date <= unemp_latest_cty_dt], 12), na.rm = TRUE) / 100,
  4
)
unemp_or_sa_latest_dec <- round(
  tail(na.omit(unemp_st$or_sa_unemp_rate_pct), 1) / 100,
  4
)

# ------------------------------------------------------------------------------
# 3. Assemble Unified 36-County Analytic Table & Benchmark Strip Specs (R-Audited)
# ------------------------------------------------------------------------------
master <- spine |>
  left_join(
    snap_df |> select(
      fips, snap_pop_pct_nov26, snap_kids_pct_nov26, snap_ind_nov26, snap_hh_nov26,
      snap_annualized_dollars_nov26, snap_ind_pct_chg_aug25_nov26, acs_snap_fam_working_pct,
      acs_snap_fam_working_pct_moe, acs_working_high_moe_flag, snap_ben_avg_hh_nov26
    ),
    by = "fips"
  ) |>
  left_join(
    cc_df |> select(
      fips, access_0_2_dec, access_3_5_dec, infant_burden_dec, desert_0_2, desert_3_5,
      infant_center_monthly_eff, price_source_flag, reg_slots_0_5, total_all_slots, children_per_slot_0_2
    ),
    by = "fips"
  ) |>
  left_join(
    imm_latest |> select(
      fips, mmr2_pct, complete_pct, nme_any_pct, suppressed_flag, lpha_name, is_combined_lpha
    ),
    by = "fips"
  ) |>
  left_join(imm_spark, by = "fips") |>
  left_join(
    jr_latest |> select(
      fips, jr_total_2025 = total_referrals, jr_criminal_2025 = criminal_referrals,
      jr_felony_2025 = felony_referrals, jr_youth_pop_2025 = youth_pop_10_17,
      jr_rate_per_1k = ref_rate_per_1k, jr_3yr_pct_chg, jr_years, jr_rate_series
    ),
    by = "fips"
  ) |>
  left_join(
    parks_df |> select(
      fips, parks_unit_count = unit_count, parks_total_acres = total_acres,
      parks_acres_per_1k = acres_per_1k_pop, parks_camping_units = camping_units,
      parks_dayuse_units = dayuse_units, parks_greenway_units = greenway_units,
      parks_undeveloped_units = undeveloped_units, parks_other_units = other_units,
      parks_largest_name = largest_park_name, parks_largest_acres = largest_park_acres
    ),
    by = "fips"
  ) |>
  left_join(
    shelter_latest |> select(
      coc_number, coc_homeless = overall_homeless, coc_shelter_beds = hic_shelter_yr_beds,
      coc_bed_shortfall = bed_shortfall, coc_beds_per_100 = shelter_beds_per_100,
      coc_pct_unsheltered = pct_unsheltered_dec, coc_overall_per_10k = overall_per_10k
    ),
    by = "coc_number"
  ) |>
  left_join(
    unemp_df |> select(
      fips, unemp_12mo_dec, unemp_latest_dec, unemp_latest_lf = latest_labor_force,
      unemp_chg_2019_pp = chg_2019_to_latest12mo_pp, unemp_swing_pp = typical_seasonal_swing_pp,
      unemp_lf_10yr_pct = lf_10yr_pct_chg_2015_2025
    ),
    by = "fips"
  )

# Benchmark Strip Indicator Definitions (5 live county-spine indicators; K-12 omitted per Option B)
benchmark_defs <- list(
  list(
    id              = "snap_pop_pct",
    dataset_slug    = "oregon-snap",
    card_id         = "card-oregon-snap",
    domain          = "housing",
    domain_label    = "Housing & Safety Net",
    label           = "Residents on SNAP",
    short_label     = "SNAP Share",
    col             = "snap_pop_pct_nov26",
    format          = "pct_1",
    low_label       = "Lower share",
    high_label      = "Higher share",
    unit            = "% of residents",
    vintage         = "Nov 2026",
    statewide_val   = snap_or_pop_pct,
    statewide_label = "Oregon Statewide"
  ),
  list(
    id              = "child_care_access_0_2",
    dataset_slug    = "oregon-child-care",
    card_id         = "card-oregon-child-care",
    domain          = "education",
    domain_label    = "Education & Families",
    label           = "Infant & Toddler Care Access",
    short_label     = "Care Access (0-2)",
    col             = "access_0_2_dec",
    format          = "pct_0",
    low_label       = "Fewer slots",
    high_label      = "More slots",
    unit            = "% of ages 0-2",
    vintage         = "2024",
    statewide_val   = cc_or_access_0_2,
    statewide_label = "Oregon Statewide"
  ),
  list(
    id              = "kinder_mmr2_pct",
    dataset_slug    = "oregon-kindergarten-immunizations",
    card_id         = "card-oregon-kindergarten-immunizations",
    domain          = "health",
    domain_label    = "Health",
    label           = "Kindergarten Measles (MMR2)",
    short_label     = "MMR2 Coverage",
    col             = "mmr2_pct",
    format          = "pct_1",
    low_label       = "Lower coverage",
    high_label      = "Higher coverage",
    unit            = "% of kindergarteners",
    vintage         = "2025-26",
    statewide_val   = imm_or_mmr2,
    statewide_label = "Oregon Statewide"
  ),
  list(
    id              = "juvenile_referral_rate",
    dataset_slug    = "oregon-juvenile-referrals",
    card_id         = "card-oregon-juvenile-referrals",
    domain          = "safety-justice",
    domain_label    = "Safety & Justice",
    label           = "Juvenile Referrals (per 1k Youth)",
    short_label     = "Juvenile Referrals",
    col             = "jr_rate_per_1k",
    format          = "dec_1",
    low_label       = "Lower rate",
    high_label      = "Higher rate",
    unit            = "per 1k ages 10-17",
    vintage         = "2025",
    statewide_val   = jr_or_rate,
    statewide_label = "Oregon Statewide"
  ),
  list(
    id              = "state_parks_total_acres",
    dataset_slug    = "oregon-state-parks-map",
    card_id         = "card-oregon-state-parks-map",
    domain          = "land-place",
    domain_label    = "Land & Place",
    label           = "State Park Land (OPRD Acres)",
    short_label     = "State Park Acres",
    col             = "parks_total_acres",
    format          = "integer",
    low_label       = "Fewer acres",
    high_label      = "More acres",
    unit            = "OPRD acres",
    vintage         = "2026 GIS",
    statewide_val   = parks_or_median_acres,
    statewide_label = "OR 36-County Median"
  ),
  list(
    id              = "unemp_12mo_avg_pct",
    dataset_slug    = "oregon-unemployment",
    card_id         = "card-oregon-unemployment",
    domain          = "economy",
    domain_label    = "Economy",
    label           = "Unemployment Rate (12-Mo Avg)",
    short_label     = "Unemployment",
    col             = "unemp_12mo_dec",
    format          = "pct_1",
    low_label       = "Lower rate",
    high_label      = "Higher rate",
    unit            = "% of labor force",
    vintage         = "Nov 2025–Oct 2026",
    statewide_val   = unemp_or_12mo_dec,
    statewide_label = "Oregon Statewide"
  )
)

# Pre-compute distribution ticks, ranks, peer-tier medians, and R outlier caps for each benchmark
benchmark_meta <- list()
for (b in benchmark_defs) {
  vals <- as.numeric(master[[b$col]])
  ranks <- rank_desc(vals)
  sc <- compute_scale_spec(vals, min_zero = TRUE)

  # Peer-tier medians
  tier_meds <- master |>
    group_by(peer_tier) |>
    summarise(med = round(median(.data[[b$col]], na.rm = TRUE), 4), .groups = "drop")
  tier_med_list <- setNames(as.list(tier_meds$med), tier_meds$peer_tier)

  # Store ranks & outlier flags on master
  master[[paste0("rank_", b$id)]]    <- ranks
  master[[paste0("outlier_", b$id)]] <- if (isTRUE(sc$has_overflow)) (!is.na(vals) & vals > sc$axis_cap) else rep(FALSE, nrow(master))

  ticks <- lapply(seq_len(nrow(master)), function(i) {
    v <- vals[i]
    list(
      fips       = master$fips[i],
      slug       = master$slug[i],
      county     = master$county_name[i],
      peer_tier  = master$peer_tier[i],
      value      = if (is.na(v)) NULL else round(v, 4),
      rank       = if (is.na(ranks[i])) NULL else ranks[i],
      is_outlier = isTRUE(master[[paste0("outlier_", b$id)]][i])
    )
  })

  benchmark_meta[[b$id]] <- list(
    id              = b$id,
    dataset_slug    = b$dataset_slug,
    card_id         = b$card_id,
    domain          = b$domain,
    domain_label    = b$domain_label,
    label           = b$label,
    short_label     = b$short_label,
    format          = b$format,
    low_label       = b$low_label,
    high_label      = b$high_label,
    unit            = b$unit,
    vintage         = b$vintage,
    statewide_val   = b$statewide_val,
    statewide_label = b$statewide_label,
    peer_medians    = tier_med_list,
    n_reported      = sum(!is.na(vals)),
    axis_min        = sc$axis_min,
    axis_max        = sc$axis_max,
    has_overflow    = sc$has_overflow,
    axis_cap        = sc$axis_cap,
    outlier_count   = sc$outlier_count,
    ticks           = ticks
  )
}

# Helper to build the 5-slot modular County Baseline array for a county row
has_field <- function(x) is.character(x) && length(x) == 1L && nzchar(x)

build_baseline_slots_for_row <- function(row_df) {
  active_ids <- unlist(slots_cfg$active_slots)
  lapply(active_ids, function(sid) {
    spec <- slots_cfg$available_slots[[sid]]
    val  <- row_df[[spec$field]][1]
    or_v <- statewide_base[[spec$field]][1]
    sec_val <- if (has_field(spec$secondary_field)) row_df[[spec$secondary_field]][1] else NA
    sec_or  <- if (has_field(spec$secondary_field)) statewide_base[[spec$secondary_field]][1] else NA
    ci_lo   <- if (has_field(spec$ci_lo_field))     row_df[[spec$ci_lo_field]][1]     else NA
    ci_hi   <- if (has_field(spec$ci_hi_field))     row_df[[spec$ci_hi_field]][1]     else NA
    moe_v   <- if (has_field(spec$moe_field))       row_df[[spec$moe_field]][1]       else NA
    hi_moe  <- if (has_field(spec$high_moe_field))  isTRUE(row_df[[spec$high_moe_field]][1]) else FALSE

    list(
      id               = sid,
      role             = spec$role,
      label            = spec$label,
      sub_label        = spec$sub_label,
      value            = if (is.na(val)) NULL else val,
      formatted        = fmt_val(val, spec$format),
      secondary_value  = if (is.na(sec_val)) NULL else sec_val,
      secondary_fmt    = if (is.na(sec_val)) NULL else fmt_val(sec_val, spec$secondary_format),
      or_value         = if (is.na(or_v)) NULL else or_v,
      or_formatted     = fmt_val(or_v, spec$format),
      or_secondary_fmt = if (is.na(sec_or)) NULL else fmt_val(sec_or, spec$secondary_format),
      ci_90_text       = if (!is.na(ci_lo) && !is.na(ci_hi)) paste0(fmt_val(ci_lo, spec$format), " to ", fmt_val(ci_hi, spec$format)) else NULL,
      moe_formatted    = if (!is.na(moe_v)) paste0("±", fmt_val(moe_v, spec$format)) else NULL,
      high_moe         = hi_moe,
      source           = spec$source,
      vintage          = spec$vintage,
      note             = spec$note
    )
  })
}

# ------------------------------------------------------------------------------
# 4. Build Shared Directory JSON (counties/data/directory.json)
# ------------------------------------------------------------------------------
district_counts_by_county <- county_districts |>
  group_by(county_fips) |>
  summarise(
    total_districts = n(),
    home_districts  = sum(is_home_county),
    cross_districts = sum(!is_home_county),
    .groups = "drop"
  )

master <- master |>
  left_join(district_counts_by_county, by = c("fips" = "county_fips"))

dir_counties <- lapply(seq_len(nrow(master)), function(i) {
  r <- master[i, ]
  cities_vec <- if (!is.na(r$notable_cities) && nzchar(r$notable_cities)) str_split_1(r$notable_cities, "\\|") else character(0)
  list(
    fips               = r$fips,
    slug               = r$slug,
    county             = r$county_name,
    abbr               = r$abbr,
    county_seat        = r$county_seat,
    notable_cities     = as.list(cities_vec),
    region             = r$region,
    peer_tier          = r$peer_tier,
    cbsa_title         = r$cbsa_title,
    early_learning_hub = r$early_learning_hub,
    coc_number         = r$coc_number,
    coc_short          = r$coc_short,
    coc_county_count   = as.integer(r$coc_county_count),
    tile_x             = as.integer(r$tile_x),
    tile_y             = as.integer(r$tile_y),
    small_county_flag  = isTRUE(r$small_county_flag),
    pop_psu_2026       = as.integer(r$pop_psu_2026),
    pop_10yr_pct_chg   = r$pop_10yr_pct_chg_psu,
    median_hh_income   = as.integer(r$acs_median_hh_income_2024),
    poverty_pct        = r$saipe_poverty_pct_2025,
    pct_65plus         = r$pep_pct_65plus_2025,
    unemp_rate         = r$bls_unemp_rate_2025,
    total_districts    = as.integer(r$total_districts),
    metrics = list(
      snap_pop_pct            = if (is.na(r$snap_pop_pct_nov26)) NULL else round(r$snap_pop_pct_nov26, 4),
      child_care_access_0_2   = if (is.na(r$access_0_2_dec)) NULL else round(r$access_0_2_dec, 4),
      kinder_mmr2_pct         = if (is.na(r$mmr2_pct)) NULL else round(r$mmr2_pct, 4),
      juvenile_referral_rate  = if (is.na(r$jr_rate_per_1k)) NULL else round(r$jr_rate_per_1k, 1),
      state_parks_total_acres = if (is.na(r$parks_total_acres)) NULL else round(r$parks_total_acres, 1),
      unemp_12mo_avg_pct      = if (is.na(r$unemp_12mo_dec)) NULL else round(r$unemp_12mo_dec, 4)
    ),
    ranks = list(
      snap_pop_pct            = if (is.na(r$rank_snap_pop_pct)) NULL else as.integer(r$rank_snap_pop_pct),
      child_care_access_0_2   = if (is.na(r$rank_child_care_access_0_2)) NULL else as.integer(r$rank_child_care_access_0_2),
      kinder_mmr2_pct         = if (is.na(r$rank_kinder_mmr2_pct)) NULL else as.integer(r$rank_kinder_mmr2_pct),
      juvenile_referral_rate  = if (is.na(r$rank_juvenile_referral_rate)) NULL else as.integer(r$rank_juvenile_referral_rate),
      state_parks_total_acres = if (is.na(r$rank_state_parks_total_acres)) NULL else as.integer(r$rank_state_parks_total_acres),
      unemp_12mo_avg_pct      = if (is.na(r$rank_unemp_12mo_avg_pct)) NULL else as.integer(r$rank_unemp_12mo_avg_pct)
    )
  )
})

# Cartogram overlay metric choices on /counties/
map_overlays <- list(
  list(id = "snap_pop_pct",            source = "metrics", label = "Residents on SNAP (Nov 2026)",         format = "pct_1",      unit = "% of residents"),
  list(id = "child_care_access_0_2",   source = "metrics", label = "Infant & Toddler Care Access (2024)",  format = "pct_0",      unit = "% of ages 0-2"),
  list(id = "kinder_mmr2_pct",         source = "metrics", label = "Kindergarten Measles MMR2 (2025-26)",  format = "pct_1",      unit = "% of kindergarteners"),
  list(id = "juvenile_referral_rate",  source = "metrics", label = "Juvenile Referrals per 1k Youth (2025)", format = "dec_1",    unit = "per 1k youth"),
  list(id = "state_parks_total_acres", source = "metrics", label = "State Park Land — OPRD Acres (2026)",  format = "integer",    unit = "OPRD acres"),
  list(id = "unemp_12mo_avg_pct",      source = "metrics", label = "Unemployment 12-Mo Avg (Nov 2025–Oct 2026)", format = "pct_1", unit = "% of labor force"),
  list(id = "pop_psu_2026",            source = "root",    label = "Certified Population (PSU July 2026)", format = "integer",    unit = "residents"),
  list(id = "pop_10yr_pct_chg",        source = "root",    label = "10-Year Population Change (2016-26)",  format = "signed_pct_1", unit = "10-yr % change"),
  list(id = "median_hh_income",        source = "root",    label = "Median Household Income (ACS 2020-2024)", format = "currency_0", unit = "USD")
)

directory_payload <- list(
  generated_at = format(Sys.Date(), "%Y-%m-%d"),
  site_url     = "https://36counties.org",
  dataset_counts = list(
    county_spine  = 7L,
    benchmark     = 6L,
    district      = 1L,
    regional_coc  = 1L,
    total_hub     = 8L
  ),
  statewide = list(
    pop_psu_2026            = as.integer(statewide_base$pop_psu_2026[1]),
    pop_10yr_pct_chg        = statewide_base$pop_10yr_pct_chg_psu[1],
    median_hh_income        = as.integer(statewide_base$acs_median_hh_income_2024[1]),
    poverty_pct             = statewide_base$saipe_poverty_pct_2025[1],
    pct_65plus              = statewide_base$pep_pct_65plus_2025[1],
    unemp_rate              = statewide_base$bls_unemp_rate_2025[1],
    snap_pop_pct            = snap_or_pop_pct,
    child_care_access_0_2   = cc_or_access_0_2,
    kinder_mmr2_pct         = imm_or_mmr2,
    juvenile_referral_rate  = jr_or_rate,
    state_parks_total_acres = parks_or_median_acres,
    unemp_12mo_avg_pct      = unemp_or_12mo_dec
  ),
  map_overlays = map_overlays,
  benchmarks   = unname(benchmark_meta),
  counties     = dir_counties
)

write_json(
  directory_payload,
  file.path(out_data_dir, "directory.json"),
  auto_unbox = TRUE,
  null = "null",
  pretty = FALSE
)

# ------------------------------------------------------------------------------
# 5. Build Per-County JSON + Pre-Rendered SEO Quarto Pages (36 Counties)
# ------------------------------------------------------------------------------
sources_ledger <- list(
  list(name = "County Baseline Context", agency = "PSU PRC (2026), Census ACS 5-Yr (2020-2024), Census SAIPE (2025), Census PEP (2025), BLS LAUS (2025)", grain = "County (36)", url = "/data/"),
  list(name = "SNAP Participation & Food Benefits", agency = "Oregon ODHS, USDA FNS, Census", grain = "County (36)", url = "/data/oregon-snap/"),
  list(name = "Child Care Supply & Affordability", agency = "OSU OCCRP, Oregon DELC, Census ACS", grain = "County (36)", url = "/data/oregon-child-care/"),
  list(name = "Kindergarten Immunizations", agency = "Oregon Health Authority (OHA)", grain = "County / LPHA (36)", url = "/data/oregon-kindergarten-immunizations/"),
  list(name = "Juvenile Referrals", agency = "Oregon Youth Authority (JJIS)", grain = "County (36)", url = "/data/oregon-juvenile-referrals/"),
  list(name = "Oregon State Parks Inventory", agency = "Oregon Parks & Recreation Dept. (OPRD GIS)", grain = "County (36, OPRD only)", url = "/data/oregon-state-parks-map/"),
  list(name = "Public K-12 School Enrollment", agency = "Oregon Dept. of Education (ODE) & Census TIGER 2025", grain = "School District (196 geographic)", url = "/data/oregon-school-enrollment/"),
  list(name = "Unemployment & Seasonal Swings", agency = "U.S. Bureau of Labor Statistics (LAUS & U-6) & FRED", grain = "County (36) & Statewide", url = "/data/oregon-unemployment/"),
  list(name = "Homelessness & Shelter Beds", agency = "U.S. HUD PIT & HIC", grain = "Regional Continuum of Care (8 CoCs)", url = "/data/oregon-shelter-beds/")
)

today_str <- format(Sys.Date(), "%Y-%m-%d")
today_pretty <- format(Sys.Date(), "%B %d, %Y")

for (i in seq_len(nrow(master))) {
  r <- master[i, ]
  slug <- r$slug
  county_name <- r$county_name
  cities_vec <- if (!is.na(r$notable_cities) && nzchar(r$notable_cities)) str_split_1(r$notable_cities, "\\|") else character(0)

  # 5A. Modular 5-slot baseline
  baseline_slots <- build_baseline_slots_for_row(r)

  # 5B. Benchmark strip summary for this county
  county_benchmarks <- lapply(benchmark_defs, function(b) {
    bm  <- benchmark_meta[[b$id]]
    val <- as.numeric(r[[b$col]])
    rk  <- r[[paste0("rank_", b$id)]]
    pm  <- bm$peer_medians[[r$peer_tier]]
    out <- isTRUE(r[[paste0("outlier_", b$id)]])
    list(
      id              = b$id,
      card_id         = b$card_id,
      domain_label    = b$domain_label,
      label           = b$label,
      short_label     = b$short_label,
      format          = b$format,
      unit            = b$unit,
      vintage         = b$vintage,
      low_label       = b$low_label,
      high_label      = b$high_label,
      value           = if (is.na(val)) NULL else round(val, 4),
      formatted       = fmt_val(val, b$format),
      rank            = if (is.na(rk)) NULL else as.integer(rk),
      n_reported      = bm$n_reported,
      peer_median     = pm,
      peer_median_fmt = fmt_val(pm, b$format),
      statewide_val   = bm$statewide_val,
      statewide_fmt   = fmt_val(bm$statewide_val, b$format),
      statewide_label = bm$statewide_label,
      is_outlier      = out,
      has_overflow    = bm$has_overflow,
      axis_cap        = bm$axis_cap
    )
  })

  # 5C. Domain Cards (Flat 2-column grid in v1; 5 county-spine + 1 regional CoC)
  snap_link  <- paste0("/projects/oregon-snap/?county=", URLencode(county_name, reserved = TRUE))
  imm_link   <- paste0("/projects/kindergarten-immunizations/?county=", URLencode(county_name, reserved = TRUE), "#dashboard")
  jr_link    <- paste0("/projects/juvenile-referrals/?county=", URLencode(county_name, reserved = TRUE))
  parks_link <- paste0("/projects/oregon-state-parks-map/?county=", URLencode(county_name, reserved = TRUE))
  unemp_link <- paste0("/projects/oregon-unemployment/?county=", URLencode(county_name, reserved = TRUE))

  parks_use_parts <- list(
    list(label = "Camping",     n = as.integer(r$parks_camping_units)),
    list(label = "Day Use",     n = as.integer(r$parks_dayuse_units)),
    list(label = "Greenway",    n = as.integer(r$parks_greenway_units)),
    list(label = "Undeveloped", n = as.integer(r$parks_undeveloped_units))
  )
  if (!is.na(r$parks_other_units) && as.integer(r$parks_other_units) > 0L) {
    parks_use_parts[[length(parks_use_parts) + 1L]] <- list(label = "Other", n = as.integer(r$parks_other_units))
  }

  parks_largest_txt <- if (!is.na(r$parks_largest_name) && nzchar(r$parks_largest_name)) {
    paste0(r$parks_largest_name, " (", fmt_val(r$parks_largest_acres, "integer"), " ac)")
  } else {
    "None (0 OPRD units)"
  }

  parks_note <- if (r$parks_unit_count == 0L) {
    "Morrow County has 0 state-owned OPRD park units. This dataset covers Oregon State Parks only and excludes federal USFS, BLM, NPS, county, and city parks."
  } else {
    "Covers state-owned OPRD park lands only; excludes federal USFS, BLM, NPS, and local parks."
  }

  imm_note <- if (isTRUE(r$suppressed_flag)) {
    "Small kindergarten cohort: OHA suppresses exact county immunization rates for privacy."
  } else if (isTRUE(r$is_combined_lpha)) {
    paste0("Reported through combined Local Public Health Authority: ", r$lpha_name, ".")
  } else {
    "OHA 2025-26 kindergarten cohort; 95% is the standard herd-immunity reference threshold for measles."
  }

  cc_desert_txt <- if (isTRUE(r$desert_0_2)) "Child care desert (0-2)" else "Non-desert (0-2)"
  cc_is_cluster_price <- !is.na(r$price_source_flag) && r$price_source_flag != "County center median"
  cc_price_label <- if (cc_is_cluster_price) "Regional monthly center infant" else "Est. monthly center infant"
  cc_note <- paste0(
    "Oregon statewide: ", fmt_val(cc_or_access_0_2, "pct_0"), " infant/toddler access and ",
    fmt_val(cc_or_burden, "pct_1"), " median family income cost burden (HHS benchmark is 7%).",
    if (cc_is_cluster_price) paste0(" Monthly center infant price uses the ", r$price_source_flag, " due to small county sample size.") else ""
  )

  snap_wf_hi_moe <- isTRUE(r$acs_working_high_moe_flag)
  snap_wf_val <- paste0(fmt_val(r$acs_snap_fam_working_pct, "pct_0"), if (snap_wf_hi_moe) "*" else "")
  snap_note <- paste0(
    "Oregon statewide SNAP share is ", fmt_val(snap_or_pop_pct, "pct_1"), " (", fmt_val(snap_or_kids_pct, "pct_1"), " of children ages 0-17).",
    if (snap_wf_hi_moe && !is.na(r$acs_snap_fam_working_pct_moe)) {
      paste0(" *ACS working-family share has a wide margin of error (±", sprintf("%.1f", r$acs_snap_fam_working_pct_moe * 100), " percentage points) in this county.")
    } else ""
  )

  parks_gu_label <- if (!is.na(r$parks_other_units) && as.integer(r$parks_other_units) > 0L) "Greenway / Undev. / Other" else "Greenway / Undeveloped"
  parks_gu_val   <- if (!is.na(r$parks_other_units) && as.integer(r$parks_other_units) > 0L) {
    paste0(r$parks_greenway_units, " / ", r$parks_undeveloped_units, " / ", r$parks_other_units)
  } else {
    paste0(r$parks_greenway_units, " / ", r$parks_undeveloped_units)
  }

  coc_clean <- clean_coc_name(r$coc_short)
  coc_pill_txt <- if (r$coc_county_count > 1L) {
    paste0(r$coc_number, " · ", coc_clean, ", ", r$coc_county_count, " counties")
  } else {
    paste0(r$coc_number, " · ", coc_clean)
  }

  coc_scope_note <- if (r$coc_county_count > 1L) {
    paste0("Regional scope: HUD reports homelessness for ", r$coc_number, " (", coc_clean, "), covering ", r$coc_county_count, " counties together. Excluded from 36-county rankings.")
  } else {
    paste0("Single-county Continuum of Care (", r$coc_number, ").")
  }

  domain_cards <- list(
    list(
      id            = "card-oregon-snap",
      slug          = "oregon-snap",
      domain        = "housing",
      domain_label  = "Housing & Safety Net",
      title         = "SNAP Participation & Food Benefits",
      vintage       = "Nov 2026 · ODHS / USDA FNS",
      headline      = fmt_val(r$snap_pop_pct_nov26, "pct_1"),
      headline_sub  = paste0("of residents on SNAP (", fmt_val(r$snap_ind_nov26, "integer"), " people)"),
      rank_text     = paste0("Rank ", r$rank_snap_pop_pct, " of 36"),
      stats = list(
        list(label = "Children (0-17) on SNAP", value = fmt_val(r$snap_kids_pct_nov26, "pct_1")),
        list(label = "Annualized local benefits", value = fmt_val(r$snap_annualized_dollars_nov26, "currency_m")),
        list(label = "15-mo caseload change", value = fmt_val(r$snap_ind_pct_chg_aug25_nov26, "signed_pct_1")),
        list(label = "Working SNAP families (ACS)", value = snap_wf_val)
      ),
      note          = snap_note,
      regional_flag = FALSE,
      report_url    = snap_link,
      report_cta    = paste0("Explore ", county_name, " SNAP dashboard"),
      data_url      = "/data/oregon-snap/"
    ),
    list(
      id            = "card-oregon-child-care",
      slug          = "oregon-child-care",
      domain        = "education",
      domain_label  = "Education & Families",
      title         = "Child Care Supply & Affordability",
      vintage       = "2024 · OSU OCCRP / DELC / ACS",
      headline      = fmt_val(r$access_0_2_dec, "pct_0"),
      headline_sub  = paste0("infant & toddler regulated access · ", cc_desert_txt),
      rank_text     = paste0("Rank ", r$rank_child_care_access_0_2, " of 36"),
      stats = list(
        list(label = "Preschool access (ages 3-5)", value = fmt_val(r$access_3_5_dec, "pct_0")),
        list(label = "Infant center cost burden", value = fmt_val(r$infant_burden_dec, "pct_1")),
        list(label = cc_price_label, value = fmt_val(r$infant_center_monthly_eff, "currency_0")),
        list(label = "Regulated slots (ages 0-5)", value = fmt_val(r$reg_slots_0_5, "integer"))
      ),
      note          = cc_note,
      regional_flag = FALSE,
      report_url    = "/projects/oregon-child-care/",
      report_cta    = "Open Oregon Child Care report",
      data_url      = "/data/oregon-child-care/"
    ),
    list(
      id            = "card-oregon-kindergarten-immunizations",
      slug          = "oregon-kindergarten-immunizations",
      domain        = "health",
      domain_label  = "Health",
      title         = "Kindergarten Immunizations (MMR2)",
      vintage       = "2025-26 · Oregon Health Authority",
      headline      = fmt_val(r$mmr2_pct, "pct_1"),
      headline_sub  = "kindergarteners with 2-dose measles (MMR2) vaccine",
      rank_text     = if (is.na(r$rank_kinder_mmr2_pct)) "Suppressed (small cohort)" else paste0("Rank ", r$rank_kinder_mmr2_pct, " of ", benchmark_meta$kinder_mmr2_pct$n_reported),
      stats = list(
        list(label = "Complete all vaccines", value = fmt_val(r$complete_pct, "pct_1")),
        list(label = "Non-medical exemption (any)", value = fmt_val(r$nme_any_pct, "pct_1")),
        list(label = "Oregon statewide MMR2", value = fmt_val(imm_or_mmr2, "pct_1")),
        list(label = "Oregon statewide NME", value = fmt_val(imm_or_nme, "pct_1"))
      ),
      sparkline     = if (!is.null(r$imm_mmr2_series[[1]])) as.list(r$imm_mmr2_series[[1]]) else list(),
      note          = imm_note,
      regional_flag = FALSE,
      report_url    = imm_link,
      report_cta    = paste0("Explore ", county_name, " immunization trends"),
      data_url      = "/data/oregon-kindergarten-immunizations/"
    ),
    list(
      id            = "card-oregon-juvenile-referrals",
      slug          = "oregon-juvenile-referrals",
      domain        = "safety-justice",
      domain_label  = "Safety & Justice",
      title         = "Juvenile Referrals",
      vintage       = "2025 · Oregon Youth Authority (JJIS)",
      headline      = fmt_val(r$jr_rate_per_1k, "dec_1"),
      headline_sub  = paste0("referrals per 1,000 youth ages 10-17 (", fmt_val(r$jr_total_2025, "integer"), " total)"),
      rank_text     = paste0("Rank ", r$rank_juvenile_referral_rate, " of 36"),
      stats = list(
        list(label = "Total 2025 referrals", value = fmt_val(r$jr_total_2025, "integer")),
        list(label = "Criminal allegations", value = fmt_val(r$jr_criminal_2025, "integer")),
        list(label = "Felony referrals", value = fmt_val(r$jr_felony_2025, "integer")),
        list(label = "2023-2025 total change", value = fmt_val(r$jr_3yr_pct_chg, "signed_pct_1"))
      ),
      sparkline     = if (!is.null(r$jr_rate_series[[1]])) as.list(r$jr_rate_series[[1]]) else list(),
      note          = paste0("Oregon statewide rate is ", fmt_val(jr_or_rate, "dec_1"), " referrals per 1,000 youth. Small-county rates can swing year to year."),
      regional_flag = FALSE,
      report_url    = jr_link,
      report_cta    = paste0("Explore ", county_name, " juvenile referrals"),
      data_url      = "/data/oregon-juvenile-referrals/"
    ),
    list(
      id            = "card-oregon-state-parks-map",
      slug          = "oregon-state-parks-map",
      domain        = "land-place",
      domain_label  = "Land & Place",
      title         = "Oregon State Parks & Public Land",
      vintage       = "2026 GIS · OPRD",
      headline      = paste0(fmt_val(r$parks_total_acres, "integer"), " ac"),
      headline_sub  = paste0("across ", fmt_val(r$parks_unit_count, "integer"), " state-owned OPRD park ", if (r$parks_unit_count == 1L) "unit" else "units"),
      rank_text     = paste0("Rank ", r$rank_state_parks_total_acres, " of 36 by acres"),
      stats = list(
        list(label = "OPRD park units", value = fmt_val(r$parks_unit_count, "integer")),
        list(label = "Camping / Day Use units", value = paste0(r$parks_camping_units, " / ", r$parks_dayuse_units)),
        list(label = parks_gu_label, value = parks_gu_val),
        list(label = "Largest in-county park", value = parks_largest_txt)
      ),
      use_breakdown = parks_use_parts,
      note          = parks_note,
      regional_flag = FALSE,
      report_url    = parks_link,
      report_cta    = paste0("Explore ", county_name, " on the State Parks Map"),
      data_url      = "/data/oregon-state-parks-map/"
    ),
    list(
      id            = "card-oregon-unemployment",
      slug          = "oregon-unemployment",
      domain        = "economy",
      domain_label  = "Economy",
      title         = "Unemployment & Seasonal Swings",
      vintage       = "Nov 2025–Oct 2026 · BLS LAUS",
      headline      = fmt_val(r$unemp_12mo_dec, "pct_1"),
      headline_sub  = paste0("trailing 12-month avg (Oct 2026 prelim: ", fmt_val(r$unemp_latest_dec, "pct_1"), ")"),
      rank_text     = paste0("Rank ", r$rank_unemp_12mo_avg_pct, " of 36"),
      stats = list(
        list(label = "Latest labor force (Oct 2026)", value = fmt_val(r$unemp_latest_lf, "integer")),
        list(label = "Change vs. 2019 avg", value = if (is.na(r$unemp_chg_2019_pp)) "—" else sprintf("%+.1f pts", r$unemp_chg_2019_pp)),
        list(label = "Normal-year seasonal swing", value = if (is.na(r$unemp_swing_pp)) "—" else sprintf("%.1f pts", r$unemp_swing_pp)),
        list(label = "10-yr labor force (2015–25)", value = if (is.na(r$unemp_lf_10yr_pct)) "—" else sprintf("%+.1f%%", r$unemp_lf_10yr_pct))
      ),
      note          = paste0(
        "Oregon trailing 12-month NSA average is ", fmt_val(unemp_or_12mo_dec, "pct_1"),
        " (Nov 2026 seasonally adjusted: ", fmt_val(unemp_or_sa_latest_dec, "pct_1"), "). ",
        "County BLS rates are not seasonally adjusted, so 12-month averages are preferred for comparisons."
      ),
      regional_flag = FALSE,
      report_url    = unemp_link,
      report_cta    = paste0("Explore ", county_name, " unemployment trends"),
      data_url      = "/data/oregon-unemployment/"
    ),
    list(
      id            = "card-oregon-shelter-beds",
      slug          = "oregon-shelter-beds",
      domain        = "housing",
      domain_label  = "Housing & Safety Net · Regional CoC",
      title         = "Homelessness & Shelter Beds",
      vintage       = "2024 · HUD PIT & HIC",
      headline      = fmt_val(r$coc_beds_per_100, "dec_1"),
      headline_sub  = paste0("year-round shelter beds per 100 people (", r$coc_number, ")"),
      rank_text     = if (r$coc_county_count > 1L) paste0("Regional (", r$coc_county_count, " counties)") else "Single-county CoC",
      stats = list(
        list(label = "CoC total homeless (PIT)", value = fmt_val(r$coc_homeless, "integer")),
        list(label = "Year-round shelter beds", value = fmt_val(r$coc_shelter_beds, "integer")),
        list(label = "Share unsheltered", value = fmt_val(r$coc_pct_unsheltered, "pct_1")),
        list(label = "Per 10,000 CoC residents", value = fmt_val(r$coc_overall_per_10k, "dec_1"))
      ),
      note          = coc_scope_note,
      regional_flag = r$coc_county_count > 1L,
      report_url    = "/projects/shelter-beds/#cocs",
      report_cta    = "Open Oregon Shelter Beds dashboard",
      data_url      = "/data/oregon-shelter-beds/"
    )
  )

  # 5D. Un-Collapsed Public School Districts Serving This County (Option B)
  cty_dists <- county_districts |> filter(county_fips == r$fips)
  dist_list <- lapply(seq_len(nrow(cty_dists)), function(j) {
    d <- cty_dists[j, ]
    list(
      district_id       = as.integer(d$district_id),
      district_name     = d$district_name_clean,
      home_county       = d$home_county_name,
      is_home_county    = isTRUE(d$is_home_county),
      is_cross_county   = isTRUE(d$is_cross_county),
      cross_county_badge = if (is.na(d$cross_county_badge)) NULL else d$cross_county_badge,
      overlap_share     = d$overlap_share,
      bm_enroll_latest  = as.integer(d$bm_enroll_latest),
      virtual_enroll    = as.integer(d$virtual_enroll_latest),
      n_schools_bm      = as.integer(d$n_schools_bm),
      chg_5yr_pct       = if (is.na(d$chg_5yr_pct)) NULL else d$chg_5yr_pct,
      chg_10yr_pct      = if (is.na(d$chg_10yr_pct)) NULL else d$chg_10yr_pct,
      bm_series         = as.list(d$bm_series[[1]]),
      report_url        = paste0("/projects/oregon-school-enrollment/?district=", d$district_id)
    )
  })

  # 5E. Reliability / Small-Population Context Banner
  reliability_notes <- character(0)
  if (isTRUE(r$small_county_flag)) {
    reliability_notes <- c(
      reliability_notes,
      paste0(county_name, " County has ", fmt_val(r$pop_psu_2026, "integer"), " residents (PSU July 2026). In counties under 15,000 people, small annual count shifts can produce larger percentage or per-capita swings.")
    )
  }
  if (isTRUE(r$suppressed_flag)) {
    reliability_notes <- c(reliability_notes, "OHA suppresses county kindergarten immunization rates when cohort sizes fall below state privacy thresholds.")
  }
  if (r$parks_unit_count == 0L) {
    reliability_notes <- c(reliability_notes, "Zero state-owned OPRD park units reflects state park ownership only and excludes federal forest, BLM, and local parks.")
  }

  # 5F. Write Per-County JSON Payload (counties/data/<slug>.json)
  county_payload <- list(
    generated_at       = today_str,
    fips               = r$fips,
    slug               = slug,
    county             = county_name,
    county_seat        = r$county_seat,
    notable_cities     = as.list(cities_vec),
    region             = r$region,
    peer_tier          = r$peer_tier,
    cbsa_title         = r$cbsa_title,
    early_learning_hub = r$early_learning_hub,
    coc_number         = r$coc_number,
    coc_short          = r$coc_short,
    coc_county_count   = as.integer(r$coc_county_count),
    small_county_flag  = isTRUE(r$small_county_flag),
    reliability_notes  = as.list(reliability_notes),
    baseline_slots     = baseline_slots,
    benchmarks         = county_benchmarks,
    domain_cards       = domain_cards,
    school_districts   = list(
      school_year     = "2025-26",
      total_count     = nrow(cty_dists),
      home_count      = sum(cty_dists$is_home_county),
      cross_count     = sum(!cty_dists$is_home_county),
      districts       = dist_list
    ),
    sources_ledger     = sources_ledger,
    citation_text      = paste0(
      "36 Counties (36counties.org). \"", county_name, " County, Oregon — County Data Hub.\" ",
      "Data compiled from PSU PRC, U.S. Census Bureau, BLS, Oregon ODHS, ODE, OHA, OYA, DELC, OPRD, and HUD. ",
      "Updated ", today_pretty, ". https://36counties.org/counties/", slug, "/"
    )
  )

  write_json(
    county_payload,
    file.path(out_data_dir, paste0(slug, ".json")),
    auto_unbox = TRUE,
    null = "null",
    pretty = FALSE
  )

  # 5G. Generate Pre-Rendered Static SEO HTML inside counties/<slug>/index.qmd
  #     Every real number, baseline stat, domain card, school district row, and
  #     1-2 page print summary table is present in static HTML for Google/Bing & no-JS readers.
  baseline_html <- paste(vapply(baseline_slots, function(s) {
    sec_tag <- if (!is.null(s$secondary_fmt)) paste0(' <span class="ch-base-delta">', esc_html(s$secondary_fmt), '</span>') else ""
    moe_tag <- if (isTRUE(s$high_moe)) ' <span class="ch-moe-badge" title="High margin of error in small county">High MOE</span>' else ""
    or_cmp  <- paste0("OR: ", esc_html(s$or_formatted))
    tip_parts <- character(0)
    if (!is.null(s$ci_90_text)) tip_parts <- c(tip_parts, paste0("90% CI: ", s$ci_90_text))
    if (!is.null(s$moe_formatted)) tip_parts <- c(tip_parts, paste0("90% MOE: ", s$moe_formatted))
    if (!is.null(s$note) && nzchar(s$note)) tip_parts <- c(tip_parts, s$note)
    title_attr <- if (length(tip_parts) > 0) paste0(' title="', esc_html(paste(tip_parts, collapse = " · ")), '"') else ""
    paste0(
      '<div class="ch-base-item" data-slot-id="', esc_html(s$id), '"', title_attr, '>',
      '<div class="ch-base-label">', esc_html(s$label), moe_tag, '</div>',
      '<div class="ch-base-val">', esc_html(s$formatted), sec_tag, '</div>',
      '<div class="ch-base-meta">', or_cmp, ' &middot; ', esc_html(s$source), ' ', esc_html(s$vintage), '</div>',
      '</div>'
    )
  }, character(1)), collapse = "\n")

  rel_html <- if (length(reliability_notes) > 0) {
    paste0(
      '<div class="ch-reliability-banner" role="note">',
      '<strong>Small-Population &amp; Scope Context:</strong> ',
      esc_html(paste(reliability_notes, collapse = " ")),
      '</div>'
    )
  } else ""

  cards_html <- paste(vapply(domain_cards, function(c) {
    stats_html <- paste(vapply(c$stats, function(st) {
      paste0(
        '<div class="ch-dc-stat"><span class="ch-dc-stat-lbl">', esc_html(st$label),
        '</span><span class="ch-dc-stat-val">', esc_html(st$value), '</span></div>'
      )
    }, character(1)), collapse = "")

    reg_cls <- if (isTRUE(c$regional_flag)) " ch-domain-card--regional" else ""
    paste0(
      '<article class="ch-domain-card', reg_cls, '" id="', esc_html(c$id), '" data-domain="', esc_html(c$domain), '">',
      '<div class="ch-dc-head">',
      '<span class="ch-dc-eyebrow">', esc_html(c$domain_label), '</span>',
      '<span class="ch-dc-rank">', esc_html(c$rank_text), '</span>',
      '</div>',
      '<h3 class="ch-dc-title">', esc_html(c$title), '</h3>',
      '<div class="ch-dc-vintage">', esc_html(c$vintage), '</div>',
      '<div class="ch-dc-hero"><span class="ch-dc-num">', esc_html(c$headline),
      '</span> <span class="ch-dc-sub">', esc_html(c$headline_sub), '</span></div>',
      '<div class="ch-dc-stats">', stats_html, '</div>',
      '<p class="ch-dc-note">', esc_html(c$note), '</p>',
      '<div class="ch-dc-foot">',
      '<a href="', esc_html(c$report_url), '" class="ch-dc-link">', esc_html(c$report_cta), ' &rarr;</a>',
      '<a href="', esc_html(c$data_url), '" class="ch-dc-data-link">Dataset &amp; Codebook</a>',
      '</div>',
      '</article>'
    )
  }, character(1)), collapse = "\n")

  # Pre-rendered School Districts rows (show first 8 visible, remaining collapsible via JS on large counties)
  dist_rows_html <- paste(vapply(seq_along(dist_list), function(idx) {
    d <- dist_list[[idx]]
    extra_cls <- if (idx > 8L) " ch-dist-extra" else ""
    cross_cls <- if (!d$is_home_county) " ch-dist-cross-row" else ""
    badge_html <- if (!is.null(d$cross_county_badge)) {
      paste0(' <span class="ch-dist-badge ch-dist-badge--cross">', esc_html(d$cross_county_badge), '</span>')
    } else ""
    virt_html <- if (d$virtual_enroll > 0L) {
      paste0(' <span class="ch-dist-badge ch-dist-badge--virt">+', fmt_val(d$virtual_enroll, "integer"), ' virtual</span>')
    } else "—"
    paste0(
      '<tr class="ch-dist-row', extra_cls, cross_cls, '">',
      '<td class="ch-dist-name-cell"><a href="', esc_html(d$report_url), '">', esc_html(d$district_name), '</a>', badge_html, '</td>',
      '<td class="num">', fmt_val(d$bm_enroll_latest, "integer"), '</td>',
      '<td class="num">', fmt_val(d$chg_5yr_pct, "signed_pct_1"), '</td>',
      '<td class="num">', fmt_val(d$chg_10yr_pct, "signed_pct_1"), '</td>',
      '<td class="num ch-dist-virt-cell">', virt_html, '</td>',
      '<td class="ch-dist-action"><a href="', esc_html(d$report_url), '">Open &rarr;</a></td>',
      '</tr>'
    )
  }, character(1)), collapse = "\n")

  dist_toggle_html <- if (length(dist_list) > 8L) {
    paste0(
      '<div class="ch-dist-expand-wrap">',
      '<button type="button" class="ch-btn" id="ch-btn-toggle-dists" data-total="', length(dist_list),
      '">Show all ', length(dist_list), ' school districts</button></div>'
    )
  } else ""

  # Compact Print-Only 1-2 Page County Fact Sheet Summary Table (replaces tall cards in @media print)
  print_rows_html <- paste(vapply(domain_cards, function(c) {
    key_detail <- paste(vapply(c$stats[1:min(2, length(c$stats))], function(st) paste0(st$label, ": ", st$value), character(1)), collapse = " · ")
    paste0(
      '<tr>',
      '<td><strong>', esc_html(c$title), '</strong><br><span class="ch-print-muted">', esc_html(c$vintage), '</span></td>',
      '<td class="num"><strong>', esc_html(c$headline), '</strong></td>',
      '<td>', esc_html(c$rank_text), '</td>',
      '<td>', esc_html(key_detail), '</td>',
      '</tr>'
    )
  }, character(1)), collapse = "\n")

  sources_rows_html <- paste(vapply(sources_ledger, function(s) {
    paste0(
      '<tr>',
      '<td><a href="', esc_html(s$url), '">', esc_html(s$name), '</a></td>',
      '<td>', esc_html(s$agency), '</td>',
      '<td>', esc_html(s$grain), '</td>',
      '</tr>'
    )
  }, character(1)), collapse = "\n")

  meta_desc <- paste0(
    county_name, " County, Oregon public data hub: PSU July 2026 population (",
    fmt_val(r$pop_psu_2026, "integer"), "), unemployment (", fmt_val(r$unemp_12mo_dec, "pct_1"),
    " 12-mo avg), SNAP participation (", fmt_val(r$snap_pop_pct_nov26, "pct_1"),
    "), child care access, kindergarten immunizations, juvenile referrals, state parks (",
    fmt_val(r$parks_total_acres, "integer"), " acres), and all ", nrow(cty_dists), " public school districts."
  )

  cities_note <- if (length(cities_vec) > 0) paste0(" · Includes ", paste(cities_vec, collapse = ", ")) else ""

  county_qmd_dir <- file.path(counties_dir, slug)
  dir.create(county_qmd_dir, recursive = TRUE, showWarnings = FALSE)

  qmd_text <- paste0(
'---
pagetitle: "', esc_yaml(county_name), ' County, Oregon"
description: "', esc_yaml(meta_desc), '"
image: ../../assets/og/site-default.png
page-layout: full
toc: false
format:
  html:
    include-in-header:
      text: |
        <link rel="stylesheet" href="/counties/county-hub.css">
---

```{=html}
<div id="ch-profile-root" class="ch-shell column-page" data-county-slug="', esc_html(slug), '" data-county-fips="', esc_html(r$fips), '">

  <nav class="ch-top-bar no-print" aria-label="County navigation and exports">
    <a href="/counties/" class="ch-back-link">&larr; All 36 Oregon Counties</a>
    <div class="ch-actions">
      <button type="button" class="ch-btn ch-btn-primary" id="ch-btn-csv">Download County CSV</button>
      <button type="button" class="ch-btn" id="ch-btn-print">Print / Save PDF</button>
      <button type="button" class="ch-btn" id="ch-btn-copy-link">Copy Link</button>
    </div>
  </nav>

  <header class="ch-masthead">
    <div class="ch-masthead-head">
      <div>
        <p class="ch-kicker">Oregon County Hub &middot; FIPS ', esc_html(r$fips), ' &middot; ', esc_html(r$region), '</p>
        <h1 class="ch-title">', esc_html(county_name), ' County, Oregon</h1>
        <p class="ch-subtitle">County seat: <strong>', esc_html(r$county_seat), '</strong>', esc_html(cities_note), '</p>
      </div>
      <div class="ch-masthead-controls no-print">
        <div class="ch-switchers">
          <label class="ch-switcher">
            <span>Switch county</span>
            <select id="ch-county-select" class="ch-select" aria-label="Switch county"></select>
          </label>
          <label class="ch-switcher">
            <span>Compare with</span>
            <select id="ch-compare-select" class="ch-select" aria-label="Compare with another county">
              <option value="">None</option>
            </select>
          </label>
        </div>
      </div>
    </div>
    <div class="ch-geo-strip">
      <span class="ch-geo-pill"><strong>Peer tier:</strong> ', esc_html(fmt_tier_label(r$peer_tier)), '</span>
      <span class="ch-geo-pill"><strong>CBSA:</strong> ', esc_html(r$cbsa_title), '</span>
      <span class="ch-geo-pill"><strong>Early Learning Hub:</strong> ', esc_html(r$early_learning_hub), '</span>
      <span class="ch-geo-pill"><strong>HUD CoC:</strong> ', esc_html(coc_pill_txt), '</span>
    </div>
  </header>

  ', rel_html, '

  <section class="ch-section" aria-label="County baseline context">
    <div class="ch-eyebrow-row">
      <span class="ch-eyebrow">County Baseline Context</span>
      <span class="ch-eyebrow-meta">Annual state &amp; federal reference indicators</span>
    </div>
    <div class="ch-baseline-grid">
', baseline_html, '
    </div>
  </section>

  <section class="ch-section" aria-label="36-county benchmark strip">
    <div class="ch-chart-card" id="ch-benchmark-card">
      <div class="ch-chart-head">
        <div>
          <h2 class="ch-chart-title">Where ', esc_html(county_name), ' County sits across Oregon&rsquo;s 36 counties</h2>
          <p class="ch-chart-sub">Actual linear scale across all 36 counties, paired with the ', esc_html(fmt_tier_label(r$peer_tier)), ' peer median and Oregon benchmark. Extreme outliers appear in a marked right-edge overflow pin.</p>
        </div>
        <div class="no-print">
          <button type="button" class="ch-btn" id="ch-btn-strip-png">Download PNG</button>
        </div>
      </div>
      <div class="ch-svg-stage">
        <div id="ch-benchmark-svg" class="ch-benchmark-mount"></div>
        <div id="ch-benchmark-legend" class="ch-legend-row"></div>
      </div>
      <div class="how-to-read">
        <p id="ch-benchmark-htr">Light gray ticks mark all 36 Oregon counties from lower values on the left to higher values on the right. The solid apricot circle marks ', esc_html(county_name), ' County, the hollow slate ring marks the ', esc_html(fmt_tier_label(r$peer_tier)), ' peer median, and the navy diamond marks the Oregon benchmark. Click any row to jump to its indicator card below.</p>
      </div>
    </div>
  </section>

  <!-- Compact Print-Only 1-2 Page County Fact Sheet Summary Table -->
  <section class="ch-print-only" aria-label="Printable County Fact Sheet summary">
    <h2 class="ch-print-h2">Published County Indicators Summary</h2>
    <table class="ch-table ch-print-table">
      <thead>
        <tr>
          <th>Indicator &amp; Vintage</th>
          <th class="num">Value</th>
          <th>Standing / Scope</th>
          <th>Key Context</th>
        </tr>
      </thead>
      <tbody>
', print_rows_html, '
      </tbody>
    </table>
  </section>

  <!-- Screen Domain Cards Grid (Flat 2-Column in v1) -->
  <section class="ch-section ch-screen-cards" aria-label="Published indicators by topic">
    <div class="ch-eyebrow-row">
      <span class="ch-eyebrow">Published County Indicators</span>
      <span class="ch-eyebrow-meta">6 county-spine datasets &middot; 1 regional CoC dataset</span>
    </div>
    <div class="ch-domain-grid">
', cards_html, '
    </div>
  </section>

  <!-- Dedicated Full-Width Public School Districts Section (Option B: No County Rollup) -->
  <section class="ch-section" id="ch-school-districts" aria-label="Public school districts serving this county">
    <div class="ch-eyebrow-row">
      <span class="ch-eyebrow">Public School Districts Serving ', esc_html(county_name), ' County</span>
      <span class="ch-eyebrow-meta">ODE 2025&ndash;26 brick-and-mortar enrollment &middot; ', nrow(cty_dists), ' ', if (nrow(cty_dists) == 1L) "district" else "districts", ' (no county rollup)</span>
    </div>
    <div class="ch-table-card">
      <p class="ch-table-note">Each public school district serving ', esc_html(county_name), ' County is shown individually so growing and shrinking communities are never hidden inside a county-wide average. Counts reflect brick-and-mortar schools; sponsored statewide virtual charters are noted separately. Cross-county Joint (&ldquo;J&rdquo;) districts are mapped using Census TIGER 2025 district boundaries.</p>
      <div class="ch-table-scroll">
        <table class="ch-table ch-dist-table" id="ch-dist-table">
          <thead>
            <tr>
              <th>School District</th>
              <th class="num">2025&ndash;26 K&ndash;12</th>
              <th class="num">5-Yr Chg</th>
              <th class="num">2016&ndash;26 Chg</th>
              <th class="num">Virtual Charter</th>
              <th class="no-print">Dashboard</th>
            </tr>
          </thead>
          <tbody>
', dist_rows_html, '
          </tbody>
        </table>
      </div>
      ', dist_toggle_html, '
    </div>
  </section>

  <!-- Peer-County Comparison Table (Hydrated from directory.json) -->
  <section class="ch-section no-print" aria-label="Compare against peer counties">
    <div class="ch-eyebrow-row">
      <span class="ch-eyebrow">Compare Against Peer Counties</span>
      <span class="ch-eyebrow-meta">Click any county row to open its hub</span>
    </div>
    <div class="ch-table-card">
      <div class="ch-table-toolbar">
        <div class="ch-seg" id="ch-peer-tabs" role="group" aria-label="Peer group filter">
          <button type="button" class="active" data-scope="tier">Same Peer Tier (', esc_html(fmt_tier_label(r$peer_tier)), ')</button>
          <button type="button" data-scope="region">Same Region (', esc_html(r$region), ')</button>
          <button type="button" data-scope="hub">Same Early Learning Hub</button>
          <button type="button" data-scope="all">All 36 Counties</button>
        </div>
        <button type="button" class="ch-btn" id="ch-btn-peer-csv">Download Table CSV</button>
      </div>
      <div class="ch-table-scroll" id="ch-peer-table-mount"></div>
    </div>
  </section>

  <!-- Notes, Sources & Geographic Grain -->
  <section class="ch-section" aria-label="Notes and sources">
    <div class="ch-eyebrow-row">
      <span class="ch-eyebrow">Notes, Sources &amp; Geographic Grain</span>
      <span class="ch-eyebrow-meta">CC-BY 4.0 &middot; Reproducible R Pipelines</span>
    </div>
    <div class="ch-table-card">
      <p class="ch-table-note">All county indicators join on Oregon&rsquo;s canonical 5-digit FIPS spine (41001&ndash;41071) using PSU Population Research Center July 2026 estimates for baseline population and source-matched internal denominators for every rate. Regional HUD Continuum of Care figures and district-level ODE school figures remain at their native geographic grain.</p>
      <div class="ch-table-scroll">
        <table class="ch-table ch-sources-table">
          <thead>
            <tr><th>Dataset</th><th>Source Agencies</th><th>Geographic Grain</th></tr>
          </thead>
          <tbody>
', sources_rows_html, '
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <section class="ch-citation-box" aria-label="Suggested citation">
    <div class="ch-cite-head">
      <span class="ch-cite-label">Suggested citation</span>
      <button type="button" class="ch-btn no-print" id="ch-btn-copy-cite">Copy citation</button>
    </div>
    <p class="ch-cite-text" id="ch-citation-text">', esc_html(county_payload$citation_text), '</p>
    <p class="ch-cite-foot">36counties.org/counties/', esc_html(slug), '/ &middot; Updated ', esc_html(today_pretty), ' &middot; Data &amp; charts reusable under CC-BY 4.0.</p>
  </section>

</div>
<div id="ch-tooltip" class="ch-tooltip no-print" role="tooltip"></div>
<script src="/counties/county-hub.js"></script>
```
'
  )

  writeLines(qmd_text, file.path(county_qmd_dir, "index.qmd"), useBytes = TRUE)
}

# ------------------------------------------------------------------------------
# 6. Generate Statewide County Directory Page (counties/index.qmd)
#    Includes static crawlable cards/links for all 36 counties + JS hydration.
# ------------------------------------------------------------------------------
static_dir_cards <- paste(vapply(seq_len(nrow(master)), function(i) {
  r <- master[i, ]
  paste0(
    '<a class="ch-dir-card" href="/counties/', esc_html(r$slug), '/" data-tier="', esc_html(r$peer_tier), '" data-region="', esc_html(r$region), '" data-slug="', esc_html(r$slug), '">',
    '<div class="ch-dir-card-head">',
    '<span class="ch-dir-card-name">', esc_html(r$county_name), '</span>',
    '<span class="ch-dir-card-tier">', esc_html(fmt_tier_label(r$peer_tier)), '</span>',
    '</div>',
    '<div class="ch-dir-card-meta">', esc_html(r$county_seat), ' &middot; ', esc_html(r$region), '</div>',
    '<div class="ch-dir-card-stats">',
    '<span><strong>', fmt_val(r$pop_psu_2026, "integer"), '</strong> pop</span>',
    '<span><strong>', fmt_val(r$snap_pop_pct_nov26, "pct_1"), '</strong> SNAP</span>',
    '<span><strong>', fmt_val(r$parks_total_acres, "integer"), '</strong> park ac</span>',
    '</div>',
    '</a>'
  )
}, character(1)), collapse = "\n")

dir_qmd <- paste0(
'---
pagetitle: "Oregon County Hubs"
description: "Browse evergreen public data hubs for all 36 Oregon counties: population, income, unemployment, SNAP, child care, kindergarten immunizations, juvenile referrals, state parks, shelter beds, and all 196 public school districts."
image: ../assets/og/site-default.png
page-layout: full
toc: false
format:
  html:
    include-in-header:
      text: |
        <link rel="stylesheet" href="/counties/county-hub.css">
---

```{=html}
<div id="ch-dir-root" class="ch-shell column-page">

  <header class="ch-dir-hero">
    <p class="ch-kicker">Oregon County Hubs &middot; All 36 Counties</p>
    <h1 class="ch-title">Public data for every Oregon county.</h1>
    <p class="ch-subtitle">Look up any of Oregon&rsquo;s 36 counties to review annual state and federal baselines alongside published 36 Counties datasets, peer-tier benchmarks, and un-collapsed local school districts.</p>

    <div class="ch-search-wrap">
      <input type="search" id="ch-dir-search" class="ch-search-input" placeholder="Search by county, city, Early Learning Hub, or region (e.g., Bend, Baker, Burns, Klamath)..." autocomplete="off" aria-label="Search Oregon counties" />
      <div id="ch-dir-search-results" class="ch-search-results" role="listbox"></div>
    </div>

    <div class="ch-dir-hero-stats">
      <div class="ch-hero-stat"><span class="ch-hs-val">36</span><span class="ch-hs-lbl">County hubs</span></div>
      <div class="ch-hero-stat"><span class="ch-hs-val">', fmt_val(statewide_base$pop_psu_2026[1], "integer"), '</span><span class="ch-hs-lbl">Oregon population (PSU 2026)</span></div>
      <div class="ch-hero-stat"><span class="ch-hs-val">8</span><span class="ch-hs-lbl">Integrated datasets</span></div>
      <div class="ch-hero-stat"><span class="ch-hs-val">196</span><span class="ch-hs-lbl">Public school districts</span></div>
    </div>
  </header>

  <section class="ch-section" aria-label="Interactive Oregon 8x6 tile cartogram">
    <div class="ch-chart-card">
      <div class="ch-chart-head">
        <div>
          <h2 class="ch-chart-title">Select any county on the Oregon tile cartogram</h2>
          <p class="ch-chart-sub">Equal-weight tiles keep urban metros and frontier counties equally legible, with values printed directly inside every tile.</p>
        </div>
        <div class="ch-chart-controls">
          <label for="ch-map-metric" class="ch-ctrl-lbl">Overlay:</label>
          <select id="ch-map-metric" class="ch-select"></select>
        </div>
      </div>
      <div class="ch-svg-stage">
        <div id="ch-tile-map" class="ch-tile-map-mount"></div>
        <div id="ch-tile-legend" class="ch-legend-row"></div>
      </div>
      <div class="how-to-read">
        <p>Tiles preserve Oregon&rsquo;s approximate north&ndash;south and east&ndash;west layout while giving every county an equal click target. Click any tile to open its full county hub.</p>
      </div>
    </div>
  </section>

  <section class="ch-section" aria-label="Browse all 36 Oregon counties">
    <div class="ch-eyebrow-row">
      <span class="ch-eyebrow">Browse All 36 Counties</span>
      <span class="ch-eyebrow-meta" id="ch-dir-count">Showing 36 counties</span>
    </div>

    <div class="ch-dir-toolbar">
      <div class="ch-tier-pills" id="ch-tier-pills" role="group" aria-label="Filter by OMB peer tier">
        <button type="button" class="ch-pill active" data-tier="all">All 36 Counties</button>
        <button type="button" class="ch-pill" data-tier="Urban (Metropolitan)">Urban (15)</button>
        <button type="button" class="ch-pill" data-tier="Micropolitan">Micropolitan (13)</button>
        <button type="button" class="ch-pill" data-tier="Rural-Frontier">Rural-Frontier (8)</button>
      </div>
      <div class="ch-dir-actions">
        <label class="ch-switcher">
          <span>Region</span>
          <select id="ch-region-filter" class="ch-select" aria-label="Filter by Oregon region">
            <option value="all">All Regions (36)</option>
            <option value="Oregon Coast">Oregon Coast (5)</option>
            <option value="Portland Metro">Portland Metro (4)</option>
            <option value="Willamette Valley">Willamette Valley (6)</option>
            <option value="Central Oregon">Central Oregon (3)</option>
            <option value="Southern Oregon">Southern Oregon (4)</option>
            <option value="Columbia Gorge &amp; North Central">Columbia Gorge &amp; North Central (4)</option>
            <option value="Eastern Oregon">Eastern Oregon (10)</option>
          </select>
        </label>
        <div class="ch-seg" role="group" aria-label="Display mode">
          <button type="button" id="ch-mode-cards" class="active">Cards</button>
          <button type="button" id="ch-mode-table">Comparison Table</button>
        </div>
        <button type="button" class="ch-btn" id="ch-btn-dir-csv">Download 36-County CSV</button>
      </div>
    </div>

    <div id="ch-dir-cards" class="ch-dir-cards-grid">
', static_dir_cards, '
    </div>

    <div id="ch-dir-table-wrap" class="ch-table-card" style="display:none;">
      <div class="ch-table-scroll" id="ch-dir-table-mount"></div>
    </div>
  </section>

</div>
<div id="ch-tooltip" class="ch-tooltip" role="tooltip"></div>
<script src="/counties/county-hub.js"></script>
```
'
)

writeLines(dir_qmd, file.path(counties_dir, "index.qmd"), useBytes = TRUE)

message("\n=== County Hubs Generated Successfully ===")
message(sprintf("Wrote: counties/data/directory.json + 36 counties/data/<slug>.json"))
message(sprintf("Wrote: counties/index.qmd + 36 counties/<slug>/index.qmd"))
for (b in benchmark_defs) {
  bm <- benchmark_meta[[b$id]]
  message(sprintf("  Benchmark %-24s | range: %s .. %s | overflow=%s (cap=%s, n_out=%d)",
                  b$id, fmt_val(bm$axis_min, b$format), fmt_val(bm$axis_max, b$format),
                  bm$has_overflow, if (is.null(bm$axis_cap)) "-" else fmt_val(bm$axis_cap, b$format), bm$outlier_count))
}
