#!/usr/bin/env python3
"""Inject Schema.org JSON-LD structured data into rendered HTML pages."""

from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
SITE_URL = "https://36counties.org"

PRIOR_JSONLD_RE = re.compile(
    r'\s*<script\s+type=["\']application/ld\+json["\']\s+data-36c-jsonld=["\']1["\'][^>]*>.*?</script>',
    re.DOTALL | re.IGNORECASE,
)
OG_IMAGE_RE = re.compile(
    r'<meta\s+property=["\']og:image["\']\s+content=["\']([^"\']+)["\']',
    re.IGNORECASE,
)
CANONICAL_RE = re.compile(
    r'<link\s+rel=["\']canonical["\']\s+href=["\']([^"\']+)["\']',
    re.IGNORECASE,
)

ORG_OBJ = {
    "@type": "Organization",
    "@id": f"{SITE_URL}/#organization",
    "name": "36 Counties",
    "url": SITE_URL,
    "logo": {
        "@type": "ImageObject",
        "url": f"{SITE_URL}/assets/favicon-180.png",
    },
    "sameAs": [
        "https://github.com/epsilon-neighbor/36counties",
    ],
    "founder": {
        "@type": "Person",
        "name": "Brian Lee",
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


def serialize_jsonld(payload: dict[str, object]) -> str:
    raw = json.dumps(payload, ensure_ascii=False, indent=2)
    safe = raw.replace("</", "<\\/")
    return f'<script type="application/ld+json" data-36c-jsonld="1">\n{safe}\n</script>'


def inject_into_html(html_path: Path, payload: dict[str, object]) -> None:
    text = html_path.read_text(encoding="utf-8")
    cleaned = PRIOR_JSONLD_RE.sub("", text)
    block = serialize_jsonld(payload)
    if "</head>" not in cleaned:
        return
    updated = cleaned.replace("</head>", f"{block}\n</head>", 1)
    html_path.write_text(updated, encoding="utf-8")


def extract_meta(html_text: str, pattern: re.Pattern[str]) -> str | None:
    match = pattern.search(html_text)
    return match.group(1) if match else None


def build_home_schema(qmd_path: Path) -> dict[str, object]:
    fm = parse_front_matter(qmd_path)
    desc = str(fm.get("description") or "Oregon public data, translated into plain language.")
    return {
        "@context": "https://schema.org",
        "@graph": [
            ORG_OBJ,
            {
                "@type": "WebSite",
                "@id": f"{SITE_URL}/#website",
                "name": "36 Counties",
                "url": SITE_URL,
                "description": desc,
                "publisher": {"@id": f"{SITE_URL}/#organization"},
            },
        ],
    }


def build_article_schema(qmd_path: Path, html_path: Path, slug: str) -> dict[str, object]:
    fm = parse_front_matter(qmd_path)
    html_text = html_path.read_text(encoding="utf-8")
    canonical = extract_meta(html_text, CANONICAL_RE) or f"{SITE_URL}/projects/{slug}/"
    og_image = extract_meta(html_text, OG_IMAGE_RE)
    date_str = str(fm.get("date") or "")

    schema: dict[str, object] = {
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": str(fm.get("title") or slug),
        "description": str(fm.get("description") or ""),
        "author": {
            "@type": "Person",
            "name": "Brian Lee",
        },
        "publisher": {
            "@type": "Organization",
            "name": "36 Counties",
            "url": SITE_URL,
            "logo": {
                "@type": "ImageObject",
                "url": f"{SITE_URL}/assets/favicon-180.png",
            },
        },
        "mainEntityOfPage": {
            "@type": "WebPage",
            "@id": canonical,
        },
        "isAccessibleForFree": True,
    }
    if date_str:
        schema["datePublished"] = date_str
        schema["dateModified"] = date_str
    if og_image:
        schema["image"] = og_image
    categories = fm.get("categories")
    if isinstance(categories, list) and categories:
        schema["keywords"] = categories
    return schema


def build_dataset_schema(qmd_path: Path, html_path: Path, slug: str) -> dict[str, object]:
    fm = parse_front_matter(qmd_path)
    html_text = html_path.read_text(encoding="utf-8")
    canonical = extract_meta(html_text, CANONICAL_RE) or f"{SITE_URL}/data/{slug}/"
    date_str = str(fm.get("date") or "")
    coverage = str(fm.get("coverage") or "")

    resources = fm.get("resources")
    distributions: list[dict[str, object]] = []
    if isinstance(resources, list):
        for res in resources:
            if isinstance(res, str) and res.lower().endswith(".csv"):
                distributions.append(
                    {
                        "@type": "DataDownload",
                        "encodingFormat": "text/csv",
                        "contentUrl": f"{SITE_URL}/data/{slug}/{res}",
                    }
                )

    schema: dict[str, object] = {
        "@context": "https://schema.org",
        "@type": "Dataset",
        "name": str(fm.get("title") or slug),
        "description": str(fm.get("description") or ""),
        "url": canonical,
        "license": "https://creativecommons.org/licenses/by/4.0/",
        "isAccessibleForFree": True,
        "creator": {
            "@type": "Organization",
            "name": "36 Counties",
            "url": SITE_URL,
        },
        "spatialCoverage": {
            "@type": "Place",
            "name": "Oregon",
        },
    }
    if date_str:
        schema["dateModified"] = date_str
    if coverage:
        schema["temporalCoverage"] = coverage
    categories = fm.get("categories")
    if isinstance(categories, list) and categories:
        schema["keywords"] = categories
    if distributions:
        schema["distribution"] = distributions
    return schema


def build_counties_directory_schema(qmd_path: Path, html_path: Path) -> dict[str, object]:
    fm = parse_front_matter(qmd_path)
    html_text = html_path.read_text(encoding="utf-8")
    canonical = extract_meta(html_text, CANONICAL_RE) or f"{SITE_URL}/counties/"
    return {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "name": str(fm.get("title") or fm.get("pagetitle") or "Oregon County Hubs — All 36 Counties"),
        "description": str(fm.get("description") or ""),
        "url": canonical,
        "isPartOf": {"@id": f"{SITE_URL}/#website"},
        "publisher": {"@id": f"{SITE_URL}/#organization"},
        "about": {
            "@type": "AdministrativeArea",
            "name": "Oregon",
        },
        "isAccessibleForFree": True,
    }


def build_county_hub_schema(qmd_path: Path, html_path: Path, slug: str) -> dict[str, object]:
    fm = parse_front_matter(qmd_path)
    html_text = html_path.read_text(encoding="utf-8")
    canonical = extract_meta(html_text, CANONICAL_RE) or f"{SITE_URL}/counties/{slug}/"
    county_json_path = ROOT / "counties" / "data" / f"{slug}.json"
    county_meta: dict[str, object] = {}
    if county_json_path.exists():
        county_meta = json.loads(county_json_path.read_text(encoding="utf-8"))

    county_name = str(county_meta.get("county") or slug.replace("-", " ").title())
    fips = str(county_meta.get("fips") or "")
    updated = str(county_meta.get("generated_at") or "")

    place_obj: dict[str, object] = {
        "@type": ["AdministrativeArea", "Place"],
        "@id": f"{canonical}#place",
        "name": f"{county_name} County, Oregon",
        "containedInPlace": {
            "@type": "State",
            "name": "Oregon",
        },
    }
    if fips:
        place_obj["identifier"] = f"FIPS:{fips}"

    page_obj: dict[str, object] = {
        "@type": "WebPage",
        "@id": canonical,
        "url": canonical,
        "name": str(fm.get("title") or fm.get("pagetitle") or f"{county_name} County, Oregon — Public Data Hub"),
        "description": str(fm.get("description") or ""),
        "isPartOf": {"@id": f"{SITE_URL}/#website"},
        "publisher": {"@id": f"{SITE_URL}/#organization"},
        "about": {"@id": f"{canonical}#place"},
        "isAccessibleForFree": True,
        "license": "https://creativecommons.org/licenses/by/4.0/",
    }
    if updated:
        page_obj["dateModified"] = updated

    return {
        "@context": "https://schema.org",
        "@graph": [page_obj, place_obj],
    }


def main() -> None:
    count = 0

    home_html = DOCS_DIR / "index.html"
    home_qmd = ROOT / "index.qmd"
    if home_html.exists() and home_qmd.exists():
        inject_into_html(home_html, build_home_schema(home_qmd))
        count += 1

    projects_dir = ROOT / "projects"
    if projects_dir.exists():
        for qmd_path in sorted(projects_dir.glob("*/index.qmd")):
            slug = qmd_path.parent.name
            if slug.startswith("_"):
                continue
            html_path = DOCS_DIR / "projects" / slug / "index.html"
            if html_path.exists():
                inject_into_html(html_path, build_article_schema(qmd_path, html_path, slug))
                count += 1

    data_dir = ROOT / "data"
    if data_dir.exists():
        for qmd_path in sorted(data_dir.glob("*/index.qmd")):
            slug = qmd_path.parent.name
            if slug.startswith("_"):
                continue
            html_path = DOCS_DIR / "data" / slug / "index.html"
            if html_path.exists():
                inject_into_html(html_path, build_dataset_schema(qmd_path, html_path, slug))
                count += 1

    counties_dir = ROOT / "counties"
    if counties_dir.exists():
        dir_qmd = counties_dir / "index.qmd"
        dir_html = DOCS_DIR / "counties" / "index.html"
        if dir_qmd.exists() and dir_html.exists():
            inject_into_html(dir_html, build_counties_directory_schema(dir_qmd, dir_html))
            count += 1
        for qmd_path in sorted(counties_dir.glob("*/index.qmd")):
            slug = qmd_path.parent.name
            if slug.startswith("_"):
                continue
            html_path = DOCS_DIR / "counties" / slug / "index.html"
            if html_path.exists():
                inject_into_html(html_path, build_county_hub_schema(qmd_path, html_path, slug))
                count += 1

    print(f"Injected JSON-LD structured data into {count} HTML page(s)")


if __name__ == "__main__":
    main()
