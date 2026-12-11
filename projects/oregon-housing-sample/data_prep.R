# data_prep.R — SAMPLE PROJECT
# housing_clean.csv in this folder holds ILLUSTRATIVE numbers for layout testing.
# A real version might look like:
#
# library(tidyverse)
# permits <- read_csv("raw/census_bps_county_annual.csv")   # Census Building Permits Survey
# pop     <- read_csv("raw/psu_prc_county_estimates.csv")   # PSU Population Research Center
#
# clean <- permits |>
#   filter(state == "OR", year %in% 2016:2025) |>
#   group_by(county) |>
#   summarise(units = sum(units_total)) |>
#   left_join(pop, by = "county") |>
#   mutate(permits_per_1k = units / 10 / (population / 1000)) |>
#   ...
#
# write_csv(clean, "housing_clean.csv")
