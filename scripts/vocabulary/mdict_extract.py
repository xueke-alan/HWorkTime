"""Extract text and source audio references from the six local dictionary editions."""

from dataclasses import dataclass, field
from html.parser import HTMLParser
import re


def clean(value):
    return " ".join(value.split())


def unique(items):
    return list(dict.fromkeys(item for item in items if item and item not in ("…", "...")))


def is_chinese(text):
    return bool(re.search(r"[\u3400-\u9fff]", text))


@dataclass
class Element:
    tag: str
    attrs: dict = field(default_factory=dict)
    children: list = field(default_factory=list)
    parent: object = None

    @property
    def classes(self):
        return self.attrs.get("class", "").lower().split()

    def walk(self, skip=()):
        for child in self.children:
            if isinstance(child, Element) and not set(child.classes).intersection(skip):
                yield child
                yield from child.walk(skip)

    def select(self, css=None, tag=None, skip=()):
        return [node for node in self.walk(skip) if (css is None or css in node.classes)
                and (tag is None or tag == node.tag)]

    def first(self, css=None, tag=None, skip=()):
        return next((node for node in self.walk(skip) if (css is None or css in node.classes)
                     and (tag is None or tag == node.tag)), None)

    def text(self, skip=()):
        return "".join(child if isinstance(child, str) else child.text(skip)
                       for child in self.children
                       if isinstance(child, str) or not set(child.classes).intersection(skip))


class Markup(HTMLParser):
    empty = set("area base br col embed hr img input link meta param source track wbr".split())

    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.root = Element("root")
        self.stack = [self.root]
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        parent = self.stack[-1]
        node = Element(tag, {key: val or "" for key, val in attrs}, parent=parent)
        parent.children.append(node)
        if tag not in self.empty:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.empty:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for i in range(len(self.stack)-1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        if self.stack[-1].tag not in ("script", "style"):
            self.stack[-1].children.append(data)


def get(node, css=None, tag=None, skip=()):
    target = node and node.first(css, tag, skip)
    return clean(target.text()) if target else ""


def values(node, css, skip=()):
    return unique(clean(child.text()) for child in node.select(css, skip=skip))


def top_nodes(root, css):
    return root.select(css, skip=()) if css != "entry" else [
        node for node in root.select(css) if not any("entry" in p.classes for p in ancestors(node))
    ]


def ancestors(node):
    parent = node.parent
    while parent:
        yield parent
        parent = parent.parent


def audio_links(node):
    result = {}
    if not node:
        return result
    for link in [node, *node.select(tag="a")]:
        href = link.attrs.get("href", "")
        if not href.startswith("sound://"):
            continue
        ref = href[8:]
        classes = link.classes
        if (any(c in classes for c in ("uk", "pron-uk")) or re.search(r"/(?:bre|uk_pron)/|(?:^|/)uk_pron/|__(?:gb|br)", ref)):
            result.setdefault("uk", ref)
        if (any(c in classes for c in ("us", "pron-us")) or link.attrs.get("data-lang") == "en_us"
                or re.search(r"/(?:ame|us_pron)/|(?:^|/)us_pron/|__(?:us|am)", ref)):
            result.setdefault("us", ref)
    return result


def example(en, zh, node):
    if en and is_chinese(zh):
        return {"en": en, "zh": zh, "audio": audio_links(node)}
    return None


def sense(en, zh, examples=()):
    if en and is_chinese(zh):
        return {"en": en, "zh": zh, "examples": [e for e in examples if e]}


def oxford_sense(node):
    skip = ("unbox", "examples", "sense")
    definition = node.first("def", skip=skip)
    translated = node.first(tag="deft", skip=skip)
    examples = [example(get(row, "x"),
                        get(row, tag="xt") or get(row, tag="at") or get(row, tag="ot"), row)
                for row in node.select(tag="li", skip=("unbox", "sense")) if row.first("x")]
    if definition and translated:
        return sense(clean(definition.text()), clean(translated.text()), examples)


def pronunciation(ipa, ref):
    return {"ipa": clean(ipa).strip("/ "), "ref": ref or ""}


def parse_oxford(root):
    for node in top_nodes(root, "entry"):
        header = node.first("webtop") or node
        phonetics = header.first("phonetics")
        prons = {}
        for accent, css in (("uk", "phons_br"), ("us", "phons_n_am")):
            block = phonetics and phonetics.first(css)
            if get(block, "phon"):
                prons[accent] = pronunciation(get(block, "phon"), audio_links(block).get(accent))
        past = {}
        if get(header, "headword") == "read" and get(header, "pos") == "verb":
            table = node.first("verb_forms_table")
            for form in table.select(tag="tr") if table else ():
                if clean(form.text()).startswith("past simple"):
                    for accent, css in (("uk", "phons_br"), ("us", "phons_n_am")):
                        block = form.first(css)
                        if get(block, "phon"):
                            past[accent] = pronunciation(get(block, "phon"), audio_links(block).get(accent))
        box = next((n for n in node.select("unbox") if n.attrs.get("unbox") == "wordorigin"), None)
        family = next((n for n in node.select("unbox") if get(n, "box_title") == "Word Family"), None)
        yield {
            "word": get(header, "headword"), "pos": get(header, "pos"),
            "senses": [s for n in node.select("sense", skip=("idioms", "pv-g", "unbox"))
                       if (s := oxford_sense(n))],
            "prons": prons, "pastReading": past, "forms": values(node, "verb_form"),
            "collocations": unique(clean(li.text()) for group in node.select("collocs_list")
                                   for li in group.select(tag="li")),
            "idioms": values(node, "idm"), "phrasalVerbs": unique(
                clean(li.text()) for group in node.select("pvrefs") for li in group.select(tag="li")),
            "family": values(family, "xh") if family else [], "origin": get(box, "body"),
        }


def breaks_for(node):
    hyphenation = node.first("hyphenation")
    if not hyphenation:
        return "", []
    word = ""
    breaks = []
    for child in hyphenation.children:
        if isinstance(child, Element) and "hs0" in child.classes:
            breaks.append(len(word))
        else:
            word += child if isinstance(child, str) else child.text()
    return word, breaks


def parse_longman(root):
    skip = ("entry", "at-link", "runon", "collobox", "thesbox", "phrvbentry")
    for node in top_nodes(root, "entry"):
        header = node.first("entryhead", skip=("entry",))
        if not header:
            continue
        spoken = get(header, "pron", skip=("at-link",))
        american = get(header, "amevarpron", skip=("at-link",)).lstrip("$ ")
        links = audio_links(header)
        prons = {}
        if spoken and links.get("uk"):
            prons["uk"] = pronunciation(spoken, links["uk"])
        if spoken and links.get("us") and not american:
            prons["us"] = pronunciation(spoken, links["us"])
        elif american and not american.startswith("-") and "," not in american and links.get("us"):
            prons["us"] = pronunciation(american, links["us"])
        senses = []
        for item in node.select("sense", skip=skip):
            examples = [example(get(row, tag="expen"), get(row, tag="expcn"), row)
                        for row in item.select("example", skip=skip)]
            if found := sense(get(item, "def", skip=skip), get(item, "defcn", skip=skip), examples):
                senses.append(found)
        origin = node.first("etymology")
        yield {
            "word": get(header, "hwd", skip=("at-link",)), "pos": get(header, "pos", skip=("at-link",)), "senses": senses,
            "prons": prons, "breaks": breaks_for(header), "forms": values(header, "inflections", ("at-link",)),
            "collocations": values(node, "colloc") or values(node, "collocate"),
            "idioms": values(node, "lexunit", skip), "phrasalVerbs": values(node, "phrvbhwd"),
            "family": values(node, "wfwd"), "derived": [x.lstrip("— ") for x in values(node, "deriv", skip=("at-link",))],
            "origin": clean(origin.text()) if origin else "",
        }


def parse_cambridge(root):
    for node in root.select("entry-body__el"):
        header = node.first("pos-header")
        if not header:
            continue
        prons = {}
        for accent in ("uk", "us"):
            block = header.first(accent, "a")
            if ipa := get(block, "ipa"):
                prons[accent] = pronunciation(ipa, audio_links(block).get(accent))
        senses = []
        for item in node.select("def-block"):
            examples = [example(get(row, "en_example"), get(row, "cn_example"), row)
                        for row in item.select("example")]
            if found := sense(get(item, "en_def"), get(item, "cn_def"), examples):
                senses.append(found)
        yield {"word": get(header, "headword"), "pos": get(header, "pos"), "prons": prons,
               "senses": senses, "forms": values(header, "inf-group")}


def parse_macmillan(root):
    # Each repeated headbar scopes the inflection table and the following entry body.
    for header in (n for n in root.walk() if n.attrs.get("id") == "headbar"):
        siblings = header.parent.children
        index = next(i for i, n in enumerate(siblings) if n is header)
        adjacent = [n for n in siblings[:index] if isinstance(n, Element) and "base" in n.classes]
        word = clean(adjacent[-1].text()) if adjacent else ""
        forms = []
        for row in header.select(tag="tr"):
            label, value = get(row, "inflection-type"), get(row, "inflection-content")
            if label and value:
                forms.append(f"{label} {value}")
        related = []
        for sibling in siblings[index+1:]:
            if not isinstance(sibling, Element):
                continue
            if sibling.attrs.get("id") == "headbar" or "base" in sibling.classes:
                break
            related.extend(get(n, "base") for n in sibling.select("runon"))
        yield {"word": word, "pos": get(header, "part-of-speech"), "forms": forms, "derived": unique(related)}


def parse_webster(root):
    for entry in root.select("entry_v2"):
        header = entry.first("hw_d")
        if not header:
            continue
        link = next((n for n in header.select("play_pron") if n.attrs.get("data-lang") == "en_us"), None)
        prons = {}
        if link and link.attrs.get("data-pron"):
            prons["us"] = pronunciation(link.attrs["data-pron"], audio_links(link).get("us"))
        forms = entry.first("hw_infs_d")
        yield {"word": get(header, "hw_txt").lstrip("0123456789 "), "pos": get(header, "fl"),
               "forms": [clean(forms.text())] if forms else [], "prons": prons}


POS = {"N": "noun", "V": "verb", "ADJ": "adjective", "ADV": "adverb", "PRON": "pronoun",
       "PREP": "preposition", "CONJ": "conjunction", "DET": "determiner", "NUM": "number",
       "EXCLAM": "exclamation", "INTERJ": "exclamation", "PREFIX": "prefix", "SUFFIX": "suffix",
       "PHRASAL VERB": "verb"}


def parse_collins(root):
    word = get(root, "c1_word_header_word")
    groups = {}
    for node in root.select("c1_explanation_item"):
        box = node.first("c1_explanation_box")
        if not box:
            continue
        label = get(box, "c1_explanation_label")
        match = re.match(r"\[([A-Z]+(?: VERB)?)", label)
        pos = POS.get(match[1], "") if match else ""
        if label.startswith("[VERB"):
            pos = "verb"
        gloss = box.first("c1_text_blue")
        if not gloss:
            continue
        following = False
        text = []
        for child in box.children:
            if following:
                text.append(child if isinstance(child, str) else child.text())
            elif child is gloss:
                following = True
        examples = []
        for row in node.select(tag="li"):
            paragraphs = row.select(tag="p")
            if len(paragraphs) >= 2 and "c1_sentence_en" in paragraphs[0].classes:
                examples.append(example(clean(paragraphs[0].text()), clean(paragraphs[1].text()), row))
        if found := sense(clean("".join(text)), clean(gloss.text()), examples):
            groups.setdefault(pos, []).append(found)
    derived = unique(get(row, tag="b") for row in root.select("c1_vexplain_r"))
    for pos, senses in groups.items():
        yield {"word": word, "pos": pos, "senses": senses, "derived": derived if len(groups) == 1 else []}


PARSERS = {
    "oxford": parse_oxford, "longman": parse_longman, "cambridge": parse_cambridge,
    "macmillan": parse_macmillan, "webster": parse_webster, "collins": parse_collins,
}
