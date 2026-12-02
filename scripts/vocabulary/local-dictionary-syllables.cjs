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

function matchesSyllabicConsonants(ipa, cambridge, accent) {
  if (!partsFromBoundaries(cambridge, accent)) return false;
  const readings = ipa.split(/(?=[ˈˌ])/u);
  const groups = cambridge.split(/(?=[ˈˌ])/u);
  if (readings.length !== groups.length) return false;
  return groups.every((group, i) => {
    const marker = group.match(/^[ˈˌ]/u)?.[0] ?? "";
    if (marker !== (readings[i].match(/^[ˈˌ]/u)?.[0] ?? "")) return false;
    const parts = group.split(".").filter(Boolean);
    const pattern = parts
      .map((part, index) => {
        const phonemes = phones(part, accent);
        const literal = phonemes.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
        const syllabic = phonemes.match(/^([^ə]*)ə([lmn][sz]?)$/u);
        if (!syllabic || /^[ˈˌ]/u.test(part)) return literal;
        const previous = syllabic[1] || phones(parts[index - 1] ?? "", accent);
        // Oxford and Longman can omit the schwa of an unstressed syllabic
        // consonant after an obstruent (e.g. /ʃn/ for Cambridge /ʃən/).
        if (!/[pbtdkɡfvθðszʃʒ]$/u.test(previous)) return literal;
        return literal.replace("ə", "ə?");
      })
      .join("");
    return new RegExp(`^${pattern}$`, "u").test(phones(readings[i], accent));
  });
}

function syllablesFor({ word, accent, ipa, cambridge, written, dictionary }) {
  const pronunciations = cambridge.map((reading) =>
    reading.replace(/[·‧]/gu, "."),
  );
  const key = pronunciationKey(ipa, accent);
  let cambridgeIndex = pronunciations.findIndex(
    (reading) => pronunciationKey(reading, accent) === key,
  );
  if (cambridgeIndex < 0 && ["oxford", "longman"].includes(dictionary)) {
    cambridgeIndex = pronunciations.findIndex(
      (reading) =>
        !/[(), /-]/u.test(reading) &&
        matchesSyllabicConsonants(ipa, reading, accent),
    );
  }
  if (cambridgeIndex < 0)
    return { status: "pending", reason: "pronunciation-mismatch" };
  const normalized = pronunciations[cambridgeIndex];
  if (/[(), /-]/u.test(normalized))
    return { status: "pending", reason: "alternative-phonemes" };

  const parts = partsFromBoundaries(normalized, accent);
  if (!parts) {
    const { count } = markedStress(normalized, accent);
    return count === 1
      ? { status: "single", count: 1, cambridgeIndex }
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
    cambridgeIndex,
    ...(stress ? { stress } : {}),
    alignedBy: "longman",
  };
}

function usablePronunciation(ipa, accent) {
  const normalized = ipa
    ?.replace(/[·‧]/gu, ".")
    .replaceAll("(r)", accent === "uk" ? "" : "r")
    .match(/^[.ˈˌːˑ̬̩͜͡aeiouæɑɒɐɔʌəɚɝɜɪɛʊɨɵɞɯbdfɡghjklmnpɹrstvwzðθʃʒŋɫɾʔ]+$/u)?.[0];
  return accent === "uk"
    ? normalized?.replace(/([aeiouæɑɒɐɔʌəɜɪɛʊ][ːˑ]?)[rɹ]$/u, "$1")
    : normalized;
}

const variableVowelCount = /(?:aɪ|aʊ|ɔɪ|oʊ|əʊ|eɪ)[əɚ]/u;

function evidencedCount(ipa, accent, source) {
  if (variableVowelCount.test(ipa)) return;
  if (
    ["oxford", "longman"].includes(source) &&
    /[pbtdkɡfvθðszʃʒ][lmn][sz]?$/u.test(phones(ipa, accent))
  )
    return;
  return markedStress(ipa, accent).count || undefined;
}

function supplementalSyllablesFor({
  word,
  accent,
  reading,
  pronunciations,
  spellings,
  counts,
  referenceSpelling,
}) {
  const selected = usablePronunciation(reading?.ipa, accent);
  // If the card specifies a different or ambiguous reading, keep its accent
  // unresolved rather than attaching a split to another pronunciation.
  if (reading?.ipa && !selected) return;
  if (selected && variableVowelCount.test(selected) && counts.length !== 1)
    return;

  const selectedSource = reading?.source?.dictionary;
  const key = selected && pronunciationKey(selected, accent);
  const profiles = pronunciations.flatMap(({ ipa, source, sameAccent }) => {
    const value = usablePronunciation(ipa, accent);
    if (!value) return [];
    const matches = selected
      ? pronunciationKey(value, accent) === key ||
        (["oxford", "longman"].includes(selectedSource) &&
          matchesSyllabicConsonants(selected, value, accent))
      : sameAccent;
    if (!matches) return [];
    return [{ value, source, parts: partsFromBoundaries(value, accent) }];
  });
  const ownParts = selected && partsFromBoundaries(selected, accent);
  if (ownParts)
    profiles.push({ value: selected, source: reading.source, parts: ownParts });

  const sizes = new Set(
    profiles.flatMap(({ value, source, parts }) => {
      const count =
        parts?.length ?? evidencedCount(value, accent, source.dictionary);
      return count === undefined ? [] : [count];
    }),
  );
  const selectedCount =
    selected && evidencedCount(selected, accent, selectedSource);
  if (selectedCount) sizes.add(selectedCount);
  if (!selectedCount) for (const count of counts) sizes.add(count);
  if (sizes.size !== 1) return;
  const [count] = sizes;
  if (count < 2) return;

  const aligned = new Map();
  for (const { parts, source } of profiles) {
    if (parts?.length !== count) continue;
    for (const breaks of spellingBreaks(
      word.toLowerCase(),
      parts.map((part) => phones(part, accent)),
    )) {
      const spellingKey = JSON.stringify(breaks);
      if (!aligned.has(spellingKey))
        aligned.set(spellingKey, {
          breaks,
          source,
          stress: stressFromParts(parts),
        });
    }
  }
  const written = new Map();
  for (const { breaks, source } of spellings) {
    if (breaks.length !== count - 1) continue;
    const spellingKey = JSON.stringify(breaks);
    if (!written.has(spellingKey))
      written.set(spellingKey, { breaks, spellingSource: source });
  }
  const supported = [...written.keys()].filter((candidate) =>
    aligned.has(candidate),
  );
  if (supported.length === 1)
    return { status: "split", count, ...written.get(supported[0]) };
  if (written.size === 1)
    return { status: "split", count, ...written.values().next().value };
  if (!written.size && aligned.size === 1) {
    const { breaks, source, stress } = aligned.values().next().value;
    return {
      status: "split",
      count,
      breaks,
      source,
      ...(selected ? { ipa: reading.ipa, stress } : {}),
    };
  }
  if (referenceSpelling?.breaks.length === count - 1) {
    const { breaks, source } = referenceSpelling;
    const spellingKey = JSON.stringify(breaks);
    if (
      (!aligned.size || aligned.has(spellingKey)) &&
      (!written.size || written.has(spellingKey))
    )
      return { status: "split", count, breaks, spellingSource: source };
  }
}

if (require.main === module) {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const match = process.argv.includes("--supplement")
    ? supplementalSyllablesFor
    : syllablesFor;
  input.on("line", (line) => {
    const requests = JSON.parse(line);
    process.stdout.write(JSON.stringify(requests.map(match)) + "\n");
  });
}

module.exports = { syllablesFor, supplementalSyllablesFor };
