import assert from "node:assert/strict";
// Drive the registered game with the same callbacks supplied by the game shell.
export async function verifySession(app, context, load) {
  const noop = () => {};
  const storage = new Map();
  const archive = app.services.gameArchive;
  app.services.gameArchive = {
    ...archive,
    ...archive.create(() => ({
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    })),
  };
  let elements = [],
    factory,
    replay;
  function element() {
    const el = {
      events: {},
      dataset: {},
      attributes: {},
      children: [],
      style: { setProperty: noop },
      classList: { add: noop, toggle: noop },
      append(child) {
        this.children.push(child);
      },
      addEventListener(name, fn) {
        this.events[name] = fn;
      },
      setAttribute(k, v) {
        this.attributes[k] = v;
      },
      getAttribute(k) {
        return this.attributes[k];
      },
      focus: noop,
      remove: noop,
      replaceChildren() {
        this.children = [];
      },
      closest() {
        return this;
      },
    };
    elements.push(el);
    return el;
  }
  context.document = element();
  app.i18n = { locale: "en", t: (key) => key };
  app.ui = { native: { createElement: element, setGroup: noop } };
  let requests = [];
  Object.assign(app.games, {
    register(entry) {
      factory = entry;
    },
    createLevelPage: () => ({
      page: element(),
      entries: element(),
      categories: element(),
      back: element(),
      refresh: noop,
      selectCategory: noop,
      setReturn: noop,
    }),
    createRestartPrompt: (opts) => ({
      isOpen: () => false,
      open() {
        opts.onOpen();
        opts.onConfirm();
      },
    }),
    createCompletionHistory: (opts) => {
      replay = opts;
      return { render: noop, pause: noop, dispose: noop };
    },
    createGoEngine: () => ({
      cancel: noop,
      request(state) {
        return new Promise((resolve, reject) =>
          requests.push({ state, resolve, reject }),
        );
      },
    }),
  });
  load("assets/js/games/go.js");
  function mount() {
    elements = [];
    return factory.create({
      container: element(),
      signal: new AbortController().signal,
    });
  }
  const fresh = () => JSON.parse(storage.get(archive.keys["game-go"]));
  const button = (name) => elements.find((el) => el.dataset.goAction === name);
  function click(name) {
    const el = button(name);
    assert(el && !el.disabled && !el.hidden, name);
    el.events.click();
  }
  function play(p) {
    const board = elements.find((el) => el.className === "go-board");
    board.events.click({ target: board.children[p] });
  }
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  let game = mount();
  click("9");
  click("black");
  play(40);
  assert.equal(requests.length, 1);
  click("undo");
  requests.shift().resolve(41);
  await tick();
  assert.deepEqual(fresh().state.path, []);
  click("pass");
  requests.shift().reject(Error("load failed"));
  await tick();
  click("retry");
  requests.shift().resolve("pass");
  await tick();
  assert.equal(fresh().status, "scoring");
  assert.equal(requests[0].state.status, "scoring");
  click("resume");
  requests.shift().resolve({ suggest: [] });
  await tick();
  assert.deepEqual(fresh().state.path, ["pass", "pass", "resume"]);
  play(40);
  const departed = requests.shift();
  game.dispose();
  departed.resolve(41);
  await tick();
  game = mount();
  assert.equal(requests[0].state.board[40], 1);
  requests.shift().resolve(41);
  await tick();
  click("setup");
  click("local");
  click("13");
  click("start");
  assert.equal(fresh().state.size, 13);
  play(0);
  play(1);
  click("pass");
  click("pass");
  play(1);
  click("confirm");
  game.dispose();
  game = mount();
  assert.equal(fresh().status, "scoring");
  click("confirm");
  const final = fresh();
  assert.equal(final.status, "won");
  assert.equal(final.matchHistory.length, 1);
  click("setup");
  const record = final.matchHistory[0];
  replay.onStart(record);
  for (let i = 0; i <= record.path.length; i++)
    replay.onFrame(record.path.slice(0, i));
  replay.onExit();
  assert.deepEqual(fresh(), final, "replay never writes to the live match");
  click("19");
  click("ai");
  click("white");
  const opening = requests.shift();
  assert.equal(opening.state.size, 19);
  game.pause();
  opening.resolve(59);
  await tick();
  assert.deepEqual(fresh().state.path, []);
  game.resume();
  assert.equal(requests.length, 1);
  game.dispose();
}
