# ==============================================================================
# build_data_bundle.R — Serialize R-computed Oregon CoC metrics into JS bundle
# Keeps all statistical logic in R; browser JS is strictly a display layer.
# ==============================================================================

build_aha_bundle <- function(
    summary_csv = "../../data/oregon-shelter-beds/oregon-shelter-beds.csv",
    xwalk_csv   = "or_county_coc_crosswalk.csv",
    util_csv    = "or_shelter_utilization_2024.csv",
    subcoc_csv  = "or_hic_subcoc_2024.csv",
    out_js      = "homelessness_bundle.js"
) {
  suppressPackageStartupMessages({
    library(tidyverse)
    library(jsonlite)
  })

  df     <- read_csv(summary_csv, show_col_types = FALSE)
  xw     <- read_csv(xwalk_csv, show_col_types = FALSE)
  ut24   <- read_csv(util_csv, show_col_types = FALSE)
  subcoc <- read_csv(subcoc_csv, show_col_types = FALSE)

  coc_meta <- tribble(
    ~coc_number, ~region_label,                              ~short_label,                ~coc_type,
    "OR-501",    "Multnomah County (OR-501)",                "Multnomah (OR-501)",        "single",
    "OR-505",    "Balance of State · 26 counties (OR-505)",  "Balance of State (OR-505)", "bos",
    "OR-500",    "Lane County (OR-500)",                     "Lane (OR-500)",             "single",
    "OR-503",    "Central Oregon · 3 counties (OR-503)",     "Central Oregon (OR-503)",   "multi",
    "OR-504",    "Marion & Polk Counties (OR-504)",          "Marion & Polk (OR-504)",    "multi",
    "OR-502",    "Jackson County (OR-502)",                  "Jackson (OR-502)",          "single",
    "OR-506",    "Washington County (OR-506)",               "Washington (OR-506)",       "single",
    "OR-507",    "Clackamas County (OR-507)",                "Clackamas (OR-507)",        "single"
  )

  d23 <- df |>
    filter(year == 2023) |>
    left_join(coc_meta, by = "coc_number") |>
    transmute(
      coc = coc_number,
      label = region_label,
      short = short_label,
      coc_type = coc_type,
      pop = coc_population,
      total = overall_homeless,
      sheltered = sheltered_total,
      unsheltered = unsheltered,
      rate_total = round(overall_per_10k, 1),
      rate_sheltered = round(sheltered_per_10k, 1),
      rate_unsheltered = round(unsheltered_per_10k, 1),
      pct_unsh = round(pct_unsheltered, 1),
      shelter_beds = hic_shelter_yr_beds
    ) |>
    arrange(desc(rate_total))

  d24 <- df |>
    filter(year == 2024) |>
    left_join(coc_meta, by = "coc_number") |>
    transmute(
      coc = coc_number,
      label = region_label,
      short = short_label,
      coc_type = coc_type,
      pop = coc_population,
      total = overall_homeless,
      sheltered = sheltered_total,
      unsheltered = unsheltered,
      individuals = individuals,
      people_in_families = people_in_families,
      is_full = is_full_count,
      count_type = if_else(is_full_count, "Full", "Sheltered-only"),
      rate_total = round(overall_per_10k, 1),
      pct_unsh = round(pct_unsheltered, 1),
      shelter_beds = hic_shelter_yr_beds,
      shelter_beds_total = hic_shelter_yr_beds + coalesce(hic_es_seasonal_beds, 0) + coalesce(hic_es_overflow_beds, 0),
      shelter_gap = overall_homeless - hic_shelter_yr_beds,
      beds_per_100 = round(hic_shelter_yr_beds / overall_homeless * 100, 1),
      util_yr_pct = round(sheltered_total / hic_shelter_yr_beds * 100, 1),
      hmis_pct = round(hic_hmis_rate * 100, 1)
    )

  # 2024 Project-level Shelter Utilization (CoC overall + ES vs TH + Household beds)
  ut_all <- ut24 |>
    group_by(coc_number) |>
    summarise(
      yr_beds = sum(yr_beds),
      seasonal_beds = sum(seasonal_beds),
      overflow_beds = sum(overflow_beds),
      total_beds = sum(total_beds),
      pit_count = sum(pit_count),
      beds_adult = sum(beds_adult),
      beds_fam = sum(beds_fam),
      beds_youth = sum(beds_youth),
      unused_yr_beds = sum(unused_yr_beds),
      unused_total_beds = sum(unused_total_beds),
      util_yr_pct = round(sum(pit_count) / sum(yr_beds) * 100, 1),
      util_total_pct = round(sum(pit_count) / sum(total_beds) * 100, 1),
      .groups = "drop"
    )

  ut_es <- ut24 |>
    filter(project_type == "ES") |>
    transmute(
      coc_number,
      es_yr_beds = yr_beds,
      es_total_beds = total_beds,
      es_pit = pit_count,
      es_util_yr_pct = round(util_yr_pct, 1),
      es_util_total_pct = round(util_total_pct, 1)
    )

  ut_th <- ut24 |>
    filter(project_type == "TH") |>
    transmute(
      coc_number,
      th_yr_beds = yr_beds,
      th_pit = pit_count,
      th_util_yr_pct = round(util_yr_pct, 1)
    )

  util24 <- coc_meta |>
    left_join(ut_all, by = "coc_number") |>
    left_join(ut_es, by = "coc_number") |>
    left_join(ut_th, by = "coc_number") |>
    left_join(d24 |> select(coc, individuals, people_in_families), by = c("coc_number" = "coc")) |>
    rename(coc = coc_number, label = region_label, short = short_label) |>
    mutate(
      pct_beds_adult     = round(beds_adult / yr_beds * 100, 1),
      pct_beds_fam       = round(beds_fam / yr_beds * 100, 1),
      pct_beds_youth     = round(beds_youth / yr_beds * 100, 1),
      pct_beds_fam_youth = round((beds_fam + beds_youth) / yr_beds * 100, 1),
      pct_pit_ind        = round(individuals / (individuals + people_in_families) * 100, 1),
      pct_pit_fam        = round(people_in_families / (individuals + people_in_families) * 100, 1)
    ) |>
    arrange(desc(util_yr_pct))

  # 2019 -> 2024 Shelter Beds Added vs. Sheltered/Unsheltered Change
  # Exclude OR-505 (2019 included Marion & Polk) and OR-504 (2020/2021 were sheltered-only)
  base_yr <- df |>
    filter(year == 2019, !coc_number %in% c("OR-504", "OR-505")) |>
    select(
      coc_number,
      base_year = year,
      beds_base = hic_shelter_yr_beds,
      sh_base = sheltered_total,
      unsh_base = unsheltered
    )

  bed_impact <- df |>
    filter(year == 2024, !coc_number %in% c("OR-504", "OR-505")) |>
    select(
      coc_number,
      beds_24 = hic_shelter_yr_beds,
      sh_24 = sheltered_total,
      unsh_24 = unsheltered,
      is_full_24 = is_full_count
    ) |>
    left_join(base_yr, by = "coc_number") |>
    left_join(coc_meta, by = "coc_number") |>
    transmute(
      coc = coc_number,
      label = region_label,
      short = short_label,
      base_year,
      is_full_24,
      beds_base,
      beds_24,
      bed_chg = beds_24 - beds_base,
      sh_chg = sh_24 - sh_base,
      unsh_chg = unsh_24 - unsh_base
    ) |>
    arrange(desc(bed_chg))

  # 2024 Sub-CoC County-Level Shelter Beds (OR-505 all 26 counties, OR-503, OR-504)
  city_to_county <- c(
    "Bend (city geocode)" = "Deschutes County",
    "Redmond (city geocode)" = "Deschutes County",
    "Corvallis (city geocode)" = "Benton County",
    "Grants Pass (city geocode)" = "Josephine County",
    "Salem (city geocode)" = "Marion County"
  )

  sub_agg <- subcoc |>
    filter(coc_number %in% c("OR-503", "OR-504", "OR-505"),
           project_type %in% c("ES", "TH", "SH")) |>
    mutate(
      county_clean = coalesce(unname(city_to_county[sub_geo_label]), sub_geo_label),
      county = str_remove(county_clean, " County$")
    ) |>
    group_by(coc_number, county) |>
    summarise(yr_beds = sum(yr_beds), pit_count = sum(pit_count), .groups = "drop")

  subcoc_beds <- xw |>
    filter(coc_number %in% c("OR-503", "OR-504", "OR-505")) |>
    select(coc = coc_number, county, pop_24 = pop_2024) |>
    left_join(sub_agg, by = c("coc" = "coc_number", "county")) |>
    mutate(
      yr_beds = coalesce(yr_beds, 0),
      pit_count = coalesce(pit_count, 0),
      beds_per_10k_pop = round(yr_beds / pop_24 * 10000, 1)
    ) |>
    arrange(coc, desc(yr_beds), county)

  tiles <- xw |>
    left_join(coc_meta |> select(coc_number, region_label, coc_type), by = "coc_number") |>
    left_join(d23 |> select(coc, coc_total = total, coc_rate = rate_total, coc_pct_unsh = pct_unsh),
              by = c("coc_number" = "coc")) |>
    left_join(d24 |> select(coc, coc_shelter_beds = shelter_beds, coc_util_yr = util_yr_pct),
              by = c("coc_number" = "coc")) |>
    transmute(
      county, abbr, coc = coc_number,
      coc_label = region_label,
      coc_type,
      x, y,
      pop_23 = pop_2023,
      coc_total, coc_rate, coc_pct_unsh,
      coc_shelter_beds, coc_util_yr
    )

  bundle <- list(
    meta = coc_meta |> rename(coc = coc_number, label = region_label, short = short_label),
    d23 = d23,
    d24 = d24,
    util24 = util24,
    bed_impact = bed_impact,
    subcoc_beds = subcoc_beds,
    tiles = tiles
  )

  json_txt <- toJSON(bundle, auto_unbox = TRUE, na = "null")
  writeLines(paste0("window.AHA_DATA = ", json_txt, ";"), out_js, useBytes = TRUE)
  message("Wrote ", out_js, " (", round(file.info(out_js)$size / 1024, 1), " KB)")
}
