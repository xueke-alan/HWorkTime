"use strict";

const { createInterface } = require("node:readline");
const { spellingBreaks } = require("./syllable-alignment.cjs");
const nucleus = /aɪ|aʊ|ɔɪ|oʊ|əʊ|eɪ|ɪə|ɛə|ʊə|[aeiouæɑɒɐɔʌəɚɝɜɪɛʊɨɵɞɯ]/gu;

function phones(ipa, accent) {
  const phonemes = ipa
    .normalize("NFC")
    .replace(/[.·ˈˌːˑ̬͜͡]/gu, "")
    .replaceAll("g", "ɡ")
    .replaceAll("r", "ɹ")
    .replaceAll("ɫ", "l")
    .replace(/e(?![ɪə])/gu, "ɛ")
    .replace(/([lmnŋ])\u0329/gu, "ə$1");
  return accent === "us"
    ? phonemes.replaceAll("əɹ", "ɚ").replaceAll("ɜɹ", "ɝ")
    : phonemes;
}

function stressFromParts(parts) {
  if (parts.some((part) => (part.match(/[ˈˌ]/gu) || []).length > 1)) return;
  const primary = parts.flatMap((part, i) => (part.includes("ˈ") ? [i] : []));
  if (primary.length !== 1) return;
  return {
    primary: primary[0],
    secondary: parts.flatMap((part, i) => (part.includes("ˌ") ? [i] : [])),
  };
}

function markedStress(ipa, accent) {
  let count = 0;
  const marks = [];
  for (const part of ipa.split(/\.|(?=[ˈˌ])/u)) {
    if (/^[ˈˌ]/u.test(part)) marks.push([part[0], count]);
    count += phones(part, accent).match(nucleus)?.length ?? 0;
  }
  return { count, marks };
}

function partsFromBoundaries(ipa, accent) {
  const dotted = ipa.split(".");
  // Preserve explicit dots when they already account for every syllable.
  if (
    dotted.length > 1 &&
    dotted.every((part) => phones(part, accent).match(nucleus)?.length === 1)
  )
    return dotted;
  const marked = ipa.split(/\.|(?=[ˈˌ])/u).filter(Boolean);
  if (
    marked.length > 1 &&
    marked.every((part) => phones(part, accent).match(nucleus)?.length === 1)
  )
    return marked;
}

function pronunciationKey(ipa, accent) {
  const normalized = ipa.replaceAll("·", ".").replaceAll("‧", ".");
  const stress = markedStress(normalized, accent);
  return JSON.stringify([phones(normalized, accent), stress.marks]);
}

function syllablesFor({ word, accent, ipa, cambridge, written }) {
  if (
    !cambridge ||
    pronunciationKey(ipa, accent) !== pronunciationKey(cambridge, accent)
  )
    return { status: "pending", reason: "pronunciation-mismatch" };
  if (/[(), /-]/u.test(cambridge))
    return { status: "pending", reason: "alternative-phonemes" };

  const normalized = cambridge.replace(/[·‧]/gu, ".");
  const parts = partsFromBoundaries(normalized, accent);
  if (!parts) {
    const { count } = markedStress(normalized, accent);
    return count === 1
      ? { status: "single", count: 1 }
      : { status: "pending", reason: "missing-phonetic-boundaries" };
  }
  const count = parts.length;
  const phonemes = parts.map((part) => phones(part, accent));
  const candidates = spellingBreaks(word.toLowerCase(), phonemes);
  const fromLongman =
    written?.[0]?.toLowerCase() === word.toLowerCase() &&
    candidates.find(
      (candidate) => JSON.stringify(candidate) === JSON.stringify(written[1]),
    );
  const breaks = fromLongman;
  if (!breaks)
    return {
      status: "pending",
      count,
      reason: "unresolved-spelling-alignment",
    };

  const stress = stressFromParts(parts);
  return {
    status: "split",
    count,
    breaks,
    ...(stress ? { stress } : {}),
    alignedBy: "longman",
  };
}

if (require.main === module) {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  input.on("line", (line) => {
    const requests = JSON.parse(line);
    process.stdout.write(JSON.stringify(requests.map(syllablesFor)) + "\n");
  });
}

module.exports = { syllablesFor };
