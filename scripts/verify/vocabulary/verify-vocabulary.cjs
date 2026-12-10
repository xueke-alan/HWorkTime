"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../../..");
function unit() {
  const context = vm.createContext({
    WorkTimeApp: { services: {}, data: {} },
    structuredClone,
  });
  const run = (file) =>
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {
      filename: file,
    });
  for (const file of [
    "assets/vendor/vocabulary/fsrs.js",
    "assets/js/vocabulary-engine.js",
    "assets/js/services/vocabulary-storage.js",
    "assets/data/vocabulary/catalog.js",
  ])
    run(file);
  const { vocabularyEngine: E, vocabularyStorage: S } =
    context.WorkTimeApp.services;
  const catalog = context.WorkTimeApp.data.vocabularyCatalog;
  assert.equal(
    new Set(catalog.entries.map((e) => e.id)).size,
    catalog.entries.length,
  );
  const books = ["daily", "cet6", "kaoyan", "toefl", "ielts"];
  assert(
    catalog.entries.every(
      (entry) =>
        entry.books.length && entry.books.every((book) => books.includes(book)),
    ),
  );
  for (const book of books)
    assert(
      catalog.entries.filter((e) => e.books.includes(book)).length > 500,
      book,
    );
  assert.equal(catalog.entries.filter((e) => e.kind === "phrase").length, 100);
  const now = Date.parse("2026-11-22T10:00:00+08:00"),
    base = S.defaults(),
    entry = catalog.entries.find((e) => e.books.includes("daily"));
  const { byId, byBook } = E.indexCatalog(catalog);
  const daily = catalog.entries.filter((entry) =>
    entry.books.includes("daily"),
  );
  assert.deepEqual(byBook.get("daily"), daily);
  for (const [book, first, last] of [
    ["kaoyan", ["a", "an", "abandon"], "zoom"],
    ["cet6", ["a", "a.m.", "abandon"], "zoo"],
    ["ielts", ["a.d.", "a.m.", "abandon"], "zoology"],
    ["toefl", ["abalone", "abandon", "abandonment"], "zoology"],
  ]) {
    const entries = byBook.get(book);
    const ids = Array.from(entries, (entry) => entry.id);
    assert.deepEqual(ids.slice(0, first.length), first);
    assert.equal(ids.at(-1), last);
    assert.equal(ids.length, new Set(ids).size);
    assert.deepEqual(
      new Set(ids),
      new Set(
        catalog.entries.filter((e) => e.books.includes(book)).map((e) => e.id),
      ),
    );
    const plan = S.defaults();
    plan.settings.book = book;
    const queue = E.queue(plan, entries, now);
    assert.deepEqual(
      Array.from(queue.fresh, (entry) => entry.id),
      ids.slice(0, 20),
    );
  }
  assert(byBook.get("toefl").some((entry) => entry.id === "biodiversity"));
  assert(byBook.get("kaoyan").some((entry) => entry.id === "lead:metal"));
  const retired = byId.get("actually");
  const previous = E.review(base, retired, "recall", 4, now - 86_400_000);
  previous.settings.book = "toefl";
  previous.cards[E.key(retired.id, "recall")].due = new Date(now).toISOString();
  const restored = S.validate(previous);
  assert(restored.cards[E.key(retired.id, "recall")]);
  assert(restored.logs.some((log) => log.id === retired.id));
  assert(
    !E.queue(restored, byBook.get("toefl"), now).items.some(
      (e) => e.id === retired.id,
    ),
  );
  restored.settings.book = "daily";
  assert(
    E.queue(restored, byBook.get("daily"), now).due.some(
      (e) => e.id === retired.id,
    ),
  );
  assert.equal(E.queue(base, catalog.entries, now).fresh.length, 20);
  const legacy = S.defaults();
  delete legacy.settings.dailyTotal;
  legacy.settings.dailyNew = 37;
  assert.equal(S.validate(legacy).settings.dailyTotal, 37);
  assert.equal(E.queue(legacy, catalog.entries, now).fresh.length, 37);
  for (const value of [0, -1, 1.5, "20", Number.MAX_SAFE_INTEGER + 1]) {
    const invalid = S.defaults();
    invalid.settings.dailyTotal = value;
    assert.throws(() => S.validate(invalid));
  }
  const sample = catalog.entries
    .filter((e) => e.books.includes("daily"))
    .slice(0, 7);
  let quota = S.defaults();
  quota.settings.dailyTotal = 3;
  for (const item of sample.slice(0, 4)) {
    quota = E.review(quota, item, "recall", 3, now - 86400000 * 60);
    quota.cards[E.key(item.id, "recall")].due = new Date(
      now - 1000,
    ).toISOString();
  }
  let planned = E.queue(quota, sample, now);
  assert.equal(planned.allDue, 4);
  assert.equal(planned.due.length, 3);
  assert.equal(planned.fresh.length, 0);
  quota = E.review(quota, sample[0], "recall", 3, now);
  quota = E.review(quota, sample[0], "spelling", 3, now + 1000);
  planned = E.queue(quota, sample, now + 2000);
  assert.equal(
    planned.items.length,
    2,
    "Same word across modes only consumes one slot",
  );
  quota = E.review(quota, sample[1], "recall", 3, now + 3000);
  quota = E.review(quota, sample[2], "recall", 3, now + 4000);
  assert.equal(E.queue(quota, sample, now + 5000).items.length, 0);
  assert.equal(E.queue(quota, sample, now + 5000).allDue, 1);
  quota.settings.book = "cet6";
  quota.settings.mode = "dictation";
  assert.equal(
    E.queue(quota, catalog.entries, now + 5000).items.length,
    0,
    "Daily total applies across books and modes",
  );
  assert.equal(
    E.queue(quota, catalog.entries, now + 86400000).items.length,
    3,
    "Daily total resets the next day",
  );
  quota.settings.book = "daily";
  quota.settings.mode = "recall";
  quota.settings.dailyTotal = 5;
  planned = E.queue(quota, sample, now + 5000);
  assert.equal(planned.due.length, 1);
  assert.equal(
    planned.fresh.length,
    1,
    "New words fill remaining slots after reviews",
  );
  quota.settings.dailyTotal = 1;
  assert.equal(
    E.queue(quota, sample, now + 5000).items.length,
    0,
    "Lowering total never removes completed history",
  );
  const classified = S.defaults();
  for (const [index, interval] of [6, 7, 29, 30, 40, 40].entries()) {
    classified.cards[E.key(sample[index].id, "recall")] = {
      state: index === 4 ? 1 : index === 5 ? 3 : 2,
      scheduled_days: interval,
    };
  }
  assert.deepEqual(
    JSON.parse(JSON.stringify(E.bookDistribution(classified, sample))),
    { familiar: 1, average: 2, unfamiliar: 3, unlearned: 1 },
  );
  classified.settings.mode = "spelling";
  assert.equal(E.bookDistribution(classified, sample).unlearned, 7);
  classified.settings.dailyTotal = 2;
  assert.equal(E.estimateLearningDays(classified, sample), 14);
  classified.settings.mode = "recall";
  assert.equal(E.estimateLearningDays(classified, sample), 8);
  classified.settings.dailyTotal = 4;
  assert.equal(E.estimateLearningDays(classified, sample), 4);
  for (const item of sample)
    classified.cards[E.key(item.id, "recall")] = {
      state: 2,
      scheduled_days: 30,
    };
  assert.equal(E.estimateLearningDays(classified, sample), 0);
  assert.equal(E.estimateLearningDays(classified, []), 0);
  classified.settings.mode = "spelling";
  assert.equal(
    E.estimateLearningDays(classified, [
      { id: "phrase", kind: "phrase", books: ["daily"] },
    ]),
    0,
  );
  const shuffled = S.defaults();
  shuffled.settings.wordOrder = "random";
  shuffled.settings.orderSeed = 123456;
  const orderedFresh = E.queue(base, catalog.entries, now).fresh.map(
    (e) => e.id,
  );
  const randomFresh = E.queue(shuffled, catalog.entries, now).fresh.map(
    (e) => e.id,
  );
  assert.notDeepEqual(randomFresh, orderedFresh);
  assert.equal(new Set(randomFresh).size, randomFresh.length);
  assert.deepEqual(
    E.queue(shuffled, catalog.entries, now).fresh.map((e) => e.id),
    randomFresh,
  );
  const randomReviewed = E.review(
    shuffled,
    catalog.entries.find((e) => e.id === randomFresh[0]),
    "recall",
    3,
    now,
  );
  assert(
    !E.queue(randomReviewed, catalog.entries, now).fresh.some(
      (e) => e.id === randomFresh[0],
    ),
  );
  shuffled.settings.wordOrder = "ordered";
  assert.deepEqual(
    E.queue(shuffled, catalog.entries, now).fresh.map((e) => e.id),
    orderedFresh,
  );
  for (const mutate of [
    (d) => {
      d.settings.wordOrder = "bad";
    },
    (d) => {
      d.settings.orderSeed = -1;
    },
  ]) {
    const invalid = S.defaults();
    mutate(invalid);
    assert.throws(() => S.validate(invalid));
  }
  let data = base;
  const intervals = [];
  for (let grade = 1; grade <= 4; grade++) {
    data = E.review(base, entry, "recall", grade, now);
    assert.equal(data.logs.length, 1);
    assert.equal(S.validate(data).cards[E.key(entry.id, "recall")].reps, 1);
    intervals.push(Date.parse(data.cards[E.key(entry.id, "recall")].due));
  }
  assert(intervals[0] <= intervals[2] && intervals[2] <= intervals[3]);
  for (const due of intervals) assert(due >= now + 86400000);
  const largeGoal = S.defaults();
  largeGoal.settings.dailyTotal = 1000;
  assert.equal(S.validate(largeGoal).settings.dailyTotal, 1000);
  assert.equal(E.queue(largeGoal, catalog.entries, now).fresh.length, 1000);
  for (let grade = 1; grade <= 4; grade++) {
    const reviewed = E.review(base, entry, "recall", grade, now);
    assert.equal(
      E.queue(reviewed, [entry], now + 3600000).items.length,
      grade < 3 ? 1 : 0,
    );
    // Old archives may still contain a short-term due time.
    reviewed.cards[E.key(entry.id, "recall")].due = new Date(
      now + 60000,
    ).toISOString();
    assert.equal(
      E.queue(reviewed, [entry], now + 3600000).items.length,
      grade < 3 ? 1 : 0,
    );
    assert.equal(
      E.queue(reviewed, [entry], now + 86400000).due.length,
      grade < 3 ? 0 : 1,
    );
    assert.equal(
      E.queue(reviewed, [entry], now + 86400000).practice.length,
      grade < 3 ? 1 : 0,
    );
  }
  data = E.review(data, entry, "spelling", 1, now + 1000);
  assert.equal(
    Object.keys(data.cards).length,
    2,
    "Practice states are separate",
  );
  assert.equal(data.logs.length, 2);
  const report = E.analysis(data, now + 1000);
  assert.equal(report.days.length, 35);
  assert.equal(report.days.at(-1).fresh, 1);
  assert.equal(report.days.at(-1).reviews, 1);
  assert.equal(report.feedback[0], 1);
  assert.equal(report.total, 2);
  assert.equal(
    E.statistics(data, now).learned,
    1,
    "Unique entries across modes",
  );
  assert(
    E.queue(data, catalog.entries, now + 86400000 * 365).items.some(
      (e) => e.id === entry.id,
    ),
  );
  assert(!E.correct({ word: "color" }, " Colour "));
  assert(!E.correct({ word: "cat" }, "cats"));
  const phrase = catalog.entries.find((e) => e.kind === "phrase");
  assert(E.correct(phrase, phrase.word.toUpperCase()));
  const wrapped = S.attach({}, data);
  assert.equal(
    JSON.stringify(S.validateModule(S.find(wrapped))),
    JSON.stringify(data),
  );
  for (const mutate of [
    (d) => {
      d.settings.dailyTotal = 0;
    },
    (d) => {
      d.cards.bad = {};
    },
    (d) => {
      d.logs[0].grade = 9;
    },
    (d) => {
      d.draft = { id: "x" };
    },
  ]) {
    const invalid = structuredClone(data);
    mutate(invalid);
    assert.throws(() => S.validate(invalid));
  }
  assert.throws(() => S.validate(JSON.parse('{"version":1,"__proto__":{}}')));
  console.log(
    "Vocabulary unit: card IDs, schedules, spelling, reviews and legacy backups passed.",
  );
}
unit();

async function verifyEntryRetry() {
  const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
  const f = fixture();
  const entry = new f.Node("button", { id: "vocabularyOpen" });
  const status = new f.Node("span", { role: "status" });
  entry.append(status);
  f.root.append(entry);
  const document = Object.assign(new EventTarget(), {
    documentElement: { dataset: { appState: "initializing" } },
    getElementById: f.document.getElementById,
  });
  Object.assign(f.context, {
    document,
    window: new EventTarget(),
    AbortController,
  });
  const errors = [];
  f.context.console = { error: (message, error) => errors.push(error.message) };
  const { ui } = f.app;
  let active = "tools";
  let loads = 0;
  let opened = 0;
  let created = 0;
  let loadFailures = 2;
  ui.dateInfo = { isActive: (id) => active === id };
  f.app.i18n = { t: (key) => key };
  ui.loadFeature = async (id, { validate }) => {
    assert.equal(id, "vocabulary");
    loads++;
    if (loadFailures-- > 0) throw Error("Resource unavailable");
    ui.createVocabularyWorkspace = () => {
      created++;
      return {
        open({ mini }) {
          assert.equal(mini, true);
          if (++opened === 1) throw Error("Mini panel failed");
          return true;
        },
      };
    };
    assert.ok(validate());
  };
  f.run("assets/js/vocabulary.js");
  const open = () => ui.vocabulary.open({ mini: true });
  const first = open();
  const duplicate = open();
  assert.equal(loads, 0);
  assert.equal(entry.getAttribute("aria-busy"), "true");
  document.documentElement.dataset.appState = "ready";
  document.dispatchEvent(new Event("worktime:ready"));
  await Promise.all([first, duplicate]);
  assert.equal(loads, 2);
  assert.equal(status.textContent, "copy.e2d53a6d3a");
  assert.equal(entry.dataset.hintText, status.textContent);
  assert.equal(entry.hasAttribute("aria-busy"), false);

  loadFailures = 1;
  const retry = open();
  assert.equal(status.textContent, "");
  await retry;
  assert.equal(loads, 4);
  assert.equal(created, 1);
  assert.equal(status.textContent, "copy.e2d53a6d3a");
  assert.equal(await open(), true);
  assert.equal(status.textContent, "");
  assert.equal(entry.dataset.hintText, "tools.vocabularyDescription");
  assert.equal(entry.hasAttribute("aria-busy"), false);
  assert.deepEqual(errors, ["Resource unavailable", "Mini panel failed"]);
  assert.equal(loads, 4);
  assert.equal(created, 1);

  f.run("assets/js/vocabulary.js");
  delete ui.createVocabularyWorkspace;
  ui.loadFeature = async () => {
    active = "weather";
    throw Error("User left during loading");
  };
  await open();
  assert.equal(status.textContent, "");
  assert.equal(opened, 2);
  console.log(
    "Vocabulary entry: startup, automatic retry and manual recovery passed.",
  );
}
verifyEntryRetry().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function verifyWordDetails() {
  const ts = require("typescript");
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  function loadView(file) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    const module = { exports: {} };
    vm.runInNewContext(
      ts.transpileModule(source, {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
        },
      }).outputText,
      {
        module,
        exports: module.exports,
        WorkTimeApp: { i18n: { t: (key) => key } },
        require(name) {
          if (name === "react-dom")
            return {
              createPortal: (children, host) => (host ? children : null),
            };
          if (name.startsWith("."))
            return loadView(path.join(path.dirname(file), name + ".tsx"));
          return require(name.replace("antd/es/", "antd/lib/"));
        },
      },
    );
    return module.exports;
  }
  const { MiniStudy, Study, WordHeader } = loadView("src/vocabulary/Study.tsx");
  const mini = renderToStaticMarkup(
    createElement(MiniStudy, { header: null, streak: 3 }),
  );
  const expandButton = mini.match(
    /<button\b[^>]*\bvocabulary-mini-expand\b[^>]*>[\s\S]*?<\/button>/,
  )?.[0];
  assert.ok(expandButton);
  assert.match(expandButton, /href="#icon-arrow-bar-to-up"/);
  assert.match(expandButton, /aria-controls="vocabularyPanel"/);
  assert.match(expandButton, /data-sidebar-app-expand="vocabulary"/);
  assert.match(expandButton, /aria-label="vocabulary.expand"/);
  const render = (props) =>
    renderToStaticMarkup(
      createElement(Study, {
        header: { mode: "recall", revealed: true },
        draft: { answer: "", correct: null },
        ...props,
      }),
    );
  const details = {
    entry: { id: "walk", word: "walk" },
    accent: "uk",
    local: {
      senses: [
        {
          en: "to move on foot",
          zh: "走路",
          pos: "verb",
          examples: [
            { en: "We walk.", zh: "我们走路。", audio: { uk: { offset: 0 } } },
          ],
        },
      ],
      forms: ["walked"],
      collocations: ["walk away"],
      idioms: ["walk on air"],
      phrasalVerbs: ["walk out"],
      family: ["walking"],
      derived: ["walker"],
      origin: ["Old English"],
      morphology: ["walk + er"],
    },
  };
  const full = render({ details: { ...details, speak() {} } });
  const tabKeys = (html) =>
    [...html.matchAll(/data-node-key="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(tabKeys(full), [
    "dictionarySenses",
    "forms",
    "dictionaryCollocations",
    "dictionaryFamily",
    "dictionaryDerived",
    "morphologyMemory",
    "wordFormation",
  ]);
  assert.match(
    full,
    /role="tablist" aria-orientation="horizontal"[^>]*vocabulary-detail-tab-list/,
  );
  assert.equal([...full.matchAll(/role="tabpanel"/g)].length, 1);
  assert.match(full, /<mark>walk<\/mark>/);
  assert.match(full, /vocabulary-example-play/);
  const withoutAudio = render({ details });
  assert.match(withoutAudio, /<mark>walk<\/mark>/);
  assert.doesNotMatch(withoutAudio, /vocabulary-example-play/);
  assert.doesNotMatch(full, /walked|vocabulary-memory-history/);

  const selectedTab = "dictionaryCollocations";
  const collocations = render({ details: { ...details, selectedTab } });
  const groups = (html) =>
    [
      ...html.matchAll(
        /<section class="vocabulary-collocation-group"><h4>vocabulary\.([^<]+)<\/h4><p lang="en">([^<]+)<\/p><\/section>/g,
      ),
    ].map(([, label, value]) => [label, value]);
  assert.deepEqual(groups(collocations), [
    ["dictionaryCollocations", "walk away"],
    ["dictionaryIdioms", "walk on air"],
    ["dictionaryPhrasalVerbs", "walk out"],
  ]);
  const next = render({
    details: {
      ...details,
      entry: { id: "turn", word: "turn" },
      local: { forms: ["turned"], phrasalVerbs: ["turn up"] },
      selectedTab,
    },
  });
  assert.deepEqual(tabKeys(next), [
    "forms",
    "dictionaryCollocations",
    "wordFormation",
  ]);
  assert.deepEqual(groups(next), [["dictionaryPhrasalVerbs", "turn up"]]);

  const partialDetails = {
    ...details,
    selectedTab,
    local: { forms: ["walked"] },
  };
  const partial = render({
    details: partialDetails,
    history: { logs: [], due: [] },
  });
  assert.deepEqual(tabKeys(partial), ["forms", "wordFormation"]);
  assert.match(partial, /role="tabpanel"[^>]*><p>walked<\/p><\/div>/);
  assert.match(
    partial,
    /<\/div><\/div><\/div><section[^>]*><h4>vocabulary\.memoryHistory<\/h4>/,
  );

  const origin = render({
    details: { ...details, local: { origin: ["Old English"] } },
  });
  assert.deepEqual(tabKeys(origin), ["wordFormation"]);
  assert.doesNotMatch(origin, /Old English|vocabulary\.dictionaryOrigin/);

  const missing = render({
    details: { ...details, local: undefined },
    headerHost: {},
    meaning: "",
  });
  assert.deepEqual(tabKeys(missing), ["wordFormation"]);
  assert.match(missing, /vocabulary\.morphologyUnavailable/);
  assert.doesNotMatch(
    missing,
    /vocabulary-detail-section|vocabulary-meaning|dictionaryPending/,
  );
  const meaning = render({ headerHost: {}, meaning: "走路" });
  assert.match(meaning, /<p class="vocabulary-meaning">走路<\/p>/);
  const unrevealed = render({ header: { mode: "recall", revealed: false } });
  assert.match(unrevealed, /vocabulary-recall-prompt/);
  assert.doesNotMatch(unrevealed, /role="tablist"|dictionaryPending/);
  console.log(
    "Vocabulary details: tab order, grouped collocations, selection fallback, examples and memory history passed.",
  );

  const controller = ts.createSourceFile(
    "vocabulary.js",
    fs.readFileSync(path.join(root, "assets/js/ui/vocabulary.js"), "utf8"),
    ts.ScriptTarget.ES2022,
    true,
  );
  function findControllerFunction(node, name) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) return node;
    return ts.forEachChild(node, (child) =>
      findControllerFunction(child, name),
    );
  }
  const controllerFunction = (name, bindings) =>
    vm.runInNewContext(
      `(${findControllerFunction(controller, name).getText(controller)})`,
      bindings,
    );
  const settings = { accent: "us", mode: "recall", splitWords: true };
  const selection = {};
  const headerProps = controllerFunction("headerProps", {
    data: { settings },
    busy: false,
    failed: null,
    isSingleWord: () => true,
    localFor: () => selection,
    draftFor: () => null,
    localDictionary: { has: () => false },
  });
  const renderWord = () =>
    renderToStaticMarkup(
      createElement(WordHeader, { p: headerProps({ word: "immediate" }) }),
    );
  assert.match(renderWord(), /data-awaiting-syllables=""/);
  selection.value = {
    readings: {
      us: {
        syllables: {
          status: "split",
          breaks: [2, 4, 6],
          stress: { primary: 1 },
        },
      },
    },
  };
  const expanded = renderWord();
  assert.doesNotMatch(expanded, /data-awaiting-syllables/);
  assert.match(expanded, /class="vocabulary-split-parts" data-split="true"/);
  assert.equal(
    [...expanded.matchAll(/class="vocabulary-split-separator"/g)].length,
    3,
  );
  selection.value = null;
  assert.match(renderWord(), /<span lang="en">immediate<\/span>/);
  assert.doesNotMatch(renderWord(), /data-awaiting-syllables/);
  console.log(
    "Vocabulary syllables: pending titles reveal in the saved split state.",
  );

  class Element {
    constructor(...ancestors) {
      this.ancestors = ancestors;
    }
    closest(selector) {
      return selector.split(", ").some((item) => this.ancestors.includes(item))
        ? this
        : null;
    }
  }
  const draft = { id: "sample", answer: "rea" };
  let saved;
  const bindings = {
    inputDraft: draft,
    data: { draft: { id: draft.id, answer: "" } },
    busy: false,
    disposed: false,
    failed: false,
    draftTimer: null,
    clearTimeout,
    structuredClone,
    persist(next, after) {
      saved = { next, after };
    },
  };
  controllerFunction("flushInput", bindings)();
  assert.equal(saved.next.draft.answer, "rea");
  assert.equal(
    bindings.inputDraft,
    draft,
    "A remount can read the answer while the save is pending",
  );
  bindings.inputDraft = { id: draft.id, answer: "read" };
  saved.after();
  assert.equal(
    bindings.inputDraft.answer,
    "read",
    "An older save preserves newer input",
  );

  const firstWord = { id: "first" };
  const latestWord = { id: "latest" };
  const firstLookup = Promise.withResolvers();
  const latestLookup = Promise.withResolvers();
  const paintedWords = [];
  const lookup = {
    localSelection: null,
    localDictionary: {
      read: (word) => (word === firstWord ? firstLookup : latestLookup).promise,
    },
    disposed: false,
    isMini: () => false,
    view: "study",
    current: firstWord,
    data: { settings, draft: { id: latestWord.id, answer: "latest answer" } },
    unavailableMeaning: new Set(),
    nextCard: () => assert.fail("A stale lookup advanced the study queue"),
    renderStudyView: () => paintedWords.push(lookup.current.id),
  };
  const localFor = controllerFunction("localFor", lookup);
  const stale = localFor(firstWord);
  lookup.current = latestWord;
  const current = localFor(latestWord);
  latestLookup.resolve({ meaning: "current result" });
  await current.pending;
  firstLookup.resolve(null);
  await stale.pending;
  assert.deepEqual(paintedWords, [latestWord.id]);
  assert.equal(localFor(latestWord), current);
  assert.equal(lookup.data.draft.answer, "latest answer");

  const actions = [];
  const keyboard = controllerFunction("keyboard", {
    Element,
    disposed: false,
    visible: () => true,
    document: { querySelector: () => null },
    view: "study",
    busy: false,
    failed: false,
    undoReview: () => actions.push("undo"),
    content: {
      contains: () => true,
      querySelector: (selector) => ({ click: () => actions.push(selector) }),
    },
  });
  const press = (key, parent) =>
    keyboard({ key, target: new Element(parent), preventDefault() {} });
  for (const key of ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"]) {
    press(key, ".vocabulary-detail-tab-list");
    press(key, ".vocabulary-detail-tabs-popup");
  }
  assert.deepEqual(actions, []);
  press("ArrowLeft", ".vocabulary-detail-pane");
  press("ArrowUp", ".vocabulary-detail-pane");
  assert.deepEqual(actions, ['[data-grade="3"]', "undo"]);
  const focusedEntries = [];
  const miniBindings = {
    syncUsage() {},
    view: "word",
    viewedEntry: { word: "walk" },
    current: { word: "study" },
    sidebarApp: { inDrawer: true },
    miniView: { mini: ({ header }) => focusedEntries.push(header) },
    headerProps: (entry, mini, detail) => ({ word: entry.word, mini, detail }),
  };
  const renderMini = controllerFunction("renderMini", miniBindings);
  renderMini();
  miniBindings.view = "study";
  renderMini();
  assert.deepEqual(focusedEntries, [
    { word: "walk", mini: true, detail: true },
    { word: "study", mini: true, detail: false },
  ]);
  console.log(
    "Vocabulary details: tab navigation and review shortcuts are isolated.",
  );
}
verifyWordDetails().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function verifyAnswerMotion() {
  const published = process.argv.includes("--published");
  const source = fs.readFileSync(
    path.join(
      root,
      published
        ? "_site/assets/js/ui/vocabulary-runtime.min.js"
        : "assets/js/ui/vocabulary.js",
    ),
    "utf8",
  );
  const ts = require("typescript");
  const tree = ts.createSourceFile(
    "controller.js",
    source,
    ts.ScriptTarget.ES2022,
    true,
  );
  let entry;
  function visit(node) {
    if (ts.isFunctionLike(node) && node.parameters.length === 2) {
      const code = node.getText(tree);
      if (
        code.includes(".vocabulary-meaning, .vocabulary-right") &&
        code.includes("translateY(8px)") &&
        (!entry || code.length < entry.length)
      )
        entry = code;
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert(entry, "Vocabulary runtime contains the answer reveal");
  const effects = [];
  const document = { hidden: false, timeline: { currentTime: 48 } };
  const playAnswer = vm.runInNewContext(`(${entry})`, {
    document,
    WorkTimeApp: {
      ui: {
        animationCompat: {
          animate(element, frames, options, startTime) {
            const ready = Promise.withResolvers();
            effects.push({ element, frames, options, startTime, ready });
            return { finished: ready.promise };
          },
        },
      },
    },
  });
  const meaning = { parentElement: { closest: () => null } };
  const details = { parentElement: { closest: () => null } };
  const detailsTab = { parentElement: { closest: () => details } };
  const surface = {
    querySelectorAll: () => [meaning, details, detailsTab],
    contains: (node) => node === details,
  };
  const active = new Set();
  playAnswer(surface, active);
  assert.deepEqual(
    effects.map((effect) => effect.element),
    [meaning, details],
  );
  assert(
    effects.every(
      (effect) => effect.startTime === 48 && effect.options.duration === 320,
    ),
  );
  assert.equal(active.size, 2);
  effects.forEach((effect) => effect.ready.resolve());
  await Promise.resolve();
  assert.equal(active.size, 0);
  document.hidden = true;
  playAnswer(surface, active);
  assert.equal(effects.length, 2);
  console.log(
    "Vocabulary answer fields share one start frame and nested fields inherit it.",
  );
}
verifyAnswerMotion().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
