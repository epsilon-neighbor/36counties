# ==============================================================================
# data_prep.R — Oregon 8-CoC Homelessness Assessment (2007–2024)
#
# Inputs:
#   - raw/or_pit_by_coc_2007_2024.csv (extracted from 2007-2024-PIT-Counts-by-CoC.xlsb)
#   - raw/2007-2024-HIC-Counts-by-CoC.xlsx
#   - raw/2024-HIC-Counts-by-State.csv (project-level 2024 HIC)
#   - ../../projects/juvenile-referrals/raw/census/cc-est2025-agesex-41.csv
#
# Outputs (in projects/shelter-beds/):
#   - or_coc_homelessness_summary.csv
#   - or_hic_subcoc_2024.csv
#   - or_county_coc_crosswalk.csv
# ==============================================================================

suppressPackageStartupMessages({
  library(tidyverse)
  library(readxl)
})

# Resolve project directory whether run from repo root or from drafts folder
PROJ_DIR <- if (file.exists("raw/or_pit_by_coc_2007_2024.csv")) {
  "."
} else {
  "projects/shelter-beds"
}

SITE_ROOT <- normalizePath(file.path(PROJ_DIR, "../.."), winslash = "/")
CENSUS_CSV <- file.path(
  SITE_ROOT, "projects/juvenile-referrals/raw/census/cc-est2025-agesex-41.csv"
)

# 1. Oregon 36-County -> 8-CoC Crosswalk + Tile Grid Coordinates ----------------
# Tile grid approximates Oregon's geography (x = West->East 1..8, y = South->North 1..6)
crosswalk <- tribble(
  ~county,      ~fips3, ~coc_number, ~coc_short,                  ~x, ~y, ~abbr,
  "Clatsop",    "007",  "OR-505",    "Balance of State (26 counties)", 1, 6, "Clat",
  "Columbia",   "009",  "OR-505",    "Balance of State (26 counties)", 2, 6, "Colu",
  "Tillamook",  "057",  "OR-505",    "Balance of State (26 counties)", 1, 5, "Till",
  "Washington", "067",  "OR-506",    "Washington County",              2, 5, "Wash",
  "Multnomah",  "051",  "OR-501",    "Multnomah County",               3, 5, "Mult",
  "Hood River", "027",  "OR-505",    "Balance of State (26 counties)", 4, 5, "Hood",
  "Wasco",      "065",  "OR-505",    "Balance of State (26 counties)", 5, 5, "Wasc",
  "Sherman",    "055",  "OR-505",    "Balance of State (26 counties)", 5, 6, "Sher",
  "Gilliam",    "021",  "OR-505",    "Balance of State (26 counties)", 6, 6, "Gill",
  "Morrow",     "049",  "OR-505",    "Balance of State (26 counties)", 6, 5, "Morr",
  "Umatilla",   "059",  "OR-505",    "Balance of State (26 counties)", 7, 6, "Umat",
  "Wallowa",    "063",  "OR-505",    "Balance of State (26 counties)", 8, 6, "Wall",
  "Yamhill",    "071",  "OR-505",    "Balance of State (26 counties)", 2, 4, "Yamh",
  "Clackamas",  "005",  "OR-507",    "Clackamas County",               3, 4, "Clac",
  "Union",      "061",  "OR-505",    "Balance of State (26 counties)", 7, 5, "Unio",
  "Baker",      "001",  "OR-505",    "Balance of State (26 counties)", 8, 5, "Bake",
  "Lincoln",    "041",  "OR-505",    "Balance of State (26 counties)", 1, 4, "Linc",
  "Polk",       "053",  "OR-504",    "Marion & Polk Counties",         2, 3, "Polk",
  "Marion",     "047",  "OR-504",    "Marion & Polk Counties",         3, 3, "Mari",
  "Jefferson",  "031",  "OR-503",    "Central Oregon (3 counties)",    4, 4, "Jeff",
  "Wheeler",    "069",  "OR-505",    "Balance of State (26 counties)", 5, 4, "Whee",
  "Grant",      "023",  "OR-505",    "Balance of State (26 counties)", 6, 4, "Gran",
  "Benton",     "003",  "OR-505",    "Balance of State (26 counties)", 1, 3, "Bent",
  "Linn",       "043",  "OR-505",    "Balance of State (26 counties)", 4, 3, "Linn",
  "Crook",      "013",  "OR-503",    "Central Oregon (3 counties)",    5, 3, "Croo",
  "Lane",       "039",  "OR-500",    "Lane County",                    2, 2, "Lane",
  "Deschutes",  "017",  "OR-503",    "Central Oregon (3 counties)",    4, 2, "Desc",
  "Harney",     "025",  "OR-505",    "Balance of State (26 counties)", 6, 3, "Harn",
  "Malheur",    "045",  "OR-505",    "Balance of State (26 counties)", 8, 4, "Malh",
  "Coos",       "011",  "OR-505",    "Balance of State (26 counties)", 1, 2, "Coos",
  "Douglas",    "019",  "OR-505",    "Balance of State (26 counties)", 2, 1, "Doug",
  "Klamath",    "035",  "OR-505",    "Balance of State (26 counties)", 4, 1, "Klam",
  "Lake",       "037",  "OR-505",    "Balance of State (26 counties)", 5, 1, "Lake",
  "Curry",      "015",  "OR-505",    "Balance of State (26 counties)", 1, 1, "Curr",
  "Josephine",  "033",  "OR-505",    "Balance of State (26 counties)", 3, 1, "Jose",
  "Jackson",    "029",  "OR-502",    "Jackson County",                 3, 2, "Jack"
)

stopifnot(nrow(crosswalk) == 36, n_distinct(crosswalk$county) == 36)

# 2. Census PEP Vintage 2025 County Population (2020–2024) ----------------------
# YEAR codes in Vintage 2025: 2 = 2020, 3 = 2021, 4 = 2022, 5 = 2023, 6 = 2024
year_map <- c("2" = 2020L, "3" = 2021L, "4" = 2022L, "5" = 2023L, "6" = 2024L)

census_county <- read_csv(CENSUS_CSV, show_col_types = FALSE) |>
  filter(as.character(YEAR) %in% names(year_map)) |>
  transmute(
    year = unname(year_map[as.character(YEAR)]),
    county = str_remove(CTYNAME, " County$"),
    population = as.numeric(POPESTIMATE)
  )

crosswalk_out <- crosswalk |>
  left_join(
    census_county |> filter(year == 2023) |> select(county, pop_2023 = population),
    by = "county"
  ) |>
  left_join(
    census_county |> filter(year == 2024) |> select(county, pop_2024 = population),
    by = "county"
  )

write_csv(crosswalk_out, file.path(PROJ_DIR, "or_county_coc_crosswalk.csv"))

coc_pop <- census_county |>
  left_join(crosswalk |> select(county, coc_number), by = "county") |>
  group_by(year, coc_number) |>
  summarise(coc_population = sum(population), .groups = "drop")

# 3. PIT Counts by CoC (2007–2024) ---------------------------------------------
pit_raw <- read_csv(
  file.path(PROJ_DIR, "raw/or_pit_by_coc_2007_2024.csv"),
  show_col_types = FALSE
)

pit <- pit_raw |>
  transmute(
    year = as.integer(year),
    coc_number = `CoC Number`,
    coc_name_hud = `CoC Name`,
    coc_category = `CoC Category`,
    count_types = coalesce(na_if(`Count Types`, ""), "Not Specified"),
    overall_homeless = as.numeric(`Overall Homeless`),
    sheltered_es = as.numeric(`Sheltered ES Homeless`),
    sheltered_th = as.numeric(`Sheltered TH Homeless`),
    sheltered_sh = as.numeric(`Sheltered SH Homeless`),
    sheltered_total = as.numeric(`Sheltered Total Homeless`),
    unsheltered = as.numeric(`Unsheltered Homeless`),
    individuals = as.numeric(`Overall Homeless Individuals`),
    people_in_families = as.numeric(`Overall Homeless People in Families`),
    family_households = as.numeric(`Overall Homeless Family Households`),
    chronically_homeless = as.numeric(`Overall Chronically Homeless`),
    veterans = as.numeric(`Overall Homeless Veterans`),
    unaccompanied_youth = as.numeric(`Overall Homeless Unaccompanied Youth (Under 25)`),
    age_under_18 = as.numeric(`Overall Homeless - Under 18`),
    age_18_24 = as.numeric(`Overall Homeless - Age 18 to 24`),
    age_25_34 = as.numeric(`Overall Homeless - Age 25 to 34`),
    age_35_44 = as.numeric(`Overall Homeless - Age 35 to 44`),
    age_45_54 = as.numeric(`Overall Homeless - Age 45 to 54`),
    age_55_64 = as.numeric(`Overall Homeless - Age 55 to 64`),
    age_65_plus = as.numeric(`Overall Homeless - Over 64`),
    gender_woman = as.numeric(`Overall Homeless - Woman`),
    gender_man = as.numeric(`Overall Homeless - Man`),
    race_hispanic = as.numeric(`Overall Homeless - Hispanic/Latina/e/o`),
    race_aian = as.numeric(`Overall Homeless - American Indian, Alaska Native, or Indigenous`),
    race_asian = as.numeric(`Overall Homeless - Asian or Asian American`),
    race_black = as.numeric(`Overall Homeless - Black, African American, or African`),
    race_nhpi = as.numeric(`Overall Homeless - Native Hawaiian or Other Pacific Islander`),
    race_white = as.numeric(`Overall Homeless - White`),
    race_multi = as.numeric(`Overall Homeless - Multi-Racial`)
  )

# 4. HIC Bed Inventory by CoC (2014–2024) --------------------------------------
hic_xlsx <- file.path(PROJ_DIR, "raw/2007-2024-HIC-Counts-by-CoC.xlsx")

read_hic_year <- function(yr) {
  df <- read_excel(hic_xlsx, sheet = as.character(yr), skip = 1, .name_repair = "minimal")
  # Keep first occurrence of duplicate column names (summary columns come first)
  df <- df[, !duplicated(names(df))]
  df |>
    filter(str_starts(`CoC Number`, "OR-")) |>
    transmute(
      year = as.integer(yr),
      coc_number = `CoC Number`,
      hic_shelter_yr_beds = as.numeric(`Total Year-Round Beds (ES, TH, SH)`),
      hic_hmis_rate = as.numeric(`HMIS Participation Rate for Year-Round Beds (ES, TH, SH)`),
      hic_es_yr_beds = as.numeric(`Total Year-Round Beds (ES)`),
      hic_th_yr_beds = as.numeric(`Total Year-Round Beds (TH)`),
      hic_sh_yr_beds = as.numeric(`Total Year-Round Beds (SH)`),
      hic_es_seasonal_beds = as.numeric(`Total Seasonal Beds (ES)`),
      hic_es_overflow_beds = as.numeric(`Total Overflow Beds (ES)`),
      hic_rrh_beds = as.numeric(`Total Year-Round Beds (RRH)`),
      hic_psh_beds = as.numeric(`Total Year-Round Beds (PSH)`),
      hic_oph_beds = as.numeric(`Total Year-Round Beds (OPH)`)
    )
}

hic <- map_dfr(2014:2024, read_hic_year) |>
  mutate(hic_perm_yr_beds = coalesce(hic_rrh_beds, 0) + coalesce(hic_psh_beds, 0) + coalesce(hic_oph_beds, 0))

# 5. Combine PIT + HIC + Census Population -------------------------------------
coc_labels <- crosswalk |>
  distinct(coc_number, coc_short)

summary_df <- pit |>
  left_join(coc_labels, by = "coc_number") |>
  left_join(hic, by = c("year", "coc_number")) |>
  left_join(coc_pop, by = c("year", "coc_number")) |>
  mutate(
    is_full_count = count_types == "Sheltered and Unsheltered Count",
    overall_per_10k = if_else(!is.na(coc_population), overall_homeless / coc_population * 10000, NA_real_),
    sheltered_per_10k = if_else(!is.na(coc_population), sheltered_total / coc_population * 10000, NA_real_),
    unsheltered_per_10k = if_else(!is.na(coc_population), unsheltered / coc_population * 10000, NA_real_),
    pct_unsheltered = unsheltered / overall_homeless * 100,
    pct_chronic = chronically_homeless / overall_homeless * 100,
    pct_families = people_in_families / overall_homeless * 100,
    pct_55_plus = (age_55_64 + age_65_plus) / overall_homeless * 100,
    pct_under_18 = age_under_18 / overall_homeless * 100,
    shelter_beds_per_100 = hic_shelter_yr_beds / overall_homeless * 100,
    perm_beds_per_100 = hic_perm_yr_beds / overall_homeless * 100
  ) |>
  arrange(year, coc_number)

OUT_SUMMARY <- file.path("data", "oregon-shelter-beds", "oregon-shelter-beds.csv")
dir.create(dirname(OUT_SUMMARY), recursive = TRUE, showWarnings = FALSE)
write_csv(summary_df, OUT_SUMMARY)

# 6. 2024 Project-Level HIC Sub-CoC Breakdown ----------------------------------
# Filter to active current inventory ("C") to exclude Under Development ("U") beds
hic_proj_raw <- read_csv(
  file.path(PROJ_DIR, "raw/2024-HIC-Counts-by-State.csv"),
  col_types = cols(.default = col_character()),
  show_col_types = FALSE
) |>
  filter(CocState == "OR", `Inventory Type` == "C")

fips_lookup <- crosswalk |> select(fips3, county_from_fips = county)

hic_subcoc <- hic_proj_raw |>
  mutate(
    geocode_clean = str_remove(Geocode, "^#"),
    zip_clean = str_remove(coalesce(zip, ""), "^#"),
    fips3 = if_else(str_starts(geocode_clean, "419"), str_sub(geocode_clean, 4, 6), NA_character_),
    total_beds = as.numeric(`Total Beds`),
    yr_beds = as.numeric(`Year-Round Beds`),
    pit_count = as.numeric(`Pit Count`),
    is_shs = str_detect(coalesce(federalFundingOtherSpecify, ""), regex("\\bSHS\\b", ignore_case = FALSE))
  ) |>
  left_join(fips_lookup, by = "fips3") |>
  mutate(
    sub_geo_label = case_when(
      !is.na(county_from_fips) ~ paste0(county_from_fips, " County"),
      HudNum == "OR-504" & zip_clean == "97304" ~ "Polk County",
      !is.na(city) & city != "" ~ paste0(city, " (city geocode)"),
      TRUE ~ "Other / Unassigned"
    )
  ) |>
  group_by(
    coc_number = HudNum,
    sub_geo_label,
    project_type = `Project Type`
  ) |>
  summarise(
    n_projects = n(),
    total_beds = sum(total_beds, na.rm = TRUE),
    yr_beds = sum(yr_beds, na.rm = TRUE),
    pit_count = sum(pit_count, na.rm = TRUE),
    shs_beds = sum(if_else(is_shs, total_beds, 0), na.rm = TRUE),
    .groups = "drop"
  )

write_csv(hic_subcoc, file.path(PROJ_DIR, "or_hic_subcoc_2024.csv"))

# 7. 2024 Project-Level Shelter Bed Utilization (ES, TH, SH) ------------------
hic_util_2024 <- hic_proj_raw |>
  filter(`Project Type` %in% c("ES", "TH", "SH")) |>
  mutate(
    yr_beds = as.numeric(`Year-Round Beds`),
    seasonal_beds = as.numeric(`Total Seasonal Beds`),
    overflow_beds = as.numeric(`O/V Beds`),
    total_beds = as.numeric(`Total Beds`),
    pit_count = as.numeric(`Pit Count`),
    beds_adult = as.numeric(`Beds HH w/o Children`),
    beds_fam = as.numeric(`Beds HH w/ Children`),
    beds_youth = as.numeric(`Beds HH w/ only Children`)
  ) |>
  group_by(coc_number = HudNum, project_type = `Project Type`) |>
  summarise(
    n_projects = n(),
    yr_beds = sum(yr_beds, na.rm = TRUE),
    seasonal_beds = sum(seasonal_beds, na.rm = TRUE),
    overflow_beds = sum(overflow_beds, na.rm = TRUE),
    total_beds = sum(total_beds, na.rm = TRUE),
    pit_count = sum(pit_count, na.rm = TRUE),
    beds_adult = sum(beds_adult, na.rm = TRUE),
    beds_fam = sum(beds_fam, na.rm = TRUE),
    beds_youth = sum(beds_youth, na.rm = TRUE),
    .groups = "drop"
  ) |>
  mutate(
    util_yr_pct = if_else(yr_beds > 0, pit_count / yr_beds * 100, NA_real_),
    util_total_pct = if_else(total_beds > 0, pit_count / total_beds * 100, NA_real_),
    unused_yr_beds = yr_beds - pit_count,
    unused_total_beds = total_beds - pit_count
  )

write_csv(hic_util_2024, file.path(PROJ_DIR, "or_shelter_utilization_2024.csv"))

message(
  "Done! Wrote:\n  - or_county_coc_crosswalk.csv (", nrow(crosswalk_out), " rows)\n",
  "  - data/oregon-shelter-beds/oregon-shelter-beds.csv (", nrow(summary_df), " rows)\n",
  "  - or_hic_subcoc_2024.csv (", nrow(hic_subcoc), " rows)\n",
  "  - or_shelter_utilization_2024.csv (", nrow(hic_util_2024), " rows)"
)
