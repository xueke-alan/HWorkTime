"""Load reviewed matches between vocabulary cards and unmodified dictionary recordings."""

import csv
from pathlib import Path
import re
from urllib.parse import unquote

from mdict_extract import Element, Markup, ancestors, clean


REVIEWS = Path(__file__).with_name("reviewed-pronunciations.tsv")


def load_pronunciation_reviews(cards):
    words = {card["id"]: card["word"] for card in cards}
    reviews = {}
    with REVIEWS.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream, delimiter="\t"):
            card_id = row["id"]
            key = card_id, row["accent"]
            if (not card_id or not row["word"] or key in reviews
                    or card_id in words and words[card_id] != row["word"]
                    or row["accent"] not in ("uk", "us") or not row["review"].strip()
                    or not row["entry"].strip() or not row["reference"].endswith(".mp3")):
                raise ValueError(f"Invalid pronunciation review: {key}")
            reviews[key] = row
    return {key: review for key, review in reviews.items() if key[0] in words}


def matches_accent(source, node, reference, accent):
    if source == "oxford":
        scope = "phons_br" if accent == "uk" else "phons_n_am"
        return "pron-" + accent in node.classes and scope in node.parent.classes
    if source == "longman":
        return (reference.startswith("hwd/" + ("bre" if accent == "uk" else "ame") + "/")
                and any("entryhead" in parent.classes for parent in ancestors(node)))
    if source == "macmillan":
        label = "British" if accent == "uk" else "American"
        return bool(re.search(rf"_{label}_English_pronunciation(?:_\d+)?\.mp3$", reference)) and any(
            "prons" in parent.classes for parent in ancestors(node)
        )
    if source == "cambridge":
        return (reference.startswith(accent + "_pron/") and accent in node.classes
                and any("pos-header" in parent.classes for parent in ancestors(node)))
    return False


def reviewed_reading(review, dictionaries, audio):
    source, entry, reference, accent = (review[key] for key in ("dictionary", "entry", "reference", "accent"))
    for key, raw in dictionaries[source].records(entry):
        if key != entry:
            continue
        for node in Markup(raw).root.walk():
            if unquote(node.attrs.get("href", "")) != "sound://" + reference:
                continue
            if source == "oxford" and review["id"].startswith("phrase:"):
                item = next((parent for parent in ancestors(node) if parent.tag == "li"), None)
                if not (item and "examples" in item.parent.classes and "pron-" + accent in node.classes
                        and any(isinstance(child, Element) and "x" in child.classes
                                and clean(child.text()) == review["word"] for child in item.children)):
                    continue
            elif not matches_accent(source, node, reference, accent):
                continue
            if clip := audio.add(source, reference):
                reading = {"source": {"dictionary": source, "entry": entry}, "audio": clip}
                if review["ipa"]:
                    reading["ipa"] = review["ipa"]
                return reading
    raise ValueError(f"Reviewed original recording unavailable: {review['id']} {accent} {entry} {reference}")
