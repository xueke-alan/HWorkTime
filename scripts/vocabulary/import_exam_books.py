"""Update exam book membership and order from the four reference workbooks."""

import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
import unicodedata

from exam_workbook import read_column


ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "assets/data/vocabulary/catalog.js"
PREFIX = "WorkTimeApp.data.vocabularyCatalog="
WORD = re.compile(r"[a-z][a-z0-9'. /-]{0,99}", re.ASCII | re.IGNORECASE)
PUNCTUATION = str.maketrans({"‘": "'", "’": "'", "‐": "-", "‑": "-"})
ABBREVIATIONS = {"a.m": "a.m.", "p.m": "p.m."}
SOURCES = {
    "kaoyan": (
        "01.考研英语大纲词汇/01.正序版+乱序版（带音标）/01.考研英语词汇正序版.xls",
        "Sheet1", 0, 2, 1, 5493,
    ),
    "cet6": (
        "03.六级词汇/01-六级词汇顺序版+乱序版/大学英语六级词汇完整版带音标-顺序版.xls",
        "单词", 1, 3, 2, 5564,
    ),
    "ielts": ("06.雅思词汇/雅思9400词/雅思词汇9400词EXCEL版-顺序版.xls", "全部9400", 1, 2, 1, 9389),
    "toefl": ("07.托福词汇/托福正序.xlsx", "Sheet1", 1, 3, 2, 9783),
}
# These CET-6 rows have a usable original gloss in C and a blank cell in D.
CET6_SHIFTED_GLOSS_ROWS = {2209, 2669, 2695, 5324}
# Each exception is tied to the expected original cell value and its 1-based row.
CORRECTIONS = {
    "kaoyan": {
        1: ("a/an", ("a", "an"), "split alternatives"),
        1826: (False, ("false",), "Excel boolean"),
        5116: (True, ("true",), "Excel boolean"),
    },
    "cet6": {
        1853: (False, ("false",), "Excel boolean"),
        2669: ("'iŋgliʃmən", ("Englishman",), "headword recovered from pronunciation and gloss"),
        2695: ("jɔ:z", ("yours",), "headword recovered from pronunciation and gloss"),
        3066: ("mə'ridi:əm", ("meridiem",), "headword recovered from pronunciation and neighboring rows"),
        4196: ("<formula>", (), "broken formula with no recoverable headword"),
        4874: ("systematic(al)", ("systematic", "systematical"), "split alternatives"),
        5017: ("ti:θ", ("teeth",), "headword recovered from pronunciation and neighboring rows"),
        5147: (True, ("true",), "Excel boolean"),
        5324: ("'vəultidʒ", ("voltage",), "headword recovered from pronunciation and gloss"),
    },
}
BOOK_TAGS = ("cet4", "cet6", "kaoyan", "toefl", "ielts", "daily")


def spelling(value):
    return " ".join(unicodedata.normalize("NFKC", value).translate(PUNCTUATION).split())


def key(word):
    folded = spelling(word).casefold()
    return ABBREVIATIONS.get(folded, folded)


def load_book(source, book):
    filename, sheet, column, gloss_column, first_row, last_row = SOURCES[book]
    payload = (source / filename).read_bytes()
    rows = read_column(payload, sheet, column)
    if max(rows, default=0) != last_row or (first_row == 2 and rows.get(1) != "单词"):
        raise ValueError(f"Check the worksheet and row range for {filename}")
    glosses = read_column(payload, sheet, gloss_column)
    shifted_glosses = read_column(payload, sheet, gloss_column - 1) if book == "cet6" else {}

    words = {}
    meanings = defaultdict(dict)
    first = {}
    duplicates = []
    corrections = []
    for row in range(first_row, last_row + 1):
        value = rows.get(row)
        gloss = glosses.get(row)
        if not gloss and book == "cet6" and row in CET6_SHIFTED_GLOSS_ROWS:
            gloss = shifted_glosses.get(row)
        correction = CORRECTIONS.get(book, {}).get(row)
        if correction is None:
            alternatives = (value,)
        else:
            expected, alternatives, reason = correction
            if type(value) is not type(expected) or value != expected:
                raise ValueError(f"Unexpected content in {sheet} row {row}: {value!r}")
            corrections.append({"row": row, "original": value, "headwords": alternatives, "reason": reason})
        for term in alternatives:
            if not isinstance(term, str) or not WORD.fullmatch(spelling(term)):
                raise ValueError(f"Invalid headword in {sheet} row {row}: {term!r}")
            word = spelling(term)
            normalized = key(word)
            if isinstance(gloss, str) and gloss.strip() and gloss not in ("<non-text>", "<formula>"):
                meanings[normalized][gloss] = None
            if normalized in words:
                duplicates.append({"row": row, "headword": word, "firstRow": first[normalized]})
                continue
            first[normalized] = row
            words[normalized] = ABBREVIATIONS.get(word.casefold(), word)
    return words, {
        "file": filename, "sha256": sha256(payload).hexdigest(), "sheet": sheet,
        "column": chr(ord("A") + column), "sourceRows": last_row - first_row + 1,
        "headwords": len(words), "duplicates": duplicates, "corrections": corrections,
    }, {word: "\n".join(texts) for word, texts in meanings.items()}


def build_catalog(base, source):
    entries = base["entries"]
    by_id = {entry["id"]: entry for entry in entries}
    if len(by_id) != len(entries):
        raise ValueError("Duplicate IDs in the current vocabulary catalog")
    by_word = defaultdict(list)
    for entry in entries:
        if entry["kind"] == "word":
            by_word[key(entry["word"])].append(entry["id"])

    new_entries = {}
    order = {}
    membership = defaultdict(set)
    reports = {}
    for book in SOURCES:
        headwords, report, _ = load_book(source, book)
        ids = []
        for normalized, word in headwords.items():
            matches = by_word.get(normalized)
            if matches is None:
                if normalized in by_id:
                    raise ValueError(f"New headword {word!r} collides with ID {normalized!r}")
                new_entries.setdefault(normalized, {
                    "id": normalized, "word": word, "books": [], "rank": 999999, "kind": "word",
                })
                matches = [normalized]
            ids.extend(matches)
            for card_id in matches:
                membership[card_id].add(book)
        previous = {card["id"] for card in entries if book in card["books"]}
        selected = set(ids)
        order[book] = ids
        reports[book] = {
            **report, "cardsBefore": len(previous), "cardsAfter": len(ids),
            "added": [card_id for card_id in ids if card_id not in previous],
            "removed": [card["id"] for card in entries
                        if card["id"] in previous and card["id"] not in selected],
        }

    updated = []
    for entry in [*entries, *new_entries.values()]:
        tags = (set(entry["books"]) - SOURCES.keys()) | membership.get(entry["id"], set())
        known = [book for book in BOOK_TAGS if book in tags]
        other = [book for book in entry["books"] if book not in BOOK_TAGS]
        updated.append({**entry, "books": [*known, *other]})
    return {**base, "entries": updated, "bookOrder": order}, {
        "catalogCardsBefore": len(entries), "catalogCardsAfter": len(updated),
        "newCardIds": list(new_entries), "books": reports,
    }


def write_text(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, suffix=".tmp", delete=False) as stream:
        temporary = Path(stream.name)
        stream.write(text.encode("utf-8"))
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT / "OutResource")
    parser.add_argument("--catalog", type=Path, default=CATALOG)
    parser.add_argument("--output", type=Path, help="Write the catalog to a separate preview path")
    parser.add_argument("--report", type=Path, default=ROOT / "OutResource/exam-vocabulary-import-report.json")
    args = parser.parse_args()
    source = args.catalog.read_text(encoding="utf-8-sig").strip()
    if not source.startswith(PREFIX) or not source.endswith(";"):
        raise ValueError("Expected the active vocabulary catalog")
    updated, report = build_catalog(json.loads(source[len(PREFIX):-1]), args.source)
    write_text(args.report, json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    write_text(args.output or args.catalog, PREFIX + json.dumps(updated, ensure_ascii=False, separators=(",", ":")) + ";\n")
    for book, info in report["books"].items():
        print(f"{book}: {info['cardsAfter']:,} cards (+{len(info['added']):,}, -{len(info['removed']):,})")
    print(f"Catalog: {report['catalogCardsAfter']:,} cards. Report: {args.report}")


if __name__ == "__main__":
    main()
