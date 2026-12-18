# ---------------------------------------------------------------------------
# data_prep.R — Master Reproducible Pipeline for Oregon's Child Care Landscape
#
# Run from repository root OR from projects/oregon-child-care/:
#   Rscript projects/oregon-child-care/data_prep.R
# ---------------------------------------------------------------------------

suppressPackageStartupMessages({
  library(tidyverse)
  library(httr2)
  library(jsonlite)
  library(readxl)
  library(pdftools)
  library(scales)
})

proj_dir <- if (file.exists("scripts/01_county_spine.R")) {
  "."
} else if (file.exists("projects/oregon-child-care/scripts/01_county_spine.R")) {
  "projects/oregon-child-care"
} else {
  stop("Run data_prep.R from repo root or projects/oregon-child-care/")
}

source(file.path(proj_dir, "scripts", "01_county_spine.R"))
source(file.path(proj_dir, "scripts", "02_fetch_census_acs.R"))
source(file.path(proj_dir, "scripts", "03_fetch_occrp_supply_prices.R"))
source(file.path(proj_dir, "scripts", "04_ingest_delc_programs.R"))
source(file.path(proj_dir, "scripts", "05_build_analytic_tables.R"))

raw_dir    <- file.path(proj_dir, "raw")
manual_dir <- file.path(raw_dir, "delc_manual")
data_dir   <- file.path(proj_dir, "data")

spine      <- build_oregon_county_spine(raw_dir = raw_dir)
acs_list   <- fetch_oregon_acs_2024(raw_dir = raw_dir)
occrp_list <- fetch_occrp_2024_data(raw_dir = raw_dir)
delc_df    <- ingest_delc_programs(spine = spine, manual_dir = manual_dir)

build_and_export_tables(
  spine      = spine,
  acs_list   = acs_list,
  occrp_list = occrp_list,
  delc_df    = delc_df,
  out_dir    = data_dir
)
