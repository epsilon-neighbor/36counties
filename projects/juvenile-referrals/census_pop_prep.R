# ==============================================================================
# Oregon County Youth Population (Ages 10-17) — U.S. Census PEP Vintage 2025
# Source: https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/asrh/
#   - cc-est2025-agesex-41.csv  (exact ages 10-17 by county, year, sex)
#   - cc-est2025-alldata-41.csv (Hispanic-exclusive race/ethnicity by 5-yr age group)
#
# Methodology for Race/Ethnicity ages 10-17:
#   - Ages 10-14 come directly from AGEGRP == 3 (exact).
#   - Ages 15-17 are estimated from AGEGRP == 4 (ages 15-19) multiplied by each
#     county-year's exact (AGE1517 / AGE1519) ratio from agesex, avoiding college
#     freshmen distortion in counties like Benton (OSU) and Lane (UO).
#   - Race/Ethnicity follows JJIS's Hispanic-priority rule: Hispanic of any race
#     is counted as Hispanic; all other groups are Non-Hispanic alone (NHWA, NHBA,
#     NHIA, NHAA). Non-Hispanic NHPI + Two or More Races are grouped as
#     "Other/Multiracial" (JJIS does not report a separate Multiracial category).
# ==============================================================================

library(tidyverse)

PROJECT_DIR <- "projects/juvenile-referrals"
CENSUS_DIR  <- file.path(PROJECT_DIR, "raw", "census")
OUT_POP_CSV <- file.path(PROJECT_DIR, "oregon_youth_pop_10_17.csv")

BASE_CENSUS_URL <- "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/asrh"

download_census_if_missing <- function(fname) {
  dir.create(CENSUS_DIR, recursive = TRUE, showWarnings = FALSE)
  dest <- file.path(CENSUS_DIR, fname)
  if (!file.exists(dest)) {
    download.file(paste0(BASE_CENSUS_URL, "/", fname), destfile = dest, mode = "wb", quiet = TRUE)
  }
  dest
}

agesex_path  <- download_census_if_missing("cc-est2025-agesex-41.csv")
alldata_path <- download_census_if_missing("cc-est2025-alldata-41.csv")

# YEAR codes in Vintage 2025 PEP: 5 = July 1, 2023; 6 = July 1, 2024; 7 = July 1, 2025
YEAR_MAP <- c("5" = 2023L, "6" = 2024L, "7" = 2025L)

# --- 1. Exact Ages 10-17 Totals & Sex from agesex -----------------------------
agesex <- read_csv(agesex_path, show_col_types = FALSE) |>
  filter(as.character(YEAR) %in% names(YEAR_MAP)) |>
  transmute(
    year = unname(YEAR_MAP[as.character(YEAR)]),
    county = str_remove(CTYNAME, " County$"),
    tot_10_17  = (AGE513_TOT  - AGE59_TOT)  + AGE1417_TOT,
    male_10_17 = (AGE513_MALE - AGE59_MALE) + AGE1417_MALE,
    fem_10_17  = (AGE513_FEM  - AGE59_FEM)  + AGE1417_FEM,
    tot_10_14  = AGE1014_TOT,
    tot_15_17  = tot_10_17 - AGE1014_TOT,
    tot_15_19  = AGE1519_TOT,
    ratio_1517_1519 = tot_15_17 / tot_15_19
  )

pop_total <- agesex |>
  transmute(
    year, county,
    demographic_group = "Total",
    demographic_value = "Total",
    youth_pop_10_17 = as.numeric(tot_10_17)
  )

pop_gender <- agesex |>
  select(year, county, Female = fem_10_17, Male = male_10_17) |>
  pivot_longer(c(Female, Male), names_to = "demographic_value", values_to = "youth_pop_10_17") |>
  mutate(
    demographic_group = "Gender",
    youth_pop_10_17 = as.numeric(youth_pop_10_17)
  ) |>
  select(year, county, demographic_group, demographic_value, youth_pop_10_17)

# --- 2. Ages 10-17 by Race/Ethnicity from alldata + county 15-17 ratio --------
alldata <- read_csv(alldata_path, show_col_types = FALSE) |>
  filter(as.character(YEAR) %in% names(YEAR_MAP), AGEGRP %in% c(3, 4)) |>
  transmute(
    year = unname(YEAR_MAP[as.character(YEAR)]),
    county = str_remove(CTYNAME, " County$"),
    agegrp = AGEGRP,
    White              = NHWA_MALE + NHWA_FEMALE,
    `African American` = NHBA_MALE + NHBA_FEMALE,
    `Native American`  = NHIA_MALE + NHIA_FEMALE,
    Asian              = NHAA_MALE + NHAA_FEMALE,
    Hispanic           = H_MALE + H_FEMALE,
    `Other/Multiracial` = NHNA_MALE + NHNA_FEMALE + NHTOM_MALE + NHTOM_FEMALE
  ) |>
  left_join(agesex |> select(year, county, ratio_1517_1519), by = c("year", "county")) |>
  mutate(weight = if_else(agegrp == 3, 1.0, ratio_1517_1519)) |>
  pivot_longer(
    cols = c(White, `African American`, `Native American`, Asian, Hispanic, `Other/Multiracial`),
    names_to = "demographic_value",
    values_to = "pop_raw"
  ) |>
  group_by(year, county, demographic_value) |>
  summarise(youth_pop_10_17 = round(sum(pop_raw * weight), 1), .groups = "drop") |>
  mutate(demographic_group = "Race/Ethnicity") |>
  select(year, county, demographic_group, demographic_value, youth_pop_10_17)

pop_tidy <- bind_rows(pop_total, pop_gender, alldata) |>
  arrange(year, county, demographic_group, demographic_value)

# Verify Race/Ethnicity sums match exact Total 10-17 within rounding tolerance
check <- pop_tidy |>
  filter(demographic_group %in% c("Total", "Race/Ethnicity")) |>
  group_by(year, county, demographic_group) |>
  summarise(s = sum(youth_pop_10_17), .groups = "drop") |>
  pivot_wider(names_from = demographic_group, values_from = s) |>
  mutate(diff = abs(`Race/Ethnicity` - Total))

stopifnot(max(check$diff) < 1.0)
message("Verified: Race/Ethnicity 10-17 sums match exact county 10-17 totals (max rounding diff = ", round(max(check$diff), 2), ").")

write_csv(pop_tidy, OUT_POP_CSV)
message("Wrote ", nrow(pop_tidy), " rows to ", OUT_POP_CSV)
