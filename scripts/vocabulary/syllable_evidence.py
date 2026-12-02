"""Read spelling and pronunciation evidence from the workspace's offline archive."""

from collections import defaultdict
import gzip
import json
import re


ARCHIVE = "HWorkTime-VocabularyArchive/2026-11-30/.cache/vocabulary-original"
WORD = re.compile(rb'"word": "([^"\\]*)", "lang": "English", "lang_code": "en"')
WIKI_ACCENTS = {
    "uk": {"UK", "Received-Pronunciation", "General-British", "British"},
    "us": {"US", "General-American"},
}
VOWELS = re.compile("[aeiouæɑɒɐɔʌəɚɝɜɪɛʊ]")
NOTEBOOK_STRING = r'"((?:\\[\s\S]|[^"\\])*)"'
NOTEBOOK_ROW = re.compile(
    NOTEBOOK_STRING + r'\s*->\s*\{\s*' + NOTEBOOK_STRING + r'\s*,\s*' + NOTEBOOK_STRING + r'\s*\}'
)
NOTEBOOK_CHARACTERS = {"Bullet": "·", "AE": "æ", "Theta": "θ", "Eth": "ð", "Chi": "χ", "EGrave": "è"}


def spelling_candidate(word, parts, dictionary):
    if not isinstance(parts, list) or len(parts) < 2 or not all(parts):
        return None
    if "".join(parts).lower() != word.lower():
        return None
    breaks = []
    for part in parts[:-1]:
        breaks.append((breaks[-1] if breaks else 0) + len(part))
    return {"breaks": breaks, "source": {"dictionary": dictionary, "entry": word}}


def wiki_index(path, wanted):
    entries = defaultdict(list)
    # Most lines belong to other languages or headwords. Read the literal key
    # first so that these lines never have to be parsed as JSON.
    with gzip.open(path, "rb") as stream:
        for line in stream:
            if b'"lang_code": "en"' not in line:
                continue
            word = WORD.search(line)
            if word and word[1].lower() in wanted:
                entry = json.loads(line)
                entries[entry["word"].lower()].append(entry)
    return entries


def wolfram_index(path, wanted):
    # The archive contains a literal spelling/IPA table inside a notebook.
    # Read its strings without evaluating any notebook expressions.
    text = path.read_text(encoding="utf-8")
    start = text.index('<|"a" -> {"a",')
    end = text.index("|>", start)
    entries = {}

    def decode(value):
        value = re.sub(r"\\\r?\n", "", value)
        value = re.sub(r"\\:([a-f0-9]{4})", lambda match: chr(int(match[1], 16)), value)
        return re.sub(r"\\\[(\w+)\]", lambda match: NOTEBOOK_CHARACTERS.get(match[1], "\\"), value)

    for match in NOTEBOOK_ROW.finditer(text, start, end):
        word = decode(match[1]).lower()
        if word not in wanted:
            continue
        parts = decode(match[2]).split("·")
        phonetic = decode(match[3]).split("·")
        if len(parts) == len(phonetic) and all(VOWELS.search(part) for part in phonetic):
            if candidate := spelling_candidate(word, parts, "wolfram"):
                entries[word] = candidate
    return entries


class SyllableEvidence:
    def __init__(self, source, words):
        archive = source / ARCHIVE
        wanted = {word.lower() for word in words}
        wiki = source / ".morphology/kaikki-2026-10-01.jsonl.gz"
        if not wiki.is_file():
            wiki = archive / wiki.name
        self.wiki = wiki_index(wiki, {w.encode() for w in wanted}) if wiki.is_file() else {}
        self.moby = defaultdict(list)
        path = archive / "spelling-syllables-upstream/all-words-sorted-by-frequency.txt"
        if path.is_file():
            for line in path.read_text(encoding="utf-8").splitlines():
                parts = line.strip().split(";")
                word = "".join(parts).lower()
                if word in wanted and (candidate := spelling_candidate(word, parts, "moby")):
                    self.moby[word].append(candidate)
        path = archive / "wolfram-syllabification-definition.nb"
        self.wolfram = wolfram_index(path, wanted) if path.is_file() else {}
        self.counts = {"uk": defaultdict(set), "us": defaultdict(set)}
        for accent, path in (
            ("uk", archive / "britfone-upstream/britfone.main.3.0.1.csv"),
            ("us", archive / "cmudict-upstream/cmudict.dict"),
        ):
            if not path.is_file():
                continue
            for line in path.read_text(encoding="utf-8-sig").splitlines():
                head, _, reading = line.partition(", " if accent == "uk" else " ")
                word = re.sub(r"\(\d+\)$", "", head).lower()
                if word not in wanted:
                    continue
                reading = reading.partition("#")[0]
                count = sum(bool(VOWELS.search(token)) if accent == "uk" else token[-1:] in "012"
                            for token in reading.split())
                if count:
                    self.counts[accent][word].add(count)

    def for_reading(self, word, accent):
        key = word.lower()
        spellings = list(self.moby.get(key, ()))
        sounds = []
        for entry in self.wiki.get(key, ()):
            source = {"dictionary": "wiktionary", "entry": entry["word"]}
            for row in [entry, *entry.get("sounds", [])]:
                tags = set(row.get("tags", []))
                other = WIKI_ACCENTS["uk" if accent == "us" else "us"]
                if tags & other and not tags & WIKI_ACCENTS[accent]:
                    continue
                if row is not entry and tags and not tags & WIKI_ACCENTS[accent]:
                    continue
                if ipa := row.get("ipa"):
                    sounds.append({"ipa": ipa.strip("/[] "), "source": source, "sameAccent": bool(tags)})
                for field in ("hyphenation", "hyphenations"):
                    items = row.get(field) or []
                    for item in items if isinstance(items, list) else [items]:
                        if isinstance(item, dict) and (
                            candidate := spelling_candidate(word, item.get("parts"), "wiktionary")
                        ):
                            spellings.append(candidate)
        return spellings, sounds, sorted(self.counts[accent].get(key, ())), self.wolfram.get(key)
