# ==============================================================================
# build_data_bundle.R
# R-first data pipeline for drafts/oregon-state-parks-map/ (Track B Mini-Brief)
#
# Reads already-cached local files inside drafts/oregon-state-parks-map/ and
# projects all geometries in EPSG:2992 (Oregon Statewide Lambert, intl feet).
# Emits:
#   - oregon_state_parks_county.csv   (36 counties, pure OPRD inventory)
#   - oregon_state_parks_sites.csv    (county-intersected park unit rows)
#   - oregon_state_parks_summary.rds  (statewide totals for index.qmd prose)
#   - state_parks_bundle.js           (window.STATE_PARKS_BUNDLE for dashboard.js)
# ==============================================================================

build_state_parks_bundle <- function(project_dir = NULL) {
  if (is.null(project_dir)) {
    if (file.exists("build_data_bundle.R")) {
      project_dir <- getwd()
    } else if (dir.exists("drafts/oregon-state-parks-map")) {
      project_dir <- normalizePath("drafts/oregon-state-parks-map")
    } else {
      stop("Run from repo root or drafts/oregon-state-parks-map/")
    }
  }

  raw_dir <- file.path(project_dir, "raw")
  out_county_csv <- file.path(project_dir, "oregon_state_parks_county.csv")
  out_sites_csv <- file.path(project_dir, "oregon_state_parks_sites.csv")
  out_summary_rds <- file.path(project_dir, "oregon_state_parks_summary.rds")
  out_bundle_js <- file.path(project_dir, "state_parks_bundle.js")

  old_s2 <- sf::sf_use_s2(FALSE)
  on.exit(sf::sf_use_s2(old_s2), add = TRUE)

  # ----------------------------------------------------------------------------
  # Helper: Convert polygon / multipolygon geometry to SVG path string
  # ----------------------------------------------------------------------------
  geom_to_svg_path <- function(geom, proj_x, proj_y) {
    polys <- if (inherits(geom, "MULTIPOLYGON")) {
      lapply(geom, function(p) p)
    } else if (inherits(geom, "POLYGON")) {
      list(geom)
    } else {
      g <- sf::st_collection_extract(sf::st_sfc(geom), "POLYGON")
      unlist(
        lapply(g, function(p) if (inherits(p, "MULTIPOLYGON")) p else list(p)),
        recursive = FALSE
      )
    }
    parts <- character()
    for (poly in polys) {
      for (ring in poly) {
        if (is.matrix(ring) && nrow(ring) >= 3L) {
          xs <- proj_x(ring[, 1])
          ys <- proj_y(ring[, 2])
          d <- paste0(
            "M", xs[1], ",", ys[1],
            paste0("L", xs[-1], ",", ys[-1], collapse = ""),
            "Z"
          )
          parts <- c(parts, d)
        }
      }
    }
    paste(parts, collapse = " ")
  }

  make_projector <- function(geom_sfc, width, height, pad) {
    bb <- sf::st_bbox(geom_sfc)
    span_x <- as.numeric(bb["xmax"] - bb["xmin"])
    span_y <- as.numeric(bb["ymax"] - bb["ymin"])
    scale_px <- min((width - 2 * pad) / span_x, (height - 2 * pad) / span_y)
    off_x <- (width - span_x * scale_px) / 2
    off_y <- (height - span_y * scale_px) / 2
    list(
      scale_px = scale_px,
      xmin = as.numeric(bb["xmin"]),
      ymax = as.numeric(bb["ymax"]),
      off_x = off_x,
      off_y = off_y,
      px = function(x) round(off_x + (x - as.numeric(bb["xmin"])) * scale_px, 1),
      py = function(y) round(off_y + (as.numeric(bb["ymax"]) - y) * scale_px, 1)
    )
  }

  # ----------------------------------------------------------------------------
  # 1. County Metadata (NO funding columns — pure OPRD inventory)
  # ----------------------------------------------------------------------------
  cty_meta <- readr::read_csv(
    file.path(project_dir, "oregon_county_meta.csv"),
    col_types = readr::cols(fips = readr::col_character()),
    show_col_types = FALSE
  ) |>
    dplyr::select(fips, county_name, region, peer_tier, pop_total_2025) |>
    dplyr::mutate(
      pop_total_2025 = as.integer(round(pop_total_2025)),
      small_county_flag = pop_total_2025 < 10000L
    )

  # ----------------------------------------------------------------------------
  # 2. County Boundaries (37 raw -> 36 dissolved counties in EPSG:2992)
  # ----------------------------------------------------------------------------
  cty_raw <- sf::st_read(file.path(raw_dir, "oregon_counties.geojson"), quiet = TRUE) |>
    dplyr::mutate(fips = paste0("41", stringr::str_pad(COUNTY, 3, pad = "0"))) |>
    sf::st_transform(2992) |>
    sf::st_make_valid()

  cty_sf <- cty_raw |>
    dplyr::group_by(fips) |>
    dplyr::summarise(geometry = sf::st_union(geometry), .groups = "drop") |>
    sf::st_make_valid() |>
    dplyr::left_join(
      dplyr::select(cty_meta, fips, county_name),
      by = "fips"
    ) |>
    dplyr::arrange(fips)

  stopifnot(nrow(cty_sf) == 36L)

  # Statewide viewBox projection (960 x 680)
  SW_W <- 960
  SW_H <- 680
  SW_PAD <- 24
  cty_sw_simp <- sf::st_simplify(cty_sf, dTolerance = 2500, preserveTopology = TRUE) |>
    sf::st_make_valid()
  sw_proj <- make_projector(cty_sw_simp, SW_W, SW_H, SW_PAD)

  cty_sw_pts <- suppressWarnings(sf::st_point_on_surface(cty_sf))
  cty_sw_coords <- sf::st_coordinates(cty_sw_pts)
  cty_state_paths <- vapply(
    sf::st_geometry(cty_sw_simp),
    function(g) geom_to_svg_path(g, sw_proj$px, sw_proj$py),
    character(1)
  )

  # Per-county local viewBox projections (560 x 420)
  LC_W <- 560
  LC_H <- 420
  LC_PAD <- 28
  cty_lc_simp <- sf::st_simplify(cty_sf, dTolerance = 500, preserveTopology = TRUE) |>
    sf::st_make_valid()

  local_projectors <- vector("list", nrow(cty_sf))
  local_paths <- character(nrow(cty_sf))
  local_scales <- numeric(nrow(cty_sf))
  local_neighbors <- vector("list", nrow(cty_sf))
  names(local_projectors) <- cty_sf$fips
  names(local_neighbors) <- cty_sf$county_name
  nbr_list <- sf::st_touches(cty_sf)

  for (i in seq_len(nrow(cty_sf))) {
    g_lc <- sf::st_geometry(cty_lc_simp)[i]
    lp <- make_projector(g_lc, LC_W, LC_H, LC_PAD)
    local_projectors[[i]] <- lp
    local_paths[i] <- geom_to_svg_path(g_lc[[1]], lp$px, lp$py)
    local_scales[i] <- lp$scale_px

    # Cropped touching neighbors for subtle light-grey map context
    nbr_idx <- nbr_list[[i]]
    if (length(nbr_idx) > 0L) {
      vx_min <- lp$xmin - (lp$off_x + 6) / lp$scale_px
      vx_max <- lp$xmin + (LC_W + 6 - lp$off_x) / lp$scale_px
      vy_max <- lp$ymax + (lp$off_y + 6) / lp$scale_px
      vy_min <- lp$ymax - (LC_H + 6 - lp$off_y) / lp$scale_px
      nbr_crop <- suppressWarnings(
        sf::st_crop(
          cty_lc_simp[nbr_idx, ],
          c(xmin = vx_min, ymin = vy_min, xmax = vx_max, ymax = vy_max)
        )
      ) |>
        sf::st_make_valid()
      nbr_crop <- nbr_crop[!sf::st_is_empty(nbr_crop), ]
      if (nrow(nbr_crop) > 0L) {
        nbr_pts <- suppressWarnings(sf::st_point_on_surface(nbr_crop))
        nbr_coords <- sf::st_coordinates(nbr_pts)
        nbr_items <- lapply(seq_len(nrow(nbr_crop)), function(j) {
          list(
            name = nbr_crop$county_name[j],
            d = geom_to_svg_path(sf::st_geometry(nbr_crop)[[j]], lp$px, lp$py),
            lx = lp$px(nbr_coords[j, 1]),
            ly = lp$py(nbr_coords[j, 2])
          )
        })
        local_neighbors[[i]] <- nbr_items
      } else {
        local_neighbors[[i]] <- list()
      }
    } else {
      local_neighbors[[i]] <- list()
    }
  }

  # ----------------------------------------------------------------------------
  # 3. OPRD State Park Units (422 polygons -> 342 unique units)
  # ----------------------------------------------------------------------------
  use_priority <- c(
    "Camping" = 1L,
    "Day Use" = 2L,
    "Greenway" = 3L,
    "Undeveloped" = 4L,
    "Other" = 5L
  )

  sp_raw <- sf::st_read(file.path(raw_dir, "oprd_state_parks.geojson"), quiet = TRUE) |>
    sf::st_transform(2992) |>
    sf::st_make_valid() |>
    dplyr::mutate(
      poly_acres = as.numeric(sf::st_area(geometry)) / 43560,
      park_unit_name = stringr::str_squish(
        dplyr::if_else(
          is.na(FULL_NAME) | !nzchar(trimws(FULL_NAME)),
          NAME,
          FULL_NAME
        )
      ),
      raw_use_type = stringr::str_squish(USE_TYPE),
      use_group = dplyr::case_when(
        raw_use_type == "Camping"     ~ "Camping",
        raw_use_type == "Day Use"     ~ "Day Use",
        raw_use_type == "Greenway"    ~ "Greenway",
        raw_use_type == "Undeveloped" ~ "Undeveloped",
        TRUE                          ~ "Other"
      ),
      use_rank = unname(use_priority[use_group]),
      designation_clean = dplyr::if_else(
        is.na(DESIGNATION) | trimws(DESIGNATION) %in% c("", "{ }"),
        "Not specified",
        stringr::str_squish(DESIGNATION)
      )
    )

  sp_grouped_sf <- sp_raw |>
    dplyr::group_by(park_unit_name) |>
    dplyr::summarise(
      use_group = use_group[which.min(use_rank)],
      raw_use_type = paste(unique(raw_use_type), collapse = " / "),
      designation = {
        vals <- unique(designation_clean[designation_clean != "Not specified"])
        if (length(vals) > 0L) vals[1] else "Not specified"
      },
      total_acres = round(sum(poly_acres), 1),
      n_parcels = dplyr::n(),
      geometry = sf::st_union(geometry),
      .groups = "drop"
    ) |>
    sf::st_make_valid() |>
    dplyr::arrange(dplyr::desc(total_acres), park_unit_name)

  stopifnot(nrow(sp_grouped_sf) == 342L)

  # ----------------------------------------------------------------------------
  # 4. Spatial Intersection: Park Units x 36 Counties
  # ----------------------------------------------------------------------------
  inter_raw <- suppressWarnings(
    sf::st_intersection(
      sp_grouped_sf,
      dplyr::select(cty_sf, fips, county_name)
    )
  ) |>
    sf::st_make_valid()

  inter_sf <- inter_raw |>
    dplyr::mutate(
      in_county_acres = as.numeric(sf::st_area(geometry)) / 43560
    ) |>
    dplyr::filter(in_county_acres >= 0.01) |>
    dplyr::mutate(
      in_county_acres = round(in_county_acres, 1)
    )

  # River islands outside clipped county shorelines (e.g., Government Island,
  # Bolon Island Tideways) fall back to their nearest county polygon
  unmatched_names <- setdiff(sp_grouped_sf$park_unit_name, inter_sf$park_unit_name)
  if (length(unmatched_names) > 0L) {
    unmatched_sf <- dplyr::filter(sp_grouped_sf, park_unit_name %in% unmatched_names)
    nearest_idx <- sf::st_nearest_feature(unmatched_sf, cty_sf)
    fallback_sf <- unmatched_sf |>
      dplyr::mutate(
        fips = cty_sf$fips[nearest_idx],
        county_name = cty_sf$county_name[nearest_idx],
        in_county_acres = total_acres
      )
    inter_sf <- dplyr::bind_rows(inter_sf, fallback_sf)
  }

  # Check every park unit is represented in at least one county
  stopifnot(dplyr::n_distinct(inter_sf$park_unit_name) == 342L)

  # Compute per-park county list & shoreline/outside-boundary acreage diff
  park_cty_info <- sf::st_drop_geometry(inter_sf) |>
    dplyr::group_by(park_unit_name) |>
    dplyr::summarise(
      n_counties = dplyr::n_distinct(county_name),
      all_counties = paste(sort(unique(county_name)), collapse = ", "),
      primary_county = county_name[which.max(in_county_acres)],
      sum_in_county_acres = round(sum(in_county_acres), 1),
      .groups = "drop"
    )

  # Compute county-local point coordinates strictly inside each county intersection
  inter_pts <- suppressWarnings(sf::st_point_on_surface(inter_sf))
  inter_coords <- sf::st_coordinates(inter_pts)

  lx <- numeric(nrow(inter_sf))
  ly <- numeric(nrow(inter_sf))
  for (i in seq_len(nrow(inter_sf))) {
    lp <- local_projectors[[inter_sf$fips[i]]]
    lx[i] <- lp$px(inter_coords[i, 1])
    ly[i] <- lp$py(inter_coords[i, 2])
  }

  sites_df <- sf::st_drop_geometry(inter_sf) |>
    dplyr::left_join(park_cty_info, by = "park_unit_name") |>
    dplyr::mutate(
      lx = lx,
      ly = ly,
      shoreline_diff_acres = round(total_acres - sum_in_county_acres, 1),
      other_counties = mapply(
        function(all_c, cur_c) {
          parts <- trimws(strsplit(all_c, ",", fixed = TRUE)[[1]])
          others <- parts[parts != cur_c]
          if (length(others) == 0L) "" else paste(others, collapse = ", ")
        },
        all_counties,
        county_name,
        USE.NAMES = FALSE
      )
    ) |>
    dplyr::arrange(county_name, dplyr::desc(in_county_acres), park_unit_name) |>
    dplyr::select(
      fips,
      county_name,
      park_unit_name,
      use_group,
      raw_use_type,
      designation,
      in_county_acres,
      total_acres,
      sum_in_county_acres,
      shoreline_diff_acres,
      n_parcels,
      n_counties,
      other_counties,
      lx,
      ly
    )

  # ----------------------------------------------------------------------------
  # 5. Statewide Park Dots (342 units)
  # ----------------------------------------------------------------------------
  sp_sw_pts <- suppressWarnings(sf::st_point_on_surface(sp_grouped_sf))
  sp_sw_coords <- sf::st_coordinates(sp_sw_pts)

  parks_state_out <- sf::st_drop_geometry(sp_grouped_sf) |>
    dplyr::left_join(park_cty_info, by = "park_unit_name") |>
    dplyr::mutate(
      x = sw_proj$px(sp_sw_coords[, 1]),
      y = sw_proj$py(sp_sw_coords[, 2]),
      shoreline_diff_acres = round(total_acres - sum_in_county_acres, 1)
    ) |>
    dplyr::arrange(dplyr::desc(total_acres), park_unit_name) |>
    dplyr::select(
      name = park_unit_name,
      use = use_group,
      raw_use = raw_use_type,
      designation,
      acres = total_acres,
      n_parcels,
      n_counties,
      primary_county,
      counties = all_counties,
      shoreline_diff_acres,
      x,
      y
    )

  # ----------------------------------------------------------------------------
  # 6. County Summary Table (36 rows, including Morrow = 0 units)
  # ----------------------------------------------------------------------------
  cty_agg <- sites_df |>
    dplyr::group_by(fips) |>
    dplyr::summarise(
      unit_count = dplyr::n_distinct(park_unit_name),
      total_acres = round(sum(in_county_acres), 1),
      camping_units = sum(use_group == "Camping"),
      camping_acres = round(sum(in_county_acres[use_group == "Camping"]), 1),
      dayuse_units = sum(use_group == "Day Use"),
      dayuse_acres = round(sum(in_county_acres[use_group == "Day Use"]), 1),
      greenway_units = sum(use_group == "Greenway"),
      greenway_acres = round(sum(in_county_acres[use_group == "Greenway"]), 1),
      undeveloped_units = sum(use_group == "Undeveloped"),
      undeveloped_acres = round(sum(in_county_acres[use_group == "Undeveloped"]), 1),
      other_units = sum(use_group == "Other"),
      other_acres = round(sum(in_county_acres[use_group == "Other"]), 1),
      multi_county_units = sum(n_counties > 1L),
      largest_park_name = park_unit_name[which.max(in_county_acres)],
      largest_park_acres = round(max(in_county_acres), 1),
      .groups = "drop"
    )

  counties_df <- cty_meta |>
    dplyr::left_join(cty_agg, by = "fips") |>
    dplyr::mutate(
      unit_count = tidyr::replace_na(unit_count, 0L),
      total_acres = tidyr::replace_na(total_acres, 0),
      camping_units = tidyr::replace_na(camping_units, 0L),
      camping_acres = tidyr::replace_na(camping_acres, 0),
      dayuse_units = tidyr::replace_na(dayuse_units, 0L),
      dayuse_acres = tidyr::replace_na(dayuse_acres, 0),
      greenway_units = tidyr::replace_na(greenway_units, 0L),
      greenway_acres = tidyr::replace_na(greenway_acres, 0),
      undeveloped_units = tidyr::replace_na(undeveloped_units, 0L),
      undeveloped_acres = tidyr::replace_na(undeveloped_acres, 0),
      other_units = tidyr::replace_na(other_units, 0L),
      other_acres = tidyr::replace_na(other_acres, 0),
      multi_county_units = tidyr::replace_na(multi_county_units, 0L),
      largest_park_acres = tidyr::replace_na(largest_park_acres, 0),
      acres_per_1k_pop = round(total_acres / pop_total_2025 * 1000, 1)
    ) |>
    dplyr::mutate(
      rank_acres = as.integer(dplyr::min_rank(dplyr::desc(total_acres))),
      rank_units = as.integer(dplyr::min_rank(dplyr::desc(unit_count)))
    ) |>
    dplyr::arrange(fips)

  # Align geometry paths by exact fips match
  geom_idx <- match(counties_df$fips, cty_sf$fips)
  stopifnot(!anyNA(geom_idx))

  counties_out <- counties_df |>
    dplyr::mutate(
      state_cx = sw_proj$px(cty_sw_coords[geom_idx, 1]),
      state_cy = sw_proj$py(cty_sw_coords[geom_idx, 2]),
      state_d = cty_state_paths[geom_idx],
      local_d = local_paths[geom_idx],
      local_scale_px = round(local_scales[geom_idx], 8)
    ) |>
    dplyr::arrange(county_name)

  stopifnot(
    nrow(counties_out) == 36L,
    nrow(parks_state_out) == 342L,
    sum(counties_out$unit_count == 0L) == 1L
  )

  # ----------------------------------------------------------------------------
  # 7. Write Clean CSVs & Summary RDS
  # ----------------------------------------------------------------------------
  readr::write_csv(
    dplyr::select(
      counties_out,
      fips, county_name, region, peer_tier, pop_total_2025, small_county_flag,
      unit_count, total_acres, acres_per_1k_pop,
      camping_units, camping_acres,
      dayuse_units, dayuse_acres,
      greenway_units, greenway_acres,
      undeveloped_units, undeveloped_acres,
      other_units, other_acres,
      multi_county_units, largest_park_name, largest_park_acres,
      rank_acres, rank_units
    ),
    out_county_csv
  )

  readr::write_csv(
    dplyr::select(
      sites_df,
      fips, county_name, park_unit_name, use_group, raw_use_type, designation,
      in_county_acres, total_acres, shoreline_diff_acres,
      n_parcels, n_counties, other_counties
    ),
    out_sites_csv
  )

  use_breakdown <- parks_state_out |>
    dplyr::group_by(use) |>
    dplyr::summarise(
      units = dplyr::n(),
      acres = round(sum(acres), 1),
      .groups = "drop"
    )

  unrounded_statewide_acres <- sum(as.numeric(sf::st_area(sp_grouped_sf)) / 43560)
  unrounded_in_county_acres <- sum(as.numeric(sf::st_area(inter_sf)) / 43560)

  summary_rds <- list(
    total_units = nrow(parks_state_out),
    total_raw_polygons = nrow(sp_raw),
    total_acres_statewide = round(unrounded_statewide_acres, 1),
    total_acres_in_counties = round(unrounded_in_county_acres, 1),
    shoreline_diff_total = round(unrounded_statewide_acres - unrounded_in_county_acres, 1),
    counties_with_units = sum(counties_out$unit_count > 0L),
    counties_with_camping = sum(counties_out$camping_units > 0L),
    multi_county_unit_count = sum(parks_state_out$n_counties > 1L),
    zero_unit_county = counties_out$county_name[counties_out$unit_count == 0L][1],
    top_acres_county = counties_out$county_name[which.max(counties_out$total_acres)],
    top_acres_value = round(max(counties_out$total_acres), 1),
    top_units_county = counties_out$county_name[which.max(counties_out$unit_count)],
    top_units_value = max(counties_out$unit_count),
    largest_park_name = parks_state_out$name[1],
    largest_park_acres = parks_state_out$acres[1],
    use_breakdown = use_breakdown
  )
  saveRDS(summary_rds, out_summary_rds)

  # ----------------------------------------------------------------------------
  # 8. Write JS Data Bundle (window.STATE_PARKS_BUNDLE)
  # ----------------------------------------------------------------------------
  sites_by_county <- split(
    dplyr::select(
      sites_df,
      name = park_unit_name,
      use = use_group,
      raw_use = raw_use_type,
      designation,
      in_acres = in_county_acres,
      total_acres,
      shoreline_diff = shoreline_diff_acres,
      n_parcels,
      n_counties,
      other_counties,
      lx,
      ly
    ),
    sites_df$county_name
  )
  # Ensure zero-unit counties exist as empty arrays
  for (cname in counties_out$county_name) {
    if (is.null(sites_by_county[[cname]])) {
      sites_by_county[[cname]] <- list()
    }
  }

  bundle <- list(
    meta = list(
      total_units = summary_rds$total_units,
      total_acres = summary_rds$total_acres_statewide,
      total_acres_in_counties = summary_rds$total_acres_in_counties,
      shoreline_diff_total = summary_rds$shoreline_diff_total,
      counties_with_units = summary_rds$counties_with_units,
      counties_with_camping = summary_rds$counties_with_camping,
      multi_county_units = summary_rds$multi_county_unit_count
    ),
    statewide = list(
      width = SW_W,
      height = SW_H,
      scale_px = round(sw_proj$scale_px, 8)
    ),
    local = list(
      width = LC_W,
      height = LC_H
    ),
    counties = counties_out |>
      dplyr::select(
        fips,
        name = county_name,
        region,
        peer = peer_tier,
        pop = pop_total_2025,
        small = small_county_flag,
        units = unit_count,
        acres = total_acres,
        acres_per_1k = acres_per_1k_pop,
        camping_units, camping_acres,
        dayuse_units, dayuse_acres,
        greenway_units, greenway_acres,
        undeveloped_units, undeveloped_acres,
        other_units, other_acres,
        multi_units = multi_county_units,
        largest_name = largest_park_name,
        largest_acres = largest_park_acres,
        rank_acres,
        rank_units,
        state_cx,
        state_cy,
        state_d,
        local_d,
        local_scale_px
      ),
    state_parks = parks_state_out,
    county_sites = sites_by_county,
    local_neighbors = local_neighbors
  )

  json_str <- jsonlite::toJSON(bundle, auto_unbox = TRUE, na = "null", digits = 6)
  writeLines(
    paste0("window.STATE_PARKS_BUNDLE = ", json_str, ";"),
    out_bundle_js,
    useBytes = TRUE
  )

  message(sprintf(
    "Built %s (%.1f KB | %d counties | %d statewide units | %d county-site rows)",
    out_bundle_js,
    file.info(out_bundle_js)$size / 1024,
    nrow(counties_out),
    nrow(parks_state_out),
    nrow(sites_df)
  ))
  invisible(summary_rds)
}

if (sys.nframe() == 0L) {
  build_state_parks_bundle()
}
