#!/usr/bin/env python3
"""Download public-domain Ming primary sources from Chinese Wikisource.

This is a research helper, not part of the final single-file HTML. It keeps the
original wikitext and a lightly cleaned plain-text copy, plus a manifest with
retrieval metadata. Downloads are resumable and deliberately rate-limited.

Usage:
    python3 scripts/research/fetch_wikisource.py --all
    python3 scripts/research/fetch_wikisource.py --source mingshi
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MATERIALS = ROOT / "Historical_Materials"
PRIMARY = MATERIALS / "01_primary"
USER_AGENT = "MingHistoryStudy/0.1 (offline study corpus; contact: local user)"
API = "https://zh.wikisource.org/w/index.php"
DELAY_SECONDS = 0.35
RETRIES = 4


def log(message: str) -> None:
    print(message, flush=True)


def fetch_raw(title: str) -> str:
    """Fetch the raw wikitext of one page, with retries and a polite delay."""
    query = urllib.parse.urlencode({"title": title, "action": "raw"})
    url = f"{API}?{query}"
    last_error: Exception | None = None
    for attempt in range(1, RETRIES + 1):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request, timeout=45) as response:
                data = response.read().decode("utf-8", errors="replace")
            return data
        except urllib.error.HTTPError as error:
            last_error = error
            if error.code == 404:
                raise RuntimeError(f"missing page {title}") from error
            sleep_for = attempt * 2
            log(f"  retry {attempt}/{RETRIES} for {title}: {error}; sleep {sleep_for}s")
            time.sleep(sleep_for)
        except (urllib.error.URLError, TimeoutError) as error:
            last_error = error
            sleep_for = attempt * 2
            log(f"  retry {attempt}/{RETRIES} for {title}: {error}; sleep {sleep_for}s")
            time.sleep(sleep_for)
    raise RuntimeError(f"failed to fetch {title}: {last_error}")


def strip_templates(text: str) -> str:
    """Remove MediaWiki templates while preserving useful display text.

    This is intentionally conservative: source text is kept in .wiki files, and
    this cleaned copy is only for quick searching/reading.
    """
    # Keep the display argument of common formatting/date templates.
    for name in ("YL", "*", "lang", "lang-zh", "ruby", "nowrap", "校"):
        pattern = re.compile(r"\{\{\s*" + re.escape(name) + r"\s*\|([^{}]*)\}\}", re.S)
        previous = None
        while previous != text:
            previous = text
            text = pattern.sub(lambda m: m.group(1).split("|")[-1].strip(), text)

    # Remove all remaining templates, including nested ones. A small balanced
    # parser is more reliable than regex here (templates can contain braces).
    out: list[str] = []
    depth = 0
    i = 0
    while i < len(text):
        if text.startswith("{{", i):
            depth += 1
            i += 2
        elif text.startswith("}}", i) and depth:
            depth -= 1
            i += 2
        else:
            if depth == 0:
                out.append(text[i])
            i += 1
    return "".join(out)


def clean_wikitext(text: str) -> str:
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"<ref[^>]*>.*?</ref>", "", text, flags=re.S | re.I)
    text = re.sub(r"<ref[^>]*/>", "", text, flags=re.I)
    text = re.sub(r"<references\s*/>", "", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    # Language-conversion markup: -{T|zh-hans:...;zh-hant:...}- and -{字}-
    text = re.sub(r"-\{T\|[^{}]*\}-", "", text)
    text = re.sub(r"-\{([^{}]*)\}-", r"\1", text)
    text = re.sub(r"\{-\{?([^{}]*)\}-?\}", r"\1", text)
    text = strip_templates(text)
    # Wiki links: [[target|label]] -> label, [[target]] -> target.
    previous = None
    while previous != text:
        previous = text
        text = re.sub(r"\[\[([^\]|]+)\|([^\]]+)\]\]", r"\2", text)
        text = re.sub(r"\[\[([^\]]+)\]\]", r"\1", text)
    text = re.sub(r"\[https?://[^\s\]]+\s*([^\]]*)\]", r"\1", text)
    text = re.sub(r"\[https?://[^\]]+\]", "", text)
    text = text.replace("'''", "").replace("''", "")
    text = re.sub(r"^=+\s*(.*?)\s*=+\s*$", r"\1", text, flags=re.M)
    text = re.sub(r"__[A-Z]+__", "", text)
    text = re.sub(r"\[\[Category:[^\]]+\]\]", "", text, flags=re.I)
    text = re.sub(r"\[\[分類:[^\]]+\]\]", "", text)
    text = html.unescape(text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip() + "\n"


def slug_for(title: str, index: int) -> str:
    match = re.search(r"卷([零一二三四五六七八九十百]+|\d+)", title)
    if match:
        raw = match.group(1)
        if raw.isdigit():
            return f"juan_{int(raw):03d}"
        # Chinese numerals are only used for 國榷; preserve order via index.
    return f"volume_{index:03d}"


def load_manifest() -> dict:
    path = MATERIALS / "manifest.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return {
        "project": "明史十六朝",
        "retrieved_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "sources": [],
    }


def save_manifest(manifest: dict) -> None:
    path = MATERIALS / "manifest.json"
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def download_source(
    key: str,
    index_title: str,
    link_pattern: str,
    out_dir: Path,
    resolve,
    description: str,
) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    log(f"[{key}] fetching index {index_title}")
    index_text = fetch_raw(index_title)
    (out_dir / "index.wiki").write_text(index_text, encoding="utf-8")
    (out_dir / "index.txt").write_text(clean_wikitext(index_text), encoding="utf-8")

    links = list(dict.fromkeys(re.findall(link_pattern, index_text)))
    log(f"[{key}] {len(links)} volume links")
    combined: list[str] = []
    records = []
    for i, link in enumerate(links, 1):
        title = resolve(link)
        filename = slug_for(title, i)
        raw_path = out_dir / f"{filename}.wiki"
        txt_path = out_dir / f"{filename}.txt"
        if raw_path.exists() and txt_path.exists():
            raw = raw_path.read_text(encoding="utf-8")
            cleaned = txt_path.read_text(encoding="utf-8")
            status = "cached"
        else:
            try:
                raw = fetch_raw(title)
            except RuntimeError as error:
                log(f"  [{key}] skip {title}: {error}")
                records.append({"title": title, "file": filename, "status": "missing"})
                continue
            cleaned = clean_wikitext(raw)
            raw_path.write_text(raw, encoding="utf-8")
            txt_path.write_text(cleaned, encoding="utf-8")
            status = "downloaded"
            time.sleep(DELAY_SECONDS)
        combined.append(f"\n\n===== {title} =====\n\n{cleaned}")
        records.append(
            {
                "title": title,
                "file": filename,
                "chars": len(cleaned),
                "status": status,
            }
        )
        if i % 25 == 0 or i == len(links):
            log(f"[{key}] {i}/{len(links)}")

    combined_text = "".join(combined)
    (out_dir / "ALL.txt").write_text(combined_text, encoding="utf-8")
    digest = hashlib.sha256(combined_text.encode("utf-8")).hexdigest()
    result = {
        "key": key,
        "title": index_title,
        "description": description,
        "source_url": f"https://zh.wikisource.org/wiki/{urllib.parse.quote(index_title.replace(' ', '_'))}",
        "retrieved_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "license": "原文属公版；维基文库转录文本按其站点许可（CC BY-SA 4.0 / GFDL）使用",
        "volumes": len(records),
        "missing": sum(1 for r in records if r["status"] == "missing"),
        "chars": len(combined_text),
        "sha256": digest,
        "files": records,
    }
    (out_dir / "source.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    log(f"[{key}] done: {len(records)} volumes, {len(combined_text):,} chars")
    return result


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--source",
        choices=["mingshi", "mingtongjian", "guoque", "daminglv", "huangmingzuxun", "all"],
        default="all",
    )
    args = parser.parse_args()
    manifest = load_manifest()
    by_key = {source["key"]: source for source in manifest.get("sources", [])}

    def remember(result: dict) -> None:
        by_key[result["key"]] = result
        manifest["sources"] = sorted(by_key.values(), key=lambda item: item["key"])
        save_manifest(manifest)

    if args.source in ("mingshi", "all"):
        remember(
            download_source(
                "mingshi",
                "明史",
                r"\[\[(明史/卷\d+)\|",
                PRIMARY / "mingshi",
                lambda link: link,
                "《明史》332卷，清张廷玉等奉敕撰；本纪、志、表、列传。",
            )
        )

    if args.source in ("mingtongjian", "all"):
        remember(
            download_source(
                "mingtongjian",
                "明通鑑",
                r"\[\[(/卷\d+)\|",
                PRIMARY / "mingtongjian",
                lambda link: "明通鑑" + link,
                "《明通鉴》100卷，清夏燮编年体明史，含明前纪与明代纪事。",
            )
        )

    if args.source in ("guoque", "all"):
        remember(
            download_source(
                "guoque",
                "國榷",
                r"\[\[(國榷/卷[^\]|]+)\|",
                PRIMARY / "guoque",
                lambda link: link,
                "《国榷》104卷，明末清初谈迁编年体明史；维基文库标记为未完成，缺卷需另查。",
            )
        )

    if args.source in ("daminglv", "all"):
        remember(
            download_source(
                "daminglv",
                "大明律",
                r"\[\[(/\d+)\|",
                PRIMARY / "daminglv",
                lambda link: "大明律" + link,
                "《大明律》30卷460条，明代基本法典。",
            )
        )

    if args.source in ("huangmingzuxun", "all"):
        out_dir = PRIMARY / "huangmingzuxun"
        out_dir.mkdir(parents=True, exist_ok=True)
        log("[huangmingzuxun] fetching")
        raw = fetch_raw("皇明祖訓")
        cleaned = clean_wikitext(raw)
        (out_dir / "index.wiki").write_text(raw, encoding="utf-8")
        (out_dir / "ALL.txt").write_text(cleaned, encoding="utf-8")
        result = {
            "key": "huangmingzuxun",
            "title": "皇明祖訓",
            "description": "《皇明祖训》朱元璋撰，明代宗室与家法国策的根本文献。",
            "source_url": "https://zh.wikisource.org/wiki/皇明祖訓",
            "retrieved_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
            "license": "原文属公版；维基文库转录文本按其站点许可（CC BY-SA 4.0 / GFDL）使用",
            "volumes": 1,
            "missing": 0,
            "chars": len(cleaned),
            "sha256": hashlib.sha256(cleaned.encode("utf-8")).hexdigest(),
            "files": [{"title": "皇明祖訓", "file": "ALL.txt", "chars": len(cleaned), "status": "downloaded"}],
        }
        (out_dir / "source.json").write_text(
            json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        remember(result)

    log(f"manifest: {MATERIALS / 'manifest.json'}")


if __name__ == "__main__":
    main()
