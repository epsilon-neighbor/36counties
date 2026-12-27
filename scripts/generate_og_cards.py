#!/usr/bin/env python3
"""
Generate 1200x630 OpenGraph social cards for 36counties.org briefs.

Reads YAML front matter (`title`, `so_what`, `topic`) from each
`projects/*/index.qmd` (skipping `_template-*` folders) and writes
a clean editorial PNG to `assets/og/<slug>.png`.
"""

import argparse
from pathlib import Path
import re
from PIL import Image, ImageDraw, ImageFont

try:
    import yaml
except ImportError:
    yaml = None

ROOT = Path(__file__).resolve().parent.parent
PROJECTS_DIR = ROOT / "projects"
OUT_DIR = ROOT / "assets" / "og"

WIDTH = 1200
HEIGHT = 630

# 36 Counties palette (warm off-white canvas, deep civic navy ink, apricot accent)
BG_COLOR = "#F8F7F4"
NAVY = "#1B2A4A"
HEX_NAVY = "#1E293B"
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


def render_hex_icon(
    size: int,
    out_path: Path,
    *,
    padding_ratio: float = 0.08,
    transparent: bool = False,
) -> Path:
    """Render the Floating Full-Bleed Hex mark (matching assets/favicon.svg) at 4x supersampling."""
    scale = 4
    hi = size * scale
    mode = "RGBA" if transparent else "RGB"
    bg = (0, 0, 0, 0) if transparent else BG_COLOR
    img = Image.new(mode, (hi, hi), bg)
    draw = ImageDraw.Draw(img)

    # Map SVG viewBox (0..64) into padded square canvas
    pad = hi * padding_ratio
    span = hi - (2.0 * pad)

    def pt(x: float, y: float) -> tuple[float, float]:
        return (pad + (x / 64.0) * span, pad + (y / 64.0) * span)

    top_poly = [pt(32, 2), pt(58, 17), pt(32, 32), pt(6, 17)]
    left_poly = [pt(6, 17), pt(32, 32), pt(32, 62), pt(6, 47)]
    right_poly = [pt(58, 17), pt(58, 47), pt(32, 62), pt(32, 32)]

    draw.polygon(top_poly, fill=APRICOT)
    draw.polygon(left_poly, fill=HEX_NAVY)
    draw.polygon(right_poly, fill=PINE)

    # Crisp internal Y-seam matching SVG stroke-width="2.8" in 64-unit space
    # Extend endpoints slightly beyond outer vertices to avoid 1px corner notches
    seam_w = max(2, int(round((2.8 / 64.0) * span)))
    seam_color = (0, 0, 0, 0) if transparent else BG_COLOR
    center = pt(32, 32)
    for endpoint in (pt(3.5, 15.5), pt(60.5, 15.5), pt(32, 64.5)):
        draw.line([center, endpoint], fill=seam_color, width=seam_w)

    # Center join cap so the three internal seams meet smoothly
    r = seam_w * 0.5
    draw.ellipse([center[0] - r, center[1] - r, center[0] + r, center[1] + r], fill=seam_color)

    out_img = img.resize((size, size), resample=Image.Resampling.LANCZOS)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_img.save(out_path, format="PNG", optimize=True)
    return out_path


def render_favicon_180() -> Path:
    """180x180 Apple touch icon & JSON-LD publisher logo on Warm Paper background."""
    return render_hex_icon(
        180,
        ROOT / "assets" / "favicon-180.png",
        padding_ratio=0.09,
        transparent=False,
    )


def render_favicon_512() -> Path:
    """512x512 high-resolution transparent PNG for Buttondown and social profiles."""
    return render_hex_icon(
        512,
        ROOT / "assets" / "favicon-512.png",
        padding_ratio=0.04,
        transparent=True,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate OG social cards and Hex favicon PNGs.")
    parser.add_argument(
        "--favicons-only",
        action="store_true",
        help="Only regenerate assets/favicon-180.png and assets/favicon-512.png",
    )
    args = parser.parse_args()

    fav180 = render_favicon_180()
    print(f"Generated {fav180.relative_to(ROOT)}")
    fav512 = render_favicon_512()
    print(f"Generated {fav512.relative_to(ROOT)}")

    if args.favicons_only:
        return

    if yaml is None:
        raise RuntimeError("PyYAML is required to generate OpenGraph cards.")

    site_card = render_card(
        "site-default",
        {
            "topic": "OREGON PUBLIC DATA · 36 COUNTIES",
            "title": "Oregon Public Data, Translated Into Plain Language",
            "so_what": "Independent, reproducible data briefs and interactive county lookups built from official Oregon agency datasets.",
        },
    )
    print(f"Generated {site_card.relative_to(ROOT)}")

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
