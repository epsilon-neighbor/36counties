#!/usr/bin/env python3
"""Create Buttondown draft emails for newly added or [notify]-flagged 36 Counties briefs."""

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
from pathlib import Path
from typing import Any

import yaml

BUTTONDOWN_EMAILS_URL = "https://api.buttondown.com/v1/emails"
BUTTONDOWN_DRAFTS_UI = "https://buttondown.com/emails?status=draft"
SITE_BASE_URL = "https://36counties.org"
GITHUB_REPO_URL = "https://github.com/epsilon-neighbor/36counties"
BRIEF_PATH_RE = re.compile(r"^projects/([^/_][^/]*/index|[^/_][^/]*)\.qmd$")


def is_brief_path(path_str: str) -> bool:
    """Return True only for primary brief .qmd files under projects/."""
    normalized = path_str.replace("\\", "/").lstrip("./")
    return bool(BRIEF_PATH_RE.match(normalized))


def normalize_text(value: str) -> str:
    """Normalize whitespace and apostrophes for duplicate-title matching."""
    cleaned = value.replace("\u2019", "'").replace("\u2018", "'")
    return re.sub(r"\s+", " ", cleaned).strip().lower()


def normalize_url(url: str) -> str:
    """Normalize URL for case-insensitive matching with or without trailing slash."""
    return url.strip().rstrip("/").lower()


def parse_front_matter(qmd_path: Path) -> dict[str, Any]:
    """Extract YAML front matter from a Quarto .qmd file."""
    text = qmd_path.read_text(encoding="utf-8")
    match = re.match(r"^---\s*\n(.*?)\n---\s*(?:\n|$)", text, re.DOTALL)
    if not match:
        return {}
    data = yaml.safe_load(match.group(1))
    return data if isinstance(data, dict) else {}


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


def extract_brief_metadata(path_str: str, repo_root: Path) -> dict[str, Any]:
    """Extract title, summary, public URL, GitHub URL, and CSV links for a brief."""
    rel_path = path_str.replace("\\", "/").lstrip("./")
    qmd_path = repo_root / rel_path
    if not qmd_path.exists():
        raise FileNotFoundError(f"Brief file not found: {qmd_path}")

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

    title = str(fm.get("title") or "").strip()
    description = str(
        fm.get("description") or fm.get("so_what") or fm.get("subtitle") or ""
    ).strip()

    if not title or not description:
        rss_data = lookup_rss_fallback(repo_root, public_url)
        title = title or rss_data.get("title", "")
        description = description or rss_data.get("description", "")

    if not title:
        title = slug.replace("-", " ").title()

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
        "description": description,
        "date": str(fm.get("date") or "").strip(),
        "url": public_url,
        "github_url": github_url,
        "csv_links": csv_links,
    }


def build_email_payload(meta: dict[str, Any], is_update: bool) -> dict[str, str]:
    """Build the Buttondown API payload, always forcing status='draft'."""
    title = meta["title"]
    topic = meta.get("topic", "")
    url = meta["url"]
    description = meta["description"]
    github_url = meta["github_url"]
    data_repo_url = f"{SITE_BASE_URL}/data/"

    safe_title = html.escape(title, quote=False)
    safe_topic = html.escape(topic, quote=False)
    safe_description = html.escape(description, quote=False)
    safe_url = html.escape(url, quote=True)
    safe_github_url = html.escape(github_url, quote=True)
    safe_data_repo_url = html.escape(data_repo_url, quote=True)

    subject_prefix = "Updated 36 Counties Brief" if is_update else "New 36 Counties Brief"
    lead_line = (
        "<p>An updated Oregon public data brief is now live on <strong>36 Counties</strong>.</p>"
        if is_update
        else "<p>A new Oregon public data brief is now live on <strong>36 Counties</strong>.</p>"
    )

    body_lines = [
        "<!-- buttondown-editor-mode: fancy -->",
        lead_line,
    ]
    if safe_topic:
        body_lines.append(
            f'<p style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#475569;margin-bottom:4px;">{safe_topic}</p>'
        )
    body_lines.append(f"<h2>{safe_title}</h2>")
    if safe_description:
        body_lines.append(f"<p>{safe_description}</p>")

    body_lines.extend([
        f'<p><strong><a href="{safe_url}">Read the full data brief and explore the data &rarr;</a></strong></p>',
        f'<p>Cleaned CSV datasets and codebooks are available in the <a href="{safe_data_repo_url}">Public Data Repository</a>, and all R preparation scripts are public on <a href="{safe_github_url}">GitHub</a>.</p>',
    ])

    return {
        "subject": f"{subject_prefix}: {title}",
        "body": "\n".join(body_lines),
        "status": "draft",
        "canonical_url": url,
    }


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
        "User-Agent": "36counties-github-action/1.0",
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


def find_duplicate_email(api_key: str, title: str, url: str) -> dict[str, Any] | None:
    """Return an existing non-deleted Buttondown email matching title or URL, if any."""
    norm_title = normalize_text(title)
    norm_url = normalize_url(url)

    next_url: str | None = BUTTONDOWN_EMAILS_URL
    pages = 0
    while next_url and pages < 25:
        pages += 1
        data = api_request(next_url, api_key, method="GET")
        for email in data.get("results", []):
            status = str(email.get("status") or "").lower()
            if status == "deleted":
                continue
            subject = str(email.get("subject") or "")
            body = str(email.get("body") or "")
            haystack_text = normalize_text(f"{subject}\n{body}")
            haystack_raw = f"{subject}\n{body}".lower()
            if norm_url in haystack_raw or (norm_title and norm_title in haystack_text):
                return email
        next_url = data.get("next")
    return None


def create_buttondown_draft(api_key: str, payload: dict[str, str]) -> dict[str, Any]:
    """Create a Buttondown draft email; strictly enforces status == 'draft'."""
    assert payload.get("status") == "draft", "Safety violation: status must be 'draft'"
    return api_request(BUTTONDOWN_EMAILS_URL, api_key, method="POST", payload=payload)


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
    parser.add_argument("--modified", nargs="*", default=[], help="Modified brief .qmd paths (with [notify])")
    parser.add_argument("--notify", action="store_true", help="Commit message contained [notify]")
    parser.add_argument("--dry-run", action="store_true", help="Print payloads without calling Buttondown API")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    repo_root = Path.cwd()

    added_paths = [p for p in dict.fromkeys(args.added) if is_brief_path(p)]
    added_set = set(added_paths)
    modified_paths = (
        [p for p in dict.fromkeys(args.modified) if is_brief_path(p) and p not in added_set]
        if args.notify
        else []
    )

    candidates: list[tuple[str, bool]] = [(p, False) for p in added_paths] + [
        (p, True) for p in modified_paths
    ]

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

    for path_str, is_update in candidates:
        meta = extract_brief_metadata(path_str, repo_root)
        payload = build_email_payload(meta, is_update=is_update)

        if args.dry_run:
            print(f"\n--- DRY RUN ({path_str}) ---")
            print(json.dumps(payload, indent=2, ensure_ascii=False))
            summary_lines.append(
                f"| [{meta['title']}]({meta['url']}) | Dry run (`status={payload['status']}`) | {payload['subject']} |"
            )
            continue

        if not args.notify:
            existing = find_duplicate_email(api_key, meta["title"], meta["url"])
            if existing is not None:
                existing_status = existing.get("status", "unknown")
                existing_id = existing.get("id", "")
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
        f"[Review drafts in Buttondown]({BUTTONDOWN_DRAFTS_UI})",
    ])
    write_step_summary(summary_lines)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
