"""Apply reviewed card content and report coverage from the finished records."""

from collections import Counter
import csv
from hashlib import sha256
import io
from pathlib import Path
import re

from mdict_extract import is_chinese


REVIEWED = Path(__file__).with_name("reviewed-vocabulary.tsv")
REVIEWED_EXAMPLES = Path(__file__).with_name("reviewed-vocabulary-examples.tsv")
FIELDS = ("id", "pos", "en", "zh", "example_en", "example_zh")
COVERAGE = ("senses", "examples", "grammar", "dualAudio")


def load_reviews(cards):
    ids = {card["id"] for card in cards}
    reviews = {}
    with REVIEWED.open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream, delimiter="\t")
        if reader.fieldnames != list(FIELDS):
            raise ValueError("Invalid reviewed vocabulary header")
        for row in reader:
            if set(row) != set(FIELDS) or any(value is None for value in row.values()):
                raise ValueError(f"Invalid reviewed vocabulary row at line {reader.line_num}")
            card_id, pos, en, zh, example_en, example_zh = (row[key].strip() for key in FIELDS)
            if (not card_id or card_id in reviews or not pos or bool(en) != bool(zh)
                    or bool(example_en) != bool(example_zh) or example_en and not en
                    or zh and not is_chinese(zh) or example_zh and not is_chinese(example_zh)):
                raise ValueError(f"Invalid reviewed vocabulary entry: {card_id}")
            reviews[card_id] = {"pos": pos, "en": en, "zh": zh,
                                "example_en": example_en, "example_zh": example_zh}
    with REVIEWED_EXAMPLES.open(encoding="utf-8", newline="") as stream:
        reader = csv.reader(stream, delimiter="\t")
        if next(reader, []) != ["id", "sense_sha256", "example_en", "example_zh"]:
            raise ValueError("Invalid reviewed examples header")
        for card_id, fingerprint, en, zh in reader:
            if (not card_id or card_id in reviews or not re.fullmatch("[a-f0-9]{64}", fingerprint)
                    or not en.strip() or not is_chinese(zh)):
                raise ValueError(f"Invalid reviewed example: {card_id}")
            reviews[card_id] = {"sense": fingerprint, "example_en": en, "example_zh": zh}
    return {card_id: review for card_id, review in reviews.items() if card_id in ids}


def has_examples(senses):
    return any(sense["examples"] for sense in senses)


def sense_fingerprint(sense):
    return sha256("\0".join(sense[field] for field in ("pos", "en", "zh")).encode("utf-8")).hexdigest()


def apply_review(card, record, review):
    if not review:
        return []
    fields = []
    senses = record.get("senses", [])
    if fingerprint := review.get("sense"):
        if not has_examples(senses):
            for sense in senses:
                if sense_fingerprint(sense) != fingerprint:
                    continue
                sense["examples"].append({
                    "en": review["example_en"], "zh": review["example_zh"], "audio": {},
                    "source": {"editor": "HWorkTime", "entry": card["id"], "pos": sense["pos"]},
                })
                return ["examples"]
        return []
    pos = review["pos"]
    source = {"editor": "HWorkTime", "entry": card["id"], "pos": pos}
    if senses and (card["kind"] == "phrase" or re.search(r"\s", card["word"])):
        for sense in senses:
            if sense["pos"] != pos:
                sense["pos"] = pos
                sense["posSource"] = source
        fields.append("grammar")
    elif senses and not any(sense["pos"] for sense in senses):
        senses[0]["pos"] = pos
        senses[0]["posSource"] = source
        fields.append("grammar")

    needs_definition = not senses and review["en"]
    needs_example = not has_examples(senses) and review["example_en"]
    if needs_definition or needs_example:
        match = next((sense for sense in senses
                      if (sense["en"], sense["zh"]) == (review["en"], review["zh"])), None)
        if match is None:
            match = {"en": review["en"], "zh": review["zh"], "pos": pos,
                     "source": source, "examples": []}
            record.setdefault("senses", []).append(match)
            record["sources"].setdefault("senses", []).append(source)
            fields.append("senses")
        if needs_example:
            match["examples"].append({"en": review["example_en"], "zh": review["example_zh"],
                                      "source": source, "audio": {}})
            fields.append("examples")
    return fields


def coverage_report(cards, records, audits):
    count = Counter()
    books = {}
    missing_audio = []
    missing_text = []
    for card, record, audit in zip(cards, records, audits, strict=True):
        senses = record.get("senses", [])
        readings = record["readings"]
        missing_accents = [accent for accent in ("uk", "us")
                           if not readings.get(accent, {}).get("audio")]
        found = {"senses": bool(senses), "examples": has_examples(senses),
                 "grammar": any(sense["pos"] for sense in senses),
                 "dualAudio": not missing_accents}
        count.update(found)
        for book in card["books"]:
            book_count = books.setdefault(book, Counter())
            book_count["cards"] += 1
            book_count.update(found)
        identity = {"id": card["id"], "word": card["word"], "books": card["books"]}
        if missing_accents:
            reasons = [audit["fields"].get(f"audio-{accent}-reason", "missing")
                       for accent in missing_accents]
            missing_audio.append({**identity, "missing": missing_accents, "reasons": reasons})
        missing_fields = [field for field in COVERAGE[:-1] if not found[field]]
        if missing_fields:
            missing_text.append({**identity, "missing": missing_fields})
    return {"cards": len(cards), "covered": dict(count), "books": books,
            "missingAudio": missing_audio, "missingText": missing_text}


def gaps_csv(gaps, headings):
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer)
    writer.writerow(headings)
    for row in gaps:
        writer.writerow([row["id"], row["word"], " ".join(row["books"]),
                         " ".join(row["missing"]), *(
                             [" ".join(row["reasons"])] if "reasons" in row else [])])
    return buffer.getvalue().encode("utf-8-sig")
