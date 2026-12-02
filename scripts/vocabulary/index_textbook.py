"""Extract explicit word-level examples with locators from the local teaching materials."""

from collections import defaultdict
import json
from pathlib import Path
import re
import unicodedata
from xml.etree import ElementTree
from zipfile import ZipFile

from index_wiktextract import file_hash

PDF = "词根词缀大全.pdf"
HANDOUT = "完整版的配套讲义.docx"
HANDBOOK = "英语单词词根词缀记忆法：看这本就够 (权英焕).pdf"


def pdf_examples(text):
    # Ignore mnemonic prose after the arrow; only retain explicitly joined parts.
    text = unicodedata.normalize("NFKC", text)
    pattern = r"(?<![a-z])([a-z]{3,})\s+(?:(?:adj|adv|[anv])\.?\s+)?[\u3400-\u9fff][^()a-z]{0,45}\(([^()]{3,110})\)"
    for m in re.finditer(pattern, text, re.I):
        word = m[1].lower()
        expression = m[2].split("→")[0].strip()
        parts, glosses = [], []
        for token in expression.split("+"):
            part = re.fullmatch(r"\s*([a-z]+)([\s\u3400-\u9fff、，,]*)", token, re.I)
            if not part:
                break
            parts.append(part[1].lower())
            zh = re.sub(r"\s+", "", part[2]).strip("、，,")
            glosses.append(zh if re.fullmatch(r"[\u3400-\u9fff]{1,8}", zh) else "")
        else:
            if len(parts) > 1 and "".join(parts) == word:
                yield word, parts, glosses


def handbook_examples(text):
    """Index only explicit equations with a gloss for the headword and each part."""
    text = unicodedata.normalize("NFKC", text)
    glossary = r"[\u3400-\u9fff][\u3400-\u9fff\s、,;()…]{0,55}"
    for line in text.splitlines():
        expression, arrow, result = line.partition("→")
        if not arrow or "+" not in expression:
            continue
        headword = re.fullmatch(rf"\s*([a-z]+)\s*({glossary})\s*", result)
        tokens = [re.fullmatch(rf"\s*(-?[a-z]+-?)\s*({glossary})\s*", part)
                  for part in expression.split("+")]
        if not headword or not all(tokens):
            continue
        word, sense = headword.groups()
        if not 2 <= len(tokens) <= 6 or not re.search(r"[\u3400-\u9fff]{2}", sense):
            continue
        yield word, [part[1].strip("-") for part in tokens], [part[2].strip() for part in tokens], sense.strip()


def index(directory, output):
    from pypdf import PdfReader
    words, meanings = defaultdict(list), defaultdict(list)

    def add(word, parts, source, locator):
        evidence = [source, locator, parts]
        if evidence not in words[word]:
            words[word].append(evidence)

    for page, obj in enumerate(PdfReader(directory / PDF).pages, 1):
        for word, parts, glosses in pdf_examples(obj.extract_text() or ""):
            add(word, parts, PDF, f"p.{page}")
            for part, gloss in zip(parts, glosses):
                if gloss:
                    meanings[word].append([part, gloss, PDF, f"p.{page}"])
    with ZipFile(directory / HANDOUT) as z:
        xml = ElementTree.fromstring(z.read("word/document.xml"))
    paragraphs = ["".join(n.text or "" for n in p.findall(".//{*}t")) for p in xml.findall(".//{*}p")]
    # Reviewed examples in the opening lesson. Check the words and both forms
    # together, so a changed edition cannot silently reuse the old locator.
    for word, left, right in (("progress", "pro", "gress"), ("exit", "ex", "it"),
                              ("import", "im", "port"), ("return", "re", "turn"),
                              ("personal", "person", "al"), ("animal", "anim", "al")):
        for i, paragraph in enumerate(paragraphs, 1):
            if re.search(rf"\b{word}\b.{{0,35}}\b{left}\b[^+]+\+\s*{right}\b", paragraph, re.I):
                add(word, [left, right], HANDOUT, f"¶{i}")
                break
    diagram = next(directory.rglob("105.dict=dic言，说.pdf"), None)
    files = [PDF, HANDOUT]
    if diagram and file_hash(diagram) == "5e405f1ff0cbb74500c4ccbf7d554573fe9a11281871a8484344aebb0b2a64ba":
        # Visually checked branches on the diagram. Its central root label is
        # evidence of meaning; it alone cannot attest the other morphemes.
        label = diagram.relative_to(directory).as_posix()
        files.append(label)
        for word in ("predict", "contradict", "dictate", "diction", "dictum"):
            meanings[word].append(["dict", "说", label, "p.1"])
        for word, parts in (("predictable", ["predict", "able"]), ("predictor", ["predict", "or"]),
                            ("prediction", ["predict", "ion"]), ("indictment", ["indict", "ment"])):
            add(word, parts, label, "p.1")
    supplemental = defaultdict(list)
    if (directory / HANDBOOK).is_file():
        files.append(HANDBOOK)
        for page, obj in enumerate(PdfReader(directory / HANDBOOK).pages, 1):
            for word, parts, glosses, sense in handbook_examples(obj.extract_text() or ""):
                supplemental[word].append([HANDBOOK, f"p.{page}", parts, glosses, sense])
    payload = {"sources": {f: file_hash(directory / f) for f in files}, "words": words,
               "glosses": meanings, "supplemental": supplemental}
    output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print(f"Indexed {len(words):,} textbook examples")


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    index(args.directory, args.output)
