#!/usr/bin/env python3
"""Re-clean already downloaded Wikisource wikitext without re-downloading.

Useful after improving the cleaner (for example, removing -{...}- conversion
markup). It rewrites the .txt files, rebuilds ALL.txt, and updates the manifest
character counts and checksums.

Usage:
    python3 scripts/research/reclean_corpus.py
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from fetch_wikisource import MATERIALS, PRIMARY, clean_wikitext, log

DIRS = {
    "mingshi": PRIMARY / "mingshi",
    "mingtongjian": PRIMARY / "mingtongjian",
    "guoque": PRIMARY / "guoque",
    "daminglv": PRIMARY / "daminglv",
    "huangmingzuxun": PRIMARY / "huangmingzuxun",
}


def main() -> None:
    manifest_path = MATERIALS / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    by_key = {source["key"]: source for source in manifest["sources"]}

    for key, directory in DIRS.items():
        if key not in by_key or not directory.exists():
            continue
        if key == "huangmingzuxun":
            wiki_files = [directory / "index.wiki"]
        else:
            wiki_files = sorted(
                path
                for path in directory.glob("*.wiki")
                if path.name != "index.wiki"
            )
        combined_parts: list[str] = []
        total = 0
        for path in wiki_files:
            text = clean_wikitext(path.read_text(encoding="utf-8"))
            txt_path = path.with_suffix(".txt")
            txt_path.write_text(text, encoding="utf-8")
            total += len(text)
            combined_parts.append(f"\n\n===== {path.stem} =====\n\n{text}")
        combined = "".join(combined_parts)
        (directory / "ALL.txt").write_text(combined, encoding="utf-8")
        source = by_key[key]
        source["chars"] = len(combined)
        source["sha256"] = hashlib.sha256(combined.encode("utf-8")).hexdigest()
        source["available_volumes"] = len(wiki_files)
        source["volumes"] = source.get("volumes", len(wiki_files))
        source["missing"] = max(0, source["volumes"] - len(wiki_files))
        source["recleaned_at"] = "2026-11-24"
        for record in source.get("files", []):
            name = record.get("file", "")
            candidate = directory / f"{name}.txt"
            if candidate.exists():
                record["chars"] = len(candidate.read_text(encoding="utf-8"))
        source_path = directory / "source.json"
        if source_path.exists():
            source_path.write_text(
                json.dumps(source, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
        log(
            f"[{key}] recleaned {len(wiki_files)} files, {len(combined):,} chars, "
            f"missing {source['missing']}"
        )

    manifest["sources"] = sorted(by_key.values(), key=lambda item: item["key"])
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    log(f"updated {manifest_path}")


if __name__ == "__main__":
    main()
