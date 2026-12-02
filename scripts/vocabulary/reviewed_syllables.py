"""Apply reviewed title splits when the spelling and chosen IPA still match."""

import csv
from pathlib import Path


REVIEWS = Path(__file__).with_name("reviewed-syllables.tsv")
FIELDS = ("id", "word", "accent", "ipa", "parts", "dictionary", "evidence")
SOURCES = {"moby", "editorial"}
UNSPLITTABLE_REASONS = {
    "variable-syllable-count",
    "abbreviation-spells-expanded-reading",
    "insufficient-same-accent-evidence",
    "no-spelling-boundary",
    "ambiguous-reference-pronunciation",
}


def load_syllable_reviews():
    reviews = {}
    with REVIEWS.open(encoding="utf-8", newline="") as stream:
        table = csv.DictReader(stream, delimiter="\t")
        if table.fieldnames != list(FIELDS):
            raise ValueError("Invalid reviewed syllable header")
        for row in table:
            key = row["id"], row["accent"]
            parts = row["parts"].split("·") if row["parts"] else []
            if (not key[0] or key[1] not in ("uk", "us") or key in reviews
                    or any(not part for part in parts)
                    or (parts and ("".join(parts) != row["word"] or row["dictionary"] not in SOURCES))
                    or (not parts and (row["dictionary"] or row["evidence"] not in UNSPLITTABLE_REASONS))
                    or not row["evidence"]):
                raise ValueError(f"Invalid reviewed syllable entry: {key}")
            breaks = []
            offset = 0
            for part in parts[:-1]:
                offset += len(part)
                breaks.append(offset)
            reviews[key] = {**row, "breaks": breaks}
    return reviews


def apply_syllable_reviews(records, audits):
    reviews = load_syllable_reviews()
    for record, audit in zip(records, audits, strict=True):
        fields = audit["fields"]
        for accent in ("uk", "us"):
            review = reviews.get((record["id"], accent))
            field = f"syllables-{accent}"
            if not review or fields[field] not in ("missing", "pending"):
                continue
            reading = record["readings"].get(accent, {})
            if review["word"] != record["word"] or review["ipa"] != reading.get("ipa", ""):
                fields[f"{field}-review"] = "reading-changed"
                continue
            if not review["parts"]:
                reason = review["evidence"]
                record["readings"].setdefault(accent, {})["syllables"] = {
                    "status": "unsplittable", "reason": reason,
                }
                fields[field] = "unsplittable"
                fields[f"{field}-reason"] = reason
                fields[f"{field}-review"] = "unsplittable"
                continue
            breaks = review["breaks"]
            source = {
                "dictionary": review["dictionary"], "entry": review["word"],
                "evidence": review["evidence"],
            }
            if breaks:
                syllables = {"status": "split", "count": len(breaks) + 1,
                             "breaks": breaks, "spellingSource": source}
            else:
                syllables = {"status": "single", "count": 1, "source": source}
            record["readings"].setdefault(accent, {})["syllables"] = syllables
            fields[field] = syllables["status"]
            fields[f"{field}-source"] = review["dictionary"]
            fields[f"{field}-review"] = "applied"
            fields.pop(f"{field}-reason", None)
