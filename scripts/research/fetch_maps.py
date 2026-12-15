#!/usr/bin/env python3
"""Download a small, licence-cleared set of Ming maps from Wikimedia Commons.

Only four maps are selected for the first pass: a famous Ming world map, Matteo
Ricci's world map, and three Beijing city maps (CC BY-SA, attribution required).
Modern historical atlases such as 《中国历史地图集》 are copyrighted and are
deliberately not downloaded.

Usage:
    python3 scripts/research/fetch_maps.py
"""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "Historical_Materials" / "04_maps"
USER_AGENT = "MingHistoryStudy/0.1 (offline study corpus; contact: local user)"
DELAY = 4.0

MAPS = [
    {
        "id": "da-ming-hun-yi-tu",
        "title": "《大明混一图》",
        "file": "Da-ming-hun-yi-tu.jpg",
        "width": 1600,
        "license": "Public domain",
        "author": "明代佚名",
        "note": "明代世界地图；原图 895×786，分辨率有限，适合作为概览而非边界依据。",
    },
    {
        "id": "kunyu-wanguo-quantu",
        "title": "《坤舆万国全图》",
        "file": "Kunyu Wanguo Quantu (坤輿萬國全圖).jpg",
        "width": 3000,
        "license": "Public domain",
        "author": "利玛窦与明代合作者；东北大学图书馆狩野文库藏",
        "note": "1602 年世界地图；展示明末全球知识交流，不是明朝疆域图。",
    },
    {
        "id": "beijing-hongwu-1368",
        "title": "明初北京城图（1368–1419）",
        "file": "Beijing Ming Dynasty Map Hongwu 1368.jpg",
        "width": 1600,
        "license": "CC BY-SA 4.0",
        "author": "Bairuilong",
        "note": "现代复原示意图，非古地图；须署名并以 CC BY-SA 4.0 共享。",
    },
    {
        "id": "beijing-yongle-1419",
        "title": "永乐北京城图（1419–1529）",
        "file": "Beijing Ming Dynasty Map Yongle 1419.jpg",
        "width": 1600,
        "license": "CC BY-SA 4.0",
        "author": "Bairuilong",
        "note": "现代复原示意图，非古地图；须署名并以 CC BY-SA 4.0 共享。",
    },
    {
        "id": "beijing-jiajing-1553",
        "title": "嘉靖北京城图（1553）",
        "file": "Beijing Ming Dynasty Map Jiajing 1553.jpg",
        "width": 1600,
        "license": "CC BY-SA 4.0",
        "author": "Bairuilong",
        "note": "现代复原示意图，非古地图；须署名并以 CC BY-SA 4.0 共享。",
    },
    {
        "id": "ming-1500",
        "title": "明代疆域示意图（1500 年前后）",
        "file": "Map of the Ming dynasty (1500).png",
        "width": 2200,
        "license": "CC BY-SA 4.0",
        "author": "Wikimedia Commons contributor; base data Natural Earth",
        "note": "现代绘制示意图；疆域是动态的，不能当作精确边界。须署名并以 CC BY-SA 4.0 共享。",
    },
]


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(1, 6):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            wait = 20 if error.code == 429 else attempt * 3
            print(f"  retry {attempt}/5 ({error.code}); sleep {wait}s")
            time.sleep(wait)
        except (urllib.error.URLError, TimeoutError) as error:
            wait = attempt * 3
            print(f"  retry {attempt}/5 ({error}); sleep {wait}s")
            time.sleep(wait)
    raise RuntimeError(f"failed: {url}")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    records = []
    for i, item in enumerate(MAPS, 1):
        extension = Path(item["file"]).suffix.lower()
        out_file = OUT / f"{item['id']}{extension}"
        if out_file.exists() and out_file.stat().st_size > 20_000:
            print(f"[{i}/{len(MAPS)}] {item['id']}: cached")
        else:
            print(f"[{i}/{len(MAPS)}] {item['id']}: downloading {item['file']}")
            url = (
                "https://commons.wikimedia.org/wiki/Special:FilePath/"
                + urllib.parse.quote(item["file"])
                + f"?width={item['width']}"
            )
            out_file.write_bytes(fetch(url))
            print(f"  saved {out_file.stat().st_size:,} bytes")
            time.sleep(DELAY)
        record = {
            **item,
            "localFile": str(out_file.relative_to(ROOT)),
            "commonsFile": item["file"],
            "commonsPage": "https://commons.wikimedia.org/wiki/File:"
            + urllib.parse.quote(item["file"]),
            "retrievedAt": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        }
        records.append(record)

    manifest = {
        "project": "明史·十六帝",
        "description": "第一版地图候选。CC BY-SA 图片必须署名并同许可共享；现代示意图不等同精确历史边界。",
        "retrievedAt": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "items": records,
    }
    (OUT / "maps.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"manifest: {OUT / 'maps.json'}")


if __name__ == "__main__":
    main()
