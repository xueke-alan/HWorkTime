"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash, webcrypto } = require("node:crypto");
const vm = require("node:vm");
const acorn = require("acorn");
const {
  syllablesFor,
} = require("../../vocabulary/local-dictionary-syllables.cjs");

const root = path.resolve(__dirname, "../../..");
const output = path.resolve(
  process.argv[2] || path.join(root, "OutResource/HWorkTime-LocalDictionary"),
);
const catalogPath = path.resolve(
  process.argv[3] || path.join(root, "assets/data/vocabulary/catalog.js"),
);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const source = fs.readFileSync(
  path.join(root, "assets/js/services/vocabulary-local-dictionary.js"),
  "utf8",
);

function storage() {
  let binding;
  return {
    open() {
      const request = {
        result: {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get() {
                    queueMicrotask(() => tx.oncomplete());
                    return { result: binding };
                  },
                  put(handle) {
                    binding = handle;
                    queueMicrotask(() => tx.oncomplete());
                    return { result: true };
                  },
                };
              },
            };
            return tx;
          },
        },
      };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
}

async function verifyRuntime() {
  const id = "dog";
  const shard = hash(id).slice(0, 2);
  const audio = Buffer.from([255, 251, 144, 196, 0]);
  const reference = { offset: 0, size: audio.length, sha256: hash(audio) };
  const record = {
    id,
    word: id,
    meaning: "狗",
    readings: { uk: { audio: reference } },
  };
  const files = new Map([
    ["audio.bin", new File([audio], "audio.bin")],
    [
      shard + ".json",
      new File([JSON.stringify({ [id]: record })], shard + ".json"),
    ],
  ]);
  const generation = "f".repeat(64);
  const description = {
    format: 2,
    eligible: { meaning: [id], uk: [id], us: [] },
    generation,
    cards: 1,
    audioBytes: audio.length,
    checksums: { [shard]: hash(JSON.stringify({ [id]: record })) },
  };
  let granted = true;
  const dir = {
    async queryPermission() {
      return granted ? "granted" : "denied";
    },
    async getDirectoryHandle(name) {
      assert.equal(name, generation);
      return subdirectory;
    },
    async getFileHandle(name) {
      assert.equal(name, "manifest.json");
      return {
        getFile: async () => new File([JSON.stringify(description)], name),
      };
    },
  };
  const subdirectory = {
    async getFileHandle(name) {
      if (!files.has(name)) throw Error("File missing");
      return { getFile: async () => files.get(name) };
    },
  };
  const database = storage();
  function newRuntime() {
    const context = vm.createContext({
      WorkTimeApp: { services: {} },
      window: { showDirectoryPicker: async () => dir },
      indexedDB: database,
      crypto: webcrypto,
      TextEncoder,
      TextDecoder,
      URL,
      Audio: class {
        addEventListener() {}
        pause() {}
        async play() {}
      },
    });
    vm.runInContext(source, context);
    return context.WorkTimeApp.services.vocabularyLocalDictionary;
  }
  let service = newRuntime();
  assert.equal(await service.read(record), null);
  description.format = 1;
  await service.bind();
  assert.equal(service.available, false);
  assert.equal(await service.read(record), null);
  description.format = 2;
  await service.bind();
  assert.equal(service.has(id, "meaning"), true);
  assert.equal(service.has(id, "uk"), true);
  assert.equal(service.has(id, "us"), false);
  let local = await service.read(record);
  assert.equal(local.id, id);
  assert.equal((await service.clip(local, reference)).type, "audio/mpeg");
  assert.equal((await service.read({ ...record, kind: "phrase" })).id, id);
  assert.equal(
    await service.play(() => service.clip(local, reference)),
    "played",
  );
  assert.equal(await service.read({ ...record, word: "different" }), null);
  files.set("audio.bin", new File([Buffer.alloc(audio.length)], "audio.bin"));
  assert.equal(await service.clip(local, reference), null);
  assert.equal(
    await service.play(() => service.clip(local, reference)),
    "unavailable",
  );
  service = newRuntime();
  const shardName = shard + ".json";
  const shardFile = files.get(shardName);
  files.delete(shardName);
  assert.equal(await service.read(record), null);
  files.set(shardName, shardFile);
  local = await service.read(record);
  assert.equal(local?.id, id);
  granted = false;
  assert.equal(await service.read(record), null);
  assert.equal(service.reason, "localDictionaryFailed");
  granted = true;
  files.set(shardName, new File(["{}"], shardName));
  await service.bind();
  assert.equal(await service.read(record), null);
  assert.equal(
    await service.clip(local, { ...reference, size: audio.length + 1 }),
    null,
  );
}

async function verifyStudyQueue() {
  const source = fs.readFileSync(
    path.join(root, "assets/js/ui/vocabulary.js"),
    "utf8",
  );
  const ast = acorn.parse(source, { ecmaVersion: "latest" });
  const factory = ast.body.find(
    (node) =>
      node.type === "ExpressionStatement" &&
      node.expression.type === "AssignmentExpression",
  ).expression.right.callee;
  const entries = [
    { id: "uk-only" },
    { id: "us-only" },
    { id: "meaning-only" },
  ];
  const eligible = { uk: "uk-only", us: "us-only", meaning: "meaning-only" };
  let playback = "unavailable";
  let skipped = 0;
  const scope = vm.createContext({
    byBook: new Map([["daily", entries]]),
    data: {
      settings: { book: "daily", mode: "dictation", accent: "uk" },
      draft: { revealed: false },
    },
    localDictionary: {
      available: true,
      has: (id, field) => eligible[field] === id,
      play: async () => playback,
    },
    unavailableAudio: new Set(),
    unavailableMeaning: new Set(),
    current: entries[0],
    view: "study",
    disposed: false,
    audioReady: false,
    correction: null,
    visible: () => true,
    renderSplitView() {},
    content: { querySelector: () => null },
    nextCard() {
      skipped++;
    },
  });
  for (const node of factory.body.body) {
    if (["eligibleEntries", "play", "study"].includes(node.id?.name))
      vm.runInContext(source.slice(node.start, node.end), scope);
  }
  const queue = () => Array.from(scope.eligibleEntries(), (entry) => entry.id);
  assert.deepEqual(queue(), ["uk-only"]);
  await scope.play();
  assert.equal(skipped, 1);
  assert.deepEqual(queue(), []);
  assert.equal(scope.data.draft.revealed, false);
  scope.data.settings.accent = "us";
  scope.current = entries[1];
  assert.deepEqual(queue(), ["us-only"]);
  playback = "blocked";
  await scope.play();
  assert.equal(skipped, 1);
  assert.deepEqual(queue(), ["us-only"]);
  playback = "played";
  await scope.play();
  assert.equal(scope.audioReady, true);
  scope.data.settings.mode = "spelling";
  assert.deepEqual(queue(), ["meaning-only"]);
  scope.data.settings.mode = "recall";
  assert.deepEqual(queue(), ["meaning-only"]);

  const record = {
    meaning: "词典摘要",
    bookMeanings: { cet6: "六级释义", toefl: "托福释义\n第二行" },
    senses: [{ en: "a definition", zh: "完整词典义项" }],
  };
  let page;
  Object.assign(scope, {
    current: entries[2],
    viewedEntry: entries[2],
    viewedBook: "cet6",
    wordReturn: "book",
    revealAnimation: false,
    localFor: () => ({ value: record }),
    headerProps: () => ({ mode: "recall", revealed: true }),
    inputDraft: null,
    memoryHistory() {},
    reveal() {},
    grade() {},
    t: (key) => key,
    E: { day: () => "2026-12-01", preview: () => ({ gap: true }) },
    pageView: {
      study(props) {
        page = props;
      },
    },
  });
  scope.data.settings.book = "cet6";
  scope.study(false, {});
  assert.equal(page.meaning, record.bookMeanings.cet6);
  scope.data.settings.book = "toefl";
  scope.study(false, {});
  assert.equal(page.meaning, record.bookMeanings.toefl);
  assert.equal(page.details.local.senses, record.senses);

  scope.study(true, {});
  assert.equal(page.meaning, record.bookMeanings.cet6);
  scope.wordReturn = "books";
  scope.study(true, {});
  assert.equal(page.meaning, record.bookMeanings.toefl);
  scope.data.settings.book = "daily";
  scope.study(false, {});
  assert.equal(page.meaning, record.meaning);
  delete record.bookMeanings;
  scope.data.settings.book = "cet6";
  scope.study(false, {});
  assert.equal(page.meaning, record.meaning);
}

function verifyPack() {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(output, "manifest.json")),
  );
  assert.match(manifest.generation, /^[0-9a-f]{64}$/);
  const base = path.join(output, manifest.generation);
  const reportBytes = fs.readFileSync(path.join(base, "report.json"));
  assert.equal(hash(reportBytes), manifest.reportSha256);
  const report = JSON.parse(reportBytes);
  const context = vm.createContext({ WorkTimeApp: { data: {} } });
  vm.runInContext(fs.readFileSync(catalogPath, "utf8"), context);
  const entries = context.WorkTimeApp.data.vocabularyCatalog.entries;
  assert.equal(manifest.format, 2);
  assert.equal(manifest.cards, entries.length);
  for (const entry of entries)
    assert.equal(
      Object.keys(entry).sort().join(","),
      "books,id,kind,rank,word",
    );
  const candidates = new Map(entries.map((word) => [word.id, word]));
  const expected = Object.fromEntries(
    ["meaning", "uk", "us"].map((key) => [
      key,
      new Set(manifest.eligible[key]),
    ]),
  );
  const dictionary = new Set(Object.keys(manifest.sources));
  const audits = new Map(report.cards.map((row) => [row.id, row.fields]));
  const audited = new Set(audits.keys());
  assert.equal(audited.size, candidates.size);
  assert.equal(report.cards.length, candidates.size);
  const local = new Map();
  for (const [shard, checksum] of Object.entries(manifest.checksums)) {
    const data = fs.readFileSync(path.join(base, shard + ".json"));
    assert.equal(hash(data), checksum);
    for (const [id, record] of Object.entries(JSON.parse(data))) {
      assert(candidates.has(id) && !local.has(id) && audited.has(id));
      assert.equal(record.id, id);
      assert.equal(record.word, candidates.get(id).word);
      for (const [book, meaning] of Object.entries(record.bookMeanings ?? {})) {
        assert(
          candidates.get(id).books.includes(book),
          `${id} belongs to ${book}`,
        );
        assert.equal(typeof meaning, "string");
        assert(meaning.trim());
      }
      assert.equal(hash(id).slice(0, 2), shard);
      assert.equal(expected.meaning.has(id), !!record.meaning);
      for (const accent of ["uk", "us"])
        assert.equal(
          expected[accent].has(id),
          !!record.readings[accent]?.audio,
        );
      assert(!record.affixGlosses && !record.speech && !record.mnemonic);
      assert(!Object.values(audits.get(id)).includes("retained"));
      if (record.senses) {
        assert(record.meaning);
        for (const sense of record.senses) {
          assert(
            sense.en &&
              sense.zh &&
              sense.source.entry &&
              dictionary.has(sense.source.dictionary),
          );
          for (const example of sense.examples)
            assert(
              example.en &&
                example.zh &&
                example.source.entry &&
                dictionary.has(example.source.dictionary),
            );
        }
      }
      for (const reading of Object.values(record.readings)) {
        assert(reading.ipa);
        assert(
          reading.source.entry && dictionary.has(reading.source.dictionary),
        );
        if (reading.syllables) {
          assert.equal(reading.syllables.ipa, reading.ipa);
          assert.equal(reading.syllables.source.dictionary, "cambridge");
          if (reading.syllables.status === "split") {
            const { breaks, count, stress } = reading.syllables;
            assert.equal(breaks.length, count - 1);
            assert.equal(
              reading.syllables.spellingSource.dictionary,
              "longman",
            );
            assert(
              breaks.every(
                (offset, index) =>
                  offset > (breaks[index - 1] || 0) &&
                  offset < record.word.length,
              ),
            );
            if (stress) assert(stress.primary >= 0 && stress.primary < count);
          }
        }
      }
      local.set(id, record);
    }
  }
  assert.equal(local.size, manifest.cards);
  assert.equal(
    fs.statSync(path.join(base, "audio.bin")).size,
    manifest.audioBytes,
  );
  const noun = local.get("record:noun");
  const verb = local.get("record:verb");
  assert(noun.senses?.every((sense) => sense.pos === "noun"));
  assert(verb.senses?.every((sense) => sense.pos === "verb"));
  assert.match(noun.readings.uk.ipa, /^ˈ/u);
  assert.match(verb.readings.uk.ipa, /.+ˈ/u);
  assert.notEqual(noun.readings.uk.audio.sha256, verb.readings.uk.audio.sha256);
  assert(!local.get("ordinary").meaning.includes("平常的人(或事)"));
  const readPast = local.get("read:past").readings.uk;
  const readPresent = local.get("read:present").readings.uk;
  assert.equal(readPast.ipa, "red");
  assert.equal(readPresent.ipa, "riːd");
  assert.notEqual(readPast.audio.sha256, readPresent.audio.sha256);
  assert(local.has("phrase:a table for two, please."));

  const audio = fs.openSync(path.join(base, "audio.bin"), "r");
  try {
    for (const clip of [noun.readings.uk.audio, verb.readings.uk.audio]) {
      const buffer = Buffer.alloc(clip.size);
      assert.equal(
        fs.readSync(audio, buffer, 0, clip.size, clip.offset),
        clip.size,
      );
      assert.equal(hash(buffer), clip.sha256);
    }
  } finally {
    fs.closeSync(audio);
  }
  console.log(
    "Local MDX/MDD pack:",
    manifest.cards,
    "cards,",
    report.recordings,
    "unique audio clips.",
  );
}

assert.equal(
  syllablesFor({
    word: "fire",
    accent: "uk",
    ipa: "faɪə(r)",
    cambridge: "faɪər",
  }).status,
  "pending",
);
verifyRuntime()
  .then(verifyStudyQueue)
  .then(() => {
    verifyPack();
    console.log("Local dictionary checks passed.");
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
