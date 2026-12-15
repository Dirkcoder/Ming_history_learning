#!/usr/bin/env python3
"""Compress and stage all project images into assets/img/ for offline single-HTML build.

Reads original archival images from Historical_Materials/ (never modifies them),
optimizes portraits, maps, and paintings under the PLAN.md size budgets
(single image <= 1.2 MB, total raw <= 18 MB), and writes assets/img/manifest.json.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
PORTRAITS_JSON = ROOT / "Historical_Materials" / "03_images" / "portraits" / "portraits.json"
ASSETS_IMG = ROOT / "assets" / "img"

PORTRAIT_TARGET = (760, 950)
PORTRAIT_QUALITY = 80
MAP_MAX_LONG_EDGE = 2200
MAP_QUALITY = 80
PAINTING_MAX_WIDTH = 2400
PAINTING_QUALITY = 80


def save_jpeg(im: Image.Image, dest: Path, quality: int) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    im.save(
        dest,
        format="JPEG",
        quality=quality,
        optimize=True,
        progressive=True,
    )


def compress_portrait(src: Path, dest: Path) -> tuple[tuple[int, int], tuple[int, int]]:
    im = Image.open(src)
    orig_size = im.size
    im = ImageOps.exif_transpose(im).convert("RGB")
    tw, th = PORTRAIT_TARGET
    # Avoid upscaling very small archival portraits; still crop to 4:5 aspect ratio.
    if im.width < tw or im.height < th:
        scale = min(im.width / tw, im.height / th)
        fit_size = (max(1, round(tw * scale)), max(1, round(th * scale)))
    else:
        fit_size = (tw, th)
    im = ImageOps.fit(
        im,
        fit_size,
        method=Image.Resampling.LANCZOS,
        centering=(0.5, 0.28),
    )
    save_jpeg(im, dest, PORTRAIT_QUALITY)
    return orig_size, im.size


def compress_raster_keep_aspect(
    src: Path, dest: Path, max_long_edge: int, quality: int
) -> tuple[tuple[int, int], tuple[int, int]]:
    im = Image.open(src)
    orig_size = im.size
    im = ImageOps.exif_transpose(im).convert("RGB")
    w, h = im.size
    long_edge = max(w, h)
    if long_edge > max_long_edge:
        ratio = max_long_edge / long_edge
        im = im.resize(
            (max(1, round(w * ratio)), max(1, round(h * ratio))),
            resample=Image.Resampling.LANCZOS,
        )
    save_jpeg(im, dest, quality)
    return orig_size, im.size


def run() -> dict:
    manifest = {"portraits": {}, "maps": {}, "paintings": {}, "summary": {}}
    total_orig = 0
    total_out = 0

    # 1. Portraits (16 emperors)
    p_data = json.loads(PORTRAITS_JSON.read_text(encoding="utf-8"))
    for item in p_data["items"]:
        emp_id = item["id"]
        src = ROOT / item["localFile"]
        dest = ASSETS_IMG / "portraits" / f"{emp_id}.jpg"
        orig_sz, out_sz = compress_portrait(src, dest)
        o_bytes = src.stat().st_size
        n_bytes = dest.stat().st_size
        total_orig += o_bytes
        total_out += n_bytes
        manifest["portraits"][emp_id] = {
            "source": item["localFile"],
            "file": str(dest.relative_to(ROOT)),
            "mime": "image/jpeg",
            "origSize": list(orig_sz),
            "size": list(out_sz),
            "origBytes": o_bytes,
            "bytes": n_bytes,
        }

    # 2. Maps (3 raster + 6 SVG)
    maps = json.loads((DATA / "maps.json").read_text(encoding="utf-8"))
    for m in maps:
        map_id = m["id"]
        src = ROOT / m["image"]
        o_bytes = src.stat().st_size
        total_orig += o_bytes
        if src.suffix.lower() == ".svg":
            dest = ASSETS_IMG / "maps" / src.name
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dest)
            n_bytes = dest.stat().st_size
            total_out += n_bytes
            manifest["maps"][map_id] = {
                "source": m["image"],
                "file": str(dest.relative_to(ROOT)),
                "mime": "image/svg+xml",
                "origBytes": o_bytes,
                "bytes": n_bytes,
            }
        else:
            dest = ASSETS_IMG / "maps" / f"{map_id}.jpg"
            orig_sz, out_sz = compress_raster_keep_aspect(
                src, dest, MAP_MAX_LONG_EDGE, MAP_QUALITY
            )
            n_bytes = dest.stat().st_size
            total_out += n_bytes
            manifest["maps"][map_id] = {
                "source": m["image"],
                "file": str(dest.relative_to(ROOT)),
                "mime": "image/jpeg",
                "origSize": list(orig_sz),
                "size": list(out_sz),
                "origBytes": o_bytes,
                "bytes": n_bytes,
            }

    # 3. Paintings (3 archival scrolls)
    paintings = json.loads((DATA / "paintings.json").read_text(encoding="utf-8"))
    for pt in paintings:
        pt_id = pt["id"]
        src = ROOT / pt["image"]
        dest = ASSETS_IMG / "paintings" / f"{pt_id}.jpg"
        o_bytes = src.stat().st_size
        total_orig += o_bytes
        orig_sz, out_sz = compress_raster_keep_aspect(
            src, dest, PAINTING_MAX_WIDTH, PAINTING_QUALITY
        )
        n_bytes = dest.stat().st_size
        total_out += n_bytes
        manifest["paintings"][pt_id] = {
            "source": pt["image"],
            "file": str(dest.relative_to(ROOT)),
            "mime": "image/jpeg",
            "origSize": list(orig_sz),
            "size": list(out_sz),
            "origBytes": o_bytes,
            "bytes": n_bytes,
        }

    manifest["summary"] = {
        "origBytes": total_orig,
        "bytes": total_out,
        "origMB": round(total_orig / 1024 / 1024, 2),
        "outMB": round(total_out / 1024 / 1024, 2),
        "ratio": round(total_out / total_orig, 3) if total_orig else 0,
        "portraitCount": len(manifest["portraits"]),
        "mapCount": len(manifest["maps"]),
        "paintingCount": len(manifest["paintings"]),
    }

    ASSETS_IMG.mkdir(parents=True, exist_ok=True)
    (ASSETS_IMG / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return manifest


def main() -> None:
    m = run()
    s = m["summary"]
    print(
        f"Compressed {s['portraitCount']} portraits + {s['mapCount']} maps + "
        f"{s['paintingCount']} paintings: {s['origMB']:.2f} MB -> {s['outMB']:.2f} MB "
        f"({s['ratio'] * 100:.1f}%)"
    )
    max_item = max(
        [
            (k, v["bytes"])
            for group in ("portraits", "maps", "paintings")
            for k, v in m[group].items()
        ],
        key=lambda x: x[1],
    )
    print(f"Largest single asset: {max_item[0]} ({max_item[1] / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
