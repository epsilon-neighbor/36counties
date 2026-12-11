# data_prep.R — raw → clean pipeline for this project.
# Run this script yourself when new data is released; the page only reads the clean CSV.

library(tidyverse)

# raw <- read_csv("raw/source_file.csv")      # keep raw files in a raw/ subfolder
#
# clean <- raw |>
#   janitor::clean_names() |>
#   filter(...) |>
#   mutate(...) |>
#   select(...)
#
# write_csv(clean, "clean_data.csv")
