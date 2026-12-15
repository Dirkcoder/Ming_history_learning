#!/usr/bin/env python3
"""Validate the P2 sample dataset and its cross-references.

The script builds the same bundle that the future build step will consume,
validates it against data/schema.json, then checks every id reference and a few
date/ordering invariants that JSON Schema cannot express.

Usage:
    python3 scripts/validate.py
    python3 scripts/validate.py --strict
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
FILES = {
    "meta": "meta.json",
    "emperors": "emperors.json",
    "events": "events.json",
    "people": "people.json",
    "relations": "relations.json",
    "glossary": "glossary.json",
    "maps": "maps.json",
    "sources": "sources.json",
    "passages": "passages.json",
    "paintings": "paintings.json",
}


def load_json(path: Path):
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def build_bundle() -> dict:
    bundle = {}
    for key, filename in FILES.items():
        bundle[key] = load_json(DATA / filename)
    return bundle


def date_key(value: str) -> tuple[int, int, int]:
    parts = [int(part) for part in value.split("-")]
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts[:3])  # type: ignore[return-value]


def collect_text(value) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return " ".join(collect_text(item) for item in value)
    if isinstance(value, dict):
        return " ".join(collect_text(item) for item in value.values())
    return ""


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--strict", action="store_true", help="treat warnings as errors")
    args = parser.parse_args()

    bundle = build_bundle()
    schema = load_json(DATA / "schema.json")
    errors: list[str] = []
    warnings: list[str] = []

    validator = Draft202012Validator(schema)
    for error in sorted(validator.iter_errors(bundle), key=lambda item: list(item.path)):
        path = "/".join(str(part) for part in error.path) or "<root>"
        errors.append(f"schema {path}: {error.message}")

    # Unique ids within each collection.
    indexes: dict[str, dict[str, dict]] = {}
    for collection in ("emperors", "events", "people", "relations", "glossary", "maps", "sources", "passages", "paintings"):
        index: dict[str, dict] = {}
        for item in bundle[collection]:
            item_id = item.get("id")
            if item_id in index:
                errors.append(f"duplicate {collection} id: {item_id}")
            index[item_id] = item
        indexes[collection] = index

    def require(collection: str, item_id: str, where: str) -> dict | None:
        if item_id not in indexes[collection]:
            errors.append(f"{where}: missing {collection} id {item_id}")
            return None
        return indexes[collection][item_id]

    def require_person_or_emperor(item_id: str, where: str) -> None:
        if item_id not in indexes["people"] and item_id not in indexes["emperors"]:
            errors.append(f"{where}: missing person/emperor id {item_id}")

    # Sources must exist.
    for collection in ("emperors", "events", "people", "relations", "glossary", "maps", "passages", "paintings"):
        for item in bundle[collection]:
            for source_id in item.get("sourceIds", []):
                require("sources", source_id, f"{collection}/{item.get('id')}")
    for item in bundle["events"]:
        quote = item.get("quote")
        if quote:
            require("sources", quote.get("sourceId"), f"events/{item['id']}/quote")
        for dispute in item.get("disputes", []):
            for source_id in dispute.get("sourceIds", []):
                require("sources", source_id, f"events/{item['id']}/dispute")

    # Emperor references.
    for emperor in bundle["emperors"]:
        for event_id in emperor.get("eventIds", []):
            require("events", event_id, f"emperor/{emperor['id']}/eventIds")
        for person_id in emperor.get("peopleGroups", {}).values():
            for item_id in person_id:
                require("people", item_id, f"emperor/{emperor['id']}/peopleGroups")
        for glossary_id in emperor.get("glossaryIds", []):
            require("glossary", glossary_id, f"emperor/{emperor['id']}/glossaryIds")
        if date_key(emperor["reign"]["start"]) > date_key(emperor["reign"]["end"]):
            errors.append(f"emperor/{emperor['id']}: reign start after end")
        if date_key(emperor["born"]) > date_key(emperor["died"]):
            errors.append(f"emperor/{emperor['id']}: born after died")

    # Event references.
    for event in bundle["events"]:
        for emperor_id in event.get("emperorIds", []):
            require("emperors", emperor_id, f"event/{event['id']}/emperorIds")
        for person in event.get("people", []):
            require_person_or_emperor(person.get("id"), f"event/{event['id']}/people")
        for event_id in event.get("relatedEventIds", []):
            require("events", event_id, f"event/{event['id']}/relatedEventIds")
        for glossary_id in event.get("glossaryIds", []):
            require("glossary", glossary_id, f"event/{event['id']}/glossaryIds")
        if event["date"].get("end") and date_key(event["date"]["start"]) > date_key(event["date"]["end"]):
            errors.append(f"event/{event['id']}: start after end")

    # Person references.
    for person in bundle["people"]:
        if person["born"] != "unknown" and person["died"] != "unknown":
            if date_key(person["born"]) > date_key(person["died"]):
                errors.append(f"person/{person['id']}: born after died")
        for emperor_id in person.get("emperorIds", []):
            require("emperors", emperor_id, f"person/{person['id']}/emperorIds")
        for event_id in person.get("eventIds", []):
            require("events", event_id, f"person/{person['id']}/eventIds")
        for emperor_relation in person.get("emperorRelations", []):
            require(
                "emperors",
                emperor_relation.get("emperorId"),
                f"person/{person['id']}/emperorRelations",
            )
            for source_id in emperor_relation.get("sourceIds", []):
                require(
                    "sources",
                    source_id,
                    f"person/{person['id']}/emperorRelations/sourceIds",
                )
            for phase in emperor_relation.get("phases", []):
                for source_id in phase.get("sourceIds", []):
                    require(
                        "sources",
                        source_id,
                        f"person/{person['id']}/emperorRelations/phases",
                    )
        for relation_id in person.get("relationIds", []):
            relation = require("relations", relation_id, f"person/{person['id']}/relationIds")
            if relation and person["id"] not in (relation.get("from"), relation.get("to")):
                errors.append(f"person/{person['id']}: relation {relation_id} does not touch this person")

    # Relation endpoints and reverse links.
    for relation in bundle["relations"]:
        for endpoint in (relation.get("from"), relation.get("to")):
            known = endpoint in indexes["people"] or endpoint in indexes["emperors"]
            if not known:
                errors.append(f"relation/{relation['id']}: unknown endpoint {endpoint}")
        for endpoint in (relation.get("from"), relation.get("to")):
            if endpoint in indexes["people"]:
                person = indexes["people"][endpoint]
                if relation["id"] not in person.get("relationIds", []):
                    warnings.append(
                        f"relation/{relation['id']}: not listed in person/{endpoint}/relationIds"
                    )

    # Glossary references.
    for term in bundle["glossary"]:
        for event_id in term.get("relatedEventIds", []):
            require("events", event_id, f"glossary/{term['id']}/relatedEventIds")
        for person_id in term.get("relatedPersonIds", []):
            require("people", person_id, f"glossary/{term['id']}/relatedPersonIds")

    # Map references.
    for map_item in bundle["maps"]:
        require("sources", map_item.get("sourceId"), f"map/{map_item['id']}/sourceId")
        image = ROOT / map_item.get("image", "")
        if not image.is_file():
            errors.append(f"map/{map_item['id']}: image file missing")
        for place in map_item.get("places", []):
            for event_id in place.get("eventIds", []):
                require("events", event_id, f"map/{map_item['id']}/place/{place['name']}")
            for person_id in place.get("personIds", []):
                require_person_or_emperor(person_id, f"map/{map_item['id']}/place/{place['name']}")
    for painting in bundle["paintings"]:
        require("sources", painting.get("sourceId"), f"painting/{painting['id']}/sourceId")
        image = ROOT / painting.get("image", "")
        if not image.is_file():
            errors.append(f"painting/{painting['id']}: image file missing")
        for event_id in painting.get("relatedEventIds", []):
            require("events", event_id, f"painting/{painting['id']}/relatedEventIds")

    # Original-text passages must be exact slices of the local 明史 file.
    mingshi_dir = ROOT / "Historical_Materials" / "01_primary" / "mingshi"
    juan_cache: dict[str, str] = {}

    def juan_text(source_id: str) -> str | None:
        source = indexes["sources"].get(source_id)
        if not source or source.get("work") != "明史":
            return None
        volume = str(source.get("volume", ""))
        if not volume.isdigit():
            return None
        if volume not in juan_cache:
            path = mingshi_dir / f"juan_{int(volume):03d}.txt"
            juan_cache[volume] = path.read_text(encoding="utf-8") if path.exists() else ""
        return juan_cache[volume] or None

    def compact(value: str) -> str:
        return re.sub(r"\s+", "", value)

    covered = {"event": set(), "person": set()}
    for passage in bundle["passages"]:
        where = f"passage/{passage.get('id')}"
        source = require("sources", passage.get("sourceId"), where)
        target_type = passage.get("targetType")
        target_id = passage.get("targetId")
        collection = {"event": "events", "person": "people"}.get(target_type)
        if collection is None:
            errors.append(f"{where}: unknown targetType {target_type}")
            continue
        target = require(collection, target_id, where)
        if target and passage.get("sourceId") not in target.get("sourceIds", []):
            errors.append(f"{where}: source {passage.get('sourceId')} is not on {target_type}/{target_id}")
        text = passage.get("text") or ""
        file_text = juan_text(passage.get("sourceId")) if source else None
        if file_text is None:
            errors.append(f"{where}: no local 明史 file for {passage.get('sourceId')}")
        elif compact(text) not in compact(file_text):
            errors.append(f"{where}: text is not a continuous excerpt of the juan file")
        else:
            covered[target_type].add(target_id)

    for event in bundle["events"]:
        mingshi_ids = [sid for sid in event.get("sourceIds", []) if juan_text(sid)]
        if mingshi_ids and event["id"] not in covered["event"]:
            errors.append(f"event/{event['id']}: no original-text passage")
    for person in bundle["people"]:
        mingshi_ids = [sid for sid in person.get("sourceIds", []) if juan_text(sid)]
        if mingshi_ids and person["id"] not in covered["person"]:
            errors.append(f"person/{person['id']}: no original-text passage")

    # P2 sample completeness and basic ordering.
    if len(bundle["emperors"]) < 3:
        errors.append("P2 sample: expected at least 3 emperors")
    if len(bundle["events"]) < 3:
        errors.append("P2 sample: expected at least 3 events")
    if len(bundle["people"]) < 6:
        errors.append("P2 sample: expected at least 6 people")
    event_dates = [event["date"]["start"] for event in bundle["events"]]
    if event_dates != sorted(event_dates):
        warnings.append("events are not in chronological order; timeline builder will sort")

    # Text volume.
    text = collect_text(
        {
            "emperors": bundle["emperors"],
            "events": bundle["events"],
            "people": bundle["people"],
            "glossary": bundle["glossary"],
        }
    )
    chinese_chars = len(re.findall(r"[\u4e00-\u9fff]", text))

    print("== 明史·十六帝 P2 数据校验 ==")
    for collection in ("emperors", "events", "people", "relations", "glossary", "maps", "sources", "passages", "paintings"):
        print(f"{collection:12s}: {len(bundle[collection])}")
    passage_chars = len(re.findall(r"[\u4e00-\u9fff]", collect_text(bundle["passages"])))
    print(f"{'中文字符':12s}: {chinese_chars:,}")
    print(f"{'原文摘录':12s}: {passage_chars:,}")
    print(f"errors: {len(errors)}  warnings: {len(warnings)}")

    for message in errors[:40]:
        print("ERROR  ", message)
    for message in warnings[:20]:
        print("WARN   ", message)
    if len(errors) > 40:
        print(f"... {len(errors) - 40} more errors")
    if len(warnings) > 20:
        print(f"... {len(warnings) - 20} more warnings")

    if errors or (args.strict and warnings):
        return 1
    print("OK: schema and cross-references are valid.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
