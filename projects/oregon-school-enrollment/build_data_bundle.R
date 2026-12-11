# build_data_bundle.R
# Pre-computes a compact, self-contained browser data bundle (enrollment_bundle.js)
# from ode_school_enrollment_panel.rds so all 4 views of the Oregon School Enrollment
# dashboard run instantaneously in the browser with zero R server.

build_enrollment_bundle <- function(
  rds_path = "ode_school_enrollment_panel.rds",
  out_js   = "enrollment_bundle.js"
) {
  suppressPackageStartupMessages({
    library(dplyr)
    library(stringr)
    library(jsonlite)
  })

  panel <- readRDS(rds_path)
  years <- sort(unique(panel$school_year))
  yr_idx_map <- setNames(seq_along(years) - 1L, years)

  # Exact non-building / out-of-district program flag from dashboard_helpers.R
  non_building_types <- c(
    "District", "ESD program", "Private",
    "Long Term Care and Treatment", "JDEP", "YCEP",
    "Hospital program", "Pediatric Nursing Facility", "Community College"
  )
  multi_district_ids <- panel |>
    distinct(school_year, school_id, district_id) |>
    count(school_year, school_id) |>
    filter(n > 1L) |>
    pull(school_id) |>
    unique()

  panel <- panel |>
    mutate(
      y_idx = unname(yr_idx_map[school_year]),
      is_non_building = is_district_program |
        (school_type %in% non_building_types) |
        (school_id %in% multi_district_ids) |
        (school_type == "Not Reported (Pre-2025)" &
           str_detect(
             str_to_lower(school_name_clean),
             "treatment|hospital|pediatric|nursing|detention|correctional|serendipity|park academy|adtp|boys & girls aid|morrison child"
           ))
    )

  # 1. Districts list (regular school districts first, then ESDs / State)
  districts_df <- panel |>
    filter(school_year == "2025-26") |>
    group_by(district_id, district_name_clean, county, district_type) |>
    summarise(enr25 = sum(total_enrollment, na.rm = TRUE), .groups = "drop") |>
    arrange(district_type != "School District", district_name_clean) |>
    transmute(
      id     = district_id,
      name   = district_name_clean,
      county = county,
      type   = district_type,
      enr25  = as.integer(enr25)
    )

  # 2. School metadata across the 10-year panel (unique by district_id + school_id)
  school_meta <- panel |>
    arrange(fall_year) |>
    group_by(district_id, school_id) |>
    summarise(
      n      = last(school_name_clean),
      lv     = last(school_level),
      lvs    = last(school_level_simple),
      sp     = { x <- na.omit(grade_span); if (length(x)) last(x) else "N/A" },
      st     = last(school_type),
      ch     = as.integer(any(is_charter, na.rm = TRUE)),
      vi     = as.integer(any(is_virtual, na.rm = TRUE)),
      pr     = as.integer(any(is_non_building, na.rm = TRUE)),
      note25 = {
        n25 <- enrollment_status_note[school_year == "2025-26"]
        if (length(n25) && !is.na(n25[1])) n25[1] else last(na.omit(enrollment_status_note))
      },
      .groups = "drop"
    ) |>
    mutate(
      key    = paste0(district_id, "::", school_id),
      note25 = ifelse(is.na(note25), "Inactive", note25)
    )

  # Split yearly rows by school key
  panel_keyed <- panel |>
    mutate(key = paste0(district_id, "::", school_id))

  grade_cols <- c("grade_k", sprintf("grade_%02d", 1:12))
  race_cols  <- c("n_white", "n_hispanic", "n_multiracial", "n_asian", "n_black", "n_aian", "n_nhpi")

  extract_vec <- function(df_sub, yr, cols) {
    r <- df_sub[df_sub$school_year == yr, cols, drop = FALSE]
    if (nrow(r) == 0) return(NULL)
    v <- as.integer(round(as.numeric(r[1, ])))
    if (all(is.na(v))) return(NULL)
    v[is.na(v)] <- 0L
    if (sum(v) == 0L) return(NULL)
    v
  }

  by_key <- split(panel_keyed, panel_keyed$key)

  schools_list <- vector("list", nrow(school_meta))
  for (i in seq_len(nrow(school_meta))) {
    k <- school_meta$key[i]
    sub <- by_key[[k]]
    sub_act <- sub[!is.na(sub$total_enrollment), , drop = FALSE]

    yr_mat <- if (nrow(sub_act) > 0) {
      sub_act <- sub_act[order(sub_act$y_idx), , drop = FALSE]
      m <- cbind(
        as.integer(sub_act$y_idx),
        as.integer(coalesce(sub_act$total_enrollment, 0)),
        as.integer(coalesce(sub_act$enrollment_k_05, 0)),
        as.integer(coalesce(sub_act$enrollment_06_08, 0)),
        as.integer(coalesce(sub_act$enrollment_09_12, 0)),
        as.integer(coalesce(sub_act$grade_k, 0)),
        as.integer(coalesce(sub_act$grade_12, 0))
      )
      unname(lapply(seq_len(nrow(m)), function(r) as.integer(m[r, ])))
    } else {
      list()
    }

    rec <- list(
      d      = school_meta$district_id[i],
      s      = school_meta$school_id[i],
      n      = school_meta$n[i],
      lv     = school_meta$lv[i],
      lvs    = school_meta$lvs[i],
      sp     = school_meta$sp[i],
      st     = school_meta$st[i],
      ch     = school_meta$ch[i],
      vi     = school_meta$vi[i],
      pr     = school_meta$pr[i],
      note25 = school_meta$note25[i],
      yr     = yr_mat
    )
    g16 <- extract_vec(sub, "2016-17", grade_cols)
    g19 <- extract_vec(sub, "2019-20", grade_cols)
    g25 <- extract_vec(sub, "2025-26", grade_cols)
    r25 <- extract_vec(sub, "2025-26", race_cols)
    if (!is.null(g16)) rec$g16 <- g16
    if (!is.null(g19)) rec$g19 <- g19
    if (!is.null(g25)) rec$g25 <- g25
    if (!is.null(r25)) rec$r25 <- r25

    schools_list[[i]] <- rec
  }

  # 3. Official 10-Year Closures & Mergers Log
  closures_df <- panel |>
    filter(
      str_detect(str_to_lower(enrollment_status_note), "closed|merg|convert|tuition") |
        str_detect(str_to_lower(prior_year_status_note), "closed|merg")
    ) |>
    transmute(
      yr     = school_year,
      county = county,
      dist   = district_name_clean,
      school = school_name_clean,
      level  = school_level,
      prior  = as.integer(prior_year_total_enrollment),
      note   = if_else(
        enrollment_status_note != "Reported",
        enrollment_status_note,
        prior_year_status_note
      )
    ) |>
    arrange(desc(yr), county, dist, school)

  # 4. Headline statewide numbers (brick-and-mortar default scope & all-schools official)
  sw_all_19 <- sum(panel$total_enrollment[panel$school_year == "2019-20"], na.rm = TRUE)
  sw_all_25 <- sum(panel$total_enrollment[panel$school_year == "2025-26"], na.rm = TRUE)

  bundle <- list(
    years     = years,
    raceLabels = c(
      "White", "Hispanic / Latino", "Multi-Racial", "Asian",
      "Black / African American", "AI / AN", "NH / PI"
    ),
    headline  = list(
      all_19 = as.integer(sw_all_19),
      all_25 = as.integer(sw_all_25),
      all_diff = as.integer(sw_all_25 - sw_all_19)
    ),
    districts = districts_df,
    schools   = schools_list,
    closures  = closures_df
  )

  json_txt <- toJSON(bundle, auto_unbox = TRUE, na = "null")
  writeLines(paste0("window.ODE_DATA = ", json_txt, ";"), out_js, useBytes = TRUE)
  invisible(list(
    out_js     = out_js,
    size_kb    = round(file.info(out_js)$size / 1024, 1),
    n_schools  = length(schools_list),
    n_closures = nrow(closures_df),
    headline   = bundle$headline
  ))
}
