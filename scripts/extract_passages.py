#!/usr/bin/env python3
"""Cut original 《明史》 excerpts for each event and person.

The excerpt is a continuous slice of Historical_Materials/01_primary/mingshi/juan_XXX.txt.
Events are located by reign-year and month. People are located by name in the cited juan.
Secondary books without a local file are skipped.

Requires OpenCC (opencc-python-reimplemented) for simplified-to-traditional names:

    python3 -m venv /tmp/ming-oc
    /tmp/ming-oc/bin/pip install opencc-python-reimplemented
    /tmp/ming-oc/bin/python scripts/extract_passages.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

try:
    from opencc import OpenCC
except ImportError:
    sys.exit("OpenCC is required. See the docstring for a local venv command.")

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
JUAN = ROOT / "Historical_Materials" / "01_primary" / "mingshi"
S2T = OpenCC("s2t")

ERAS = [
    ("洪武", 1368),
    ("建文", 1399),
    ("永樂", 1403),
    ("洪熙", 1425),
    ("宣德", 1426),
    ("正統", 1436),
    ("景泰", 1450),
    ("天順", 1457),
    ("成化", 1465),
    ("弘治", 1488),
    ("正德", 1506),
    ("嘉靖", 1522),
    ("隆慶", 1567),
    ("萬曆", 1573),
    ("泰昌", 1620),
    ("天啟", 1621),
    ("崇禎", 1628),
]
ERA_RE = re.compile(
    r"(?:^|\n)[ \u3000]*("
    + "|".join(era for era, _ in ERAS)
    + r")(元|[〇一二三四五六七八九十]+)年(?![為为])"
)
MONTHS = {
    1: "正月",
    2: "二月",
    3: "三月",
    4: "四月",
    5: "五月",
    6: "六月",
    7: "七月",
    8: "八月",
    9: "九月",
    10: "十月",
    11: "十一月",
    12: "十二月",
}
MONTH_RE = re.compile(
    r"(?:春|夏|秋|冬)?(?:閏)?(?:十一月|十二月|正月|二月|三月|四月|五月|六月|七月|八月|九月|十月)"
)
MAX_TEXT = 1200


def load(name: str):
    with (DATA / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def dump(name: str, payload) -> None:
    with (DATA / name).open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def parse_cn_year(token: str) -> int | None:
    if token == "元":
        return 1
    digits = {"〇": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
    if token == "十":
        return 10
    if token.startswith("十") and len(token) == 2 and token[1] in digits:
        return 10 + digits[token[1]]
    if "十" in token:
        left, right = token.split("十", 1)
        if left not in digits:
            return None
        tens = digits[left] * 10
        if right == "":
            return tens
        if right not in digits:
            return None
        return tens + digits[right]
    if len(token) == 1 and token in digits and token != "〇":
        return digits[token]
    return None


def year_labels(year: int) -> list[tuple[str, int]]:
    labels = []
    for era, start in reversed(ERAS):
        nian = year - start + 1
        if 1 <= nian <= 48:
            labels.append((era, nian))
    return labels


def month_names(event: dict) -> list[str]:
    blob = S2T.convert((event["date"].get("display") or "") + (event["date"].get("note") or ""))
    found = []
    for token in MONTH_RE.findall(blob):
        # findall with one group would return groups; this pattern has no groups.
        name = token
        for month in ("十一月", "十二月", "正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月"):
            if str(name).endswith(month):
                name = month
                break
        if name not in found:
            found.append(name)
    parts = event["date"]["start"].split("-")
    if len(parts) > 1:
        numeric = MONTHS[int(parts[1])]
        if numeric not in found:
            found.append(numeric)
    return found


def year_spans(text: str) -> list[tuple[int, int, str, int]]:
    matches = []
    for match in ERA_RE.finditer(text):
        nian = parse_cn_year(match.group(2))
        if nian:
            matches.append((match.start(), match.group(1), nian))
    spans = []
    seen = set()
    for index, (start, era, nian) in enumerate(matches):
        key = (era, nian)
        if key in seen:
            continue
        seen.add(key)
        end = len(text)
        for later_start, later_era, later_nian in matches[index + 1 :]:
            if (later_era, later_nian) != key:
                end = later_start
                break
        spans.append((start, end, era, nian))
    return spans


def clip(text: str, limit: int = MAX_TEXT) -> str:
    cleaned = re.sub(r"\s+", "", text)
    digit = re.search(r"\d", cleaned)
    if digit:
        head = cleaned[: digit.start()]
        cut = head.rfind("。")
        cleaned = head[: cut + 1] if cut >= 12 else head
    if len(cleaned) <= limit:
        return cleaned
    window = cleaned[:limit]
    cut = window.rfind("。")
    if cut >= 40:
        return window[: cut + 1]
    return window


def month_excerpt(text: str, start: int, end: int, month: int | None) -> tuple[str, str] | None:
    chunk = text[start:end]
    markers = list(MONTH_RE.finditer(chunk))
    if month and markers:
        wanted = MONTHS[month]
        chosen = next((item for item in markers if item.group(0).endswith(wanted)), None)
        if chosen:
            begin = chosen.start()
            finish = end - start
            for item in markers:
                if item.start() > begin:
                    finish = item.start()
                    break
            excerpt = clip(chunk[begin:finish])
            if len(excerpt) >= 12:
                return excerpt, wanted
    if markers:
        excerpt = clip(chunk[markers[0].start() : markers[1].start() if len(markers) > 1 else len(chunk)])
        if len(excerpt) >= 12:
            return excerpt, markers[0].group(0)
    excerpt = clip(chunk)
    if len(excerpt) >= 12:
        return excerpt, "本年"
    return None


def keyword_excerpt(text: str, keywords: list[str]) -> tuple[str, str] | None:
    for keyword in keywords:
        if len(keyword) < 2:
            continue
        index = text.find(keyword)
        if index < 0:
            continue
        line_start = text.rfind("\n", 0, index) + 1
        line_end = text.find("\n", index)
        if line_end < 0:
            line_end = len(text)
        excerpt = clip(text[line_start:line_end])
        if keyword in excerpt and len(excerpt) >= 12:
            return excerpt, keyword
    return None


def juan_path(source: dict) -> Path | None:
    if source.get("work") != "明史" or not str(source.get("volume", "")).isdigit():
        return None
    path = JUAN / f"juan_{int(source['volume']):03d}.txt"
    return path if path.exists() else None


def excerpt_for_month(chunk: str, month_name: str) -> str | None:
    start = chunk.find(month_name)
    if start < 0:
        return None
    rest = chunk[start + len(month_name) :]
    nxt = MONTH_RE.search(rest)
    finish = start + len(month_name) + (nxt.start() if nxt else len(rest))
    excerpt = clip(chunk[start:finish])
    if month_name in excerpt and len(excerpt) >= 12:
        return excerpt
    return None


def greg_spans(text: str) -> list[tuple[int, int, int]]:
    pattern = re.compile(r"(?:^|\n)[ \u3000]*((?:13|14|15|16)\d{2})年[ \u3000]*(?=\n)")
    matches = list(pattern.finditer(text))
    era_starts = [item.start() for item in ERA_RE.finditer(text)]
    spans = []
    for index, match in enumerate(matches):
        start = match.end()
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        for era_at in era_starts:
            if start < era_at < end:
                end = era_at
                break
        spans.append((int(match.group(1)), start, end))
    return spans


def sentence_around(chunk: str, name: str) -> str | None:
    index = chunk.find(name)
    if index < 0:
        return None
    sentence = max(chunk.rfind("。", 0, index), chunk.rfind("\n", 0, index)) + 1
    excerpt = clip(chunk[sentence : sentence + 1600])
    if name in excerpt and len(excerpt) >= 12:
        return excerpt
    return None


def event_passage(event: dict, source: dict, text: str, keywords: list[str]) -> dict | None:
    year = int(event["date"]["start"].split("-")[0])
    spans = {(era, nian): (start, end) for start, end, era, nian in year_spans(text)}
    months = month_names(event)
    chunks = []
    for era, nian in year_labels(year):
        if (era, nian) in spans:
            start, end = spans[(era, nian)]
            locator = f"{era}{'元' if nian == 1 else cn_year(nian)}年"
            chunks.append((text[start:end], locator))
    for greg_year, start, end in greg_spans(text):
        if greg_year == year:
            label = year_labels(year)[0][0] + ( "元年" if year_labels(year)[0][1] == 1 else cn_year(year_labels(year)[0][1]) + "年")
            chunks.append((text[start:end], label))
    for chunk, locator in chunks:
        for month_name in months:
            excerpt = excerpt_for_month(chunk, month_name)
            if excerpt:
                return make_passage("event", event["id"], source["id"], locator + month_name, excerpt)
        for name in keywords:
            excerpt = sentence_around(chunk, name)
            if excerpt:
                return make_passage("event", event["id"], source["id"], locator, excerpt)
    blob = S2T.convert((event["date"].get("display") or "") + (event["date"].get("note") or ""))
    era_names = "|".join(era for era, _ in ERAS)
    phrases = re.findall(
        rf"(?:(?:{era_names})?(?:元|[〇一二三四五六七八九十]+)年(?:閏)?(?:十一月|十二月|正月|二月|三月|四月|五月|六月|七月|八月|九月|十月))",
        blob,
    )
    allowed_eras = {year_labels(year)[0][0]}
    allowed_eras.update(era for era, _ in ERAS if era in blob)
    for phrase in phrases:
        index = text.find(phrase)
        if index < 0:
            continue
        if not phrase.startswith(tuple(era for era, _ in ERAS)):
            window = text[max(0, index - 400) : index]
            found = max(((window.rfind(era), era) for era, _ in ERAS if era in window), default=None)
            if found is None or found[0] < 0 or found[1] not in allowed_eras:
                continue
        excerpt = clip(text[index : index + 900])
        nearby = text[max(0, index - 240) : index] + excerpt
        if phrase in excerpt and len(excerpt) >= 12 and any(name in nearby for name in keywords):
            return make_passage("event", event["id"], source["id"], phrase, excerpt)
    if not months:
        title = S2T.convert(event.get("title") or "")
        ordered = [name for name in keywords if name in title] or keywords
        for name in ordered:
            for match in re.finditer(re.escape(name), text):
                if text[match.end() : match.end() + 1] != "，":
                    continue
                line_start = text.rfind("\n", 0, match.start()) + 1
                if text[line_start:match.start()].strip():
                    continue
                excerpt = sentence_around(text[match.start() :], name)
                if excerpt:
                    return make_passage("event", event["id"], source["id"], name, excerpt)
    return None


def cn_year(nian: int) -> str:
    digits = "一二三四五六七八九"
    if nian == 1:
        return "元"
    if nian < 10:
        return digits[nian - 1]
    if nian == 10:
        return "十"
    if nian < 20:
        return "十" + digits[nian - 11]
    tens, ones = divmod(nian, 10)
    return digits[tens - 1] + "十" + (digits[ones - 1] if ones else "")


def make_passage(target_type: str, target_id: str, source_id: str, locator: str, text: str) -> dict:
    return {
        "id": f"pass-{target_id}-{source_id}",
        "targetType": target_type,
        "targetId": target_id,
        "sourceId": source_id,
        "locator": locator[:80],
        "text": text,
    }


def person_names(person: dict) -> list[str]:
    raw = [person["name"], *person.get("aliases", [])]
    names = []
    for item in raw:
        traditional = S2T.convert(item)
        candidates = [traditional, item]
        if traditional.startswith("朱") and len(traditional) >= 3:
            candidates.append(traditional[1:])
        for candidate in candidates:
            if len(candidate) >= 2 and candidate not in names:
                names.append(candidate)
    return names


def person_passage(person: dict, source: dict, text: str) -> dict | None:
    for name in person_names(person):
        for match in re.finditer(re.escape(name), text):
            after = text[match.end() : match.end() + 1]
            before = text[match.start() - 1 : match.start()]
            header = after in "，\n" or before in "\n " or match.start() == 0
            if not header and match.start() > 0:
                continue
            sentence_start = max(text.rfind("。", 0, match.start()), text.rfind("\n", 0, match.start())) + 1
            excerpt = clip(text[sentence_start : sentence_start + 1600])
            if name in excerpt and len(excerpt) >= 12:
                return make_passage("person", person["id"], source["id"], name, excerpt)
        index = text.find(name)
        if index >= 0:
            sentence_start = max(text.rfind("。", 0, index), text.rfind("\n", 0, index)) + 1
            excerpt = clip(text[sentence_start : sentence_start + 1600])
            if name in excerpt and len(excerpt) >= 12:
                return make_passage("person", person["id"], source["id"], name, excerpt)
    return None


def main() -> int:
    sources = {item["id"]: item for item in load("sources.json")}
    events = load("events.json")
    people = load("people.json")
    cache: dict[str, str] = {}
    passages = []
    seen = set()
    missed_events = []
    missed_people = []

    def read_juan(source: dict) -> str | None:
        path = juan_path(source)
        if path is None:
            return None
        if path.name not in cache:
            cache[path.name] = path.read_text(encoding="utf-8")
        return cache[path.name]

    people_by_id = {item["id"]: item for item in people}
    for event in events:
        keywords = []
        for link in event.get("people", []):
            person = people_by_id.get(link["id"])
            if person:
                keywords.extend(person_names(person))
        hit = False
        for source_id in event.get("sourceIds", []):
            source = sources.get(source_id)
            text = read_juan(source) if source else None
            if not text:
                continue
            passage = event_passage(event, source, text, keywords)
            if passage and passage["id"] not in seen and compact_in(passage["text"], text):
                passages.append(passage)
                seen.add(passage["id"])
                hit = True
        if not hit and any(read_juan(sources[sid]) for sid in event.get("sourceIds", []) if sid in sources):
            missed_events.append(event["id"])

    for person in people:
        hit = False
        for source_id in person.get("sourceIds", []):
            source = sources.get(source_id)
            text = read_juan(source) if source else None
            if not text:
                continue
            passage = person_passage(person, source, text)
            if passage and passage["id"] not in seen and compact_in(passage["text"], text):
                passages.append(passage)
                seen.add(passage["id"])
                hit = True
                break
        local = [sid for sid in person.get("sourceIds", []) if sid in sources and read_juan(sources[sid])]
        if local and not hit:
            missed_people.append(person["id"])

    passages.sort(key=lambda item: (item["targetType"], item["targetId"], item["sourceId"]))
    dump("passages.json", passages)
    print(f"passages {len(passages)}")
    print(f"missed events {len(missed_events)}")
    for item in missed_events:
        print("  event", item)
    print(f"missed people {len(missed_people)}")
    for item in missed_people:
        print("  person", item)
    return 0 if not missed_events and not missed_people else 1


def compact_in(excerpt: str, text: str) -> bool:
    return re.sub(r"\s+", "", excerpt) in re.sub(r"\s+", "", text)


if __name__ == "__main__":
    raise SystemExit(main())
