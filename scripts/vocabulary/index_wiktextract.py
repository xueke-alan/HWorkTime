"""Index English word-formation templates from the pinned Wiktextract JSONL dump."""

import argparse
import gzip
from hashlib import file_digest
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile

DUMP_HASH = "4d03b6cba283744756c57ff661c2c6cbfe34fcf8ff513a966576cf7d97e91a99"
WORD = re.compile(r"[a-z]+")
UNCERTAIN = re.compile(r"\b(perhaps|probably|possibly|uncertain|compare|may|might|folk|disputed|alternative|not from|not derived)\b", re.I)


def construction(entry, template):
    args = template.get("args", {})
    name = template["name"]
    if args.get("1") != "en" or UNCERTAIN.search(entry.get("etymology_text", "")):
        return
    params = [args[str(i)] for i in sorted(int(k) for k in args if k.isdecimal() and int(k) >= 2)]
    if name in ("ety", "etymon"):
        if not params or params[0] not in (":af", ":affix", ":com", ":compound"):
            return
        params = params[1:]
        if any(":" in p or "<" in p for p in params):
            return
    elif name in ("af", "affix", "prefix", "pre", "suffix", "suf", "compound", "com", "confix"):
        text = entry.get("etymology_text", "")
        expansion = template.get("expansion")
        if not expansion or expansion not in text:
            return
        before = text.split(expansion, 1)[0].strip()
        if before and not re.search(r"(?:^|\b)(?:from|equivalent to|by surface analysis,?)$", before, re.I):
            return
    else:
        return
    parts = []
    for i, param in enumerate(params):
        if any(args.get(f"{key}{i + 1}") for key in ("lang", "alt")):
            return
        form = param.strip("-")
        if not WORD.fullmatch(form):
            return
        if param.endswith("-") or (i < len(params) - 1 and name in ("prefix", "pre")) or (i == 0 and name == "confix"):
            role = "prefix"
        elif param.startswith("-") or (i > 0 and name in ("suffix", "suf")) or (i == len(params)-1 and name == "confix"):
            role = "suffix"
        else:
            role = "root"
        parts.append([role, form, args.get(f"id{i + 1}", "")])
    if len(parts) >= 2 and any(p[0] == "root" for p in parts):
        return parts


def build_index(dump, output, catalog):
    with dump.open("rb") as stream:
        if file_digest(stream, "sha256").hexdigest() != DUMP_HASH:
            raise ValueError("Unexpected Wiktextract dump checksum")
    entries = json.loads(catalog.read_text(encoding="utf-8-sig").partition("=")[2].strip().removesuffix(";"))["entries"]
    wanted = set()
    for card in entries:
        word = card["word"].lower()
        if WORD.fullmatch(word):
            for i in range(len(word)):
                for j in range(i + 2, len(word) + 1):
                    stem = word[i:j]
                    wanted.update((stem, stem + "e", stem.removesuffix("i") + "y"))
    wanted_bytes = {w.encode() for w in wanted}
    index = {}
    with gzip.open(dump, "rb") as lines:
        for line in lines:
            head = re.search(rb'"word": "([a-z]+)", "lang": "English"', line)
            if head is None or head[1] not in wanted_bytes:
                continue
            entry = json.loads(line)
            if entry["word"] not in wanted or entry.get("lang_code") != "en" or entry["pos"] == "name":
                continue
            word = entry["word"]
            bucket = index.setdefault(word, {})
            etym = str(entry.get("etymology_number", 1))
            choices = bucket.setdefault(etym, [])
            for template in entry.get("etymology_templates", []):
                parts = construction(entry, template)
                if parts and parts not in choices:
                    choices.append(parts)
    payload = {"sha256": DUMP_HASH, "catalogSHA256": file_hash(catalog),
               "words": {k: v for k, v in index.items() if any(v.values())}}
    if "unbelievable" in wanted and not payload["words"].get("unbelievable"):
        raise ValueError("Missing reference word in Wiktextract snapshot")
    with NamedTemporaryFile("w", dir=output.parent, encoding="utf8", delete=False) as pending:
        json.dump(payload, pending, ensure_ascii=False, separators=(",", ":"))
    Path(pending.name).replace(output)
    print(f"Indexed {len(payload['words']):,} word formations in {output}")


def file_hash(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def review_etymologies(source, catalog):
    """Keep prose as well as templates. Surface analyses are often only in the prose."""
    directory = source / ".morphology"
    cache = directory / f"review-etymologies-v1-{DUMP_HASH[:12]}-{file_hash(catalog)}.json"
    if cache.is_file():
        return json.loads(cache.read_text(encoding="utf8"))
    dump = directory / "kaikki-2026-10-01.jsonl.gz"
    if not dump.exists():
        dump = source / "HWorkTime-VocabularyArchive/2026-11-30/.cache/vocabulary-original" / dump.name
    if file_hash(dump) != DUMP_HASH:
        raise ValueError("Unexpected Wiktextract dump checksum")
    entries = json.loads(catalog.read_text(encoding="utf-8-sig").partition("=")[2].strip().removesuffix(";"))["entries"]
    wanted = {card["word"].lower().encode() for card in entries}
    headword = re.compile(rb'"word": "([a-z]+)", "lang": "English"')
    words = {}
    with gzip.open(dump, "rb") as lines:
        for line in lines:
            head = headword.search(line)
            if head and head[1] in wanted:
                row = json.loads(line)
                origin = row.get("etymology_text")
                if row.get("lang_code") == "en" and row["pos"] != "name" and origin:
                    articles = words.setdefault(row["word"], [])
                    if origin not in articles:
                        articles.append(origin)
    with NamedTemporaryFile("w", dir=directory, encoding="utf8", delete=False) as stream:
        json.dump(words, stream, ensure_ascii=False, separators=(",", ":"))
    Path(stream.name).replace(cache)
    return words


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dump", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--catalog", type=Path, default=Path("assets/data/vocabulary/catalog.js"))
    args = parser.parse_args()
    build_index(args.dump, args.output, args.catalog)
