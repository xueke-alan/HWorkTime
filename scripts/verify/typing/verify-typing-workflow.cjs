"use strict";
// Exercise the real controller with in-memory controls, a deterministic clock and no browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(process.argv[2] || path.join(__dirname, "../../.."));

class Control {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.textContent = "";
    this.className = "";
    this.isConnected = true;
    this.offsetWidth = 100;
    this.offsetTop = 0;
    this.scrollTop = 0;
    this.classList = {
      contains: (name) => this.className.split(" ").includes(name),
      add: (name) => {
        this.className += " " + name;
      },
    };
  }
  append(...items) {
    for (const item of items) {
      item.remove();
      item.parentElement = this;
      this.children.push(item);
    }
  }
  prepend(item) {
    this.append(item);
    this.children.unshift(this.children.pop());
  }
  remove() {
    if (this.parentElement)
      this.parentElement.children = this.parentElement.children.filter(
        (child) => child !== this,
      );
  }
  replaceChildren() {
    this.children = [];
  }
  setAttribute(name, value) {
    this[name] = value;
  }
  removeAttribute(name) {
    delete this[name];
  }
  addEventListener() {}
  focus() {}
  showModal() {
    this.open = true;
  }
  close() {
    this.onclose();
  }
  getBoundingClientRect() {
    return { height: 100, width: 100, top: 0, left: 0 };
  }
  all() {
    return this.children.flatMap((child) => [child, ...child.all()]);
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0];
  }
  querySelectorAll(selector) {
    return this.all().filter((child) =>
      selector.startsWith(".")
        ? child.classList.contains(selector.slice(1))
        : child.tag === selector,
    );
  }
}
async function verify() {
  let navigate,
    render,
    time = 0,
    data,
    visibleText;
  const observers = new Map();
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const panel = new Control("main"),
    viewport = new Control("div");
  viewport.className = "panel-content-viewport";
  panel.append(viewport);
  const content = new Control("div");
  content.className = "typing-content";
  const app = {
    data: {},
    services: {},
    i18n: {
      t: (key, params) => [key, ...Object.values(params || {})].join(" "),
    },
    ui: {
      native: { createElement: (tag) => new Control(tag) },
      createEventScope: () => ({ listen() {} }),
      dateInfo: { isDevelopmentEnabled: () => true, isActive: () => true },
      createWorkspacePageTransition: () => ({
        open: async (factory) => {
          render = factory();
          render();
        },
      }),
      mountTyping(shell, toolbar, go) {
        navigate = go;
        assert.match(toolbar.className, /\btyping-toolbar\b/);
        const main = new Control("div"),
          status = new Control("div");
        main.className = "typing-main";
        status.className = "typing-notice";
        main.append(content, status);
        shell.append(main);
        return {
          setPage() {},
          practice: {
            reset() {},
            metrics() {},
            text(_host, props) {
              visibleText = props;
            },
            keyboard() {},
          },
        };
      },
    },
  };
  const ctx = vm.createContext({
    WorkTimeApp: app,
    structuredClone,
    crypto: require("node:crypto"),
    performance: { now: () => time },
    document: {
      querySelector: () => ({ querySelector: () => panel }),
      getElementById: (id) => panel.all().find((element) => element.id === id),
      createElementNS: (_, tag) => new Control(tag),
    },
    window: {
      ResizeObserver: class {
        constructor(callback) {
          this.callback = callback;
        }
        observe(element) {
          this.element = element;
          observers.set(element, this.callback);
        }
        disconnect() {
          observers.delete(this.element);
        }
      },
    },
    requestAnimationFrame() {},
    setTimeout() {},
    clearTimeout() {},
  });
  function load(file) {
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), ctx, {
      filename: file,
    });
  }
  load("assets/js/services/typing-storage.js");
  const store = app.services.typingStorage;
  data = store.defaults();
  Object.assign(data.settings, {
    fingers: false,
    keyboard: false,
    sound: false,
  });
  store.read = () => data;
  store.subscribe = () => () => {};
  store.save = async () => ({ persisted: true });
  load("assets/js/ui/typing-runtime.min.js");
  for (const row of app.data.typingCatalog.en) load(row.path);
  await app.ui.typing.open();
  await tick();
  const find = (cls) => content.querySelector("." + cls);
  const action = (key, section = content) =>
    section
      .all()
      .find(
        (el) =>
          el.tag === "button" && el.textContent.startsWith("typing." + key),
      );
  async function press(el) {
    assert(el && !el.disabled);
    el.onclick();
    await tick();
  }
  function input(value) {
    const area = find("typing-input");
    area.value = value;
    time += 100;
    area.oninput({});
  }
  async function finish() {
    const text = data.draft.text;
    input(text[0]);
    input(text);
    await tick();
  }
  assert.equal(
    find("typing-task").querySelector("button").textContent,
    "typing.startLesson 1",
  );
  const lessonRows = () => find("typing-lesson-list").children;
  assert.equal(find("typing-chapters").children.length, 12);
  assert.equal(lessonRows().length, 50);
  assert.equal(lessonRows()[0].dataset.courseFocus, "en-001");
  assert.equal(lessonRows().at(-1).dataset.courseFocus, "en-050");
  assert(
    !lessonRows().at(-1).disabled,
    "The chapter check can still be opened directly",
  );
  const firstList = find("typing-lesson-list");
  firstList.scrollTop = 280;
  firstList.onscroll();
  navigate("statistics");
  navigate("courses");
  await tick();
  assert.equal(find("typing-lesson-list").scrollTop, 280);
  const picker = find("typing-chapter-picker");
  picker.value = "1";
  picker.onchange();
  await tick();
  assert(!action("chapterExam"));
  assert.equal(find("typing-lesson-list").scrollTop, 0);
  assert.equal(lessonRows().length, 50);
  assert(lessonRows().every((lesson) => lesson.disabled));
  await press(action("startLesson"));
  const sessionBody = find("typing-session-body");
  assert.deepEqual(
    sessionBody.children.map((child) => child.className),
    ["typing-card typing-writing", "typing-session-rail"],
  );
  assert.equal(
    sessionBody.children[1].children[0].className,
    "typing-session-stats",
  );
  assert.deepEqual(
    find("typing-guidance").children.map((child) => child.className),
    ["typing-keyboard", "typing-finger-guide"],
  );
  input("a");
  navigate("courses");
  await tick();
  await press(action("resume"));
  assert.equal(find("typing-input").value, "a");
  navigate("courses");
  await tick();
  const select = find("typing-chapter-picker");
  select.value = "0";
  select.onchange();
  await tick();
  await press(action("chapterExam"));
  const dialog = panel.querySelector("dialog");
  assert(dialog.open);
  assert.equal(data.draft.lessonId, "en-001");
  await press(action("replace", dialog));
  assert.equal(data.draft.lessonId, "en-050");
  await finish();
  assert.equal(data.unlocked.en, 51);
  assert.equal(Object.keys(data.lessons).length, 1);
  await press(action("replay"));
  await press(action("back"));
  assert(find("typing-result"));
  await press(action("nextChapter"));
  assert.equal(data.draft.lessonId, "en-051");
  navigate("courses");
  await tick();
  data.draft = null;
  const oldChapter = find("typing-chapter-picker");
  oldChapter.value = "0";
  oldChapter.onchange();
  await tick();
  await press(find("typing-lesson"));
  await finish();
  assert.equal(data.unlocked.en, 51);
  data.weak.en.g = 3;
  navigate("statistics");
  await press(action("heatmapPanel"));
  await press(action("weak"));
  assert.equal(data.draft.mode, "weak");
  await finish();
  navigate("statistics");
  await press(action("historyPanel"));
  await press(action("replay"));
  await press(action("back"));
  assert(find("typing-history"));
  data.unlocked.en = 600;
  navigate("courses");
  await tick();
  await press(action("continueLesson"));
  await finish();
  assert(action("courses").classList.contains("is-primary"));
  assert(!action("next"));
  navigate("courses");
  navigate("practice");
  navigate("challenges");
  assert.equal(content.dataset.view, "courses");
  const articleText =
    "The river runs.\n" + "A boat follows the bend. ".repeat(10).trim();
  data.articles.push({
    id: "saved-text",
    title: "River walk",
    text: articleText,
    language: "en",
  });
  data.draft = {
    ...app.services.typingEngine.create({ text: articleText, mode: "custom" }),
    articleTitle: "River walk",
  };
  assert(store.validate(data));
  navigate("courses");
  await tick();
  await press(action("resume"));
  assert.equal(data.draft.text, articleText);
  assert.equal(data.articles[0].title, "River walk");
  const viewportText = find("typing-text");
  viewportText.clientWidth = 200;
  viewportText.clientHeight = 32;
  observers.get(viewportText)();
  assert.equal(visibleText.lines[0][0], 0);
  input(articleText[0]);
  input(articleText.slice(0, 16));
  assert.equal(visibleText.lines[0][0], 16);
  input(articleText.slice(0, 15));
  assert.equal(visibleText.lines[0][0], 0);
  input(articleText);
  assert.equal(data.attempts.at(-1).text, articleText);
  assert.equal(data.attempts.at(-1).accuracy, 100);
  await press(action("replay"));
  const replayText = find("typing-text");
  replayText.clientWidth = 200;
  replayText.clientHeight = 32;
  observers.get(replayText)();
  const timeline = find("typing-replay-slider");
  timeline.value = String(data.attempts.at(-1).elapsed);
  timeline.oninput();
  assert(visibleText.lines[0][0] > 200);
  timeline.value = "0";
  timeline.oninput();
  assert.equal(visibleText.lines[0][0], 0);
  console.log(
    "Verified the course list, chapter advancement, scroll restoration, legacy drafts and articles, long-text pages, scoring and replay.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
