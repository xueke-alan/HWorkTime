"""Build a private vocabulary pack from the six dictionaries under OutResource."""

import argparse
from collections import Counter
from contextlib import ExitStack
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil
import subprocess
from urllib.parse import unquote
from uuid import uuid4
import zlib

from import_exam_books import SOURCES as BOOK_SOURCES, key as book_key, load_book
from mdict_extract import Markup, PARSERS, unique
from mdict_reader import MDict


ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "assets/data/vocabulary/catalog.js"
SOURCES = {
    "oxford": "牛津高阶英汉双解词典（第10版）V3", "longman": "LDOCE6EC",
    "cambridge": "剑桥高阶词典", "macmillan": "麦克米伦词典",
    "webster": "韦氏高阶", "collins": "Collins COBUILD (CN)",
}
PREFER = {
    "senses": ("oxford", "longman", "collins", "cambridge"),
    "collocations": ("oxford", "longman"), "idioms": ("oxford", "longman"),
    "phrasalVerbs": ("oxford", "longman"),
    "forms": ("macmillan", "oxford", "webster", "cambridge", "longman"),
    "family": ("longman", "oxford"),
    "derived": ("longman", "oxford", "macmillan", "collins"),
    "origin": ("longman", "oxford"),
}
ACCENTS = {"uk": ("oxford", "cambridge", "longman"), "us": ("oxford", "cambridge", "longman", "webster")}
CARD_POS = {
    "lead:guide": ("verb", "noun", "adjective"),
    "lead:metal": ("noun",),
    "read:past": ("verb",),
    "read:present": ("verb",),
    "present:noun-adjective": ("noun", "adjective"),
}
LEAD_METAL = re.compile(r"\b(?:metal|chemical element|pencil)\b", re.I)
POS_SHORT = {
    "noun": "n.", "verb": "v.", "adjective": "adj.", "adverb": "adv.",
    "preposition": "prep.", "pronoun": "pron.", "conjunction": "conj.",
    "exclamation": "interj.", "determiner": "det.", "number": "num.", "article": "art.",
}


def dumps(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def load_catalog(path):
    script = path.read_text(encoding="utf-8-sig")
    entries = json.loads(script.partition("=")[2].strip().removesuffix(";"))["entries"]
    if any(set(card) != {"id", "word", "books", "rank", "kind"} for card in entries):
        raise ValueError("Expected the card index with no learning content")
    return entries


def lemma(word):
    return " ".join(word.casefold().replace("’", "'").strip().rstrip(".?!").split())


def norm_pos(value):
    value = value.lower().strip()
    if value in ("phrasal verb", "auxiliary verb", "modal verb", "linking verb"):
        return "verb"
    return value.partition(" ")[0]


def reading_key(ipa, accent):
    key = re.sub(r"[.·‧\s]", "", ipa).replace("g", "ɡ").replace("ɹ", "r")
    key = key.replace("əɹ", "ər").replace("ɚ", "ər").replace("ɝ", "ɜr") if accent == "us" else key
    return re.sub(r"e(?![ɪə])", "ɛ", key)


def get_rows(dictionary, source, word, known_positions):
    rows = []
    seen = set()
    queries = unique([word, word.rstrip(".?!"), lemma(word)])
    if not dictionary.lookup.get(word.casefold()):
        queries.extend(f"{word} ({pos})" for pos in known_positions)
    for query in queries:
        for entry, raw in dictionary.records(query):
            if entry in seen:
                continue
            seen.add(entry)
            for row in PARSERS[source](Markup(raw).root):
                headword = lemma(row["word"])
                if source == "oxford" and re.fullmatch(re.escape(lemma(word)) + r"[1-9]", headword):
                    headword = headword[:-1]
                if headword != lemma(word):
                    continue
                row["pos"] = norm_pos(row["pos"])
                row["source"] = {"dictionary": source, "entry": entry, "pos": row["pos"]}
                rows.append(row)
    return rows


def positions(card):
    if card["id"] in CARD_POS:
        return CARD_POS[card["id"]]
    suffix = card["id"].removeprefix(card["word"].lower() + ":")
    return [suffix] if suffix in POS_SHORT else []


def compatible_rows(rows, card, expected):
    for row in rows:
        if expected and row["pos"] not in expected:
            continue
        if card["id"].startswith("lead:"):
            matches_metal = any(LEAD_METAL.search(s["en"]) for s in row.get("senses", ()))
            readings = {reading_key(p["ipa"], a) for a, p in row.get("prons", {}).items()}
            if card["id"] == "lead:metal" and (not matches_metal or "liːd" in readings):
                continue
            if card["id"] == "lead:guide" and (matches_metal or readings and "liːd" not in readings):
                continue
        if card["id"] == "read:past":
            past = row.get("pastReading")
            if past:
                yield {**row, "prons": past, "senses": [{**item, "examples": []}
                                                         for item in row.get("senses", ())]}
            continue
        yield row


def ranked(rows, order, field):
    for source in order:
        ready = [r for r in rows[source] if r.get(field)]
        if ready:
            return ready
    return []


def many_sources(rows, field, expected):
    prioritized = PREFER[field]
    keys = expected or unique(r["pos"] for source in prioritized for r in rows[source]) or [""]
    result = []
    for pos in keys:
        matching = {source: [r for r in rows[source] if r["pos"] == pos] for source in prioritized}
        result.extend(ranked(matching, prioritized, field))
    return result


def best_values(rows, field, expected):
    selected = many_sources(rows, field, expected)
    return unique(item for row in selected for item in row[field]), [row["source"] for row in selected]


class Audio:
    def __init__(self, dictionaries, stream):
        self.dictionaries = dictionaries
        self.stream = stream
        self.references = {}
        self.blobs = {}
        self.invalid = Counter()

    def add(self, source, ref):
        if not ref:
            return None
        key = source, "\\" + unquote(ref).replace("/", "\\").lstrip("\\").casefold()
        if key not in self.references:
            resource = self.dictionaries.get(source)
            indexes = resource and resource.lookup.get(key[1])
            try:
                data = resource.record(indexes[0]) if indexes else b""
            except (ValueError, zlib.error):
                data = b""
            valid = 4 <= len(data) <= 8*1024*1024 and (
                data.startswith(b"ID3") or data[0] == 255 and data[1] & 0xe0 == 0xe0)
            location = None
            if valid:
                digest = sha256(data).hexdigest()
                if digest not in self.blobs:
                    self.blobs[digest] = {"offset": self.stream.tell(), "size": len(data), "sha256": digest}
                    self.stream.write(data)
                location = self.blobs[digest]
            else:
                self.invalid[source] += 1
            self.references[key] = location
        return self.references[key]


def glosses(text):
    return {part for part in re.split(r"[；。，、;,.\s]+", text) if len(part) >= 2}


def examples_for(rows, entry, current):
    if current["examples"]:
        return entry["source"], current["examples"]
    keys = glosses(current["zh"])
    for source in ("oxford", "cambridge", "longman", "collins"):
        matches = [(row["source"], item["examples"]) for row in rows[source]
                   if row["pos"] == entry["pos"] for item in row.get("senses", [])
                   if item["examples"] and keys & glosses(item["zh"])]
        if len(matches) == 1:
            return matches[0]
    return entry["source"], ()


def collect_senses(rows, expected, audio):
    selected = many_sources(rows, "senses", expected)
    result = []
    seen = set()
    for row in selected:
        for sense in row["senses"]:
            key = (row["pos"], sense["en"], sense["zh"])
            if key in seen:
                continue
            seen.add(key)
            examples = []
            used = set()
            example_source, candidates = examples_for(rows, row, sense)
            for example in candidates:
                if example["en"] in used:
                    continue
                used.add(example["en"])
                examples.append({
                    "en": example["en"], "zh": example["zh"], "source": example_source,
                    "audio": {accent: clip for accent, ref in example["audio"].items()
                              if (clip := audio.add(example_source["dictionary"], ref))},
                })
            result.append({"en": sense["en"], "zh": sense["zh"], "pos": row["pos"],
                           "source": row["source"], "examples": examples})
    return result


def chosen_reading(rows, accent, audio):
    first_ipa = None
    for source in ACCENTS[accent]:
        available = [(r, r["prons"][accent]) for r in rows[source] if accent in r.get("prons", {})]
        keys = {reading_key(p["ipa"], accent) for _, p in available}
        if len(keys) > 1:
            return first_ipa
        for row, pron in available:
            reading = {"ipa": re.sub(r"[.·‧]", "", pron["ipa"]), "source": row["source"]}
            first_ipa = first_ipa or reading
            if clip := audio.add(source, pron["ref"]):
                return {**reading, "audio": clip}
    return first_ipa


def summarize(senses):
    summaries = {}
    for sense in senses:
        summaries.setdefault(sense["pos"], sense["zh"])
    return "\n".join(" ".join(filter(None, (POS_SHORT.get(pos, pos), gloss)))
                     for pos, gloss in summaries.items())


def load_book_meanings(source, cards):
    by_card = {}
    for book, (filename, *_) in BOOK_SOURCES.items():
        members = [card for card in cards if book in card["books"]]
        if not members or not (source / filename).is_file():
            continue
        _, _, meanings = load_book(source, book)
        for card in members:
            if gloss := meanings.get(book_key(card["word"])):
                by_card.setdefault(card["id"], {})[book] = gloss
    return by_card


def load_sources(stack, source_path):
    dictionaries, resources = {}, {}
    for name, filename in SOURCES.items():
        dictionaries[name] = MDict(source_path / (filename + ".mdx"))
        stack.callback(dictionaries[name].close)
        resource = source_path / (filename + ".mdd")
        if resource.is_file():
            resources[name] = MDict(resource)
            stack.callback(resources[name].close)
    return dictionaries, resources


def extract_cards(cards, dictionaries, audio):
    output, audits, alignment = [], [], []
    for card in cards:
        if len(output) % 1000 == 0:
            print(f"Read {len(output):,}/{len(cards):,} cards", flush=True)
        word, card_id = card["word"], card["id"]
        expected = positions(card)
        candidates = {source: get_rows(dictionary, source, word, expected)
                      for source, dictionary in dictionaries.items()}
        rows = {source: list(compatible_rows(found, card, expected)) for source, found in candidates.items()}
        audit = {"id": card_id, "fields": {}}
        info = audit["fields"]
        result = {"id": card_id, "word": word, "sources": {}}
        senses = collect_senses(rows, expected, audio)
        if senses:
            result["senses"], result["meaning"] = senses, summarize(senses)
        definition_sources = [json.loads(item) for item in dict.fromkeys(dumps(s["source"]) for s in senses)]
        if definition_sources:
            result["sources"]["senses"] = definition_sources
        for field in PREFER:
            if field == "senses":
                continue
            if field == "origin":
                selected = ranked(rows, PREFER[field], field)
                value, sources = unique(row[field] for row in selected), [row["source"] for row in selected]
            else:
                value, sources = best_values(rows, field, expected)
            if value:
                result[field] = value
                result["sources"][field] = sources
        for field in PREFER:
            if field in result:
                info[field] = "found"
            elif any(r.get(field) for source in PREFER[field] for r in candidates[source]):
                info[field] = "conflict"
            else:
                info[field] = "missing"
        info["examples"] = "found" if any(s["examples"] for s in senses) else "missing"
        for accent in ACCENTS:
            info[f"exampleAudio-{accent}"] = (
                "found" if any(accent in example["audio"] for s in senses for example in s["examples"])
                else "missing"
            )
        info["morphology"] = "missing"
        result["readings"] = {}
        for accent in ACCENTS:
            reading = chosen_reading(rows, accent, audio)
            info[f"pronunciation-{accent}"] = "found" if reading else "missing"
            info[f"audio-{accent}"] = "found" if reading and reading.get("audio") else "missing"
            multiword = card.get("kind") == "phrase" or re.search(r"\s", word)
            if not reading or multiword:
                info[f"syllables-{accent}"] = "not-applicable" if multiword else "missing"
                if reading:
                    result["readings"][accent] = reading
                continue
            result["readings"][accent] = reading
            ipa = reading["ipa"]
            cambridge = next((row for row in rows["cambridge"] if accent in row["prons"] and
                              reading_key(row["prons"][accent]["ipa"], accent) == reading_key(ipa, accent)), None)
            longman = next((r for r in rows["longman"] if r.get("breaks", ("", []))[1]), None)
            alignment.append((result, info, accent, reading, cambridge, longman))
        output.append(result)
        audits.append(audit)
    return output, audits, alignment


def align(requests):
    executable = shutil.which("node")
    service = ROOT / "scripts/vocabulary/local-dictionary-syllables.cjs"
    # Batch to keep Windows pipe buffers and individual process payloads small.
    for start in range(0, len(requests), 1000):
        batch = requests[start:start+1000]
        args = [{"word": card["word"], "accent": accent, "ipa": reading["ipa"],
                 "cambridge": cam and cam["prons"][accent]["ipa"], "written": lm and lm["breaks"]}
                for card, _, accent, reading, cam, lm in batch]
        process = subprocess.run([executable, str(service)], input=dumps(args)+b"\n",
                                 stdout=subprocess.PIPE, check=True)
        for match, (card, report, accent, reading, cam, lm) in zip(json.loads(process.stdout), batch, strict=True):
            report[f"syllables-{accent}"] = match["status"]
            if match["status"] == "pending":
                report[f"syllables-{accent}-reason"] = match["reason"]
                continue
            match["ipa"] = reading["ipa"]
            match["source"] = cam["source"]
            if match.get("alignedBy") == "longman":
                match["spellingSource"] = lm["source"]
            card["readings"][accent] = {**reading, "syllables": match}


def make_pack(source, output, sample, catalog_path=CATALOG):
    catalog = load_catalog(catalog_path)
    cards = [card for card in catalog if not sample or card["id"] in sample]
    if sample and len(cards) != len(set(sample)):
        raise ValueError("Some requested sample card IDs are unavailable")
    book_meanings = load_book_meanings(source, cards)
    output.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        staging = output / (".build-" + uuid4().hex)
        staging.mkdir()
        stack.callback(clean_staging, staging)
        dictionaries, resources = load_sources(stack, source)
        with (staging / "audio.bin").open("wb") as stream:
            audio = Audio(resources, stream)
            records, audits, requests = extract_cards(cards, dictionaries, audio)
        print("Aligning pronunciation and spelling", flush=True)
        align(requests)
        shards = {}
        for record in records:
            if meanings := book_meanings.get(record["id"]):
                record["bookMeanings"] = meanings
            key = sha256(record["id"].encode()).hexdigest()[:2]
            shards.setdefault(key, {})[record["id"]] = record
        checksums = {}
        for name, data in sorted(shards.items()):
            payload = dumps(data)
            (staging / (name + ".json")).write_bytes(payload)
            checksums[name] = sha256(payload).hexdigest()
        stats = {}
        for audit in audits:
            for field, status in audit["fields"].items():
                stats.setdefault(field, Counter())[status] += 1
        report = {"cards": audits, "summary": stats, "invalidAudio": audio.invalid, "recordings": len(audio.blobs)}
        report_bytes = dumps(report)
        (staging / "report.json").write_bytes(report_bytes)
        eligible = {"meaning": [row["id"] for row in records if row.get("meaning")],
                    **{accent: [row["id"] for row in records if row["readings"].get(accent, {}).get("audio")]
                       for accent in ACCENTS}}
        manifest = {"format": 2, "eligible": eligible, "cards": len(records), "checksums": checksums,
                    "audioBytes": (staging / "audio.bin").stat().st_size,
                    "reportSha256": sha256(report_bytes).hexdigest(), "sources": SOURCES}
        generation = sha256(dumps(manifest)).hexdigest()
        target = output / generation
        if target.exists():
            for path in staging.iterdir():
                existing = target / path.name
                if not existing.is_file() or file_digest(existing) != file_digest(path):
                    raise ValueError(f"Existing pack file failed verification: {existing}")
        else:
            staging.rename(target)
        pointer = output / "manifest.json"
        pending = output / ("." + generation + ".tmp")
        pending.write_bytes(dumps({**manifest, "generation": generation}))
        pending.replace(pointer)
        print(json.dumps({"cards": len(records), "recordings": len(audio.blobs),
                          "audioBytes": manifest["audioBytes"], "report": str(target / "report.json"),
                          "summary": stats}, ensure_ascii=False), flush=True)


def file_digest(path):
    with path.open("rb") as stream:
        from hashlib import file_digest as digest
        return digest(stream, "sha256").hexdigest()


def clean_staging(path):
    if path.exists():
        for child in path.iterdir():
            child.unlink()
        path.rmdir()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT / "OutResource")
    parser.add_argument("--output", type=Path, default=ROOT / "OutResource/HWorkTime-LocalDictionary")
    parser.add_argument("--catalog", type=Path, default=CATALOG, help="Card index to build, including import previews")
    parser.add_argument("--card", action="append", help="Limit the build to a card ID. May be repeated.")
    options = parser.parse_args()
    make_pack(options.source, options.output, options.card, options.catalog)
