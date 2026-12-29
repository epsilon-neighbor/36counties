# ==============================================================================
# scripts/build_county_spine.R
# Canonical 36-County Oregon Reference Spine & Modular Baseline Context Builder
#
# Produces:
#   1. data/_spines/oregon_county_spine.csv            (36 rows, 1 per county)
#   2. data/_spines/oregon_statewide_baseline.csv      (1 row, official OR totals)
#   3. data/_spines/baseline_slots.json                (modular 5-slot config)
#   4. data/_spines/oregon_county_spine_dictionary.csv (column codebook)
#
# Official Sources (all openly available, cached in data/_spines/raw/):
#   - OMB Bulletin No. 23-01 (July 2023) CBSA Delineation File
#   - Oregon DELC 16 Early Learning Hubs & HUD Continuum of Care Crosswalk
#   - PSU Population Research Center (PRC): Vintage 2026 Certified Population
#     Estimates (July 1, 2026) & July 1, 2016 Certified Population Estimates
#   - U.S. Census Bureau SAIPE 2025 (Poverty Rate; MHI retained for cross-check)
#   - U.S. Census Bureau PEP Vintage 2025 (Age 65+ Population Share)
#   - U.S. Bureau of Labor Statistics LAUS 2025 County Annual Averages
#     (11-month average excluding October 2025 federal shutdown)
#   - U.S. Census Bureau ACS 2020-2024 5-Year (B19013 Median Household Income;
#     DP04 Housing Cost Burden & Rent)
#
# Run from repo root:
#   Rscript scripts/build_county_spine.R
# ==============================================================================

suppressPackageStartupMessages({
  library(dplyr)
  library(tidyr)
  library(readr)
  library(stringr)
  library(tibble)
  library(readxl)
  library(httr2)
  library(jsonlite)
})

# Resolve repo root cleanly
get_repo_root <- function() {
  if (file.exists("_quarto.yml") && dir.exists("data")) return(normalizePath(getwd(), winslash = "/"))
  if (file.exists("../_quarto.yml") && dir.exists("../data")) return(normalizePath("..", winslash = "/"))
  stop("Run build_county_spine.R from the 36counties repository root or scripts/ directory.")
}

repo_root <- get_repo_root()
spine_dir <- file.path(repo_root, "data", "_spines")
raw_dir   <- file.path(spine_dir, "raw")
dir.create(raw_dir, recursive = TRUE, showWarnings = FALSE)

manifest_rows <- list()

download_cached <- function(id, source_group, url, filename, force = FALSE) {
  dest <- file.path(raw_dir, filename)
  status <- "cached"
  if (!file.exists(dest) || file.info(dest)$size < 1000 || force) {
    message(sprintf("Downloading [%s] -> %s", id, filename))
    resp <- request(url) |>
      req_headers("User-Agent" = "36counties.org research (contact@36counties.org)") |>
      req_timeout(90) |>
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
# 1. Static Oregon Structural Geography (36 Counties, Seats, Cities, Hubs, Regions)
# ------------------------------------------------------------------------------
spine_struct <- tribble(
  ~fips,   ~county_name,  ~county_seat,   ~notable_cities,                                             ~region,                           ~early_learning_hub,
  "41001", "Baker",       "Baker City",   "Haines|Halfway",                                            "Eastern Oregon",                  "Eastern Oregon Early Learning Hub",
  "41003", "Benton",      "Corvallis",    "Philomath|Monroe",                                          "Willamette Valley",               "Early Learning Hub of Linn, Benton & Lincoln Counties",
  "41005", "Clackamas",   "Oregon City",  "Lake Oswego|West Linn|Milwaukie|Canby|Sandy",               "Portland Metro",                  "Clackamas Early Learning Hub",
  "41007", "Clatsop",     "Astoria",      "Seaside|Warrenton|Cannon Beach",                            "Oregon Coast",                    "Northwest Regional Early Learning Hub",
  "41009", "Columbia",    "St. Helens",   "Scappoose|Rainier|Vernonia",                                "Portland Metro",                  "Northwest Regional Early Learning Hub",
  "41011", "Coos",        "Coquille",     "Coos Bay|North Bend|Bandon",                                "Oregon Coast",                    "South Coast Regional Early Learning Hub",
  "41013", "Crook",       "Prineville",   "",                                                          "Central Oregon",                  "Early Learning Hub of Central Oregon",
  "41015", "Curry",       "Gold Beach",   "Brookings|Port Orford",                                     "Oregon Coast",                    "South Coast Regional Early Learning Hub",
  "41017", "Deschutes",   "Bend",         "Redmond|Sisters|La Pine",                                   "Central Oregon",                  "Early Learning Hub of Central Oregon",
  "41019", "Douglas",     "Roseburg",     "Sutherlin|Winston|Reedsport",                               "Southern Oregon",                 "South-Central Oregon Early Learning Hub",
  "41021", "Gilliam",     "Condon",       "Arlington",                                                 "Columbia Gorge & North Central",  "Four Rivers Early Learning Hub",
  "41023", "Grant",       "Canyon City",  "John Day|Prairie City",                                     "Eastern Oregon",                  "Frontier Early Learning Hub",
  "41025", "Harney",      "Burns",        "Hines",                                                     "Eastern Oregon",                  "Frontier Early Learning Hub",
  "41027", "Hood River",  "Hood River",   "Cascade Locks",                                             "Columbia Gorge & North Central",  "Four Rivers Early Learning Hub",
  "41029", "Jackson",     "Medford",      "Ashland|Central Point|Eagle Point|Talent",                  "Southern Oregon",                 "Southern Oregon Early Learning Hub",
  "41031", "Jefferson",   "Madras",       "Culver|Metolius",                                           "Central Oregon",                  "Early Learning Hub of Central Oregon",
  "41033", "Josephine",   "Grants Pass",  "Cave Junction",                                             "Southern Oregon",                 "Southern Oregon Early Learning Hub",
  "41035", "Klamath",     "Klamath Falls","Chiloquin|Merrill",                                         "Southern Oregon",                 "South-Central Oregon Early Learning Hub",
  "41037", "Lake",        "Lakeview",     "Paisley",                                                   "Eastern Oregon",                  "South-Central Oregon Early Learning Hub",
  "41039", "Lane",        "Eugene",       "Springfield|Florence|Cottage Grove|Junction City",          "Willamette Valley",               "Lane Early Learning Alliance",
  "41041", "Lincoln",     "Newport",      "Lincoln City|Toledo|Waldport",                              "Oregon Coast",                    "Early Learning Hub of Linn, Benton & Lincoln Counties",
  "41043", "Linn",        "Albany",       "Lebanon|Sweet Home",                                        "Willamette Valley",               "Early Learning Hub of Linn, Benton & Lincoln Counties",
  "41045", "Malheur",     "Vale",         "Ontario|Nyssa",                                             "Eastern Oregon",                  "Eastern Oregon Early Learning Hub",
  "41047", "Marion",      "Salem",        "Keizer|Woodburn|Silverton|Stayton",                         "Willamette Valley",               "Marion & Polk Early Learning Hub",
  "41049", "Morrow",      "Heppner",      "Boardman|Irrigon",                                          "Eastern Oregon",                  "Blue Mountain Early Learning Hub",
  "41051", "Multnomah",   "Portland",     "Gresham|Troutdale|Fairview",                                "Portland Metro",                  "Early Learning Multnomah",
  "41053", "Polk",        "Dallas",       "Monmouth|Independence|West Salem",                          "Willamette Valley",               "Marion & Polk Early Learning Hub",
  "41055", "Sherman",     "Moro",         "Wasco|Rufus",                                               "Columbia Gorge & North Central",  "Four Rivers Early Learning Hub",
  "41057", "Tillamook",   "Tillamook",    "Rockaway Beach|Manzanita|Garibaldi",                        "Oregon Coast",                    "Northwest Regional Early Learning Hub",
  "41059", "Umatilla",    "Pendleton",    "Hermiston|Milton-Freewater|Umatilla",                       "Eastern Oregon",                  "Blue Mountain Early Learning Hub",
  "41061", "Union",       "La Grande",    "Island City|Union|Elgin",                                   "Eastern Oregon",                  "Blue Mountain Early Learning Hub",
  "41063", "Wallowa",     "Enterprise",   "Joseph|Wallowa",                                            "Eastern Oregon",                  "Eastern Oregon Early Learning Hub",
  "41065", "Wasco",       "The Dalles",   "Dufur|Maupin",                                              "Columbia Gorge & North Central",  "Four Rivers Early Learning Hub",
  "41067", "Washington",  "Hillsboro",    "Beaverton|Tigard|Tualatin|Forest Grove|Sherwood",           "Portland Metro",                  "Early Learning Washington County",
  "41069", "Wheeler",     "Fossil",       "Mitchell|Spray",                                            "Eastern Oregon",                  "Four Rivers Early Learning Hub",
  "41071", "Yamhill",     "McMinnville",  "Newberg|Sheridan|Dundee",                                   "Willamette Valley",               "Yamhill Early Learning Hub"
) |>
  mutate(
    fips3 = substr(fips, 3, 5),
    slug  = tolower(gsub(" ", "-", county_name))
  )

# HUD Continuum of Care + 8x6 Tile Cartogram Coordinates
coc_raw <- read_csv(
  file.path(repo_root, "projects", "shelter-beds", "or_county_coc_crosswalk.csv"),
  col_types = cols(fips3 = col_character()),
  show_col_types = FALSE
)

coc_counts <- coc_raw |> count(coc_number, name = "coc_county_count")

coc_tbl <- coc_raw |>
  left_join(coc_counts, by = "coc_number") |>
  transmute(
    fips             = paste0("41", str_pad(fips3, 3, pad = "0")),
    abbr             = abbr,
    tile_x           = as.integer(x),
    tile_y           = as.integer(y),
    coc_number       = coc_number,
    coc_short        = coc_short,
    coc_county_count = as.integer(coc_county_count)
  )

# ------------------------------------------------------------------------------
# 2. OMB Bulletin No. 23-01 Peer Tiers & CBSA Delineation
# ------------------------------------------------------------------------------
omb_path <- download_cached(
  id           = "omb_cbsa_2023",
  source_group = "OMB Bulletin No. 23-01",
  url          = "https://www2.census.gov/programs-surveys/metro-micro/geographies/reference-files/2023/delineation-files/list1_2023.xlsx",
  filename     = "list1_2023.xlsx"
)

omb_or <- suppressMessages(read_excel(omb_path, skip = 2)) |>
  filter(.data[["State Name"]] == "Oregon") |>
  transmute(
    fips       = paste0(str_pad(.data[["FIPS State Code"]], 2, pad = "0"),
                        str_pad(.data[["FIPS County Code"]], 3, pad = "0")),
    cbsa_code  = as.character(.data[["CBSA Code"]]),
    cbsa_title = as.character(.data[["CBSA Title"]]),
    cbsa_type  = as.character(.data[["Metropolitan/Micropolitan Statistical Area"]])
  ) |>
  distinct(fips, .keep_all = TRUE)

# ------------------------------------------------------------------------------
# 3. PSU Population Research Center (PRC) — Statutory Official Oregon Population
#    July 1, 2026 Certified (Vintage 2026) & July 1, 2016 Certified (10-Yr Chg)
# ------------------------------------------------------------------------------
psu26_path <- download_cached(
  id           = "psu_prc_2026_certified",
  source_group = "PSU Population Research Center",
  url          = "https://drive.google.com/uc?export=download&id=1C_ZK37MCbKSEEwU_HEJ4T-rT1iNuKd6y",
  filename     = "psu_2026_certified.xlsx"
)

psu16_path <- download_cached(
  id           = "psu_prc_2016_certified",
  source_group = "PSU Population Research Center",
  url          = "https://drive.google.com/uc?export=download&id=1IgrVYOjYfiDjsHRAtqCJM7b0aIuFEzEN",
  filename     = "psu_2016_certified.xlsx"
)

# Parse Vintage 2026 sheet ("State and County")
# Col 1 = Geography, Col 2 = 2020-04-01 Base, Col 8 = 2025-07-01 Revised, Col 10 = 2026-07-01 Certified
psu26_raw <- suppressMessages(read_excel(psu26_path, sheet = "State and County", col_names = FALSE))
psu26_clean <- psu26_raw |>
  transmute(
    geo_raw          = str_squish(as.character(.data[["...1"]])),
    pop_psu_2020_base = suppressWarnings(as.numeric(.data[["...2"]])),
    pop_psu_2025     = suppressWarnings(as.numeric(.data[["...8"]])),
    pop_psu_2026     = suppressWarnings(as.numeric(.data[["...10"]]))
  ) |>
  filter(!is.na(geo_raw), !is.na(pop_psu_2026)) |>
  mutate(geo_key = toupper(geo_raw))

psu26_state <- psu26_clean |> filter(geo_key == "OREGON")
stopifnot(nrow(psu26_state) == 1L)

psu26_cty <- psu26_clean |>
  filter(geo_key != "OREGON") |>
  mutate(county_name = str_to_title(geo_key)) |>
  select(county_name, pop_psu_2020_base, pop_psu_2025, pop_psu_2026)

# Parse July 1, 2016 Certified Population sheet
psu16_raw <- suppressMessages(read_excel(psu16_path, sheet = 1, col_names = FALSE))
psu16_clean <- psu16_raw |>
  transmute(
    geo_raw      = str_squish(as.character(.data[["...1"]])),
    pop_psu_2016 = suppressWarnings(as.numeric(.data[["...2"]]))
  ) |>
  filter(!is.na(geo_raw), !is.na(pop_psu_2016)) |>
  mutate(geo_key = toupper(geo_raw))

psu16_state <- psu16_clean |> filter(geo_key == "OREGON")
stopifnot(nrow(psu16_state) == 1L)

psu16_cty <- psu16_clean |>
  filter(geo_key != "OREGON") |>
  mutate(county_name = str_to_title(geo_key)) |>
  select(county_name, pop_psu_2016)

# ------------------------------------------------------------------------------
# 4. U.S. Census Bureau SAIPE 2025 (Median Household Income & Poverty Rate)
# ------------------------------------------------------------------------------
saipe_path <- download_cached(
  id           = "census_saipe_2025",
  source_group = "U.S. Census Bureau SAIPE",
  url          = "https://www2.census.gov/programs-surveys/saipe/datasets/2025/2025-state-and-county/est25all.xls",
  filename     = "est25all.xls"
)

saipe_df <- suppressMessages(read_excel(saipe_path, skip = 3)) |>
  filter(.data[["State FIPS Code"]] == "41")

saipe_raw <- tibble(
  fips                           = paste0(str_pad(saipe_df[["State FIPS Code"]], 2, pad = "0"),
                                          str_pad(saipe_df[["County FIPS Code"]], 3, pad = "0")),
  saipe_poverty_count_2025       = as.integer(round(as.numeric(saipe_df[["Poverty Estimate, All Ages"]]))),
  saipe_poverty_pct_2025         = round(as.numeric(saipe_df[["Poverty Percent, All Ages"]]) / 100, 4),
  saipe_poverty_pct_ci90_lo_2025 = round(as.numeric(saipe_df[[9]]) / 100, 4),
  saipe_poverty_pct_ci90_hi_2025 = round(as.numeric(saipe_df[[10]]) / 100, 4),
  saipe_child_poverty_pct_2025   = round(as.numeric(saipe_df[["Poverty Percent, Age 0-17"]]) / 100, 4),
  saipe_median_hh_income_2025    = as.integer(round(as.numeric(saipe_df[["Median Household Income"]]))),
  saipe_income_ci90_lo_2025      = as.integer(round(as.numeric(saipe_df[[24]]))),
  saipe_income_ci90_hi_2025      = as.integer(round(as.numeric(saipe_df[[25]])))
)

saipe_state <- saipe_raw |> filter(fips == "41000")
saipe_cty   <- saipe_raw |> filter(fips != "41000")
stopifnot(nrow(saipe_state) == 1L, nrow(saipe_cty) == 36L)

# ------------------------------------------------------------------------------
# 5. U.S. Census Bureau PEP Vintage 2025 (Residents Age 65+ Share)
# ------------------------------------------------------------------------------
pep_path <- download_cached(
  id           = "census_pep_2025_agesex",
  source_group = "U.S. Census Bureau PEP Vintage 2025",
  url          = "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/asrh/cc-est2025-agesex-41.csv",
  filename     = "cc-est2025-agesex-41.csv"
)

pep_raw <- read_csv(pep_path, col_types = cols(STATE = col_character(), COUNTY = col_character()), show_col_types = FALSE)
pep_latest_yr <- max(pep_raw$YEAR, na.rm = TRUE) # YEAR == 7 is July 1, 2025

pep_cty <- pep_raw |>
  filter(YEAR == pep_latest_yr) |>
  transmute(
    fips               = paste0(str_pad(STATE, 2, pad = "0"), str_pad(COUNTY, 3, pad = "0")),
    pep_pop_2025       = as.integer(POPESTIMATE),
    pep_age65plus_2025 = as.integer(AGE65PLUS_TOT),
    pep_pct_65plus_2025 = round(AGE65PLUS_TOT / POPESTIMATE, 4)
  )
stopifnot(nrow(pep_cty) == 36L)

pep_state <- pep_cty |>
  summarise(
    pep_pop_2025        = sum(pep_pop_2025),
    pep_age65plus_2025  = sum(pep_age65plus_2025),
    pep_pct_65plus_2025 = round(sum(pep_age65plus_2025) / sum(pep_pop_2025), 4)
  )

# ------------------------------------------------------------------------------
# 6. Bureau of Labor Statistics LAUS 2025 Annual Averages (11-Month Avg)
#    Note: BLS 2025 annual averages exclude October 2025 (federal shutdown).
# ------------------------------------------------------------------------------
bls_path <- download_cached(
  id           = "bls_laus_2025",
  source_group = "U.S. Bureau of Labor Statistics LAUS",
  url          = "https://www.bls.gov/lau/laucnty25.xlsx",
  filename     = "laucnty25.xlsx"
)

bls_cty <- suppressMessages(read_excel(bls_path, skip = 1)) |>
  filter(.data[["State FIPS Code"]] == "41") |>
  transmute(
    fips                 = paste0(str_pad(.data[["State FIPS Code"]], 2, pad = "0"),
                                  str_pad(.data[["County FIPS Code"]], 3, pad = "0")),
    bls_labor_force_2025 = as.integer(round(as.numeric(.data[["Labor Force"]]))),
    bls_employed_2025    = as.integer(round(as.numeric(.data[["Employed"]]))),
    bls_unemployed_2025  = as.integer(round(as.numeric(.data[["Unemployed"]]))),
    bls_unemp_rate_2025  = round(as.numeric(.data[["Unemployment Rate (%)"]]) / 100, 4)
  )
stopifnot(nrow(bls_cty) == 36L)

# Statewide unemployment rate from summed Oregon county labor force & unemployed (matches LAUS)
bls_state <- bls_cty |>
  summarise(
    bls_labor_force_2025 = sum(bls_labor_force_2025),
    bls_employed_2025    = sum(bls_employed_2025),
    bls_unemployed_2025  = sum(bls_unemployed_2025),
    bls_unemp_rate_2025  = round(sum(bls_unemployed_2025) / sum(bls_labor_force_2025), 4)
  )

# ------------------------------------------------------------------------------
# 7. U.S. Census Bureau ACS 2020-2024 5-Year (B19013 MHI; DP04 Housing & Rent)
#    Strictly internal ACS ratios + Census-standard derived MOEs.
# ------------------------------------------------------------------------------
acs_mhi_cty_path <- download_cached(
  id           = "acs_2024_b19013_counties",
  source_group = "U.S. Census Bureau ACS 2020-2024 5-Year",
  url          = "https://data.census.gov/api/access/data/table?id=ACSDT5Y2024.B19013&g=040XX00US41$0500000",
  filename     = "acs_2024_b19013_counties.json"
)

acs_mhi_state_path <- download_cached(
  id           = "acs_2024_b19013_state",
  source_group = "U.S. Census Bureau ACS 2020-2024 5-Year",
  url          = "https://data.census.gov/api/access/data/table?id=ACSDT5Y2024.B19013&g=040XX00US41",
  filename     = "acs_2024_b19013_state.json"
)

parse_b19013 <- function(json_path) {
  raw_j <- fromJSON(json_path, simplifyVector = TRUE)
  mat   <- raw_j$response$data
  hdr   <- mat[1, ]
  df    <- as_tibble(mat[-1, , drop = FALSE], .name_repair = "minimal")
  names(df) <- hdr

  df |>
    transmute(
      fips                         = str_extract(GEO_ID, "[0-9]+$"),
      acs_median_hh_income_2024    = as.integer(round(as.numeric(B19013_001E))),
      acs_median_hh_income_moe_2024 = as.integer(round(as.numeric(B19013_001M))),
      acs_median_hh_income_high_moe = (acs_median_hh_income_moe_2024 / acs_median_hh_income_2024) > 0.20
    )
}

acs_mhi_cty   <- parse_b19013(acs_mhi_cty_path)
acs_mhi_state <- parse_b19013(acs_mhi_state_path)
stopifnot(nrow(acs_mhi_cty) == 36L, nrow(acs_mhi_state) == 1L)

acs_cty_path <- download_cached(
  id           = "acs_2024_dp04_counties",
  source_group = "U.S. Census Bureau ACS 2020-2024 5-Year",
  url          = "https://data.census.gov/api/access/data/table?id=ACSDP5Y2024.DP04&g=040XX00US41$0500000",
  filename     = "acs_2024_dp04_counties.json"
)

acs_state_path <- download_cached(
  id           = "acs_2024_dp04_state",
  source_group = "U.S. Census Bureau ACS 2020-2024 5-Year",
  url          = "https://data.census.gov/api/access/data/table?id=ACSDP5Y2024.DP04&g=040XX00US41",
  filename     = "acs_2024_dp04_state.json"
)

parse_dp04 <- function(json_path) {
  raw_j <- fromJSON(json_path, simplifyVector = TRUE)
  mat   <- raw_j$response$data
  hdr   <- mat[1, ]
  df    <- as_tibble(mat[-1, , drop = FALSE], .name_repair = "minimal")
  names(df) <- hdr

  num <- function(x) suppressWarnings(as.numeric(x))
  # Census Bureau derived proportion MOE formula (fallback to ratio formula if radicand < 0)
  prop_moe <- function(num_e, num_m, den_e, den_m) {
    p <- num_e / den_e
    rad <- num_m^2 - (p^2) * (den_m^2)
    ifelse(
      rad >= 0,
      sqrt(rad) / den_e,
      sqrt(num_m^2 + (p^2) * (den_m^2)) / den_e
    )
  }

  df |>
    transmute(
      fips = str_extract(GEO_ID, "[0-9]+$"),
      # Owners w/ mortgage (SMOCAPI universe + >=30%)
      own_m_den  = num(DP04_0110E), own_m_den_m = num(DP04_0110M),
      own_m_30   = num(DP04_0114E) + num(DP04_0115E),
      own_m_30_m = sqrt(num(DP04_0114M)^2 + num(DP04_0115M)^2),
      # Owners w/o mortgage (SMOCAPI universe + >=30%)
      own_n_den  = num(DP04_0117E), own_n_den_m = num(DP04_0117M),
      own_n_30   = num(DP04_0123E) + num(DP04_0124E),
      own_n_30_m = sqrt(num(DP04_0123M)^2 + num(DP04_0124M)^2),
      # Renters paying rent (GRAPI universe + >=30%)
      rent_den   = num(DP04_0136E), rent_den_m = num(DP04_0136M),
      rent_30    = num(DP04_0141E) + num(DP04_0142E),
      rent_30_m  = sqrt(num(DP04_0141M)^2 + num(DP04_0142M)^2),
      # Median gross rent
      acs_median_rent_2024     = as.integer(round(num(DP04_0134E))),
      acs_median_rent_moe_2024 = as.integer(round(num(DP04_0134M)))
    ) |>
    mutate(
      # Combined housing cost burden (all households w/ computed SMOCAPI or GRAPI)
      hh_cost_den   = own_m_den + own_n_den + rent_den,
      hh_cost_den_m = sqrt(own_m_den_m^2 + own_n_den_m^2 + rent_den_m^2),
      hh_cost_30    = own_m_30 + own_n_30 + rent_30,
      hh_cost_30_m  = sqrt(own_m_30_m^2 + own_n_30_m^2 + rent_30_m^2),
      acs_housing_burden_pct_2024     = round(hh_cost_30 / hh_cost_den, 4),
      acs_housing_burden_moe_2024     = round(prop_moe(hh_cost_30, hh_cost_30_m, hh_cost_den, hh_cost_den_m), 4),
      acs_housing_burden_high_moe     = (acs_housing_burden_moe_2024 / acs_housing_burden_pct_2024) > 0.20,
      acs_renter_burden_pct_2024      = round(rent_30 / rent_den, 4),
      acs_renter_burden_moe_2024      = round(prop_moe(rent_30, rent_30_m, rent_den, rent_den_m), 4)
    ) |>
    select(
      fips,
      acs_housing_burden_pct_2024,
      acs_housing_burden_moe_2024,
      acs_housing_burden_high_moe,
      acs_renter_burden_pct_2024,
      acs_renter_burden_moe_2024,
      acs_median_rent_2024,
      acs_median_rent_moe_2024
    )
}

acs_cty   <- parse_dp04(acs_cty_path)
acs_state <- parse_dp04(acs_state_path)
stopifnot(nrow(acs_cty) == 36L, nrow(acs_state) == 1L)

# ------------------------------------------------------------------------------
# 8. Assemble Canonical 36-County Spine & Statewide Baseline
# ------------------------------------------------------------------------------
county_spine <- spine_struct |>
  left_join(coc_tbl,     by = "fips") |>
  left_join(omb_or,      by = "fips") |>
  left_join(psu26_cty,   by = "county_name") |>
  left_join(psu16_cty,   by = "county_name") |>
  left_join(saipe_cty,   by = "fips") |>
  left_join(pep_cty,     by = "fips") |>
  left_join(bls_cty,     by = "fips") |>
  left_join(acs_mhi_cty, by = "fips") |>
  left_join(acs_cty,     by = "fips") |>
  mutate(
    cbsa_title = coalesce(cbsa_title, "Noncore (Outside CBSA)"),
    cbsa_type  = coalesce(cbsa_type,  "Noncore"),
    peer_tier  = case_when(
      cbsa_type == "Metropolitan Statistical Area" ~ "Urban (Metropolitan)",
      cbsa_type == "Micropolitan Statistical Area" ~ "Micropolitan",
      TRUE ~ "Rural-Frontier"
    ),
    pop_psu_2016       = as.integer(round(pop_psu_2016)),
    pop_psu_2020_base  = as.integer(round(pop_psu_2020_base)),
    pop_psu_2025       = as.integer(round(pop_psu_2025)),
    pop_psu_2026       = as.integer(round(pop_psu_2026)),
    pop_10yr_chg_psu   = pop_psu_2026 - pop_psu_2016,
    pop_10yr_pct_chg_psu = round((pop_psu_2026 - pop_psu_2016) / pop_psu_2016, 4),
    pop_2020_2026_pct_chg_psu = round((pop_psu_2026 - pop_psu_2020_base) / pop_psu_2020_base, 4),
    small_county_flag  = pop_psu_2026 < 15000L
  ) |>
  arrange(fips)

# Strict integrity assertions
stopifnot(
  nrow(county_spine) == 36L,
  n_distinct(county_spine$fips) == 36L,
  n_distinct(county_spine$slug) == 36L,
  n_distinct(county_spine$early_learning_hub) == 16L,
  sum(county_spine$peer_tier == "Urban (Metropolitan)") == 15L,
  sum(county_spine$peer_tier == "Micropolitan") == 13L,
  sum(county_spine$peer_tier == "Rural-Frontier") == 8L,
  !anyNA(county_spine$pop_psu_2026),
  !anyNA(county_spine$pop_psu_2016),
  !anyNA(county_spine$saipe_median_hh_income_2025),
  !anyNA(county_spine$saipe_poverty_pct_2025),
  !anyNA(county_spine$pep_pct_65plus_2025),
  !anyNA(county_spine$bls_unemp_rate_2025),
  !anyNA(county_spine$acs_median_hh_income_2024),
  !anyNA(county_spine$acs_median_hh_income_moe_2024),
  !anyNA(county_spine$acs_housing_burden_pct_2024),
  !anyNA(county_spine$tile_x),
  !anyNA(county_spine$tile_y)
)

# Build-time SAIPE single-year volatility check vs. ACS 5-Year B19013
mhi_check <- county_spine |>
  mutate(
    mhi_div_pct = (saipe_median_hh_income_2025 - acs_median_hh_income_2024) / acs_median_hh_income_2024
  ) |>
  filter(abs(mhi_div_pct) > 0.20)

if (nrow(mhi_check) > 0L) {
  flagged_str <- paste(
    sprintf(
      "%s (SAIPE $%s vs ACS 5-Yr $%s, %+.1f%%)",
      mhi_check$county_name,
      format(mhi_check$saipe_median_hh_income_2025, big.mark = ","),
      format(mhi_check$acs_median_hh_income_2024, big.mark = ","),
      mhi_check$mhi_div_pct * 100
    ),
    collapse = "; "
  )
  warning(
    sprintf(
      "SAIPE 2025 MHI single-year volatility check: %d county(ies) diverge >20%% from ACS 2020-2024 5-Year B19013: %s. Displaying ACS 5-Year B19013 in baseline_slots.json.",
      nrow(mhi_check),
      flagged_str
    ),
    call. = FALSE
  )
}

# Verify PSU county sum equals official Oregon total
psu_county_sum_2026 <- sum(county_spine$pop_psu_2026)
psu_state_2026      <- as.integer(round(psu26_state$pop_psu_2026[1]))
psu_state_2025      <- as.integer(round(psu26_state$pop_psu_2025[1]))
psu_state_2020_base <- as.integer(round(psu26_state$pop_psu_2020_base[1]))
psu_state_2016      <- as.integer(round(psu16_state$pop_psu_2016[1]))

stopifnot(abs(psu_county_sum_2026 - psu_state_2026) <= 1L)

statewide_baseline <- tibble(
  fips                           = "41",
  geography                      = "Oregon",
  pop_psu_2016                   = psu_state_2016,
  pop_psu_2020_base              = psu_state_2020_base,
  pop_psu_2025                   = psu_state_2025,
  pop_psu_2026                   = psu_state_2026,
  pop_10yr_chg_psu               = psu_state_2026 - psu_state_2016,
  pop_10yr_pct_chg_psu           = round((psu_state_2026 - psu_state_2016) / psu_state_2016, 4),
  pop_2020_2026_pct_chg_psu      = round((psu_state_2026 - psu_state_2020_base) / psu_state_2020_base, 4),
  saipe_poverty_count_2025       = saipe_state$saipe_poverty_count_2025[1],
  saipe_poverty_pct_2025         = saipe_state$saipe_poverty_pct_2025[1],
  saipe_poverty_pct_ci90_lo_2025 = saipe_state$saipe_poverty_pct_ci90_lo_2025[1],
  saipe_poverty_pct_ci90_hi_2025 = saipe_state$saipe_poverty_pct_ci90_hi_2025[1],
  saipe_child_poverty_pct_2025   = saipe_state$saipe_child_poverty_pct_2025[1],
  saipe_median_hh_income_2025    = saipe_state$saipe_median_hh_income_2025[1],
  saipe_income_ci90_lo_2025      = saipe_state$saipe_income_ci90_lo_2025[1],
  saipe_income_ci90_hi_2025      = saipe_state$saipe_income_ci90_hi_2025[1],
  pep_pop_2025                   = pep_state$pep_pop_2025[1],
  pep_age65plus_2025             = pep_state$pep_age65plus_2025[1],
  pep_pct_65plus_2025            = pep_state$pep_pct_65plus_2025[1],
  bls_labor_force_2025           = bls_state$bls_labor_force_2025[1],
  bls_employed_2025              = bls_state$bls_employed_2025[1],
  bls_unemployed_2025            = bls_state$bls_unemployed_2025[1],
  bls_unemp_rate_2025            = bls_state$bls_unemp_rate_2025[1],
  acs_median_hh_income_2024      = acs_mhi_state$acs_median_hh_income_2024[1],
  acs_median_hh_income_moe_2024  = acs_mhi_state$acs_median_hh_income_moe_2024[1],
  acs_housing_burden_pct_2024    = acs_state$acs_housing_burden_pct_2024[1],
  acs_housing_burden_moe_2024    = acs_state$acs_housing_burden_moe_2024[1],
  acs_renter_burden_pct_2024     = acs_state$acs_renter_burden_pct_2024[1],
  acs_renter_burden_moe_2024     = acs_state$acs_renter_burden_moe_2024[1],
  acs_median_rent_2024           = acs_state$acs_median_rent_2024[1],
  acs_median_rent_moe_2024       = acs_state$acs_median_rent_moe_2024[1]
)

# ------------------------------------------------------------------------------
# 9. Modular 5-Slot County Baseline Config (baseline_slots.json)
#    3 Fixed Anchors + 2 Swappable Flex Slots; swap active_flex_slots to change.
# ------------------------------------------------------------------------------
baseline_slots_cfg <- list(
  schema_version = "1.0",
  generated_at   = format(Sys.Date(), "%Y-%m-%d"),
  description    = "Modular 5-slot County Baseline context strip config. Slots 1-3 are fixed anchors; slots 4-5 are swappable flex slots selected from available_slots.",
  active_slots   = c(
    "population_10yr",
    "median_hh_income",
    "poverty_rate",
    "age_65_plus",
    "unemployment_rate"
  ),
  available_slots = list(
    population_10yr = list(
      id                = "population_10yr",
      role              = "fixed",
      label             = "Population",
      sub_label         = "10-yr change (2016-2026)",
      field             = "pop_psu_2026",
      secondary_field   = "pop_10yr_pct_chg_psu",
      format            = "integer",
      secondary_format  = "signed_pct_1",
      source            = "PSU PRC",
      vintage           = "July 2026 Certified",
      ci_lo_field       = NULL,
      ci_hi_field       = NULL,
      moe_field         = NULL,
      note              = "Statutory official Oregon population estimate certified by Portland State University Population Research Center."
    ),
    median_hh_income = list(
      id                = "median_hh_income",
      role              = "fixed",
      label             = "Median Household Income",
      sub_label         = "90% MOE shown on hover",
      field             = "acs_median_hh_income_2024",
      secondary_field   = NULL,
      format            = "currency_0",
      secondary_format  = NULL,
      source            = "Census ACS 5-Yr",
      vintage           = "2020-2024",
      ci_lo_field       = NULL,
      ci_hi_field       = NULL,
      moe_field         = "acs_median_hh_income_moe_2024",
      high_moe_field    = "acs_median_hh_income_high_moe",
      note              = "Five-year pooled median household income from U.S. Census Bureau ACS 2020-2024 (Table B19013), used instead of single-year SAIPE MHI to avoid small-county sampling spikes."
    ),
    poverty_rate = list(
      id                = "poverty_rate",
      role              = "fixed",
      label             = "Poverty Rate",
      sub_label         = "All ages",
      field             = "saipe_poverty_pct_2025",
      secondary_field   = NULL,
      format            = "pct_1",
      secondary_format  = NULL,
      source            = "Census SAIPE",
      vintage           = "2025",
      ci_lo_field       = "saipe_poverty_pct_ci90_lo_2025",
      ci_hi_field       = "saipe_poverty_pct_ci90_hi_2025",
      moe_field         = NULL,
      note              = "Single-year small-area modeled poverty rate from U.S. Census Bureau SAIPE."
    ),
    age_65_plus = list(
      id                = "age_65_plus",
      role              = "flex",
      label             = "Residents Age 65+",
      sub_label         = "Share of residents",
      field             = "pep_pct_65plus_2025",
      secondary_field   = NULL,
      format            = "pct_1",
      secondary_format  = NULL,
      source            = "Census PEP",
      vintage           = "Vintage 2025",
      ci_lo_field       = NULL,
      ci_hi_field       = NULL,
      moe_field         = NULL,
      note              = "Internal Census PEP Vintage 2025 ratio (AGE65PLUS_TOT / POPESTIMATE)."
    ),
    unemployment_rate = list(
      id                = "unemployment_rate",
      role              = "flex",
      label             = "Unemployment Rate",
      sub_label         = "2025 annual avg",
      field             = "bls_unemp_rate_2025",
      secondary_field   = NULL,
      format            = "pct_1",
      secondary_format  = NULL,
      source            = "BLS LAUS",
      vintage           = "2025 (11-mo avg)",
      ci_lo_field       = NULL,
      ci_hi_field       = NULL,
      moe_field         = NULL,
      note              = "BLS 2025 annual estimates are 11-month averages excluding October 2025 (not collected due to federal government shutdown)."
    ),
    housing_cost_burden = list(
      id                = "housing_cost_burden",
      role              = "flex",
      label             = "Housing Cost Burdened",
      sub_label         = "Spending 30%+ of income",
      field             = "acs_housing_burden_pct_2024",
      secondary_field   = NULL,
      format            = "pct_1",
      secondary_format  = NULL,
      source            = "Census ACS 5-Yr",
      vintage           = "2020-2024",
      ci_lo_field       = NULL,
      ci_hi_field       = NULL,
      moe_field         = "acs_housing_burden_moe_2024",
      high_moe_field    = "acs_housing_burden_high_moe",
      note              = "Share of occupied households (owners + renters with computed cost ratio) spending 30% or more of household income on housing costs (ACS DP04)."
    ),
    median_gross_rent = list(
      id                = "median_gross_rent",
      role              = "flex",
      label             = "Median Gross Rent",
      sub_label         = "Monthly rent + utilities",
      field             = "acs_median_rent_2024",
      secondary_field   = NULL,
      format            = "currency_0",
      secondary_format  = NULL,
      source            = "Census ACS 5-Yr",
      vintage           = "2020-2024",
      ci_lo_field       = NULL,
      ci_hi_field       = NULL,
      moe_field         = "acs_median_rent_moe_2024",
      note              = "ACS 2020-2024 5-Year median gross rent (DP04_0134E)."
    )
  )
)

# ------------------------------------------------------------------------------
# 10. Data Dictionary & Write Outputs
# ------------------------------------------------------------------------------
spine_dict <- tribble(
  ~column_name,                    ~type,       ~source,                   ~plain_language_description,
  "fips",                          "character", "Census / OMB",            "Five-digit Oregon county FIPS code (41001 to 41071); canonical join key.",
  "fips3",                         "character", "Census / OMB",            "Three-digit county FIPS suffix (001 to 071).",
  "county_name",                   "character", "Census / OMB",            "Official Oregon county name in Title Case (e.g., Baker, Hood River).",
  "slug",                          "character", "36counties.org",          "URL-safe lowercase county slug (e.g., hood-river) for /counties/<slug>/.",
  "abbr",                          "character", "36counties.org",          "Four-letter abbreviation printed inside 8x6 cartogram tiles.",
  "county_seat",                   "character", "Oregon Blue Book",        "Official county seat city.",
  "notable_cities",                "character", "36counties.org",          "Pipe-separated notable secondary cities for plain-language county search.",
  "region",                        "character", "36counties.org",          "Geographic Oregon region (7 regions).",
  "early_learning_hub",            "character", "Oregon DELC",             "Assigned Oregon Early Learning Hub (16 hubs statewide).",
  "tile_x",                        "integer",   "36counties.org",          "Column coordinate (1-8) in the 8x6 Oregon tile cartogram.",
  "tile_y",                        "integer",   "36counties.org",          "Row coordinate (1-6, bottom-to-top) in the 8x6 Oregon tile cartogram.",
  "coc_number",                    "character", "HUD CoC",                 "Assigned HUD Continuum of Care code (OR-500 through OR-507).",
  "coc_short",                     "character", "HUD CoC",                 "Plain-language Continuum of Care label.",
  "coc_county_count",              "integer",   "HUD CoC",                 "Number of Oregon counties covered by this Continuum of Care.",
  "cbsa_code",                     "character", "OMB Bulletin 23-01",      "Core Based Statistical Area code (NA for rural noncore counties).",
  "cbsa_title",                    "character", "OMB Bulletin 23-01",      "CBSA title or 'Noncore (Outside CBSA)'.",
  "cbsa_type",                     "character", "OMB Bulletin 23-01",      "Metropolitan Statistical Area, Micropolitan Statistical Area, or Noncore.",
  "peer_tier",                     "character", "OMB Bulletin 23-01",      "36counties.org peer tier: Urban (Metropolitan), Micropolitan, or Rural-Frontier.",
  "pop_psu_2016",                  "integer",   "PSU PRC (2016)",          "Certified July 1, 2016 Oregon county population estimate.",
  "pop_psu_2020_base",             "integer",   "PSU PRC (Vintage 2026)",  "April 1, 2020 Census-aligned PSU population base.",
  "pop_psu_2025",                  "integer",   "PSU PRC (Vintage 2026)",  "Revised July 1, 2025 PSU population estimate.",
  "pop_psu_2026",                  "integer",   "PSU PRC (Vintage 2026)",  "Certified July 1, 2026 PSU statutory official county population.",
  "pop_10yr_chg_psu",              "integer",   "PSU PRC (2016-2026)",     "Ten-year population change (pop_psu_2026 minus pop_psu_2016).",
  "pop_10yr_pct_chg_psu",          "numeric",   "PSU PRC (2016-2026)",     "Ten-year percent population change as decimal (e.g., 0.125 = +12.5%).",
  "pop_2020_2026_pct_chg_psu",     "numeric",   "PSU PRC (2020-2026)",     "Post-2020 percent population change (April 2020 base to July 2026).",
  "small_county_flag",             "logical",   "PSU PRC (Vintage 2026)",  "TRUE when certified July 2026 population is under 15,000 residents.",
  "saipe_poverty_count_2025",      "integer",   "Census SAIPE 2025",       "Estimated people in poverty, all ages.",
  "saipe_poverty_pct_2025",        "numeric",   "Census SAIPE 2025",       "Poverty rate, all ages (decimal).",
  "saipe_poverty_pct_ci90_lo_2025","numeric",   "Census SAIPE 2025",       "90% confidence interval lower bound for poverty rate (decimal).",
  "saipe_poverty_pct_ci90_hi_2025","numeric",   "Census SAIPE 2025",       "90% confidence interval upper bound for poverty rate (decimal).",
  "saipe_child_poverty_pct_2025",  "numeric",   "Census SAIPE 2025",       "Poverty rate, ages 0-17 (decimal).",
  "saipe_median_hh_income_2025",   "integer",   "Census SAIPE 2025",       "Median household income in dollars.",
  "saipe_income_ci90_lo_2025",     "integer",   "Census SAIPE 2025",       "90% CI lower bound for median household income in dollars.",
  "saipe_income_ci90_hi_2025",     "integer",   "Census SAIPE 2025",       "90% CI upper bound for median household income in dollars.",
  "pep_pop_2025",                  "integer",   "Census PEP Vintage 2025", "July 1, 2025 Census PEP total resident population.",
  "pep_age65plus_2025",            "integer",   "Census PEP Vintage 2025", "July 1, 2025 Census PEP residents aged 65 and older.",
  "pep_pct_65plus_2025",           "numeric",   "Census PEP Vintage 2025", "Share of residents aged 65+ (internal PEP ratio, decimal).",
  "bls_labor_force_2025",          "integer",   "BLS LAUS 2025",           "2025 civilian labor force (11-month average excluding Oct 2025 shutdown).",
  "bls_employed_2025",             "integer",   "BLS LAUS 2025",           "2025 employed residents (11-month average).",
  "bls_unemployed_2025",           "integer",   "BLS LAUS 2025",           "2025 unemployed residents (11-month average).",
  "bls_unemp_rate_2025",           "numeric",   "BLS LAUS 2025",           "2025 annual average unemployment rate (decimal; excludes Oct 2025).",
  "acs_median_hh_income_2024",     "integer",   "ACS 2020-2024 5-Yr B19013", "Five-year pooled median household income in dollars (B19013_001E).",
  "acs_median_hh_income_moe_2024", "integer",   "ACS 2020-2024 5-Yr B19013", "90% margin of error for median household income in dollars (B19013_001M).",
  "acs_median_hh_income_high_moe", "logical",   "ACS 2020-2024 5-Yr B19013", "TRUE when median household income MOE exceeds 20% of the estimate.",
  "acs_housing_burden_pct_2024",   "numeric",   "ACS 2020-2024 5-Yr DP04", "Share of households spending 30%+ of income on housing costs (decimal).",
  "acs_housing_burden_moe_2024",   "numeric",   "ACS 2020-2024 5-Yr DP04", "90% margin of error for combined housing cost burden share (decimal).",
  "acs_housing_burden_high_moe",   "logical",   "ACS 2020-2024 5-Yr DP04", "TRUE when housing cost burden MOE exceeds 20% of the estimate.",
  "acs_renter_burden_pct_2024",    "numeric",   "ACS 2020-2024 5-Yr DP04", "Share of rent-paying households spending 30%+ of income on gross rent (decimal).",
  "acs_renter_burden_moe_2024",    "numeric",   "ACS 2020-2024 5-Yr DP04", "90% margin of error for renter cost burden share (decimal).",
  "acs_median_rent_2024",          "integer",   "ACS 2020-2024 5-Yr DP04", "Median monthly gross rent in dollars (DP04_0134E).",
  "acs_median_rent_moe_2024",      "integer",   "ACS 2020-2024 5-Yr DP04", "90% margin of error for median gross rent in dollars."
)

# Reorder columns cleanly to match dictionary
county_spine <- county_spine |> select(all_of(spine_dict$column_name))

write_csv(county_spine,       file.path(spine_dir, "oregon_county_spine.csv"))
write_csv(statewide_baseline, file.path(spine_dir, "oregon_statewide_baseline.csv"))
write_csv(spine_dict,         file.path(spine_dir, "oregon_county_spine_dictionary.csv"))
write_json(baseline_slots_cfg, file.path(spine_dir, "baseline_slots.json"), auto_unbox = TRUE, pretty = TRUE)
write_csv(bind_rows(manifest_rows), file.path(raw_dir, "spine_download_manifest.csv"))

message("\n=== Oregon County Spine Built Successfully ===")
message(sprintf("Counties: %d | Small-county (<15k): %d | Peer tiers: 15 Urban / 13 Micro / 8 Rural-Frontier",
                nrow(county_spine), sum(county_spine$small_county_flag)))
message(sprintf("Oregon PSU July 2026 pop: %s (10-yr chg: %+.1f%%)",
                format(psu_state_2026, big.mark = ","),
                statewide_baseline$pop_10yr_pct_chg_psu * 100))
message(sprintf("Oregon ACS 2020-2024 B19013: Median HH Income $%s (±$%s) | SAIPE 2025 Poverty: %.1f%%",
                format(statewide_baseline$acs_median_hh_income_2024, big.mark = ","),
                format(statewide_baseline$acs_median_hh_income_moe_2024, big.mark = ","),
                statewide_baseline$saipe_poverty_pct_2025 * 100))
message(sprintf("Oregon PEP 2025 Age 65+: %.1f%% | BLS LAUS 2025 Unemp: %.1f%% | ACS Housing Burden: %.1f%%",
                statewide_baseline$pep_pct_65plus_2025 * 100,
                statewide_baseline$bls_unemp_rate_2025 * 100,
                statewide_baseline$acs_housing_burden_pct_2024 * 100))
