#!/usr/bin/env python3
"""Build the complete single-file, offline SPA for 明史·十六帝.

Standard-library only for packaging (uses pre-compressed images in assets/img/
produced by scripts/compress_images.py). Runs scripts/validate.py first as a
quality gate, embeds all JSON data, compressed base64 images, CSS, and JS into
dist/ming-history.html and copies it to dist/明史十六帝.html.
"""

from __future__ import annotations

import argparse
import base64
import datetime
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ASSETS_DIR = ROOT / "assets"
IMG_MANIFEST = ASSETS_DIR / "img" / "manifest.json"
DIST_DIR = ROOT / "dist"
OUT_MAIN = DIST_DIR / "ming-history.html"
OUT_ZH = DIST_DIR / "明史十六帝.html"

VERSION = "1.0.0"

REVIEW_NOTES = {
    "jianwen": ("建文帝像（存疑）", "存疑画像", "非南薰殿旧藏，身份与画源待考。"),
    "jingtai": ("景泰帝像（存疑）", "存疑画像", "非南薰殿旧藏，身份与画源待考。"),
    "chongzhen": ("崇祯帝像（后世插图）", "后世插图", "非明代宫廷旧藏，仅作形象示意。"),
}


def load_json(name: str):
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


def encode_data_uri(path: Path, mime: str) -> str:
    raw = path.read_bytes()
    b64 = base64.b64encode(raw).decode("ascii")
    return f"data:{mime};base64,{b64}"


def run_validation() -> None:
    res = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "validate.py")],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
    )
    if res.returncode != 0:
        print(res.stdout)
        print(res.stderr, file=sys.stderr)
        raise SystemExit("Data validation failed; aborting build.")


def ensure_compressed_images() -> dict:
    if not IMG_MANIFEST.exists():
        res = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "compress_images.py")],
            cwd=str(ROOT),
            check=True,
        )
    return json.loads(IMG_MANIFEST.read_text(encoding="utf-8"))


def build_portrait_meta(emperors: list[dict]) -> dict:
    meta = {}
    for emp in emperors:
        eid = emp["id"]
        if eid in REVIEW_NOTES:
            caption, status_label, image_note = REVIEW_NOTES[eid]
        else:
            caption = emp.get("portrait", {}).get("caption") or f"{emp['templeName']}像（南薰殿旧藏系统）"
            status_label = "宫廷画像"
            image_note = "南薰殿旧藏系统 · 公有领域"
        meta[eid] = {
            "caption": caption,
            "statusLabel": status_label,
            "imageNote": image_note,
        }
    return meta


HTML_TEMPLATE = r"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="明史·十六帝：以正史为底本的明代历史典籍，串联十六帝、重大事件、人物关系、疆域地图与制度名词。">
<title>明史·十六帝</title>
<style>
__CSS__
</style>
</head>
<body>
<a class="skip-link" href="#app">跳到正文</a>

<header class="site-header wrap">
  <a class="brand" href="#/" aria-label="明史·十六帝 首页">
    <span class="seal" aria-hidden="true">明</span>
    <span class="brand-copy">
      <span class="brand-title">明史·十六帝</span>
      <span class="brand-sub">Ming History Museum · 1368—1644</span>
    </span>
  </a>
  <nav class="site-nav" aria-label="主导航">
    <a href="#/" data-nav="home">十六帝</a>
    <a href="#/timeline" data-nav="timeline">年表</a>
    <a href="#/people" data-nav="people">人物</a>
    <a href="#/maps" data-nav="maps">地图</a>
    <a href="#/glossary" data-nav="glossary">名词</a>
    <a href="#/sources" data-nav="sources">史料</a>
    <a href="#/about" data-nav="about">关于</a>
  </nav>
  <div class="header-actions">
    <button class="header-btn" id="searchOpen" type="button" aria-haspopup="dialog" aria-controls="searchDialog">
      <span>检索</span><kbd>/</kbd>
    </button>
    <button class="header-btn" id="guideOpen" type="button" aria-haspopup="dialog" aria-controls="guideDialog">说明</button>
  </div>
  <div class="header-meta" aria-label="断代范围">
    <strong>明朝十六帝</strong>
    <span>1368 — 1644</span>
  </div>
</header>

<main id="app" tabindex="-1"></main>

<footer class="site-footer wrap">
  <p>底本据《明史》《明通鉴》《国榷》《大明律》《皇明祖训》等正史政书与现代学术研究编纂；画像与古画采自公有领域及合规授权馆藏，建文、景泰、崇祯三像存疑或系后世插图，均已单独注明。</p>
  <div class="stamp">
    <strong>明史·十六帝</strong>
    <span>公元 1368 — 1644</span>
  </div>
</footer>

<dialog class="modal-dialog" id="guideDialog" aria-labelledby="guideTitle" aria-modal="true">
  <div class="modal-sheet">
    <button class="modal-close" id="guideClose" type="button" aria-label="关闭使用说明">关闭</button>
    <div class="guide-kicker">How to Read · 阅读指引</div>
    <div class="guide-head">
      <h2 id="guideTitle">如何使用本站</h2>
      <p>不急着记年号。先看人，再看事，最后回到材料。</p>
    </div>
    <div class="guide-steps">
      <div class="guide-step">
        <div class="n">第一步 / 01</div>
        <h3>先看皇帝</h3>
        <p>从首页十六帝轮播与底部年表建立时间感，再点击进入各位皇帝本纪页，通览本朝导读与核心矛盾。</p>
      </div>
      <div class="guide-step">
        <div class="n">第二步 / 02</div>
        <h3>沿事件与人物深入</h3>
        <p>顺着事件页的背景、经过、影响与异说，进入人物页查看与皇帝的关系演变和交互式人物关系图。</p>
      </div>
      <div class="guide-step">
        <div class="n">第三步 / 03</div>
        <h3>最后核查史料</h3>
        <p>每页底部均附分级史料出处；点击《明史》卷次可展开繁体连续原文摘录，随时按 <code>/</code> 键全站检索。</p>
      </div>
    </div>
    <div class="guide-foot">
      <span>明朝十六帝 · 公元 1368—1644</span>
      <span>按 / 键可随时检索全站</span>
    </div>
  </div>
</dialog>

<dialog class="modal-dialog" id="searchDialog" aria-labelledby="searchDialogTitle" aria-modal="true">
  <div class="modal-sheet">
    <button class="modal-close" id="searchClose" type="button" aria-label="关闭搜索">关闭</button>
    <div class="guide-kicker">Quick Search · 快捷检索（Esc 关闭）</div>
    <h2 id="searchDialogTitle" style="margin:8px 0 16px;font-size:26px;font-weight:500;">搜索皇帝、事件、人物、名词与地图</h2>
    <form class="search-bar-lg" id="quickSearchForm" style="margin-bottom:0;">
      <input type="search" id="quickSearchInput" placeholder="例如：永乐、土木堡、张居正、一条鞭法、九边…" autocomplete="off">
      <button type="submit" class="cta">全部结果</button>
    </form>
    <div id="quickSearchResults"></div>
  </div>
</dialog>

<dialog class="modal-dialog lightbox-dialog" id="lightboxDialog" aria-labelledby="lightboxTitle" aria-modal="true">
  <div class="lightbox-body">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;">
      <h2 id="lightboxTitle" style="margin:0;font-size:20px;font-weight:500;color:#f3ebd9;"></h2>
      <button class="modal-close" id="lightboxClose" type="button" style="position:static;">关闭</button>
    </div>
    <img class="lightbox-img" id="lightboxImg" alt="">
    <p class="lightbox-meta" id="lightboxMeta"></p>
  </div>
</dialog>

<script>
window.MING_DATA = __DATA__;
</script>
<script>
__JS__
</script>
</body>
</html>
"""


def verify_no_external_resources(html: str) -> list[str]:
    # Ensure no external http(s) resource loading attributes exist in HTML/CSS/JS
    patterns = [
        r'(?:src|href)\s*=\s*["\']https?://',
        r'url\(\s*["\']?https?://',
    ]
    hits = []
    for pat in patterns:
        for m in re.finditer(pat, html, re.IGNORECASE):
            hits.append(m.group(0))
    return hits


def main() -> None:
    parser = argparse.ArgumentParser(description="Build single-file offline HTML for 明史·十六帝")
    parser.add_argument("--skip-validate", action="store_true", help="Skip validate.py gate")
    args = parser.parse_args()

    if not args.skip_validate:
        run_validation()

    img_manifest = ensure_compressed_images()

    meta = load_json("meta.json")
    emperors = load_json("emperors.json")
    events = load_json("events.json")
    people = load_json("people.json")
    relations = load_json("relations.json")
    glossary = load_json("glossary.json")
    maps = load_json("maps.json")
    paintings = load_json("paintings.json")
    sources = load_json("sources.json")
    passages = load_json("passages.json")

    assets = {"portraits": {}, "maps": {}, "paintings": {}}
    for eid in sorted(img_manifest["portraits"]):
        info = img_manifest["portraits"][eid]
        assets["portraits"][eid] = encode_data_uri(ROOT / info["file"], info["mime"])
    for mid in sorted(img_manifest["maps"]):
        info = img_manifest["maps"][mid]
        assets["maps"][mid] = encode_data_uri(ROOT / info["file"], info["mime"])
    for pid in sorted(img_manifest["paintings"]):
        info = img_manifest["paintings"][pid]
        assets["paintings"][pid] = encode_data_uri(ROOT / info["file"], info["mime"])

    built_date = datetime.date.today().isoformat()
    payload = {
        "meta": meta,
        "buildInfo": {
            "version": VERSION,
            "builtAt": built_date,
            "imageRawMB": img_manifest["summary"]["outMB"],
        },
        "portraitMeta": build_portrait_meta(emperors),
        "emperors": emperors,
        "events": events,
        "people": people,
        "relations": relations,
        "glossary": glossary,
        "maps": maps,
        "paintings": paintings,
        "sources": sources,
        "passages": passages,
        "assets": assets,
    }

    css = (ASSETS_DIR / "css" / "app.css").read_text(encoding="utf-8")
    js = (ASSETS_DIR / "js" / "app.js").read_text(encoding="utf-8")
    data_json = json.dumps(
        payload, ensure_ascii=False, separators=(",", ":"), sort_keys=True
    ).replace("</", "<\\/")

    html = (
        HTML_TEMPLATE
        .replace("__CSS__", css)
        .replace("__JS__", js)
        .replace("__DATA__", data_json)
        .replace("__VERSION__", VERSION)
        .replace("__BUILT_DATE__", built_date)
    )

    ext_hits = verify_no_external_resources(html)
    if ext_hits:
        raise SystemExit(f"Found external resource URLs in output HTML: {ext_hits[:5]}")

    DIST_DIR.mkdir(parents=True, exist_ok=True)
    OUT_MAIN.write_text(html, encoding="utf-8")
    shutil.copy2(OUT_MAIN, OUT_ZH)

    size_mb = OUT_MAIN.stat().st_size / 1024 / 1024
    print(f"Built {OUT_MAIN} ({size_mb:.2f} MB)")
    print(f"Copied {OUT_ZH} ({size_mb:.2f} MB)")
    print(
        f"Stats: {len(emperors)} emperors, {len(events)} events, {len(people)} people, "
        f"{len(relations)} relations, {len(glossary)} glossary, {len(maps)} maps, "
        f"{len(paintings)} paintings, {len(sources)} sources, {len(passages)} passages"
    )
    print(f"External resource URLs: 0 | Compressed raw images: {img_manifest['summary']['outMB']:.2f} MB")
    if size_mb > 35.0:
        raise SystemExit(f"Output exceeds hard 35 MB limit: {size_mb:.2f} MB")


if __name__ == "__main__":
    main()
