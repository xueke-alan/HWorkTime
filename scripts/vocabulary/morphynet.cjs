"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { parseCSV } = require("./source.cjs");

const source = {
  project: "MorphyNet",
  file: "eng/eng.derivational.v1.tsv",
  commit: "f6cecb96a8bda785542f1c620462f0f4ca45ba86",
  url: "https://github.com/kbatsuren/MorphyNet/blob/f6cecb96a8bda785542f1c620462f0f4ca45ba86/eng/eng.derivational.v1.tsv",
  sha256: "5920edacc1888b14464fc5cd96beea0a721221d56d1dc0e49de22f4c7c537c50",
  attribution: "Khuyagbaatar Batsuren, Gábor Bella, and Fausto Giunchiglia",
  license: "CC-BY-SA-3.0",
};
const dictionarySHA =
  "d1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc";
const positions = { N: "noun", V: "verb", J: "adj", R: "adv" };
const definitionPos = {
  n: "noun",
  v: "verb",
  vt: "verb",
  vi: "verb",
  a: "adj",
  adj: "adj",
  ad: "adv",
  adv: "adv",
};
const token = /^[a-z]+(?:-[a-z]+)*$/;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const uncertain =
  /\b(?:possibly|perhaps|probably|may|might|could|uncertain|compare|proposed|suggested|alternative|folk etymology|not (?:from|derived|related))\b/i;
const affixRefs = {
  "er:noun": "agent noun",
  "ly:adv": "adverbial",
  "ful:adj": "adjective",
};
const productiveSuffix = {
  adj: new Set([
    "able",
    "al",
    "ary",
    "ed",
    "ent",
    "ful",
    "ible",
    "ic",
    "ing",
    "ish",
    "ive",
    "less",
    "ly",
    "ous",
    "y",
  ]),
  adv: new Set(["ly"]),
  noun: new Set([
    "age",
    "ance",
    "ation",
    "ence",
    "er",
    "hood",
    "ing",
    "ion",
    "ism",
    "ist",
    "ity",
    "ment",
    "ness",
    "or",
    "ship",
    "ty",
  ]),
  verb: new Set(["ate", "en", "ify", "ise", "ize"]),
};
const derivativeGloss = {
  able: /\b(?:able|capable|suitable|fit|can)\b/i,
  al: /\b(?:relat(?:ing|ed)|pertain(?:ing|s)|of or|connected|regarding)\b/i,
  an: /\b(?:person|native|inhabitant|pertain(?:ing|s)|relat(?:ing|ed))\b/i,
  ance: /\b(?:act|action|condition|state|process|result|quality|instance)\b/i,
  ary: /\b(?:relat(?:ing|ed)|pertain(?:ing|s)|of or|connected)\b/i,
  ation: /\b(?:act|action|state|process|result|instance)\b/i,
  ed: /\b(?:having|possessing|with|provided|affected)\b/i,
  en: /\b(?:make|become|cause|render)\b/i,
  ence: /\b(?:act|action|condition|state|process|result|quality|instance)\b/i,
  ent: /\b(?:person|one|that|characterized|tending)\b/i,
  er: /\b(?:person|one|someone|somebody|thing|device|machine|tool|instrument)\b/i,
  ful: /\b(?:full|having|providing|characterized|causing|given)\b/i,
  hood: /\b(?:state|quality|condition|period|time|group)\b/i,
  ing: /\b(?:act|action|activity|process|practice|industry|occupation|engaged)\b/i,
  ian: /\b(?:person|native|inhabitant|pertain(?:ing|s)|relat(?:ing|ed))\b/i,
  ible: /\b(?:able|capable|suitable|fit|can)\b/i,
  ic: /\b(?:relat(?:ing|ed)|pertain(?:ing|s)|of or|connected)\b/i,
  ify: /\b(?:make|become|cause|render)\b/i,
  ion: /\b(?:act|action|condition|state|process|result|instance)\b/i,
  ish: /\b(?:like|rather|somewhat|resembling|characteristic)\b/i,
  ism: /\b(?:belief|practice|condition|doctrine|system|ideology|state|quality)\b/i,
  ist: /\b(?:person|one|someone|practitioner|specialist|student|expert|supporter)\b/i,
  ity: /\b(?:state|quality|condition|degree|property|instance)\b/i,
  ive: /\b(?:tending|disposed|able|having|causing|intended|serving|characterized)\b/i,
  ize: /\b(?:make|become|cause|render|apply|subject|convert)\b/i,
  less: /\b(?:without|lack(?:ing|s)|devoid|absen[ct]|no)\b/i,
  ly: /\b(?:manner|way|fashion)\b/i,
  ment: /\b(?:act|action|condition|state|process|result|instance)\b/i,
  ness: /\b(?:state|quality|condition|degree|property|instance)\b/i,
  or: /\b(?:person|one|someone|somebody|thing|device|machine)\b/i,
  ous: /\b(?:having|possessing|full|containing|characterized|causing)\b/i,
  ship: /\b(?:state|quality|condition|office|position|relationship|status)\b/i,
};
const prefixGloss = {
  anti: /\b(?:against|opposed|opposition)\b/i,
  co: /\b(?:joint(?:ly)?|together|with|share[ds]?)\b/i,
  de: /\b(?:remov(?:e|al)|revers(?:e|al)|undo)\b/i,
  dis: /\b(?:not|remov(?:e|al)|revers(?:e|al)|undo|opposite)\b/i,
  ex: /\b(?:former|previous)\b/i,
  mis: /\b(?:wrong(?:ly)?|incorrect(?:ly)?|bad(?:ly)?|mistaken(?:ly)?)\b/i,
  non: /\b(?:not|without|opposite|lack(?:ing|s)?)\b/i,
  out: /\b(?:more|better|surpass|exceed)\b/i,
  over: /\b(?:too|excess(?:ive|ively)?|overly|above|across)\b/i,
  post: /\b(?:after|following)\b/i,
  pre: /\b(?:before|previous(?:ly)?|in advance|prior)\b/i,
  re: /\b(?:again|anew|back|repeat(?:ed|edly)?)\b/i,
  semi: /\b(?:half|part(?:ly|ial(?:ly)?)?)\b/i,
  un: /\b(?:not|without|opposite|remov(?:e|al)|revers(?:e|al)|undo)\b/i,
  under: /\b(?:too little|insufficient(?:ly)?|below|beneath|under)\b/i,
};

function readRows(file, wanted) {
  const bytes = fs.readFileSync(file);
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    source.sha256,
    "MorphyNet derivational snapshot SHA-256",
  );
  const rows = new Map();
  for (const line of bytes.toString("utf8").trimEnd().split(/\r?\n/)) {
    const [base, target, baseTag, targetTag, affix, kind] = line.split("\t");
    const word = target?.toLowerCase();
    if (!wanted.has(word)) continue;
    if (!rows.has(word)) rows.set(word, []);
    rows.get(word).push({
      base: base.toLowerCase(),
      affix: affix.toLowerCase(),
      kind,
      basePos: positions[baseTag],
      targetPos: positions[targetTag],
    });
  }
  return rows;
}

function readDictionary(file, wanted) {
  const bytes = fs.readFileSync(file);
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    dictionarySHA,
    "ECDICT snapshot SHA-256",
  );
  const [header, ...rows] = parseCSV(bytes.toString("utf8"));
  const word = header.indexOf("word");
  const definition = header.indexOf("definition");
  const translation = header.indexOf("translation");
  assert(word >= 0 && definition >= 0 && translation >= 0);
  return new Map(
    rows
      .filter((row) => wanted.has(row[word]))
      .map((row) => [
        row[word],
        {
          zh: (row[translation] || "").replace(/\\n/g, "\n"),
          definitions: (row[definition] || "")
            .split(/\\n|\r?\n/)
            .filter(Boolean),
        },
      ]),
  );
}

function candidateParts(word, row, align, writtenRoot) {
  const { base, affix, kind, targetPos } = row;
  if (
    !token.test(base) ||
    !token.test(affix) ||
    !["prefix", "suffix"].includes(kind)
  )
    return;
  const root = { text: writtenRoot || base, lemma: base, kind: "root" };
  const piece = {
    text: affix,
    lemma: affix,
    kind,
    ref: kind === "suffix" ? affixRefs[`${affix}:${targetPos}`] : undefined,
  };
  const ordered = (root) => (kind === "prefix" ? [piece, root] : [root, piece]);
  const parts = align(word, ordered(root));
  if (parts || writtenRoot || kind !== "suffix") return parts;
  // Regular written stem changes before these suffixes.
  const stem =
    affix === "ly" && /[^aeiou]le$/.test(base)
      ? base.slice(0, -2)
      : affix === "ity" && /ble$/.test(base)
        ? base.slice(0, -2) + "il"
        : affix === "ty" && /ble$/.test(base)
          ? base.slice(0, -2) + "ili"
          : ["ance", "ence", "ancy", "ency"].includes(affix) &&
              /[ae]nt$/.test(base)
            ? base.slice(0, -3)
            : ["y", "th", "ment"].includes(affix) && /[^e]e$/.test(base)
              ? base.slice(0, -1)
              : undefined;
  if (stem) return align(word, ordered({ ...root, text: stem }));
}

function explicitText(text, row, parts) {
  const { base, affix, kind } = row;
  const root = parts.find(({ kind }) => kind === "root");
  const omitted =
    base.startsWith(root.text) && root.text !== base
      ? `|${escape(root.text)}\\(${escape(base.slice(root.text.length))}\\)`
      : "";
  const stem = `(?:${escape(base)}${omitted})`;
  const piece =
    kind === "suffix"
      ? `(?:\\([a-z -]+\\)\\s*)?-${escape(affix)}`
      : `${escape(affix)}-`;
  const equation =
    kind === "suffix"
      ? `${stem}\\s*\\+\\s*${piece}`
      : `${piece}\\s*\\+\\s*${stem}`;
  const statement = new RegExp(
    `(?:^|\\b(?:from|equivalent to|by surface analysis,?|formed (?:as|from)))\\s*${equation}(?![\\p{L}'-])`,
    "iu",
  );
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .some(
      (sentence) =>
        !uncertain.test(sentence) && statement.test(sentence.trim()),
    );
}

function glossMatches(gloss, row) {
  const { base, affix, kind, targetPos } = row;
  const relation =
    kind === "suffix" ? derivativeGloss[affix] : prefixGloss[affix];
  if (!relation?.test(gloss) || (affix === "ly" && targetPos !== "adv"))
    return false;
  if (kind === "prefix" && affix === base) return false;
  const stems = [`${escape(base)}(?:s|es|ed|ing)?`];
  if (base.length > 3 && base.endsWith("e"))
    stems.push(`${escape(base.slice(0, -1))}(?:ed|ing)`);
  if (base.length > 3 && /[^aeiou]y$/.test(base))
    stems.push(`${escape(base.slice(0, -1))}(?:ies|ied)`);
  if (base.length > 2 && /[aeiou][bdgklmnprst]$/.test(base))
    stems.push(`${escape(base + base.at(-1))}(?:ed|ing)`);
  return new RegExp(`\\b(?:${stems.join("|")})\\b`, "i").test(gloss);
}

function senseProof(row, parts, record) {
  const compatible = record.choices.find(
    ({ parts: other }) =>
      other.length === parts.length &&
      parts.every(
        ({ lemma, kind }, index) =>
          lemma === other[index].lemma && kind === other[index].kind,
      ),
  );
  if (compatible)
    return { method: "wiktionary-template", parts: compatible.parts };
  if (explicitText(record.text || "", row, parts))
    return { method: "wiktionary-statement" };
  const gloss = record.glosses?.find((gloss) => glossMatches(gloss, row));
  // A modern gloss is useful corroboration when the etymology does not
  // positively supply a different analysis or mark this one as speculative.
  if (
    gloss &&
    !record.choices.length &&
    !/\b(?:speculative|folk etymology|unknown origin|uncertain origin)\b/i.test(
      record.text || "",
    )
  )
    return { method: "wiktionary-definition", gloss };
}

function chineseTerms(text, pos) {
  return text
    .split("\n")
    .flatMap((line) => {
      const marker = /^\s*([a-z]+)\.\s*/i.exec(line);
      return marker && definitionPos[marker[1]] === pos
        ? line.slice(marker[0].length).split(/[，,；;、/。]/)
        : [];
    })
    .map((term) => term.trim().replace(/(?:的|地)$/, ""))
    .filter((term) => /^[\p{Script=Han}]{2,12}$/u.test(term));
}

function lexicalAnchor(entry, base, row) {
  if (!base) return;
  const targetTerms = chineseTerms(entry.zh, row.targetPos);
  const baseTerms = chineseTerms(base, row.basePos);
  return targetTerms.find((target) =>
    baseTerms.some(
      (stem) =>
        target === stem ||
        (stem.length >= 2 &&
          (target.startsWith(stem) || target.endsWith(stem)) &&
          target.length <= stem.length + 3),
    ),
  );
}

const functionWords = new Set(
  "a an and as at be being by do does for from had has have he her his in into is it its of on one or so that the their them they this those to us was were what when which who will with without you your".split(
    " ",
  ),
);
function keywords(text) {
  return new Set(
    text
      .toLowerCase()
      .match(/[a-z]+/g)
      ?.filter((word) => word.length >= 3 && !functionWords.has(word))
      .map((word) => word.replace(/(?:ing|ed|es|s)$/, ""))
      .filter((word) => word.length >= 3),
  );
}

function definitionMatch(gloss, definitions) {
  const words = keywords(gloss);
  return definitions.some((definition) => {
    const other = keywords(definition);
    const overlap = [...words].filter((word) => other.has(word)).length;
    return overlap >= 2 && overlap / Math.min(words.size, other.size) >= 0.75;
  });
}

function compare(
  entry,
  rows,
  lexicon,
  cardPositions,
  align,
  dictionary,
  reviewed,
) {
  const positions = cardPositions(entry);
  const records = (lexicon.get(entry.word) || []).filter(({ pos }) =>
    positions.has(pos),
  );
  const etymologies = new Set(records.map(({ etymology }) => etymology));
  const candidates = rows.map((row) => {
    const matching = records.filter(({ pos }) => pos === row.targetPos);
    const roots = lexicon.get(row.base) || [];
    const knownBase = roots.some(({ pos }) => pos === row.basePos);
    const affix = row.kind === "prefix" ? row.affix + "-" : "-" + row.affix;
    const knownAffix = lexicon.get(affix)?.some(({ pos }) => pos === row.kind);
    const parts = candidateParts(entry.word, row, align);
    const baseCard = dictionary.get(row.base);
    const targetCard = dictionary.get(entry.word);
    const anchor = lexicalAnchor(entry, baseCard?.zh, row);
    const definitions =
      targetCard?.zh === entry.zh ? targetCard.definitions : [];
    const proofs = parts
      ? matching.flatMap((record) => {
          const proof = senseProof(row, parts, record);
          const glosses = record.glosses || [];
          const aligned = glosses.find(
            (gloss) =>
              glossMatches(gloss, row) && definitionMatch(gloss, definitions),
          );
          // The catalog's Chinese definitions must corroborate the base, or its
          // corresponding English dictionary definition must corroborate the
          // specific Wiktionary gloss expressing that derivational relation.
          if (proof && (anchor || aligned))
            return [
              {
                record,
                ...proof,
                gloss: aligned || (record.singleSense && record.gloss),
                semantic: anchor ? "catalog-chinese" : "catalog-english",
              },
            ];
          if (
            anchor &&
            row.kind === "suffix" &&
            productiveSuffix[row.targetPos]?.has(row.affix) &&
            !record.choices.length
          )
            return [
              {
                record,
                gloss: aligned,
                method: "catalog-definition",
                semantic: "catalog-chinese",
              },
            ];
          return [];
        })
      : [];
    return { row, matching, roots, knownBase, knownAffix, parts, proofs };
  });
  const accepted = candidates.filter(
    ({ row, parts, proofs, knownBase, knownAffix }) =>
      parts &&
      proofs.length &&
      knownBase &&
      knownAffix &&
      positions.has(row.targetPos),
  );
  const layouts = new Set(
    accepted.map(({ row }) => JSON.stringify([row.base, row.affix, row.kind])),
  );
  let selected;
  let proof;
  if (reviewed) {
    const { base, affix, kind, pos, etymology, gloss, writtenRoot } = reviewed;
    selected = candidates.find(
      ({ row }) =>
        row.base === base &&
        row.affix === affix &&
        row.kind === kind &&
        row.targetPos === (reviewed.sourcePos || pos),
    );
    assert(selected, `Missing reviewed MorphyNet row for ${entry.id}`);
    const record = records.find(
      (record) =>
        record.pos === pos &&
        record.etymology === etymology &&
        record.glosses.includes(gloss),
    );
    assert(
      record &&
        ((selected.knownAffix && selected.roots.length) ||
          reviewed.parts?.every(([en, zh]) => en && zh)),
      `Missing reviewed Wiktionary evidence for ${entry.id}`,
    );
    selected.parts = candidateParts(
      entry.word,
      selected.row,
      align,
      writtenRoot,
    );
    assert(
      selected.parts,
      `Invalid reviewed MorphyNet spelling for ${entry.id}`,
    );
    proof = {
      ...senseProof(selected.row, selected.parts, record),
      record,
      method: "reviewed",
      gloss,
      semantic: "reviewed",
    };
  } else if (
    layouts.size === 1 &&
    etymologies.size === 1 &&
    [...positions].every((pos) => records.some((record) => record.pos === pos))
  ) {
    // Another spelling-compatible relation with the same card POS is a conflict.
    const usable = candidates.filter(
      ({ row, matching, parts }) =>
        parts &&
        matching.length &&
        !accepted.some(
          ({ row: same }) =>
            row.base === same.base &&
            row.affix === same.affix &&
            row.kind === same.kind,
        ),
    );
    if (!usable.length) {
      selected = accepted[0];
      proof = selected.proofs[0];
    }
  }
  if (!selected) return { candidates, etymologies: [...etymologies] };

  const { row } = selected;
  const { record, method, semantic } = proof;
  const parts = (proof.parts || selected.parts).map((part, index) => {
    const glossary = reviewed?.parts?.[index];
    return glossary ? { ...part, glossary } : part;
  });
  const gloss = reviewed?.meaning || proof.gloss;
  return {
    analysis: {
      parts,
      meaning: gloss && { en: gloss, ...(reviewed?.zh && { zh: reviewed.zh }) },
      evidence: {
        morphyNet: { ...row, verifiedPos: record.pos, method, semantic },
        etymologies: [record.etymology],
      },
    },
  };
}

module.exports = { compare, dictionarySHA, readDictionary, readRows, source };
