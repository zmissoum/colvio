"""Converts the website screenshots to WebP and records the module pages' data.

    python3 scripts/site-webp.py <moduleShotsDir> [<landingShotsDir>]

<moduleShotsDir> comes from scripts/site-module-shots.mjs: <module>/NN.png + manifest.json.
  → site/assets/img/m/<module>/NN.webp (2560 px wide, quality 90; a shot identical to the one before
    it is not stored twice) and scripts/site-modules.json (the manifest with the final image names).
<landingShotsDir> (optional) comes from scripts/site-shots.mjs: <lang>/<module>.png.
  → site/assets/img/<name>-<lang>.webp for the landing page, and the System Ops page's screenshot.
"""
import hashlib
import json
import os
import shutil
import sys

from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
IMG = os.path.join(ROOT, "site", "assets", "img")
QUALITY = 90


def webp(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    Image.open(src).convert("RGB").save(dst, "WEBP", quality=QUALITY, method=6)


def pixels(path):
    return hashlib.md5(Image.open(path).convert("RGB").tobytes()).hexdigest()


mods_dir = sys.argv[1]
manifest = json.load(open(os.path.join(mods_dir, "manifest.json")))
# A partial run (site-module-shots.mjs <dir> <modules>) only replaces those modules' shots.
OLD = os.path.join(ROOT, "scripts", "site-modules.json")
merged = json.load(open(OLD)) if os.path.exists(OLD) else {}
for mod in manifest:
    shutil.rmtree(os.path.join(IMG, "m", mod), ignore_errors=True)
for mod, sections in manifest.items():
    last_hash, last_name = None, None
    for section in sections:
        for ch in section["chapters"]:
            if not ch.get("shot"):
                continue
            src = os.path.join(mods_dir, mod, ch["shot"] + ".png")
            h = pixels(src)
            if h == last_hash:
                ch["img"] = last_name
                continue
            name = f"m/{mod}/{ch['shot']}.webp"
            webp(src, os.path.join(IMG, name))
            ch["img"], last_hash, last_name = name, h, name
merged.update(manifest)
json.dump(merged, open(OLD, "w"), ensure_ascii=False, indent=1)

if len(sys.argv) > 2:
    land = sys.argv[2]
    for lang in ("en", "fr"):
        for mod, name in (("explorer", "explorer"), ("show", "showalldata"), ("security", "security"),
                          ("adoption", "adoption"), ("storage", "storage")):
            webp(os.path.join(land, lang, mod + ".png"), os.path.join(IMG, f"{name}-{lang}.webp"))
        webp(os.path.join(land, lang, "ops.png"), os.path.join(IMG, f"m/ops/01-{lang}.webp"))

total = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(IMG) for f in fs)
print(f"site/assets/img: {total / 1e6:.1f} MB")
