# ==============================================================================
# scripts/build_district_crosswalk.R
# Oregon School District <-> County Geographic Crosswalk (TIGER 2025 + ODE)
#
# Intersects all 196 geographic Oregon school districts from Census TIGER/Line
# 2025 (UNSD + ELSD + SCSD) with official Oregon county boundaries in Oregon
# Statewide Lambert planar projection (EPSG:2992) so Joint ("J") cross-county
# school districts appear on every county they physically serve — clearly badged
# with their ODE administrative home county.
#
# Produces:
#   1. data/_spines/oregon_district_county_crosswalk.csv
#   2. data/_spines/oregon_district_county_crosswalk_dictionary.csv
#
# Run from repo root:
#   Rscript scripts/build_district_crosswalk.R
# ==============================================================================

suppressPackageStartupMessages({
  library(sf)
  library(dplyr)
  library(readr)
  library(stringr)
  library(tibble)
  library(httr2)
})

get_repo_root <- function() {
  if (file.exists("_quarto.yml") && dir.exists("data")) return(normalizePath(getwd(), winslash = "/"))
  if (file.exists("../_quarto.yml") && dir.exists("../data")) return(normalizePath("..", winslash = "/"))
  stop("Run build_district_crosswalk.R from the 36counties repository root or scripts/ directory.")
}

repo_root <- get_repo_root()
spine_dir <- file.path(repo_root, "data", "_spines")
raw_dir   <- file.path(spine_dir, "raw")
dir.create(raw_dir, recursive = TRUE, showWarnings = FALSE)

download_cached <- function(url, filename) {
  dest <- file.path(raw_dir, filename)
  if (!file.exists(dest) || file.info(dest)$size < 1000) {
    message(sprintf("Downloading %s...", filename))
    resp <- request(url) |>
      req_headers("User-Agent" = "36counties.org research (contact@36counties.org)") |>
      req_timeout(120) |>
      req_retry(max_tries = 3) |>
      req_perform()
    writeBin(resp_body_raw(resp), dest)
  } else {
    message(sprintf("Cached %s", filename))
  }
  dest
}

read_zip_shp <- function(zip_path) {
  ex_dir <- file.path(tempdir(), paste0("shp_", tools::file_path_sans_ext(basename(zip_path))))
  dir.create(ex_dir, recursive = TRUE, showWarnings = FALSE)
  unzip(zip_path, exdir = ex_dir)
  shp <- list.files(ex_dir, pattern = "\\.shp$", full.names = TRUE)[1]
  st_read(shp, quiet = TRUE)
}

# ------------------------------------------------------------------------------
# 1. Download / Load TIGER 2025 Oregon School Districts (UNSD + ELSD + SCSD)
#    and Census Cartographic County Boundaries (cb_2024_us_county_500k)
# ------------------------------------------------------------------------------
z_unsd <- download_cached("https://www2.census.gov/geo/tiger/TIGER2025/UNSD/tl_2025_41_unsd.zip", "tl_2025_41_unsd.zip")
z_elsd <- download_cached("https://www2.census.gov/geo/tiger/TIGER2025/ELSD/tl_2025_41_elsd.zip", "tl_2025_41_elsd.zip")
z_scsd <- download_cached("https://www2.census.gov/geo/tiger/TIGER2025/SCSD/tl_2025_41_scsd.zip", "tl_2025_41_scsd.zip")
z_cty  <- download_cached("https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_county_500k.zip", "cb_2024_us_county_500k.zip")

sd_sf <- bind_rows(
  read_zip_shp(z_unsd) |> transmute(nces_geoid = GEOID, tiger_name = NAME, tiger_type = "UNSD"),
  read_zip_shp(z_elsd) |> transmute(nces_geoid = GEOID, tiger_name = NAME, tiger_type = "ELSD"),
  read_zip_shp(z_scsd) |> transmute(nces_geoid = GEOID, tiger_name = NAME, tiger_type = "SCSD")
) |>
  # Exclude non-ODE offshore placeholder and Nevada-served McDermitt SD 51
  filter(!nces_geoid %in% c("4199997", "4107880")) |>
  st_transform(2992) |>
  st_make_valid()

counties_sf <- read_zip_shp(z_cty) |>
  filter(STATEFP == "41") |>
  transmute(county_fips = GEOID, county_name = NAME) |>
  st_transform(2992) |>
  st_make_valid()

stopifnot(nrow(counties_sf) == 36L, nrow(sd_sf) == 196L)

# ------------------------------------------------------------------------------
# 2. Load Active ODE School Districts & Match 100% (196/196 Geographic Districts)
# ------------------------------------------------------------------------------
ode_districts <- read_csv(
  file.path(repo_root, "data", "oregon-school-enrollment", "oregon-school-enrollment.csv"),
  col_types = cols(fips = col_character(), district_id = col_integer()),
  show_col_types = FALSE
) |>
  filter(school_year == max(school_year), district_type == "School District") |>
  distinct(home_fips = fips, home_county_name = county_name, district_id, district_name_clean)

# Separate ODE's 2 statewide institutional detention/corrections programs (no geographic boundaries)
ode_institutional <- ode_districts |> filter(district_id %in% c(3476L, 3477L))
ode_geo           <- ode_districts |> filter(!district_id %in% c(3476L, 3477L))
stopifnot(nrow(ode_geo) == 196L)

norm_name <- function(x) {
  x |>
    str_to_lower() |>
    str_replace_all("school district", "sd") |>
    str_replace_all("public schools?", "sd") |>
    str_replace_all("union high", "uh") |>
    str_replace_all("county", "") |>
    str_replace_all("[^a-z0-9]", "")
}

# Explicit audited lookup for the 19 ODE <-> TIGER spelling variants
explicit_map <- tribble(
  ~district_id, ~nces_geoid,
  2208L,        "4101660",  # Athena-Weston SD 29RJ <-> Athena-Weston School District 29J
  2095L,        "4102160",  # Blachly SD 90 <-> Blachly School District 090
  1974L,        "4102310",  # Brookings-Harbor SD 17C <-> Brookings-Harbor School District 17
  2100L,        "4101120",  # Greater Albany Public SD 8J <-> Greater Albany School District 8J
  2183L,        "4106000",  # Gresham-Barlow SD 10J <-> Gresham-Barlow School District 1J
  2024L,        "4106510",  # Hood River County SD <-> Hood River County School District 1
  3997L,        "4100047",  # Ione SD R2 <-> Ione School District 2
  2059L,        "4107280",  # Lake County SD 7 <-> Lakeview School District 7
  2048L,        "4108040",  # Medford SD 549C <-> Medford School District 549
  2205L,        "4108160",  # Milton-Freewater Unified SD 7 <-> Milton-Freewater School District 7
  2145L,        "4108550",  # Mt Angel SD 91 <-> Mount Angel School District 91
  2108L,        "4109270",  # Ontario SD 8C <-> Ontario School District 8
  1973L,        "4110020",  # Port Orford-Langlois SD 2CJ <-> Port Orford-Langlois School District 2J
  2195L,        "4111250",  # Sherman County SD <-> Sherman School District 1
  2087L,        "4111580",  # South Lane SD 45J3 <-> South Lane School District 45J
  2055L,        "4106900",  # Three Rivers/Josephine County SD <-> Three Rivers School District
  2210L,        "4112540",  # Ukiah SD 80R <-> Ukiah School District 80
  2204L,        "4112600",  # Umatilla SD 6R <-> Umatilla School District 6
  1922L,        "4113170"   # West Linn-Wilsonville SD 3J <-> West Linn School District 3J
)

sd_keys <- sd_sf |>
  st_drop_geometry() |>
  as_tibble() |>
  mutate(key = norm_name(tiger_name))

ode_matched <- ode_geo |>
  mutate(key = norm_name(district_name_clean)) |>
  left_join(explicit_map, by = "district_id") |>
  left_join(sd_keys |> select(key, auto_geoid = nces_geoid), by = "key") |>
  mutate(nces_geoid = coalesce(nces_geoid, auto_geoid)) |>
  select(district_id, district_name_clean, home_fips, home_county_name, nces_geoid)

stopifnot(
  nrow(ode_matched) == 196L,
  !anyNA(ode_matched$nces_geoid),
  n_distinct(ode_matched$nces_geoid) == 196L
)

# ------------------------------------------------------------------------------
# 3. Planar EPSG:2992 Spatial Intersection (Districts x Counties)
# ------------------------------------------------------------------------------
# 1 square mile = 27,878,400 international square feet (EPSG:2992 units = ft)
SQFT_PER_SQMI <- 5280^2

sd_joined <- sd_sf |>
  inner_join(ode_matched, by = "nces_geoid") |>
  mutate(total_area_sqft = as.numeric(st_area(geometry)))

intersections <- suppressWarnings(st_intersection(sd_joined, counties_sf)) |>
  mutate(
    overlap_sqft     = as.numeric(st_area(geometry)),
    overlap_sq_miles = round(overlap_sqft / SQFT_PER_SQMI, 3),
    overlap_share    = round(overlap_sqft / total_area_sqft, 4)
  ) |>
  st_drop_geometry() |>
  as_tibble() |>
  mutate(is_home_county = (county_fips == home_fips))

# Filter microscopic cartographic boundary slivers (500k county vs full TIGER SD):
# Retain every district's official ODE home county, plus any non-home county overlap
# meeting >= 1.0% of the district's land area OR >= 2.0 square miles.
crosswalk_geo <- intersections |>
  filter(is_home_county | overlap_share >= 0.01 | overlap_sq_miles >= 2.0)

# Verify every geographic district kept its home county
home_check <- crosswalk_geo |> filter(is_home_county)
stopifnot(nrow(home_check) == 196L)

# Summarize multi-county status per district
dist_summary <- crosswalk_geo |>
  arrange(district_id, desc(is_home_county), desc(overlap_share)) |>
  group_by(district_id) |>
  summarise(
    counties_served_count = n(),
    is_cross_county       = n() > 1L,
    counties_served_list  = paste(county_name, collapse = " | "),
    .groups               = "drop"
  )

crosswalk_final <- crosswalk_geo |>
  left_join(dist_summary, by = "district_id") |>
  mutate(
    is_joint_ode_label = str_detect(district_name_clean, "J[0-9]*$"),
    cross_county_badge = if_else(
      !is_home_county,
      paste0("Cross-county district (ODE home: ", home_county_name, ")"),
      NA_character_
    )
  ) |>
  select(
    county_fips,
    county_name,
    district_id,
    district_name_clean,
    nces_geoid,
    tiger_type,
    home_fips,
    home_county_name,
    is_home_county,
    is_cross_county,
    is_joint_ode_label,
    counties_served_count,
    counties_served_list,
    overlap_sq_miles,
    overlap_share,
    cross_county_badge
  ) |>
  arrange(county_fips, desc(is_home_county), district_name_clean)

# ------------------------------------------------------------------------------
# 4. Write Crosswalk & Dictionary + Audit Report
# ------------------------------------------------------------------------------
cw_dict <- tribble(
  ~column_name,            ~type,       ~plain_language_description,
  "county_fips",           "character", "Five-digit Oregon county FIPS code where this district physically serves students.",
  "county_name",           "character", "County name matching county_fips.",
  "district_id",           "integer",   "Official Oregon Department of Education (ODE) district ID.",
  "district_name_clean",   "character", "Clean ODE school district name matching oregon-school-enrollment.csv.",
  "nces_geoid",            "character", "Seven-digit NCES/Census TIGER 2025 school district GEOID.",
  "tiger_type",            "character", "Census TIGER district layer: UNSD (Unified), ELSD (Elementary), or SCSD (Secondary).",
  "home_fips",             "character", "Five-digit FIPS code of the district's ODE administrative home county.",
  "home_county_name",      "character", "Name of the district's ODE administrative home county.",
  "is_home_county",        "logical",   "TRUE when county_fips equals the district's ODE administrative home county.",
  "is_cross_county",       "logical",   "TRUE when the district physically serves two or more Oregon counties after sliver filtering.",
  "is_joint_ode_label",    "logical",   "TRUE when the ODE district name carries a Joint ('J') suffix.",
  "counties_served_count", "integer",   "Total number of Oregon counties physically served by this district.",
  "counties_served_list",  "character", "Pipe-separated list of all Oregon counties served by this district (home county first).",
  "overlap_sq_miles",      "numeric",   "District area inside county_fips in square miles (EPSG:2992 planar area).",
  "overlap_share",         "numeric",   "Share of total district area falling inside county_fips (decimal).",
  "cross_county_badge",    "character", "Display badge for non-home county rows: 'Cross-county district (ODE home: <County>)'."
)

write_csv(crosswalk_final, file.path(spine_dir, "oregon_district_county_crosswalk.csv"))
write_csv(cw_dict,         file.path(spine_dir, "oregon_district_county_crosswalk_dictionary.csv"))

cross_dists <- crosswalk_final |> filter(is_cross_county) |> distinct(district_id, district_name_clean, home_county_name, is_joint_ode_label, counties_served_list)
non_j_cross <- cross_dists |> filter(!is_joint_ode_label)

message("\n=== Oregon School District Crosswalk Built Successfully ===")
message(sprintf("Geographic ODE districts matched: %d / 196 (2 statewide institutional ODE programs excluded: JDEP, YCEP)",
                n_distinct(crosswalk_final$district_id)))
message(sprintf("Total county-district rows: %d (%d primary home rows + %d cross-county overlap rows)",
                nrow(crosswalk_final), sum(crosswalk_final$is_home_county), sum(!crosswalk_final$is_home_county)))
message(sprintf("Cross-county districts identified: %d (%d with ODE 'J' suffix, %d without 'J' suffix)",
                nrow(cross_dists), sum(cross_dists$is_joint_ode_label), nrow(non_j_cross)))

if (nrow(non_j_cross) > 0) {
  message("\nNon-'J' districts flagged as cross-county (audit check):")
  print(non_j_cross, n = 30)
}

message("\nSample cross-county rows (Polk, Clackamas, Washington, Marion):")
print(
  crosswalk_final |>
    filter(!is_home_county, county_name %in% c("Polk", "Clackamas", "Washington", "Marion")) |>
    select(county_name, district_name_clean, home_county_name, overlap_sq_miles, overlap_share),
  n = 30
)
