"""Offline regression cases for independent evidence, spelling and sense selection."""

from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "vocabulary"))
from index_textbook import handbook_examples, pdf_examples
from index_wiktextract import construction
from morpholex import units
from morphology import (LEX, MORPHOLEX_CONTEXT, WIKI, Sources, apply_context_review, formation_reference,
                        apply_morpholex_context_review, load_context_reviews, screen_signature,
                        screen_single, supplemental_evidence, textbook_glosses, written_parts)


class MorphologyTests(unittest.TestCase):
    def setUp(self):
        self.sources = Sources.__new__(Sources)
        self.parts = (("prefix", "un"), ("root", "believe"), ("suffix", "able"))
        self.sources.lex = {"unbelievable": self.parts}
        self.sources.books = {}
        self.sources.wiki = {
            "unbelievable": {"1": [[["prefix", "un", "negative"], ["root", "believable", ""]]]},
            "believable": {"1": [[["root", "believe", ""], ["suffix", "able", ""]]]},
        }

    def test_layered_independent_sources(self):
        status, parts, evidence = self.sources.resolve("unbelievable")
        self.assertEqual((status, parts), ("agreed", self.parts))
        self.assertEqual(set(evidence), {LEX, WIKI})
        self.assertEqual(evidence[WIKI], ["unbelievable", "believable"])
        self.assertEqual(written_parts("unbelievable", parts), ("un", "believ", "able"))
        self.sources.lex.clear()
        self.assertEqual(self.sources.resolve("unbelievable")[0], "single-source")

    def test_repeated_teaching_materials(self):
        self.sources.books["import"] = [["book A", "p.1", ["im", "port"]], ["book B", "p.3", ["im", "port"]]]
        self.assertEqual(self.sources.resolve("import")[0], "single-source")

    def test_conflicts_and_unresolved_intermediate_etymology(self):
        self.sources.wiki["believable"]["2"] = []
        self.assertEqual(self.sources.resolve("unbelievable")[0], "conflict")
        self.sources.wiki.clear()
        self.sources.books["unbelievable"] = [["book", "p.5", ["un", "believable"]]]
        self.assertEqual(self.sources.resolve("unbelievable")[0], "conflict")

    def test_spelling_changes(self):
        for word, stem, suffix, expected in (("happiness", "happy", "ness", "happi"),
                                             ("running", "run", "ing", "runn")):
            self.assertEqual(written_parts(word, [("root", stem), ("suffix", suffix)]), (expected, suffix))
        self.assertIsNone(written_parts("corner", [("root", "corny"), ("suffix", "er")]))

    def test_textbook_must_explain_this_example(self):
        self.assertEqual(list(pdf_examples("predict 预言（pre 预先+dict 说→预言）")),
                         [("predict", ["pre", "dict"], ["预先", "说"])])
        self.assertFalse(list(pdf_examples("predict 预测（dict 说）")))
        self.sources.meanings = {"consider": [["sider", "坐", "book", "p.45"]]}
        self.sources.textbook_terms = {}
        self.assertEqual(textbook_glosses("consider", [("root", "sider")], self.sources), (None, []))

    def test_card_specific_decisions(self):
        reviews = load_context_reviews()
        self.assertNotEqual(reviews["record:noun"][2], reviews["record:verb"][2])
        self.assertEqual([p["role"] for p in reviews["agreement"][2]], ["base", "suffix"])
        audit, record = {}, {}
        status = apply_context_review(reviews["manifest"], {"id": "manifest", "word": "manifest"},
                                      record, audit, (("prefix", "mani"), ("root", "fest")), {})
        self.assertEqual(status, "review-deferred")
        self.assertIn("fest", audit["morphologyReview"]["reason"])
        self.assertNotIn("wordFormation", record)

    def test_revised_boundaries_require_word_level_sources(self):
        review = load_context_reviews()["suspect"]
        card = {"word": "Suspect", "id": "suspect"}
        original = (("prefix", "sus"), ("root", "pect"))
        record = {}
        apply_context_review(review, card, record, {}, original, {})
        result = record["wordFormation"]
        self.assertEqual([p["surface"] for p in result["parts"]], ["Su", "spect"])
        self.assertEqual(set(result["sources"]), {WIKI, "American Heritage Dictionary"})
        with self.assertRaisesRegex(ValueError, "independent evidence"):
            apply_context_review((review[0], {}, review[2], ""), card, {}, {}, original, {})
        with self.assertRaisesRegex(ValueError, "Source analysis changed"):
            apply_context_review(review, card, {}, {}, (("prefix", "su"), ("root", "spect")), {})

    def test_reviewed_root_with_unchanged_written_boundaries(self):
        review = load_context_reviews()["condition"]
        card = {"id": "condition", "word": "condition"}
        raw = (("prefix", "con"), ("root", "dit"), ("suffix", "ion"))
        record, audit = {}, {}
        apply_context_review(review, card, record, audit, raw, {LEX: ["con + dit + ion"]})
        formation = record["wordFormation"]
        root = formation["parts"][1]
        self.assertEqual((root["form"], root["surface"]), ("dic", "dit"))
        self.assertEqual(audit["morphologyParts"], raw)
        self.assertEqual(set(formation["sources"]), {"American Heritage Dictionary", "Online Etymology Dictionary"})

    def test_independent_workbook_matches_the_entire_word(self):
        self.sources.morpholex = {"unbelievable": [("1-1-1!7", "{<un<{(believe)}>able>}")]}
        self.sources.wiki.clear()
        self.assertEqual(self.sources.check_single_source("unbelievable")[:2],
                         ("matching-analysis", self.parts))
        self.sources.lex.clear()
        self.sources.books["unbelievable"] = [["book", "p.1", ["un", "believe", "able"]],
                                              ["book", "p.2", ["un", "believable"]]]
        self.assertEqual(self.sources.check_single_source("unbelievable")[0], "different-analysis")
        self.sources.morpholex["unbelievable"].append(("0-1-0!3", "{(unbelievable)}"))
        self.assertEqual(self.sources.check_single_source("unbelievable")[0], "ambiguous-analysis")
        self.assertFalse(units("{(corn)}?er"))

    def test_reviewed_immediate_constituents_require_both_sources(self):
        word = "personal"
        self.sources.wiki[word] = {"1": [[["root", "person", ""], ["suffix", "al", ""]]]}
        self.sources.morpholex = {word: [("0-1-1!7", "{(person)}>al>")]}
        card = {"id": word, "word": word}
        review = load_context_reviews(MORPHOLEX_CONTEXT)[word]
        record, audit = {}, {}
        self.assertEqual(apply_morpholex_context_review(review, card, record, audit, self.sources), "found")
        self.assertEqual([part["form"] for part in record["wordFormation"]["parts"]], ["person", "al"])
        self.assertEqual(record["wordFormation"]["sources"], audit["morphologyReview"]["sources"])
        self.sources.morpholex[word].append(("0-1-0!8", "{(personal)}"))
        with self.assertRaisesRegex(ValueError, "Recheck Wiktionary and MorphoLex agreement"):
            apply_morpholex_context_review(review, card, {}, {}, self.sources)
        self.sources.morpholex[word].pop()
        self.sources.wiki[word]["2"] = []
        with self.assertRaisesRegex(ValueError, "Recheck Wiktionary and MorphoLex agreement"):
            apply_morpholex_context_review(review, card, {}, {}, self.sources)

    def test_unasserted_wiktionary_templates(self):
        template = {"name": "pre", "args": {"1": "en", "2": "un", "3": "happy"}, "expansion": "un- + happy"}
        self.assertIsNone(construction({"etymology_text": "Compare un- + happy."}, template))
        self.assertEqual(construction({"etymology_text": "From un- + happy."}, template),
                         [["prefix", "un", ""], ["root", "happy", ""]])

    def test_prose_candidates_need_independent_sense_review(self):
        card = {"id": "aboard", "word": "aboard"}
        books = {"ielts": "在船上"}
        record = {"bookMeanings": books}
        initial = {WIKI: ["aboard#1: a + board"]}
        workbook = {"result": "no-comparable-split", "rows": ["0-1-0!30856: {(aboard)}"]}
        audit = {"morpholexCheck": workbook}
        wiki = ["From a- + board."]
        oxford = ["from a- ‘to, towards’ + board"]
        signature = screen_signature(initial, workbook, oxford, wiki, books)
        self.assertEqual(screen_single(card, record, audit, initial, oxford, wiki, None), "single-source")
        self.assertNotIn("wordFormation", record)
        self.assertEqual(audit["morphologyScreen"]["wiktionaryCandidates"], ["a- + board"])
        with self.assertRaisesRegex(ValueError, "independent"):
            screen_single(card, record, audit, initial, oxford, wiki,
                          (signature, {"original": [], WIKI: ["word URL"]}, [], "同源"))
        record["bookMeanings"] = {"ielts": "不同义项"}
        with self.assertRaisesRegex(ValueError, "changed sources or sense"):
            screen_single(card, record, audit, initial, oxford, wiki,
                          (signature, {"original": [], "Oxford": ["word URL"]}, [], "待核准"))

    def test_reference_uses_asserted_prose_and_suppresses_conflicts(self):
        word = "toothbrush"
        self.sources.morpholex = {word: [("0-2-0!3416", "{(tooth)}{(brush)}")]}
        parts, sources = formation_reference(self.sources, word, "missing", (), {}, [],
                                             ["From tooth + brush. Compare related forms."])
        self.assertEqual(parts, (("root", "tooth"), ("root", "brush")))
        self.assertEqual(set(sources), {WIKI, "MorphoLex-en"})
        _, sources = formation_reference(self.sources, word, "missing", (), {}, [],
                                        ["Compare tooth + brush."])
        self.assertEqual(set(sources), {"MorphoLex-en"})
        for status in ("conflict", "review-deferred", "not-applicable"):
            self.assertEqual(formation_reference(self.sources, word, status, (), {}, [], []), ((), {}))

    def test_handbook_glosses_require_matching_complete_sense(self):
        sample = "  bas 基础 + ic 表形容词 → basic 基础的\n al 某地 + ic 表形容词 → alien 异地的"
        word, spelling, glosses, sense = next(handbook_examples(sample))
        self.assertEqual((word, spelling, glosses, sense), ("basic", ["bas", "ic"], ["基础", "表形容词"], "基础的"))
        self.sources.supplemental = {word: [["book", "p.20", spelling, glosses, sense]]}
        parts = (("root", "base"), ("suffix", "ic"))
        surfaces = written_parts(word, parts)
        self.assertEqual(supplemental_evidence(self.sources, word, parts, surfaces,
                                               {"bookMeanings": {"cet6": "基本的，基础的"}})[1], tuple(glosses))
        self.assertEqual(supplemental_evidence(self.sources, word, parts, surfaces,
                                               {"bookMeanings": {"cet6": "计算机语言基础的功能"}})[1], ())


if __name__ == "__main__":
    unittest.main()
