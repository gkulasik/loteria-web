#!/usr/bin/env python3
"""Generate square PWA icons for installability (Android/Chrome need 192 + 512,
plus a maskable variant with safe-zone padding).

The icon is an owned brand mark: a large "L" in the app's display font
(Alfa Slab One) on the warm desert theme background — no third-party artwork,
so it's safe on a public install.

Requires fonttools (to convert the bundled woff2 to ttf) + Pillow. Run from repo
root:  python3 scripts/icons.py
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_WOFF2 = os.path.join(ROOT, "public", "fonts", "alfa-slab.woff2")
OUT = os.path.join(ROOT, "public", "icons")
os.makedirs(OUT, exist_ok=True)

# Warm desert palette (matches styles.css)
BG_TOP = (61, 32, 20)      # deep terracotta-brown
BG_BOT = (26, 20, 16)      # #1a1410
GOLD = (233, 179, 74)      # ochre/gold used for the wordmark


def _ttf() -> str:
    """Convert the bundled woff2 to a ttf Pillow can load."""
    ttf = "/tmp/alfa-slab.ttf"
    if not os.path.exists(ttf):
        from fontTools.ttLib import TTFont
        f = TTFont(FONT_WOFF2)
        f.flavor = None
        f.save(ttf)
    return ttf


def _bg(size: int) -> Image.Image:
    """Vertical warm gradient background."""
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        t = y / max(1, size - 1)
        r = int(BG_TOP[0] + (BG_BOT[0] - BG_TOP[0]) * t)
        g = int(BG_TOP[1] + (BG_BOT[1] - BG_TOP[1]) * t)
        b = int(BG_TOP[2] + (BG_BOT[2] - BG_TOP[2]) * t)
        for x in range(size):
            px[x, y] = (r, g, b)
    return img


def make(size: int, glyph_frac: float, name: str) -> None:
    img = _bg(size)
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype(_ttf(), int(size * glyph_frac))
    # center the "L" glyph using its tight bbox
    bbox = draw.textbbox((0, 0), "L", font=font)
    gw, gh = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = (size - gw) / 2 - bbox[0]
    y = (size - gh) / 2 - bbox[1]
    # subtle drop shadow for depth, then the gold glyph
    draw.text((x + size * 0.015, y + size * 0.015), "L", font=font, fill=(0, 0, 0))
    draw.text((x, y), "L", font=font, fill=GOLD)
    path = os.path.join(OUT, name)
    img.save(path, "PNG")
    print(f"wrote {path} ({size}x{size})")


# standard icons: glyph fills ~72% of the tile
make(192, 0.72, "icon-192.png")
make(512, 0.72, "icon-512.png")
# maskable: smaller glyph (~52%) so the ~20% safe zone keeps Android's
# circle/squircle mask from clipping the mark
make(512, 0.52, "icon-maskable-512.png")
