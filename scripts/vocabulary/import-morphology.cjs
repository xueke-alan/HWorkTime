"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const vm = require("node:vm");
const { createGunzip } = require("node:zlib");
const review = require("./morphology-review.json");
const morphyNet = require("./morphynet.cjs");
const morphyNetReview = require("./morphynet-review.json");

const root = path.resolve(__dirname, "../..");
const snapshot = {
  project: "English Wiktionary / Kaikki",
  url: "https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz",
  wiktionaryDump: "2026-10-01",
  modified: "Fri, 30 Oct 2026 23:09:26 GMT",
  etag: '"6ae523a6-1fd7099b"',
  sha256: "ce2b80e5ad1132f14cedd2f531a606e1f0c6aeab422d50515e88db13a16a59a7",
  license: "CC-BY-SA-4.0",
  attribution: "Wiktionary contributors; extracted by Wiktextract / Kaikki.org",
  entryURL: "https://en.wiktionary.org/wiki/",
};
const catalogPath = path.join(root, "assets/data/vocabulary/catalog.js");
const outputPath = path.join(root, "assets/data/vocabulary/morphology.js");
const singleWord = (entry) => entry.kind !== "phrase" && !/\s/.test(entry.word);
const asGloss = ([en, zh]) => ({ en, ...(zh ? { zh } : {}) });
const primaryEnglish =
  /"word":\s*"([-a-z']+)"\s*,\s*"lang":\s*"English"\s*,\s*"lang_code":\s*"en"/g;
const uncertain =
  /\b(?:perhaps|possibly|potentially|probably|probable|uncertain|speculative|apparently|unrelated|folk etymology|not derived|not from)\b/i;
const excludedSenseTags =
  /^(?:archaic|obsolete|rare|dated|dialectal|nonstandard|misspelling|form-of|alt-of)$/;
const constructionTemplate =
  /^(?:af|affix|com|compound|pre|prefix|suf|suffix|surf|surface analysis|confix)$/;
function canonicalAffixRef(word, ref) {
  if (word === "-er" && ref === "agent suffix") return "agent noun";
  if (word === "-ly" && ref === "adverb") return "adverbial";
  return ref;
}

function readCatalog() {
  const WorkTimeApp = { data: {} };
  vm.runInNewContext(fs.readFileSync(catalogPath, "utf8"), { WorkTimeApp });
  return WorkTimeApp.data.vocabularyCatalog.entries;
}

function shortGloss(value, limit = 105) {
  const text = value?.trim().replace(/[.!;]+$/, "");
  return text && text.length <= limit && !/[<>\[\]\r\n]/.test(text)
    ? text
    : undefined;
}

function readPart(value, kind, ref, gloss, alternate) {
  const match = /^(-?[a-z]+(?:-[a-z]+)*-?)((?:<[^<>]+>)*)$/i.exec(value);
  if (!match) return;
  const [, token, modifiers] = match;
  const details = new Map(
    [...modifiers.matchAll(/<([^:>]+):([^>]+)>/g)].map(([, key, info]) => [
      key,
      info,
    ]),
  );
  if (
    modifiers &&
    [...details.keys()].some(
      (key) => !["id", "t", "gloss", "alt", "pos"].includes(key),
    )
  )
    return;
  if (token.startsWith("-") && token.endsWith("-")) return;
  const lemma = token.replace(/^-|-$/g, "");
  const text = (alternate || details.get("alt") || lemma).replace(/^-|-$/g, "");
  if (!/^[a-z]+(?:-[a-z]+)*$/i.test(text)) return;
  kind ||= token.endsWith("-")
    ? "prefix"
    : token.startsWith("-")
      ? "suffix"
      : "root";
  return {
    text,
    lemma,
    kind,
    ref: canonicalAffixRef(
      kind === "suffix" ? `-${lemma}` : lemma,
      ref || details.get("id"),
    ),
    gloss: shortGloss(gloss || details.get("t") || details.get("gloss")),
  };
}

function writtenParts(word, parts) {
  const spellings = (pieces) => {
    const pattern = pieces.map(({ text }) => text).join("-?");
    return new RegExp(`^${pattern}$`, "i").test(word);
  };
  if (spellings(parts)) return parts;
  const candidates = [];
  for (let index = 1; index < parts.length; index++) {
    const base = parts[index - 1];
    const ending = parts[index];
    if (base.kind !== "root" || ending.kind !== "suffix") continue;
    const changed = new Set();
    if (
      /[bcdfghjklmnpqrstvwxyz]y$/i.test(base.text) &&
      !/^i/i.test(ending.text)
    ) {
      changed.add(base.text.slice(0, -1) + "i");
    }
    if (/^[aeiou]/i.test(ending.text)) {
      if (/[^e]e$/i.test(base.text)) changed.add(base.text.slice(0, -1));
      if (/[aeiou][bdgklmnprst]$/i.test(base.text))
        changed.add(base.text + base.text.at(-1));
    }
    for (const text of changed) {
      const candidate = parts.map((part, offset) =>
        offset === index - 1 ? { ...part, text } : part,
      );
      if (spellings(candidate)) candidates.push(candidate);
    }
  }
  return candidates.length === 1 ? candidates[0] : undefined;
}

function templateParts(entry, template) {
  const { name, args, expansion } = template;
  if (args[1] !== "en") return [];
  const positional = Object.keys(args)
    .filter((key) => /^[2-9]$/.test(key))
    .map(Number);
  const max = Math.max(...positional);
  const read = (start, end, kindAt) => {
    const parts = [];
    for (let position = start; position <= end; position++) {
      const argument = args[position];
      const index = position - start + 1;
      if (!argument) return;
      const part = readPart(
        argument,
        kindAt(index, position === end),
        args[`id${index}`],
        args[`t${index}`] || args[`gloss${index}`],
        args[`alt${index}`],
      );
      if (!part) return;
      parts.push(part);
    }
    if (parts.length < 2 || !parts.some(({ kind }) => kind === "root")) return;
    const written = writtenParts(entry.word, parts);
    return written && { parts: written, template: name };
  };
  if (name === "ety" || name === "etymon") {
    return positional.flatMap((position) => {
      const argument = args[position];
      const direct =
        position === 2 && /^:(?:af|affix|com|compound)$/.test(argument);
      const surface = /^:(?:af|affix)<surf>$/.test(argument);
      const equivalent = /^:(?:afeq|comeq)$/.test(argument);
      if (!direct && !surface && !equivalent) return [];
      const end = positional.find(
        (next) => next > position && args[next].startsWith(":"),
      );
      return read(position + 1, end ? end - 1 : max, () => undefined) || [];
    });
  }
  if (
    !constructionTemplate.test(name) ||
    !expansion ||
    !entry.etymology_text?.includes(expansion)
  )
    return [];
  return (
    read(2, max, (index, last) => {
      if (/^(?:pre|prefix)$/.test(name) && !last) return "prefix";
      if (/^(?:suf|suffix)$/.test(name) && index > 1) return "suffix";
      if (name === "confix")
        return index === 1 ? "prefix" : last ? "suffix" : undefined;
    }) || []
  );
}

function assertedConstruction(text, { name, expansion }) {
  if (
    !constructionTemplate.test(name) ||
    !expansion ||
    /\bfolk etymology\b/i.test(text)
  )
    return false;
  return text.split(/(?<=[.!?])\s+|\n+/).some((sentence) => {
    const start = sentence.indexOf(expansion);
    return (
      start >= 0 &&
      !uncertain.test(sentence) &&
      !/\b(?:compare|may (?:be|have)|might|could|proposed|suggested|disputed|questionable|incorrect|hypothesis|alternative)\b/i.test(
        sentence,
      ) &&
      /\b(?:from|equivalent to|by surface analysis,?)\s*$/i.test(
        sentence.slice(0, start),
      )
    );
  });
}

function lexRecord(entry, analyze) {
  if (
    ["name", "proper-noun", "symbol", "character", "abbrev"].includes(entry.pos)
  )
    return;
  const senses = (entry.senses || []).filter(
    ({ tags = [] }) => !tags.some((tag) => excludedSenseTags.test(tag)),
  );
  if (!senses.length) return;
  const templates = entry.etymology_templates || [];
  const labels = new Set(
    [
      ...templates
        .filter(({ name }) => name === "ety" || name === "etymon")
        .map(({ args }) => args.id),
      ...senses.flatMap(({ senseid = [] }) =>
        senseid.map((id) => id.replace(/^en:/, "")),
      ),
    ]
      .filter(Boolean)
      .map((ref) => canonicalAffixRef(entry.word, ref)),
  );
  const text = entry.etymology_text;
  const choices =
    analyze && text
      ? templates.flatMap((template) =>
          !uncertain.test(text) || assertedConstruction(text, template)
            ? templateParts(entry, template)
            : [],
        )
      : [];
  const gloss = shortGloss(senses[0].glosses?.[0]);
  return {
    etymology: entry.etymology_number || "1",
    pos: entry.pos,
    labels,
    gloss,
    ...(analyze && {
      text,
      glosses: [
        ...new Set(
          senses.flatMap(({ glosses = [] }) =>
            glosses
              .flatMap((gloss) => [
                shortGloss(gloss),
                shortGloss(gloss.split(/(?<=[.!?])\s+/, 1)[0], 130),
              ])
              .filter(Boolean),
          ),
        ),
      ],
    }),
    singleSense:
      !!gloss &&
      senses.every((sense) => shortGloss(sense.glosses?.[0]) === gloss),
    choices,
  };
}

async function scan(file, wanted, analyze, sha) {
  const found = new Map();
  const source = fs.createReadStream(file);
  const input = source.pipe(createGunzip());
  source.on("error", (error) => input.destroy(error));
  if (sha) input.on("data", (bytes) => sha.update(bytes));
  for await (const line of readline.createInterface({
    input,
    crlfDelay: Infinity,
  })) {
    if (
      ![...line.matchAll(primaryEnglish)].some(([, word]) => wanted.has(word))
    )
      continue;
    const entry = JSON.parse(line);
    if (entry.lang_code !== "en" || !wanted.has(entry.word)) continue;
    const record = lexRecord(entry, analyze);
    if (record) {
      if (!found.has(entry.word)) found.set(entry.word, []);
      found.get(entry.word).push(record);
    }
  }
  return found;
}

const readingPos = /^(noun|verb|adj|adv)$/;
const posLabels = {
  noun: "n",
  verb: "v|vt|vi",
  adj: "a|adj",
  adv: "ad|adv",
  prep: "prep",
  pron: "pron",
  conj: "conj",
  intj: "int|interj",
  num: "num",
  article: "art",
};

function cardPositions(entry, ignoreTechnical = false) {
  const explicit = entry.id.includes(":") ? entry.id.split(":").at(-1) : "";
  if (explicit) return new Set(readingPos.test(explicit) ? [explicit] : []);
  return new Set(
    entry.zh
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && (!ignoreTechnical || !/^\[[^\]]+\]/.test(line)))
      .map((line) =>
        Object.keys(posLabels).find((pos) =>
          new RegExp(
            `^(?:${posLabels[pos]})\\.(?:\\s+|(?=\\p{Script=Han}))`,
            "u",
          ).test(line),
        ),
      ),
  );
}

function chineseGloss(entry, record) {
  const labels = posLabels[record.pos];
  if (!entry || !record.singleSense || !labels) return;
  const marker = new RegExp(`^(?:${labels})\\.\\s*`);
  const line = entry.zh.split("\n").find((text) => marker.test(text));
  const zh = line
    ?.replace(marker, "")
    .split(/[,，;；。]/, 1)[0]
    .trim();
  if (zh && zh.length <= 28 && /^\p{Script=Han}[\p{Script=Han}…]+$/u.test(zh))
    return zh;
}

function select(entry, records, reviewed = {}) {
  const { etymology: reviewedEtymology, construction } = reviewed;
  const explicit = entry.id.includes(":") ? entry.id.split(":").at(-1) : "";
  if (explicit && !readingPos.test(explicit)) return;
  const matching = records.filter(
    ({ pos, etymology }) =>
      (!explicit || pos === explicit) &&
      (!reviewedEtymology || etymology === reviewedEtymology),
  );
  if (construction) {
    const selected = matching.map((record) => ({
      ...record,
      choices: record.choices.filter(
        ({ parts }) =>
          parts.length === construction.length &&
          construction.every(([lemma, kind, ref], index) => {
            const part = parts[index];
            return (
              part.lemma === lemma &&
              part.kind === kind &&
              (!ref || part.ref === ref)
            );
          }),
      ),
    }));
    return agreeOnConstruction(entry, selected);
  }
  const result = agreeOnConstruction(entry, matching);
  if (result || explicit || reviewedEtymology) return result;

  // A part-of-speech fallback needs an explicit label on every definition line.
  const positions = cardPositions(entry);
  if (
    !positions.size ||
    positions.has(undefined) ||
    [...positions].some((pos) => !records.some((record) => record.pos === pos))
  )
    return;
  const supported = matching.filter(({ pos }) => positions.has(pos));
  if (supported.length < matching.length)
    return agreeOnConstruction(entry, supported);
}

function agreeOnConstruction(entry, matching) {
  const groups = Object.groupBy(matching, ({ etymology }) => etymology);
  const candidates = [];
  for (const group of Object.values(groups)) {
    const choices = group.flatMap((record) => record.choices);
    const layouts = new Set(
      choices.map(({ parts }) =>
        JSON.stringify(
          parts.map(({ text, kind, lemma }) => [text, kind, lemma]),
        ),
      ),
    );
    if (layouts.size !== 1) return;
    candidates.push(...choices);
  }
  if (!candidates.length) return;
  const variants = new Set(
    candidates.map(({ parts }) =>
      JSON.stringify(parts.map(({ text, kind, lemma }) => [text, kind, lemma])),
    ),
  );
  if (variants.size !== 1) return;
  const parts = candidates[0].parts.map((part, index) => {
    const variants = candidates.map((candidate) => candidate.parts[index]);
    const refs = [...new Set(variants.map(({ ref }) => ref).filter(Boolean))];
    if (refs.length > 1) return;
    return {
      ...part,
      ref: refs[0],
      gloss: variants.find(({ gloss }) => gloss)?.gloss,
    };
  });
  if (parts.some((part) => !part)) return;
  const preferred = Object.keys(posLabels).find((pos) =>
    new RegExp(`^(?:${posLabels[pos]})\\.`).test(entry.zh),
  );
  const chosen =
    matching.find(({ pos, gloss }) => pos === preferred && gloss) ||
    matching.find(({ gloss }) => gloss);
  // An ECDICT gloss can be reused when the Wiktionary reading has a single modern meaning.
  const zh =
    chosen && Object.keys(groups).length === 1
      ? chineseGloss(entry, chosen)
      : undefined;
  return {
    parts,
    meaning: chosen && { en: chosen.gloss, ...(zh ? { zh } : {}) },
    evidence: {
      templates: [
        ...new Set(candidates.map(({ template }) => template)),
      ].sort(),
      etymologies: Object.keys(groups),
    },
  };
}

function lookupWord(part) {
  if (part.kind === "prefix") return part.lemma + "-";
  if (part.kind === "suffix") return "-" + part.lemma;
  return part.lemma;
}

function resolve(part, lexicon, bySpelling, forcedReference) {
  const word = lookupWord(part);
  const ref = canonicalAffixRef(word, forcedReference || part.ref);
  const records = (lexicon.get(word) || []).filter(
    (record) =>
      (part.kind === "root" || part.kind === record.pos) &&
      (!ref || record.labels.has(ref)),
  );
  const origins = new Set(records.map(({ etymology }) => etymology));
  const partKey =
    (part.kind === "prefix" ? "+" : part.kind === "suffix" ? "-" : "") +
    part.lemma;
  const reviewed =
    review.parts[`${partKey}#${ref}`] ||
    (!ref &&
      (origins.size === 1 || review.sharedRoots.includes(word)) &&
      review.parts[partKey]);
  const gloss = reviewed
    ? asGloss(reviewed)
    : part.gloss
      ? { en: part.gloss }
      : undefined;
  const family =
    part.kind === "root" &&
    (review.sharedRoots.includes(word) && !ref
      ? `${word}#shared`
      : origins.size === 1
        ? `${word}#${[...origins][0]}`
        : ref
          ? `${word}#id:${ref}`
          : undefined);
  const sourceGlosses = [
    ...new Set(records.map(({ gloss }) => gloss).filter(Boolean)),
  ];
  const lexical =
    sourceGlosses.length === 1 &&
    records.find(({ gloss }) => gloss === sourceGlosses[0]);
  const cards = bySpelling[word];
  const zh =
    lexical && records.length === 1 && cards?.length === 1
      ? chineseGloss(cards[0], lexical)
      : undefined;
  return {
    text: part.text,
    kind: part.kind,
    ...(part.lemma !== part.text ? { lemma: part.lemma } : {}),
    ...(gloss
      ? { gloss }
      : lexical
        ? { gloss: { en: lexical.gloss, ...(zh ? { zh } : {}) } }
        : {}),
    ...(family ? { family } : {}),
  };
}

function build(catalog, analyses, lexicon) {
  const entries = Object.create(null);
  const families = Object.create(null);
  const bySpelling = Object.groupBy(catalog, (entry) => entry.word);
  // The catalog is already ordered by frequency and then ID.
  for (const entry of catalog) {
    const reviewed = review.words[entry.id];
    const analysis = reviewed?.parts
      ? {
          parts: reviewed.parts.map(([text, kind]) => ({
            text,
            lemma: text,
            kind,
          })),
          evidence: {
            reviewed: true,
            ...(reviewed.sourceWord ? { word: reviewed.sourceWord } : {}),
          },
        }
      : analyses.get(entry.id);
    if (!analysis) continue;
    if (reviewed?.glosses) {
      assert.equal(
        reviewed.glosses.length,
        analysis.parts.length,
        `Reviewed component gloss count for ${entry.id}`,
      );
    }
    const parts = analysis.parts.map((part, index) => {
      const resolved = resolve(
        part,
        lexicon,
        bySpelling,
        reviewed?.refs?.[index],
      );
      const gloss = reviewed?.glosses?.[index] || part.glossary;
      return gloss ? { ...resolved, gloss: asGloss(gloss) } : resolved;
    });
    const roots = new Set();
    for (const [index, part] of parts.entries()) {
      if (!part.family) continue;
      roots.add(part.family);
      const family = (families[part.family] ||= {
        root: analysis.parts[index].lemma,
        words: [],
      });
      if (!family.words.includes(entry.id)) family.words.push(entry.id);
    }
    const meaning = reviewed?.meaning
      ? asGloss(reviewed.meaning)
      : analysis.meaning;
    entries[entry.id] = {
      parts: parts.map(({ family, ...part }) => part),
      ...(meaning ? { meaning } : {}),
      roots: [...roots],
      evidence: {
        ...analysis.evidence,
        ...(reviewed ? { reviewed: true } : {}),
      },
    };
  }
  const ranks = new Map(catalog.map(({ id }, index) => [id, index]));
  for (const [id, family] of Object.entries(families)) {
    const bases = bySpelling[family.root] || [];
    const base = bases.length === 1 ? bases[0] : undefined;
    const part = resolve(
      { text: family.root, lemma: family.root, kind: "root" },
      lexicon,
      bySpelling,
    );
    if (base && part.family === id) {
      if (!family.words.includes(base.id)) family.words.push(base.id);
      entries[base.id] ||= { parts: [], roots: [], evidence: { base: true } };
      if (!entries[base.id].parts.length) {
        const { family, ...rootPart } = part;
        entries[base.id].parts.push(rootPart);
      }
      if (!entries[base.id].roots.includes(id)) entries[base.id].roots.push(id);
    }
    family.words.sort((a, b) => ranks.get(a) - ranks.get(b));
  }
  return {
    source: {
      ...snapshot,
      morphyNet: morphyNet.source,
      ecdictSHA256: morphyNet.dictionarySHA,
    },
    entries,
    families,
  };
}

async function main(file, derivations, dictionaryFile, auditFile) {
  if (!file || !derivations || !dictionaryFile)
    throw Error(
      "Usage: node scripts/vocabulary/import-morphology.cjs <pinned Kaikki JSONL.gz> <pinned MorphyNet TSV> <pinned ECDICT CSV> [audit JSON]",
    );
  const catalog = readCatalog().filter(singleWord);
  const wanted = new Set(catalog.map(({ word }) => word.toLowerCase()));
  const rows = morphyNet.readRows(derivations, wanted);
  for (const derivation of rows.values()) {
    for (const { base, affix, kind } of derivation) {
      wanted.add(base);
      wanted.add(kind === "prefix" ? affix + "-" : "-" + affix);
    }
  }
  const dictionary = morphyNet.readDictionary(dictionaryFile, wanted);
  const sha = createHash("sha256");
  const byWord = await scan(file, wanted, true, sha);
  assert.equal(
    sha.digest("hex"),
    snapshot.sha256,
    "Kaikki decompressed snapshot SHA-256",
  );
  const analyses = new Map();
  const components = new Set();
  const audit = [];
  for (const entry of catalog) {
    const reviewed = review.words[entry.id];
    let structure = select(entry, byWord.get(entry.word) || [], reviewed);
    if (reviewed?.etymology || reviewed?.construction) {
      assert(structure, `Missing reviewed construction for ${entry.id}`);
    }
    const candidates = rows.get(entry.word.toLowerCase());
    if (!structure && !reviewed?.parts && candidates) {
      const candidate = morphyNet.compare(
        entry,
        candidates,
        byWord,
        (card) => cardPositions(card, true),
        writtenParts,
        dictionary,
        morphyNetReview[entry.id],
      );
      structure = candidate.analysis;
      audit.push({
        id: entry.id,
        word: entry.word,
        zh: entry.zh,
        result: structure?.evidence.morphyNet.method || "unresolved",
        ...(auditFile &&
          !structure && {
            etymologies: candidate.etymologies,
            candidates: candidate.candidates.map(
              ({ row, parts, matching, knownBase, knownAffix, proofs }) => ({
                ...row,
                parts,
                knownBase,
                knownAffix,
                meanings: matching.map(({ pos, etymology, text, glosses }) => ({
                  pos,
                  etymology,
                  text,
                  glosses,
                })),
                proofs: proofs.map(({ record, method }) => [
                  record.etymology,
                  method,
                ]),
              }),
            ),
          }),
      });
    }
    if (!structure) continue;
    analyses.set(entry.id, structure);
    structure.parts.forEach((part) => components.add(lookupWord(part)));
  }
  for (const { parts = [] } of Object.values(review.words)) {
    for (const [lemma, kind] of parts)
      components.add(lookupWord({ lemma, kind }));
  }
  const missing = new Set([...components].filter((word) => !byWord.has(word)));
  for (const [word, records] of await scan(file, missing, false))
    byWord.set(word, records);
  for (const id of Object.keys(morphyNetReview))
    assert.equal(
      analyses.get(id)?.evidence.morphyNet?.method,
      "reviewed",
      `Unused MorphyNet review for ${id}`,
    );
  const result = build(catalog, analyses, byWord);
  const lines = (values) =>
    Object.entries(values)
      .map(([id, value]) => `  ${JSON.stringify(id)}:${JSON.stringify(value)}`)
      .join(",\n");
  fs.writeFileSync(
    outputPath + ".tmp",
    `// Generated by scripts/vocabulary/import-morphology.cjs.\nWorkTimeApp.data.vocabularyMorphology={\nsource:${JSON.stringify(result.source)},\nentries:{\n${lines(result.entries)}\n},\nfamilies:{\n${lines(result.families)}\n}\n};\n`,
  );
  fs.renameSync(outputPath + ".tmp", outputPath);
  console.log(
    `Verified splits: ${Object.values(result.entries).filter(({ parts }) => parts.length > 1).length}/${catalog.length}. Root families: ${Object.keys(result.families).length}.`,
  );
  console.log(
    "MorphyNet candidates:",
    Object.fromEntries(
      Object.entries(Object.groupBy(audit, ({ result }) => result)).map(
        ([result, entries]) => [result, entries.length],
      ),
    ),
  );
  if (auditFile)
    fs.writeFileSync(auditFile, JSON.stringify(audit, null, 2) + "\n");
}

module.exports = {
  lexRecord,
  cardPositions,
  readCatalog,
  select,
  singleWord,
  templateParts,
  writtenParts,
};
if (require.main === module)
  main(...process.argv.slice(2)).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
