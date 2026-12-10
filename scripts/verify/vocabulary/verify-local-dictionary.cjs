"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash, webcrypto } = require("node:crypto");
const vm = require("node:vm");
const acorn = require("acorn");
const {
  syllablesFor,
  supplementalSyllablesFor,
} = require("../../vocabulary/local-dictionary-syllables.cjs");

const root = path.resolve(__dirname, "../../..");
const args = process.argv.slice(2);
const [outputArg, catalogArg] = args.filter((arg) => !arg.startsWith("--"));
const output = path.resolve(
  outputArg || path.join(root, "OutResource/HWorkTime-LocalDictionary"),
);
const catalogPath = path.resolve(
  catalogArg || path.join(root, "assets/data/vocabulary/catalog.js"),
);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const source = fs.readFileSync(
  path.join(
    root,
    args.includes("--published")
      ? "_site/assets/js/ui/vocabulary-runtime.min.js"
      : "assets/js/services/vocabulary-local-dictionary.js",
  ),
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
  function newRuntime({
    indexedDB = database,
    picker = async () => dir,
    fetch = async () => new Response(null, { status: 404 }),
  } = {}) {
    const context = vm.createContext({
      WorkTimeApp: { services: {}, ui: {} },
      window: { showDirectoryPicker: picker },
      indexedDB,
      fetch,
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
  let hostedDescription = description;
  const fullPack = {
    indexedDB: storage(),
    async fetch(url) {
      return url.endsWith("/manifest.json")
        ? Response.json(hostedDescription)
        : hostedShard();
    },
  };
  let hostedShard = () => new Response(null, { status: 503 });
  let service = newRuntime(fullPack);
  assert.equal(await service.bind(), true);
  service = newRuntime(fullPack);
  let fallback = await service.read(record);
  assert.equal(
    fallback?.meaning,
    "狗",
    "A missing hosted shard uses local data",
  );
  assert.equal((await service.clip(fallback, reference))?.type, "audio/mpeg");
  hostedShard = () => Response.json({});
  fallback = await service.read(record);
  assert.equal(fallback?.id, id, "A corrupt hosted shard uses local data");
  granted = false;
  assert.equal(await service.read(record), null);
  hostedShard = () => Response.json({ [id]: record });
  assert.equal((await service.read(record))?.id, id, "Hosted reads retry");
  assert.equal(await service.clip(fallback, reference), null);
  granted = true;

  hostedDescription = { ...description, generation: "e".repeat(64) };
  hostedShard = () => new Response(null, { status: 404 });
  service = newRuntime(fullPack);
  fallback = await service.read(record);
  assert.equal(fallback?.generation, generation);
  assert.equal((await service.clip(fallback, reference))?.type, "audio/mpeg");
  hostedShard = () => Response.json({ [id]: record });
  const latest = await service.read(record);
  assert.equal(latest?.generation, hostedDescription.generation);
  assert.equal(await service.clip(latest, reference), null);

  service = newRuntime();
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

  const requests = [];
  const audioOnly = {
    queryPermission: dir.queryPermission,
    getDirectoryHandle: async (name) => {
      assert.equal(name, generation);
      return {
        getFileHandle: async (name) => {
          assert.equal(name, "audio.bin");
          return { getFile: async () => new File([audio], name) };
        },
      };
    },
  };
  const hosted = {
    indexedDB: storage(),
    picker: async () => audioOnly,
    async fetch(url) {
      requests.push(url);
      const body = url.endsWith("/manifest.json")
        ? description
        : { [id]: record };
      return Response.json(body);
    },
  };
  service = newRuntime(hosted);
  local = await service.read(record);
  assert.equal(local?.meaning, "狗");
  assert.equal(service.has(id, "meaning"), true);
  assert.equal(service.has(id, "uk"), false);
  assert.equal(await service.clip(local, reference), null);
  assert.deepEqual(requests, [
    "assets/data/vocabulary/dictionary/manifest.json",
    `assets/data/vocabulary/dictionary/${generation}/${shard}.json`,
  ]);
  assert.equal(await service.bind(), true);
  assert.equal(service.has(id, "uk"), true);
  assert.equal((await service.clip(local, reference)).type, "audio/mpeg");
  service = newRuntime(hosted);
  assert.equal((await service.read(record))?.meaning, "狗");
  assert.equal(service.audioAvailable, true);
  granted = false;
  assert.equal(await service.clip(local, reference), null);
  assert.equal(service.has(id, "uk"), false);
  assert.equal((await service.read(record))?.meaning, "狗");
  service = newRuntime({
    ...hosted,
    indexedDB: storage(),
    picker: async () => ({
      getDirectoryHandle: async () => {
        throw new DOMException("Missing matching generation", "NotFoundError");
      },
    }),
  });
  assert.equal(await service.bind(), false);
  assert.equal(service.audioAvailable, false);
  assert.equal((await service.read(record))?.meaning, "狗");
  assert(requests.every((url) => url.endsWith(".json")));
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
  ).expression.right;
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
      audioAvailable: true,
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
    renderStudyView() {},
    content: { querySelector: () => null },
    nextCard() {
      skipped++;
    },
  });
  for (const node of factory.body.body) {
    if (
      ["eligibleEntries", "play", "draftFor", "study"].includes(node.id?.name)
    )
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
    selectedDetailTab: undefined,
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
  assert.equal(page.details.selectedTab, undefined);
  page.details.onSelectTab("dictionaryCollocations");

  scope.current = entries[1];
  scope.study(false, {});
  assert.equal(page.details.entry, entries[1]);
  assert.equal(page.details.selectedTab, "dictionaryCollocations");
  scope.current = entries[2];

  scope.study(true, {});
  assert.equal(page.meaning, record.bookMeanings.cet6);
  assert.equal(page.details.selectedTab, "dictionaryCollocations");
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
  for (const mode of ["recall", "spelling", "dictation"]) {
    scope.headerProps = () => ({ mode, revealed: false });
    scope.study(false, { headerHost: { onclick() {} } });
    assert.equal(page.details, undefined);
  }
}

function verifyFormationTab(record) {
  const ts = require("typescript");
  const React = require("react");
  const { Button, Tabs } = require("antd");
  const { renderToStaticMarkup } = require("react-dom/server");
  const data = { locales: { "zh-CN": {} }, localeGroups: {} };
  const context = vm.createContext({
    exports: {},
    require(name) {
      if (name === "antd/es/button") return { default: Button };
      if (name === "antd/es/tabs") return { default: Tabs };
      if (name === "../tabler-icons") return { MoreIcon: () => null };
      return require(name);
    },
    WorkTimeApp: {
      data,
      i18n: {
        t(key, values = {}) {
          return data.locales["zh-CN"][key].replace(
            /\{(\w+)\}/g,
            (_, k) => values[k],
          );
        },
      },
    },
  });
  vm.runInContext(
    fs.readFileSync(
      path.join(root, "assets/js/locales/runtime/vocabulary/zh-CN.js"),
      "utf8",
    ),
    context,
  );
  const component = fs.readFileSync(
    path.join(root, "src/vocabulary/WordDetails.tsx"),
    "utf8",
  );
  vm.runInContext(
    ts.transpileModule(component, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    context,
  );
  const render = (local, kind = "word") =>
    renderToStaticMarkup(
      React.createElement(context.exports.WordDetails, {
        entry: { ...record, kind },
        local,
        accent: "uk",
        disabled: false,
        speak() {},
      }),
    );
  const html = render({ wordFormation: record.wordFormation });
  for (const text of [
    "词根词缀",
    "believ",
    "believe",
    "前缀",
    "基词",
    "后缀",
    "相信",
    "接 -able 时省去末尾的 e。",
  ])
    assert(html.includes(text), text);
  assert(render({}).includes("暂无可靠的构词拆分。"));
  assert(!render({ forms: ["older"] }, "phrase").includes("词根词缀"));
  for (const [sources, label] of [
    [{ "MorphoLex-en": ["0-1-1!10"] }, "参考拆分（待复核）"],
    [
      { "MorphoLex-en": ["0-1-1!10"], "English Wiktionary": ["unbelievable"] },
      "拆分有多方资料支持，中文释义待补",
    ],
  ]) {
    const reference = render({
      wordFormationReference: {
        parts: record.wordFormation.parts.map(({ surface, form, role }) => ({
          surface,
          form,
          role,
        })),
        sources,
      },
    });
    assert(reference.includes(label));
    assert(reference.includes("MorphoLex-en"));
    assert(reference.includes("后缀"));
    assert(!reference.includes("相信"));
  }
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
  for (const [name, sha256] of Object.entries(report.coverageFiles ?? {})) {
    assert.match(name, /^missing-(dictionary-audio|reviewed-content)\.csv$/);
    assert.equal(hash(fs.readFileSync(path.join(base, name))), sha256);
  }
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
  const editorial = (source, id) =>
    source.editor === "HWorkTime" && source.entry === id;
  const audits = new Map(report.cards.map((row) => [row.id, row.fields]));
  const morphologyReferences = new Map(
    report.cards.map((row) => [row.id, row.morphologyReference]),
  );
  const referenceCounts = {};
  const recordingReviews = new Map(
    report.cards.map((row) => [row.id, row.recordingReview ?? {}]),
  );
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
      if (report.morphology) {
        const formation = record.wordFormation;
        const reference = record.wordFormationReference;
        assert.equal(!!formation, audits.get(id).morphology === "found");
        assert.equal(!!reference, !!morphologyReferences.get(id));
        if (reference) {
          assert(!formation && candidates.get(id).kind === "word");
          assert.equal(id, record.word.toLowerCase());
          const sources = Object.values(reference.sources);
          assert(sources.length && sources.every((rows) => rows.length));
          const level = sources.length > 1 ? "corroborated" : "single-source";
          assert.equal(level, morphologyReferences.get(id));
          referenceCounts[level] = (referenceCounts[level] ?? 0) + 1;
          assert(reference.parts.length >= 2);
          assert(reference.parts.some((part) => part.role === "root"));
          assert(
            reference.parts.every((p) => /^[a-z]+$/.test(p.form) && !p.zh),
          );
          assert.equal(
            reference.parts.map((part) => part.surface).join(""),
            record.word,
          );
        }
        if (formation) {
          const families = Object.keys(formation.sources).map((key) =>
            [
              "English Wiktionary",
              "LexiRoot/Morphemes",
              "Online Etymology Dictionary",
              "American Heritage Dictionary",
              "Oxford Advanced Learner's Dictionary",
              "Partridge, Origins: -ison",
              "MorphoLex-en",
            ].includes(key)
              ? key
              : "教材",
          );
          assert(new Set(families).size >= 2 && formation.parts.length >= 2);
          assert.equal(
            formation.parts.map((part) => part.surface).join(""),
            record.word,
          );
          assert(
            formation.parts.every(
              (p) =>
                p.form &&
                p.zh &&
                ["base", "root", "prefix", "suffix"].includes(p.role),
            ),
          );
          assert.notEqual(candidates.get(id).kind, "phrase");
        }
      }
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
              (dictionary.has(sense.source.dictionary) ||
                editorial(sense.source, id)),
          );
          for (const example of sense.examples)
            assert(
              example.en &&
                example.zh &&
                example.source.entry &&
                (dictionary.has(example.source.dictionary) ||
                  (editorial(example.source, id) &&
                    !Object.keys(example.audio).length)),
            );
        }
      }
      for (const [accent, reading] of Object.entries(record.readings)) {
        const { syllables } = reading;
        const fields = audits.get(id);
        const supplemental = fields[`syllables-${accent}-source`];
        const reviewed = recordingReviews.get(id)[accent];
        if (reading.ipa || reading.audio) {
          assert(reading.ipa || reviewed);
          assert(
            reading.source?.entry && dictionary.has(reading.source.dictionary),
          );
        } else {
          assert(
            (supplemental || syllables?.status === "unsplittable") &&
              !reading.source,
          );
        }
        if (reviewed) {
          assert(reading.audio && reviewed.reference.endsWith(".mp3"));
          assert(reviewed.review);
          assert.equal(reading.source.dictionary, reviewed.dictionary);
          assert.equal(reading.source.entry, reviewed.entry);
        }
        if (supplemental) {
          const reviewedSplit =
            fields[`syllables-${accent}-review`] === "applied";
          assert(
            syllables?.status === "split" ||
              (reviewedSplit &&
                syllables?.status === "single" &&
                syllables.count === 1),
          );
          assert.equal(
            (syllables.spellingSource ?? syllables.source).dictionary,
            supplemental,
          );
          assert(
            dictionary.has(supplemental) ||
              ["moby", "wiktionary", "wolfram", "editorial"].includes(
                supplemental,
              ),
          );
          if (reviewedSplit)
            assert((syllables.spellingSource ?? syllables.source).evidence);
        }
        if (syllables) {
          assert.equal(syllables.status, fields[`syllables-${accent}`]);
          if (syllables.status === "unsplittable") {
            assert.equal(fields[`syllables-${accent}-review`], "unsplittable");
            assert.equal(
              syllables.reason,
              fields[`syllables-${accent}-reason`],
            );
            assert(syllables.reason && !syllables.breaks && !syllables.stress);
          } else if (!supplemental) {
            assert.equal(syllables.ipa, reading.ipa);
            assert.equal(syllables.source.dictionary, "cambridge");
          } else if (syllables.ipa) {
            assert.equal(syllables.ipa, reading.ipa);
          } else {
            assert.equal(syllables.stress, undefined);
          }
          if (syllables.status === "split") {
            const { breaks, count, stress } = syllables;
            assert.equal(breaks.length, count - 1);
            if (!supplemental)
              assert.equal(syllables.spellingSource.dictionary, "longman");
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
  if (report.morphology) {
    const found = [...local.values()].filter(
      (record) => record.wordFormation,
    ).length;
    assert.equal(found, report.morphology.counts.found);
    assert.equal(found / manifest.cards, report.morphology.coverage);
    assert.deepEqual(referenceCounts, report.morphology.referenceCounts ?? {});
    if (local.has("unbelievable")) {
      const sample = local.get("unbelievable").wordFormation;
      verifyFormationTab(local.get("unbelievable"));
      assert.deepEqual(
        sample.parts.map((p) => [p.surface, p.form, p.role, p.zh]),
        [
          ["un", "un", "prefix", "不；否定"],
          ["believ", "believe", "base", "相信"],
          ["able", "able", "suffix", "可以被……的"],
        ],
      );
      assert.deepEqual(sample.sources["English Wiktionary"], [
        "unbelievable",
        "believable",
      ]);
    }
  }
  if (report.coverage) {
    const coverage = { senses: 0, examples: 0, grammar: 0, dualAudio: 0 };
    const missingAudio = new Map(
      report.coverage.missingAudio.map((row) => [row.id, row.missing]),
    );
    const missingText = new Map(
      report.coverage.missingText.map((row) => [row.id, row.missing]),
    );
    for (const [id, record] of local) {
      const has = {
        senses: Boolean(record.senses?.length),
        examples: Boolean(
          record.senses?.some((sense) => sense.examples.length),
        ),
        grammar: Boolean(record.senses?.some((sense) => sense.pos)),
      };
      for (const field of Object.keys(has))
        coverage[field] += Number(has[field]);
      assert.deepEqual(
        missingText.get(id) ?? [],
        Object.keys(has).filter((field) => !has[field]),
      );
      const accents = ["uk", "us"].filter(
        (accent) => !record.readings[accent]?.audio,
      );
      coverage.dualAudio += Number(!accents.length);
      assert.deepEqual(missingAudio.get(id) ?? [], accents);
      if (candidates.get(id).kind === "phrase")
        assert(
          record.senses?.every((sense) =>
            ["phrase", "sentence"].includes(sense.pos),
          ),
        );
    }
    assert.equal(report.coverage.cards, local.size);
    assert.deepEqual(report.coverage.covered, coverage);
  }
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
  if (report.summary["syllables-uk-source"]?.longman) {
    for (const accent of ["uk", "us"]) {
      const split = local.get("people").readings[accent].syllables;
      assert.deepEqual(split.breaks, [3]);
      assert.equal(split.spellingSource.entry, "people");
      assert.equal(split.stress, undefined);
      const aligned = local.get("conservation").readings[accent].syllables;
      assert.deepEqual(aligned.breaks, [3, 6, 8]);
      assert.equal(aligned.stress.primary, 2);
    }
  }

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
    cambridge: ["faɪər"],
    dictionary: "oxford",
  }).status,
  "pending",
);
for (const [accent, ipa, cambridge] of [
  ["uk", "ˌkɒnsəˈveɪʃn", "ˌkɒn.səˈveɪ.ʃən"],
  ["us", "ˌkɑːnsərˈveɪʃn", "ˌkɑːn.sɚˈveɪ.ʃən"],
]) {
  const input = {
    word: "conservation",
    accent,
    ipa,
    cambridge: [cambridge],
    dictionary: "oxford",
    written: ["conservation", [3, 6, 8]],
  };
  const split = syllablesFor(input);
  assert.equal(split.status, "split");
  assert.deepEqual(split.breaks, [3, 6, 8]);
  assert.deepEqual(split.stress, { primary: 2, secondary: [0] });
  assert.equal(
    syllablesFor({ ...input, ipa: ipa.replace("ˈveɪ", "ˈvɛ") }).reason,
    "pronunciation-mismatch",
  );
  assert.equal(
    syllablesFor({ ...input, ipa: ipa.replace("ˈveɪ", "veɪˈ") }).reason,
    "pronunciation-mismatch",
  );
  assert.equal(
    syllablesFor({ ...input, written: ["conservation", [3, 5, 8]] }).reason,
    "unresolved-spelling-alignment",
  );
}
{
  const spelling = {
    breaks: [3],
    source: { dictionary: "moby", entry: "number" },
  };
  const input = {
    word: "number",
    accent: "us",
    reading: { ipa: "ˈnʌmbər", source: { dictionary: "oxford" } },
    pronunciations: [],
    spellings: [spelling],
    counts: [],
  };
  assert.deepEqual(supplementalSyllablesFor(input), {
    status: "split",
    count: 2,
    breaks: [3],
    spellingSource: spelling.source,
  });
  const referenceSpelling = {
    breaks: [3],
    source: { dictionary: "wolfram", entry: "number" },
  };
  assert.deepEqual(
    supplementalSyllablesFor({ ...input, spellings: [], referenceSpelling }),
    {
      status: "split",
      count: 2,
      breaks: [3],
      spellingSource: referenceSpelling.source,
    },
  );
  assert.equal(
    supplementalSyllablesFor({
      ...input,
      spellings: [],
      referenceSpelling: { ...referenceSpelling, breaks: [2, 3] },
    }),
    undefined,
  );
  assert.equal(
    supplementalSyllablesFor({ ...input, reading: undefined, counts: [1, 2] }),
    undefined,
  );
  assert.equal(
    supplementalSyllablesFor({
      ...input,
      reading: undefined,
      pronunciations: [
        { ipa: "ˈnʌm.bə", source: spelling.source, sameAccent: false },
      ],
    }),
    undefined,
  );
  assert.equal(
    supplementalSyllablesFor({
      word: "fire",
      accent: "us",
      reading: { ipa: "ˈfaɪər", source: { dictionary: "oxford" } },
      pronunciations: [
        {
          ipa: "ˈfaɪ.ɚ",
          source: { dictionary: "wiktionary", entry: "fire" },
          sameAccent: true,
        },
      ],
      spellings: [],
      counts: [1, 2],
    }),
    undefined,
  );
}
verifyRuntime()
  .then(verifyStudyQueue)
  .then(() => {
    if (!args.includes("--unit")) verifyPack();
    console.log("Local dictionary checks passed.");
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
