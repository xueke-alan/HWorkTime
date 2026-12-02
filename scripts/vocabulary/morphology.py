"""Reconcile independent word-level analyses for the private dictionary pack."""

from collections import Counter, defaultdict
from hashlib import sha256
from itertools import product
import json
from pathlib import Path
import re
import sqlite3

from index_wiktextract import DUMP_HASH, UNCERTAIN, build_index, file_hash, review_etymologies
import morpholex

LEX_HASH = "6207d8a4611a0245c0cad642eb9389426b74894b69638fd93c6b7d7d9e44376c"
LEX = "LexiRoot/Morphemes"
WIKI = "English Wiktionary"
REVIEWS = Path(__file__).with_name("morphology-glosses.tsv")
CONTEXT_REVIEWS = REVIEWS.with_name("morphology-context-review.tsv")
SINGLE_SCREEN = REVIEWS.with_name("single-source-context.tsv")
MORPHOLEX_CONTEXT = REVIEWS.with_name("morpholex-context-review.tsv")
REFERENCE_LINKS = {
    "wiktionary": (WIKI, "https://en.wiktionary.org/wiki/{word}#English"),
    "etymonline": ("Online Etymology Dictionary", "https://www.etymonline.com/word/{word}"),
    "heritage": ("American Heritage Dictionary", "https://www.ahdictionary.com/word/search.html?q={word}"),
    "oxford": ("Oxford Advanced Learner's Dictionary", "https://www.oxfordlearnersdictionaries.com/definition/english/{word}"),
    "partridge-ison": ("Partridge, Origins: -ison",
                      "https://ocw.ui.ac.id/pluginfile.php/1102/mod_folder/content/0/Origins%20-%20An%20Etymological"
                      "%20Dictionary%20of%20Modern%20English.pdf?forcedownload=1#page=3962"),
    "lewis-obsolesco": ("Lewis & Short, A Latin Dictionary", "https://cld.bbaw.de/lemma/lat/obsolesco"),
    "academie-turbine": ("Dictionnaire de l’Académie française", "https://www.dictionnaire-academie.fr/article/A9T2696"),
    "cnrtl-age": ("Trésor de la langue française", "https://www.cnrtl.fr/etymologie/-age/suffixe"),
    "cowie-acy": ("Claire Cowie, English noun formation",
                  "https://www.research.ed.ac.uk/files/3548168/Cowie_HSK_publisher_s_print.pdf#page=14"),
    "treccani-replica": ("Vocabolario Treccani", "https://www.treccani.it/vocabolario/replica/"),
    "latin-cases": ("Allen & Greenough, Latin Grammar",
                    "https://dcc.dickinson.edu/grammar/latin/2nd-declension-case-forms"),
    "botanical-latin": ("Missouri Botanical Garden, Botanical Latin",
                        "https://www.mobot.org/mobot/latindict/keyDetail.aspx?keyWord=virus"),
    "akc-bloodhound": ("American Kennel Club", "https://www.akc.org/dog-breeds/bloodhound/"),
    "haplology": ("Langue française, Note sur l’haplologie des mots construits",
                  "https://www.persee.fr/doc/lfr_0023-8368_1992_num_96_1_5784?pageId=T1_102"),
}


def written_parts(word, parts):
    """Return only a unique alignment. The original letters are never synthesized."""
    options = []
    for i, (_, form) in enumerate(parts):
        forms = [form]
        following = parts[i + 1] if i + 1 < len(parts) else None
        if following and following[0] == "suffix":
            if form.endswith("e") and following[1][0] in "aeiouy":
                forms.append(form[:-1])
            if form.endswith("y") and following[1][0] != "i":
                forms.append(form[:-1] + "i")
            if re.search(r"[aeiou][bcdfglmnprstz]$", form) and following[1][0] in "aeiou":
                forms.append(form + form[-1])
        options.append([f for f in forms if f])
    matches = [s for s in product(*options) if "".join(s) == word]
    return matches[0] if len(matches) == 1 else None


class Sources:
    def __init__(self, source, catalog_path):
        directory = source / ".morphology"
        db = directory / "lexiroot/data/dist/lexiroot.sqlite"
        if not db.is_file() or file_hash(db) != LEX_HASH:
            raise ValueError("Missing pinned LexiRoot database; see scripts/vocabulary/README.md")
        self.lex = defaultdict(list)
        self.lex_glosses = {}
        connection = sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)
        try:
            for word, role, form in connection.execute(
                "SELECT word, role, morpheme_id FROM word_decomposition_segments ORDER BY word, position"
            ):
                self.lex[word].append((role, form))
            for form, meanings in connection.execute("SELECT id, meanings FROM morphemes"):
                self.lex_glosses[form] = json.loads(meanings)
        finally:
            connection.close()
        digest = file_hash(catalog_path)
        path = directory / f"wiktextract-{digest}.json"
        if not path.exists():
            dump = directory / "kaikki-2026-10-01.jsonl.gz"
            if not dump.is_file():
                dump = source / "HWorkTime-VocabularyArchive/2026-11-30/.cache/vocabulary-original" / dump.name
            build_index(dump, path, catalog_path)
        index = json.loads(path.read_text(encoding="utf8"))
        if index["sha256"] != DUMP_HASH or index["catalogSHA256"] != digest:
            raise ValueError(f"Unexpected Wiktextract index: {path}")
        self.wiki = index["words"]
        self.wiki_articles = review_etymologies(source, catalog_path)
        index = json.loads((directory / "textbook.json").read_text(encoding="utf8"))
        self.books = index["words"]
        self.meanings = index["glosses"]
        self.supplemental = index.get("supplemental", {})
        for filename, digest in index["sources"].items():
            if file_hash(source / "词根词缀" / filename) != digest:
                raise ValueError(f"Reindex changed textbook: {filename}")
        self.versions = {LEX: LEX_HASH, WIKI: DUMP_HASH, **index["sources"]}
        self.morpholex = morpholex.load(source)
        self.versions[morpholex.NAME] = morpholex.SHA256
        upstream = directory / "lexiroot"
        self.notices = {LEX: "\n".join((upstream / f).read_text(encoding="utf8") for f in ("LICENSE", "THIRD_PARTY_NOTICES.md")),
                        WIKI: "English Wiktionary contributors, 2026-10-01. Extracted by Wiktextract / Kaikki.org. "
                              "Adapted word-formation data: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). "
                              "Original entries: https://en.wiktionary.org/wiki/<word>#English"}
        self.textbook_terms = {}
        self.notices[morpholex.NAME] = morpholex.NOTICE
        glossary = REVIEWS.with_name("morphology-textbook-glosses.tsv")
        for line in glossary.read_text(encoding="utf8").splitlines():
            if line and not line.startswith("#"):
                label, forms, zh = line.split("\t")
                for form in forms.split("/"):
                    self.textbook_terms[label.lstrip("*"), form] = (zh, label.startswith("*"))

    def wiki_choices(self, word, target, seen=()):
        # Expand a base only until both analyses use the same teaching units.
        etyms = self.wiki.get(word, {})
        if len(etyms) != 1 or len(next(iter(etyms.values()))) != 1 or word in seen or len(seen) >= 5:
            return []
        results = []
        for raw in next(iter(etyms.values())):
            parts = tuple((r, f) for r, f, _ in raw)
            if not written_parts(word, parts):
                continue
            options = []
            for role, form in parts:
                branches = [(((role, form),), ())]
                if target and role == "root" and (role, form) not in target:
                    branches += self.wiki_choices(form, target, (*seen, word))
                options.append(branches)
            for combination in product(*options):
                leaves = tuple(p for group, _ in combination for p in group)
                refs = (word, *(ref for _, chain in combination for ref in chain))
                if not target or leaves == target:
                    results.append((leaves, refs))
                elif seen and all(p in target for p in leaves):
                    results.append((leaves, refs))
        return results

    def resolve(self, word):
        lex = tuple(self.lex.get(word, ()))
        documents = self.books.get(word, ())
        wiki = self.wiki_choices(word, None)
        evidence = {}
        if lex:
            evidence[LEX] = [" + ".join(f for _, f in lex)]
        if word in self.wiki:
            evidence[WIKI] = [
                f"{word}#{n}: " + " / ".join(" + ".join(f for _, f, _ in option) for option in choices)
                for n, choices in self.wiki[word].items()
            ]
        for book, loc, forms in documents:
            evidence.setdefault(book, []).append(f"{loc}: {' + '.join(forms)}")
        if len(self.wiki.get(word, {})) > 1:
            return "conflict", None, evidence
        if not evidence:
            return "missing", None, evidence
        # The teaching collection can contain duplicates and derivative handouts.
        families = {name if name in (LEX, WIKI) else "teaching materials" for name in evidence}
        if len(families) == 1:
            return "single-source", None, evidence
        target = lex or (wiki[0][0] if wiki else None)
        if not target or len(target) < 2 or not written_parts(word, target):
            return "unaligned", None, evidence
        forms = [f for _, f in target]
        if documents and any(row[2] != forms for row in documents):
            return "conflict", None, evidence
        if WIKI in evidence:
            options = self.wiki_choices(word, target)
            if not options or len({p for p, _ in wiki}) != 1:
                return "conflict", None, evidence
            evidence[WIKI] = list(dict.fromkeys(options[0][1]))
        return "agreed", target, evidence

    def workbook_analysis(self, word):
        rows = self.morpholex.get(word, [])
        if not rows:
            return "no-entry", (), []
        citations = [f"{location}: {notation}" for location, notation in rows]
        analyses = {morpholex.units(notation) for _, notation in rows}
        if len(analyses) != 1:
            return "ambiguous-analysis", (), citations
        parts = analyses.pop()
        if len(parts) < 2 or not any(role == "root" for role, _ in parts):
            return "no-comparable-split", (), citations
        if not written_parts(word, parts):
            return "spelling-not-aligned", (), citations
        return "available", parts, citations

    def check_single_source(self, word):
        result, parts, citations = self.workbook_analysis(word)
        if not parts:
            return result, (), citations
        forms = tuple(f for _, f in parts)
        if word in self.lex:
            candidates = {tuple(f for _, f in self.lex[word])}
        elif word in self.wiki:
            candidates = {tuple(f for _, f, _ in option)
                          for options in self.wiki[word].values() for option in options}
        else:
            candidates = {tuple(row[2]) for row in self.books[word]}
        if candidates != {forms}:
            return "different-analysis", (), citations
        return "matching-analysis", parts, citations


NOUN_SUFFIXES = {"ness": "表示性质或状态", "ation": "表示动作、过程或其结果",
                 "ment": "表示动作或其结果", "ity": "表示性质或状态"}


def textbook_glosses(word, parts, sources):
    """Require contextual glosses for this very example, including polysemous affixes."""
    notes = sources.meanings.get(word, ())
    review, locations = [], []
    for role, form in parts:
        readings = {zh for part, zh, _, _ in notes if part == form}
        label = form + "-" if role == "prefix" else "-" + form if role == "suffix" else form
        validated = {sources.textbook_terms.get((label, text)) for text in readings}
        kind = role
        if len(validated) == 1 and None not in validated:
            gloss, base = validated.pop()
            if base:
                kind = "base"
            locations.extend(f"{book} {loc}" for part, _, book, loc in notes if part == form)
        elif not readings and role == "suffix" and form in NOUN_SUFFIXES:
            gloss = NOUN_SUFFIXES[form]
            locations.append("HWorkTime · 名词后缀释义")
        else:
            return None, []
        review.append((role, form, kind, gloss))
    return review, sorted(set(locations))


def load_glosses(path=REVIEWS):
    # Word-specific meanings prevent homonymous affixes and bases being mixed.
    words = {}
    for line in path.read_text(encoding="utf8").splitlines():
        if not line or line.startswith("#"):
            continue
        word, *items = line.split("\t")
        if word in words:
            raise ValueError(f"Duplicate morphology review: {word}")
        parts = []
        for item in items:
            form, zh = item.split("=", 1)
            role = "suffix" if form.startswith("-") else "prefix" if form.endswith("-") else "root"
            kind = "base" if form.startswith("*") else role
            if not re.fullmatch(r"[a-z]+", form.strip("-*")) or not re.search(r"[\u3400-\u9fff]", zh):
                raise ValueError(f"Invalid morpheme or Chinese gloss: {word} {item}")
            parts.append((role, form.strip("-*"), kind, zh))
        words[word] = parts
    return words


def part_label(role, form):
    return {"prefix": form + "-", "suffix": "-" + form, "root": form}[role]


def load_context_reviews(path=CONTEXT_REVIEWS):
    reviews = {}
    for line in path.read_text(encoding="utf8").splitlines():
        if not line or line.startswith("#"):
            continue
        card_id, expected, reference_keys, *items = line.split("\t")
        word = card_id.partition(":")[0]
        if card_id in reviews or not items:
            raise ValueError(f"Invalid or duplicate review: {card_id}")
        references = {}
        for key in reference_keys.split():
            if (path == SINGLE_SCREEN and key in ("original", "morpholex")
                    or path == MORPHOLEX_CONTEXT and key == "morpholex"):
                references[key] = []
            elif key != "local":
                name, url = REFERENCE_LINKS[key]
                references[name] = [url.format(word=word)]
        held = items[0].startswith("!")
        if held and (len(items) != 1 or not items[0][1:].strip()):
            raise ValueError(f"Missing review reason: {card_id}")
        segments = []
        for item in ([] if held else items):
            label, zh = item.split("=", 1)
            match = re.fullmatch(r"(\*[a-z]+|[a-z]+-|-?[a-z]+)(?:/([a-z]+))?", label)
            if not match or not re.search(r"[\u3400-\u9fff]", zh):
                raise ValueError(f"Invalid reviewed morpheme for {card_id}: {item}")
            label, surface = match.groups()
            form = label.strip("*-")
            role = ("base" if label.startswith("*") else "suffix" if label.startswith("-")
                    else "prefix" if label.endswith("-") else "root")
            segments.append({"surface": surface or form, "form": form, "role": role, "zh": zh})
        if not held and (len(segments) < 2 or "".join(p["surface"] for p in segments) != word):
            raise ValueError(f"Reviewed spelling does not match {card_id}")
        reviews[card_id] = (expected, references, segments, items[0][1:] if held else "")
    return reviews


def apply_context_review(review, card, record, audit, parts, evidence):
    expected, references, segments, reason = review
    if " ".join(part_label(*part) for part in parts) != expected:
        raise ValueError(f"Source analysis changed. Recheck {card['id']}")
    audit["morphologyParts"] = parts
    surfaces = tuple(p["surface"] for p in segments)
    if len(references) >= 2:
        evidence = references
    elif not reason and surfaces != written_parts(card["word"].lower(), parts):
        raise ValueError(f"New morpheme boundaries need independent evidence: {card['word']}")
    return save_review(card, record, audit, references, evidence, segments, reason)


def save_review(card, record, audit, references, evidence, segments, reason):
    word = card["word"]
    gloss_sources = [f"HWorkTime 本地词典 · {card['id']}", *(link for links in references.values() for link in links)]
    if reason:
        audit["morphologyReview"] = {"reason": reason, "sources": gloss_sources}
        return "review-deferred"
    offset = 0
    rendered = []
    for part in segments:
        end = offset + len(part["surface"])
        rendered.append({**part, "surface": word[offset:end]})
        offset = end
    record["wordFormation"] = {"parts": rendered, "sources": evidence, "glossSources": gloss_sources}
    return "found"


def apply_morpholex_context_review(review, card, record, audit, sources):
    """Verify the reviewed immediate constituents against both pinned sources."""
    expected, references, segments, reason = review
    word = card["word"].lower()
    rows = sources.morpholex.get(word, [])
    parts = tuple(("root" if p["role"] == "base" else p["role"], p["form"])
                  for p in segments)
    if (set(references) != {WIKI, "morpholex"}
            or reason or not rows or {morpholex.units(notation) for _, notation in rows} != {parts}
            or not any(candidate == parts for candidate, _ in sources.wiki_choices(word, None))
            or written_parts(word, parts) != tuple(p["surface"] for p in segments)):
        raise ValueError(f"Recheck Wiktionary and MorphoLex agreement: {card['id']}")
    evidence = {WIKI: references[WIKI],
                morpholex.NAME: [f"{location}: {notation}" for location, notation in rows]}
    status = apply_context_review((expected, evidence, segments, reason), card, record, audit, parts, evidence)
    audit["morphologyReview"] = {"sources": evidence}
    return status


def screen_signature(evidence, workbook, oxford, wiki, meanings):
    data = json.dumps([evidence, workbook, sorted(oxford), sorted(wiki), meanings],
                      ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return sha256(data.encode()).hexdigest()[:24]


PROSE_SPLIT = re.compile(r"(?<![\w-])(-?[a-z]+-?(?:\s+\+\s+-?[a-z]+-?){1,5})(?![\w-])", re.I)


def prose_candidates(word, articles):
    # Only surface-aligned suggestions for the queue. A mention can be a comparison.
    matches = []
    for article in articles:
        for notation in PROSE_SPLIT.findall(article.rsplit("▲", 1)[-1]):
            forms = re.split(r"\s+\+\s+", notation.lower())
            parts = [("suffix" if f.startswith("-") else "prefix" if f.endswith("-") else "root",
                      f.strip("-")) for f in forms]
            if written_parts(word, parts) and notation not in matches:
                matches.append(notation)
    return matches


def screen_single(card, record, audit, evidence, oxford, wiki, review):
    word = card["word"].lower()
    workbook = audit["morpholexCheck"]
    books = record.get("bookMeanings", {})
    checked = {"examBooks": sorted(books), "oxfordWordOrigin": bool(oxford),
               "wiktionaryEtymology": bool(wiki)}
    for key, articles in (("oxfordCandidates", oxford), ("wiktionaryCandidates", wiki)):
        if candidates := prose_candidates(word, articles):
            checked[key] = candidates
    audit["morphologyScreen"] = checked
    if review:
        signature, refs, segments, reason = review
        if screen_signature(evidence, workbook, oxford, wiki, books or record.get("meaning", "")) != signature:
            raise ValueError(f"Recheck changed sources or sense for {card['id']}")
        refs = refs.copy()
        if "original" in refs:
            del refs["original"]
            refs.update(evidence)
        if "morpholex" in refs:
            del refs["morpholex"]
            if not workbook["rows"]:
                raise ValueError(f"Missing MorphoLex entry for {word}")
            refs[morpholex.NAME] = workbook["rows"]
        families = {key if key not in evidence or key in (LEX, WIKI) else "teaching materials" for key in refs}
        if len(families) < 2:
            raise ValueError(f"Review needs independent sources: {word}")
        checked["decision"] = "deferred" if reason else "approved"
        return save_review(card, record, audit, refs, refs, segments, reason)

    checked["decision"] = "pending"
    candidate = " / ".join(dict.fromkeys(item.split(": ")[-1] for items in evidence.values() for item in items))
    check = workbook["result"]
    if check == "no-entry":
        reason = f"MorphoLex 未收录 {word}，原候选 {candidate} 待独立逐段核准。"
    else:
        notation = " / ".join(dict.fromkeys(row.partition(": ")[2] for row in workbook["rows"]))
        finding = {"no-comparable-split": "未给出可比较的多段拆分", "spelling-not-aligned": "与本词拼写未对齐",
                   "different-analysis": "与原候选切分不同", "ambiguous-analysis": "有多种分析"}[check]
        reason = f"原候选 {candidate}。MorphoLex 记录 {notation}，{finding}，仍待逐义核准。"
    checked["reason"] = reason
    if checked.get("wiktionaryCandidates") or checked.get("oxfordCandidates"):
        checked["reason"] += "词源原文中的拼写候选列于本条记录，尚待确认其对应的义项和来源独立性。"
    return "single-source"


ASSERTED_SPLIT = re.compile(
    r"(?:^from |:\s*from |(?:^|[.,;]\s+)by surface analysis,\s*|[,;]\s+equivalent to )"
    r"(?:the (?:noun|verb|adjective) )?"
    r"(-?[a-z]+-?(?:\s+\+\s+-?[a-z]+-?){1,5})(?=$|[.,;])", re.I | re.M)


def asserted_splits(word, articles):
    """Use direct formation statements and skip comparisons and implied boundaries."""
    results = defaultdict(list)
    for article in articles:
        for match in ASSERTED_SPLIT.finditer(article):
            start = max(article.rfind("\n", 0, match.start()), article.rfind(". ", 0, match.start())) + 1
            if UNCERTAIN.search(article[start:match.end()]):
                continue
            labels = match[1].lower().split("+")
            parts = tuple(("suffix" if label.startswith("-") else "prefix" if label.endswith("-") else "root",
                           label.strip("-")) for label in map(str.strip, labels))
            if any(role == "root" for role, _ in parts) and written_parts(word, parts):
                results[parts].append(match[1])
    return results


def formation_reference(sources, word, status, parts, evidence, oxford, wiki):
    """Keep supported structures visible while the card's glosses are still pending."""
    if status == "missing-gloss":
        return parts, evidence
    if status not in ("missing", "single-source"):
        return (), {}
    check, workbook, citations = sources.workbook_analysis(word)
    references = {}
    if status == "missing":
        parts = workbook
    elif set(evidence) == {LEX}:
        parts = tuple(sources.lex[word])
        if len(parts) < 2 or not written_parts(word, parts) or check == "ambiguous-analysis":
            return (), {}
        references.update(evidence)
    elif set(evidence) == {WIKI}:
        choices = sources.wiki_choices(word, None)
        if len(choices) != 1 or check in ("ambiguous-analysis", "no-comparable-split"):
            return (), {}
        parts, locators = choices[0]
        references[WIKI] = list(locators)
    else:
        return (), {}
    if workbook and workbook != parts:
        return (), {}
    if workbook:
        references[morpholex.NAME] = citations
    for name, articles in (("Oxford Advanced Learner's Dictionary", oxford), (WIKI, wiki)):
        if name in references or not articles:
            continue
        direct = asserted_splits(word, articles)
        if direct and (len(direct) != 1 or parts and parts not in direct):
            return (), {}
        if direct:
            parts = next(iter(direct))
            references[name] = [f"{word}: {item}" for item in dict.fromkeys(direct[parts])]
    if not parts:
        return (), {}
    return (parts, references) if references else ((), {})


def supplemental_evidence(sources, word, parts, surfaces, record):
    forms = tuple(form for _, form in parts)
    examples = [row for row in sources.supplemental.get(word, ()) if tuple(row[2]) in (forms, surfaces)]
    glosses = {tuple(row[3]) for row in examples}
    if len(glosses) != 1:
        return {}, ()
    notices = {book: list(dict.fromkeys(f"{loc}: {' + '.join(example_parts)}"
                                      for source, loc, example_parts, _, _ in examples if source == book))
               for book, *_ in examples}
    if not any(role in ("prefix", "suffix") for role, _ in parts):
        return notices, ()
    # Compare complete Chinese senses. Short substrings are often unrelated glosses.
    def senses(text):
        return set(re.findall(r"[\u3400-\u9fff]{2,}", text))

    meanings = [*record.get("bookMeanings", {}).values(), *(row["zh"] for row in record.get("senses", ()))]
    dictionary_senses = set().union(*(senses(text) for text in meanings))
    if any(senses(sense) & dictionary_senses for *_, sense in examples):
        return notices, glosses.pop()
    return notices, ()


def format_segments(word, parts, surfaces):
    segments = []
    offset = 0
    for (role, form), surface in zip(parts, surfaces, strict=True):
        end = offset + len(surface)
        segments.append({"surface": word[offset:end], "form": form, "role": role})
        offset = end
    return segments


def enrich_morphology(sources, cards, records, audits, catalog):
    reviews = load_glosses()
    context_reviews = load_context_reviews()
    screen_reviews = load_context_reviews(SINGLE_SCREEN)
    morpholex_context_reviews = load_context_reviews(MORPHOLEX_CONTEXT)
    single_reviews = load_glosses(REVIEWS.with_name("morpholex-reviewed.tsv"))
    cross_checks = Counter()
    totals = Counter()
    reference_totals = Counter()
    textbook_glosses_added = 0
    spellings = Counter(card["word"].lower() for card in catalog)
    pending_forms = set()
    screening = defaultdict(Counter)
    for card, record, audit in zip(cards, records, audits, strict=True):
        word = card["word"].lower()
        oxford = audit.pop("_oxfordOrigins", [])
        wiki = sources.wiki_articles.get(word, [])
        if card["kind"] == "phrase" or not re.fullmatch(r"[a-z]+", word):
            status, parts, refs = "not-applicable", None, {}
        else:
            status, parts, refs = sources.resolve(word)
        if status == "single-source":
            check, parts, citations = sources.check_single_source(word)
            cross_checks[check] += 1
            audit["morpholexCheck"] = {"result": check, "rows": citations}
            if parts:
                refs[morpholex.NAME] = citations
                status = "agreed"
            else:
                status = screen_single(card, record, audit, refs, oxford, wiki,
                                       screen_reviews.get(card["id"]))
                decision = audit["morphologyScreen"]["decision"]
                screening[len(audit["morphologyScreen"]["examBooks"])][decision] += 1
        if card["id"] in morpholex_context_reviews and status in ("agreed", "conflict"):
            status = apply_morpholex_context_review(morpholex_context_reviews[card["id"]],
                                                    card, record, audit, sources)
        elif status == "agreed" and card["id"] in context_reviews:
            status = apply_context_review(context_reviews[card["id"]], card, record, audit, parts, refs)
        elif status == "agreed":
            checked = "morpholexCheck" in audit
            review = (single_reviews if checked else reviews).get(card["id"])
            gloss_sources = ["HWorkTime · 逐词中文释义"]
            if checked:
                gloss_sources = [f"HWorkTime 本地词典 · {card['id']} · 逐词核对"]
            elif not review and card["id"] == word:
                review, gloss_sources = textbook_glosses(word, parts, sources)
            if not review or tuple((r, f) for r, f, _, _ in review) != parts:
                status = "missing-gloss"
                audit["morphologyParts"] = parts
            else:
                surface = written_parts(word, parts)
                segments = []
                offset = 0
                for spelling, (_, form, kind, zh) in zip(surface, review, strict=True):
                    end = offset + len(spelling)
                    segments.append({"surface": card["word"][offset:end], "form": form, "role": kind, "zh": zh})
                    offset = end
                record["wordFormation"] = {"parts": segments, "sources": refs, "glossSources": gloss_sources}
                status = "found"
        if refs:
            audit["morphologyEvidence"] = refs
        if card["id"] == word and spellings[word] == 1:
            ref_parts, ref_sources = formation_reference(sources, word, status, parts, refs, oxford, wiki)
            if ref_parts:
                surfaces = written_parts(word, ref_parts)
                textbooks, glosses = supplemental_evidence(sources, word, ref_parts, surfaces, record)
                ref_sources = {**ref_sources, **textbooks}
                if set(ref_sources) != {LEX}:
                    formation = {"parts": format_segments(card["word"], ref_parts, surfaces), "sources": ref_sources}
                    review = reviews.get(card["id"])
                    if review and tuple((role, form) for role, form, _, _ in review) != ref_parts:
                        review = None
                    if len(ref_sources) >= 2 and (review or glosses):
                        if review:
                            for part, (_, _, role, gloss) in zip(formation["parts"], review, strict=True):
                                part.update(role=role, zh=gloss)
                            formation["glossSources"] = ["HWorkTime · 逐词中文释义"]
                        else:
                            for part, gloss in zip(formation["parts"], glosses, strict=True):
                                part["zh"] = gloss
                            formation["glossSources"] = [f"{book} {locator}" for book, locators in textbooks.items()
                                                         for locator in locators]
                            textbook_glosses_added += 1
                        record["wordFormation"] = formation
                        audit["morphologyEvidence"] = ref_sources
                        status = "found"
                    else:
                        record["wordFormationReference"] = formation
                        confidence = "corroborated" if len(ref_sources) >= 2 else "single-source"
                        audit["morphologyReference"] = confidence
                        reference_totals[confidence] += 1
        if status == "missing-gloss":
            pending_forms.update(form for _, form in parts)
        audit["fields"]["morphology"] = status
        totals[status] += 1
    return {"sources": sources.versions, "notices": sources.notices, "counts": totals, "cards": len(cards),
            "referenceCounts": reference_totals,
            "supplementalTextbookGlosses": textbook_glosses_added,
            "morpholexChecks": cross_checks, "singleSourceScreenByExamBookCount": screening,
            "candidateEnglishGlosses": {f: sources.lex_glosses[f] for f in sorted(pending_forms) if f in sources.lex_glosses},
            "coverage": totals["found"] / len(cards) if cards else 0}
