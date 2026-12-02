"""Build a private vocabulary pack from the six dictionaries under OutResource."""

import argparse
from collections import Counter, defaultdict
from contextlib import ExitStack
from hashlib import sha256
import json
from os import link
from pathlib import Path
import re
import shutil
import subprocess
from urllib.parse import unquote
from uuid import uuid4
import zlib

from coverage_review import add_recorded_examples, apply_review, coverage_report, gaps_csv, load_reviews
from import_exam_books import SOURCES as BOOK_SOURCES, key as book_key, load_book
from mdict_extract import Markup, PARSERS, unique
from mdict_reader import MDict
from morphology import Sources as MorphologySources, enrich_morphology
from pronunciation_review import load_pronunciation_reviews, reviewed_reading
from reviewed_syllables import apply_syllable_reviews
from syllable_evidence import SyllableEvidence


ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "assets/data/vocabulary/catalog.js"
SOURCES = {
    "oxford": "牛津高阶英汉双解词典（第10版）V3", "longman": "LDOCE6EC",
    "cambridge": "剑桥高阶词典", "macmillan": "麦克米伦词典",
    "webster": "韦氏高阶", "collins": "Collins COBUILD (CN)",
}
PREFER = {
    "senses": ("oxford", "longman", "collins", "cambridge", "macmillan", "webster"),
    "collocations": ("oxford", "longman"), "idioms": ("oxford", "longman"),
    "phrasalVerbs": ("oxford", "longman"),
    "forms": ("macmillan", "oxford", "webster", "cambridge", "longman"),
    "family": ("longman", "oxford"),
    "derived": ("longman", "oxford", "macmillan", "collins"),
    "origin": ("longman", "oxford"),
}
ACCENTS = {"uk": ("oxford", "cambridge", "longman", "macmillan"),
           "us": ("oxford", "cambridge", "longman", "webster")}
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


def same_spelling(left, right):
    def key(value):
        return re.sub(r"[-‐‑–]", "", lemma(value))

    return key(left) == key(right)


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
        queries.extend(unique([re.sub(r"[‐‑–]", "-", word), re.sub(r"[-‐‑–]", "", word)]))
    for query in queries:
        for entry, raw in dictionary.records(query):
            if entry in seen:
                continue
            seen.add(entry)
            for row in PARSERS[source](Markup(raw).root):
                headword = lemma(row["word"])
                if source == "oxford" and re.fullmatch(re.escape(lemma(word)) + r"[1-9]", headword):
                    headword = headword[:-1]
                if not same_spelling(headword, word):
                    continue
                row["pos"] = norm_pos(row["pos"])
                row["source"] = {"dictionary": source, "entry": entry, "pos": row["pos"]}
                rows.append(row)
    return rows


def positions(card):
    if card["id"] in CARD_POS:
        return CARD_POS[card["id"]]
    prefix = card["word"].lower() + ":"
    suffix = card["id"][len(prefix):] if card["id"].startswith(prefix) else ""
    return [suffix] if suffix in POS_SHORT else []


def compatible_rows(rows, card, expected):
    for row in rows:
        if expected and row["pos"] not in expected:
            continue
        if card["id"] == "content:noun" and any(
            reading_key(pron["ipa"], accent).startswith("kən")
            for accent, pron in row.get("prons", {}).items()
        ):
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
    for source in ("oxford", "cambridge", "longman", "collins", "macmillan", "webster"):
        matches = [(row["source"], item["examples"]) for row in rows[source]
                   if row["pos"] == entry["pos"] for item in row.get("senses", [])
                   if item["examples"] and (item["zh"] == current["zh"] or keys & glosses(item["zh"]))]
        if len(matches) == 1:
            return matches[0]
    return entry["source"], ()


def collect_senses(rows, expected, audio):
    selected = many_sources(rows, "senses", expected)
    if selected and not any(sense["examples"] for row in selected for sense in row["senses"]):
        # Keep a fallback example attached to the dictionary definition it illustrates.
        for source in ("oxford", "cambridge", "longman", "collins", "macmillan", "webster"):
            fallback = next(((row, sense) for row in rows[source]
                             for sense in row.get("senses", ()) if sense["examples"]), None)
            if fallback:
                row, sense = fallback
                selected = [*selected, {**row, "senses": [sense]}]
                break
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


def chosen_reading(rows, accent, audio, card, expected):
    first_ipa = None
    abbreviated = []
    for source in ACCENTS[accent]:
        available = [(r, r["prons"][accent]) for r in rows[source] if accent in r.get("prons", {})]
        exact_case = [(r, p) for r, p in available
                      if r["word"].rstrip(".?!0123456789") == card["word"].rstrip(".?!")]
        if exact_case:
            available = exact_case
        keys = {reading_key(p["ipa"], accent) for _, p in available}
        if len(keys) > 1:
            if expected:
                return first_ipa, "ambiguous-reading"
            # A plain headword can use the first dictionary sense's recording.
            # Prefer a row with both accents so the same sense is chosen for each.
            available.sort(key=lambda item: len(item[0]["prons"]) < 2)
            available = available[:1]
        for row, pron in available:
            reading = {"ipa": re.sub(r"[.·‧]", "", pron["ipa"]), "source": row["source"]}
            if re.search(r"(^-|-$|,)", reading["ipa"]):
                # Keep the dictionary clip if its own transcription uses shorthand.
                # Prefer a fully transcribed reading when one is available.
                abbreviated.append((source, pron, reading))
                continue
            reading["ipa"] = reading["ipa"].replace("-", "")
            first_ipa = first_ipa or reading
            if clip := audio.add(source, pron["ref"]):
                return {**reading, "audio": clip}, None
    for source, pron, reading in abbreviated:
        if clip := audio.add(source, pron["ref"]):
            return {**reading, "audio": clip}, None
    return first_ipa, "no-matching-recording" if first_ipa else "no-matching-reading"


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


def longman_spelling_row(rows, word):
    for row in rows:
        spelling, breaks = row.get("breaks", ("", []))
        if (spelling.lower() == word.lower() and breaks
                and breaks == sorted(set(breaks)) and 0 < breaks[0] <= breaks[-1] < len(word)):
            return row
    return None


def apply_spelling_split(card, report, accent, longman):
    _, breaks = longman["breaks"]
    card["readings"].setdefault(accent, {})["syllables"] = {
        "status": "split", "breaks": breaks, "count": len(breaks) + 1,
        "spellingSource": longman["source"],
    }
    report[f"syllables-{accent}"] = "split"
    report[f"syllables-{accent}-source"] = "longman"


def extract_cards(cards, dictionaries, audio, pronunciation_reviews):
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
        audit["_oxfordOrigins"] = unique(row["origin"] for row in rows["oxford"] if row.get("origin"))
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
        result["readings"] = {}
        multiword = card.get("kind") == "phrase" or re.search(r"\s", word)
        longman = None if multiword else longman_spelling_row(rows["longman"], word)
        for accent in ACCENTS:
            reading, missing_audio = chosen_reading(rows, accent, audio, card, expected)
            review = pronunciation_reviews.get((card_id, accent))
            if review and not (reading and reading.get("audio")):
                reading = reviewed_reading(review, dictionaries, audio)
                audit.setdefault("recordingReview", {})[accent] = {
                    key: review[key] for key in ("dictionary", "entry", "reference", "review")
                }
                missing_audio = None
            ipa = reading and reading.get("ipa")
            info[f"pronunciation-{accent}"] = "found" if ipa else "missing"
            info[f"audio-{accent}"] = "found" if reading and reading.get("audio") else "missing"
            if missing_audio:
                info[f"audio-{accent}-reason"] = missing_audio
            if reading:
                result["readings"][accent] = reading
            if multiword:
                info[f"syllables-{accent}"] = "not-applicable"
                continue
            if not ipa or re.search(r"[-,]", ipa):
                if longman:
                    apply_spelling_split(result, info, accent, longman)
                elif ipa:
                    info[f"syllables-{accent}"] = "pending"
                    info[f"syllables-{accent}-reason"] = "abbreviated-dictionary-transcription"
                else:
                    info[f"syllables-{accent}"] = "missing"
                continue
            cambridge = [row for row in rows["cambridge"] if accent in row["prons"]]
            alignment.append((result, info, accent, reading, cambridge, longman))
        output.append(result)
        audits.append(audit)
    return output, audits, alignment


def run_syllable_service(requests, *options):
    service = ROOT / "scripts/vocabulary/local-dictionary-syllables.cjs"
    process = subprocess.run([shutil.which("node"), str(service), *options],
                             input=dumps(requests)+b"\n", stdout=subprocess.PIPE, check=True)
    return json.loads(process.stdout)


def align(requests):
    # Batch to keep Windows pipe buffers and individual process payloads small.
    for start in range(0, len(requests), 1000):
        batch = requests[start:start+1000]
        args = [{"word": card["word"], "accent": accent, "ipa": reading["ipa"],
                 "dictionary": reading["source"]["dictionary"],
                 "cambridge": [row["prons"][accent]["ipa"] for row in cam], "written": lm and lm["breaks"]}
                for card, _, accent, reading, cam, lm in batch]
        for match, (card, report, accent, reading, cam, lm) in zip(run_syllable_service(args), batch, strict=True):
            if match["status"] != "split" and lm:
                apply_spelling_split(card, report, accent, lm)
                continue
            report[f"syllables-{accent}"] = match["status"]
            if match["status"] == "pending":
                report[f"syllables-{accent}-reason"] = match["reason"]
                continue
            match["ipa"] = reading["ipa"]
            match["source"] = cam[match.pop("cambridgeIndex")]["source"]
            if match.get("alignedBy") == "longman":
                match["spellingSource"] = lm["source"]
            card["readings"][accent] = {**reading, "syllables": match}


def supplement_splits(cards, records, audits, dictionaries, source):
    pending = []
    for card, record, audit in zip(cards, records, audits, strict=True):
        fields = audit["fields"]
        accents = [accent for accent in ACCENTS
                   if fields[f"syllables-{accent}"] in ("pending", "missing")]
        if accents:
            pending.append((card, record, fields, accents))
    if not pending:
        return
    print("Checking additional dictionary syllable evidence", flush=True)
    evidence = SyllableEvidence(source, (card["word"] for card, *_ in pending))
    requests = []
    destinations = []
    for card, record, fields, accents in pending:
        word = card["word"]
        expected = positions(card)
        rows = {
            name: list(compatible_rows(get_rows(dictionaries[name], name, word, expected), card, expected))
            for name in dict.fromkeys(name for accent in accents for name in ACCENTS[accent])
        }
        for accent in accents:
            spellings, pronunciations, counts, reference_spelling = evidence.for_reading(word, accent)
            pronunciations.extend(
                {"ipa": row["prons"][accent]["ipa"], "source": row["source"], "sameAccent": True}
                for name in ACCENTS[accent] for row in rows[name] if accent in row["prons"]
            )
            requests.append({"word": word, "accent": accent,
                             "reading": record["readings"].get(accent),
                             "pronunciations": pronunciations, "spellings": spellings, "counts": counts,
                             "referenceSpelling": reference_spelling})
            destinations.append((record, fields, accent))
    for start in range(0, len(requests), 1000):
        matches = run_syllable_service(requests[start:start+1000], "--supplement")
        for match, (record, fields, accent) in zip(matches, destinations[start:start+1000], strict=True):
            if match:
                record["readings"].setdefault(accent, {})["syllables"] = match
                fields[f"syllables-{accent}"] = "split"
                fields[f"syllables-{accent}-source"] = (match.get("spellingSource") or match["source"])["dictionary"]
                fields.pop(f"syllables-{accent}-reason", None)


def write_shards(staging, records):
    shards = {}
    for record in records:
        key = sha256(record["id"].encode()).hexdigest()[:2]
        shards.setdefault(key, {})[record["id"]] = record
    checksums = {}
    for name, data in sorted(shards.items()):
        payload = dumps(data)
        (staging / (name + ".json")).write_bytes(payload)
        checksums[name] = sha256(payload).hexdigest()
    return checksums


def publish_pack(output, staging, manifest, base_pointer=None):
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
    if base_pointer is not None and pointer.read_bytes() != base_pointer:
        raise ValueError("The base pack changed during the morphology refresh")
    pending = output / ("." + generation + "." + uuid4().hex + ".tmp")
    try:
        pending.write_bytes(dumps({**manifest, "generation": generation}))
        pending.replace(pointer)
    finally:
        pending.unlink(missing_ok=True)
    return target


def refresh_morphology(source, output, catalog_path):
    catalog = load_catalog(catalog_path)
    base_pointer = (output / "manifest.json").read_bytes()
    manifest = json.loads(base_pointer)
    generation = manifest.pop("generation")
    if manifest["format"] != 2 or sha256(dumps(manifest)).hexdigest() != generation:
        raise ValueError("Expected a previously verified format 2 dictionary pack")
    base = output / generation
    report_bytes = (base / "report.json").read_bytes()
    if sha256(report_bytes).hexdigest() != manifest["reportSha256"]:
        raise ValueError("Dictionary report checksum changed")
    report = json.loads(report_bytes)
    records_by_id = {}
    for shard, checksum in manifest["checksums"].items():
        if not re.fullmatch(r"[0-9a-f]{2}", shard):
            raise ValueError(f"Invalid dictionary shard: {shard}")
        payload = (base / (shard + ".json")).read_bytes()
        if sha256(payload).hexdigest() != checksum:
            raise ValueError(f"Dictionary shard checksum changed: {shard}")
        records_by_id.update(json.loads(payload))
    audits_by_id = {audit["id"]: audit for audit in report["cards"]}
    card_ids = {card["id"] for card in catalog}
    if (len(catalog) != manifest["cards"] or card_ids != records_by_id.keys()
            or card_ids != audits_by_id.keys()):
        raise ValueError("The pack and catalog identify different cards")
    records = [records_by_id[card["id"]] for card in catalog]
    audits = [audits_by_id[card["id"]] for card in catalog]
    previous = report.get("morphology", {})
    sources = MorphologySources(source.resolve(), catalog_path)
    if any(sources.versions.get(name) != digest for name, digest in previous.get("sources", {}).items()):
        raise ValueError("Morphology sources changed. Rebuild the complete dictionary pack")
    pending = []
    dictionary = MDict(source / (SOURCES["oxford"] + ".mdx"))
    try:
        for card, record, audit in zip(catalog, records, audits, strict=True):
            if card["word"] != record["word"]:
                raise ValueError(f"The catalog spelling changed: {card['id']}")
            if record.get("wordFormation") or audit["fields"].get("morphology") == "review-deferred":
                continue
            if len(pending) % 2000 == 0:
                print(f"Read morphology evidence for {len(pending):,} cards", flush=True)
            record.pop("wordFormationReference", None)
            for key in tuple(audit):
                if key.startswith(("morphology", "morpholex")):
                    del audit[key]
            expected = positions(card)
            rows = get_rows(dictionary, "oxford", card["word"], expected)
            audit["_oxfordOrigins"] = unique(row["origin"] for row in compatible_rows(rows, card, expected)
                                            if row.get("origin"))
            pending.append((card, record, audit))
    finally:
        dictionary.close()
    columns = zip(*pending) if pending else ([], [], [])
    morphology = enrich_morphology(sources, *columns, catalog)
    morphology["cards"] = len(catalog)
    morphology["counts"] = Counter(row["fields"]["morphology"] for row in audits)
    morphology["referenceCounts"] = Counter(row["morphologyReference"] for row in audits if "morphologyReference" in row)
    morphology["morpholexChecks"] = Counter(row["morpholexCheck"]["result"] for row in audits if "morpholexCheck" in row)
    morphology["supplementalTextbookGlosses"] += previous.get("supplementalTextbookGlosses", 0)
    morphology["coverage"] = morphology["counts"]["found"] / len(catalog) if catalog else 0
    screening = defaultdict(Counter)
    for row in audits:
        if screen := row.get("morphologyScreen"):
            screening[len(screen["examBooks"])][screen["decision"]] += 1
    morphology["singleSourceScreenByExamBookCount"] = screening
    report["morphology"] = morphology
    report["summary"]["morphology"] = morphology["counts"]
    audio = base / "audio.bin"
    if audio.stat().st_size != manifest["audioBytes"]:
        raise ValueError("The base pack audio length changed")
    staging = output / (".build-" + uuid4().hex)
    staging.mkdir()
    try:
        manifest["checksums"] = write_shards(staging, records)
        payload = dumps(report)
        (staging / "report.json").write_bytes(payload)
        manifest["reportSha256"] = sha256(payload).hexdigest()
        for name, checksum in report.get("coverageFiles", {}).items():
            if name not in ("missing-dictionary-audio.csv", "missing-reviewed-content.csv"):
                raise ValueError(f"Unknown dictionary coverage file: {name}")
            payload = (base / name).read_bytes()
            if sha256(payload).hexdigest() != checksum:
                raise ValueError(f"Dictionary coverage file checksum changed: {name}")
            (staging / name).write_bytes(payload)
        try:
            link(audio, staging / "audio.bin")
        except OSError:
            shutil.copyfile(audio, staging / "audio.bin")
        target = publish_pack(output, staging, manifest, base_pointer)
        print(dumps({"report": str(target / "report.json"), "counts": morphology["counts"],
                     "references": morphology["referenceCounts"]}).decode(), flush=True)
    finally:
        clean_staging(staging)


def make_pack(source, output, sample, catalog_path=CATALOG):
    catalog = load_catalog(catalog_path)
    cards = [card for card in catalog if not sample or card["id"] in sample]
    if sample and len(cards) != len(set(sample)):
        raise ValueError("Some requested sample card IDs are unavailable")
    morphology_sources = MorphologySources(source.resolve(), catalog_path)
    book_meanings = load_book_meanings(source, cards)
    review_catalog = catalog if catalog_path.resolve() == CATALOG.resolve() else load_catalog(CATALOG)
    pronunciation_reviews = load_pronunciation_reviews(review_catalog)
    output.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        staging = output / (".build-" + uuid4().hex)
        staging.mkdir()
        stack.callback(clean_staging, staging)
        dictionaries, resources = load_sources(stack, source)
        with (staging / "audio.bin").open("wb") as stream:
            audio = Audio(resources, stream)
            records, audits, requests = extract_cards(cards, dictionaries, audio, pronunciation_reviews)
            reviews = load_reviews(review_catalog)
            for card, record, audit in zip(cards, records, audits, strict=True):
                if reviewed := apply_review(card, record, reviews.get(card["id"])):
                    senses = record.get("senses", [])
                    if senses:
                        record["meaning"] = summarize(senses)
                    audit["reviewed"] = reviewed
                    for field in ("senses", "examples"):
                        if field in reviewed:
                            audit["fields"][field] = "found"
            add_recorded_examples(records, audits, dictionaries["oxford"], audio)
        coverage = coverage_report(cards, records, audits)
        audio_csv = gaps_csv(coverage["missingAudio"],
                             ("card_id", "word", "books", "missing_accents", "reasons"))
        text_csv = gaps_csv(coverage["missingText"],
                            ("card_id", "word", "books", "missing_fields"))
        (staging / "missing-dictionary-audio.csv").write_bytes(audio_csv)
        (staging / "missing-reviewed-content.csv").write_bytes(text_csv)
        print("Aligning pronunciation and spelling", flush=True)
        align(requests)
        supplement_splits(cards, records, audits, dictionaries, source)
        apply_syllable_reviews(records, audits)
        for record in records:
            if meanings := book_meanings.get(record["id"]):
                record["bookMeanings"] = meanings
        morphology_report = enrich_morphology(morphology_sources, cards, records, audits, catalog)
        checksums = write_shards(staging, records)
        stats = {}
        for audit in audits:
            for field, status in audit["fields"].items():
                stats.setdefault(field, Counter())[status] += 1
        report = {"cards": audits, "summary": stats, "coverage": coverage,
                  "coverageFiles": {"missing-dictionary-audio.csv": sha256(audio_csv).hexdigest(),
                                    "missing-reviewed-content.csv": sha256(text_csv).hexdigest()},
                  "morphology": morphology_report,
                  "invalidAudio": audio.invalid, "recordings": len(audio.blobs)}
        report_bytes = dumps(report)
        (staging / "report.json").write_bytes(report_bytes)
        eligible = {"meaning": [row["id"] for row in records if row.get("meaning")],
                    **{accent: [row["id"] for row in records if row["readings"].get(accent, {}).get("audio")]
                       for accent in ACCENTS}}
        manifest = {"format": 2, "eligible": eligible, "cards": len(records), "checksums": checksums,
                    "audioBytes": (staging / "audio.bin").stat().st_size,
                    "reportSha256": sha256(report_bytes).hexdigest(), "sources": SOURCES}
        target = publish_pack(output, staging, manifest)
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
    parser.add_argument("--morphology-only", action="store_true", help="Update formation in an existing full pack")
    options = parser.parse_args()
    if options.morphology_only:
        if options.card:
            parser.error("--morphology-only cannot be combined with --card")
        refresh_morphology(options.source, options.output, options.catalog)
    else:
        make_pack(options.source, options.output, options.card, options.catalog)
