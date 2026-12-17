# ==============================================================================
# Oregon Juvenile Referrals (OYA JJIS) — Data Preparation Script
# Source: https://www.oregon.gov/oya/jjis/pages/reports.aspx
#         "Youth and Referrals" annual PDF reports (Referrals section only)
#
# Note on PDF parsing:
#   Windows Application Control blocked the compiled DLL in qpdf/pdftools,
#   so this script includes a lightweight pure-R PDF text-coordinate reader
#   using base R's built-in memDecompress() (zero external binaries/DLLs).
# ==============================================================================

library(tidyverse)

# --- Configuration ------------------------------------------------------------
YEARS <- c(2023, 2024, 2025)

PROJECT_DIR <- "projects/juvenile-referrals"
RAW_DIR     <- file.path(PROJECT_DIR, "raw")
OUT_CSV     <- file.path("data", "oregon-juvenile-referrals", "oregon-juvenile-referrals.csv")

BASE_URL    <- "https://www.oregon.gov/oya/jjis/Reports"

OREGON_COUNTIES <- tibble(
  file_slug = c(
    "Baker", "Benton", "Clackamas", "Clatsop", "Columbia", "Coos", "Crook",
    "Curry", "Deschutes", "Douglas", "Gilliam", "Grant", "Harney", "HoodRiver",
    "Jackson", "Jefferson", "Josephine", "Klamath", "Lake", "Lane", "Lincoln",
    "Linn", "Malheur", "Marion", "Morrow", "Multnomah", "Polk", "Sherman",
    "Tillamook", "Umatilla", "Union", "Wallowa", "Wasco", "Washington",
    "Wheeler", "Yamhill"
  ),
  county = c(
    "Baker", "Benton", "Clackamas", "Clatsop", "Columbia", "Coos", "Crook",
    "Curry", "Deschutes", "Douglas", "Gilliam", "Grant", "Harney", "Hood River",
    "Jackson", "Jefferson", "Josephine", "Klamath", "Lake", "Lane", "Lincoln",
    "Linn", "Malheur", "Marion", "Morrow", "Multnomah", "Polk", "Sherman",
    "Tillamook", "Umatilla", "Union", "Wallowa", "Wasco", "Washington",
    "Wheeler", "Yamhill"
  ),
  fips = sprintf("41%03d", seq(1, 71, by = 2))
)

# ==============================================================================
# 1. Pure-R PDF Text-Coordinate Extractor (for SSRS-generated JJIS tables)
# ==============================================================================

# Convert raw bytes to a 1-byte-per-char string safe for useBytes = TRUE regexes
raw_to_bytes_str <- function(raw_bytes) {
  safe <- raw_bytes
  safe[safe == as.raw(0x00)] <- as.raw(0x01)
  s <- rawToChar(safe)
  Encoding(s) <- "bytes"
  s
}

# Convert raw bytes to ASCII-safe string (non-ASCII replaced with space) for stringr
raw_to_ascii_head <- function(raw_bytes, max_len = 800L) {
  slice <- raw_bytes[seq_len(min(length(raw_bytes), max_len))]
  slice[slice == as.raw(0x00) | slice > as.raw(0x7F)] <- as.raw(0x20)
  rawToChar(slice)
}

# Decompress a FlateDecode stream from a raw PDF object slice
decompress_pdf_stream <- function(obj_raw) {
  txt <- raw_to_bytes_str(obj_raw)

  m_start <- regexpr("stream(\r\n|\n)", txt, perl = TRUE, useBytes = TRUE)
  if (m_start == -1L) return(NULL)
  s_pos <- as.integer(m_start) + attr(m_start, "match.length")

  m_end <- regexpr("(\r\n|\n)?endstream", txt, perl = TRUE, useBytes = TRUE)
  if (m_end == -1L) return(NULL)
  e_pos <- as.integer(m_end) - 1L
  if (e_pos < s_pos) return(NULL)

  stream_bytes <- obj_raw[s_pos:e_pos]
  tryCatch(
    memDecompress(stream_bytes, type = "gzip"),
    error = function(e) {
      tryCatch(
        memDecompress(stream_bytes[seq_len(length(stream_bytes) - 1L)], type = "gzip"),
        error = function(e2) NULL
      )
    }
  )
}

# Parse all PDF objects (including PDF 1.5+ compressed /ObjStm object streams)
parse_pdf_objects <- function(pdf_path) {
  raw_bytes <- readBin(pdf_path, what = "raw", n = file.info(pdf_path)$size)
  txt <- raw_to_bytes_str(raw_bytes)

  # Match top-level `<num> <gen> obj ... endobj`
  matches <- gregexpr("(?s)(?:^|[\r\n])(\\d+)\\s+\\d+\\s+obj\\b(.*?)endobj", txt, perl = TRUE, useBytes = TRUE)[[1]]
  starts <- as.integer(matches)
  cap_starts <- attr(matches, "capture.start")
  cap_lens   <- attr(matches, "capture.length")

  objs <- new.env(hash = TRUE, parent = emptyenv())
  objstm_keys <- character(0)

  for (i in seq_along(starts)) {
    if (starts[i] == -1L) next
    num_str <- rawToChar(raw_bytes[cap_starts[i, 1]:(cap_starts[i, 1] + cap_lens[i, 1] - 1L)])
    body_start <- cap_starts[i, 2]
    body_end   <- body_start + cap_lens[i, 2] - 1L
    body_raw   <- raw_bytes[body_start:body_end]
    objs[[num_str]] <- body_raw

    body_head <- raw_to_ascii_head(body_raw, 400L)
    if (grepl("/ObjStm\\b", body_head)) {
      objstm_keys <- c(objstm_keys, num_str)
    }
  }

  # Unpack compressed /ObjStm streams
  for (k in objstm_keys) {
    v <- objs[[k]]
    head_txt <- raw_to_ascii_head(v, 500L)
    n_m <- regmatches(head_txt, regexec("/N\\s+(\\d+)", head_txt))[[1]]
    f_m <- regmatches(head_txt, regexec("/First\\s+(\\d+)", head_txt))[[1]]
    if (length(n_m) < 2 || length(f_m) < 2) next
    n_objs <- as.integer(n_m[2])
    first_off <- as.integer(f_m[2])

    dec <- decompress_pdf_stream(v)
    if (is.null(dec)) next
    hdr_txt <- rawToChar(dec[seq_len(first_off)])
    nums <- as.integer(strsplit(trimws(hdr_txt), "\\s+")[[1]])
    if (length(nums) < 2 * n_objs) next

    body <- dec[(first_off + 1L):length(dec)]
    for (j in seq_len(n_objs)) {
      onum <- as.character(nums[2L * j - 1L])
      off1 <- nums[2L * j] + 1L
      off2 <- if (j < n_objs) nums[2L * (j + 1L)] else length(body)
      if (off1 <= off2 && off2 <= length(body)) {
        objs[[onum]] <- body[off1:off2]
      }
    }
  }

  objs
}

# Parse a ToUnicode CMap stream into a named vector: hex_cid -> UTF-8 char
parse_tounicode_cmap <- function(cmap_txt) {
  map <- character(0)

  # beginbfchar ... endbfchar
  bfchar_blocks <- str_extract_all(cmap_txt, "(?s)beginbfchar(.*?)endbfchar")[[1]]
  for (blk in bfchar_blocks) {
    pairs <- str_match_all(blk, "<([0-9A-Fa-f]+)>\\s*<([0-9A-Fa-f]+)>")[[1]]
    if (nrow(pairs) > 0) {
      keys <- toupper(pairs[, 2])
      vals <- map_chr(pairs[, 3], function(h) {
        # Decode 4-hex-digit UTF-16BE code units
        chunks <- str_extract_all(h, ".{4}")[[1]]
        intToUtf8(strtoi(chunks, base = 16L))
      })
      names(vals) <- keys
      map <- c(map, vals)
    }
  }

  # beginbfrange ... endbfrange
  bfrange_blocks <- str_extract_all(cmap_txt, "(?s)beginbfrange(.*?)endbfrange")[[1]]
  for (blk in bfrange_blocks) {
    rows <- str_match_all(blk, "<([0-9A-Fa-f]+)>\\s*<([0-9A-Fa-f]+)>\\s*<([0-9A-Fa-f]+)>")[[1]]
    if (nrow(rows) > 0) {
      for (r in seq_len(nrow(rows))) {
        s_cid <- strtoi(rows[r, 2], base = 16L)
        e_cid <- strtoi(rows[r, 3], base = 16L)
        u_start <- strtoi(rows[r, 4], base = 16L)
        w <- nchar(rows[r, 2])
        cids <- seq(s_cid, e_cid)
        keys <- sprintf(paste0("%0", w, "X"), cids)
        vals <- map_chr(seq_along(cids) - 1L, \(k) intToUtf8(u_start + k))
        names(vals) <- keys
        map <- c(map, vals)
      }
    }
  }

  map
}

# Decode a <HEX> string using a 2-byte CID ToUnicode map
decode_hex_cid <- function(hex_str, cmap) {
  hex_str <- toupper(gsub("\\s+", "", hex_str))
  if (nchar(hex_str) == 0 || nchar(hex_str) %% 4 != 0) return("")
  n_chars <- nchar(hex_str) / 4L
  cids <- substring(hex_str, seq(1L, by = 4L, length.out = n_chars), seq(4L, by = 4L, length.out = n_chars))
  decoded <- unname(cmap[cids])
  decoded[is.na(decoded)] <- ""
  paste0(decoded, collapse = "")
}

# Traverse the PDF page tree in document order and return page object numbers
get_ordered_pages <- function(objs) {
  # Find root Pages object (Type /Pages with no /Parent)
  all_keys <- ls(objs)
  obj_texts <- set_names(
    map_chr(all_keys, \(k) raw_to_ascii_head(objs[[k]], 800L)),
    all_keys
  )

  # Find Catalog -> /Pages ref
  cat_key <- names(obj_texts)[grepl("/Type\\s*/Catalog\\b", obj_texts)][1]
  pages_root <- str_match(obj_texts[[cat_key]], "/Pages\\s+(\\d+)\\s+0\\s+R")[, 2]

  walk_pages <- function(node_id) {
    txt <- obj_texts[[node_id]]
    if (grepl("/Type\\s*/Page\\b", txt) && !grepl("/Type\\s*/Pages\\b", txt)) {
      return(node_id)
    }
    kids_m <- str_match(txt, "(?s)/Kids\\s*\\[(.*?)\\]")[, 2]
    if (is.na(kids_m)) return(character(0))
    refs <- str_match_all(kids_m, "(\\d+)\\s+0\\s+R")[[1]][, 2]
    unlist(map(refs, walk_pages), use.names = FALSE)
  }

  walk_pages(pages_root)
}

# Extract all text items (page, x, y, font, is_bold, text) from landscape data pages
extract_landscape_pages <- function(pdf_path) {
  objs <- parse_pdf_objects(pdf_path)
  page_ids <- get_ordered_pages(objs)

  # Cache font info (is_bold + ToUnicode cmap)
  font_cache <- new.env(hash = TRUE, parent = emptyenv())
  get_font_info <- function(font_obj_id) {
    if (exists(font_obj_id, envir = font_cache, inherits = FALSE)) {
      return(font_cache[[font_obj_id]])
    }
    f_raw <- objs[[font_obj_id]]
    f_txt <- raw_to_ascii_head(f_raw, length(f_raw))
    is_bold <- grepl("Bold", f_txt, ignore.case = TRUE)
    tu_ref <- str_match(f_txt, "/ToUnicode\\s+(\\d+)\\s+0\\s+R")[, 2]
    cmap <- character(0)
    if (!is.na(tu_ref) && exists(tu_ref, envir = objs, inherits = FALSE)) {
      dec <- decompress_pdf_stream(objs[[tu_ref]])
      if (!is.null(dec)) {
        cmap <- parse_tounicode_cmap(rawToChar(dec))
      }
    }
    info <- list(is_bold = is_bold, cmap = cmap)
    font_cache[[font_obj_id]] <- info
    info
  }

  out_list <- list()

  for (p_idx in seq_along(page_ids)) {
    pid <- page_ids[p_idx]
    p_raw <- objs[[pid]]
    p_txt <- raw_to_ascii_head(p_raw, length(p_raw))

    # Only landscape data table pages (MediaBox [0 0 792 612])
    mb <- str_match(p_txt, "/MediaBox\\s*\\[\\s*([0-9.-]+)\\s+([0-9.-]+)\\s+([0-9.-]+)\\s+([0-9.-]+)\\s*\\]")
    if (is.na(mb[1, 1])) next
    width <- as.numeric(mb[1, 4]) - as.numeric(mb[1, 2])
    height <- as.numeric(mb[1, 5]) - as.numeric(mb[1, 3])
    if (width <= height) next

    # Map /Font entries on this page
    font_dict <- str_match(p_txt, "(?s)/Font\\s*<<(.*?)>>")[, 2]
    if (is.na(font_dict)) next
    f_pairs <- str_match_all(font_dict, "/([A-Za-z0-9_]+)\\s+(\\d+)\\s+0\\s+R")[[1]]
    page_fonts <- set_names(as.list(f_pairs[, 3]), f_pairs[, 2])

    # Get content stream(s)
    c_ref <- str_match(p_txt, "/Contents\\s+(\\d+)\\s+0\\s+R")[, 2]
    if (is.na(c_ref)) next
    dec <- decompress_pdf_stream(objs[[c_ref]])
    if (is.null(dec)) next
    stream_txt <- rawToChar(dec)

    # Extract each BT ... ET block sequentially, carrying forward current font/size
    # (in PDF graphics state, Tf persists across BT..ET blocks until changed)
    bt_blocks <- str_extract_all(stream_txt, "(?s)BT\\b(.*?)\\bET")[[1]]
    if (length(bt_blocks) == 0) next

    cur_f_name <- NA_character_
    cur_f_size <- NA_real_
    rows <- list()

    for (blk in bt_blocks) {
      lines <- strsplit(blk, "\r?\n")[[1]]
      cur_x <- 0
      cur_y <- 0
      for (ln in lines) {
        tf <- str_match(ln, "/([A-Za-z0-9_]+)\\s+([0-9.]+)\\s+Tf")
        if (!is.na(tf[1, 1])) {
          cur_f_name <- tf[1, 2]
          cur_f_size <- as.numeric(tf[1, 3])
        }
        td <- str_match(ln, "^\\s*([0-9.-]+)\\s+([0-9.-]+)\\s+Td\\s*$")
        if (!is.na(td[1, 1])) {
          cur_x <- cur_x + as.numeric(td[1, 2])
          cur_y <- cur_y + as.numeric(td[1, 3])
          next
        }
        tm <- str_match(ln, "^\\s*[0-9.-]+\\s+[0-9.-]+\\s+[0-9.-]+\\s+[0-9.-]+\\s+([0-9.-]+)\\s+([0-9.-]+)\\s+Tm\\s*$")
        if (!is.na(tm[1, 1])) {
          cur_x <- as.numeric(tm[1, 2])
          cur_y <- as.numeric(tm[1, 3])
          next
        }
        tj <- str_match(ln, "<([0-9A-Fa-f]+)>\\s*Tj")
        if (!is.na(tj[1, 1]) && !is.na(cur_f_name) && cur_f_name %in% names(page_fonts)) {
          f_info <- get_font_info(page_fonts[[cur_f_name]])
          txt_val <- decode_hex_cid(tj[1, 2], f_info$cmap)
          if (nzchar(trimws(txt_val))) {
            rows[[length(rows) + 1L]] <- tibble(
              page = p_idx,
              x = cur_x,
              y = cur_y,
              font_size = cur_f_size,
              is_bold = f_info$is_bold,
              text = trimws(txt_val)
            )
          }
        }
      }
    }

    page_df <- bind_rows(rows)
    if (nrow(page_df) > 0) {
      out_list[[length(out_list) + 1L]] <- page_df
    }
  }

  bind_rows(out_list)
}

# ==============================================================================
# 2. JJIS Referrals Table Parser
# ==============================================================================

# Fixed column right-edge / center x-bounds for the 14 SSRS data columns
# (verified across Statewide, Multnomah, and Wheeler PDFs)
# Columns: Totals, pct, Female, Male, Gender_Other, Age_12U, Age_13_15, Age_16P,
#          African_American, Asian, Hispanic, Native_American, Race_Other, White
assign_column <- function(x, col_centers) {
  # Label column is left of the Totals column (x < 145)
  if (x < 145) return("label")
  idx <- which.min(abs(col_centers - x))
  names(col_centers)[idx]
}

parse_jjis_referrals_pdf <- function(pdf_path, county_name, year) {
  raw_df <- extract_landscape_pages(pdf_path)
  if (nrow(raw_df) == 0) {
    stop("No landscape data pages found in: ", pdf_path)
  }

  # Identify which landscape pages belong to the Referrals section vs Youth section
  page_meta <- raw_df |>
    group_by(page) |>
    summarise(
      has_ref_title   = any(grepl("Referrals Received", text, fixed = TRUE)),
      has_youth_title = any(grepl("Youth Count", text, fixed = TRUE)),
      has_total_ref   = any(text == "Total Referrals"),
      .groups = "drop"
    ) |>
    arrange(page)

  # Referrals pages may appear before OR after Unduplicated Youth Count depending on year
  # (2023 has Youth first, Referrals second; 2025 has Referrals first, Youth second).
  # Zero-referral counties omit the page title but still contain "Total Referrals".
  ref_pages <- page_meta |>
    filter((has_ref_title | has_total_ref) & !has_youth_title) |>
    pull(page)

  if (length(ref_pages) == 0) {
    stop("Could not locate any Referrals pages in: ", pdf_path)
  }

  ref_df <- raw_df |> filter(page %in% ref_pages)

  # Locate exact column x-positions from the first page's header row
  # Header words sit around y = 505..545 (or similar); Totals is the first header
  p1 <- ref_df |> filter(page == min(ref_pages))

  # Compute exact column centers from the header text positions on page 1
  # (or fall back to the standard SSRS coordinates if needed)
  hdr_tokens <- p1 |> filter(y >= 490, y <= 550)
  find_x <- function(pat, x_min = 140, x_max = 800, default_x) {
    hits <- hdr_tokens |> filter(grepl(pat, text), x >= x_min, x <= x_max)
    if (nrow(hits) == 0) return(default_x)
    mean(hits$x)
  }

  # Right-aligned numeric values sit ~10-25pt right of left-aligned header text,
  # so we calibrate column centers using the first numeric data row ("Total Referrals")
  # when available, or header centers otherwise.
  tot_ref_y <- p1 |> filter(text == "Total Referrals") |> pull(y) |> first()
  tot_row_nums <- if (!is.na(tot_ref_y)) {
    p1 |>
      filter(abs(y - tot_ref_y) <= 3, x >= 145) |>
      arrange(x)
  } else {
    tibble()
  }

  # Standard 14 numeric columns in order (note: Total Referrals row omits "% of Grand Total", so it has 13 numbers!)
  # Let's grab the first row that has a "%" value (14 numbers) to get exact x-centers of all 14 columns!
  pct_y <- p1 |> filter(grepl("%$", text), x >= 180, x <= 240) |> pull(y) |> first()

  if (!is.na(pct_y)) {
    sample_row <- p1 |>
      filter(abs(y - pct_y) <= 3, x >= 145) |>
      arrange(x)
    if (nrow(sample_row) != 14L) {
      stop("Expected 14 numeric columns on calibration row in ", pdf_path, ", found ", nrow(sample_row))
    }
    col_centers <- set_names(
      sample_row$x,
      c(
        "Total", "pct",
        "Gender__Female", "Gender__Male", "Gender__Other/Unknown",
        "Age at Referral__12 and Under", "Age at Referral__13-15", "Age at Referral__16 and Older",
        "Race/Ethnicity__African American", "Race/Ethnicity__Asian", "Race/Ethnicity__Hispanic",
        "Race/Ethnicity__Native American", "Race/Ethnicity__Other/Unknown", "Race/Ethnicity__White"
      )
    )
  } else {
    # Zero-referral county (e.g., Wheeler): Total Referrals = 0 and no breakdown rows
    total_val <- if (nrow(tot_row_nums) >= 1) as.integer(gsub(",", "", tot_row_nums$text[1])) else NA_integer_
    if (!is.na(total_val) && total_val == 0L) {
      return(list(
        leaf = tibble(
          year = integer(), county = character(),
          offense_group = character(), severity_class = character(),
          crime_category = character(), offense = character(),
          demographic_group = character(), demographic_value = character(),
          referrals = integer()
        ),
        reported_total = 0L,
        row_checks = tibble()
      ))
    }
    stop("Could not calibrate 14 columns and Total Referrals != 0 in: ", pdf_path)
  }

  # Process all referrals pages top-to-bottom (higher y = higher on page)
  # Filter out title (y > 570), footnote (y < 60), and table header area
  all_parsed_rows <- list()

  for (pg in ref_pages) {
    pg_df <- ref_df |>
      filter(page == pg) |>
      filter(y >= 40, y <= 565) |>
      filter(!grepl("^\\* The ORS Type Code", text))

    # Determine where the data rows begin on this page:
    # If the page has "Total Referrals", data starts at that y (inclusive).
    # Otherwise (continuation page without repeated headers), data starts below the title.
    tr_y <- pg_df |> filter(text == "Total Referrals") |> pull(y) |> first()
    if (!is.na(tr_y)) {
      pg_df <- pg_df |> filter(y <= tr_y + 3)
    } else {
      # Continuation page: drop any title text (font_size >= 11)
      pg_df <- pg_df |> filter(font_size < 11)
    }

    if (nrow(pg_df) == 0) next

    # Group tokens into horizontal rows using y-clustering (tolerance 4pt for same row)
    # Wait: multi-line labels like "Dependency Status\nOffense Other" sit ~8-10pt apart
    # with numbers aligned to the top/middle line. Let's assign each numeric row by y of numeric tokens,
    # and attach label tokens to the nearest numeric row within 12pt!
    num_tokens <- pg_df |> filter(x >= 145)
    lbl_tokens <- pg_df |> filter(x < 145)

    if (nrow(num_tokens) == 0) next

    # Cluster numeric tokens by y (sorted descending = top to bottom)
    num_ys <- sort(unique(num_tokens$y), decreasing = TRUE)
    row_ys <- numeric(0)
    for (yy in num_ys) {
      if (length(row_ys) == 0 || abs(yy - tail(row_ys, 1)) > 4) {
        row_ys <- c(row_ys, yy)
      }
    }

    # Build each row
    pg_rows <- map(row_ys, function(ry) {
      r_nums <- num_tokens |> filter(abs(y - ry) <= 4)
      # Assign each numeric token to nearest calibrated column
      r_nums <- r_nums |>
        mutate(col = map_chr(x, assign_column, col_centers = col_centers))

      # Match label tokens whose closest row_y is `ry` (within 12pt)
      r_lbls <- lbl_tokens |>
        mutate(
          nearest_ry = map_dbl(y, \(ly) row_ys[which.min(abs(row_ys - ly))]),
          dist = abs(y - nearest_ry)
        ) |>
        filter(nearest_ry == ry, dist <= 12) |>
        arrange(desc(y), x)

      lbl_text <- paste(r_lbls$text, collapse = " ") |> str_squish()
      lbl_x <- if (nrow(r_lbls) > 0) min(r_lbls$x) else NA_real_
      lbl_bold <- if (nrow(r_lbls) > 0) any(r_lbls$is_bold) else any(r_nums$is_bold)

      vals <- set_names(rep(NA_integer_, length(col_centers)), names(col_centers))
      for (k in seq_len(nrow(r_nums))) {
        cname <- r_nums$col[k]
        if (cname == "pct") next
        vals[[cname]] <- as.integer(gsub(",", "", r_nums$text[k]))
      }

      tibble(
        page = pg,
        y = ry,
        label = lbl_text,
        label_x = lbl_x,
        is_bold = lbl_bold,
        Total = vals[["Total"]],
        `Gender__Female` = vals[["Gender__Female"]],
        `Gender__Male` = vals[["Gender__Male"]],
        `Gender__Other/Unknown` = vals[["Gender__Other/Unknown"]],
        `Age at Referral__12 and Under` = vals[["Age at Referral__12 and Under"]],
        `Age at Referral__13-15` = vals[["Age at Referral__13-15"]],
        `Age at Referral__16 and Older` = vals[["Age at Referral__16 and Older"]],
        `Race/Ethnicity__African American` = vals[["Race/Ethnicity__African American"]],
        `Race/Ethnicity__Asian` = vals[["Race/Ethnicity__Asian"]],
        `Race/Ethnicity__Hispanic` = vals[["Race/Ethnicity__Hispanic"]],
        `Race/Ethnicity__Native American` = vals[["Race/Ethnicity__Native American"]],
        `Race/Ethnicity__Other/Unknown` = vals[["Race/Ethnicity__Other/Unknown"]],
        `Race/Ethnicity__White` = vals[["Race/Ethnicity__White"]]
      )
    })

    all_parsed_rows[[length(all_parsed_rows) + 1L]] <- bind_rows(pg_rows)
  }

  tbl <- bind_rows(all_parsed_rows)

  # Extract reported grand total (from first "Total Referrals" row)
  reported_total <- tbl |> filter(label == "Total Referrals") |> pull(Total) |> first()

  # Walk top-to-bottom to track offense hierarchy and keep only leaf rows (!is_bold)
  cur_group <- NA_character_
  cur_sev   <- NA_character_
  cur_cat   <- NA_character_

  leaf_rows <- list()

  for (i in seq_len(nrow(tbl))) {
    lbl  <- tbl$label[i]
    bold <- tbl$is_bold[i]

    if (lbl == "Total Referrals") next

    if (bold) {
      if (lbl == "Total Criminal Referrals") {
        cur_group <- "Criminal"
        cur_sev   <- NA_character_
        cur_cat   <- NA_character_
      } else if (lbl == "Felony Total") {
        cur_group <- "Criminal"
        cur_sev   <- "Felony"
        cur_cat   <- NA_character_
      } else if (lbl == "Misdemeanor Total") {
        cur_group <- "Criminal"
        cur_sev   <- "Misdemeanor"
        cur_cat   <- NA_character_
      } else if (lbl == "Not Applicable Total") {
        cur_group <- "Not Applicable"
        cur_sev   <- "Not Applicable"
        cur_cat   <- "Not Applicable"
      } else if (lbl == "Total Non-Criminal Referrals") {
        cur_group <- "Non-Criminal"
        cur_sev   <- "Violation"
        cur_cat   <- "Violation"
      } else if (lbl == "Violation Total") {
        cur_group <- "Non-Criminal"
        cur_sev   <- "Violation"
        cur_cat   <- "Violation"
      } else if (lbl == "Total Dependency Status") {
        cur_group <- "Dependency Status"
        cur_sev   <- "Dependency Status"
        cur_cat   <- "Dependency Status"
      } else if (lbl == "Dependency Status Total") {
        cur_group <- "Dependency Status"
        cur_sev   <- "Dependency Status"
        cur_cat   <- "Dependency Status"
      } else if (grepl(" Total$", lbl)) {
        # Crime category subtotal under Felony or Misdemeanor (e.g., "Person Total", "Property Total")
        cur_cat <- sub(" Total$", "", lbl)
      } else {
        warning("Unexpected bold row in ", county_name, ": ", lbl)
      }
    } else {
      # Leaf offense row!
      leaf_rows[[length(leaf_rows) + 1L]] <- tbl[i, ] |>
        mutate(
          year = as.integer(year),
          county = county_name,
          offense_group = cur_group,
          severity_class = cur_sev,
          crime_category = cur_cat,
          offense = lbl
        )
    }
  }

  leaf_wide <- bind_rows(leaf_rows)

  # Per-row cross-footing checks (Gender sum == Total, Race sum == Total)
  row_checks <- leaf_wide |>
    mutate(
      gender_sum = `Gender__Female` + `Gender__Male` + `Gender__Other/Unknown`,
      age_sum    = `Age at Referral__12 and Under` + `Age at Referral__13-15` + `Age at Referral__16 and Older`,
      race_sum   = `Race/Ethnicity__African American` + `Race/Ethnicity__Asian` +
                   `Race/Ethnicity__Hispanic` + `Race/Ethnicity__Native American` +
                   `Race/Ethnicity__Other/Unknown` + `Race/Ethnicity__White`,
      gender_ok  = gender_sum == Total,
      race_ok    = race_sum == Total,
      age_le_tot = age_sum <= Total
    )

  # Pivot to long tidy format (without any subtotal/total offense rows)
  leaf_long <- leaf_wide |>
    select(
      year, county, offense_group, severity_class, crime_category, offense,
      Total,
      starts_with("Gender__"),
      starts_with("Age at Referral__"),
      starts_with("Race/Ethnicity__")
    ) |>
    pivot_longer(
      cols = -c(year, county, offense_group, severity_class, crime_category, offense),
      names_to = "metric",
      values_to = "referrals"
    ) |>
    mutate(
      demographic_group = if_else(metric == "Total", "Total", str_extract(metric, "^[^_]+")),
      demographic_value = if_else(metric == "Total", "Total", str_remove(metric, "^[^_]+__"))
    ) |>
    # Aggregate duplicate leaf labels within same hierarchy (e.g., two "Tobacco" rows under Violation)
    group_by(
      year, county, offense_group, severity_class, crime_category, offense,
      demographic_group, demographic_value
    ) |>
    summarise(referrals = sum(referrals, na.rm = TRUE), .groups = "drop")

  list(
    leaf = leaf_long,
    reported_total = reported_total,
    row_checks = row_checks
  )
}

# ==============================================================================
# 3. Download (if missing), Parse, Verify, and Write Tidy CSV
# ==============================================================================

download_if_missing <- function(year, file_slug) {
  yr_dir <- file.path(RAW_DIR, as.character(year))
  dir.create(yr_dir, recursive = TRUE, showWarnings = FALSE)
  fname <- sprintf("%d%sYouthReferrals.pdf", year, file_slug)
  dest  <- file.path(yr_dir, fname)
  if (!file.exists(dest)) {
    url <- sprintf("%s/%s", BASE_URL, fname)
    message("Downloading ", fname, " ...")
    download.file(url, destfile = dest, mode = "wb", quiet = TRUE)
  }
  dest
}

all_county_data <- list()

for (yr in YEARS) {
  message("=== Processing year ", yr, " ===")

  # Parse all 36 counties
  yr_results <- pmap(OREGON_COUNTIES, function(file_slug, county) {
    pdf_path <- download_if_missing(yr, file_slug)
    res <- parse_jjis_referrals_pdf(pdf_path, county_name = county, year = yr)

    # Check leaf sum == county reported total
    leaf_sum <- res$leaf |>
      filter(demographic_group == "Total") |>
      summarise(s = sum(referrals)) |>
      pull(s)

    if (leaf_sum != res$reported_total) {
      stop(sprintf(
        "MISMATCH in %s (%d): leaf sum = %d vs reported Total Referrals = %d",
        county, yr, leaf_sum, res$reported_total
      ))
    }

    # Check every row's Gender & Race cross-footing
    if (nrow(res$row_checks) > 0) {
      bad_g <- sum(!res$row_checks$gender_ok, na.rm = TRUE)
      bad_r <- sum(!res$row_checks$race_ok, na.rm = TRUE)
      bad_a <- sum(!res$row_checks$age_le_tot, na.rm = TRUE)
      if (bad_g > 0 || bad_r > 0 || bad_a > 0) {
        stop(sprintf(
          "Cross-foot failure in %s (%d): gender=%d, race=%d, age>tot=%d",
          county, yr, bad_g, bad_r, bad_a
        ))
      }
    }

    res
  })

  yr_tidy <- bind_rows(map(yr_results, "leaf"))

  # Reconcile sum of 36 counties against Statewide PDF
  sw_pdf <- download_if_missing(yr, "Statewide")
  sw_res <- parse_jjis_referrals_pdf(sw_pdf, county_name = "Statewide", year = yr)

  county_sum_total <- yr_tidy |>
    filter(demographic_group == "Total") |>
    summarise(s = sum(referrals)) |>
    pull(s)

  message(sprintf(
    "Year %d verification: 36-county sum = %s | Statewide PDF Total Referrals = %s | Diff = %d",
    yr,
    format(county_sum_total, big.mark = ","),
    format(sw_res$reported_total, big.mark = ","),
    county_sum_total - sw_res$reported_total
  ))

  # Compare demographic marginals across 36 counties vs Statewide PDF
  county_marginals <- yr_tidy |>
    group_by(demographic_group, demographic_value) |>
    summarise(county_sum = sum(referrals), .groups = "drop")

  sw_marginals <- sw_res$leaf |>
    group_by(demographic_group, demographic_value) |>
    summarise(statewide_pdf = sum(referrals), .groups = "drop")

  comp <- full_join(county_marginals, sw_marginals, by = c("demographic_group", "demographic_value")) |>
    mutate(diff = county_sum - statewide_pdf)

  if (any(comp$diff != 0, na.rm = TRUE)) {
    message("WARNING: Differences between 36-county sum and Statewide PDF:")
    print(comp |> filter(diff != 0))
  } else {
    message("EXACT MATCH on all 13 demographic columns (Total, Gender, Age, Race/Ethnicity) vs Statewide PDF!")
  }

  all_county_data[[as.character(yr)]] <- yr_tidy
}

final_tidy <- bind_rows(all_county_data) |>
  filter(demographic_group != "Total") |>
  left_join(OREGON_COUNTIES |> select(county, fips), by = "county") |>
  rename(county_name = county) |>
  select(year, fips, county_name, offense_group, severity_class, crime_category,
         offense, demographic_group, demographic_value, referrals) |>
  arrange(year, county_name, offense_group, severity_class, crime_category,
          offense, demographic_group, demographic_value)

dir.create(dirname(OUT_CSV), recursive = TRUE, showWarnings = FALSE)
write_csv(final_tidy, OUT_CSV)
message("Wrote ", format(nrow(final_tidy), big.mark = ","), " rows to ", OUT_CSV)
