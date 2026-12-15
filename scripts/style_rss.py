#!/usr/bin/env python3
"""Inject the human-readable XSL stylesheet into docs/index.xml after Quarto render."""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FEED_PATH = ROOT / "docs" / "index.xml"
PI = '<?xml-stylesheet type="text/xsl" href="/assets/rss.xsl"?>'


def main() -> None:
    if not FEED_PATH.exists():
        return
    text = FEED_PATH.read_text(encoding="utf-8")
    if "rss.xsl" in text:
        return
    lines = text.splitlines(keepends=True)
    if lines and lines[0].startswith("<?xml "):
        lines.insert(1, PI + "\n")
    else:
        lines.insert(0, PI + "\n")
    FEED_PATH.write_text("".join(lines), encoding="utf-8")
    print("Injected rss.xsl stylesheet into docs/index.xml")


if __name__ == "__main__":
    main()
