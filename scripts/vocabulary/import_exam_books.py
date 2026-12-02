"""Update exam book membership and order from the four reference workbooks."""

import argparse
from collections import defaultdict
import csv
from hashlib import sha256
import json
import io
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
        1293: ("delt", (), "continuation of the verb gloss for deal in row 1241"),
        1510: ("dreadfu", ("dreadful",), "phonetic and gloss columns agree with the complete IELTS headword"),
        1853: (False, ("false",), "Excel boolean"),
        2575: ("inser", ("insert",), "the final t begins the gloss cell"),
        2669: ("'iŋgliʃmən", ("Englishman",), "headword recovered from pronunciation and gloss"),
        2695: ("jɔ:z", ("yours",), "headword recovered from pronunciation and gloss"),
        3066: ("mə'ridi:əm", ("meridiem",), "headword recovered from pronunciation and neighboring rows"),
        3142: ("momen", ("moment",), "the final t begins the gloss cell"),
        4058: ("reservior", ("reservoir",), "the original gloss lists the correct spelling"),
        4196: ("<formula>", (), "broken formula with no recoverable headword"),
        4874: ("systematic(al)", ("systematic", "systematical"), "split alternatives"),
        5017: ("ti:θ", ("teeth",), "headword recovered from pronunciation and neighboring rows"),
        5147: (True, ("true",), "Excel boolean"),
        5324: ("'vəultidʒ", ("voltage",), "headword recovered from pronunciation and gloss"),
    },
    "ielts": {
        326: ("aminoacid", ("amino acid",), "standard spacing and the exact dictionary headword"),
        698: ("ball-pointpen", ("ballpoint pen",), "the Chinese gloss and dictionary headword agree"),
        2159: ("delcredere", ("del credere",), "standard spacing confirmed by the trade meaning"),
        5724: ("o-clock", ("o'clock",), "the CET-6 original gives the same time expression"),
        6591: ("programer", ("programmer",), "the written gloss identifies a person who writes programs"),
        6592: ("programing", ("programming",), "use the standard spelling for the original computing sense"),
        7318: ("salution", ("salutation",), "spelling confirmed by the greeting sense"),
        8848: ("unemloyment", ("unemployment",), "the next source row supplies the correct spelling"),
    },
    "toefl": {
        2041: ("datebase", ("database",), "the original gloss means database"),
        2661: ("eletricity", ("electricity",), "the original gloss means electricity"),
        5011: ("loder", ("loader",), "the computing gloss identifies a loader"),
        5060: ("Lowa", ("Iowa",), "the original gloss explicitly identifies the US state"),
        5092: ("lvory", ("ivory",), "the original gloss identifies ivory"),
        5098: ("macdonald", ("McDonald's",), "the original gloss names the restaurant chain"),
        5296: ("merchandis", ("merchandise",), "the original noun and verb glosses agree with merchandise"),
        5430: ("misinterprete", ("misinterpret",), "the original gloss identifies misinterpret"),
        5693: ("Netherland", ("Netherlands",), "the original gloss identifies the country"),
    },
}
# The stable IDs of earlier cards remain valid in backups and review history.
HEADWORD_REPAIRS = {"delt": "deal", **{
    original.casefold(): alternatives[0]
    for corrections in CORRECTIONS.values()
    for original, alternatives, _ in corrections.values()
    if isinstance(original, str) and WORD.fullmatch(original)
    and len(alternatives) == 1 and original != alternatives[0]
}}
UNCONFIRMED = {
    "ielts": {
        2802: ("endures", "词头是 endure 的第三人称单数，原释义却是“最终用户”，顺序版和乱序版均有冲突。"),
        4760: ("le", "原释义指引导或领先，两版都只有 le。无法确认是 lead 的残片还是其他词头。"),
    },
    "toefl": {
        225: ("aie", "原表缩写没有展开式，释义不足以唯一确认英文全称。"),
        3690: ("grande", "释义更接近 grand，原表未给词源或上下文，无法确认是否为误拼。"),
        3806: ("hander", "释义是支持器或夹头，无法确认应为 holder 还是其他器件名称。"),
        5813: ("nss", "原表同时给出卫星导航系统和供氮系统，无法确认该词卡应采用哪个展开式。"),
        6239: ("pella", "原释义为“斗篷”，可能把服饰名 palla 拼错，也可能混入专名 Pella，缺乏佐证。"),
    },
}
BOOK_TAGS = ("cet6", "kaoyan", "toefl", "ielts", "daily")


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
    if book == "cet6":
        if not glosses[1241].endswith("vt.(dealtdealt") or not shifted_glosses[1293].startswith(")"):
            raise ValueError("Unexpected cells in the CET-6 deal gloss")
        glosses[1241] = glosses[1241].removesuffix("vt.(dealtdealt") + "vt. (dealt, dealt) " + shifted_glosses[1293][1:]
        for truncated in (2575, 3142):
            if not glosses[truncated].startswith("t "):
                raise ValueError(f"Unexpected shifted suffix in CET-6 row {truncated}")
            glosses[truncated] = glosses[truncated][2:]
    if book == "ielts":
        if glosses.get(326) != "氨。":
            raise ValueError("Unexpected source gloss for amino acid")
        glosses[326] = "n. 氨基酸"

    words = {}
    meanings = defaultdict(dict)
    first = {}
    duplicates = []
    corrections = []
    unresolved = []
    for row in range(first_row, last_row + 1):
        value = rows.get(row)
        gloss = glosses.get(row)
        if issue := UNCONFIRMED.get(book, {}).get(row):
            expected, reason = issue
            if value != expected:
                raise ValueError(f"Unexpected unconfirmed headword in {sheet} row {row}: {value!r}")
            unresolved.append({"row": row, "original": value, "gloss": gloss or "", "reason": reason})
            gloss = None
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
        "unconfirmed": unresolved,
    }, {word: "\n".join(texts) for word, texts in meanings.items()}


def build_catalog(base, source):
    entries = base["entries"]
    by_id = {entry["id"]: entry for entry in entries}
    if len(by_id) != len(entries):
        raise ValueError("Duplicate IDs in the current vocabulary catalog")
    by_word = defaultdict(list)
    legacy_by_word = defaultdict(list)
    for entry in entries:
        if entry["kind"] == "word":
            if corrected := HEADWORD_REPAIRS.get(entry["id"]):
                legacy_by_word[key(corrected)].append(entry["id"])
            else:
                by_word[key(entry["word"])].append(entry["id"])

    new_entries = {}
    order = {}
    membership = defaultdict(set)
    reports = {}
    for book in SOURCES:
        headwords, report, _ = load_book(source, book)
        ids = []
        for normalized, word in headwords.items():
            matches = by_word.get(normalized) or legacy_by_word.get(normalized)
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
        tags = membership.get(entry["id"], set()) | (set(entry["books"]) & {"daily"})
        books = [book for book in BOOK_TAGS if book in tags]
        if books:
            updated.append({**entry, "word": HEADWORD_REPAIRS.get(entry["id"], entry["word"]),
                            "books": books})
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
    parser.add_argument("--unconfirmed", type=Path,
                        default=ROOT / "OutResource/unconfirmed-vocabulary-headwords.csv")
    args = parser.parse_args()
    source = args.catalog.read_text(encoding="utf-8-sig").strip()
    if not source.startswith(PREFIX) or not source.endswith(";"):
        raise ValueError("Expected the active vocabulary catalog")
    updated, report = build_catalog(json.loads(source[len(PREFIX):-1]), args.source)
    write_text(args.report, json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    rows = io.StringIO(newline="")
    writer = csv.writer(rows)
    writer.writerow(["book", "file", "sheet", "row", "headword", "gloss", "reason"])
    for book, info in report["books"].items():
        for item in info["unconfirmed"]:
            writer.writerow([book, info["file"], info["sheet"], item["row"],
                             item["original"], item["gloss"], item["reason"]])
    write_text(args.unconfirmed, "\ufeff" + rows.getvalue())
    write_text(args.output or args.catalog, PREFIX + json.dumps(updated, ensure_ascii=False, separators=(",", ":")) + ";\n")
    for book, info in report["books"].items():
        print(f"{book}: {info['cardsAfter']:,} cards (+{len(info['added']):,}, -{len(info['removed']):,})")
    print(f"Catalog: {report['catalogCardsAfter']:,} cards. Report: {args.report}")


if __name__ == "__main__":
    main()
