"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const postcss = require("postcss");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const {
  cardPositions,
  lexRecord,
  readCatalog,
  select,
  singleWord,
  templateParts,
  writtenParts,
} = require("../../vocabulary/import-morphology.cjs");
const morphyNet = require("../../vocabulary/morphynet.cjs");

const root = path.resolve(__dirname, "../../..");
const read = (file, base = root) =>
  fs.readFileSync(path.join(base, file), "utf8");
const languages = ["zh-CN", "en", "zh-TW", "zh-HK", "ja", "ko"];
const WorkTimeApp = {
  services: {},
  data: { locales: Object.fromEntries(languages.map((id) => [id, {}])) },
};
const catalog = readCatalog();
const lookup = new Map(catalog.map((entry) => [entry.id, entry]));
const ranks = new Map(catalog.map(({ id }, index) => [id, index]));
const asset = "assets/data/vocabulary/morphology.js";
const sourceAsset = read(asset);
vm.runInNewContext(sourceAsset, { WorkTimeApp });
vm.runInNewContext(read("assets/js/locales/vocabulary.js"), { WorkTimeApp });
vm.runInNewContext(read("assets/js/services/vocabulary-storage.js"), {
  WorkTimeApp,
  structuredClone,
});
const morphology = WorkTimeApp.data.vocabularyMorphology;
const S = WorkTimeApp.services.vocabularyStorage;
const { entries, families, source } = morphology;
const count = catalog.filter(singleWord).length;
assert.equal(source.wiktionaryDump, "2026-10-01");
assert.match(source.sha256, /^[a-f0-9]{64}$/);
assert.equal(source.license, "CC-BY-SA-4.0");
assert.equal(source.entryURL, "https://en.wiktionary.org/wiki/");
assert.deepEqual(
  JSON.parse(JSON.stringify(source.morphyNet)),
  morphyNet.source,
);
assert.equal(source.ecdictSHA256, morphyNet.dictionarySHA);
assert.match(read("licenses/vocabulary.txt"), /MorphyNet.*CC-BY-SA-3\.0/);

let splits = 0,
  mnemonics = 0,
  bilingual = 0,
  morphyNetSplits = 0,
  morphyNetReviewed = 0;
for (const [id, { parts, roots, evidence, meaning }] of Object.entries(
  entries,
)) {
  const entry = lookup.get(id);
  assert(entry && singleWord(entry), id);
  assert(parts.length);
  assert(
    new RegExp(`^${parts.map((part) => part.text).join("-?")}$`, "i").test(
      entry.word,
    ),
    id,
  );
  assert(
    parts.some(({ kind }) => kind === "root"),
    id,
  );
  for (const { text, lemma, kind, gloss } of parts) {
    assert.match(text, /^[a-z]+(?:-[a-z]+)*$/i);
    if (lemma) assert.notEqual(text, lemma);
    assert(["prefix", "root", "suffix"].includes(kind));
    if (gloss) assert(gloss.en);
  }
  if (parts.length > 1) {
    splits++;
    const relation = evidence.morphyNet;
    if (relation) {
      morphyNetSplits++;
      const affix = parts.find(({ kind }) => kind === relation.kind);
      const base = parts.find(({ kind }) => kind === "root");
      assert(affix && base && parts.length === 2, id);
      assert.equal(affix.lemma || affix.text, relation.affix, id);
      assert.equal(base.lemma || base.text, relation.base, id);
      assert.equal(evidence.etymologies.length, 1, id);
      assert(cardPositions(entry, true).has(relation.verifiedPos), id);
      if (relation.method === "reviewed") {
        morphyNetReviewed++;
        assert.equal(relation.semantic, "reviewed", id);
      } else {
        assert.equal(relation.targetPos, relation.verifiedPos, id);
        assert(
          ["catalog-chinese", "catalog-english"].includes(relation.semantic),
          id,
        );
      }
    } else {
      assert(
        evidence.reviewed ||
          (evidence.templates.length && evidence.etymologies.length),
        id,
      );
    }
    assert.match(
      source.entryURL + encodeURIComponent(evidence.word || entry.word),
      /^https:\/\/en\.wiktionary\.org\/wiki\//,
    );
    if (meaning?.en && parts.every(({ gloss }) => gloss?.en)) mnemonics++;
    if (meaning?.zh && parts.every(({ gloss }) => gloss?.zh)) bilingual++;
  }
  assert.equal(new Set(roots).size, roots.length);
  for (const rootId of roots) assert(families[rootId].words.includes(id), id);
}
for (const [rootId, { words, root: written }] of Object.entries(families)) {
  assert(written && words.length);
  assert.equal(new Set(words).size, words.length);
  assert.deepEqual(
    [...words],
    [...words].sort((a, b) => ranks.get(a) - ranks.get(b)),
  );
  for (const word of words) assert(entries[word].roots.includes(rootId));
}
assert(
  splits > 1000,
  "Full-snapshot import supplies a substantial vocabulary sample",
);
const spelling = (id) =>
  Array.from(entries[id]?.parts || [], ({ text }) => text);
assert.deepEqual(spelling("helpful"), ["help", "ful"]);
assert.deepEqual(spelling("unhappy"), ["un", "happy"]);
assert.deepEqual(spelling("ice-cream"), ["ice", "cream"]);
assert.deepEqual(spelling("happiness"), ["happi", "ness"]);
assert.deepEqual(spelling("transport"), ["trans", "port"]);
assert.deepEqual(spelling("painter"), ["paint", "er"]);
assert.deepEqual(spelling("singer"), ["sing", "er"]);
assert.deepEqual(spelling("drawer"), ["draw", "er"]);
assert.deepEqual(spelling("believer"), ["believ", "er"]);
assert.deepEqual(spelling("really"), ["real", "ly"]);
assert.deepEqual(spelling("underwater"), ["under", "water"]);
assert.deepEqual(spelling("forefather"), ["fore", "father"]);
assert.deepEqual(spelling("handwriting"), ["hand", "writing"]);
assert.deepEqual(spelling("cooperation"), ["co", "operation"]);
assert.deepEqual(spelling("photographer"), ["photograph", "er"]);
assert.deepEqual(spelling("clearly"), ["clear", "ly"]);
assert.deepEqual(spelling("simply"), ["simp", "ly"]);
assert.deepEqual(spelling("student"), ["stud", "ent"]);
assert.deepEqual(spelling("decision"), ["decis", "ion"]);
assert.deepEqual(spelling("training"), ["train", "ing"]);
assert.equal(entries.student.parts[0].lemma, "study");
assert.equal(entries.student.meaning.zh, "学生；学习者");
assert.equal(entries.founder.meaning.zh, "创立者；建立者");
assert.equal(entries.training.evidence.morphyNet.targetPos, "verb");
assert.equal(entries.training.evidence.morphyNet.verifiedPos, "noun");
assert(morphyNetSplits > morphyNetReviewed && morphyNetReviewed > 0);
for (const word of ["painter", "singer"]) {
  assert.deepEqual([...entries[word].evidence.etymologies], ["1"]);
  assert(entries[word].evidence.reviewed);
}
assert.equal(entries.painter.parts[0].gloss.zh, "绘画；涂漆");
assert.equal(entries.painter.parts[1].gloss.zh, "做某事的人或物");
assert.equal(entries.painter.meaning.zh, "画家；油漆工");
assert.equal(entries.underwater.parts[1].gloss.zh, "水");
assert.equal(entries.drawer.meaning.zh, "抽屉；开票人");
assert(
  entries.painter.roots.some((id) => families[id].words.includes("painting")),
);
for (const word of [
  "paper",
  "water",
  "river",
  "corner",
  "butter",
  "flower",
  "monkey",
  "resign",
  "internal",
  "submission",
]) {
  assert(spelling(word).length < 2, word);
}
assert(
  spelling("recover").length < 2,
  "The regular catalog sense means regain, so re-cover does not apply",
);
const derivedRow = {
  base: "clear",
  basePos: "adj",
  targetPos: "adv",
  kind: "suffix",
  affix: "ly",
};
const clearRecord = {
  pos: "adv",
  etymology: "1",
  choices: [],
  glosses: ["In a clear manner"],
  text: "By surface analysis, clear + (adverbial) -ly.",
};
const compareMorphyNet = (zh, row = derivedRow, records = [clearRecord]) =>
  morphyNet.compare(
    { word: "clearly", id: "clearly", zh },
    [row],
    new Map([
      ["clearly", records],
      ["clear", [{ pos: "adj" }]],
      ["-ly", [{ pos: "suffix" }]],
    ]),
    (entry) => cardPositions(entry, true),
    writtenParts,
    new Map([["clear", { zh: "a. 清楚的\nvt. 清除" }]]),
  ).analysis;
assert.equal(
  compareMorphyNet("adv. 清楚地").evidence.morphyNet.method,
  "wiktionary-statement",
);
assert.equal(compareMorphyNet("adv. 清除"), undefined);
assert.equal(compareMorphyNet("a. 清楚的"), undefined);
assert.equal(
  compareMorphyNet("adv. 清楚地", { ...derivedRow, affix: "ty" }),
  undefined,
);
assert.equal(
  compareMorphyNet("adv. 清楚地", derivedRow, [
    clearRecord,
    { ...clearRecord, etymology: "2", text: "", glosses: ["To purge"] },
  ]),
  undefined,
);
const helpFamily = families[entries.helpful.roots[0]];
for (const id of ["help", "helpful", "helpless", "helper"])
  assert(helpFamily.words.includes(id), id);

const affix = {
  name: "prefix",
  args: { 1: "en", 2: "re", 3: "cover" },
  expansion: "re- + cover",
};
const choices = [
  templateParts(
    { word: "recover", etymology_text: "From re- + cover." },
    affix,
  ),
];
const homographs = [
  { etymology: "1", pos: "noun", choices: [], gloss: "A recovery" },
  { etymology: "2", pos: "verb", choices, gloss: "To cover again" },
];
assert.equal(select({ id: "recover:noun", zh: "n." }, homographs), undefined);
assert.equal(select({ id: "recover", zh: "v." }, homographs), undefined);
assert.equal(
  select({ id: "recover:verb", zh: "v." }, homographs).parts[0].text,
  "re",
);
const verbal = { id: "recover", zh: "v. 重新覆盖" };
assert.equal(select(verbal, homographs).parts[0].text, "re");
assert.equal(
  select({ ...verbal, zh: "v. 重新覆盖\nn. 恢复" }, homographs),
  undefined,
);
assert.equal(
  select({ ...verbal, zh: "v. 重新覆盖\n另一释义" }, homographs),
  undefined,
);
assert.equal(select(verbal, homographs, { etymology: "1" }), undefined);
assert.equal(
  select(verbal, homographs, { etymology: "2" }).parts[0].text,
  "re",
);

const suffix = {
  name: "suffix",
  args: { 1: "en", 2: "paint", 3: "er", id2: "agent suffix" },
  expansion: "paint + -er",
};
const record = (text, templates = [suffix]) =>
  lexRecord(
    {
      word: "painter",
      pos: "noun",
      etymology_text: text,
      etymology_templates: templates,
      senses: [{ glosses: ["A person who paints"] }],
    },
    true,
  );
const alias = { ...suffix, args: { ...suffix.args, id2: "agent noun" } };
const comparative = { ...suffix, args: { ...suffix.args, id2: "comparative" } };
const painterCard = { id: "painter", zh: "n. 画家" };
assert.equal(
  select(painterCard, [record("From paint + -er.", [suffix, alias])]).parts[1]
    .ref,
  "agent noun",
);
assert.equal(
  select(painterCard, [record("From paint + -er.", [suffix, comparative])]),
  undefined,
);
assert.equal(
  record("Attestation date is uncertain. Equivalent to paint + -er.").choices
    .length,
  1,
);
assert.equal(record("Perhaps from paint + -er.").choices.length, 0);
assert.equal(
  record("From paint + -er, according to a speculative proposal.").choices
    .length,
  0,
);
assert.equal(
  record("Uncertain:\n* May be derived from paint + -er.").choices.length,
  0,
);
assert.equal(
  select(painterCard, [record("From paint + -er.", [suffix, comparative])], {
    etymology: "1",
    construction: [
      ["paint", "root"],
      ["er", "suffix", "agent noun"],
    ],
  }).parts[1].ref,
  "agent noun",
);
assert.equal(
  select(painterCard, [record("From paint + -er.")], {
    etymology: "1",
    construction: [
      ["paint", "root"],
      ["er", "suffix", "comparative"],
    ],
  }),
  undefined,
);

WorkTimeApp.i18n = {
  language: "zh-CN",
  t: (key, values = {}) =>
    (WorkTimeApp.data.locales[WorkTimeApp.i18n.language][key] || key).replace(
      /\{(\w+)\}/g,
      (_, name) => values[name] ?? `{${name}}`,
    ),
};
for (const language of languages) {
  assert(WorkTimeApp.data.locales[language]["vocabulary.splitWords"]);
  assert(WorkTimeApp.data.locales[language]["vocabulary.morphologyMemory"]);
}

const modules = new Map();
const controls = [];
const copied = [];
function Button({ type, loading, children, icon, htmlType, ...props }) {
  controls.push(props);
  return React.createElement(
    "button",
    { ...props, type: htmlType },
    icon,
    children,
  );
}
function component(relative) {
  if (modules.has(relative)) return modules.get(relative);
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(read(relative), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    {
      module,
      exports: module.exports,
      WorkTimeApp,
      navigator: {
        clipboard: { writeText: async (word) => copied.push(word) },
      },
      setTimeout: () => 0,
      clearTimeout: () => {},
      require(name) {
        if (name === "antd/es/button")
          return { __esModule: true, default: Button };
        if (name === "react-dom")
          return { createPortal: (children) => children };
        if (name.endsWith(".css")) return {};
        if (name.startsWith(".")) {
          const base = path.join(path.dirname(relative), name);
          return component(
            base +
              (fs.existsSync(path.join(root, base + ".tsx")) ? ".tsx" : ".ts"),
          );
        }
        return require(name.replace("antd/es/", "antd/lib/"));
      },
    },
  );
  modules.set(relative, module.exports);
  return module.exports;
}

const { Study, WordHeader } = component("src/vocabulary/Study.tsx");
const { fitSplitWord } = component("src/vocabulary/SplitWord.tsx");
const { Books } = component("src/vocabulary/Books.tsx");
const { MorphologyDetails } = component("src/vocabulary/WordMorphology.tsx");
const markup = (Component, props) =>
  renderToStaticMarkup(React.createElement(Component, props));
const sectionHeadings = (html) =>
  Array.from(html.matchAll(/<h4>([^<]+)<\/h4>/g), ([, heading]) => heading);
const labels = (keys) =>
  keys.map((key) => WorkTimeApp.i18n.t("vocabulary." + key));
const word = lookup.get("helpful");
const phrase = catalog.find(({ kind }) => kind === "phrase");
const unavailable = { id: "unavailable-fixture", word: "base", kind: "word" };
const header = {
  word: word.word,
  mode: "recall",
  revealed: false,
  disabled: false,
  accent: "us",
  phonetic: "",
  splitWords: true,
  morphology: entries.helpful,
  play() {},
  toggleSplit() {},
};
const dotted = (html) =>
  html.includes('class="vocabulary-split-parts" data-split="true"');
const dotsIn = (html) =>
  html.match(/class="vocabulary-split-dot"/g)?.length ?? 0;
const visibleSpelling = (html) =>
  html.split('class="vocabulary-split-measure"', 1)[0];

function controller() {
  const text = read("assets/js/ui/vocabulary.js");
  const ast = acorn.parse(text, { ecmaVersion: "latest" });
  const factory = ast.body.find(
    (node) =>
      node.type === "ExpressionStatement" &&
      node.expression.type === "AssignmentExpression",
  ).expression.right.callee;
  const names = [
    "persist",
    "retrySave",
    "setSplitWords",
    "renderSplitView",
    "updateSaveStatus",
    "changePage",
    "isSingleWord",
    "wordMorphology",
    "morphologyDetails",
    "backFromWord",
    "headerProps",
    "study",
  ];
  const focused = [];
  const button = (dataset = {}) => ({
    dataset,
    focus: () => focused.push(dataset),
  });
  const related = button({
    relatedWord: "helpless",
    root: entries.helpful.roots[0],
  });
  const listItem = button({ word: "helpful" });
  const list = { scrollTop: 0 };
  let studyProps;
  let fullRenders = 0;
  let saved = {};
  const owner = {
    get state() {
      return saved;
    },
    saveVocabulary: (candidate) => {
      if (realm.stopSaving) return { persisted: false };
      saved = S.attach(saved, candidate);
      return { persisted: true };
    },
  };
  const realm = vm.createContext({
    S,
    morphology,
    lookup,
    structuredClone,
    clearTimeout,
    document: { activeElement: null },
    data: S.defaults(),
    current: word,
    session: [word],
    correction: { id: word.id },
    previousReview: { entry: word },
    viewedEntry: word,
    wordTrail: [],
    bookScroll: 28,
    wordReturn: "books",
    inputDraft: null,
    draftTimer: undefined,
    busy: false,
    failed: null,
    disposed: false,
    miniMode: false,
    view: "study",
    audioReady: true,
    revealAnimation: false,
    notice: "saved",
    renderCount: 0,
    render() {
      fullRenders++;
    },
    visible: () => true,
    studyHosts: null,
    saveStatus: null,
    refreshPreferences() {},
    flushInput() {},
    phoneticText: () => "",
    play() {},
    reveal() {},
    grade() {},
    t: (key) => WorkTimeApp.i18n.t("vocabulary." + key),
    E: { day: () => "2026-11-30", preview: () => ({ gap: true }) },
    node: () => ({}),
    pageSurface: { insertBefore() {}, append() {} },
    pageView: {
      study: (props) => {
        studyProps = props;
      },
    },
    memoryHistory: () => ({ logs: [], due: [] }),
    speech: { stop() {} },
    content: { querySelector: () => button() },
    panel: {
      scrollTop: 0,
      classList: { add() {} },
      dataset: {},
      setAttribute() {},
      querySelector: () => list,
      querySelectorAll: (selector) =>
        selector === "[data-related-word]" ? [related] : [listItem],
    },
  });
  S.bind(owner);
  for (const node of factory.body.body.filter((node) =>
    names.includes(node.id?.name),
  )) {
    vm.runInContext(text.slice(node.start, node.end), realm);
  }
  return {
    realm,
    focused,
    list,
    renderStudy(detail = false) {
      realm.studyHosts = realm.study(detail);
      return markup(Study, studyProps);
    },
    studyProps: () => studyProps,
    fullRenders: () => fullRenders,
  };
}

async function main() {
  const html = markup(WordHeader, { p: header });
  assert(dotted(html) && !html.includes("vocabulary-morphology-summary"));
  assert(!html.includes("帮助"));
  assert(html.includes('aria-pressed="true"'));
  const painterHeader = markup(WordHeader, {
    p: { ...header, word: "painter", morphology: entries.painter },
  });
  assert(dotted(painterHeader));
  assert(visibleSpelling(painterHeader).includes(">paint</span>"));
  assert(visibleSpelling(painterHeader).includes(">er</span>"));
  assert(!painterHeader.includes("涂漆"));
  const painterPanel = markup(MorphologyDetails, {
    morphology: entries.painter,
    related: [],
  });
  assert(painterPanel.includes("绘画；涂漆"));
  assert(painterPanel.includes("合起来表示「画家；油漆工」"));
  await controls
    .find(({ className }) => className === "vocabulary-word-copy is-icon")
    .onClick();
  assert.deepEqual(copied, [word.word]);
  const closed = markup(WordHeader, { p: { ...header, splitWords: false } });
  assert(!dotted(closed));
  assert.equal(dotsIn(closed), dotsIn(html));
  assert(dotted(markup(WordHeader, { p: header, mini: true })));
  assert(
    !markup(WordHeader, { p: header, mini: true }).includes(
      "vocabulary-morphology-summary",
    ),
  );
  for (const mode of ["spelling", "dictation"]) {
    assert(
      !markup(WordHeader, { p: { ...header, mode } }).includes(
        "vocabulary-word-split",
      ),
    );
    assert(
      dotted(markup(WordHeader, { p: { ...header, mode, revealed: true } })),
    );
  }

  const software = {
    ...header,
    word: "software",
    morphology: entries.software,
  };
  const wide = markup(WordHeader, { p: software });
  assert(dotted(wide) && visibleSpelling(wide).includes(">soft</span>"));
  assert(visibleSpelling(wide).includes(">ware</span>"));
  assert.equal(dotsIn(wide), 1);
  const [multiId, multi] = Object.entries(entries).find(
    ([, { parts }]) => parts.length >= 3,
  );
  assert.equal(
    dotsIn(
      markup(WordHeader, {
        p: { ...header, word: lookup.get(multiId).word, morphology: multi },
      }),
    ),
    multi.parts.length - 1,
  );
  const hyphen = {
    ...header,
    word: "by-product",
    morphology: entries["by-product"],
  };
  for (const splitWords of [true, false]) {
    const hyphenated = markup(WordHeader, { p: { ...hyphen, splitWords } });
    assert.equal(dotted(hyphenated), splitWords);
    assert(hyphenated.includes('data-hyphen="true"'));
    assert.equal(dotsIn(hyphenated), 1);
  }
  const capitalized = {
    ...header,
    word: "hamburger",
    morphology: entries.hamburger,
  };
  assert(
    visibleSpelling(markup(WordHeader, { p: capitalized })).includes(
      ">Hamburg</span>",
    ),
  );
  assert(
    visibleSpelling(
      markup(WordHeader, { p: { ...capitalized, splitWords: false } }),
    ).includes(">hamburg</span>"),
  );
  assert.equal(fitSplitWord(170, 160, 32, 16), 32);
  assert.equal(fitSplitWord(140, 160, 32, 16), 28);
  assert.equal(fitSplitWord(140, 140, 32, 16), 32);
  assert.equal(fitSplitWord(70, 160, 32, 16), 16);

  const { realm, focused, list, renderStudy, studyProps, fullRenders } =
    controller();
  const old = S.defaults();
  delete old.settings.splitWords;
  assert.equal(S.validate(old).settings.splitWords, false);
  assert.throws(
    () =>
      S.validate({ ...old, settings: { ...old.settings, splitWords: "true" } }),
    /Invalid vocabulary archive/,
  );
  realm.data.draft = {
    id: word.id,
    mode: "recall",
    answer: "",
    revealed: false,
    correct: null,
  };
  realm.inputDraft = { id: word.id, answer: "pending" };
  const reviewState = [
    realm.session,
    realm.correction,
    realm.previousReview,
    realm.current,
  ];
  renderStudy();
  const headerHost = studyProps().headerHost;
  await realm.headerProps(word, false, false).toggleSplit();
  assert.equal(realm.data.settings.splitWords, true);
  assert.equal(S.read().draft.answer, "pending");
  assert.equal(S.read().settings.splitWords, true);
  assert.equal(studyProps().headerHost, headerHost);
  assert(dotted(markup(Study, studyProps())));
  assert.equal(fullRenders(), 0);
  assert.equal(
    S.validateModule(S.find(S.attach({}, realm.data))).settings.splitWords,
    true,
  );
  assert.deepEqual(
    [realm.session, realm.correction, realm.previousReview, realm.current],
    reviewState,
  );
  realm.stopSaving = true;
  await realm.setSplitWords(false);
  assert.equal(realm.data.settings.splitWords, true);
  assert(realm.failed);
  assert.equal(studyProps().headerHost, headerHost);
  assert(dotted(markup(Study, studyProps())));
  realm.stopSaving = false;
  await realm.headerProps(word, true, false).retrySplit();
  assert.equal(S.read().settings.splitWords, false);
  assert.equal(studyProps().headerHost, headerHost);
  assert(!dotted(markup(Study, studyProps())));
  assert.equal(fullRenders(), 0);
  assert.equal(realm.headerProps(phrase, false, true).toggleSplit, undefined);
  assert(
    !markup(WordHeader, { p: realm.headerProps(phrase, false, true) }).includes(
      "vocabulary-word-split",
    ),
  );

  const reviewData = realm.data;
  for (const mode of ["recall", "spelling", "dictation"]) {
    for (const splitWords of [false, true]) {
      const settings = { ...reviewData.settings, mode, splitWords };
      for (const revealed of [false, true]) {
        realm.data = {
          ...reviewData,
          settings,
          draft: { ...reviewData.draft, mode, revealed },
        };
        const reviewMarkup = renderStudy();
        assert.equal(
          dotted(reviewMarkup),
          splitWords && (revealed || mode === "recall"),
        );
        assert(!reviewMarkup.includes("vocabulary-morphology-summary"));
        if (revealed) {
          assert.deepEqual(
            sectionHeadings(reviewMarkup),
            labels(["examples", "morphologyMemory", "forms"]),
          );
        } else {
          assert(!reviewMarkup.includes("vocabulary-morphology"));
        }
      }
    }
  }
  const revealedDraft = { ...reviewData.draft, revealed: true };
  realm.data = {
    ...reviewData,
    draft: { ...revealedDraft, id: unavailable.id },
  };
  realm.current = unavailable;
  const unavailableMarkup = renderStudy();
  assert.deepEqual(
    sectionHeadings(unavailableMarkup),
    labels(["examples", "morphologyMemory", "forms"]),
  );
  assert(unavailableMarkup.includes("暂无可靠的构词拆分"));
  assert.equal(dotsIn(unavailableMarkup), 0);
  realm.data.draft = { ...revealedDraft, id: phrase.id };
  realm.current = phrase;
  assert.deepEqual(
    sectionHeadings(renderStudy()),
    labels(["examples", "forms"]),
  );

  realm.data = { ...reviewData, draft: revealedDraft };
  realm.current = word;
  realm.panel.scrollTop = 172;
  const firstReviewControl = controls.length;
  renderStudy();
  const reviewRelated = controls
    .slice(firstReviewControl)
    .find((props) => props["data-related-word"] === "helpless");
  reviewRelated.onClick();
  assert.equal(realm.view, "word");
  assert.equal(realm.viewedEntry.id, "helpless");
  assert.equal(realm.panel.scrollTop, 0);
  assert.equal(realm.wordTrail[0].page, "study");
  realm.backFromWord(realm.viewedEntry);
  assert.equal(realm.view, "study");
  assert.equal(realm.panel.scrollTop, 172);
  assert.equal(focused.at(-1).relatedWord, "helpless");
  assert.equal(realm.data.draft, revealedDraft);
  assert.deepEqual(
    [realm.session, realm.correction, realm.previousReview, realm.current],
    reviewState,
  );

  realm.view = "word";
  realm.viewedEntry = word;
  realm.panel.scrollTop = 146;
  const details = realm.morphologyDetails(word, false);
  const firstDetailControl = controls.length;
  for (const mnemonic of [undefined, "A vocabulary mnemonic"]) {
    for (const forms of [undefined, ["helpfulness"]]) {
      const detailMarkup = markup(Study, {
        header: realm.headerProps(word, false, true),
        ratings: [],
        draft: { correct: null },
        meaning: word.zh,
        headerHost: {},
        details: {
          entry: { ...word, mnemonic, forms },
          morphologyDetails: details,
        },
        history: { logs: [], due: [] },
      });
      assert(!dotted(detailMarkup));
      assert(detailMarkup.includes("有帮助的"));
      assert(
        detailMarkup.indexOf("vocabulary-meaning") <
          detailMarkup.indexOf("vocabulary-example"),
      );
      assert.deepEqual(
        sectionHeadings(detailMarkup),
        labels([
          "examples",
          ...(mnemonic ? ["mnemonic"] : []),
          "morphologyMemory",
          "forms",
          "memoryHistory",
        ]),
      );
    }
  }
  assert(details.related.every(({ words }) => words.length <= 6));
  const { id: group } = details.related.find(({ words }) =>
    words.some(({ id }) => id === "helpless"),
  );
  controls
    .slice(firstDetailControl)
    .find((props) => props["data-related-word"] === "helpless")
    .onClick();
  assert.equal(realm.viewedEntry.id, "helpless");
  assert.equal(realm.panel.scrollTop, 0);
  assert.equal(realm.wordTrail[0].group, group);
  realm.backFromWord(realm.viewedEntry);
  assert.equal(realm.viewedEntry.id, word.id);
  assert.equal(realm.panel.scrollTop, 146);
  assert.equal(focused.at(-1).relatedWord, "helpless");
  realm.backFromWord(word);
  assert.equal(realm.view, "books");
  assert.equal(realm.panel.scrollTop, 28);
  assert.equal(list.scrollTop, 0);
  assert.equal(focused.at(-1).word, "helpful");
  const missing = realm.morphologyDetails(lookup.get("paper"), false);
  assert(!missing.morphology || missing.morphology.parts.length === 1);
  const noData = realm.morphologyDetails(unavailable, false);
  assert.equal(noData.morphology, undefined);
  assert(markup(MorphologyDetails, noData).includes("暂无可靠的构词拆分"));
  let opened;
  const listMarkup = markup(Books, {
    book: null,
    current: "daily",
    entries: [word],
    initialQuery: "helpful",
    initialLimit: 40,
    disabled: false,
    phonetic: () => "",
    summaries: {},
    distribution: {},
    counts: {},
    mode: "recall",
    dailyTotal: 20,
    splitWords: true,
    openWord: (entry) => {
      opened = entry;
    },
  });
  assert(
    listMarkup.includes("<strong>helpful</strong>") && !dotted(listMarkup),
  );
  controls
    .find(({ className }) => className === "vocabulary-word-open")
    .onClick();
  assert.equal(opened, word);

  if (process.argv[2]) {
    const published = path.resolve(process.argv[2]);
    assert.equal(read(asset, published), sourceAsset);
    const self = {};
    vm.runInNewContext(read("offline-shell.js", published), { self });
    const version = createHash("sha256")
      .update(sourceAsset)
      .digest("hex")
      .slice(0, 16);
    assert(self.WORKTIME_SHELL.assets.includes(`${asset}?v=${version}`));
    assert(
      self.WORKTIME_SHELL.cache.startsWith(
        `worktime-shell-${require("../../../package.json").version}-`,
      ),
    );
    assert(read("assets/js/ui/view-runtime.min.js", published).includes(asset));
    assert(
      read("assets/js/ui/vocabulary-runtime.min.js", published).includes(
        "data-related-word",
      ),
    );
    const css = postcss.parse(read("assets/css/vocabulary.css", published));
    const splitTransitions = [];
    css.walkDecls("transition", ({ parent, value }) => {
      if (!parent.selector.includes(".vocabulary-split-")) return;
      assert.equal(parent.parent, css, "Word splits animate in every mode");
      splitTransitions.push(value);
    });
    for (const property of ["font-size", "inline-size", "opacity", "transform"])
      assert(splitTransitions.some((value) => value.includes(property)));
    assert(
      fs
        .readdirSync(path.join(published, "assets/js/ui/file-chunks"))
        .some((file) =>
          read("assets/js/ui/file-chunks/" + file, published).includes(
            "vocabulary-split-dot",
          ),
        ),
    );
  }
  console.log(
    `Vocabulary morphology verified: ${splits}/${count} reliable splits (${((100 * splits) / count).toFixed(2)}%), ${morphyNetSplits} from MorphyNet (${morphyNetReviewed} reviewed), ${mnemonics} mnemonic sentences (${bilingual} fully bilingual), ${Object.keys(families).length} root families.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
