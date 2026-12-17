#!/usr/bin/env python3
"""Normalize canonical URLs and sitemap <loc> entries to clean trailing-slash URLs."""

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
SITEMAP_PATH = DOCS_DIR / "sitemap.xml"

CANONICAL_TAG_RE = re.compile(
    r'(<link\b[^>]*\brel=["\']canonical["\'][^>]*>)',
    re.IGNORECASE,
)
HREF_INDEX_RE = re.compile(
    r'(href=["\']https://36counties\.org/(?:[^"\']*/)?)(index\.html)(["\'])',
    re.IGNORECASE,
)
SITEMAP_LOC_RE = re.compile(
    r'(<loc>https://36counties\.org/(?:[^<]*/)?)(index\.html)(</loc>)',
    re.IGNORECASE,
)


def normalize_canonical_tag(match: re.Match[str]) -> str:
    tag = match.group(1)
    return HREF_INDEX_RE.sub(r"\1\3", tag)


def normalize_html_files() -> int:
    if not DOCS_DIR.exists():
        return 0

    updated = 0
    for html_path in DOCS_DIR.rglob("*.html"):
        if "site_libs" in html_path.relative_to(DOCS_DIR).parts:
            continue
        text = html_path.read_text(encoding="utf-8")
        new_text = CANONICAL_TAG_RE.sub(normalize_canonical_tag, text)
        if new_text != text:
            html_path.write_text(new_text, encoding="utf-8")
            updated += 1
    return updated


def normalize_sitemap() -> int:
    if not SITEMAP_PATH.exists():
        return 0

    text = SITEMAP_PATH.read_text(encoding="utf-8")
    new_text, count = SITEMAP_LOC_RE.subn(r"\1\3", text)
    if new_text != text:
        SITEMAP_PATH.write_text(new_text, encoding="utf-8")
    return count


def main() -> None:
    html_count = normalize_html_files()
    sitemap_count = normalize_sitemap()
    print(
        f"Normalized canonical URLs in {html_count} HTML file(s) "
        f"and {sitemap_count} sitemap <loc> entry/entries"
    )


if __name__ == "__main__":
    main()
