"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { verifySidebarApps } = require("../workspace/verify-sidebar-apps.cjs");
const postcss = require("postcss");

const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const site = published ? path.join(root, "_site") : root;
const read = (file) => fs.readFileSync(path.join(site, file), "utf8");

function verifyShelf() {
  const app = { ui: {}, services: {} };
  const runtime = published ? "ui/reader-runtime.min.js" : "ui/reader.js";
  vm.runInNewContext(read("assets/js/" + runtime), { WorkTimeApp: app });
  const shelf = app.ui.readerShelfState;
  const entries = new Map();
  const books = {};
  const snap = { state: { books }, settings: { sort: "recent" }, entries };
  const add = (id, title, values, available = true) => {
    books[id] = {
      id,
      title,
      author: "",
      progress: 0,
      status: "unread",
      ...values,
    };
    if (available) entries.set(id, {});
  };
  const ids = (model) => Array.from(model.results, (book) => book.id);

  assert.equal(shelf(snap, "all", "", "").empty, "library");
  add("unread", "A new book", { group: "Fiction" });
  assert.equal(shelf(snap, "all", "", "").resume, undefined);
  add("reading", "A novel", {
    author: "Jane Chen",
    status: "reading",
    lastRead: 20,
    favorite: true,
    progress: 0.45,
  });
  add("earlier", "Essays", { status: "reading", lastRead: 10, progress: 0.8 });
  add("finished", "Stories", { status: "finished", lastRead: 30, progress: 1 });
  add("missing", "Travel notes", { status: "reading", lastRead: 40 }, false);

  const all = shelf(snap, "all", "", " ");
  assert.equal(all.resume.id, "reading");
  assert.equal(all.countCategory("recent"), 4);
  assert.equal(all.countCategory("favorites"), 1);
  assert.ok(
    ids(all).includes("missing"),
    "Unavailable records remain on the shelf",
  );
  assert.deepEqual(ids(shelf(snap, "all", "", "  JANE chen ")), ["reading"]);
  assert.equal(shelf(snap, "all", "", "zzz").empty, "search");
  assert.equal(shelf(snap, "all", "Empty group", "").empty, "category");
  assert.deepEqual(ids(shelf(snap, "all", "Fiction", "")), ["unread"]);
  assert.deepEqual(ids(shelf(snap, "favorites", "", "")), ["reading"]);
  assert.equal(shelf(snap, "reading", "", "").resume, undefined);
  assert.equal(shelf(snap, "all", "", "novel").resume, undefined);
  snap.settings.sort = "progress";
  assert.deepEqual(ids(shelf(snap, "reading", "", "")).slice(0, 2), [
    "earlier",
    "reading",
  ]);
  entries.delete("reading");
  entries.set("missing", {});
  assert.equal(entries.size, 4);
  assert.equal(shelf(snap, "all", "", "").resume.id, "missing");
}

async function verifyHandoff(canMoveFrame) {
  const defaults = () => ({ books: {}, groups: [], daily: {}, settings: {} });
  const entry = {
    id: "epub",
    path: "Novel.epub",
    title: "Novel",
    format: "epub",
    getFile: () => ({ name: "Novel.epub" }),
  };
  let openings = 0;
  const app = {
    ui: {},
    services: {
      readerStorage: {
        defaults,
        read: async () => defaults(),
        write: async () => {},
        cleanSettings: (settings) => settings,
      },
      readerLibrary: {
        scan: async () => ({ books: [entry], errors: [] }),
        metadata: async () => ({ title: entry.title, author: "Jane Chen" }),
        pause: async () => {},
      },
      runtimeFolder: {
        state: { name: "Runtime" },
        getDirectory: async () => ({ name: "ebooks" }),
      },
      readerAdapters: {
        create: async (format, { location, settings, changed }) => {
          openings += 1;
          let position = location || { cfi: "epubcfi(/6/2)" };
          return {
            format,
            options: settings,
            position: () => position,
            go: async (target) => {
              position = target;
              changed({ location: position, progress: 0.35 });
            },
            settings: async function (values) {
              this.options = values;
            },
            annotations: async () => {},
            destroy: async () => {},
          };
        },
      },
    },
  };
  const host = () => {
    const node = {
      replaceChildren(stage) {
        this.child?.remove();
        this.append(stage);
      },
      append(stage) {
        stage.remove();
        this.child = stage;
        stage.parentElement = this;
      },
    };
    if (canMoveFrame) node.moveBefore = node.append;
    return node;
  };
  const document = {
    createElement: () => ({
      style: {},
      querySelector: (selector) => (selector === "iframe" ? {} : null),
      remove() {
        if (this.parentElement) this.parentElement.child = null;
        this.parentElement = null;
      },
    }),
    addEventListener() {},
    removeEventListener() {},
  };
  vm.runInNewContext(read("assets/js/controllers/reader.js"), {
    WorkTimeApp: app,
    document,
    AbortController,
    DOMException,
    structuredClone,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: (done) => done(),
  });
  const reader = app.ui.createReaderController();
  try {
    await reader.libraryReady;
    await reader.settings({
      fontSize: 26,
      theme: "sepia",
      view: "list",
      sidebarOpen: false,
    });
    const full = host();
    const mini = host();
    const sidebar = host();
    assert.equal(await reader.open(entry.id, full), true);
    await reader.go({ cfi: "epubcfi(/6/14)" });
    const firstStage = full.child;
    const firstAdapter = reader.snapshot().adapter;

    for (const [target, compact] of [
      [mini, true],
      [sidebar, true],
      [mini, true],
      [full, false],
    ]) {
      assert.equal(await reader.remount(target, { mini: compact }), true);
      const snap = reader.snapshot();
      assert.equal(snap.current.location.cfi, "epubcfi(/6/14)");
      assert.equal(snap.current.progress, 0.35);
      assert.equal(snap.adapter.options.fontSize, 26);
      assert.equal(snap.adapter.options.theme, "sepia");
      assert.equal(snap.settings.view, "list");
      assert.equal(snap.settings.sidebarOpen, false);
      assert.equal(!!target.child, true);
    }
    assert.equal(openings, canMoveFrame ? 1 : 5);
    assert.equal(full.child === firstStage, canMoveFrame);
    assert.equal(reader.snapshot().adapter === firstAdapter, canMoveFrame);
    if (!canMoveFrame) {
      const parent = host();
      const panel = { remove() {} };
      await reader.reparentViewport(panel, parent, full);
      assert.equal(parent.child, panel);
      assert.equal(reader.snapshot().current.location.cfi, "epubcfi(/6/14)");
      assert.equal(reader.snapshot().current.progress, 0.35);
    }
  } finally {
    reader.dispose();
  }
}

function verifyAssets() {
  const css = postcss.parse(read("assets/css/reader.css"));
  const responsive = css.nodes.find(
    (node) =>
      node.type === "atrule" &&
      node.name === "media" &&
      /max-width:\s*700px/.test(node.params),
  );
  assert.ok(
    responsive.nodes.some((node) =>
      node.selector?.includes(".reader-side-panel"),
    ),
  );
  const mini = css.nodes.find((node) => node.selector === ".reader-mini");
  assert.ok(
    mini.nodes.some((node) => node.prop === "flex" && node.value === "1"),
  );
  assert.ok(!mini.nodes.some((node) => node.prop === "position"));
  assert.ok(
    css.nodes.every((node) => !node.selector?.includes("#readerPanel")),
    "Reader styles do not change the sidebar layout",
  );
  const dateInfoCss = read(
    published ? "assets/css/site-runtime.css" : "assets/css/date-info.css",
  );
  const sharedPanel = postcss
    .parse(dateInfoCss)
    .nodes.find(
      (node) =>
        node.selector?.replace(/\s*>\s*/, ">") ===
        "body .editor .date-info-area>.media-mini-panel",
    );
  assert.ok(
    sharedPanel.nodes.some(
      (node) => node.prop === "padding" && node.value === "12px 15px",
    ),
  );
  assert.match(
    dateInfoCss,
    /:is\(#countdownFocusToggle,\s*#musicMiniExpand,\s*\.vocabulary-mini-expand,\s*\.reader-mode-button\)/,
  );
  const reader = read(
    "assets/js/ui/" + (published ? "reader-runtime.min.js" : "reader.js"),
  );
  assert.match(reader, /\.forApp\("reader"\)/);
  assert.match(reader, /readerSidebarViewport/);
  assert.match(reader, /readerMiniSidebar/);
  assert.match(reader, /\.attach\(/);
  assert.doesNotMatch(reader, /reader-mini-title/);
  assert.match(reader, /\.open\(/);
  assert.doesNotMatch(reader, /reader(?:Mini|Sidebar)Close/);
  assert.doesNotMatch(reader, /readerSidebarMinimize/);
  assert.match(reader, /readerMiniSidebar[\s\S]*readerMiniExpand/);
  const dateInfo = read(
    "assets/js/" + (published ? "ui/view-runtime.min.js" : "date-info-ui.js"),
  );
  assert.match(dateInfo, /"music-panel media-mini-panel"/);
  assert.match(dateInfo, /mini:\s*"readerPanel"/);
  assert.match(dateInfo, /panel:\s*"readerSidebarPanel"/);
  if (!published) return;
  const languages = ["zh-CN", "zh-HK", "zh-TW", "en", "ja", "ko"];
  const locales = Object.fromEntries(
    languages.map((language) => [language, {}]),
  );
  const context = vm.createContext({
    WorkTimeApp: { data: { locales, localeGroups: {} } },
  });
  for (const language of languages) {
    vm.runInContext(
      read(`assets/js/locales/runtime/reader/${language}.js`),
      context,
    );
    for (const key of [
      "emptyShelf",
      "resumeTitle",
      "clearSearch",
      "openLibrary",
      "readingLayout",
      "openReaderSidebar",
    ])
      assert.ok(
        locales[language]["media.reader." + key],
        `${language}: ${key}`,
      );
  }
  assert.match(read("offline-shell.js"), /assets\/css\/reader\.css\?v=/);
}

async function main() {
  verifyShelf();
  await verifyHandoff(true);
  await verifyHandoff(false);
  await verifySidebarApps();
  verifyAssets();
  console.log(
    "Reader library states, reading handoff and layout assets verified.",
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
