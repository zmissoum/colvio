#!/usr/bin/env python3
"""Mobile versions of the site screenshots.

On a phone a full 1280-px panel shot shrinks to ~27 %, so its text is unreadable.
For every site/assets/img/**/*.webp this writes <name>-m.webp: the shot without the
sidebar, the top bar and the footer buttons, trimmed to the area that has content.
Sizes go to scripts/site-crops.json, read by scripts/site-pages.mjs.
Run after site-webp.py:  python3 scripts/site-crops.py
"""
import json, os, glob
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, "site", "assets", "img")

def box(im):
    W, H = im.size; s = W / 1280                      # shots are 1280 CSS px wide
    x0, y0, y1 = int(200 * s), int(42 * s), H - int(48 * s)   # sidebar, top bar, footer buttons
    g = im.convert("L").crop((x0, y0, W, y1)).point(lambda v: 255 if v > 95 else 0)  # text and controls
    bb = g.getbbox() or (0, 0, g.width, g.height)
    pad = int(14 * s)
    return (max(0, bb[0] - pad) + x0, max(0, bb[1] - pad) + y0,
            min(g.width, bb[2] + pad) + x0, min(g.height, bb[3] + pad) + y0)

out = {}
for f in sorted(glob.glob(os.path.join(IMG, "**", "*.webp"), recursive=True)):
    rel = os.path.relpath(f, IMG).replace(os.sep, "/")
    if rel.endswith("-m.webp") or rel.startswith("tour-thumb"):
        continue
    im = Image.open(f)
    if im.width < 2000:
        continue
    b = box(im)
    c = im.crop(b)
    mrel = rel[:-5] + "-m.webp"
    c.save(os.path.join(IMG, mrel), "WEBP", quality=90, method=6)
    out[rel] = {"m": mrel, "w": c.width // 2, "h": c.height // 2}
with open(os.path.join(ROOT, "scripts", "site-crops.json"), "w") as fh:
    json.dump(out, fh, indent=1, sort_keys=True)
print(f"{len(out)} mobile crops")
