# ---------------------------------------------------------------------------
# 01_county_spine.R — 36-County Oregon FIPS Spine, 16 Early Learning Hubs,
#                     and OMB Bulletin No. 23-01 Peer Tiers
# ---------------------------------------------------------------------------

build_oregon_county_spine <- function(raw_dir = "raw") {
  dir.create(raw_dir, recursive = TRUE, showWarnings = FALSE)

  # Official 36-county FIPS spine & Oregon DELC 16 Early Learning Hubs
  spine_base <- tibble::tribble(
    ~fips,   ~county,      ~early_learning_hub,
    "41001", "Baker",      "Eastern Oregon Early Learning Hub",
    "41003", "Benton",     "Early Learning Hub of Linn, Benton & Lincoln Counties",
    "41005", "Clackamas",  "Clackamas Early Learning Hub",
    "41007", "Clatsop",    "Northwest Regional Early Learning Hub",
    "41009", "Columbia",   "Northwest Regional Early Learning Hub",
    "41011", "Coos",       "South Coast Regional Early Learning Hub",
    "41013", "Crook",      "Early Learning Hub of Central Oregon",
    "41015", "Curry",      "South Coast Regional Early Learning Hub",
    "41017", "Deschutes",  "Early Learning Hub of Central Oregon",
    "41019", "Douglas",    "South-Central Oregon Early Learning Hub",
    "41021", "Gilliam",    "Four Rivers Early Learning Hub",
    "41023", "Grant",      "Frontier Early Learning Hub",
    "41025", "Harney",     "Frontier Early Learning Hub",
    "41027", "Hood River", "Four Rivers Early Learning Hub",
    "41029", "Jackson",    "Southern Oregon Early Learning Hub",
    "41031", "Jefferson",  "Early Learning Hub of Central Oregon",
    "41033", "Josephine",  "Southern Oregon Early Learning Hub",
    "41035", "Klamath",    "South-Central Oregon Early Learning Hub",
    "41037", "Lake",       "South-Central Oregon Early Learning Hub",
    "41039", "Lane",       "Lane Early Learning Alliance",
    "41041", "Lincoln",    "Early Learning Hub of Linn, Benton & Lincoln Counties",
    "41043", "Linn",       "Early Learning Hub of Linn, Benton & Lincoln Counties",
    "41045", "Malheur",    "Eastern Oregon Early Learning Hub",
    "41047", "Marion",     "Marion & Polk Early Learning Hub",
    "41049", "Morrow",     "Blue Mountain Early Learning Hub",
    "41051", "Multnomah",  "Early Learning Multnomah",
    "41053", "Polk",       "Marion & Polk Early Learning Hub",
    "41055", "Sherman",    "Four Rivers Early Learning Hub",
    "41057", "Tillamook",  "Northwest Regional Early Learning Hub",
    "41059", "Umatilla",   "Blue Mountain Early Learning Hub",
    "41061", "Union",      "Blue Mountain Early Learning Hub",
    "41063", "Wallowa",    "Eastern Oregon Early Learning Hub",
    "41065", "Wasco",      "Four Rivers Early Learning Hub",
    "41067", "Washington", "Early Learning Washington County",
    "41069", "Wheeler",    "Four Rivers Early Learning Hub",
    "41071", "Yamhill",    "Yamhill Early Learning Hub"
  )

  # OMB Bulletin No. 23-01 (July 2023) CBSA Delineation File
  omb_url  <- "https://www2.census.gov/programs-surveys/metro-micro/geographies/reference-files/2023/delineation-files/list1_2023.xlsx"
  omb_path <- file.path(raw_dir, "list1_2023.xlsx")
  if (!file.exists(omb_path)) {
    message("Downloading OMB Bulletin No. 23-01 delineation file...")
    download.file(omb_url, omb_path, mode = "wb", quiet = TRUE)
  }

  omb_or <- readxl::read_excel(omb_path, skip = 2) |>
    dplyr::filter(.data[["State Name"]] == "Oregon") |>
    dplyr::transmute(
      fips = paste0(
        stringr::str_pad(.data[["FIPS State Code"]], 2, pad = "0"),
        stringr::str_pad(.data[["FIPS County Code"]], 3, pad = "0")
      ),
      cbsa_code  = as.character(.data[["CBSA Code"]]),
      cbsa_title = as.character(.data[["CBSA Title"]]),
      cbsa_type  = as.character(.data[["Metropolitan/Micropolitan Statistical Area"]])
    ) |>
    dplyr::distinct(fips, .keep_all = TRUE)

  spine <- spine_base |>
    dplyr::left_join(omb_or, by = "fips") |>
    dplyr::mutate(
      cbsa_title = dplyr::coalesce(cbsa_title, "Noncore (Outside CBSA)"),
      peer_tier = dplyr::case_when(
        cbsa_type == "Metropolitan Statistical Area" ~ "Urban (Metropolitan)",
        cbsa_type == "Micropolitan Statistical Area" ~ "Micropolitan",
        TRUE ~ "Rural-Frontier"
      ),
      peer_tier = factor(
        peer_tier,
        levels = c("Urban (Metropolitan)", "Micropolitan", "Rural-Frontier")
      )
    ) |>
    dplyr::arrange(county)

  stopifnot(
    nrow(spine) == 36L,
    dplyr::n_distinct(spine$fips) == 36L,
    dplyr::n_distinct(spine$early_learning_hub) == 16L,
    sum(spine$peer_tier == "Urban (Metropolitan)") == 15L,
    sum(spine$peer_tier == "Micropolitan") == 13L,
    sum(spine$peer_tier == "Rural-Frontier") == 8L
  )

  message("County spine verified: 36 counties, 16 Early Learning Hubs, 15 Urban / 13 Micropolitan / 8 Rural-Frontier.")
  spine
}
