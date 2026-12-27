#!/usr/bin/env python3
"""Create or refresh Buttondown draft emails for 36 Counties briefs.

Safety invariant:
- Every POST and PATCH strictly enforces status == "draft".
- Sent or scheduled emails are never modified; only existing unsent drafts
  matching a brief may be updated in place.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

try:
    import yaml  # type: ignore
except ImportError:  # pragma: no cover - fallback for minimal local Python envs
    yaml = None

BUTTONDOWN_EMAILS_URL = "https://api.buttondown.com/v1/emails"
BUTTONDOWN_DRAFTS_UI = "https://buttondown.com/emails?status=draft"
SITE_BASE_URL = "https://36counties.org"
GITHUB_REPO_URL = "https://github.com/epsilon-neighbor/36counties"
BRIEF_PATH_RE = re.compile(r"^projects/([^/_][^/]*/index|[^/_][^/]*)\.qmd$")

# Brand tokens (mirrors styles/theme.scss)
PALETTE = {
    "canvas": "#F8F7F4",
    "surface_alt": "#F2F0EB",
    "border": "#E4E1DA",
    "ink": "#18181B",
    "ink_body": "#3F3F46",
    "ink_muted": "#52525B",
    "navy": "#1E293B",
    "slate": "#475569",
    "track_a": "#C05621",  # Terracotta / Apricot (Civic & Policy)
    "track_b": "#1B5E3F",  # Oregon Pine (Land & Place)
}

MAX_TAKEAWAYS = 3


def is_brief_path(path_str: str) -> bool:
    """Return True only for primary brief .qmd files under projects/."""
    normalized = path_str.replace("\\", "/").lstrip("./")
    return bool(BRIEF_PATH_RE.match(normalized))


def resolve_brief_path(slug_or_path: str, repo_root: Path) -> str:
    """Resolve a brief slug (e.g. 'oregon-snap') or relative path to a brief .qmd path."""
    cleaned = slug_or_path.strip().replace("\\", "/").lstrip("./")
    if is_brief_path(cleaned):
        return cleaned
    candidate_dir = f"projects/{cleaned}/index.qmd"
    if (repo_root / candidate_dir).exists():
        return candidate_dir
    candidate_file = f"projects/{cleaned}.qmd"
    if (repo_root / candidate_file).exists():
        return candidate_file
    raise FileNotFoundError(
        f"Could not find brief for '{slug_or_path}' (tried '{candidate_dir}' and '{candidate_file}')."
    )


def normalize_text(value: str) -> str:
    """Normalize whitespace and apostrophes for duplicate-title matching."""
    cleaned = value.replace("\u2019", "'").replace("\u2018", "'")
    return re.sub(r"\s+", " ", cleaned).strip().lower()


def normalize_url(url: str) -> str:
    """Normalize URL for case-insensitive matching with or without trailing slash."""
    return url.strip().rstrip("/").lower()


def collapse_ws(value: str) -> str:
    """Collapse internal whitespace cleanly."""
    return re.sub(r"\s+", " ", value).strip()


def _fallback_parse_yaml(block: str) -> dict[str, Any]:
    """Minimal fallback parser for flat YAML front matter when PyYAML is absent."""
    result: dict[str, Any] = {}
    current_list_key: str | None = None
    for raw_line in block.splitlines():
        line = raw_line.rstrip()
        if not line or line.lstrip().startswith("#"):
            continue
        if re.match(r"^\s+-\s+", line) and current_list_key:
            item = re.sub(r"^\s+-\s+", "", line).strip().strip('"').strip("'")
            result.setdefault(current_list_key, []).append(item)
            continue
        m = re.match(r"^([A-Za-z0-9_-]+):\s*(.*)$", line)
        if not m:
            current_list_key = None
            continue
        key, val = m.group(1), m.group(2).strip()
        if not val:
            result[key] = []
            current_list_key = key
        else:
            current_list_key = None
            if (val.startswith('"') and val.endswith('"')) or (
                val.startswith("'") and val.endswith("'")
            ):
                val = val[1:-1]
            result[key] = val
    return result


def parse_front_matter(qmd_path: Path) -> dict[str, Any]:
    """Extract YAML front matter from a Quarto .qmd file."""
    text = qmd_path.read_text(encoding="utf-8")
    match = re.match(r"^---\s*\n(.*?)\n---\s*(?:\n|$)", text, re.DOTALL)
    if not match:
        return {}
    block = match.group(1)
    if yaml is not None:
        data = yaml.safe_load(block)
        return data if isinstance(data, dict) else {}
    return _fallback_parse_yaml(block)


def extract_data_slug(qmd_text: str, brief_slug: str, repo_root: Path) -> str | None:
    """Extract verified /data/<slug>/ directory from source_banner() or brief slug."""
    m = re.search(r'data_slug\s*=\s*["\']([^"\']+)["\']', qmd_text)
    candidates: list[str] = []
    if m:
        candidates.append(m.group(1).strip())
    candidates.extend([brief_slug, f"oregon-{brief_slug}"])

    for cand in dict.fromkeys(candidates):
        if cand and (repo_root / "data" / cand / "index.qmd").exists():
            return cand
    return None


class RenderedBriefHTMLParser(HTMLParser):
    """Extract rendered In Plain Language takeaway cards and latest changelog item."""

    VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "wbr"}
    SAFE_INLINE_TAGS = {"strong", "b", "em", "i", "code"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        # Takeaways tracking
        self._in_takeaways = False
        self._takeaways_depth = 0
        self._in_card = False
        self._card_depth = 0
        self._in_title = False
        self._title_depth = 0
        self._in_detail = False
        self._detail_depth = 0
        self._in_tk_li = False
        self._tk_li_depth = 0
        self._title_buf: list[str] = []
        self._detail_buf: list[str] = []
        self._li_buf: list[str] = []

        # Changelog tracking
        self._in_changelog = False
        self._changelog_depth = 0
        self._in_cl_li = False
        self._cl_li_depth = 0
        self._cl_buf: list[str] = []

        self.cards: list[dict[str, str]] = []
        self.fallback_bullets: list[str] = []
        self.changelog_items: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = {k: (v or "") for k, v in attrs}
        classes = set(attr_map.get("class", "").split())
        elem_id = attr_map.get("id", "")
        is_void = tag in self.VOID_TAGS

        # Enter .takeaways container
        if not self._in_takeaways and "takeaways" in classes:
            self._in_takeaways = True
            self._takeaways_depth = 1 if not is_void else 0
            return

        if self._in_takeaways:
            if not is_void:
                self._takeaways_depth += 1

            if not self._in_card and "takeaway-card" in classes:
                self._in_card = True
                self._card_depth = 1 if not is_void else 0
                self._title_buf = []
                self._detail_buf = []
                return

            if self._in_card:
                if not is_void:
                    self._card_depth += 1
                if not self._in_title and "tk-title" in classes:
                    self._in_title = True
                    self._title_depth = 1 if not is_void else 0
                    return
                if not self._in_detail and "tk-detail" in classes:
                    self._in_detail = True
                    self._detail_depth = 1 if not is_void else 0
                    return
                if self._in_title and not is_void:
                    self._title_depth += 1
                elif self._in_detail:
                    if not is_void:
                        self._detail_depth += 1
                    if tag in self.SAFE_INLINE_TAGS:
                        self._detail_buf.append(f"<{tag}>")
                return

            # Fallback plain <li> bullets inside .takeaways (if no .takeaway-card)
            if not self._in_tk_li and tag == "li":
                self._in_tk_li = True
                self._tk_li_depth = 1
                self._li_buf = []
                return
            if self._in_tk_li:
                if not is_void:
                    self._tk_li_depth += 1
                if tag in self.SAFE_INLINE_TAGS:
                    self._li_buf.append(f"<{tag}>")
                return

        # Enter #changelog section
        if not self._in_changelog and elem_id == "changelog":
            self._in_changelog = True
            self._changelog_depth = 1 if not is_void else 0
            return

        if self._in_changelog:
            if not is_void:
                self._changelog_depth += 1
            if not self._in_cl_li and tag == "li":
                self._in_cl_li = True
                self._cl_li_depth = 1
                self._cl_buf = []
                return
            if self._in_cl_li and not is_void:
                self._cl_li_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag in self.VOID_TAGS:
            return

        if self._in_takeaways:
            if self._in_card:
                if self._in_title:
                    self._title_depth -= 1
                    if self._title_depth <= 0:
                        self._in_title = False
                elif self._in_detail:
                    if self._detail_depth > 1 and tag in self.SAFE_INLINE_TAGS:
                        self._detail_buf.append(f"</{tag}>")
                    self._detail_depth -= 1
                    if self._detail_depth <= 0:
                        self._in_detail = False

                self._card_depth -= 1
                if self._card_depth <= 0:
                    title_text = collapse_ws("".join(self._title_buf))
                    detail_html = collapse_ws("".join(self._detail_buf))
                    if title_text or detail_html:
                        self.cards.append({"title": title_text, "detail_html": detail_html})
                    self._in_card = False
            elif self._in_tk_li:
                if self._tk_li_depth > 1 and tag in self.SAFE_INLINE_TAGS:
                    self._li_buf.append(f"</{tag}>")
                self._tk_li_depth -= 1
                if self._tk_li_depth <= 0:
                    bullet_html = collapse_ws("".join(self._li_buf))
                    if bullet_html:
                        self.fallback_bullets.append(bullet_html)
                    self._in_tk_li = False

            self._takeaways_depth -= 1
            if self._takeaways_depth <= 0:
                self._in_takeaways = False
            return

        if self._in_changelog:
            if self._in_cl_li:
                self._cl_li_depth -= 1
                if self._cl_li_depth <= 0:
                    item_text = collapse_ws("".join(self._cl_buf))
                    if item_text:
                        self.changelog_items.append(item_text)
                    self._in_cl_li = False
            self._changelog_depth -= 1
            if self._changelog_depth <= 0:
                self._in_changelog = False

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self._title_buf.append(data)
        elif self._in_detail:
            self._detail_buf.append(html.escape(data, quote=False))
        elif self._in_tk_li:
            self._li_buf.append(html.escape(data, quote=False))
        elif self._in_cl_li:
            self._cl_buf.append(data)


def extract_rendered_html_details(repo_root: Path, rel_path: str) -> dict[str, Any]:
    """Read rendered docs/projects/... HTML to extract evaluated takeaways and changelog."""
    parts = rel_path.split("/")
    if len(parts) == 3 and parts[2] == "index.qmd":
        html_path = repo_root / "docs" / "projects" / parts[1] / "index.html"
    else:
        html_path = repo_root / "docs" / "projects" / f"{Path(parts[-1]).stem}.html"

    if not html_path.exists():
        return {"takeaways": [], "fallback_bullets": [], "latest_changelog": ""}

    parser = RenderedBriefHTMLParser()
    parser.feed(html_path.read_text(encoding="utf-8"))
    parser.close()
    return {
        "takeaways": parser.cards,
        "fallback_bullets": parser.fallback_bullets,
        "latest_changelog": parser.changelog_items[0] if parser.changelog_items else "",
    }


def lookup_rss_fallback(repo_root: Path, public_url: str) -> dict[str, str]:
    """Fall back to docs/index.xml if front matter is missing title or description."""
    rss_path = repo_root / "docs" / "index.xml"
    if not rss_path.exists():
        return {}
    try:
        tree = ET.parse(rss_path)
    except ET.ParseError:
        return {}

    target = normalize_url(public_url)
    for item in tree.findall("./channel/item"):
        link_el = item.find("link")
        if link_el is None or not link_el.text:
            continue
        if normalize_url(link_el.text) == target:
            title_el = item.find("title")
            desc_el = item.find("description")
            return {
                "title": (title_el.text or "").strip() if title_el is not None else "",
                "description": (desc_el.text or "").strip() if desc_el is not None else "",
            }
    return {}


def resolve_track(fm: dict[str, Any]) -> str:
    """Return editorial track ('a' or 'b') from front matter."""
    raw_track = str(fm.get("track") or "").strip().lower()
    if raw_track == "b":
        return "b"
    body_classes = str(fm.get("body-classes") or "").lower()
    if "track-b" in body_classes:
        return "b"
    return "a"


def extract_brief_metadata(path_str: str, repo_root: Path) -> dict[str, Any]:
    """Extract front matter, links, rendered takeaways, and changelog for a brief."""
    rel_path = path_str.replace("\\", "/").lstrip("./")
    qmd_path = repo_root / rel_path
    if not qmd_path.exists():
        raise FileNotFoundError(f"Brief file not found: {qmd_path}")

    qmd_text = qmd_path.read_text(encoding="utf-8")
    fm = parse_front_matter(qmd_path)
    parts = rel_path.split("/")

    if len(parts) == 3 and parts[2] == "index.qmd":
        slug = parts[1]
        public_url = f"{SITE_BASE_URL}/projects/{slug}/"
        github_url = f"{GITHUB_REPO_URL}/tree/main/projects/{slug}"
        url_prefix = f"{SITE_BASE_URL}/projects/{slug}"
    else:
        slug = Path(parts[-1]).stem
        public_url = f"{SITE_BASE_URL}/projects/{slug}.html"
        github_url = f"{GITHUB_REPO_URL}/blob/main/{rel_path}"
        url_prefix = f"{SITE_BASE_URL}/projects"

    title = collapse_ws(str(fm.get("title") or ""))
    so_what = collapse_ws(str(fm.get("so_what") or fm.get("description") or fm.get("subtitle") or ""))
    lead_summary = collapse_ws(str(fm.get("lead_summary") or ""))
    cta = collapse_ws(str(fm.get("cta") or "")) or "Read the full data brief →"

    if not title or not so_what:
        rss_data = lookup_rss_fallback(repo_root, public_url)
        title = title or rss_data.get("title", "")
        so_what = so_what or rss_data.get("description", "")

    if not title:
        title = slug.replace("-", " ").title()

    # Avoid repeating lead_summary when it duplicates so_what
    if lead_summary and normalize_text(lead_summary) == normalize_text(so_what):
        lead_summary = ""

    data_slug = extract_data_slug(qmd_text, slug, repo_root)
    data_repo_url = (
        f"{SITE_BASE_URL}/data/{data_slug}/" if data_slug else f"{SITE_BASE_URL}/data/"
    )

    rendered = extract_rendered_html_details(repo_root, rel_path)

    resources = fm.get("resources") or []
    csv_links: list[tuple[str, str]] = []
    if isinstance(resources, list):
        for item in resources:
            name = str(item).strip()
            if name.lower().endswith(".csv"):
                csv_links.append((name, f"{url_prefix}/{name}"))

    return {
        "path": rel_path,
        "slug": slug,
        "title": title,
        "topic": str(fm.get("topic") or "").strip(),
        "track": resolve_track(fm),
        "so_what": so_what,
        "lead_summary": lead_summary,
        "cta": cta,
        "date": str(fm.get("date") or "").strip(),
        "url": public_url,
        "data_slug": data_slug,
        "data_repo_url": data_repo_url,
        "github_url": github_url,
        "csv_links": csv_links,
        "takeaways": rendered["takeaways"],
        "fallback_bullets": rendered["fallback_bullets"],
        "latest_changelog": rendered["latest_changelog"],
    }


def _render_takeaways_block(meta: dict[str, Any], accent: str) -> str:
    """Render up to MAX_TAKEAWAYS In Plain Language items in email-safe HTML."""
    cards: list[dict[str, str]] = meta.get("takeaways") or []
    fallback_bullets: list[str] = meta.get("fallback_bullets") or []

    if cards:
        selected = cards[:MAX_TAKEAWAYS]
        inner_items: list[str] = []
        for idx, card in enumerate(selected):
            margin_bottom = "0" if idx == len(selected) - 1 else "14px"
            title_html = html.escape(card.get("title", ""), quote=False)
            detail_html = card.get("detail_html", "")
            parts = [
                f'<div class="counties-takeaway" style="border-left:3px solid {accent};padding-left:12px;margin:0 0 {margin_bottom} 0;">'
            ]
            if title_html:
                parts.append(
                    f'<div style="font-size:14px;font-weight:700;line-height:1.4;color:{PALETTE["ink"]};margin:0 0 4px 0;">{title_html}</div>'
                )
            if detail_html:
                parts.append(
                    f'<div style="font-size:13.5px;line-height:1.55;color:{PALETTE["ink_muted"]};margin:0;">{detail_html}</div>'
                )
            parts.append("</div>")
            inner_items.append("".join(parts))

        return (
            f'<div class="counties-takeaways" style="margin:0 0 22px 0;background-color:{PALETTE["canvas"]};'
            f'border:1px solid {PALETTE["border"]};border-radius:6px;padding:16px 18px;">'
            f'<div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;'
            f'color:{PALETTE["slate"]};margin:0 0 12px 0;">In Plain Language</div>'
            + "".join(inner_items)
            + "</div>"
        )

    if fallback_bullets:
        selected_bullets = fallback_bullets[:MAX_TAKEAWAYS]
        bullet_lis = "".join(
            f'<li style="margin:0 0 8px 0;font-size:13.5px;line-height:1.55;color:{PALETTE["ink_muted"]};">{b}</li>'
            for b in selected_bullets
        )
        return (
            f'<div class="counties-takeaways" style="margin:0 0 22px 0;background-color:{PALETTE["canvas"]};'
            f'border:1px solid {PALETTE["border"]};border-radius:6px;padding:16px 18px;">'
            f'<div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;'
            f'color:{PALETTE["slate"]};margin:0 0 10px 0;">In Plain Language</div>'
            f'<ul style="margin:0;padding-left:18px;">{bullet_lis}</ul>'
            f"</div>"
        )

    return ""


def build_email_payload(meta: dict[str, Any], is_update: bool) -> dict[str, str]:
    """Build the Buttondown API payload, always forcing status='draft'."""
    title = meta["title"]
    topic = meta.get("topic", "")
    track = meta.get("track", "a")
    accent = PALETTE["track_b"] if track == "b" else PALETTE["track_a"]
    so_what = meta.get("so_what", "")
    lead_summary = meta.get("lead_summary", "")
    cta = meta.get("cta", "Read the full data brief →")
    url = meta["url"]
    data_repo_url = meta["data_repo_url"]
    github_url = meta["github_url"]
    latest_changelog = meta.get("latest_changelog", "")

    safe_topic = html.escape(topic, quote=False)
    safe_so_what = html.escape(so_what, quote=False)
    safe_lead_summary = html.escape(lead_summary, quote=False)
    safe_cta = html.escape(cta, quote=False)
    safe_url = html.escape(url, quote=True)
    safe_data_repo_url = html.escape(data_repo_url, quote=True)
    safe_github_url = html.escape(github_url, quote=True)
    safe_changelog = html.escape(latest_changelog, quote=False)

    subject = f"Updated: {title}" if is_update else title

    # Markdown/HTML mode preserves inline styles across Gmail, Apple Mail, and Outlook
    # (Fancy mode strips unsupported HTML/CSS attributes).
    body_parts: list[str] = ["<!-- buttondown-editor-mode: plaintext -->"]

    if is_update:
        update_text = (
            safe_changelog
            if safe_changelog
            else "This brief has been refreshed with newly released public records."
        )
        body_parts.append(
            f'<div class="counties-update-note" style="margin:0 0 16px 0;background-color:{PALETTE["surface_alt"]};'
            f'border:1px solid {PALETTE["border"]};border-left:3px solid {PALETTE["navy"]};'
            f'border-radius:4px;padding:10px 14px;font-size:13px;line-height:1.5;color:{PALETTE["ink_body"]};">'
            f'<strong style="color:{PALETTE["navy"]};">What\'s updated:</strong> {update_text}'
            f"</div>"
        )

    if safe_topic:
        body_parts.append(
            f'<p class="counties-eyebrow" style="margin:0 0 10px 0;font-size:11px;font-weight:700;'
            f'letter-spacing:0.08em;text-transform:uppercase;color:{accent};">{safe_topic}</p>'
        )

    if safe_so_what:
        body_parts.append(
            f'<p class="counties-lead" style="margin:0 0 12px 0;font-size:16px;font-weight:600;'
            f'line-height:1.45;color:{PALETTE["ink"]};">{safe_so_what}</p>'
        )

    if safe_lead_summary:
        body_parts.append(
            f'<p class="counties-summary" style="margin:0 0 18px 0;font-size:14.5px;'
            f'line-height:1.6;color:{PALETTE["ink_body"]};">{safe_lead_summary}</p>'
        )

    takeaways_html = _render_takeaways_block(meta, accent)
    if takeaways_html:
        body_parts.append(takeaways_html)

    # Table-backed CTA button renders reliably across Gmail, Apple Mail, and Outlook
    body_parts.append(
        '<table class="counties-cta" role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px 0;">'
        "<tr>"
        f'<td style="border-radius:6px;background-color:{PALETTE["navy"]};">'
        f'<a href="{safe_url}" style="display:inline-block;padding:11px 20px;font-size:14px;'
        f'font-weight:600;color:#FFFFFF !important;text-decoration:none;border-radius:6px;'
        f'background-color:{PALETTE["navy"]};"><span style="color:#FFFFFF !important;">{safe_cta}</span></a>'
        "</td>"
        "</tr>"
        "</table>"
    )

    data_label = "Public Data Repository" if not meta.get("data_slug") else "dataset page"
    body_parts.append(
        f'<div class="counties-data-row" style="border-top:1px solid {PALETTE["border"]};padding-top:14px;'
        f'font-size:13px;line-height:1.55;color:{PALETTE["ink_muted"]};">'
        f'<strong style="color:{PALETTE["ink"]};">Open data &amp; code:</strong> '
        f'Download the cleaned CSV and data dictionary on the '
        f'<a href="{safe_data_repo_url}" style="color:{accent};text-decoration:underline;font-weight:500;"><span style="color:{accent};">{data_label}</span></a> '
        f'or inspect the R preparation scripts on '
        f'<a href="{safe_github_url}" style="color:{accent};text-decoration:underline;font-weight:500;"><span style="color:{accent};">GitHub</span></a>.'
        f"</div>"
    )

    payload: dict[str, str] = {
        "subject": subject,
        "body": "\n\n".join(body_parts),
        "status": "draft",
        "canonical_url": url,
    }
    if so_what:
        payload["description"] = so_what

    return payload


def api_request(
    url: str,
    api_key: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Perform an authenticated JSON request to the Buttondown API."""
    headers = {
        "Authorization": f"Token {api_key}",
        "Accept": "application/json",
        "User-Agent": "36counties-github-action/2.0",
    }
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Buttondown API {method} {url} failed ({exc.code}): {err_body}") from exc


def find_matching_emails(
    api_key: str,
    title: str,
    url: str,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    """Return (existing_draft, existing_non_draft) matching brief URL or title.

    Never returns deleted emails. Prefers canonical_url/URL matches over title matches.
    """
    norm_title = normalize_text(title)
    norm_url = normalize_url(url)

    matching_draft: dict[str, Any] | None = None
    matching_other: dict[str, Any] | None = None

    next_url: str | None = BUTTONDOWN_EMAILS_URL
    pages = 0
    while next_url and pages < 25:
        pages += 1
        data = api_request(next_url, api_key, method="GET")
        for email in data.get("results", []):
            status = str(email.get("status") or "").lower()
            if status == "deleted":
                continue

            canonical = normalize_url(str(email.get("canonical_url") or ""))
            subject = str(email.get("subject") or "")
            body = str(email.get("body") or "")
            haystack_raw = f"{subject}\n{body}".lower()
            haystack_text = normalize_text(f"{subject}\n{body}")

            is_match = (
                (canonical and canonical == norm_url)
                or (norm_url in haystack_raw)
                or (bool(norm_title) and norm_title in haystack_text)
            )
            if not is_match:
                continue

            if status == "draft" and matching_draft is None:
                matching_draft = email
            elif status != "draft" and matching_other is None:
                matching_other = email

        next_url = data.get("next")

    return matching_draft, matching_other


def create_buttondown_draft(api_key: str, payload: dict[str, str]) -> dict[str, Any]:
    """Create a Buttondown draft email; strictly enforces status == 'draft'."""
    assert payload.get("status") == "draft", "Safety violation: status must be 'draft'"
    return api_request(BUTTONDOWN_EMAILS_URL, api_key, method="POST", payload=payload)


def update_buttondown_draft(
    api_key: str,
    existing_draft: dict[str, Any],
    payload: dict[str, str],
) -> dict[str, Any]:
    """Update an existing unsent Buttondown draft in place; never touches sent emails."""
    existing_status = str(existing_draft.get("status") or "").lower()
    assert existing_status == "draft", (
        f"Safety violation: refused to update non-draft email (status={existing_status!r})"
    )
    assert payload.get("status") == "draft", "Safety violation: status must remain 'draft'"
    email_id = str(existing_draft.get("id") or "").strip()
    if not email_id:
        raise ValueError("Existing draft is missing an 'id' field.")
    update_url = f"{BUTTONDOWN_EMAILS_URL}/{email_id}"
    return api_request(update_url, api_key, method="PATCH", payload=payload)


def write_step_summary(lines: list[str]) -> None:
    """Write summary Markdown to stdout and $GITHUB_STEP_SUMMARY when available."""
    text = "\n".join(lines) + "\n"
    print(text)
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as fh:
            fh.write(text)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--added", nargs="*", default=[], help="Newly added brief .qmd paths")
    parser.add_argument(
        "--modified",
        nargs="*",
        default=[],
        help="Modified brief .qmd paths (processed when --notify is passed)",
    )
    parser.add_argument(
        "--brief",
        default="",
        help="Manual dispatch target: brief slug (e.g. oregon-snap) or relative .qmd path",
    )
    parser.add_argument(
        "--is-update",
        action="store_true",
        help="Treat --brief target as a data refresh update (adds 'Updated:' prefix and changelog note)",
    )
    parser.add_argument("--notify", action="store_true", help="Commit message contained [notify]")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print payloads without calling Buttondown API",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    repo_root = Path.cwd()

    candidates: list[tuple[str, bool, bool]] = []  # (path, is_update, allow_new_after_sent)

    if args.brief:
        resolved = resolve_brief_path(args.brief, repo_root)
        candidates.append((resolved, bool(args.is_update), True))
    else:
        added_paths = [p for p in dict.fromkeys(args.added) if is_brief_path(p)]
        added_set = set(added_paths)
        modified_paths = (
            [p for p in dict.fromkeys(args.modified) if is_brief_path(p) and p not in added_set]
            if args.notify
            else []
        )
        candidates.extend((p, False, bool(args.notify)) for p in added_paths)
        candidates.extend((p, True, True) for p in modified_paths)

    if not candidates:
        write_step_summary([
            "### Buttondown Draft Check",
            "- No eligible brief `.qmd` files detected. No draft created.",
        ])
        return 0

    api_key = os.environ.get("BUTTONDOWN_API_KEY", "").strip()
    if not api_key and not args.dry_run:
        write_step_summary([
            "### Buttondown Draft Error",
            "- `BUTTONDOWN_API_KEY` secret is missing. Add it under **Settings > Secrets and variables > Actions** in GitHub.",
        ])
        print("Error: BUTTONDOWN_API_KEY environment variable is not set.", file=sys.stderr)
        return 1

    summary_lines = [
        "### Buttondown Draft Summary",
        "",
        "| Brief | Action | Subject |",
        "| --- | --- | --- |",
    ]

    for path_str, is_update, allow_new_after_sent in candidates:
        meta = extract_brief_metadata(path_str, repo_root)
        payload = build_email_payload(meta, is_update=is_update)

        if args.dry_run:
            print(f"\n--- DRY RUN ({path_str}, track={meta['track']}, is_update={is_update}) ---")
            print(json.dumps(payload, indent=2, ensure_ascii=False))
            summary_lines.append(
                f"| [{meta['title']}]({meta['url']}) | Dry run (`status={payload['status']}`, takeaways={min(len(meta['takeaways']), MAX_TAKEAWAYS)}) | {payload['subject']} |"
            )
            continue

        existing_draft, existing_other = find_matching_emails(api_key, meta["title"], meta["url"])

        if existing_draft is not None:
            updated = update_buttondown_draft(api_key, existing_draft, payload)
            updated_id = updated.get("id", existing_draft.get("id", ""))
            summary_lines.append(
                f"| [{meta['title']}]({meta['url']}) | Existing draft updated in place (id `{updated_id}`) | {payload['subject']} |"
            )
            continue

        if existing_other is not None and not allow_new_after_sent:
            existing_status = existing_other.get("status", "unknown")
            existing_id = existing_other.get("id", "")
            summary_lines.append(
                f"| [{meta['title']}]({meta['url']}) | Skipped (already exists as `{existing_status}`, id `{existing_id}`) | {payload['subject']} |"
            )
            continue

        created = create_buttondown_draft(api_key, payload)
        created_id = created.get("id", "")
        summary_lines.append(
            f"| [{meta['title']}]({meta['url']}) | Draft created (id `{created_id}`) | {payload['subject']} |"
        )

    summary_lines.extend([
        "",
        "All actions strictly create or update **unsent drafts** (`status=draft`). Nothing is sent to subscribers until you publish manually in Buttondown.",
        "",
        f"[Review drafts in Buttondown]({BUTTONDOWN_DRAFTS_UI})",
    ])
    write_step_summary(summary_lines)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
