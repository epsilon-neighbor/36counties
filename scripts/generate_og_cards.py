#!/usr/bin/env python3
"""
Generate 1200x630 OpenGraph social cards for 36counties.org briefs.

Reads YAML front matter (`title`, `so_what`, `topic`) from each
`projects/*/index.qmd` (skipping `_template-*` folders) and writes
a clean editorial PNG to `assets/og/<slug>.png`.
"""

from pathlib import Path
import re
import yaml
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PROJECTS_DIR = ROOT / "projects"
OUT_DIR = ROOT / "assets" / "og"

WIDTH = 1200
HEIGHT = 630

# 36 Counties palette (warm off-white canvas, deep civic navy ink, apricot accent)
BG_COLOR = "#F8F7F4"
NAVY = "#1B2A4A"
SLATE = "#334155"
MUTED = "#64748B"
APRICOT = "#C05621"
PINE = "#1B5E3F"
RULE_LIGHT = "#E2DFD7"


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont:
    for path in candidates:
        p = Path(path)
        if p.exists():
            return ImageFont.truetype(str(p), size=size)
    return ImageFont.load_default()


FONT_BOLD = [
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]
FONT_REG = [
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]


def parse_front_matter(qmd_path: Path) -> dict:
    text = qmd_path.read_text(encoding="utf-8")
    match = re.match(r"^---\s*\n(.*?)\n---\s*(?:\n|$)", text, re.DOTALL)
    if not match:
        return {}
    return yaml.safe_load(match.group(1)) or {}


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_width: int) -> list[str]:
    words = text.split()
    if not words:
        return []
    lines = []
    current = words[0]
    for word in words[1:]:
        candidate = f"{current} {word}"
        bbox = draw.textbbox((0, 0), candidate, font=font)
        if (bbox[2] - bbox[0]) <= max_width:
            current = candidate
        else:
            lines.append(current)
            current = word
    lines.append(current)
    return lines


def render_card(slug: str, meta: dict) -> Path:
    title = str(meta.get("title") or slug.replace("-", " ").title()).strip()
    so_what = str(meta.get("so_what") or meta.get("description") or "").strip()
    topic = str(meta.get("topic") or "OREGON PUBLIC DATA").strip().upper()
    track = str(meta.get("track") or "").strip().lower()
    accent = PINE if track in ("b", "track-b", "pine", "green") else APRICOT

    img = Image.new("RGB", (WIDTH, HEIGHT), BG_COLOR)
    draw = ImageDraw.Draw(img)

    # Top editorial accent stripe (navy + track accent lead)
    draw.rectangle([0, 0, WIDTH, 10], fill=NAVY)
    draw.rectangle([0, 0, 260, 10], fill=accent)

    margin_x = 84
    content_w = WIDTH - (margin_x * 2)

    font_topic = load_font(FONT_BOLD, 22)
    font_title = load_font(FONT_BOLD, 50)
    font_sub = load_font(FONT_REG, 30)
    font_badge = load_font(FONT_BOLD, 24)
    font_brand = load_font(FONT_BOLD, 28)
    font_tagline = load_font(FONT_REG, 22)

    # Topic kicker
    y = 66
    draw.text((margin_x, y), topic, font=font_topic, fill=accent)
    y += 46

    # Title (shrink slightly if very long so it stays balanced in <= 3 lines)
    title_lines = wrap_text(draw, title, font_title, content_w)
    if len(title_lines) > 3:
        font_title = load_font(FONT_BOLD, 44)
        title_lines = wrap_text(draw, title, font_title, content_w)

    title_line_h = int(font_title.size * 1.22)
    for line in title_lines[:3]:
        draw.text((margin_x, y), line, font=font_title, fill=NAVY)
        y += title_line_h

    # Subtle accent rule
    y += 18
    draw.rectangle([margin_x, y, margin_x + 88, y + 5], fill=accent)
    y += 28

    # So-what subtitle
    if so_what:
        sub_lines = wrap_text(draw, so_what, font_sub, content_w)
        if len(sub_lines) > 4:
            font_sub = load_font(FONT_REG, 26)
            sub_lines = wrap_text(draw, so_what, font_sub, content_w)
        sub_line_h = int(font_sub.size * 1.35)
        for line in sub_lines[:4]:
            draw.text((margin_x, y), line, font=font_sub, fill=SLATE)
            y += sub_line_h

    # Footer separator & wordmark
    footer_y = HEIGHT - 92
    draw.line([(margin_x, footer_y - 24), (WIDTH - margin_x, footer_y - 24)], fill=RULE_LIGHT, width=2)

    # Small "36" rounded badge
    badge_size = 44
    draw.rounded_rectangle(
        [margin_x, footer_y, margin_x + badge_size, footer_y + badge_size],
        radius=10,
        fill=NAVY,
    )
    draw.text((margin_x + 9, footer_y + 7), "36", font=font_badge, fill=BG_COLOR)

    # Wordmark
    draw.text((margin_x + badge_size + 14, footer_y + 5), "36counties.org", font=font_brand, fill=NAVY)

    # Right-aligned tagline
    tagline = "Oregon public data, translated"
    tb = draw.textbbox((0, 0), tagline, font=font_tagline)
    draw.text((WIDTH - margin_x - (tb[2] - tb[0]), footer_y + 9), tagline, font=font_tagline, fill=MUTED)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / f"{slug}.png"
    img.save(out_path, format="PNG", optimize=True)
    return out_path


def render_favicon_180() -> Path:
    size = 180
    img = Image.new("RGB", (size, size), NAVY)
    draw = ImageDraw.Draw(img)
    # Subtle apricot top accent bar
    draw.rectangle([0, 0, size, 12], fill=APRICOT)
    font_num = load_font(FONT_BOLD, 96)
    txt = "36"
    tb = draw.textbbox((0, 0), txt, font=font_num)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    draw.text(((size - tw) // 2 - tb[0], (size - th) // 2 - tb[1] + 4), txt, font=font_num, fill=BG_COLOR)
    out_path = ROOT / "assets" / "favicon-180.png"
    img.save(out_path, format="PNG", optimize=True)
    return out_path


def main() -> None:
    site_card = render_card(
        "site-default",
        {
            "topic": "OREGON PUBLIC DATA · 36 COUNTIES",
            "title": "Oregon Public Data, Translated Into Plain Language",
            "so_what": "Independent, reproducible data briefs and interactive county lookups built from official Oregon agency datasets.",
        },
    )
    print(f"Generated {site_card.relative_to(ROOT)}")

    fav = render_favicon_180()
    print(f"Generated {fav.relative_to(ROOT)}")

    qmd_files = sorted(PROJECTS_DIR.glob("*/index.qmd"))
    generated = []
    for qmd in qmd_files:
        slug = qmd.parent.name
        if slug.startswith("_"):
            continue
        meta = parse_front_matter(qmd)
        out = render_card(slug, meta)
        generated.append(out)
        print(f"Generated {out.relative_to(ROOT)}")

    if not generated:
        print("No brief index.qmd files found under projects/.")


if __name__ == "__main__":
    main()
