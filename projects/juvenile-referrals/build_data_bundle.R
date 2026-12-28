# build_data_bundle.R
# Pre-computes a compact, self-contained browser data bundle (referrals_bundle.js)
# from data/oregon-juvenile-referrals/oregon-juvenile-referrals.csv and oregon_youth_pop_10_17.csv so the Oregon Juvenile
# Referrals dashboard runs instantaneously in the browser with zero R server.

build_referrals_bundle <- function(
  ref_csv = "../../data/oregon-juvenile-referrals/oregon-juvenile-referrals.csv",
  pop_csv = "oregon_youth_pop_10_17.csv",
  out_js  = "referrals_bundle.js"
) {
  suppressPackageStartupMessages({
    library(dplyr)
    library(tidyr)
    library(readr)
    library(jsonlite)
  })

  ref <- read_csv(ref_csv, show_col_types = FALSE)
  if ("county_name" %in% names(ref) && !"county" %in% names(ref)) {
    ref <- rename(ref, county = county_name)
  }
  pop <- read_csv(pop_csv, show_col_types = FALSE)

  years <- sort(unique(ref$year))
  counties <- sort(unique(pop$county))
  geo_order <- c("Statewide", counties)

  # Build Statewide rows by summing all 36 counties
  ref_sw <- ref |>
    group_by(year, offense_group, severity_class, crime_category, offense,
             demographic_group, demographic_value) |>
    summarise(referrals = sum(referrals, na.rm = TRUE), .groups = "drop") |>
    mutate(county = "Statewide")

  ref_all <- bind_rows(ref, ref_sw)

  pop_sw <- pop |>
    group_by(year, demographic_group, demographic_value) |>
    summarise(youth_pop_10_17 = round(sum(youth_pop_10_17, na.rm = TRUE), 1), .groups = "drop") |>
    mutate(county = "Statewide")

  pop_all <- bind_rows(pop, pop_sw)

  # Helper: exact totals use Gender rows (since Gender sums == Total on every row)
  ref_g <- ref_all |> filter(demographic_group == "Gender")
  ref_r <- ref_all |> filter(demographic_group == "Race/Ethnicity")
  ref_a <- ref_all |> filter(demographic_group == "Age at Referral")

  # 1. Yearly summary by geography & severity_class
  sev_levels <- c("Felony", "Misdemeanor", "Violation", "Dependency Status", "Not Applicable")

  sev_summary <- ref_g |>
    group_by(county, year, severity_class) |>
    summarise(n = sum(referrals, na.rm = TRUE), .groups = "drop") |>
    complete(county = geo_order, year = years, severity_class = sev_levels, fill = list(n = 0L)) |>
    pivot_wider(names_from = severity_class, values_from = n, values_fill = 0L) |>
    mutate(
      criminal = Felony + Misdemeanor,
      all      = Felony + Misdemeanor + Violation + `Dependency Status` + `Not Applicable`
    ) |>
    left_join(
      pop_all |>
        filter(demographic_group == "Total") |>
        select(county, year, pop = youth_pop_10_17),
      by = c("county", "year")
    ) |>
    arrange(match(county, geo_order), year)

  # 2. Top leaf offenses by county, year, scope (All vs Criminal)
  off_by_geo <- ref_g |>
    group_by(county, year, offense_group, severity_class, crime_category, offense) |>
    summarise(n = sum(referrals, na.rm = TRUE), .groups = "drop") |>
    filter(n > 0) |>
    arrange(match(county, geo_order), year, desc(n), offense)

  # 3. Race/Ethnicity breakdown by county, year, scope (all, criminal, felony, misdemeanor, violation, dep)
  race_levels <- c("White", "Hispanic", "African American", "Native American", "Asian", "Other/Unknown")

  race_by_scope <- function(df_sub, scope_name) {
    df_sub |>
      group_by(county, year, demographic_value) |>
      summarise(n = sum(referrals, na.rm = TRUE), .groups = "drop") |>
      complete(county = geo_order, year = years, demographic_value = race_levels, fill = list(n = 0L)) |>
      mutate(scope = scope_name)
  }

  race_counts <- bind_rows(
    race_by_scope(ref_r, "all"),
    race_by_scope(ref_r |> filter(offense_group == "Criminal"), "criminal"),
    race_by_scope(ref_r |> filter(severity_class == "Felony"), "felony"),
    race_by_scope(ref_r |> filter(severity_class == "Misdemeanor"), "misdemeanor"),
    race_by_scope(ref_r |> filter(severity_class == "Violation"), "violation"),
    race_by_scope(ref_r |> filter(severity_class == "Dependency Status"), "dependency")
  ) |>
    left_join(
      pop_all |>
        filter(demographic_group == "Race/Ethnicity") |>
        select(county, year, demographic_value, pop = youth_pop_10_17),
      by = c("county", "year", "demographic_value")
    ) |>
    arrange(match(county, geo_order), year, scope, match(demographic_value, race_levels))

  # 4. Gender breakdown by county, year, scope (all, criminal)
  gen_levels <- c("Female", "Male", "Other/Unknown")

  gen_counts <- bind_rows(
    ref_g |>
      group_by(county, year, demographic_value) |>
      summarise(n = sum(referrals, na.rm = TRUE), .groups = "drop") |>
      complete(county = geo_order, year = years, demographic_value = gen_levels, fill = list(n = 0L)) |>
      mutate(scope = "all"),
    ref_g |>
      filter(offense_group == "Criminal") |>
      group_by(county, year, demographic_value) |>
      summarise(n = sum(referrals, na.rm = TRUE), .groups = "drop") |>
      complete(county = geo_order, year = years, demographic_value = gen_levels, fill = list(n = 0L)) |>
      mutate(scope = "criminal")
  ) |>
    left_join(
      pop_all |>
        filter(demographic_group == "Gender") |>
        select(county, year, demographic_value, pop = youth_pop_10_17),
      by = c("county", "year", "demographic_value")
    ) |>
    arrange(match(county, geo_order), year, scope, match(demographic_value, gen_levels))

  # 5. Age breakdown by county, year, scope (all, criminal)
  age_levels <- c("12 and Under", "13-15", "16 and Older")

  age_counts <- bind_rows(
    ref_a |>
      group_by(county, year, demographic_value) |>
      summarise(n = sum(referrals, na.rm = TRUE), .groups = "drop") |>
      complete(county = geo_order, year = years, demographic_value = age_levels, fill = list(n = 0L)) |>
      mutate(scope = "all"),
    ref_a |>
      filter(offense_group == "Criminal") |>
      group_by(county, year, demographic_value) |>
      summarise(n = sum(referrals, na.rm = TRUE), .groups = "drop") |>
      complete(county = geo_order, year = years, demographic_value = age_levels, fill = list(n = 0L)) |>
      mutate(scope = "criminal")
  ) |>
    arrange(match(county, geo_order), year, scope, match(demographic_value, age_levels))

  # Pack into a compact nested object keyed by county
  geo_data <- setNames(vector("list", length(geo_order)), geo_order)

  for (g in geo_order) {
    s_sub <- sev_summary |> filter(county == g) |> arrange(year)
    o_sub <- off_by_geo  |> filter(county == g)
    r_sub <- race_counts |> filter(county == g)
    g_sub <- gen_counts  |> filter(county == g)
    a_sub <- age_counts  |> filter(county == g)

    yr_list <- setNames(vector("list", length(years)), as.character(years))
    for (yr in years) {
      yr_k <- as.character(yr)
      sr <- s_sub |> filter(year == yr)
      or_df <- o_sub |> filter(year == yr)
      rr_df <- r_sub |> filter(year == yr)
      gr_df <- g_sub |> filter(year == yr)
      ar_df <- a_sub |> filter(year == yr)

      # Race by scope as compact list
      race_obj <- list()
      for (sc in c("all", "criminal", "felony", "misdemeanor", "violation", "dependency")) {
        sc_df <- rr_df |> filter(scope == sc)
        race_obj[[sc]] <- lapply(seq_len(nrow(sc_df)), function(i) {
          list(
            g = sc_df$demographic_value[i],
            n = as.integer(sc_df$n[i]),
            p = if (is.na(sc_df$pop[i])) NULL else round(sc_df$pop[i], 1)
          )
        })
      }

      gen_obj <- list()
      for (sc in c("all", "criminal")) {
        sc_df <- gr_df |> filter(scope == sc)
        gen_obj[[sc]] <- lapply(seq_len(nrow(sc_df)), function(i) {
          list(
            g = sc_df$demographic_value[i],
            n = as.integer(sc_df$n[i]),
            p = if (is.na(sc_df$pop[i])) NULL else round(sc_df$pop[i], 1)
          )
        })
      }

      age_obj <- list()
      for (sc in c("all", "criminal")) {
        sc_df <- ar_df |> filter(scope == sc)
        age_obj[[sc]] <- lapply(seq_len(nrow(sc_df)), function(i) {
          list(
            g = sc_df$demographic_value[i],
            n = as.integer(sc_df$n[i])
          )
        })
      }

      off_list <- if (nrow(or_df) > 0) {
        lapply(seq_len(nrow(or_df)), function(i) {
          list(
            og = or_df$offense_group[i],
            sc = or_df$severity_class[i],
            cc = or_df$crime_category[i],
            of = or_df$offense[i],
            n  = as.integer(or_df$n[i])
          )
        })
      } else {
        list()
      }

      yr_list[[yr_k]] <- list(
        pop  = as.integer(round(sr$pop[1])),
        all  = as.integer(sr$all[1]),
        crim = as.integer(sr$criminal[1]),
        fel  = as.integer(sr$Felony[1]),
        misd = as.integer(sr$Misdemeanor[1]),
        vio  = as.integer(sr$Violation[1]),
        dep  = as.integer(sr$`Dependency Status`[1]),
        na   = as.integer(sr$`Not Applicable`[1]),
        off  = off_list,
        race = race_obj,
        gen  = gen_obj,
        age  = age_obj
      )
    }

    geo_data[[g]] <- yr_list
  }

  bundle <- list(
    years    = as.integer(years),
    counties = counties,
    geos     = geo_order,
    data     = geo_data
  )

  json_txt <- toJSON(bundle, auto_unbox = TRUE, null = "null")
  writeLines(paste0("window.JJIS_DATA = ", json_txt, ";"), out_js)
  message("Wrote ", out_js, " (", round(file.info(out_js)$size / 1024, 1), " KB)")
}

# Allow running directly via Rscript
if (sys.nframe() == 0) {
  build_referrals_bundle(
    ref_csv = "data/oregon-juvenile-referrals/oregon-juvenile-referrals.csv",
    pop_csv = "projects/juvenile-referrals/oregon_youth_pop_10_17.csv",
    out_js  = "projects/juvenile-referrals/referrals_bundle.js"
  )
}
