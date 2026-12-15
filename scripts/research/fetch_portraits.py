#!/usr/bin/env python3
"""Download public-domain emperor portraits from Wikimedia Commons.

Uses Special:FilePath with a width cap so the huge original scans are not
downloaded. Downloads are resumable and paced to avoid Wikimedia rate limits.
The licence/identity notes live in this script and are copied into the manifest;
portraits marked "review" must not be used without an explicit caption.

Usage:
    python3 scripts/research/fetch_portraits.py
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
OUT = ROOT / "Historical_Materials" / "03_images" / "portraits"
USER_AGENT = "MingHistoryStudy/0.1 (offline study corpus; contact: local user)"
DELAY = 4.0

# id, temple, personal name, Commons filename, status, note
PORTRAITS = [
    ("hongwu", "明太祖", "朱元璋", "Portrait_assis_de_l'empereur_Ming_Taizu.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("jianwen", "建文帝", "朱允炆", "Jianwen_Emperor2.jpg", "review",
     "后世画像，非南薰殿旧藏；原图仅 292×352，分辨率有限，页面须标注。"),
    ("yongle", "明成祖", "朱棣", "Portrait_assis_de_l'empereur_Ming_Chengzu.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("hongxi", "明仁宗", "朱高炽", "Portrait_assis_de_l'empereur_Ming_Renzong.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("xuande", "明宣宗", "朱瞻基", "Ming_Xuanzong.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("yingzong", "明英宗", "朱祁镇", "Ming_Yingzong_(1).jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("jingtai", "明代宗", "朱祁钰", "Jingtai.jpg", "review",
     "后世画像，非南薰殿旧藏；原图仅 182×250，身份与来源需标注。"),
    ("chenghua", "明宪宗", "朱见深", "MingXianzong1.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("hongzhi", "明孝宗", "朱祐樘", "Hongzhi1.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("zhengde", "明武宗", "朱厚照", "Ming_Wuzong.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("jiajing", "明世宗", "朱厚熜", "Portrait_officiel_de_l'empereur_Jiajing.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("longqing", "明穆宗", "朱载坖", "MingMuzong1.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("wanli", "明神宗", "朱翊钧", "MingShenzong1.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("taichang", "明光宗", "朱常洛", "MingGuangzong1.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("tianqi", "明熹宗", "朱由校", "Portrait_assis_de_l'empereur_Tianqi.jpg", "court",
     "明代宫廷画像，南薰殿旧藏系统；台北故宫博物院藏。"),
    ("chongzhen", "明思宗", "朱由检", "崇禎帝.jpg", "review",
     "后世小说插图（《古本小说集成》系统），非宫廷画像；最终必须明确标注，或改用无像卡。"),
]


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(1, 6):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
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
    for i, (key, temple, name, filename, status, note) in enumerate(PORTRAITS, 1):
        out_file = OUT / f"{key}.jpg"
        if out_file.exists() and out_file.stat().st_size > 20_000:
            print(f"[{i}/16] {key}: cached ({out_file.stat().st_size:,} bytes)")
        else:
            print(f"[{i}/16] {key}: downloading {filename}")
            url = (
                "https://commons.wikimedia.org/wiki/Special:FilePath/"
                + urllib.parse.quote(filename)
                + "?width=1000"
            )
            out_file.write_bytes(fetch(url))
            print(f"  saved {out_file.stat().st_size:,} bytes")
            time.sleep(DELAY)

        records.append(
            {
                "id": key,
                "templeName": temple,
                "name": name,
                "status": status,
                "localFile": str(out_file.relative_to(ROOT)),
                "commonsFile": filename,
                "commonsPage": "https://commons.wikimedia.org/wiki/File:"
                + urllib.parse.quote(filename),
                "license": "Public domain",
                "credit": "Wikimedia Commons; source scan credited on the Commons file page.",
                "note": note,
                "retrievedAt": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
            }
        )

    manifest = {
        "project": "明史·十六帝",
        "description": "帝王画像候选清单。court=南薰殿宫廷画像系统；review=非宫廷画像/身份或分辨率需标注。",
        "retrievedAt": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "items": records,
    }
    (OUT / "portraits.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"manifest: {OUT / 'portraits.json'}")


if __name__ == "__main__":
    main()
