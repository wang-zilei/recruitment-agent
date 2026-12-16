#!/usr/bin/env python3
"""Generate transparent white-on-dark logo variants from original-color assets.

PNG inputs are converted with a luminance-based knockout so white negative space
inside seals becomes transparent instead of a solid white disc. SVG inputs keep
their geometry and have painted colors replaced with pure white.
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path

from PIL import Image, ImageChops


ROOT = Path(__file__).resolve().parents[1]
ORIGINAL_DIR = ROOT / "assets" / "universities" / "original"
WHITE_DIR = ROOT / "assets" / "universities" / "white"
SUPPORTED_SUFFIXES = {".png", ".svg"}


def ink_floor(min_channel: Image.Image, alpha: Image.Image) -> int:
    """Return the 5th-percentile channel value among visible non-white pixels."""
    visible_mask = alpha.point(lambda value: 255 if value > 128 else 0)
    visible = Image.composite(
        min_channel,
        Image.new("L", min_channel.size, 245),
        visible_mask,
    )
    histogram = visible.histogram()
    counts = [histogram[value] if value < 230 else 0 for value in range(256)]
    total = sum(counts)
    if total == 0:
        return 0

    target = total * 0.05
    running = 0
    for value, count in enumerate(counts):
        running += count
        if running >= target:
            return value
    return 0


def make_white_png(source: Path, destination: Path) -> tuple[int, int]:
    """Turn any dark or colored ink into opaque white while preserving edges."""
    image = Image.open(source).convert("RGBA")
    red, green, blue, alpha = image.split()
    min_channel = ImageChops.darker(ImageChops.darker(red, green), blue)

    floor = ink_floor(min_channel, alpha)
    denominator = max(60, 255 - floor)
    lookup = [
        max(0, min(255, round((255 - value) * 255 / denominator)))
        for value in range(256)
    ]
    coverage = min_channel.point(lookup)
    output_alpha = ImageChops.multiply(alpha, coverage)
    output_alpha = output_alpha.point(lambda value: 0 if value <= 2 else value)

    result = Image.new("RGBA", image.size, (255, 255, 255, 0))
    result.putalpha(output_alpha)
    destination.parent.mkdir(parents=True, exist_ok=True)
    result.save(destination, optimize=True)
    return result.size


def whiten_svg_text(source_text: str) -> str:
    """Replace painted SVG fills and strokes with pure white, keeping geometry."""
    output = re.sub(
        r'(?i)((?:fill|stroke)\s*=\s*["\'])(?!\s*(?:none|transparent|url\())([^"\']+)(["\'])',
        r"\1#FFFFFF\3",
        source_text,
    )
    output = re.sub(
        r"(?i)((?:fill|stroke)\s*:\s*)(?!\s*(?:none|transparent|url\())#?[0-9a-f]{3,8}\b",
        r"\1#FFFFFF",
        output,
    )
    output = re.sub(r"(?i)#[0-9a-f]{6}\b", "#FFFFFF", output)
    return output


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--only",
        help="Comma-separated logo slugs to regenerate, for example fudan-university",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    selected = {
        slug.strip()
        for slug in (args.only or "").split(",")
        if slug.strip()
    }
    sources = sorted(
        path
        for path in ORIGINAL_DIR.iterdir()
        if path.is_file() and path.suffix.lower() in SUPPORTED_SUFFIXES
    )
    if selected:
        sources = [path for path in sources if path.stem in selected]
        missing = selected - {path.stem for path in sources}
        if missing:
            raise SystemExit(f"Unknown logo slug(s): {', '.join(sorted(missing))}")

    WHITE_DIR.mkdir(parents=True, exist_ok=True)
    expected_names: set[str] = set()

    for source in sources:
        destination = WHITE_DIR / source.name
        expected_names.add(source.name)
        if source.suffix.lower() == ".png":
            width, height = make_white_png(source, destination)
            print(f"white {source.name} ({width}x{height})")
        else:
            text = source.read_text(encoding="utf-8")
            destination.write_text(whiten_svg_text(text), encoding="utf-8")
            print(f"white {source.name} (svg)")

    if not selected:
        for extra in WHITE_DIR.iterdir():
            if extra.is_file() and extra.name not in expected_names:
                extra.unlink()
                print(f"removed orphan {extra.name}")


if __name__ == "__main__":
    main()
