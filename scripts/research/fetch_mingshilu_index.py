#!/usr/bin/env python3
"""Download the Ming Shilu section indexes (not the 2,909 full volumes).

The full Veritable Records are far too large for a first-pass corpus. This
script saves the 13 official section indexes plus the three supplementary
chronicles, with volume counts and links, so individual volumes can be fetched
later for specific events.

Usage:
    python3 scripts/research/fetch_mingshilu_index.py
"""

from __future__ import annotations

import json
import re
import time
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

from fetch_wikisource import MATERIALS, PRIMARY, clean_wikitext, fetch_raw, log

OUT = PRIMARY / "mingshilu"
SECTIONS = [
    ("taizu", "太祖高皇帝實錄", "明實錄/太祖高皇帝實錄"),
    ("chengzu", "成祖文皇帝實錄", "明實錄/成祖文皇帝實錄"),
    ("renzong", "仁宗昭皇帝實錄", "明實錄/仁宗昭皇帝實錄"),
    ("xuanzong", "宣宗章皇帝實錄", "明實錄/宣宗章皇帝實錄"),
    ("yingzong", "英宗睿皇帝實錄", "明實錄/英宗睿皇帝實錄"),
    ("xianzong", "憲宗純皇帝實錄", "明實錄/大明純皇帝實錄"),
    ("xiaozong", "孝宗敬皇帝實錄", "明實錄/大明敬皇帝實錄"),
    ("wuzong", "武宗毅皇帝實錄", "明實錄/大明毅皇帝實錄"),
    ("shizong", "世宗肅皇帝實錄", "明實錄/大明肅皇帝實錄"),
    ("muzong", "穆宗莊皇帝實錄", "明實錄/大明莊皇帝實錄"),
    ("shenzong", "神宗顯皇帝實錄", "明實錄/神宗顯皇帝實錄"),
    ("guangzong", "光宗貞皇帝實錄", "明實錄/光宗貞皇帝實錄"),
    ("xizong", "熹宗悊皇帝實錄", "大明熹宗悊皇帝實錄"),
    ("chongzhen", "崇禎長編", "崇禎長編"),
    ("hongguang", "弘光實錄鈔", "弘光實錄鈔"),
    ("yongli", "永曆實錄", "永曆實錄"),
]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    index_raw = fetch_raw("明實錄")
    (OUT / "index.wiki").write_text(index_raw, encoding="utf-8")
    (OUT / "index.txt").write_text(clean_wikitext(index_raw), encoding="utf-8")

    catalog = []
    for key, title, page in SECTIONS:
        log(f"[mingshilu] {key}: {page}")
        try:
            raw = fetch_raw(page)
        except RuntimeError as error:
            catalog.append(
                {
                    "key": key,
                    "title": title,
                    "page": page,
                    "status": "missing",
                    "error": str(error),
                }
            )
            continue
        text = clean_wikitext(raw)
        (OUT / f"{key}.wiki").write_text(raw, encoding="utf-8")
        (OUT / f"{key}.txt").write_text(text, encoding="utf-8")
        links = list(
            dict.fromkeys(
                re.findall(r"\[\[([^\]|]*卷[^\]|]+)(?:\|[^\]]*)?\]\]", raw)
            )
        )
        catalog.append(
            {
                "key": key,
                "title": title,
                "page": page,
                "sourceUrl": "https://zh.wikisource.org/wiki/"
                + urllib.parse.quote(page.replace(" ", "_")),
                "status": "index-downloaded",
                "volumeLinks": len(links),
                "chars": len(text),
            }
        )
        time.sleep(0.5)

    result = {
        "project": "明史·十六帝",
        "description": "《明实录》十三朝目录 + 三种录外目录；未下载全文。",
        "retrievedAt": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "sourceUrl": "https://zh.wikisource.org/wiki/明實錄",
        "sections": catalog,
    }
    (OUT / "catalog.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    manifest = json.loads((MATERIALS / "manifest.json").read_text(encoding="utf-8"))
    manifest["mingshilu_catalog"] = {
        "sections": len(catalog),
        "indexed_volume_links": sum(item.get("volumeLinks", 0) for item in catalog),
        "full_text_downloaded": False,
        "note": "仅目录；按事件/人物需要再取单卷。",
    }
    (MATERIALS / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    log(f"catalog: {OUT / 'catalog.json'}")


if __name__ == "__main__":
    main()
