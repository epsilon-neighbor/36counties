#!/usr/bin/env python3
"""Normalize canonical URLs, internal index.html links, and sitemap entries."""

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
INTERNAL_HREF_RE = re.compile(
    r'\bhref=(["\'])([^"\']*)\1',
    re.IGNORECASE,
)
SITEMAP_LOC_RE = re.compile(
    r'(<loc>https://36counties\.org/(?:[^<]*/)?)(index\.html)(</loc>)',
    re.IGNORECASE,
)
SITEMAP_SUBSCRIBED_RE = re.compile(
    r'\s*<url>\s*<loc>https://36counties\.org/subscribed\.html</loc>.*?</url>',
    re.DOTALL | re.IGNORECASE,
)
INDEX_SUFFIX_RE = re.compile(
    r'^(.*?)(?:^|(?<=/))index\.html([?#].*)?$',
    re.IGNORECASE,
)


def normalize_canonical_tag(match: re.Match[str]) -> str:
    tag = match.group(1)
    return HREF_INDEX_RE.sub(r"\1\3", tag)


def normalize_internal_href(match: re.Match[str]) -> str:
    quote = match.group(1)
    url = match.group(2)

    lower = url.lower()
    # Skip external hosts and non-HTTP schemes
    if lower.startswith(("mailto:", "javascript:", "tel:", "data:", "//")):
        return match.group(0)
    if lower.startswith(("http://", "https://")) and not lower.startswith("https://36counties.org/"):
        return match.group(0)

    if lower.startswith("https://36counties.org/"):
        prefix = "https://36counties.org/"
        rest = url[len(prefix):]
        suffix_match = INDEX_SUFFIX_RE.match(rest)
        if not suffix_match:
            return match.group(0)
        base, tail = suffix_match.group(1), suffix_match.group(2) or ""
        return f"href={quote}{prefix}{base}{tail}{quote}"

    suffix_match = INDEX_SUFFIX_RE.match(url)
    if not suffix_match:
        return match.group(0)

    base, tail = suffix_match.group(1), suffix_match.group(2) or ""
    if not base:
        base = "./"
    return f"href={quote}{base}{tail}{quote}"


def normalize_html_files() -> tuple[int, int]:
    if not DOCS_DIR.exists():
        return (0, 0)

    canonical_updated = 0
    href_updated = 0
    for html_path in DOCS_DIR.rglob("*.html"):
        if "site_libs" in html_path.relative_to(DOCS_DIR).parts:
            continue
        text = html_path.read_text(encoding="utf-8")
        new_text = CANONICAL_TAG_RE.sub(normalize_canonical_tag, text)
        if new_text != text:
            canonical_updated += 1
        final_text = INTERNAL_HREF_RE.sub(normalize_internal_href, new_text)
        if final_text != new_text:
            href_updated += 1
        if final_text != text:
            html_path.write_text(final_text, encoding="utf-8")
    return (canonical_updated, href_updated)


def normalize_sitemap() -> tuple[int, int]:
    if not SITEMAP_PATH.exists():
        return (0, 0)

    text = SITEMAP_PATH.read_text(encoding="utf-8")
    new_text, count = SITEMAP_LOC_RE.subn(r"\1\3", text)
    new_text, removed = SITEMAP_SUBSCRIBED_RE.subn("", new_text)
    if new_text != text:
        SITEMAP_PATH.write_text(new_text, encoding="utf-8")
    return (count, removed)


def main() -> None:
    canon_count, href_count = normalize_html_files()
    sitemap_count, removed_count = normalize_sitemap()
    print(
        f"Normalized canonical URLs in {canon_count} HTML file(s), "
        f"internal links in {href_count} HTML file(s), "
        f"{sitemap_count} sitemap <loc> entry/entries, "
        f"and removed {removed_count} excluded sitemap entry/entries"
    )


if __name__ == "__main__":
    main()
