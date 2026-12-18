# ---------------------------------------------------------------------------
# 02_fetch_census_acs.R — U.S. Census Bureau 2020–2024 ACS 5-Year Estimates
#                         via keyless data.census.gov JSON table endpoint
# ---------------------------------------------------------------------------

fetch_dcg_table <- function(table_id, geo, cache_path) {
  if (!file.exists(cache_path)) {
    url <- sprintf(
      "https://data.census.gov/api/access/data/table?id=%s&g=%s",
      table_id, geo
    )
    message("Fetching ", table_id, " (", geo, ")...")
    resp <- httr2::request(url) |>
      httr2::req_timeout(30) |>
      httr2::req_perform()
    writeLines(httr2::resp_body_string(resp), cache_path, useBytes = TRUE)
  }

  parsed <- jsonlite::fromJSON(cache_path)
  mat <- parsed$response$data
  df <- as.data.frame(mat[-1, , drop = FALSE], stringsAsFactors = FALSE)
  names(df) <- mat[1, ]
  tibble::as_tibble(df)
}

fetch_oregon_acs_2024 <- function(raw_dir = "raw") {
  dir.create(raw_dir, recursive = TRUE, showWarnings = FALSE)

  b09_cty <- fetch_dcg_table(
    "ACSDT5Y2024.B09001", "040XX00US41$0500000",
    file.path(raw_dir, "acs_2024_b09001_counties.json")
  )
  b01_cty <- fetch_dcg_table(
    "ACSDT5Y2024.B01001", "040XX00US41$0500000",
    file.path(raw_dir, "acs_2024_b01001_counties.json")
  )
  b19_cty <- fetch_dcg_table(
    "ACSDT5Y2024.B19125", "040XX00US41$0500000",
    file.path(raw_dir, "acs_2024_b19125_counties.json")
  )

  acs_counties <- b09_cty |>
    dplyr::transmute(
      fips       = sub("^0500000US", "", GEO_ID),
      county_acs = sub(" County, Oregon$", "", NAME),
      acs_pop_0_2 = as.numeric(B09001_003E),
      acs_pop_3_4 = as.numeric(B09001_004E),
      acs_pop_5   = as.numeric(B09001_005E),
      acs_pop_3_5 = acs_pop_3_4 + acs_pop_5,
      acs_pop_0_5 = acs_pop_0_2 + acs_pop_3_5
    ) |>
    dplyr::left_join(
      b01_cty |>
        dplyr::transmute(
          fips = sub("^0500000US", "", GEO_ID),
          acs_pop_under_5 = as.numeric(B01001_003E) + as.numeric(B01001_027E)
        ),
      by = "fips"
    ) |>
    dplyr::left_join(
      b19_cty |>
        dplyr::transmute(
          fips                      = sub("^0500000US", "", GEO_ID),
          acs_mfi_all_families      = as.numeric(B19125_001E),
          acs_mfi_with_children     = as.numeric(B19125_002E),
          acs_mfi_with_children_moe = as.numeric(B19125_002M)
        ),
      by = "fips"
    ) |>
    dplyr::mutate(
      acs_mfi_rel_moe      = round(acs_mfi_with_children_moe / acs_mfi_with_children, 3),
      acs_mfi_high_moe_flag = acs_mfi_rel_moe >= 0.20
    ) |>
    dplyr::arrange(fips)

  stopifnot(
    nrow(acs_counties) == 36L,
    !any(is.na(acs_counties$acs_pop_0_2)),
    !any(is.na(acs_counties$acs_pop_under_5)),
    !any(is.na(acs_counties$acs_mfi_with_children)),
    all(acs_counties$acs_mfi_with_children > 0)
  )

  # Statewide Oregon row for benchmark reference
  b09_or <- fetch_dcg_table(
    "ACSDT5Y2024.B09001", "040XX00US41",
    file.path(raw_dir, "acs_2024_b09001_state.json")
  )
  b01_or <- fetch_dcg_table(
    "ACSDT5Y2024.B01001", "040XX00US41",
    file.path(raw_dir, "acs_2024_b01001_state.json")
  )
  b19_or <- fetch_dcg_table(
    "ACSDT5Y2024.B19125", "040XX00US41",
    file.path(raw_dir, "acs_2024_b19125_state.json")
  )

  acs_state <- tibble::tibble(
    acs_or_pop_0_2           = as.numeric(b09_or$B09001_003E),
    acs_or_pop_3_5           = as.numeric(b09_or$B09001_004E) + as.numeric(b09_or$B09001_005E),
    acs_or_pop_under_5       = as.numeric(b01_or$B01001_003E) + as.numeric(b01_or$B01001_027E),
    acs_or_mfi_all_families  = as.numeric(b19_or$B19125_001E),
    acs_or_mfi_with_children = as.numeric(b19_or$B19125_002E)
  )

  message(
    "ACS 2020-2024 5-year estimates verified: 36 counties, OR median family income w/ children = $",
    scales::comma(acs_state$acs_or_mfi_with_children)
  )

  list(counties = acs_counties, state = acs_state)
}
