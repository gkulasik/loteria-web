"""Slice the 9x6 lotería source sheet into 54 per-card PNGs with CONSISTENT framing.

Approach:
  1. Detect the white gutter lines between cards (near-white columns/rows).
  2. For each card, find its BLACK KEYLINE rectangle (every card is printed with
     a black frame) and crop tight to it. This is what makes framing consistent —
     the cards' own white borders are uneven, the black keyline is not.
  3. Center each cropped card on a fixed canvas sized to the largest keyline box
     so all tiles are identical, 2x Lanczos upscale (NO sharpening — it amplified
     JPEG grain + added halos), then add exactly PAD px of clean white all around.

El Gallo (card 1) is the full-bleed brand card with no keyline; it fills its box.
"""
from PIL import Image, ImageOps
import numpy as np
import os

# Paths are resolved relative to the repo root (this file lives in scripts/).
# Override SRC via the LOTERIA_SHEET env var, or drop the source sheet at
# source/loteria-sheet.jpg. The sheet itself is not committed.
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.environ.get("LOTERIA_SHEET", os.path.join(ROOT, "source", "loteria-sheet.jpg"))
OUT = os.path.join(ROOT, "public", "cards", "classic")
os.makedirs(OUT, exist_ok=True)

COLS, ROWS = 9, 6
PAD = 3               # exact white border in OUTPUT px, added after scaling
SCALE = 2
WHITE = 225           # grayscale threshold for gutter detection
BLACK = 90            # grayscale threshold for the keyline
FRAME_FRAC = 0.35     # a keyline edge spans >= this fraction of the side

im = Image.open(SRC).convert("RGB")
gray = np.asarray(im).astype(np.float32).mean(axis=2)
H, W = gray.shape


def gutters(profile, n_cards, span):
    """Centers of near-white gutter bands separating the cards."""
    cell = span / n_cards
    cand = [
        i for i in range(1, len(profile) - 1)
        if profile[i] >= 0.55 and profile[i] >= profile[i - 1] and profile[i] >= profile[i + 1]
    ]
    clusters = []
    for i in cand:
        if clusters and i - clusters[-1][-1] <= cell * 0.3:
            clusters[-1].append(i)
        else:
            clusters.append([i])
    return [int(np.mean(c)) for c in clusters]


def black_box(sub):
    """Bounding box of the card's black keyline rectangle within a sub-region."""
    dark = sub < BLACK
    h, w = sub.shape
    cx = np.where(dark.sum(axis=0) > h * FRAME_FRAC)[0]
    ry = np.where(dark.sum(axis=1) > w * FRAME_FRAC)[0]
    if len(cx) == 0 or len(ry) == 0:
        return (0, w - 1, 0, h - 1)  # full-bleed fallback (e.g. El Gallo)
    return cx.min(), cx.max(), ry.min(), ry.max()


col_g = gutters((gray > WHITE).mean(axis=0), COLS, W)
row_g = gutters((gray > WHITE).mean(axis=1), ROWS, H)
assert len(col_g) == COLS + 1, f"expected {COLS+1} col gutters, got {len(col_g)}"
assert len(row_g) == ROWS + 1, f"expected {ROWS+1} row gutters, got {len(row_g)}"

# pass 1: find every card's keyline box, size the shared canvas to the largest
boxes = []
for r in range(ROWS):
    for c in range(COLS):
        x0, x1, y0, y1 = col_g[c], col_g[c + 1], row_g[r], row_g[r + 1]
        boxes.append(black_box(gray[y0:y1, x0:x1]))
BW = max(b[1] - b[0] + 1 for b in boxes)
BH = max(b[3] - b[2] + 1 for b in boxes)

# pass 2: crop to keyline, center on shared canvas, upscale, add PAD white
idx = 0
sizes = set()
for r in range(ROWS):
    for c in range(COLS):
        idx += 1
        x0, x1, y0, y1 = col_g[c], col_g[c + 1], row_g[r], row_g[r + 1]
        sub = im.crop((x0, y0, x1, y1))
        bx = boxes[idx - 1]
        card = sub.crop((bx[0], bx[2], bx[1] + 1, bx[3] + 1))
        canvas = Image.new("RGB", (BW, BH), (20, 18, 16))  # dark fill = keyline color
        canvas.paste(card, ((BW - card.width) // 2, (BH - card.height) // 2))
        scaled = canvas.resize((BW * SCALE, BH * SCALE), Image.LANCZOS)
        final = ImageOps.expand(scaled, border=PAD, fill=(255, 255, 255))
        final.save(f"{OUT}/{idx}.png")
        sizes.add(final.size)

print(f"wrote {idx} tiles, keyline-cropped, uniform {sizes.pop()}, {PAD}px white border")
