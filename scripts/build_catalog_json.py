#!/usr/bin/env python3
"""Build machine-readable data/catalog.json and docs/data/catalog.json.

Parses every published dataset folder in data/<slug>/ (YAML front matter,
dataset_meta_bar / dataset_links_box metadata, actual CSV dimensions/columns,
and dictionary.csv) and combines it with the controlled 6-domain taxonomy and
declarative County Hub indicator specs.

Powers:
  - scripts/build_county_hubs.R (36 County Hubs at /counties/ & /counties/<slug>/)
  - Future counties36 R package (list_datasets(), get_dataset(), get_dictionary())
  - Automated post-render freshness via _quarto.yml

Run from repo root:
  python scripts/build_catalog_json.py
"""

from __future__ import annotations

import csv
import datetime as dt
import json
from pathlib import Path
import re
import shutil
import sys

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
PROJECTS_DIR = ROOT / "projects"
DOCS_DATA_DIR = ROOT / "docs" / "data"
SPINES_DIR = DATA_DIR / "_spines"
SITE_URL = "https://36counties.org"
REPO_URL = "https://github.com/epsilon-neighbor/36counties"

# Controlled 6-slug civic domain taxonomy (EGP v5 / locked County Hub spec)
DOMAINS: list[dict[str, str]] = [
    {
        "slug": "education",
        "label": "Education & Families",
        "description": "Public K-12 school districts, early learning, and child care supply and affordability.",
    },
    {
        "slug": "health",
        "label": "Health",
        "description": "Public health, kindergarten immunizations, hospital care, and community wellness.",
    },
    {
        "slug": "housing",
        "label": "Housing & Safety Net",
        "description": "Food assistance (SNAP), homelessness, shelter bed capacity, and housing affordability.",
    },
    {
        "slug": "safety-justice",
        "label": "Safety & Justice",
        "description": "Juvenile referrals, traffic safety, and community safety indicators.",
    },
    {
        "slug": "economy",
        "label": "Economy",
        "description": "Employment, local business incentives, enterprise zones, and regional commerce.",
    },
    {
        "slug": "land-place",
        "label": "Land & Place",
        "description": "State parks, public lands, rivers, fisheries, and Oregon outdoor geography.",
    },
]
DOMAIN_BY_SLUG = {d["slug"]: d for d in DOMAINS}

# Declarative County Hub specs & taxonomy defaults per dataset slug.
# Any new dataset can declare `domain`, `subtopic`, `hub_tier` in its YAML front matter,
# or add a full County Hub benchmark/card spec here.
COUNTY_HUB_SPECS: dict[str, dict[str, object]] = {
    "oregon-unemployment": {
        "domain": "economy",
        "subtopic": "Unemployment & Labor Force",
        "hub_tier": "flagship",
        "hub_mode": "county",
        "deep_link_param": "county",
        "county_hub_benchmark": {
            "id": "unemp_12mo_avg_pct",
            "label": "Unemployment Rate (12-Mo Avg)",
            "short_label": "Unemployment",
            "column": "latest_12mo_avg_pct",
            "format": "pct_1",
            "low_label": "Lower rate",
            "high_label": "Higher rate",
            "unit": "% of labor force",
            "vintage": "Nov 2025–Oct 2026",
        },
        "county_hub_metrics": [
            "latest_12mo_avg_pct",
            "latest_unemp_rate_pct",
            "latest_labor_force",
            "unemp_2019_avg",
            "chg_2019_to_latest12mo_pp",
            "typical_seasonal_swing_pp",
            "lf_10yr_pct_chg_2015_2025",
        ],
    },
    "oregon-snap": {
        "domain": "housing",
        "subtopic": "Food Security & SNAP",
        "hub_tier": "flagship",
        "hub_mode": "county",
        "deep_link_param": "county",
        "county_hub_benchmark": {
            "id": "snap_pop_pct",
            "label": "Residents on SNAP",
            "short_label": "SNAP Share",
            "column": "snap_pop_pct_nov26",
            "format": "pct_1",
            "low_label": "Lower share",
            "high_label": "Higher share",
            "unit": "% of residents",
            "vintage": "Nov 2026",
        },
        "county_hub_metrics": [
            "snap_pop_pct_nov26",
            "snap_kids_pct_nov26",
            "snap_ind_nov26",
            "snap_hh_nov26",
            "snap_annualized_dollars_nov26",
            "snap_ind_pct_chg_aug25_nov26",
            "acs_snap_fam_working_pct",
            "acs_working_high_moe_flag",
        ],
    },
    "oregon-child-care": {
        "domain": "education",
        "subtopic": "Early Learning & Child Care",
        "hub_tier": "flagship",
        "hub_mode": "county",
        "deep_link_param": None,
        "county_hub_benchmark": {
            "id": "child_care_access_0_2",
            "label": "Infant & Toddler Care Access",
            "short_label": "Care Access (0-2)",
            "column": "access_pct_0_2",
            "format": "pct_0",
            "low_label": "Fewer slots",
            "high_label": "More slots",
            "unit": "% of children ages 0-2",
            "vintage": "2024",
        },
        "county_hub_metrics": [
            "access_pct_0_2",
            "access_pct_3_5",
            "infant_burden_pct",
            "desert_0_2",
            "desert_3_5",
            "infant_center_monthly_eff",
            "price_source_flag",
            "reg_slots_0_5",
            "total_all_slots",
        ],
    },
    "oregon-kindergarten-immunizations": {
        "domain": "health",
        "subtopic": "Kindergarten Immunizations",
        "hub_tier": "flagship",
        "hub_mode": "county",
        "deep_link_param": "county",
        "county_hub_benchmark": {
            "id": "kinder_mmr2_pct",
            "label": "Kindergarten Measles (MMR2)",
            "short_label": "MMR2 Coverage",
            "column": "mmr2_pct",
            "format": "pct_1",
            "low_label": "Lower coverage",
            "high_label": "Higher coverage",
            "unit": "% of kindergarteners",
            "vintage": "2025-26",
        },
        "county_hub_metrics": [
            "mmr2_pct",
            "complete_pct",
            "nme_any_pct",
            "suppressed_flag",
            "lpha_name",
            "is_combined_lpha",
        ],
    },
    "oregon-juvenile-referrals": {
        "domain": "safety-justice",
        "subtopic": "Juvenile Justice",
        "hub_tier": "flagship",
        "hub_mode": "county",
        "deep_link_param": "county",
        "county_hub_benchmark": {
            "id": "juvenile_referral_rate",
            "label": "Juvenile Referrals (per 1k Youth)",
            "short_label": "Juvenile Referrals",
            "column": "derived:referrals_per_1k_youth",
            "format": "dec_1",
            "low_label": "Lower rate",
            "high_label": "Higher rate",
            "unit": "per 1,000 youth ages 10-17",
            "vintage": "2025",
        },
        "county_hub_metrics": [
            "year",
            "referrals",
            "offense_group",
            "severity_class",
        ],
    },
    "oregon-state-parks-map": {
        "domain": "land-place",
        "subtopic": "State Parks & Public Lands",
        "hub_tier": "flagship",
        "hub_mode": "county",
        "deep_link_param": "county",
        "county_hub_benchmark": {
            "id": "state_parks_total_acres",
            "label": "State Park Land (OPRD Acres)",
            "short_label": "State Park Acres",
            "column": "total_acres",
            "format": "integer",
            "low_label": "Fewer acres",
            "high_label": "More acres",
            "unit": "OPRD acres",
            "vintage": "2026 GIS",
        },
        "county_hub_metrics": [
            "total_acres",
            "unit_count",
            "camping_units",
            "dayuse_units",
            "greenway_units",
            "undeveloped_units",
            "other_units",
            "largest_park_name",
            "largest_park_acres",
            "acres_per_1k_pop",
        ],
    },
    "oregon-school-enrollment": {
        "domain": "education",
        "subtopic": "Public K-12 Enrollment",
        "hub_tier": "flagship",
        "hub_mode": "district",  # Option B: dedicated full-width district table, no county rollup on Benchmark Strip
        "deep_link_param": "district",
        "county_hub_benchmark": None,
        "county_hub_metrics": [
            "district_id",
            "district_name_clean",
            "total_enrollment",
            "is_virtual",
            "yoy_enrollment_pct_change",
        ],
    },
    "oregon-shelter-beds": {
        "domain": "housing",
        "subtopic": "Homelessness & Shelter Capacity",
        "hub_tier": "standard",
        "hub_mode": "regional_coc",  # Explicit CoC scope callout; excluded from 36-county ranks
        "deep_link_param": None,
        "county_hub_benchmark": None,
        "county_hub_metrics": [
            "coc_number",
            "coc_short",
            "overall_homeless",
            "hic_shelter_yr_beds",
            "shelter_beds_per_100",
            "pct_unsheltered",
            "overall_per_10k",
        ],
    },
    "pikeminnow-salmon-returns": {
        "domain": "land-place",
        "subtopic": "Columbia River Fisheries",
        "hub_tier": "none",
        "hub_mode": "none",  # Basin ecology report; stays on /projects/ and /data/
        "deep_link_param": None,
        "county_hub_benchmark": None,
        "county_hub_metrics": [],
    },
}


def strip_quotes(val: str) -> str:
    val = val.strip()
    if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
        return val[1:-1]
    return val


def parse_front_matter(qmd_path: Path) -> dict[str, object]:
    """Parse top-level YAML scalars and simple dash-lists from a .qmd file."""
    text = qmd_path.read_text(encoding="utf-8")
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return {}

    fm_lines: list[str] = []
    for line in lines[1:]:
        if line.strip() == "---":
            break
        fm_lines.append(line)

    data: dict[str, object] = {}
    current_list_key: str | None = None

    for raw in fm_lines:
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        if raw.startswith((" ", "\t")):
            stripped = raw.strip()
            if current_list_key and stripped.startswith("- "):
                item = strip_quotes(stripped[2:])
                lst = data.setdefault(current_list_key, [])
                if isinstance(lst, list):
                    lst.append(item)
            continue

        current_list_key = None
        if ":" not in raw:
            continue
        key, rest = raw.split(":", 1)
        key = key.strip()
        rest = rest.strip()
        if rest == "":
            data[key] = []
            current_list_key = key
        else:
            data[key] = strip_quotes(rest)

    return data


def extract_r_arg(text: str, arg_name: str) -> str | None:
    m = re.search(rf'\b{re.escape(arg_name)}\s*=\s*"([^"]*)"', text)
    if m:
        return m.group(1)
    m = re.search(rf"\b{re.escape(arg_name)}\s*=\s*'([^']*)'", text)
    if m:
        return m.group(1)
    return None


def extract_r_bool(text: str, arg_name: str) -> bool | None:
    m = re.search(rf"\b{re.escape(arg_name)}\s*=\s*(TRUE|FALSE)\b", text)
    if m:
        return m.group(1) == "TRUE"
    return None


def extract_script_paths(text: str) -> list[str]:
    # Multi-line c("a", "b")
    m_vec = re.search(r"\bscript_path\s*=\s*c\((.*?)\)", text, re.DOTALL)
    if m_vec:
        return re.findall(r'"([^"]+)"', m_vec.group(1))
    single = extract_r_arg(text, "script_path")
    return [single] if single else []


def extract_briefs(text: str) -> list[dict[str, str]]:
    m_box = re.search(r"dataset_links_box\((.*?)\n\)", text, re.DOTALL)
    if not m_box:
        return []
    block = m_box.group(1)
    briefs: list[dict[str, str]] = []
    for m in re.finditer(
        r'list\(\s*title\s*=\s*"([^"]+)"\s*,\s*url\s*=\s*"([^"]+)"\s*\)',
        block,
        re.DOTALL,
    ):
        briefs.append({"title": m.group(1), "url": m.group(2)})
    return briefs


def inspect_csv(csv_path: Path) -> dict[str, object]:
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f)
        header = next(reader, [])
        row_count = sum(1 for _ in reader)
    return {
        "file_name": csv_path.name,
        "file_bytes": csv_path.stat().st_size,
        "rows": row_count,
        "cols": len(header),
        "columns": header,
        "has_fips": "fips" in header,
    }


def inspect_dictionary(dict_path: Path) -> int:
    if not dict_path.exists():
        return 0
    with dict_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f)
        next(reader, None)
        return sum(1 for row in reader if any(cell.strip() for cell in row))


def infer_domain_from_topic(topic: str) -> str:
    t = topic.lower()
    if any(k in t for k in ("education", "school", "child care", "early learning")):
        return "education"
    if any(k in t for k in ("health", "immun", "hospital", "medical")):
        return "health"
    if any(k in t for k in ("housing", "homeless", "shelter", "snap", "food")):
        return "housing"
    if any(k in t for k in ("justice", "juvenile", "safety", "road", "crime")):
        return "safety-justice"
    if any(k in t for k in ("econom", "tax", "zone", "business", "cannabis", "labor")):
        return "economy"
    return "land-place"


def build_dataset_entry(dataset_dir: Path) -> dict[str, object]:
    slug = dataset_dir.name
    qmd_path = dataset_dir / "index.qmd"
    text = qmd_path.read_text(encoding="utf-8")
    fm = parse_front_matter(qmd_path)

    csv_name = extract_r_arg(text, "csv_path") or f"{slug}.csv"
    csv_path = dataset_dir / csv_name
    if not csv_path.exists():
        raise FileNotFoundError(f"Expected CSV missing for {slug}: {csv_path}")

    dict_path = dataset_dir / "dictionary.csv"
    csv_info = inspect_csv(csv_path)
    dict_rows = inspect_dictionary(dict_path)

    county_spine_flag = extract_r_bool(text, "county_spine")
    if county_spine_flag is None:
        county_spine_flag = bool(csv_info["has_fips"])

    updated = extract_r_arg(text, "updated") or str(fm.get("date", ""))
    briefs = extract_briefs(text)
    primary_brief_url = briefs[0]["url"] if briefs else None
    primary_brief_title = briefs[0]["title"] if briefs else None

    # Pull track, taxonomy & Core Tracker metadata from linked project index.qmd if present
    track = "a"
    so_what = None
    project_domain = None
    project_subtopic = None
    project_geography = None
    evergreen = False
    evergreen_order = None
    evergreen_label = None
    evergreen_scope = None
    evergreen_cadence = None
    if primary_brief_url and primary_brief_url.startswith("/projects/"):
        proj_slug = primary_brief_url.strip("/").split("/")[-1]
        proj_qmd = PROJECTS_DIR / proj_slug / "index.qmd"
        if proj_qmd.exists():
            proj_fm = parse_front_matter(proj_qmd)
            track = str(proj_fm.get("track", "a")).lower()
            so_what = proj_fm.get("so_what")
            project_domain = proj_fm.get("domain")
            project_subtopic = proj_fm.get("subtopic")
            project_geography = proj_fm.get("geography")
            evergreen = str(proj_fm.get("evergreen", "")).strip().lower() == "true"
            raw_order = str(proj_fm.get("evergreen_order", "")).strip()
            if raw_order.isdigit():
                evergreen_order = int(raw_order)
            evergreen_label = proj_fm.get("evergreen_label") or None
            evergreen_scope = proj_fm.get("evergreen_scope") or None
            evergreen_cadence = proj_fm.get("evergreen_cadence") or None

    spec = COUNTY_HUB_SPECS.get(slug, {})
    topic = str(fm.get("topic", ""))
    domain = str(fm.get("domain") or project_domain or spec.get("domain") or infer_domain_from_topic(topic))
    if domain not in DOMAIN_BY_SLUG:
        raise ValueError(f"Unknown domain '{domain}' for dataset '{slug}'. Must be one of {list(DOMAIN_BY_SLUG)}.")

    # Validate declared county_hub_metrics & benchmark column exist in CSV (unless derived:...)
    csv_cols = set(csv_info["columns"])  # type: ignore[arg-type]
    bench = spec.get("county_hub_benchmark")
    if isinstance(bench, dict):
        col = str(bench.get("column", ""))
        if col and not col.startswith("derived:") and col not in csv_cols:
            raise ValueError(f"Benchmark column '{col}' not found in {csv_path.name} for '{slug}'")

    hub_metrics = list(spec.get("county_hub_metrics", []))  # type: ignore[arg-type]
    missing_metrics = [m for m in hub_metrics if not str(m).startswith("derived:") and m not in csv_cols]
    if missing_metrics:
        raise ValueError(f"Declared county_hub_metrics missing from {csv_path.name} for '{slug}': {missing_metrics}")

    scripts = extract_script_paths(text)
    missing_scripts = [s for s in scripts if not (ROOT / s).exists()]
    if missing_scripts:
        raise FileNotFoundError(f"Missing script_path(s) referenced by data/{slug}/index.qmd: {missing_scripts}")

    hub_mode = str(spec.get("hub_mode") or ("county" if county_spine_flag else "none"))
    hub_tier = str(fm.get("hub_tier") or spec.get("hub_tier") or ("standard" if county_spine_flag else "none"))
    subtopic = str(fm.get("subtopic") or project_subtopic or spec.get("subtopic") or topic)

    return {
        "slug": slug,
        "title": str(fm.get("title", slug)),
        "description": str(fm.get("description", "")),
        "domain": domain,
        "domain_label": DOMAIN_BY_SLUG[domain]["label"],
        "subtopic": subtopic,
        "geography": project_geography,
        "evergreen": evergreen,
        "evergreen_order": evergreen_order if evergreen else None,
        "evergreen_label": evergreen_label if evergreen else None,
        "evergreen_scope": evergreen_scope if evergreen else None,
        "evergreen_cadence": evergreen_cadence if evergreen else None,
        "topic": topic,
        "track": track,
        "agency": str(fm.get("agency", "")),
        "grain": str(fm.get("grain", "")),
        "coverage": str(fm.get("coverage", "")),
        "published": str(fm.get("date", "")),
        "updated": updated,
        "county_spine": county_spine_flag,
        "hub_mode": hub_mode,
        "hub_tier": hub_tier,
        "rows": csv_info["rows"],
        "cols": csv_info["cols"],
        "file_bytes": csv_info["file_bytes"],
        "dictionary_cols": dict_rows,
        "columns": csv_info["columns"],
        "data_page_url": f"{SITE_URL}/data/{slug}/",
        "csv_url": f"{SITE_URL}/data/{slug}/{csv_name}",
        "csv_rel_path": f"data/{slug}/{csv_name}",
        "dictionary_url": f"{SITE_URL}/data/{slug}/dictionary.csv" if dict_path.exists() else None,
        "report_title": primary_brief_title,
        "report_url": f"{SITE_URL}{primary_brief_url}" if primary_brief_url else None,
        "report_rel_url": primary_brief_url,
        "so_what": so_what,
        "deep_link_param": spec.get("deep_link_param"),
        "source_url": extract_r_arg(text, "source_url"),
        "source_label": extract_r_arg(text, "source_label"),
        "source_date": extract_r_arg(text, "source_date"),
        "script_paths": scripts,
        "github_scripts": [f"{REPO_URL}/blob/main/{s}" for s in scripts],
        "county_hub_benchmark": bench,
        "county_hub_metrics": hub_metrics,
    }


def build_spines_manifest() -> dict[str, object]:
    spines: dict[str, object] = {}
    candidates = {
        "oregon_county_spine": SPINES_DIR / "oregon_county_spine.csv",
        "oregon_statewide_baseline": SPINES_DIR / "oregon_statewide_baseline.csv",
        "oregon_district_county_crosswalk": SPINES_DIR / "oregon_district_county_crosswalk.csv",
    }
    for key, path in candidates.items():
        if path.exists():
            info = inspect_csv(path)
            spines[key] = {
                "rel_path": f"data/_spines/{path.name}",
                "rows": info["rows"],
                "cols": info["cols"],
                "file_bytes": info["file_bytes"],
            }
    slots_path = SPINES_DIR / "baseline_slots.json"
    if slots_path.exists():
        slots = json.loads(slots_path.read_text(encoding="utf-8"))
        spines["baseline_slots"] = {
            "rel_path": "data/_spines/baseline_slots.json",
            "active_slots": slots.get("active_slots", []),
            "available_slot_ids": list(slots.get("available_slots", {}).keys()),
        }
    return spines


def main() -> int:
    dataset_dirs = sorted(
        d for d in DATA_DIR.iterdir()
        if d.is_dir() and not d.name.startswith("_") and (d / "index.qmd").exists()
    )

    datasets = [build_dataset_entry(d) for d in dataset_dirs]
    # Sort newest updated first, then alphabetically by slug for stability
    datasets.sort(key=lambda x: (str(x["updated"]), str(x["slug"])), reverse=True)

    summary = {
        "total_datasets": len(datasets),
        "county_spine_datasets": sum(1 for d in datasets if d["county_spine"]),
        "county_hub_benchmark_datasets": sum(1 for d in datasets if d["county_hub_benchmark"] is not None),
        "county_hub_district_datasets": sum(1 for d in datasets if d["hub_mode"] == "district"),
        "county_hub_regional_datasets": sum(1 for d in datasets if d["hub_mode"] == "regional_coc"),
        "track_a_datasets": sum(1 for d in datasets if d["track"] == "a"),
        "track_b_datasets": sum(1 for d in datasets if d["track"] == "b"),
        "evergreen_datasets": sum(1 for d in datasets if d["evergreen"]),
    }

    payload = {
        "schema_version": "1.0",
        "generated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "site_url": SITE_URL,
        "repo_url": REPO_URL,
        "license": "CC-BY-4.0",
        "summary": summary,
        "domains": DOMAINS,
        "spines": build_spines_manifest(),
        "datasets": datasets,
    }

    serialized = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"

    # Write canonical source manifest + published docs/ copy
    out_data = DATA_DIR / "catalog.json"
    out_data.write_text(serialized, encoding="utf-8")

    out_docs = DOCS_DATA_DIR / "catalog.json"
    copied_dicts = 0
    if DOCS_DATA_DIR.exists():
        out_docs.write_text(serialized, encoding="utf-8")
        # Ensure every published dataset's dictionary.csv is present in docs/data/<slug>/
        # so catalog.json dictionary_url links never 404 on static hosting.
        for d in dataset_dirs:
            src_dict = d / "dictionary.csv"
            dst_dir = DOCS_DATA_DIR / d.name
            if src_dict.exists() and dst_dir.exists():
                shutil.copy2(src_dict, dst_dir / "dictionary.csv")
                copied_dicts += 1

    print(
        f"build_catalog_json: wrote {len(datasets)} datasets "
        f"({summary['county_spine_datasets']} county-spine, "
        f"{summary['county_hub_benchmark_datasets']} benchmark-strip, "
        f"{summary['county_hub_district_datasets']} district, "
        f"{summary['county_hub_regional_datasets']} regional CoC; "
        f"synced {copied_dicts} dictionary.csv file(s)) -> "
        f"{out_data.relative_to(ROOT)}"
        + (f" & {out_docs.relative_to(ROOT)}" if DOCS_DATA_DIR.exists() else "")
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
