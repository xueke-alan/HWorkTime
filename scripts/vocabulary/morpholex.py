"""Read the research database's word-level segmentations, preserving source row locators."""

from collections import defaultdict
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from index_wiktextract import file_hash

NAME = "MorphoLex-en"
SHA256 = "5bc425fbb710f3d63cab69e77ee731fa466653ed0ace94937cac6c1fd6de52c6"
NOTICE = ("Sánchez-Gutiérrez, Mailhot, Deacon & Wilson. MorphoLex: A derivational morphological database "
          "for 70,000 English words. https://doi.org/10.3758/s13428-017-0981-8 "
          "Word analyses adapted for the local dictionary, CC BY-NC-SA 4.0. "
          "https://github.com/hugomailhot/MorphoLex-en/blob/master/LICENSE.md")
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
TOKEN = re.compile(r"<([a-z]+)<|\(([a-z]+)\)|>([a-z]+)>")


def units(notation):
    flat = notation.replace("{", "").replace("}", "").lower()
    if TOKEN.sub("", flat):
        return ()
    return tuple(("prefix", p) if p else ("root", r) if r else ("suffix", s)
                 for p, r, s in TOKEN.findall(flat))


def load(source):
    path = source / ".morphology/MorphoLEX_en.xlsx"
    if not path.exists():
        path = source / "HWorkTime-VocabularyArchive/2026-11-30/.cache/vocabulary-original/batch-1-followup" / path.name
    if file_hash(path) != SHA256:
        raise ValueError(f"Unexpected MorphoLex workbook: {path}")
    words = defaultdict(list)
    with ZipFile(path) as book:
        strings = ["".join(t.text or "" for t in row.iter(NS+"t"))
                   for row in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        sheets = ET.fromstring(book.read("xl/workbook.xml")).findall(".//"+NS+"sheet")
        for index, sheet in enumerate(sheets, 1):
            name = sheet.get("name")
            if not re.fullmatch(r"\d-\d-\d", name):
                continue
            columns = {}
            with book.open(f"xl/worksheets/sheet{index}.xml") as stream:
                for _, row in ET.iterparse(stream, events=("end",)):
                    if row.tag != NS+"row":
                        continue
                    values = {}
                    for cell in row:
                        col = re.match(r"[A-Z]+", cell.get("r"))[0]
                        if columns and col not in columns.values():
                            continue
                        value = cell.findtext(NS+"v", "")
                        values[col] = strings[int(value)] if cell.get("t") == "s" and value else value
                    if not columns:
                        headers = {v: k for k, v in values.items()}
                        if "MorphoLexSegm" in headers:
                            columns = {k: headers[k] for k in ("Word", "MorphoLexSegm")}
                    else:
                        word = values.get(columns["Word"], "").lower()
                        notation = values.get(columns["MorphoLexSegm"], "")
                        if word:
                            words[word].append((f"{name}!{row.get('r')}", notation))
                    row.clear()
    return words
