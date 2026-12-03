"""Build the display dictionary with a locally installed Argos en_zh 1.9 model.

Usage: python translate.py PATH_TO_EXTRACTED_MODEL
Optional generation dependencies: ctranslate2 and sentencepiece.
The site build uses the checked-in JSON and needs neither dependency.
"""
import json
import subprocess
import sys
from pathlib import Path

import ctranslate2
import sentencepiece

root = Path(__file__).resolve().parents[2]
model_dir = Path(sys.argv[1])
tokenizer = sentencepiece.SentencePieceProcessor(
    model_file=str(model_dir / "sentencepiece.model")
)
model = ctranslate2.Translator(
    str(model_dir / "model"), device="cpu", compute_type="int8", intra_threads=4
)
keys = json.loads(subprocess.check_output(
    ["node", "scripts/pocket-pet/extract-text.cjs"], cwd=root
))
segments = sorted({part.strip() for key in keys for part in key.split("◆")
                   if part.strip()}, key=lambda part: (len(part), part))
translated = {}
for offset in range(0, len(segments), 96):
    batch = segments[offset:offset + 96]
    tokens = [tokenizer.encode(text, out_type=str) for text in batch]
    results = model.translate_batch(tokens, beam_size=2, max_decoding_length=130)
    for text, result in zip(batch, results):
        translated[text] = tokenizer.decode(result.hypotheses[0]).strip()

words = {key: "◆".join(translated.get(part.strip(), "") for part in key.split("◆"))
         for key in keys}
out = root / "assets/vendor/pocket-companion/zh-CN.json"
out.write_text(json.dumps(words, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
