"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM, ResourceLoader, VirtualConsole } = require("jsdom");
const root = path.resolve(__dirname, "../../..");
const site = process.argv.includes("--published")
  ? path.join(root, "_site")
  : root;
const dir = path.join(site, "assets/vendor/pocket-companion");
const read = (file) => fs.readFileSync(path.join(dir, file), "utf8");
const files = JSON.parse(read("asset-list.json"));
const startupScripts = JSON.parse(read("scripts.json"));
const base = "https://unit.invalid/game/";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const locales = Object.fromEntries(
  ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].map((id) => [id, {}]),
);
vm.runInNewContext(
  fs.readFileSync(path.join(site, "assets/js/locales/pocket-pet.js"), "utf8"),
  { WorkTimeApp: { data: { locales } } },
);
const ruleContext = { WorkTimeApp: { games: {} } };
vm.runInNewContext(
  fs.readFileSync(
    path.join(site, "assets/js/games/pocket-pet-rules.js"),
    "utf8",
  ),
  ruleContext,
);
const pocketRules = ruleContext.WorkTimeApp.games.pocketPetRules;
function local(url) {
  assert.ok(url.startsWith(base), "Unexpected request: " + url);
  return decodeURIComponent(url.slice(base.length));
}
class LocalScripts extends ResourceLoader {
  constructor(scriptRequests) {
    super();
    this.scriptRequests = scriptRequests;
  }
  fetch(url) {
    const name = local(url);
    if (name.endsWith(".css")) {
      require("postcss").parse(read(name)); // jsdom lacks CSS nesting support.
      return Promise.resolve(Buffer.alloc(0));
    }
    if (name.endsWith(".js")) this.scriptRequests.push(name);
    return Promise.resolve(Buffer.from(read(name)));
  }
}
async function session(
  {
    media,
    language = "zh-CN",
    online = false,
    failedFile,
    data = {},
    direct = false,
    bundled = false,
    clock,
    animationClock,
    prepareRestore,
    publishPetStatus,
    clearSave,
    failedSave,
    startupProbe,
  },
  run,
) {
  let failure,
    writes = 0,
    restarts = 0,
    exits = 0;
  const requested = [];
  const scriptRequests = [];
  const external = [];
  const requestPath = (url) => {
    const absolute = new URL(url, base).href;
    if (direct && absolute.startsWith("file:///offline/pocket/economy-art/")) {
      const name = absolute.slice("file:///offline/pocket/".length);
      assert.ok(fs.existsSync(path.join(dir, name)), name);
      return name;
    }
    if (!absolute.startsWith(base)) external.push(absolute);
    return local(absolute);
  };
  let footerVisible = true;
  let bootWindow;
  const verifyLoading = () => {
    const { document } = bootWindow;
    assert.equal(document.querySelector("#notice").hidden, true);
    assert.equal(document.querySelector("#game-error").hidden, true);
    assert.equal(document.querySelector(".loading-text").hidden, false);
    const spinner = document.querySelector(".loading-spinner");
    assert.equal(spinner.getAttribute("aria-label"), host.t("loading"));
  };
  const host = {
    language,
    validateSave: (data) =>
      pocketRules.restore({ format: "tamaweb-1.15.3", data }),
    t: (key, values = {}) =>
      locales[language]["games.pocketPet." + key].replace(
        /\{(\w+)\}/g,
        (_match, name) => values[name],
      ),
    isFooterVisible: () => footerVisible,
    setFooterVisible(visible) {
      footerVisible = visible;
    },
    read() {
      verifyLoading();
      if (failedSave) throw Error(host.t(failedSave));
      return structuredClone(data);
    },
    write(next) {
      data = JSON.parse(JSON.stringify(next));
      writes++;
    },
    async clear(next) {
      if (clearSave && !(await clearSave(next))) return false;
      host.write(next);
      return true;
    },
    restart() {
      restarts++;
    },
    exit() {
      exits++;
    },
    folderState: () => ({ supported: true, status: "available" }),
    importZip: async () => true,
  };
  if (startupProbe) {
    host.prefetchSave = startupProbe.prefetchSave;
    host.startup = startupProbe.timing;
  }
  if (prepareRestore) host.prepareRestore = prepareRestore;
  if (publishPetStatus) host.publishPetStatus = publishPetStatus;
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => {
    if ((direct || bundled) && error.type === "css parsing") {
      require("postcss").parse(error.detail);
      return;
    }
    failure ||= error;
  });
  const frame = { pocketHost: host };
  const offline = { WorkTimeApp: { games: {} } };
  const directBase = "file:///offline/pocket/";
  if (direct || bundled) {
    vm.runInNewContext(read("offline-data.js"), offline);
    vm.runInNewContext(read("offline-" + language + ".js"), offline);
    const offlineData = offline.WorkTimeApp.games.pocketOfflineData;
    if (direct) host.offline = offlineData;
    host.offlineData = () => offlineData;
    host.words = () => offline.WorkTimeApp.games.pocketOfflineWords[language];
    host.codeURL = (file) => (direct ? directBase : base) + file;
    host.openMedia = async () => {
      verifyLoading();
      if (startupProbe) await startupProbe.media();
      assert.ok(bootWindow.document.querySelector("#import").hidden);
      return {
        url: (name) =>
          Object.hasOwn(offlineData.manifest, name)
            ? "blob:" + (direct ? directBase : base) + name
            : undefined,
      };
    };
  }
  const resources = direct
    ? new (class extends ResourceLoader {
        fetch(url) {
          assert.ok(url.startsWith(directBase), url);
          if (url.endsWith(".js"))
            scriptRequests.push(url.slice(directBase.length));
          return Promise.resolve(
            Buffer.from(read(url.slice(directBase.length))),
          );
        }
      })()
    : new LocalScripts(scriptRequests);
  const dom = new JSDOM(direct ? host.offline.frame : read("index.html"), {
    url: (direct ? directBase : base) + "index.html",
    resources,
    runScripts: "dangerously",
    virtualConsole,
    beforeParse(window) {
      bootWindow = window;
      Object.defineProperty(window, "frameElement", { value: frame });
      Object.defineProperty(window.navigator, "onLine", { value: online });
      window.structuredClone ??= structuredClone;
      if (clock) {
        const NativeDate = window.Date;
        window.Date = class extends NativeDate {
          constructor(...args) {
            super(...(args.length ? args : [clock.now]));
          }
          static now() {
            return clock.now;
          }
        };
      }
      window.fetch = async (url) => {
        if (direct) {
          assert.match(
            url,
            /^blob:/,
            "Direct file boot cannot fetch from disk",
          );
          return new Response("");
        }
        const name = requestPath(url);
        requested.push(name);
        if (name === "media.json") verifyLoading();
        if (name === failedFile) return new Response("", { status: 404 });
        if (name === "media.json") return Response.json({ ready: media });
        return new Response(read(name));
      };
      const openXHR = window.XMLHttpRequest.prototype.open;
      window.XMLHttpRequest.prototype.open = function (method, url, ...args) {
        if (!/^(data:|blob:)/.test(url)) requestPath(url);
        return openXHR.call(this, method, url, ...args);
      };
      // Synthetic canvases and image dimensions exercise the real engine before
      // redistribution rights arrive. No upstream image or sound bytes are used.
      const canvasContext = new Proxy(
        {},
        {
          get: (obj, k) => obj[k] || (() => {}),
          set: (obj, k, v) => ((obj[k] = v), true),
        },
      );
      window.HTMLCanvasElement.prototype.getContext = () => canvasContext;
      window.HTMLMediaElement.prototype.play = async () => {};
      window.HTMLMediaElement.prototype.pause =
        window.HTMLMediaElement.prototype.load = () => {};
      window.Image = function () {
        const img = window.document.createElement("img");
        Object.defineProperty(img, "src", {
          set(value) {
            if (direct && value.startsWith(directBase)) {
              const file = decodeURIComponent(value.slice(directBase.length));
              assert.ok(fs.existsSync(path.join(dir, file)), value);
            } else if (!/^(data:|blob:)/.test(value)) {
              requestPath(value);
            }
            this.setAttribute("src", value);
            queueMicrotask(() => this.onload?.());
          },
          get() {
            return this.getAttribute("src");
          },
        });
        return img;
      };
      window.requestAnimationFrame = animationClock?.request ?? (() => 1);
      window.cancelAnimationFrame = animationClock?.cancel ?? (() => {});
      if (animationClock)
        Object.defineProperty(window.performance, "now", {
          value: animationClock.now,
        });
      window.HTMLElement.prototype.scrollIntoView = () => {};
      window.navigator.getGamepads = () => [];
      window.matchMedia = () => ({ matches: false });
    },
  });
  const window = dom.window;
  try {
    const evaluate = (code) =>
      vm.runInContext(code, dom.getInternalVMContext());
    const unavailable = failedSave
      ? host.t(failedSave)
      : failedFile
        ? host.t("loadError", { file: failedFile })
        : host.t("unavailable");
    const booted = () =>
      evaluate('typeof App !== "undefined" && App.loadingEnded');
    const { document } = window;
    const notice = document.querySelector("#notice");
    const gameError = document.querySelector("#game-error");
    const loading = document.querySelector(".loading-text");
    const panel =
      (media || bundled) && failedFile !== "media.json" ? gameError : notice;
    const status = () => panel.querySelector("p").textContent;
    const wantsGame = (media || bundled) && !failedFile && !failedSave;
    for (let n = 0; n < 160; n++) {
      if (failure) throw failure;
      if (wantsGame ? booted() : status() === unavailable) break;
      if (wantsGame && (!notice.hidden || !gameError.hidden))
        throw Error(status() || notice.querySelector("p").textContent);
      await wait(25);
    }
    if (wantsGame) {
      assert.ok(
        booted(),
        "Game boot timed out: " +
          window.document.body.textContent.slice(0, 240),
      );
      assert.equal(document.querySelectorAll(".loading-spinner").length, 1);
      assert.ok(loading.classList.contains("fade-out"));
      assert.ok(notice.hidden && gameError.hidden);
    } else {
      assert.equal(status(), unavailable);
      assert.equal(loading.hidden, true);
      assert.equal(panel.hidden, false);
      assert.equal((panel === notice ? gameError : notice).hidden, true);
    }
    await run({
      window,
      evaluate,
      requested,
      scriptRequests,
      frame,
      get data() {
        return data;
      },
      get writes() {
        return writes;
      },
      get restarts() {
        return restarts;
      },
      get exits() {
        return exits;
      },
    });
    if (failure) throw failure;
    assert.deepEqual(external, [], "No external game requests");
  } finally {
    window.close();
  }
}

function verifyRightClick({ window }) {
  const { document, MouseEvent } = window;
  const target = document.body;
  function dispatch(type, button, pointerType) {
    const event = new MouseEvent(type, {
      button,
      bubbles: true,
      cancelable: true,
    });
    if (pointerType !== undefined)
      Object.defineProperty(event, "pointerType", { value: pointerType });
    let received;
    target.addEventListener(type, (input) => (received = input), {
      once: true,
    });
    target.dispatchEvent(event);
    assert.equal(received, event, `Game receives ${type}`);
    return event.defaultPrevented;
  }
  assert.equal(dispatch("contextmenu", 2, "mouse"), true);
  assert.equal(dispatch("contextmenu", 2), true);
  assert.equal(dispatch("contextmenu", 0, ""), false);
  assert.equal(dispatch("contextmenu", 2, "touch"), false);
  for (const type of [
    "pointerdown",
    "pointermove",
    "pointerup",
    "mousedown",
    "mousemove",
    "mouseup",
  ])
    assert.equal(dispatch(type, 2, "mouse"), false);
}

async function verifyEggNameRestore() {
  const now = Date.now();
  const clock = { now };
  const chosenName = "团团 Sky <b>&amp;";
  const verifyProfile = async ({ window, evaluate }) => {
    const game = evaluate("App");
    const info = window.document.querySelector(
      ".classic-main-menu__container:not(.disabled) .classic-main-menu__item > .fa-dashboard",
    );
    assert.ok(info);
    info.parentElement.click();
    await wait(0);
    const menu = game.getCurrentDisplay();
    const profile = [...menu.querySelectorAll("button")].find(
      (button) => button.textContent.trim() === "档案",
    );
    assert.ok(profile);
    profile.click();
    await wait(0);
    const display = game.getCurrentDisplay();
    assert.equal(
      display.querySelector("input"),
      null,
      "Profile opens directly",
    );
    assert.equal(
      display.querySelector("[data-pet-profile-name]").textContent,
      chosenName,
    );
    assert.equal(game.userName, "家长");
  };
  let beforeNaming, incubating, saved;
  await session({ media: true, clock }, async (s) => {
    const game = s.evaluate("App");
    const generated = game.petDefinition.name;
    const sounds = [];
    game.playSound = (sound) => sounds.push(sound);
    let frameTime = 0;
    const nextFrame = (elapsed = 20) => {
      clock.now += elapsed;
      game.onFrameUpdate((frameTime += 20));
    };
    nextFrame(31_000);
    assert.ok(game.pet.eggObject);
    assert.equal(game.getCurrentDisplay(), undefined);
    assert.equal(
      sounds.filter((sound) => sound.endsWith("/cute.ogg")).length,
      1,
    );
    s.frame.pocketGame.save();
    beforeNaming = structuredClone(s.data);
    for (let frame = 0; frame < 100; frame++) nextFrame();
    await wait(1050);
    nextFrame();
    assert.ok(game.pet.stats.is_egg);
    const prompt = game.getCurrentDisplay();
    const input = prompt.querySelector("input");
    assert.equal(input.value, game.getPetDisplayName(game.petDefinition));
    nextFrame(31_000);
    assert.equal(game.getCurrentDisplay(), prompt);
    assert.ok(game.pet.stats.is_egg, "An open naming prompt holds the egg");
    input.value = "   ";
    prompt.querySelector("button").click();
    assert.ok(prompt.isConnected);
    input.value = chosenName;
    const enter = (options) =>
      input.dispatchEvent(
        new s.window.KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
          ...options,
        }),
      );
    for (const options of [
      { isComposing: true },
      { keyCode: 229 },
      { repeat: true },
    ]) {
      const writes = s.writes;
      assert.equal(enter(options), true);
      assert.equal(game.petDefinition.name, generated);
      assert.equal(s.writes, writes);
      assert.ok(prompt.isConnected);
    }
    assert.equal(enter(), false);
    assert.equal(prompt.isConnected, false);
    assert.equal(s.data.pet.name, chosenName);
    assert.equal(s.data.pet.stats.is_egg, true);
    const remaining = s.data.pet.stats.egg_hatch_at - clock.now;
    assert.ok(remaining >= 15_000 && remaining <= 30_000);
    incubating = structuredClone(s.data);
    const confirmation = game.getCurrentDisplay();
    assert.ok(confirmation.classList.contains("popup"));
    confirmation.close();
    nextFrame(remaining);
    assert.equal(game.pet.stats.is_egg, false);
    await verifyProfile(s);
  });
  await session(
    {
      media: true,
      clock: { now: clock.now + 24 * 60 * 60_000 },
      data: beforeNaming,
    },
    ({ evaluate }) => {
      const game = evaluate("App");
      game.pet.handleEgg();
      assert.ok(game.getCurrentDisplay().querySelector("input"));
      assert.equal(game.pet.stats.egg_hatch_at, null);
      assert.equal(game.petDefinition.sprite, beforeNaming.pet.sprite);
    },
  );
  clock.now = incubating.pet.stats.egg_hatch_at - 1;
  await session({ media: true, clock, data: incubating }, (s) => {
    const game = s.evaluate("App");
    const sounds = [];
    game.playSound = (sound) => sounds.push(sound);
    game.pet.behavior();
    assert.equal(game.pet.stats.is_egg, true);
    assert.equal(
      game.pet.stats.egg_hatch_at,
      incubating.pet.stats.egg_hatch_at,
    );
    clock.now++;
    game.pet.behavior();
    assert.equal(game.pet.stats.is_egg, false);
    game.pet.behavior();
    assert.equal(
      sounds.filter((sound) => sound.endsWith("/task_complete_02.ogg")).length,
      1,
    );
    assert.equal(s.data.pet.stats.is_egg, false, "Hatching saves immediately");
    assert.equal(s.data.pet.birthday, clock.now);
    saved = structuredClone(s.data);
  });
  await session(
    {
      media: true,
      clock: { now: clock.now + 7 * 60_000 },
      data: saved,
    },
    async (s) => {
      const game = s.evaluate("App");
      assert.equal(game.petDefinition.name, chosenName);
      assert.equal(game.pet.stats.is_egg, false);
      const welcome = game.getCurrentDisplay();
      const message = welcome.querySelector(".surface-stylized");
      const name = message.querySelector("b");
      assert.equal(name.textContent, chosenName);
      assert.ok(name.classList.contains("text-transform-none"));
      assert.equal(
        message.textContent.trim(),
        `欢迎回来！${chosenName} 在你离开的 7 分钟里很想你。`,
      );
      welcome.querySelector(".buttons-container button").click();
      await verifyProfile(s);
    },
  );
  for (const [language, secondsLabel, hoursLabel] of [
    ["ja", "45秒", "2時間"],
    ["ko", "45초", "2시간"],
  ]) {
    for (const [elapsed, duration] of [
      [45_000, secondsLabel],
      [2 * 60 * 60_000, hoursLabel],
    ]) {
      await session(
        {
          media: true,
          language,
          bundled: true,
          clock: { now: clock.now + elapsed },
          data: saved,
        },
        ({ evaluate }) => {
          const welcome = evaluate("App").getCurrentDisplay();
          const labels = welcome.querySelectorAll(".surface-stylized b");
          assert.deepEqual(
            [...labels].map((label) => label.textContent),
            [chosenName, duration],
          );
        },
      );
    }
  }
}

async function verifySaveResets() {
  const clock = { now: new Date(2026, 11, 5, 12).getTime() };
  const data = savedPet(clock.now - 6 * 60_000);
  data.user_name = "Player";
  data.settings.playSound = false;
  data.records = { testRecord: 42 };
  for (const [direct, resetPet] of [
    [false, true],
    [true, true],
    [false, false],
    [true, false],
  ]) {
    const labels = resetPet
      ? ["reset pet data", "yes (delete)"]
      : ["factory reset", "yes", "yes (delete)"];
    let canClear = false;
    let attempts = 0;
    let cleared;
    await session(
      {
        media: true,
        direct,
        data,
        clock,
        language: "en",
        clearSave: () => {
          attempts++;
          return canClear;
        },
      },
      async (s) => {
        const game = s.evaluate("App");
        const save = game.save;
        game.closeAllDisplays();
        game.handlers.open_settings();
        let button;
        for (const label of labels) {
          await wait(0);
          button = [
            ...game.getCurrentDisplay().querySelectorAll("button"),
          ].find((item) => item.textContent.trim() === label);
          assert.ok(button, label);
          button.click();
        }
        await wait(0);
        assert.equal(attempts, 1);
        assert.equal(s.restarts, 0);
        assert.equal(
          s.data.pet?.name,
          data.pet.name,
          "A failed reset keeps the pet",
        );
        assert.equal(game.save, save);

        canClear = true;
        button.click();
        button.click();
        await wait(0);
        assert.equal(attempts, 2, "Duplicate confirmation starts one reset");
        assert.equal(s.restarts, 1);
        s.frame.pocketGame.save();
        if (resetPet) {
          assert.equal(s.data.reset_at, clock.now);
          assert.equal(s.data.pet, undefined);
          assert.equal(s.data.last_time, undefined);
          assert.equal(s.data.user_name, data.user_name);
          assert.equal(s.data.settings.playSound, false);
          assert.deepEqual(s.data.records, data.records);
        } else {
          assert.deepEqual(s.data, { reset_at: clock.now });
        }
        cleared = s.data;
      },
    );
    await session(
      {
        media: true,
        direct,
        data: cleared,
        clock,
      },
      async (s) => {
        const game = s.evaluate("App");
        assert.equal(game.pet.stats.is_egg, true);
        assert.equal(game.pet.stats.egg_hatch_at, null);
        assert.equal(game.userName, resetPet ? data.user_name : "家长");
        assert.equal(s.data.reset_at, clock.now);
        assert.equal(s.data.pet, undefined);
      },
    );
  }
}

async function verifyNaming({ window, evaluate }) {
  const game = evaluate("App");
  const submit = (prompt, value) => {
    prompt.querySelector("input").value = value;
    prompt.querySelector(".buttons-container button").click();
  };
  const openStatsItem = async (label) => {
    game.closeAllDisplays();
    game.handlers.open_stats_menu();
    const menu = game.getCurrentDisplay();
    await wait(0);
    [...menu.querySelectorAll("button")]
      .find((button) => button.textContent.trim() === label)
      .click();
    return game.getCurrentDisplay();
  };

  game.handlers.open_settings();
  const settings = game.getCurrentDisplay();
  await wait(0);
  const setUsername = [...settings.querySelectorAll("button")].find(
    (button) => button.textContent.trim() === "设置玩家昵称",
  );
  setUsername.click();
  const optionalPrompt = game.getCurrentDisplay();
  assert.equal(optionalPrompt.querySelector("input").value, "家长");
  optionalPrompt.querySelector(".back-btn").click();
  assert.equal(game.userName, "家长");
  assert.equal(game.getCurrentDisplay(), settings);
  setUsername.click();
  const username = game.getCurrentDisplay();
  submit(username, "小雨");
  assert.equal(game.userName, "小雨");
  assert.equal(username.isConnected, false);

  game.closeAllDisplays();
  game.handlers.show_set_username_dialog();
  const retry = game.getCurrentDisplay();
  assert.equal(retry.querySelector("input").value, "小雨");
  for (const invalid of ["  ", "小雨!", "𠮷".repeat(19)]) {
    submit(retry, invalid);
    assert.equal(game.userName, "小雨");
    assert.ok(retry.isConnected);
  }
  submit(retry, "𠮷".repeat(18));
  assert.equal(game.userName, "𠮷".repeat(18));
  game.closeAllDisplays();
  game.handlers.show_set_username_dialog();
  submit(game.getCurrentDisplay(), "  小雨Mi2  ");
  assert.equal(game.userName, "小雨Mi2");

  game.closeAllDisplays();
  game.handlers.show_set_pet_name_dialog();
  const egg = game.getCurrentDisplay();
  const birthGender = game.pet.stats.gender;
  assert.equal(egg.querySelector("#gender"), null);
  const input = egg.querySelector("input");
  const shellButton = game.handlers.shell_button;
  const presses = [];
  game.handlers.shell_button = (button) => presses.push(button);
  const keydown = (target, options) =>
    target.dispatchEvent(
      new window.KeyboardEvent("keydown", { bubbles: true, ...options }),
    );
  try {
    keydown(input, { key: "ArrowLeft" });
    keydown(input, { key: "ArrowRight", isComposing: true });
    keydown(window.document.body, { key: "ArrowDown", keyCode: 229 });
    assert.deepEqual(presses, []);
    keydown(window.document.body, { key: "ArrowDown" });
    assert.deepEqual(presses, [1]);
  } finally {
    game.handlers.shell_button = shellButton;
    game.mouse.isDown = false;
  }
  submit(egg, "汉".repeat(31) + "𠮷安");
  assert.equal(game.petDefinition.name, "汉".repeat(31) + "𠮷");
  const petName = await openStatsItem("昵称");
  assert.equal(
    petName.querySelector("input").value,
    game.getPetDisplayName(game.petDefinition),
  );
  assert.equal(petName.querySelector("#gender"), null);
  submit(petName, "小安");
  assert.equal(game.petDefinition.name, "小安");
  assert.equal(game.pet.stats.gender, birthGender);
  await wait(0);
  const confirmation = window.document.querySelector(
    ".popup .surface-stylized span",
  );
  assert.equal(confirmation.textContent, "名字已设为\n「小安」");
  assert.equal(confirmation.style.whiteSpace, "pre-wrap");
  game.closeAllDisplays();
}

async function verifySceneTranslations({ window, evaluate }) {
  const game = evaluate("App");
  const { food, item, playdate, minigame } = game.constants.WANT_TYPES;
  const { current_want: want } = game.pet.stats;
  game.petDefinition.name = "Bread";
  game.petDefinition.friends = [
    evaluate('new PetDefinition({ name: "Bread" })'),
  ];
  for (const [type, key, expected] of [
    [food, "scoped icecream", "冰淇淋球"],
    [food, "bread", "面包"],
    [item, "rubicube", "魔方"],
    [minigame, true, "游戏厅"],
    [playdate, 0, "Bread"],
    [playdate, 1, "好友"],
  ]) {
    Object.assign(want, { type, item: key });
    game.handlers.open_stats();
    await wait(0);
    const currentWant = [
      ...game.getCurrentDisplay().querySelectorAll("button"),
    ].find((button) => button.textContent.trim() === "当前心愿");
    currentWant.click();
    const bubble = window.document.querySelector(".message-bubble");
    assert.equal(bubble.textContent, expected);
    assert.equal(bubble.children[1].style.animationDelay, "0.05s");
    assert.equal(want.item, key);
    bubble.parentElement.remove();
  }

  await verifyClinicTranslations({ window, evaluate }, "zh-CN");
}

async function verifyClinicTranslations({ window, evaluate }, language) {
  const game = evaluate("App");
  const missions = evaluate("Missions");
  const { current } = missions;
  const { current_health, current_endurance } = game.pet.stats;
  const translate = (source) =>
    game.translateText(source, { protectExactName: false });
  const restoreTimeline = evaluate(`(() => {
    const original = TimelineDirector;
    TimelineDirector = class extends original {
      moveTo = async () => {};
      bob = async () => {};
      static wait = async () => {};
    };
    return () => { TimelineDirector = original; };
  })()`);
  const fadeScreen = game.fadeScreen;
  game.fadeScreen = ({ middleFn }) => middleFn();
  missions.current = [];
  game.closeAllDisplays();
  try {
    for (const [health, result] of [
      [1, "very healthy!"],
      [0.6, "healthy!"],
      [0.4, "sick!"],
      [0.1, "very sick!"],
    ]) {
      game.pet.stats.current_health = game.pet.stats.max_health * health;
      const existingBubbles = new Set(
        window.document.querySelectorAll(".message-bubble"),
      );
      let completed = false;
      evaluate("Activities").goToClinic(() => {
        completed = true;
      });
      await wait(0);
      assert.equal(completed, true);
      const bubbles = [
        ...window.document.querySelectorAll(".message-bubble"),
      ].filter((bubble) => !existingBubbles.has(bubble));
      const phrases = ["Hi!", "Let's see...", "You are...", result];
      if (health <= 0.45)
        phrases.push(
          "Buy some medicine from the market...",
          "And drink it immediately!",
        );
      assert.deepEqual(
        bubbles.map((bubble) => bubble.textContent),
        phrases.map(translate),
      );
      assert.ok(
        bubbles.every((bubble) => bubble.querySelector(".message-bubble_icon")),
      );
      for (const bubble of bubbles)
        assertLocalizedUiText(bubble.textContent, language, "clinic dialogue");
      for (const bubble of bubbles) bubble.parentElement.remove();
    }
  } finally {
    restoreTimeline();
    game.fadeScreen = fadeScreen;
    missions.current = current;
    Object.assign(game.pet.stats, { current_health, current_endurance });
  }
}

async function verifyLuckyTicket({ window, evaluate }) {
  const game = evaluate("App");
  const { document, Math: gameMath } = window;
  const popup = () => document.querySelector(".screen-wrapper .popup");
  const { context } = game.drawer;
  context.createPattern = () => ({ setTransform() {} });
  context.getImageData = (_x, _y, width, height) => ({
    data: new Uint8ClampedArray(width * height * 4),
  });
  window.DOMMatrix ??= class {
    scale() {
      return this;
    }
  };
  const setTimeout = window.setTimeout.bind(window);
  window.setTimeout = (callback, delay, ...args) =>
    setTimeout(callback, delay === 1500 ? 0 : delay, ...args);

  for (const [randomValue, matches] of [
    [0.99, 0],
    [0.1, 3],
  ]) {
    game.handlers.open_mall_activity_list();
    await wait(0);
    [...game.getCurrentDisplay().querySelectorAll("button")]
      .find((button) => button.textContent.trim() === "幸运刮刮卡")
      .click();
    await wait(0);
    assert.match(popup().textContent, /幸运刮刮卡\s*每天可免费刮一次！/u);

    const random = gameMath.random;
    gameMath.random = () => randomValue;
    try {
      popup().close();
    } finally {
      gameMath.random = random;
    }
    assert.ok(document.querySelector(".scratch-card canvas"));
    game.mouse.isDown = true;
    game.registeredDrawEvents.at(-1)();
    game.mouse.isDown = false;
    await wait(0);
    assert.equal(
      popup().textContent.trim(),
      `匹配了 ${matches} 个图案，共 3 个。`,
    );
    assert.deepEqual(
      [...popup().querySelectorAll("b")].map((count) => count.textContent),
      [String(matches), "3"],
    );
    if (matches === 3) {
      game.petDefinition.hasTrait = () => false;
      const balance = game.pet.stats.gold;
      popup().close();
      assert.equal(game.pet.stats.gold - balance, 233, "Lucky Ticket prize");
    }
    game.closeAllDisplays();
  }
}

async function verifySplitTranslations({ window, evaluate }) {
  const game = evaluate("App");
  const activities = evaluate("Activities");
  const missions = evaluate("Missions");
  const { document } = window;
  const click = async (label) => {
    await wait(0);
    const button = [
      ...game.getCurrentDisplay().querySelectorAll("button"),
    ].find((element) => label.test(element.textContent));
    assert.ok(button, String(label));
    button.click();
    await wait(0);
  };
  const confirmText = () =>
    game.getCurrentDisplay().querySelector(".surface-stylized").textContent;

  game.petDefinition.name = "Bread";
  game.handlers.open_works_list();
  await click(/摊位店员/u);
  assert.match(
    confirmText(),
    /Bread 将担任摊位店员，工作 30\s*分钟，报酬为 .*150.*。/su,
  );
  game.closeAllDisplays();

  game.handlers.open_rabbitholes_list();
  await click(/去看电影/u);
  await click(/一个人|独自一人/u);
  assert.match(confirmText(), /确定要去看电影吗？Bread 将外出 45\s*分钟。/u);
  game.closeAllDisplays();

  missions.currentPts = 1000;
  missions.openRewardsMenu();
  await click(/普通宝箱/u);
  assert.match(confirmText(), /要打开普通宝箱吗？需要消耗\s*75\s*任务积分。/u);
  assert.ok(game.getCurrentDisplay().querySelector(".surface-stylized i"));
  game.closeAllDisplays();

  game.handlers.open_underworld_menu();
  await click(/进入冥界/u);
  assert.equal(
    confirmText().replace(/\s+/gu, ""),
    "你还没有冥界门票。可以用怪奇糖果在商店购买。",
  );
  assert.equal(
    game.getCurrentDisplay().querySelectorAll(".surface-stylized c-sprite")
      .length,
    2,
  );
  game.closeAllDisplays();

  for (const [source, expected] of [
    [
      "Think of a question, <b>magic 8 ball</b> shall answer...",
      "在心里想一个问题，让魔法 8 号球来回答……",
    ],
    ["You've lost!<br><br>The number was <b>7</b>!", "没猜中。正确数字是 7。"],
    [
      "Bread <br>made x2<br> <b>toasted marshmallows</b>!",
      "Bread 做出了 2 份烤棉花糖！",
    ],
  ]) {
    const popup = game.displayPopup(source);
    await wait(0);
    assert.equal(popup.textContent.trim(), expected);
    assert.ok(popup.querySelector("b"));
    popup.remove();
  }

  const setInterval = window.setInterval;
  let tick;
  window.setInterval = (callback, delay) => {
    assert.equal(delay, 50);
    tick = callback;
  };
  let finished;
  try {
    finished = activities.enterDialog(
      game.petDefinition,
      "Time we've spent together: <b>3 天</b><br>Thank you for taking care of me. I'll cherish every moment we shared. ♥",
    );
  } finally {
    window.setInterval = setInterval;
  }
  const shown = () => document.querySelector(".dialog_text").textContent;
  tick();
  assert.equal(shown(), "我");
  for (let i = 0; i < 28; i++) tick();
  assert.equal(shown(), "我们一起度过了 3 天。");
  const pages = [];
  while (document.querySelector(".dialog_text")) {
    game.getGameplayControlsState().onclick();
    if (!document.querySelector(".dialog_text")) break;
    for (let i = 0; i <= 28; i++) tick();
    pages.push(shown());
    assert.ok(pages.length <= 2);
  }
  await finished;
  assert.equal(
    pages.join(""),
    "谢谢你一直照顾我。我会珍惜我们共度的每一个时刻。♥",
  );
}

async function verifyOutdoorControls(s) {
  const game = s.evaluate("App");
  const activities = s.evaluate("Activities");
  const { document } = s.window;
  const outdoor = () => document.querySelector(".pocket-outdoor-controls");
  const verifyGroup = (side, names) => {
    const buttons = [
      ...outdoor().querySelectorAll(`.pocket-outdoor-${side} > button`),
    ];
    assert.deepEqual(
      buttons.map((button) => button.getAttribute("aria-label")),
      names,
    );
    for (const button of buttons) {
      assert.ok(button.classList.contains("slide-action"));
      assert.equal(button.textContent.trim(), "");
    }
  };
  const choose = async (label) => {
    await wait(0);
    const button = [
      ...game.getCurrentDisplay().querySelectorAll("button"),
    ].find((item) => item.textContent.trim() === label);
    assert.ok(button, label);
    button.click();
    await wait(0);
  };

  game.closeAllDisplays();
  game.temp.hasActiveDigSpot = true;
  game.handlers.open_care_menu();
  await choose("后院");
  assert.equal(game.currentScene, game.scene.garden);
  verifyGroup("left", ["花园", "吸引动物", "挖宝"]);
  verifyGroup("right", ["回屋"]);
  game.drawer.canvas.click();
  assert.equal(game.getCurrentDisplay(), undefined);
  const fadeScreen = game.fadeScreen;
  try {
    game.fadeScreen = ({ middleFn }) => middleFn();
    outdoor().querySelector('[aria-label="花园"]').click();
    assert.equal(game.currentScene, game.scene.garden_inner);
    assert.equal(
      document.querySelectorAll(".pocket-outdoor-controls").length,
      1,
    );
    verifyGroup("left", ["花园"]);
    verifyGroup("right", ["后院", "回屋"]);
    const backyard = outdoor().querySelector('[aria-label="后院"]');
    assert.match(backyard.querySelector("img").src, /backyard-gate\.svg$/u);
    backyard.click();
    assert.equal(game.currentScene, game.scene.garden);
    const attract = outdoor().querySelector(".pocket-outdoor-attract");
    assert.ok(attract.querySelector(".fa-paw"));
    assert.equal(attract.disabled, false);
    attract.click();
    await wait(0);
    assert.match(game.getCurrentDisplay().textContent, /放置食物/u);
    game.closeAllDisplays();
    const previousTreat = game.animals.treat;
    try {
      game.animals.treat = game.definitions.food.bread.sprite;
      attract.click();
      await wait(0);
      assert.match(game.getCurrentDisplay().textContent, /更换食物/u);
      game.closeAllDisplays();
    } finally {
      game.animals.treat = previousTreat;
    }
    outdoor().querySelector('[aria-label="花园"]').click();
    game.drawer.canvas.click();
    assert.equal(game.getCurrentDisplay(), undefined);
    outdoor().querySelector('[aria-label="花园"]').click();
    assert.match(game.getCurrentDisplay().textContent, /种植|plant/iu);
    game.closeAllDisplays();
    outdoor().querySelector(".pocket-outdoor-home").click();
    assert.equal(game.currentScene, game.scene.home);
    assert.equal(outdoor(), null);

    const previousAnimals = game.animals.list;
    try {
      game.animals.list =
        s.evaluate(`Array.from({ length: App.constants.MAX_ANIMALS },
        () => new AnimalDefinition({ sprite: ANIMAL_CHARACTERS[0] }))`);
      activities.goToGarden();
      verifyGroup("left", ["花园", "吸引动物", "挖宝"]);
      const fullAttract = outdoor().querySelector(".pocket-outdoor-attract");
      assert.equal(fullAttract.disabled, true);
      fullAttract.click();
      assert.equal(game.getCurrentDisplay(), undefined);
      outdoor().querySelector(".pocket-outdoor-home").click();
    } finally {
      game.animals.list = previousAnimals;
    }

    activities.goToGarden();
    game.reloadScene(true);
    outdoor().querySelector(".pocket-outdoor-home").click();
    assert.equal(game.currentScene, game.scene.home);
    assert.equal(outdoor(), null);
  } finally {
    game.fadeScreen = fadeScreen;
  }

  const animal = s.evaluate(`new AnimalDefinition({
    name: "Crown", nameOrigin: "player", sprite: ANIMAL_CHARACTERS[0],
  })`);
  game.animals.list.push(animal);
  assert.ok(
    !game.spawnedAnimals?.some((actor) => actor.animalDefinition === animal),
  );
  const openAnimals = async () => {
    game.closeAllDisplays();
    game.handlers.open_care_menu();
    await choose("动物");
  };
  await openAnimals();
  await choose("当前增益");
  assert.ok(game.getCurrentDisplay().querySelector(".gameplay-buff-container"));
  await openAnimals();
  await choose("Crown");
  game.pet.inventory.food = { bread: 2 };
  const happiness = animal.stats.current_happiness;
  await choose("喂食");
  game.getCurrentDisplay().querySelector("#accept-btn").click();
  assert.equal(game.pet.inventory.food.bread, 1);
  assert.ok(animal.stats.current_happiness > happiness);
  assert.equal(game.currentScene, game.scene.home);
  await openAnimals();
  await choose("Crown");
  const fedHappiness = animal.stats.current_happiness;
  await choose("玩耍");
  assert.ok(animal.stats.current_happiness > fedHappiness);
  await openAnimals();
  await choose("Crown");
  await choose("放归");
  await choose("是");
  assert.ok(!game.animals.list.includes(animal));
  assert.equal(game.currentScene, game.scene.home);
}

async function verifyGardenTranslations(s, language) {
  const game = s.evaluate("App");
  const { AGE } = s.evaluate("Plant");
  const display = () => game.getCurrentDisplay();
  const text = () => display().textContent.trim();
  const translate = (label) =>
    game.translateText(label, { protectExactName: false });
  const choose = async (source) => {
    const label = translate(source);
    const button = [...display().querySelectorAll("button")].find(
      (item) => item.textContent.trim() === label,
    );
    assert.ok(button, language + " missing " + label);
    button.click();
    await wait(0);
  };
  const openMenu = async () => {
    game.closeAllDisplays();
    const garden = [
      ...s.window.document.querySelectorAll(".pocket-outdoor-tools button"),
    ].find(
      (button) => button.getAttribute("aria-label") === translate("Garden"),
    );
    assert.ok(garden, language + " garden control");
    garden.click();
    await wait(0);
  };
  const traditional = [
    /種子.*集市/su,
    /種子.*\(×1\)/su,
    /1 小時 1 分鐘/u,
    /確定移除.*已枯萎.*嗎？/su,
    /確定清理所有枯死的植物嗎？/u,
  ];
  const [noSeed, seedCount, growthTime, removeOne, removeAll] = {
    "zh-CN": [
      /种子.*集市/su,
      /种子.*\(×1\)/su,
      /1 小时 1 分钟/u,
      /确定移除.*已枯萎.*吗？/su,
      /确定清理所有枯死的植物吗？/u,
    ],
    "zh-TW": traditional,
    "zh-HK": traditional,
    en: [
      /don't have any seeds.*market/su,
      /CABBAGE seeds\s+\(x1\)/u,
      /1 hour and 1 minute/u,
      /Are you sure you want to remove cabbage \(wilted\)\?/u,
      /Are you sure you want to remove all dead plants\?/u,
    ],
    ja: [
      /種を持っていません.*市場/su,
      /キャベツの種.*\(×1\)/su,
      /1時間1分/u,
      /キャベツ（枯れた）を取り除きますか？/u,
      /枯れた植物をすべて取り除きますか？/u,
    ],
    ko: [
      /씨앗이 없어요.*시장/su,
      /양배추 씨앗.*\(×1\)/su,
      /1시간 1분/u,
      /양배추\(시들었어요\) 식물을 제거할까요\?/u,
      /말라 죽은 식물을 모두 제거할까요\?/u,
    ],
  }[language];

  game.closeAllDisplays();
  game.pet.inventory.seeds = {};
  game.pet.inventory.harvests = {};
  s.evaluate("Activities.goToInnerGarden()");
  await openMenu();
  await choose("plant");
  assert.match(text(), noSeed, language);

  const petName = game.petDefinition.name;
  game.petDefinition.name = "cabbage";
  game.pet.inventory.seeds.cabbage = 1;
  await openMenu();
  await choose("plant");
  assert.match(display().querySelector(".slider-item").textContent, seedCount);
  const plantButton = display().querySelector("#accept-btn");
  assert.equal(plantButton.textContent.trim(), translate("Plant"));
  plantButton.click();
  assert.equal(game.pet.inventory.seeds.cabbage, 0);
  const crop = game.plants[0];
  assert.equal(crop.name, "cabbage");
  const previousWatering = crop.lastWatered;
  const originalWait = game.wait;
  try {
    game.wait = async () => {};
    await openMenu();
    await choose("water");
  } finally {
    game.wait = originalWait;
  }
  assert.ok(crop.lastWatered > previousWatering);
  crop.lastGrowthTime =
    s.window.Date.now() - crop.getStatDurations().growthDelay + 3_665_000;
  await openMenu();
  await choose("stats");
  await choose(crop.name);
  assert.match(text(), growthTime, language);

  crop.age = AGE.grown;
  await openMenu();
  await choose("harvest");
  await choose(crop.name);
  const tally = game.pet.inventory.harvests.cabbage;
  assert.ok(tally >= 3);
  const harvest = display().querySelector(".surface-stylized");
  assert.ok(harvest.querySelector("c-sprite"));
  assert.ok(harvest.textContent.includes(translate(crop.name)));
  assert.ok(harvest.textContent.includes("(x" + tally + ")"));
  await choose("ok");
  assert.equal(game.plants.length, 0);

  await openMenu();
  await choose("inventory");
  display().querySelector("[data-popup]").click();
  await wait(0);
  const popup = s.window.document.querySelector(".screen-wrapper .popup");
  assert.ok(popup.textContent.includes(translate(crop.name)));
  assert.equal(popup.querySelector("b").textContent, `x${tally}`);
  popup.remove();

  s.evaluate(`App.plants.push(
    new Plant({ name: "cabbage", age: Plant.AGE.dead }),
    new Plant({ name: "tomato", age: Plant.AGE.dead })
  )`);
  await openMenu();
  await choose("remove");
  await choose("cabbage");
  assert.match(text(), removeOne, language);
  await choose("yes");
  assert.deepEqual(
    Array.from(game.plants, (plant) => plant.name),
    ["tomato"],
  );
  await openMenu();
  await choose("remove");
  await choose("Dead ones");
  assert.match(text(), removeAll, language);
  await choose("yes");
  assert.equal(game.plants.length, 0);
  game.petDefinition.name = petName;
}

async function verifyMarketTranslations(s, language) {
  const game = s.evaluate("App");
  const { document } = s.window;
  const display = () => game.getCurrentDisplay();
  const translate = game.translateText;
  const choose = async (source) => {
    const label = translate(source);
    const button = [...display().querySelectorAll("button")].find(
      (item) => item.textContent.trim() === label,
    );
    assert.ok(button, language + " missing " + label);
    button.click();
    await wait(0);
  };
  const openMarket = async () => {
    game.closeAllDisplays();
    game.handlers.open_market_menu();
    await wait(0);
  };
  const traditional = ["金幣不足!", "缺貨", "心形牛排", /帶 ★ 的特殊物品/u];
  const [shortfall, soldOut, steak, sellTip] = {
    "zh-CN": ["金币不足!", "缺货", "心形牛排", /带 ★ 的特殊物品/u],
    "zh-TW": traditional,
    "zh-HK": traditional,
    en: [
      "Don't have enough money!",
      "OUT OF STOCK",
      "HEART BEEF",
      /sell special items \(★\)/u,
    ],
    ja: [
      "お金が足りません！",
      "売り切れ",
      "ハート形のステーキ",
      /★付きの特別な品/u,
    ],
    ko: ["돈이 부족해요!", "품절", "하트 모양 스테이크", /★ 표시가 붙은/u],
  }[language];

  game.pet.inventory.food = {};
  game.pet.inventory.seeds = {};
  const originalSalesDay = game.isSalesDay;
  const originalStock = game.getOutOfStockCounter;
  const originalName = game.petDefinition.name;
  try {
    game.isSalesDay = () => true;
    game.getOutOfStockCounter = () => () => false;
    for (const [menu, category, item, label] of [
      ["purchase food", "food", "heart beef", steak],
      ["purchase seeds", "seeds", "tomato", translate("TOMATO seeds (x0)")],
    ]) {
      game.pet.stats.gold = 0;
      await openMarket();
      await choose(menu);
      const slider = display();
      if (category === "food") {
        slider.querySelector(".top-slot.right").click();
        await wait(0);
        await choose("HEART BEEF");
      }
      const itemText = slider.querySelector(".slider-item").textContent;
      assert.ok(itemText.replace(/\s+/g, " ").includes(label), itemText);
      assert.equal(
        slider.querySelector(".sales-notice").textContent,
        translate("DISCOUNT DAY!"),
      );
      const accept = slider.querySelector("#accept-btn");
      assert.equal(accept.textContent, translate("Purchase"));
      game.petDefinition.name = "Don't have enough money!";
      accept.click();
      await wait(0);
      const popup = document.querySelector(".screen-wrapper .popup");
      assert.equal(popup.textContent.trim(), shortfall, language);
      assert.equal(game.pet.stats.gold, 0);
      assert.equal(game.pet.inventory[category][item], undefined);
      popup.close();
      game.petDefinition.name = originalName;
      game.pet.stats.gold = 100;
      accept.click();
      await wait(0);
      assert.equal(game.pet.inventory[category][item], 1);
      assert.ok(game.pet.stats.gold < 100);
    }

    game.getOutOfStockCounter = () => () => true;
    await openMarket();
    await choose("purchase food");
    assert.equal(display().querySelector(".red-label").textContent, soldOut);
    assert.ok(display().querySelector("#accept-btn").disabled);

    await openMarket();
    await choose("sell");
    assert.match(display().textContent, sellTip, language);
    game.isSalesDay = () => false;
    game.pet.inventory.food.bread = 2;
    game.petDefinition.name = "BREAD";
    await choose("food");
    display().querySelector(".top-slot.right").click();
    await wait(0);
    const bread = translate("BREAD", { protectExactName: false });
    await choose(bread);
    const sellCard = display().querySelector(".slider-item");
    assert.ok(
      sellCard.textContent.includes(
        translate("BREAD (x2)", { protectExactName: false }),
      ),
    );
    assert.ok(sellCard.querySelector(".fa-angle-right"));
    const sell = display().querySelector("#accept-btn");
    assert.equal(sell.textContent, translate("Sell"));
    const wallet = game.pet.stats.gold;
    sell.click();
    await wait(0);
    assert.equal(game.pet.inventory.food.bread, 1);
    assert.ok(game.pet.stats.gold > wallet);

    game.closeAllDisplays();
    game.petDefinition.name = "Eat";
    game.handlers.open_food_list({ filterType: "food" });
    await wait(0);
    assert.equal(
      display().querySelector("#accept-btn").textContent,
      {
        "zh-CN": "进食",
        "zh-TW": "進食",
        "zh-HK": "進食",
        en: "Eat",
        ja: "食べる",
        ko: "먹기",
      }[language],
    );
  } finally {
    game.isSalesDay = originalSalesDay;
    game.getOutOfStockCounter = originalStock;
    game.petDefinition.name = originalName;
  }
}

async function verifyMallTranslations(s, language) {
  const game = s.evaluate("App");
  const { document } = s.window;
  const display = () => game.getCurrentDisplay();
  const translate = game.translateText;
  const findButton = (source) => {
    const label = translate(source);
    return [...display().querySelectorAll("button")].find((item) => {
      const title = [...item.childNodes]
        .filter((node) => node.nodeType === 3)
        .map((node) => node.textContent)
        .join("")
        .trim();
      const rendered = title || item.textContent.trim();
      return (
        rendered === label || (language === "en" && rendered === label + "…")
      );
    });
  };
  const choose = async (source) => {
    const button = findButton(source);
    assert.ok(button, language + " missing " + source);
    button.click();
    await wait(0);
  };
  const openMall = async (department) => {
    game.closeAllDisplays();
    game.handlers.open_mall_activity_list();
    await wait(0);
    await choose(department);
  };
  const openCatalog = async () => {
    display().querySelector(".top-slot.right").click();
    await wait(0);
  };
  const openLivingRoom = async () => {
    await openMall("redécor room");
    await choose("living room");
    await choose("Pre-furnished");
  };
  const accept = async () => {
    const button = display().querySelector("#accept-btn");
    button.click();
    await wait(0);
  };
  const checkPopup = (expected) => {
    const popup = document.querySelector(".screen-wrapper .popup");
    assert.equal(popup.textContent.trim(), expected, language);
    popup.close();
  };

  const traditional = [
    "金幣不足!",
    "已擁有",
    "你已經擁有這件傢俱。",
    "你已經擁有這件飾品。",
  ];
  const [shortfall, owned, alreadyFurniture, alreadyAccessory] = {
    "zh-CN": [
      "金币不足!",
      "已拥有",
      "你已经拥有这件家具。",
      "你已经拥有这件饰品。",
    ],
    "zh-TW": traditional,
    "zh-HK": traditional,
    en: [
      "Don't have enough money!",
      "OWNED",
      "You already own the this furniture!",
      "You already own this accessory",
    ],
    ja: [
      "お金が足りません！",
      "所持済み",
      "この家具はすでに持っています。",
      "このアクセサリーはすでに持っています。",
    ],
    ko: [
      "돈이 부족해요!",
      "보유 중",
      "이미 가지고 있는 가구예요.",
      "이미 가지고 있는 장신구예요.",
    ],
  }[language];
  game.ownedFurniture.length = 0;
  game.pet.inventory.accessory = {};
  game.pet.inventory.item = {};
  for (const [department, item, hasItem, alreadyOwned] of [
    [
      "Buy furniture",
      "MUSHROOM LAMP",
      () => game.ownedFurniture.some(({ id }) => id === "mushroom_lamp"),
      alreadyFurniture,
    ],
    [
      "buy accessories",
      "CROWN",
      () => game.pet.inventory.accessory.crown,
      alreadyAccessory,
    ],
    ["buy items", "RATTLE", () => game.pet.inventory.item.rattle],
  ]) {
    game.pet.stats.gold = 0;
    await openMall(department);
    await openCatalog();
    await choose(item);
    const card = display().querySelector(".slider-item");
    assert.ok(card.textContent.includes(translate(item)), item);
    assert.ok(card.querySelector("img, c-sprite"), item);
    assert.equal(
      display().querySelector("#accept-btn").textContent,
      translate("Purchase"),
    );
    await accept();
    checkPopup(shortfall);
    assert.ok(!hasItem());
    assert.equal(game.pet.stats.gold, 0);

    game.pet.stats.gold = 1000;
    await accept();
    assert.ok(hasItem());
    const balance = game.pet.stats.gold;
    assert.ok(balance < 1000);
    if (alreadyOwned) {
      assert.equal(
        display().querySelector(".slider-item b").textContent.trim(),
        owned,
      );
      await accept();
      checkPopup(alreadyOwned);
      assert.equal(game.pet.stats.gold, balance);
    }
  }

  for (const unlocked of [false, true]) {
    game.setRecord("unlock_cloof", unlocked);
    await openMall("buy accessories");
    await openCatalog();
    assert.equal(Boolean(findButton("CLOOF")), unlocked, language);

    game.setRecord("bg_silky_retreat", unlocked);
    await openLivingRoom();
    await openCatalog();
    assert.equal(Boolean(findButton("SILKY RETREAT")), unlocked, language);
  }

  game.scene.home.image = game.definitions.room_background.blue.image;
  await openLivingRoom();
  await openCatalog();
  await choose("BLUE");
  await accept();
  checkPopup(translate("You already own this room"));

  game.closeAllDisplays();
  game.handlers.open_item_list(false);
  await wait(0);
  await accept();
  checkPopup(
    translate(
      `This item is not appropriate for ${game.petDefinition.name}'s age!`,
    ),
  );
}

async function verifyShopDescriptions(s, language, open, button) {
  const game = s.evaluate("App");
  const { document, Event } = s.window;
  const pet = game.petDefinition;
  const { name } = pet;
  const { harvests } = pet.inventory;
  const translate = (source, context) =>
    game.translateText(source, { context, protectExactName: false });
  const display = () => game.getCurrentDisplay();

  try {
    pet.inventory.harvests = Object.fromEntries(
      Object.keys(game.definitions.plant).map((crop) => [crop, 3]),
    );
    const [recipeName] = Object.entries(game.definitions.food).find(
      ([, food]) => food.cookableOnly && !food.nonCraftable,
    );
    pet.name = recipeName;
    await open("open_feeding_menu");
    button(translate("cook")).click();
    await wait(0);
    button(translate("harvests")).click();
    await wait(0);
    const recipe = display().querySelector("button .badge.gold");
    assert.ok(recipe, language + " special recipe");
    recipe.closest("button").click();
    await wait(0);
    const amount = display().querySelector('input[type="range"]');
    amount.value = "2";
    amount.dispatchEvent(new Event("input"));
    display().querySelector("button #cook-amount").closest("button").click();
    await wait(0);
    const cooking = display().querySelector(".surface-stylized");
    assert.equal(
      cooking.querySelector("b").textContent,
      "★ " + translate(recipeName),
    );
    assert.equal(
      cooking.querySelector("span").textContent,
      language === "en" ? "x2" : "×2",
    );
    assert.ok(cooking.querySelector("c-sprite"));
    assertLocalizedUiText(
      cooking.textContent.replace(/x2/, ""),
      language,
      "cooking confirmation",
    );

    cooking.querySelector("#effects").click();
    await wait(0);
    assert.ok(display().textContent.includes(translate(recipeName)));
    assertLocalizedUiText(display().textContent, language, "food effects");

    const [room] = Object.entries(game.definitions.room_background).find(
      ([, definition]) => definition.isCraftable,
    );
    pet.name = room.toUpperCase();
    pet.inventory.harvests = {};
    await open("open_craftables_list");
    const slider = display();
    slider.querySelector(".top-slot.right").click();
    await wait(0);
    button(translate(pet.name, "room")).click();
    await wait(0);
    assert.equal(
      slider.querySelector(".slider-item > small").textContent,
      translate("room"),
    );
    slider.querySelector("#accept-btn").click();
    await wait(0);
    const popup = document.querySelector(".screen-wrapper .popup");
    assert.equal(
      popup.textContent.trim(),
      translate("You cannot craft this room due to missing ingredients"),
    );
    assertLocalizedUiText(popup.textContent, language, "missing materials");
  } finally {
    pet.name = name;
    pet.inventory.harvests = harvests;
    game.closeAllDisplays();
  }
}

async function verifyRestaurantTranslations(s, language) {
  const game = s.evaluate("App");
  const { document } = s.window;
  const traditional = [
    "餐廳",
    "歡迎！",
    "想點些什麼？",
    "點餐",
    "金幣不足!",
    "請慢用！",
  ];
  const [restaurant, welcome, question, order, shortfall, enjoy] = {
    "zh-CN": [
      "餐厅",
      "欢迎！",
      "想点些什么？",
      "点餐",
      "金币不足!",
      "请慢用！",
    ],
    "zh-TW": traditional,
    "zh-HK": traditional,
    en: [
      "Restaurant",
      "Welcome!",
      "What can I get you?",
      "Order",
      "Don't have enough money!",
      "Enjoy!",
    ],
    ja: [
      "レストラン",
      "ようこそ！",
      "ご注文はお決まりですか？",
      "注文する",
      "お金が足りません！",
      "どうぞ！",
    ],
    ko: [
      "식당",
      "어서 오세요!",
      "무엇을 주문하시겠어요?",
      "주문하기",
      "돈이 부족해요!",
      "맛있게 드세요!",
    ],
  }[language];
  const restoreTimeline = s.evaluate(`(() => {
    const original = TimelineDirector;
    TimelineDirector = class extends original {
      moveTo = async () => {};
      jumpTo = async () => {};
      bob = async () => {};
      static wait = async () => {};
    };
    return () => { TimelineDirector = original; };
  })()`);
  const originalCheering = game.pet.playCheeringAnimation;
  const bubbles = () => [...document.querySelectorAll(".message-bubble")];
  try {
    game.pet.playCheeringAnimation = (finish) => finish?.();
    game.closeAllDisplays();
    game.pet.stats.gold = 0;
    game.pet.stats.current_hunger = 10;
    await game.handlers.open_activity_list();
    game.getCurrentDisplay().querySelector("#list").click();
    await wait(0);
    const restaurantEntry = Array.from(
      game.getCurrentDisplay().querySelectorAll("button"),
    ).find(
      (button) =>
        button.textContent.trim().replace(/^#\d+\s+/u, "") === restaurant,
    );
    assert.ok(restaurantEntry, language);
    restaurantEntry.click();
    await wait(0);
    assert.equal(
      document.querySelector("#activity-name").textContent,
      restaurant,
    );
    document.querySelector("#apply").click();
    await wait(0);
    assert.deepEqual(
      bubbles().map((bubble) => bubble.textContent),
      [welcome, question],
    );
    assert.ok(
      bubbles().every((bubble) => bubble.querySelector(".message-bubble_icon")),
    );
    const menu = game.getCurrentDisplay();
    const accept = menu.querySelector("#accept-btn");
    assert.equal(accept.textContent, order);
    assert.ok(menu.querySelector(".slider-item c-sprite"));
    accept.click();
    await wait(0);
    const popup = document.querySelector(".screen-wrapper .popup");
    assert.equal(popup.textContent.trim(), shortfall);
    assert.equal(game.pet.stats.gold, 0);
    assert.equal(game.pet.stats.current_hunger, 10);
    popup.close();

    game.pet.stats.gold = 1000;
    accept.click();
    await wait(0);
    assert.ok(game.pet.stats.gold < 1000);
    assert.ok(game.pet.stats.current_hunger > 10);
    assert.equal(bubbles().at(-1).textContent, enjoy);
    assert.equal(
      document.querySelector(".screen-wrapper .generic-slider-container"),
      null,
    );
    assert.equal(
      document.querySelector("#activity-name").textContent,
      restaurant,
    );
  } finally {
    restoreTimeline();
    game.pet.playCheeringAnimation = originalCheering;
    game.closeAllDisplays();
  }
}

async function verifyMiniGameTranslations(s, language, open) {
  const game = s.evaluate("App");
  const { document } = s.window;
  const originalPopup = game.displayPopup;
  const artwork = (element) =>
    [...element.querySelectorAll("i, img, c-sprite")]
      .map((node) =>
        [
          node.getAttribute("src") ?? node.className,
          node.getAttribute("index"),
        ].join("|"),
      )
      .sort();
  let original;
  let popup;
  game.displayPopup = (content) => {
    original = document.createElement("template");
    original.innerHTML = content;
    popup = originalPopup.call(game, content);
    return popup;
  };
  const verifyPopup = async (show, label) => {
    popup = null;
    show();
    const context = language + " " + label;
    assert.ok(popup, context);
    await wait(0);
    const message = popup.textContent.trim();
    assert.ok(message, context);
    if (language === "en") assert.match(message, /[a-z]/i, context);
    else assert.doesNotMatch(message, /[a-z]/i, context);
    assert.deepEqual(artwork(popup), artwork(original.content), context);
    popup.remove();
    return message;
  };

  try {
    await open("open_school_activity_list");
    const classes = game.getCurrentDisplay()._listItems;
    assert.equal(classes.length, 3);
    for (const group of classes) {
      const lessons = group.onclick()._listItems;
      assert.equal(lessons.length, 2);
      for (const lesson of lessons)
        await verifyPopup(() => lesson.onclick(), lesson.name);
      game.getCurrentDisplay().close();
    }

    await open("open_game_list");
    const games = game.getCurrentDisplay()._listItems;
    assert.equal(games.length, 11);
    for (const entry of games)
      await verifyPopup(() => entry.onclick(), entry.name);

    await open("open_underworld_menu");
    const trickOrTreat = game
      .getCurrentDisplay()
      ._listItems.find((entry) => entry.name.startsWith("Trick or Treat"));
    assert.ok(trickOrTreat, language);
    const tutorial = await verifyPopup(
      () => trickOrTreat.onclick(),
      "Trick or Treat",
    );
    if (language.startsWith("zh-"))
      assert.equal(
        tutorial,
        language === "zh-CN" ? "用二段跳集齐同时躲开" : "用二段跳集齊同時躲開",
      );

    for (const [label, icon] of [
      ["Correct", "check"],
      ["Incorrect", "times"],
    ])
      await verifyPopup(
        () => game.displayPopup(label + " " + game.getIcon(icon)),
        label,
      );
  } finally {
    game.displayPopup = originalPopup;
    game.closeAllDisplays();
  }
}

async function verifyDynamicDialogTranslations(s, language, open, button) {
  const { document } = s.window;
  const game = s.evaluate("App");
  const pet = game.petDefinition;
  const { family, traits, name } = pet;
  const { favorites, gold, current_fun } = pet.stats;
  const bread = pet.inventory.food.bread;
  const display = () => game.getCurrentDisplay();
  const popup = () => document.querySelector(".screen-wrapper .popup");
  const verifyText = (element, label, names = []) => {
    assert.ok(element, language + " " + label);
    const text = names
      .reduce((value, name) => value.replaceAll(name, ""), element.textContent)
      .trim();
    assert.ok(text, language + " " + label);
    if (language === "en") assert.match(text, /[a-z]/i, label);
    else assert.doesNotMatch(text, /[a-z]/i, language + " " + label);
  };
  const friend = s.evaluate(
    'new PetDefinition({ name: "Garden & 星", nameOrigin: "player", sprite: PET_ADULT_CHARACTERS[0] })',
  );
  friend.stats.is_ghost = s.evaluate("PetDefinition.GHOST_TYPE.angel");
  pet.friends.push(friend);

  try {
    pet.stats.favorites = {
      food: game.definitions.food.bread.sprite,
      treat: game.definitions.food.jelly.sprite,
    };
    pet.traits = Object.keys(game.definitions.traits);
    await open("open_profile");
    const icons = [...display().querySelectorAll("[data-popup]")];
    assert.equal(icons.length, 5 + pet.traits.length);
    for (const icon of icons) {
      icon.click();
      await wait(0);
      verifyText(popup(), icon.dataset.popup);
      popup().remove();
    }

    game.closeAllDisplays();
    const office = game.definitions.rabbit_hole_activities.find(
      ({ name }) => name === "Office Work",
    );
    game.handlers.finalize_work(office);
    await wait(0);
    const wages = display().querySelector(".surface-stylized");
    const avatar = wages.querySelector(".persona-avatar");
    assert.equal(avatar.querySelector("[translate=no]").textContent, name);
    assert.ok(avatar.querySelector("c-sprite"));
    assert.match(wages.textContent, /400/u);
    verifyText(wages, "work payout", [name]);

    pet.family = [[game.minimalizePetDef(friend), game.minimalizePetDef(pet)]];
    for (const archived of [false, true]) {
      game.closeAllDisplays();
      game.handlers.open_family_tree(pet, archived);
      await wait(0);
      const panel = display()
        .querySelector(".family-tree__member-container")
        .closest(".surface-stylized").nextElementSibling;
      assert.equal(panel.querySelectorAll("b").length, 2);
      assert.match(panel.textContent, /2/);
      verifyText(panel, archived ? "archived family" : "current family");
      assert.ok(display().textContent.includes(friend.name));
    }

    game.closeAllDisplays();
    game.handlers.open_friends_list(null, (entry) => entry === friend);
    await wait(0);
    button(friend.name).click();
    await wait(0);
    button(game.translateText("Friend profile")).click();
    await wait(0);
    const profile = display();
    verifyText(profile.querySelector(".stats-label"), "friendship");
    const angel = profile.querySelector('img[src$="/angel_icon.png"]');
    assert.ok(angel);
    verifyText(angel.parentElement, "angel icon");
    profile.close();
    friend.stats.player_friendship = 100;
    button(game.translateText("Be converted")).click();
    await wait(0);
    const transformation = display().querySelector(".surface-stylized");
    assert.ok(transformation.querySelector('img[src$="/angel_icon.png"]'));
    verifyText(transformation, "transform confirmation");

    game.closeAllDisplays();
    game.handleInputCode(`setchar:${friend.sprite}`);
    await wait(0);
    const appearance = display().querySelector(".surface-stylized");
    assert.equal(
      appearance.querySelector("c-sprite").getAttribute("src"),
      friend.sprite,
    );
    verifyText(appearance, "change appearance");

    game.closeAllDisplays();
    pet.name = "bread";
    game.handleInputCode("give_food_once:bread|3");
    await wait(0);
    assert.equal(pet.inventory.food.bread, (bread ?? 0) + 3);
    assert.match(popup().querySelector("b").textContent, /3/);
    verifyText(popup(), "redeem food");
  } finally {
    Object.assign(pet, { family, traits, name });
    Object.assign(pet.stats, { favorites, gold, current_fun });
    if (bread === undefined) delete pet.inventory.food.bread;
    else pet.inventory.food.bread = bread;
    pet.friends.splice(pet.friends.indexOf(friend), 1);
    game.closeAllDisplays();
  }
}

function assertLocalizedUiText(text, language, label) {
  assert.ok(text.trim(), label);
  if (language === "en") assert.match(text, /[a-z]/i, label);
  else assert.doesNotMatch(text, /[a-z]/i, `${language} ${label}`);
}

async function verifyCareAndGrowthTranslations(s, language, open, button) {
  const {
    App: game,
    Activities: activities,
    moment,
  } = s.evaluate("({ App, Activities, moment })");
  const { document } = s.window;
  const pet = game.petDefinition;
  const {
    name,
    friends,
    lifeStage,
    sprite,
    evolutionMode,
    getNextBirthdayDate,
  } = pet;
  const { feed, triggerScriptedState } = game.pet;
  const { birthday, goToFortuneTeller } = activities;
  const stats = { ...pet.stats };
  const medicine = pet.inventory.food.medicine;
  const display = () => game.getCurrentDisplay();
  const popup = () => document.querySelector(".screen-wrapper .popup");
  const dialog = () => display().querySelector(".surface-stylized");
  const translate = (source) =>
    game.translateText(source, { protectExactName: false });
  const choose = async (source, container = display()) => {
    button(translate(source), container).click();
    await wait(0);
  };
  const verifyNames = (element, names, label) => {
    assert.ok(element, label);
    const copy = element.cloneNode(true);
    const labels = [
      ...copy.querySelectorAll('.pocket-dialog-pet-name[translate="no"]'),
    ];
    assert.deepEqual(
      labels.map((label) => label.textContent),
      names,
      `${language} ${label}: ${element.innerHTML}`,
    );
    for (const label of labels) label.remove();
    assert.equal(copy.querySelector("em"), null);
    assertLocalizedUiText(copy.textContent, language, label);
  };
  const openBirthday = async () => {
    await open("open_phone");
    const app = [...display().querySelectorAll(".phone-app")].find(
      (entry) =>
        entry.querySelector(".ellipsis").textContent.trim() ===
        translate("have bday"),
    );
    assert.ok(app, language + " birthday action");
    assert.ok(app.querySelector(".fa-cake"));
    app.querySelector("button").click();
    await wait(0);
  };
  const parent = s.evaluate("new PetDefinition({ name: 'Family' })");
  parent.stats.is_player_family = true;
  const friend = s.evaluate(
    'new PetDefinition({ name: "Cloud  <em> & ◆", nameOrigin: "player", sprite: PET_ADULT_CHARACTERS[0] })',
  );
  friend.lifeStage = s.evaluate("PetDefinition.LIFE_STAGE.adult");
  friend.stats.gender = pet.stats.gender === "mars" ? "venus" : "mars";
  const sameGenderFriend = s.evaluate(
    'new PetDefinition({ name: "Pebble", nameOrigin: "player", sprite: PET_ADULT_CHARACTERS[0] })',
  );
  sameGenderFriend.stats.gender = pet.stats.gender;

  try {
    pet.name = "Rain and  <em> & ◆";
    pet.friends = [parent, friend, sameGenderFriend];
    pet.lifeStage = s.evaluate("PetDefinition.LIFE_STAGE.adult");
    pet.evolutionMode = "classic";

    const doses = [];
    pet.inventory.food.medicine = 1;
    game.pet.feed = (sprite, amount, type) => {
      doses.push({ sprite, type });
      return true;
    };
    await choose("meds", await open("open_feeding_menu"));
    const giveMedicine = display().querySelector("#accept-btn");
    assert.equal(giveMedicine.textContent, translate("Eat"));
    assert.ok(display().querySelector(".slider-item c-sprite"));
    giveMedicine.click();
    assert.deepEqual(doses, [
      { sprite: game.definitions.food.medicine.sprite, type: "med" },
    ]);
    assert.equal(pet.inventory.food.medicine, 0);

    game.pet.triggerScriptedState = (_state, _duration, _delay, _force, done) =>
      done?.();
    for (const health of [1, 0.6, 0.4, 0.1]) {
      game.closeAllDisplays();
      pet.stats.current_health = pet.stats.max_health * health;
      activities.inviteDoctorVisit();
      await wait(0);
      verifyNames(popup(), [pet.name], "home doctor diagnosis");
    }
    game.pet.triggerScriptedState = triggerScriptedState;

    for (const copy of [
      "The parents aren't home before 16:00.",
      "Drop-off has ended for today.",
      "Drop off your pet now for their parents to look after until 8:00 tomorrow morning",
    ]) {
      assertLocalizedUiText(translate(copy), language, "parents' daycare");
    }
    assertLocalizedUiText(
      game.translateText("Okay", {
        context: "daycare",
        protectExactName: false,
      }),
      language,
      "daycare acknowledgement",
    );

    let parties = 0;
    activities.birthday = () => parties++;
    pet.getNextBirthdayDate = () => moment().add(2, "hours");
    await openBirthday();
    verifyNames(popup(), [pet.name], "next birthday countdown");
    assert.equal(
      popup().querySelector("b").textContent,
      moment.duration(2, "hours").humanize(),
    );
    assert.equal(parties, 0);
    pet.getNextBirthdayDate = () => moment().subtract(1, "minute");
    await openBirthday();
    verifyNames(dialog(), [pet.name], "birthday confirmation");
    await choose("yes");
    assert.equal(parties, 1);

    const previews = [];
    activities.goToFortuneTeller = (partner) => previews.push(partner);
    pet.stats.gold = 1000;
    await choose("Next Evolution", await open("open_fortune_teller"));
    verifyNames(dialog(), [pet.name], "next evolution preview");
    assert.equal(dialog().querySelectorAll("b").length, 2);
    await choose("yes ($100)");
    assert.deepEqual(previews, [undefined]);

    const fortuneMenu = await open("open_fortune_teller");
    const offspring = [...fortuneMenu.querySelectorAll("button")].find(
      (option) =>
        option.textContent
          .trim()
          .startsWith(
            language === "en" ? "Offspring" : translate("Offspring with ..."),
          ),
    );
    assert.ok(offspring, language + " offspring preview");
    offspring.click();
    const partnerList = [
      ...document.querySelectorAll(
        ".screen-wrapper > .generic-list-container:not(.confirm)",
      ),
    ].at(-1);
    assert.ok(partnerList && partnerList !== fortuneMenu);
    await wait(0);
    assert.doesNotMatch(partnerList.textContent, /Pebble/u);
    button(friend.name.replace(/\s+/g, " "), partnerList).click();
    await wait(0);
    verifyNames(dialog(), [friend.name, pet.name], "offspring preview");
    await choose("yes ($100)");
    assert.deepEqual(previews, [undefined, friend]);

    pet.evolutionMode = "random";
    pet.sprite = s.evaluate("PET_ADULT_CHARACTERS[0]");
    await choose("Next Evolution", await open("open_fortune_teller"));
    verifyNames(dialog(), [pet.name], "single evolution preview");
    assert.equal(dialog().querySelectorAll("b").length, 0);
    await choose("no");
  } finally {
    Object.assign(pet, {
      name,
      friends,
      lifeStage,
      sprite,
      evolutionMode,
      getNextBirthdayDate,
    });
    Object.assign(pet.stats, stats);
    if (medicine === undefined) delete pet.inventory.food.medicine;
    else pet.inventory.food.medicine = medicine;
    Object.assign(game.pet, { feed, triggerScriptedState });
    Object.assign(activities, { birthday, goToFortuneTeller });
    game.closeAllDisplays();
  }
}

async function verifyMissionAndAchievementRewards(s, language, open, button) {
  const {
    App: game,
    Missions: missions,
    PetDefinition,
  } = s.evaluate("({ App, Missions, PetDefinition })");
  const { document } = s.window;
  const { current, currentPts, currentStep, refreshTime } = missions;
  const pet = game.petDefinition;
  const { name, lifeStage } = pet;
  const gold = pet.stats.gold;
  const breadCount = pet.inventory.food.bread;
  const { records, gameEventsHistory, isDuringChristmas } = game;
  const pools = game.definitions.pools;
  const { food, items, accessories } = pools;
  const translate = (source) =>
    game.translateText(source, { protectExactName: false });
  const display = () => game.getCurrentDisplay();
  const popup = () => document.querySelector(".screen-wrapper .popup");

  try {
    game.closeAllDisplays();
    game.records = { ...records, times_patted: 150 };
    game.gameEventsHistory = { ...gameEventsHistory };
    delete game.gameEventsHistory.unlocked_pat_x_times_achievement;
    game.isDuringChristmas = () => true;
    pet.lifeStage = PetDefinition.LIFE_STAGE.teen;
    pet.name = "Eat food";
    missions.current = Object.keys(missions.TYPES).map((type) => ({
      type,
      counter: 0,
      targetCount: 1,
      pts: 25,
    }));
    missions.refreshTime = Date.now() + 2 * 60 * 60 * 1000;
    missions.currentPts = 125;
    missions.currentStep = 0;
    missions.done(missions.TYPES.food);
    assert.equal(missions.hasUnclaimedRewards(), 1);

    const menu = missions.openMenu();
    await wait(0);
    assertLocalizedUiText(menu.textContent, language, "mission list");
    assert.equal(
      [...menu.querySelectorAll(".list-text")].at(-1).textContent.trim(),
      {
        "zh-CN": "2 小时 后刷新",
        "zh-TW": "2 小時 後重新整理",
        "zh-HK": "2 小時 後刷新",
        en: "refreshes in 2 hours",
        ja: "2時間後に更新",
        ko: "2시간 뒤에 갱신",
      }[language],
    );
    const completed = [...menu.querySelectorAll("button")].find((entry) =>
      entry.textContent.includes(translate("Eat food")),
    );
    assert.ok(completed && !completed.disabled);
    assert.match(completed.textContent, /1\/1/);
    completed.click();
    assert.equal(missions.currentPts, 150);
    assert.equal(missions.hasUnclaimedRewards(), 0);
    assert.equal(menu.querySelector("#mission-pts").textContent, "150");

    const breadReward = pools.food().find((entry) => entry.name === "bread");
    pools.food = () => [{ ...breadReward, count: [3, 3] }];
    pools.items = () => [];
    pools.accessories = () => [];
    pet.name = "bread";
    menu.querySelector("[data-rewards]").click();
    await wait(0);
    const rewards = display();
    assertLocalizedUiText(rewards.textContent, language, "chest odds");
    assert.equal(rewards.querySelectorAll(".fa-flask").length, 9);
    const uncommonChest = [...rewards.querySelectorAll("button.large")].find(
      (entry) => entry.textContent.includes(translate("Uncommon Chest")),
    );
    assert.ok(uncommonChest);
    uncommonChest.click();
    await wait(0);
    const confirmation = display().querySelector(".surface-stylized");
    assert.ok(confirmation.querySelector(".fa-coins"));
    assert.match(confirmation.textContent, /125/);
    assertLocalizedUiText(
      confirmation.textContent,
      language,
      "chest confirmation",
    );
    button(translate("yes")).click();
    await wait(0);
    const reward = popup();
    assert.ok(reward.querySelector("c-sprite"));
    assert.match(reward.textContent, /×6/);
    assert.ok(reward.textContent.includes(translate("doubled!")));
    assertLocalizedUiText(reward.textContent, language, "chest reward");
    assert.equal(pet.inventory.food.bread, (breadCount ?? 0) + 6);
    assert.equal(missions.currentPts, 25);

    pet.name = "Pat! Pat! Pat!";
    const openAchievement = () => {
      const title = translate(pet.name);
      const entry = [...display().querySelectorAll("button")].find(
        (element) =>
          element.querySelector("small")?.textContent.trim() === title,
      );
      assert.ok(entry, language + " " + title);
      entry.click();
    };
    await open("open_achievements_list");
    openAchievement();
    await wait(0);
    const achievement = display().querySelector(".surface-stylized");
    assertLocalizedUiText(
      achievement.textContent,
      language,
      "achievement details",
    );
    button(translate("collect reward")).click();
    await wait(0);
    assert.equal(pet.stats.gold, gold + 150);
    assert.match(popup().textContent, /150/);
    assertLocalizedUiText(popup().textContent, language, "achievement reward");
    popup().remove();
    openAchievement();
    await wait(0);
    assert.ok(
      button(translate("reward collected")).classList.contains("disabled"),
    );
  } finally {
    Object.assign(missions, { current, currentPts, currentStep, refreshTime });
    Object.assign(pet, { name, lifeStage });
    pet.stats.gold = gold;
    if (breadCount === undefined) delete pet.inventory.food.bread;
    else pet.inventory.food.bread = breadCount;
    Object.assign(game, { records, gameEventsHistory, isDuringChristmas });
    Object.assign(pools, { food, items, accessories });
    game.closeAllDisplays();
  }
}

async function verifyMailDeliveryTranslations(s, language) {
  const {
    App: game,
    Activities,
    PetDefinition,
  } = s.evaluate("({ App, Activities, PetDefinition })");
  const { window } = s;
  const pet = game.petDefinition;
  const { lifeStage } = pet;
  const { has_received_school_invite, is_sleeping, is_revived_once } =
    pet.stats;
  const {
    userName,
    canProceed,
    queueEvent,
    records,
    currentScene,
    isDuringChristmas,
    isSalesDay,
  } = game;
  const { getMail } = Activities;
  const { isDuringScriptedState } = game.pet;
  const automaticAging = game.settings.automaticAging;
  const display = () => game.getCurrentDisplay();
  const translate = (source) =>
    game.translateText(source, { protectExactName: false });

  const deliver = async (eventKey) => {
    const timeout = window.setTimeout;
    let pending;
    game.queueEvent = (callback, key) => {
      assert.equal(key, eventKey);
      callback();
    };
    window.setTimeout = (callback) => {
      pending = callback;
    };
    try {
      game.onPeriodicUpdate();
    } finally {
      window.setTimeout = timeout;
    }
    assert.equal(typeof pending, "function", eventKey);
    pending();
    await wait(0);
  };

  try {
    game.closeAllDisplays();
    game.settings.automaticAging = false;
    game.records = { ...records, newspaper_delivery_ms: 0 };
    game.isDuringChristmas = () => true;
    game.isSalesDay = () => true;
    Activities.getMail = ({ onEndFn = game.handlers.show_newspaper } = {}) =>
      onEndFn();
    game.canProceed = (key) => key === "newspaper_delivery";
    pet.lifeStage = PetDefinition.LIFE_STAGE.child;
    pet.stats.has_received_school_invite = false;
    pet.stats.is_sleeping = false;
    game.userName = "Sky & <b>";
    await deliver("get_school_invitation");
    let letter = display();
    assert.ok(letter.querySelector(".fa-envelope"));
    assert.equal(
      letter.querySelector("h1:nth-child(2)").textContent,
      translate("Official School Invitation"),
    );
    assert.equal(
      letter.querySelector("footer").textContent,
      translate("School Administration"),
    );
    const body = letter.querySelector("span");
    assert.ok(body.textContent.includes(game.userName));
    assert.ok(body.textContent.includes(pet.name));
    assert.equal(body.querySelector("b"), null);
    assertLocalizedUiText(
      body.textContent.replace(game.userName, "").replace(pet.name, ""),
      language,
      "school invitation",
    );
    letter.querySelector("button").click();

    const petName = pet.name;
    pet.name = "Discount Day!";
    try {
      await deliver("newspaper_delivery");
    } finally {
      pet.name = petName;
    }
    const paper = display();
    assert.ok(paper.querySelector('img[src$="/newspaper_header_01.png"]'));
    assert.ok(paper.textContent.includes(translate("Discount Day!")));
    assert.ok(paper.textContent.includes(translate("Happy Xmas!")));
    assertLocalizedUiText(
      paper.querySelector(".inner-padding").textContent.replace("DayMail", ""),
      language,
      "newspaper",
    );
    paper.querySelector("button").click();

    delete game.records.thereminder;
    game.canProceed = () => false;
    game.currentScene = game.scene.home;
    pet.stats.is_revived_once = true;
    pet.stats.is_sleeping = true;
    game.pet.isDuringScriptedState = () => false;
    const NativeDate = window.Date;
    window.Date = class extends NativeDate {
      getHours() {
        return 3;
      }
    };
    try {
      game.onPeriodicUpdate();
    } finally {
      window.Date = NativeDate;
    }
    await wait(0);
    letter = display();
    const heading = letter.querySelector("h1:nth-child(2)");
    assert.equal(
      heading.textContent,
      translate("Beware. Visitor. and one who remains."),
    );
    assertLocalizedUiText(
      heading.textContent,
      language,
      "special letter heading",
    );
    assert.equal(
      heading.querySelectorAll(".random-letter-bounce").length,
      [...heading.textContent].length,
    );
    assert.match(letter.querySelector("span > div").textContent, /w░43337/);
    assert.equal(
      letter.querySelector("footer").textContent,
      translate("Your's truly, th░. ..igi▓.l"),
    );
    letter.querySelector("button").click();
  } finally {
    Object.assign(game, {
      userName,
      canProceed,
      queueEvent,
      records,
      currentScene,
      isDuringChristmas,
      isSalesDay,
    });
    Object.assign(pet.stats, {
      has_received_school_invite,
      is_sleeping,
      is_revived_once,
    });
    pet.lifeStage = lifeStage;
    game.settings.automaticAging = automaticAging;
    game.pet.isDuringScriptedState = isDuringScriptedState;
    Activities.getMail = getMail;
    display()?.querySelector(".letter .back-btn")?.click();
    game.closeAllDisplays();
  }
}

async function verifyLocalizedReviewFollowups(s, language) {
  const game = s.evaluate("App");
  const { document } = s.window;
  const display = () => game.getCurrentDisplay();
  const popup = () => document.querySelector(".screen-wrapper .popup");
  const localized = language !== "en";

  game.closeAllDisplays();
  game.handleInputCode("FRUITCOL");
  await wait(0);
  const reward = popup();
  assert.equal(reward.querySelectorAll("b").length, 2);
  assert.match(reward.textContent, /150.*50/su);
  assert.equal(
    reward.textContent.includes("Mission pts"),
    !localized,
    language,
  );
  reward.remove();

  const inventory = () =>
    Object.values(game.pet.inventory.food).reduce(
      (sum, amount) => sum + amount,
      0,
    );
  for (const [achievement, amount] of [
    ["harvest_cook_x_times", 10],
    ["camera_cook_x_times", 5],
  ]) {
    const previous = inventory();
    game.definitions.achievements[achievement].getReward();
    await wait(0);
    const message = popup();
    assert.equal(inventory() - previous, amount);
    assert.equal(
      message.querySelector("small").textContent,
      (localized ? "×" : "x") + amount,
    );
    assert.ok(message.querySelector("c-sprite"));
    message.remove();
  }

  game.handlers.open_works_list();
  const work = display();
  await wait(0);
  const job = [...work.querySelectorAll("small")].find(
    (label) =>
      label.querySelector("b")?.textContent === game.translateText("Logic"),
  );
  assert.ok(job, language);
  assert.doesNotMatch(job.textContent, /\d/u);
  assert.equal(job.textContent.includes("Requires high"), !localized);

  game.closeAllDisplays();
  game.handlers.open_rabbitholes_list();
  const travelMenu = display();
  await wait(0);
  const travel = [...travelMenu.querySelectorAll(".list-text i")].find(
    (element) => element.textContent.trim(),
  );
  assert.ok(travel, language);
  assert.equal(travel.textContent, game.translateText("Homeworld Getaway"));
  if (localized) {
    assert.equal(
      travel.parentElement.querySelector('[translate="no"]').textContent,
      game.petDefinition.name,
    );
  }

  game.closeAllDisplays();
  const skin = game.petDefinition.spriteSkin;
  try {
    game.petDefinition.spriteSkin = game.petDefinition.sprite;
    game.handlers.open_stuff_menu();
    const stuff = display();
    await wait(0);
    const appearance = [...stuff.querySelectorAll("button")].find((button) =>
      button.textContent
        .trim()
        .startsWith(game.translateText("change character")),
    );
    assert.ok(appearance, language);
    appearance.click();
    const characterMenu = display();
    await wait(0);
    const warning = characterMenu.querySelector(".list-text .blink");
    assert.ok(warning, language);
    assert.equal(
      warning.textContent.includes("backup your save file"),
      !localized,
    );
    assert.ok(characterMenu.querySelector('div[style="color: red;"] > b'));
  } finally {
    game.petDefinition.spriteSkin = skin;
    game.closeAllDisplays();
  }

  const originalWait = s.evaluate("TimelineDirector.wait");
  const originalRandom = s.window.Math.random;
  try {
    s.evaluate("TimelineDirector").wait = async () => {
      const draws = [0, 0, 0.03];
      s.window.Math.random = () => draws.shift() ?? 0.5;
    };
    await s.evaluate(
      'Activities.ghost_befriendingGame(new PetDefinition({name: "Tomato"}))',
    );
    await wait(0);
    const prompt = document.querySelector(
      '.message-bubble small[translate="no"]',
    );
    const questions = {
      "zh-CN": "Tomato 是……",
      "zh-TW": "Tomato 是……",
      "zh-HK": "Tomato 是……",
    };
    assert.equal(prompt.querySelector("b").textContent, "Tomato");
    assert.equal(
      prompt.textContent,
      questions[language] ?? "Tomato " + game.translateText("is..."),
    );
    const choices = [...prompt.closest(".display").querySelectorAll("button")];
    const translatedChoices = {
      "zh-CN": ["善良", "残忍", "贪婪"],
      "zh-TW": ["善良", "殘忍", "貪婪"],
      "zh-HK": ["善良", "殘忍", "貪婪"],
    };
    assert.deepEqual(
      choices.map((choice) => choice.textContent),
      translatedChoices[language] ??
        ["kind", "cruel", "greedy"].map((word) => game.translateText(word)),
    );
  } finally {
    s.evaluate("TimelineDirector").wait = originalWait;
    s.window.Math.random = originalRandom;
    game.closeAllDisplays();
  }
}

async function verifySocialFeed(s, language, open, button) {
  const game = s.evaluate("App");
  const { document, Math } = s.window;
  const pet = game.petDefinition;
  const posts = game.definitions.tweets.generic;
  const captions = [...posts];
  const originalName = pet.name;
  const originalFriends = pet.friends;
  const originalMood = game.pet.hasMoodlet;
  const originalRandomPet = game.getRandomPetDef;
  const originalTrait = pet.hasTrait;
  const originalRandom = Math.random;
  const originalSeen = game.temp.seenSocialMediaPosts;
  const originalStats = Object.fromEntries(
    [
      "current_fun",
      "current_expression",
      "current_endurance",
      "current_logic",
      "has_toothache",
    ].map((key) => [key, pet.stats[key]]),
  );
  const reader = s.evaluate('new PetDefinition({ name: "Daisychu" })');
  const readerName = language.startsWith("zh-") ? "黛西丘" : reader.name;
  const candidate = s.evaluate('new PetDefinition({ name: "Garden" })');
  const post = () => document.querySelector(".screen-wrapper .post-container");
  const translate = (text) =>
    game.translateText(text, { protectExactName: false });
  const checkPost = (source, author) => {
    assert.ok(post(), `${language} missing post ${source}`);
    const text = post().querySelector(".post-text").textContent;
    assert.equal(text, translate(source), `${language} ${source}`);
    if (language !== "en") assert.doesNotMatch(text, /[a-z▁]/i, source);
    assert.equal(text.includes("#"), source.includes("#"), source);
    assert.equal(post().querySelector(".post-header").textContent, author);
    assert.ok(post().querySelector(".post-profile-icon c-sprite"));
  };
  const toolbar = (label) => button(game.translateText(label));
  const openFeed = () => open("open_social_media");
  pet.name = "#sunny";
  pet.friends = [reader];
  try {
    assert.equal(captions.length, 33);
    for (const [index, entry] of captions.entries()) {
      posts.splice(0, posts.length, entry);
      game.temp.seenSocialMediaPosts = 0;
      if (index === 0) {
        await openFeed();
        toolbar("explore posts").click();
      } else {
        post().querySelector(".post-next").click();
      }
      await wait(0);
      checkPost(entry[0], readerName);
      assert.equal(game.temp.seenSocialMediaPosts, 1);
    }
    const likes = [];
    reader.increaseFriendship = (change) => likes.push(change);
    post().querySelector(".post-like").click();
    post().querySelector(".post-like").click();
    assert.equal(likes.length, 1);
    assert.ok(likes[0] >= 0.1 && likes[0] <= 0.4);

    game.temp.seenSocialMediaPosts = 11;
    post().querySelector(".post-next").click();
    await wait(0);
    assert.equal(post(), null);
    assert.equal(game.temp.seenSocialMediaPosts, 12);
    assert.equal(
      document.querySelector(".screen-wrapper .popup").textContent.trim(),
      translate("There are no more social media posts, comeback later!"),
    );

    posts.splice(
      0,
      posts.length,
      captions.find(([text]) => text === "#sunny"),
    );
    for (const [moods, toothache, text] of [
      [[], false, "#sunny"],
      [["hungry"], false, "Can go for a bite #hungy"],
      [["hungry", "sleepy"], false, "battery low, need a nap!"],
      [["hungry", "sleepy", "bored"], false, "Anyone wanna talk? #bored"],
      [["sick"], false, "Not feeling too good... #tummyache"],
      [
        ["hungry", "sleepy", "bored", "sick"],
        true,
        "Ate way too much snacks... #toothache",
      ],
    ]) {
      game.pet.hasMoodlet = (mood) => moods.includes(mood);
      pet.stats.has_toothache = toothache;
      await openFeed();
      toolbar("make post").click();
      await wait(0);
      checkPost(text, pet.name);
      assert.equal(post().querySelector(".post-next, .post-like"), null);
      assert.equal(game.temp.seenSocialMediaPosts, 12);
    }

    game.getRandomPetDef = () => candidate;
    pet.hasTrait = () => false;
    pet.name = "Bread";
    for (const [random, color, english, added] of [
      [0, "#ff6e74", "declined", false],
      [0.9, "#87cf00", "accepted", true],
      [0.9, null, "is already friends with", true],
    ]) {
      await openFeed();
      toolbar("find friends").click();
      await wait(0);
      game
        .getCurrentDisplay()
        .querySelector("button c-sprite")
        .closest("button")
        .click();
      await wait(0);
      const confirmation = game.getCurrentDisplay();
      assert.equal(
        confirmation.querySelector('span[translate="no"]').textContent,
        candidate.name,
      );
      assert.ok(confirmation.querySelector("c-sprite"));
      Math.random = () => random;
      toolbar("yes").click();
      Math.random = originalRandom;
      await wait(0);
      const popup = [...document.querySelectorAll(".screen-wrapper .popup")].at(
        -1,
      );
      const names = [...popup.querySelectorAll('span[translate="no"]')].map(
        (node) => node.textContent,
      );
      assert.deepEqual(
        names,
        color ? [candidate.name, pet.name] : [pet.name, candidate.name],
      );
      assert.equal(
        popup.querySelector("b[style]")?.getAttribute("style"),
        color ? `color: ${color}` : undefined,
      );
      assert.equal(popup.textContent.includes(english), language === "en");
      assert.equal(pet.friends.includes(candidate), added);
    }
  } finally {
    game.closeAllDisplays();
    posts.splice(0, posts.length, ...captions);
    pet.name = originalName;
    pet.friends = originalFriends;
    pet.hasTrait = originalTrait;
    Object.assign(pet.stats, originalStats);
    game.pet.hasMoodlet = originalMood;
    game.getRandomPetDef = originalRandomPet;
    game.temp.seenSocialMediaPosts = originalSeen;
    Math.random = originalRandom;
  }
}

async function verifyPhoneCalls(s, language, open, button) {
  const game = s.evaluate("App");
  const activities = s.evaluate("Activities");
  const { document, Math } = s.window;
  const phone = document.querySelector(".ringing-phone");
  const friend = s.evaluate('new PetDefinition({ name: "Bellatchi" })');
  const friendName =
    {
      "zh-CN": "贝拉奇",
      "zh-TW": "貝拉奇",
      "zh-HK": "貝拉奇",
    }[language] ?? friend.name;
  const originalFriends = game.petDefinition.friends;
  const originalName = game.petDefinition.name;
  const originalQueueEvent = game.queueEvent;
  const originalHangout = activities.talkingSequence;
  const originalRandom = Math.random;
  const queued = [];
  const hangouts = [];
  const cases = [
    [[0, 0], "Do you want to go hang out at the park?", "park"],
    [[0, 0.5], "Do you want to go hang out at the mall?", "mallInterior"],
    [
      [0, 0.9],
      "Do you want to go hang out at the game center?",
      "arcade_game01",
    ],
    [[0.9], "Can I come over to hang out?", null],
  ];

  game.petDefinition.friends = [friend];
  game.queueEvent = (callback) => queued.push(callback);
  activities.talkingSequence = (config) => hangouts.push(config);
  try {
    game.petDefinition.name = "social";
    await open("open_phone");
    const phoneLabels = Array.from(
      game.getCurrentDisplay().querySelectorAll(".phone-app span"),
    );
    assert.ok(
      phoneLabels.some(
        (label) =>
          label.textContent.trim() ===
          game.translateText("social", { protectExactName: false }),
      ),
    );
    const friendsMenu = phoneLabels.find(
      (label) => label.textContent.trim() === game.translateText("friends"),
    );
    assert.ok(friendsMenu, `${language} missing phone friends menu`);
    friendsMenu.parentElement.querySelector("button").click();
    await wait(0);
    button(friendName).click();
    await wait(0);
    button(game.translateText("Invite to play"));
    button(game.translateText("Hang out")).click();
    await wait(0);
    for (const label of ["friend's home", "your home", "the mall", "the beach"])
      button(game.translateText(label));

    game.closeAllDisplays();
    for (const [draws, source, scene] of [...cases, cases[0]]) {
      const reject = hangouts.length === cases.length;
      let next = 0;
      game.petDefinition.name = source;
      Math.random = () => draws[next++] ?? 0;
      game.handlers.receive_friend_call(friend);
      Math.random = originalRandom;
      assert.equal(phone.style.display, "");
      assert.equal(queued.length, 0);
      phone.click();
      await wait(0);
      assert.equal(phone.style.display, "none");
      const dialog = game.getCurrentDisplay();
      const quote = dialog.querySelector("q").textContent;
      assert.equal(
        quote,
        game.translateText(source, { protectExactName: false }),
        `${language} ${source}`,
      );
      assert.equal(quote === source, language === "en");
      assert.equal(
        dialog.querySelector('small[translate="no"]').textContent,
        friendName,
      );
      assert.ok(dialog.querySelector(".persona-avatar c-sprite"));
      button(game.translateText(reject ? "No" : "Yes")).click();
      if (reject) {
        assert.equal(queued.length, 0);
      } else {
        assert.equal(queued.length, 1);
        queued.shift()();
        const config = hangouts.at(-1);
        assert.equal(config.otherPetDef, friend);
        assert.equal(config.isPlayerHost, scene === null);
        assert.equal(config.scene, scene ? game.scene[scene] : undefined);
      }
    }
    assert.equal(hangouts.length, 4);
  } finally {
    game.queueEvent = originalQueueEvent;
    activities.talkingSequence = originalHangout;
    game.petDefinition.friends = originalFriends;
    game.petDefinition.name = originalName;
    Math.random = originalRandom;
    game.closeAllDisplays();
  }
}

async function verifyFriendActivities(s, language, open, button) {
  const game = s.evaluate("App");
  const activities = s.evaluate("Activities");
  const petPrototype = s.evaluate("Pet.prototype");
  const { Math, document } = s.window;
  const player = game.petDefinition;
  const friend = s.evaluate(
    'new PetDefinition({ name: "Garden  <em> & ◆", nameOrigin: "player", sprite: PET_ADULT_CHARACTERS[0] })',
  );
  friend.lifeStage = s.evaluate("PetDefinition.LIFE_STAGE.adult");
  const originalName = player.name;
  const originalGender = player.stats.gender;
  const originalRestriction = player.restrictPartnerGender;
  const originalGenderSetting = game.settings.genderedPets;
  const originalFriends = player.friends;
  const originalAccessories = player.accessories;
  const isGhost = player.stats.is_ghost;
  const { food, item, accessory } = player.inventory;
  const originalTrait = player.hasTrait;
  const originalSceneSetter = game.setScene;
  const { inviteGiveGift, wedding } = activities;
  const originalScript = petPrototype.triggerScriptedState;
  const originalThought = petPrototype.showThought;
  const originalRandom = Math.random;
  const originalTimeout = s.window.setTimeout;
  const stats = ["current_fun", "current_cleanliness", "current_health"];
  const originalStats = stats.map((key) => player.stats[key]);
  const fields = ["x", "targetX", "inverted"];
  const originalPosition = fields.map((key) => game.pet[key]);
  const scenes = [];
  const gifts = [];
  const weddings = [];
  const popup = () => document.querySelector(".screen-wrapper .popup");
  const localized = language !== "en";

  const openFriend = async () => {
    await open("open_friends_list");
    button(friend.name.replace(/\s+/g, " ")).click();
    await wait(0);
  };
  const choose = async (source) => {
    button(game.translateText(source, { protectExactName: false })).click();
    await wait(0);
  };
  const dateDialog = () =>
    game.getCurrentDisplay().querySelector(".surface-stylized");
  const checkDialog = (content, names, untranslatedText) => {
    assert.ok(content, language + " " + untranslatedText);
    assert.equal(
      content.textContent.includes(untranslatedText),
      !localized,
      language,
    );
    assert.deepEqual(
      [
        ...content.querySelectorAll('.pocket-dialog-pet-name[translate="no"]'),
      ].map((name) => name.textContent),
      names,
      language,
    );
    const copy = content.cloneNode(true);
    for (const name of copy.querySelectorAll(".pocket-dialog-pet-name"))
      name.remove();
    assert.equal(content.querySelector("em"), null);
    assertLocalizedUiText(copy.textContent, language, untranslatedText);
  };

  player.name = "Bread and  <&> ◆";
  player.stats.gender = "mars";
  friend.stats.gender = "venus";
  player.hasTrait = () => false;
  try {
    player.friends = [];
    await open("open_friends_list");
    checkDialog(popup(), [player.name], "doesn't have any friends right now");
    assert.equal(
      popup().querySelector("small").textContent.includes("Visit the park"),
      !localized,
    );

    player.friends = [friend];
    await openFriend();
    await choose("Friend profile");
    assert.equal(
      dateDialog().querySelector('.ellipsis[translate="no"]').textContent,
      friend.name,
    );
    assert.equal(
      dateDialog().querySelector(".font-x-small:not([translate])").textContent,
      {
        "zh-CN": "（成年）",
        "zh-TW": "（成年）",
        "zh-HK": "（成年）",
        en: "(adult)",
        ja: "（成体）",
        ko: "(성인)",
      }[language],
    );

    await openFriend();
    await choose("unfriend");
    checkDialog(
      dateDialog(),
      [friend.name],
      "Are you sure you want to unfriend",
    );
    assert.ok(dateDialog().querySelector("c-sprite"));

    friend.stats.is_player_family = true;
    await choose("yes");
    assert.deepEqual(player.friends, [friend]);

    await openFriend();
    await choose("Friend profile");
    await openFriend();
    const unfriendLabel = game.translateText("unfriend", {
      protectExactName: false,
    });
    assert.ok(
      [...game.getCurrentDisplay().querySelectorAll("button")].every(
        (option) => option.textContent.trim() !== unfriendLabel,
      ),
      `${language} shows an unfriend button for a parent`,
    );

    const parent = s.evaluate(
      'new PetDefinition({ name: "Parent", sprite: PET_ADULT_CHARACTERS[0] })',
    );
    parent.stats.is_player_family = true;
    friend.stats.is_player_family = false;
    player.friends = [parent, friend];
    game.closeAllDisplays();
    game.handlers.open_friends_list(undefined, (entry) => entry === friend);
    await wait(0);
    button(friend.name.replace(/\s+/g, " ")).click();
    await wait(0);
    await choose("unfriend");
    await choose("yes");
    assert.deepEqual(player.friends, [parent]);
    player.friends = [friend];

    friend.stats.is_ghost = s.evaluate("PetDefinition.GHOST_TYPE.angel");
    friend.stats.player_friendship = 98;
    player.stats.is_ghost = false;
    await openFriend();
    await choose("Be converted");
    checkDialog(popup(), [friend.name], "You need to be best friends");
    assert.ok(popup().querySelector('img[src$="/angel_icon.png"]'));
    friend.stats.is_ghost = false;

    activities.inviteGiveGift = (recipient) => gifts.push(recipient);
    player.inventory.food = { bread: 1, jelly: 1 };
    player.inventory.item = { bear: 1 };
    player.inventory.accessory = { crown: true };
    player.accessories = ["crown"];
    friend.accessories = ["crown"];
    friend.stats.player_friendship = 20;
    const giftAction = async (category) => {
      await openFriend();
      await choose("Give a gift");
      await choose(category);
      const accept = game.getCurrentDisplay().querySelector("#accept-btn");
      assert.ok(accept && !accept.disabled, language + " " + category);
      assert.equal(accept.textContent, game.translateText("Give a gift"));
      accept.click();
      await wait(0);
    };
    await giftAction("Accessories");
    checkDialog(popup(), [friend.name], "already has this accessory");
    assert.equal(player.inventory.accessory.crown, true);
    assert.equal(gifts.length, 0);
    friend.accessories = [];
    await giftAction("Accessories");
    checkDialog(popup(), [], "You have to unequip");
    assert.equal(player.inventory.accessory.crown, true);
    assert.equal(gifts.length, 0);
    player.accessories = [];
    await giftAction("Accessories");
    assert.equal(player.inventory.accessory.crown, false);
    assert.deepEqual([...friend.accessories], ["crown"]);
    await giftAction("Items");
    assert.equal(player.inventory.item.bear, 0);
    await giftAction("Food");
    assert.equal(player.inventory.food.bread, 0);
    await giftAction("Snacks");
    assert.equal(player.inventory.food.jelly, 0);
    assert.deepEqual(gifts, [friend, friend, friend, friend]);
    assert.ok(friend.getFriendship() > 20);

    for (const amount of [59, 60]) {
      friend.stats.player_friendship = amount;
      await openFriend();
      await choose("go on date");
      if (amount < 60) {
        checkDialog(
          popup(),
          [player.name, friend.name],
          "they don't want to go on a date.",
        );
      } else {
        checkDialog(dateDialog(), [friend.name], "Do you want to go on a date");
        assert.ok(dateDialog().querySelector("c-sprite"));
      }
    }
    game.closeAllDisplays();

    game.setScene = (scene) => scenes.push(scene);
    petPrototype.triggerScriptedState = async () => {};
    petPrototype.showThought = () => {};
    activities.wedding = (partner) => weddings.push(partner);
    const outcomes = [
      [0, 0, "didn't really hit it off!", [player.name, friend.name]],
      [0, 0.9, "didn't quite connect with", [friend.name, player.name]],
      [100, 0, "didn't quite connect with", [player.name, friend.name]],
      [100, 0.2, null, null, "cancel"],
      [100, 0.2, null, null, "yes"],
      [100, 0.2, null, null, "blocked"],
    ];
    for (const [value, random, failure, names, reply] of outcomes) {
      if (reply === "blocked") {
        game.settings.genderedPets = true;
        player.restrictPartnerGender = true;
        friend.stats.gender = player.stats.gender;
      }
      stats.forEach((key) => {
        player.stats[key] = value;
      });
      const finish = [];
      s.window.setTimeout = (callback, delay, ...args) => {
        if (delay === 3000) return finish.push(callback);
        return originalTimeout(callback, delay, ...args);
      };
      Math.random = () => random;
      let failed = false;
      await activities.goOnDate(friend, () => {
        failed = true;
      });
      s.window.setTimeout = originalTimeout;
      Math.random = originalRandom;
      assert.deepEqual(scenes.splice(0), [game.scene.beach]);
      assert.equal(finish.length, 1);
      finish[0]();
      await wait(0);
      if (failure) {
        checkDialog(popup(), names, failure);
        popup().close();
        assert.ok(failed);
        assert.equal(player.stats.current_fun, value - 35);
      } else if (reply === "blocked") {
        checkDialog(
          popup(),
          [],
          "The date went well. Only male and female pets can marry each other.",
        );
        popup().close();
        assert.equal(failed, false);
        assert.equal(player.stats.current_fun, value + 40);
      } else {
        checkDialog(
          dateDialog(),
          [player.name, friend.name, friend.name],
          "had a wonderful time together",
        );
        await choose("propose");
        checkDialog(
          dateDialog(),
          [player.name, friend.name],
          "Confirm the wedding",
        );
        assert.ok(dateDialog().querySelector("c-sprite"));
        await choose(reply);
        assert.equal(failed, false);
        assert.equal(player.stats.current_fun, value + 40);
      }
      assert.deepEqual(scenes.splice(0), [game.scene.home]);
    }
    assert.deepEqual(weddings, [friend]);
  } finally {
    game.closeAllDisplays();
    player.name = originalName;
    player.stats.gender = originalGender;
    player.restrictPartnerGender = originalRestriction;
    game.settings.genderedPets = originalGenderSetting;
    player.friends = originalFriends;
    player.accessories = originalAccessories;
    player.stats.is_ghost = isGhost;
    Object.assign(player.inventory, { food, item, accessory });
    player.hasTrait = originalTrait;
    Object.assign(activities, { inviteGiveGift, wedding });
    game.setScene = originalSceneSetter;
    petPrototype.triggerScriptedState = originalScript;
    petPrototype.showThought = originalThought;
    Math.random = originalRandom;
    s.window.setTimeout = originalTimeout;
    stats.forEach((key, i) => {
      player.stats[key] = originalStats[i];
    });
    fields.forEach((key, i) => {
      game.pet[key] = originalPosition[i];
    });
  }
}

async function verifyCatalogLabels(s, language, open, button) {
  const game = s.evaluate("App");
  const catalog = game.definitions;
  const english = language === "en";
  const labels = [
    ...[
      catalog.food,
      catalog.item,
      catalog.plant,
      catalog.room_background,
      catalog.accessories,
    ].flatMap((entries) => Object.keys(entries)),
    ...catalog.furniture.map(({ name }) => name),
    ...[catalog.traits, catalog.achievements, catalog.gameplay_buffs].flatMap(
      (entries) =>
        Object.values(entries).flatMap(({ name, description }) => [
          name,
          description,
        ]),
    ),
    ...catalog.rabbit_hole_activities.map(({ name, label }) => label ?? name),
    ...catalog.shell_background.map(({ name }) => name),
    ...Object.values(catalog.background_pattern).map(({ name }) => name),
    ...Object.values(catalog.decoration_overlay).map(({ name }) => name),
  ].filter(Boolean);
  for (const label of new Set(labels)) {
    assert.equal(
      game.translateText(label) === label,
      english,
      `${language} ${label}`,
    );
  }

  const workMenu = await open("open_works_list");
  const workNote =
    "Work progresses in real time. You can close the game while your pet is at work and come back later.";
  assert.ok(workMenu.textContent.includes(game.translateText(workNote)));
  assert.equal(game.translateText(workNote) === workNote, english);

  const inventory = game.pet.inventory.misc;
  const ticket = "underworld tickets";
  const amount = inventory[ticket];
  inventory[ticket] = 0;
  try {
    const underworldMenu = await open("open_underworld_menu");
    button(game.translateText("Enter Underworld"), underworldMenu).click();
    const dialog = game.getCurrentDisplay();
    await wait(0);
    const confirmation = dialog.querySelector(".surface-stylized");
    assert.equal(confirmation.querySelectorAll("c-sprite").length, 2);
    assert.equal(
      confirmation.textContent.includes("purchase some from the shop"),
      english,
    );
    const currency = game.constants.UNDERWORLD_TREAT_CURRENCY;
    assert.ok(confirmation.textContent.includes(game.translateText(currency)));
    assert.equal(inventory[ticket], 0);
    button(game.translateText("close"), dialog).click();
  } finally {
    if (amount === undefined) delete inventory[ticket];
    else inventory[ticket] = amount;
    game.closeAllDisplays();
  }
}

async function verifyRevisedChineseLabels(s, language) {
  if (!language.startsWith("zh-")) return;
  const game = s.evaluate("App");
  const missions = s.evaluate("Missions");
  const display = () => game.getCurrentDisplay();
  const traditional = language !== "zh-CN";
  const food = revisedSushiLabel[language];
  const toy = traditional ? "魔法 8 號球" : "魔法 8 号球";
  const hat = traditional ? "DD 鹿頭套" : "DD 鹿头套";
  const furniture = traditional
    ? [
        "情人節碎心擺件",
        "彩色書架",
        "藍色抽屜櫃",
        "太空沙發",
        "太空仙人掌",
        "克魯德沙發",
        "海底礁石沙發",
        "情人節蛋糕擺件",
        "情人節氣球禮盒",
      ]
    : [
        "情人节碎心摆件",
        "彩色书架",
        "蓝色抽屉柜",
        "太空沙发",
        "太空仙人掌",
        "克鲁德沙发",
        "海底礁石沙发",
        "情人节蛋糕摆件",
        "情人节气球礼盒",
      ];
  const craftedFurniture = [
    ["couch_city", traditional ? "小鎮沙發" : "小镇沙发"],
    ["city_toy_car", traditional ? "小鎮玩具車" : "小镇玩具车"],
    ["plant_city", traditional ? "小鎮盆栽" : "小镇盆栽"],
  ];
  const revisedRooms = traditional
    ? ["玩具車小鎮", "粉簾客廳", "雲端粉簾客廳", "橙調復古客廳"]
    : ["玩具车小镇", "粉帘客厅", "云端粉帘客厅", "橙调复古客厅"];
  const school = traditional ? "在學校獲得點數" : "在学校获得点数";
  const pumpkin = traditional ? "南瓜裝" : "南瓜装";
  const pumpkinRoom = traditional ? "南瓜主題" : "南瓜主题";
  const astraRoom = traditional ? "太空主題" : "太空主题";
  const kuchice = traditional ? "庫奇冰筒" : "库奇冰筒";
  for (const [source, simplified, traditionalLabel = simplified] of [
    ["meatballs", "肉丸串"],
    ["bunny burger", "兔耳汉堡", "兔耳漢堡"],
    ["snacks and bits", "什锦零食桶", "什錦零食桶"],
    ["cream icepack", "奶油冰杯"],
    ["kuchice", "库奇冰筒", "庫奇冰筒"],
    ["Lite Stand", "浅紫抽屉柜", "淺紫抽屜櫃"],
    ["Lite Sofa", "浅紫沙发", "淺紫沙發"],
    ["Dog Box", "小狗探头摆件", "小狗探頭擺件"],
    ["Orange Chair", "橙瓣椅"],
    ["Sty Table", "格纹小桌", "格紋小桌"],
    ["Spooky Tree", "万圣节枯树", "萬聖節枯樹"],
    ["frooties", "水果串饰", "水果串飾"],
    ["mini band", "迷你饰带", "迷你飾帶"],
    ["pumpkin", "南瓜装", "南瓜裝"],
    ["woodland headdress", "枝叶头冠", "枝葉頭冠"],
  ]) {
    assert.equal(
      game.translateText(source),
      traditional ? traditionalLabel : simplified,
      language + " " + source,
    );
  }
  let slider;
  const openCard = async (open, label) => {
    game.closeAllDisplays();
    open();
    slider = display();
    const indexButton = slider.querySelector(".top-slot.right");
    assert.ok(
      indexButton,
      `${language} catalog missing for ${label}: ${slider.textContent.trim()}`,
    );
    indexButton.click();
    const catalog = display();
    await wait(0);
    const option = [...catalog.querySelectorAll("button")].find(
      (button) =>
        button.querySelector(".ellipsis")?.textContent.trim() === label,
    );
    assert.ok(option, language + " catalog entry " + label);
    option.click();
    await wait(0);
    assert.ok(
      slider.querySelector(".slider-item").textContent.includes(label),
      label,
    );
  };
  const acceptCard = async () => {
    const accept = slider.querySelector("#accept-btn");
    assert.ok(!accept.disabled, language + " catalog action");
    accept.click();
    await wait(0);
  };

  game.pet.stats.gold = 10_000;
  game.pet.inventory.food.telesushi = 0;
  game.pet.inventory.food.kuchice = 0;
  game.pet.inventory.item["8ball"] = 0;
  delete game.pet.inventory.accessory["dd head"];
  delete game.pet.inventory.accessory.pumpkin;
  const stock = game.getOutOfStockCounter;
  try {
    game.getOutOfStockCounter = () => () => false;
    await openCard(() => game.handlers.open_food_list({ buyMode: true }), food);
    await acceptCard();
    await openCard(
      () => game.handlers.open_food_list({ buyMode: true }),
      kuchice,
    );
    await acceptCard();
  } finally {
    game.getOutOfStockCounter = stock;
  }
  assert.equal(game.pet.inventory.food.telesushi, 1);
  assert.equal(game.pet.inventory.food.kuchice, 1);
  await openCard(() => game.handlers.open_food_list(), kuchice);
  await openCard(() => game.handlers.open_food_list(), food);
  assert.ok(
    slider.querySelector(".slider-item").textContent.includes(food + " (×1)"),
  );

  await openCard(() => game.handlers.open_item_list(true), toy);
  await acceptCard();
  assert.equal(game.pet.inventory.item["8ball"], 1);
  await openCard(() => game.handlers.open_item_list(false), toy);
  assert.ok(
    slider.querySelector(".slider-item").textContent.includes(toy + " (×1)"),
  );

  await openCard(
    () =>
      game.handlers.open_accessory_list({
        buyMode: true,
        accessShop: "devilsTown",
      }),
    hat,
  );
  await acceptCard();
  assert.equal(game.pet.inventory.accessory["dd head"], true);
  await openCard(() => game.handlers.open_accessory_list(), hat);

  await openCard(
    () => game.handlers.open_room_background_list(false),
    pumpkinRoom,
  );
  await openCard(
    () => game.handlers.open_room_background_list(false),
    astraRoom,
  );
  for (const key of ["bg_car_city", "bg_silky_retreat", "bg_silky_retreat_sky"])
    game.setRecord(key, true);
  const livingRoom = (room) => !room.type && !room.isCraftable;
  for (const customizable of [false, true]) {
    for (const room of revisedRooms) {
      await openCard(
        () => game.handlers.open_room_background_list(customizable, livingRoom),
        room,
      );
    }
  }
  await openCard(
    () => game.handlers.open_accessory_list({ buyMode: true }),
    pumpkin,
  );
  await acceptCard();
  assert.equal(game.pet.inventory.accessory.pumpkin, true);
  const originalName = game.petDefinition.name;
  game.petDefinition.name = "NOT EQUIPPED";
  try {
    await openCard(() => game.handlers.open_accessory_list(), pumpkin);
    assert.equal(slider.querySelector(".slider-item b").textContent, "未佩戴");
  } finally {
    game.petDefinition.name = originalName;
  }

  for (const label of furniture) {
    await openCard(() => game.handlers.open_furniture_list(), label);
    await acceptCard();
  }
  for (const [id, label] of craftedFurniture) {
    const { craftingRecipe } = game.getFurnitureDefFromId(id);
    for (const ingredient of craftingRecipe)
      game.pet.inventory.harvests[ingredient] = 1;
    await openCard(() => game.handlers.open_craftables_list(), label);
    await acceptCard();
    assert.ok(
      game.ownedFurniture.some((item) => item.id === id),
      label,
    );
  }
  const petName = game.petDefinition.name;
  game.petDefinition.name = "City Couch";
  try {
    game.closeAllDisplays();
    game.handlers.open_active_furniture_list();
    await wait(0);
    const add = [...display().querySelectorAll("button")].find(
      (button) => button.textContent.trim() === "+",
    );
    assert.ok(add, language + " add furniture");
    add.click();
    await wait(0);
    for (const label of [
      ...furniture,
      ...craftedFurniture.map(([, label]) => label),
    ])
      assert.ok(display().textContent.includes(label), label);
  } finally {
    game.petDefinition.name = petName;
  }

  game.closeAllDisplays();
  game.handlers.open_decoration_overlay_list();
  await wait(0);
  assert.ok(
    display().textContent.includes(traditional ? "斑駁葉片" : "斑驳叶片"),
  );

  game.closeAllDisplays();
  game.petDefinition.lifeStage = s.evaluate("PetDefinition.LIFE_STAGE.teen");
  missions.current = ["play_item", "earn_school_points"].map((type) => ({
    type,
    counter: 1,
    targetCount: 2,
    pts: 25,
  }));
  missions.openMenu();
  await wait(0);
  for (const label of ["使用道具", school]) {
    const row = [...display().querySelectorAll("button")].find((button) =>
      button.textContent.includes(label),
    );
    assert.ok(
      row?.textContent.replace(/\s+/gu, " ").includes(label + " 1/2"),
      label,
    );
  }

  const letter = game.definitions.letterResponses.bad.find((text) =>
    text.includes("telesushi"),
  );
  const translation = game.translateText(letter.replace("%name%", "Bread"));
  assert.ok(translation.includes(food), language + " letter reply");
}

async function verifyEggFlow(s, language, open, button) {
  const game = s.evaluate("App");
  const activities = s.evaluate("Activities");
  const Pet = s.evaluate("Pet");
  const moment = s.evaluate("moment");
  const { document, Math } = s.window;
  const originalPet = game.pet;
  const parent = game.petDefinition;
  const { birthday, name, nameOrigin, sprite } = parent;
  const { userName } = game;
  const originalStats = { ...originalPet.stats };
  const originalRandom = Math.random;
  const originalScene = game.currentScene;
  const originalObjects = new Set(game.drawer.objects);
  const appMethods = {
    setScene: game.setScene,
    save: game.save,
    fadeScreen: game.fadeScreen,
    playAdvancedSound: game.playAdvancedSound,
    transferAndGetFreshEgg: game.transferAndGetFreshEgg,
  };
  const originalDialog = activities.enterDialog;
  const replaceRequests = [];
  const spoken = [];
  const restoreTimeline = s.evaluate(`(() => {
    const original = TimelineDirector;
    TimelineDirector = class extends original {
      fade = async () => {};
      bob = async () => {};
      static wait = async () => {};
    };
    return () => { TimelineDirector = original; };
  })()`);
  const localize = (text) =>
    game.translateText(text, { protectExactName: false });
  const localized = language !== "en";
  const dialog = () =>
    game.getCurrentDisplay().querySelector(".surface-stylized");
  const popup = () => document.querySelector(".screen-wrapper .popup");
  const assertNamedCopy = (node, expectedName, label) => {
    assert.ok(node, `${language} ${label}`);
    const copy = node.cloneNode(true);
    const petName = copy.querySelector(
      '.pocket-dialog-pet-name[translate="no"]',
    );
    assert.equal(petName?.textContent, expectedName, `${language} ${label}`);
    assert.equal(copy.querySelector("em"), null);
    petName.remove();
    assertLocalizedUiText(copy.textContent, language, label);
  };
  game.save = () => {};
  game.setScene = (scene) => {
    game.currentScene = scene;
  };
  game.fadeScreen = ({ middleFn }) => middleFn();
  game.playAdvancedSound = () => ({ stop() {} });
  game.transferAndGetFreshEgg = (archive) => replaceRequests.push(archive);
  activities.enterDialog = async (_speaker, text) => {
    spoken.push(game.getDialogPages(text).join(" "));
  };

  try {
    parent.name = "elder  <em> & ◆";
    parent.nameOrigin = "player";
    game.userName = "Dear  <em> & ◆";
    parent.sprite = s.evaluate("PET_ELDER_CHARACTERS[0]");
    const profile = await open("open_profile");
    assert.equal(
      profile.querySelector("[data-pet-profile-name]").textContent,
      parent.name,
    );
    assert.equal(
      profile.querySelector(".surface-stylized b > small").textContent,
      localize(`elder - gen ${parent.family.length + 1}`),
    );
    parent.sprite = sprite;

    const firstGeneration = s.evaluate("new PetDefinition()");
    Object.assign(firstGeneration, { name: parent.name, nameOrigin: "player" });
    game.handlers.open_family_tree(firstGeneration);
    await wait(0);
    assertNamedCopy(popup(), parent.name, "first-generation hint");

    await open("open_phone");
    const moveOutApp = [
      ...game.getCurrentDisplay().querySelectorAll(".phone-app span"),
    ].find((entry) => entry.textContent.trim() === localize("move out"));
    assert.ok(moveOutApp, `${language} missing move-out option`);
    moveOutApp.parentElement.querySelector("button").click();
    await wait(0);
    const notice = dialog();
    assert.ok(notice.querySelector(".persona-avatar c-sprite"));
    assert.equal(
      notice.querySelector(".persona-avatar [translate=no]").textContent,
      parent.name,
    );
    assert.equal(notice.textContent.includes("fresh new egg"), !localized);
    button(localize("yes")).click();
    await wait(0);
    assert.equal(
      dialog().textContent.trim(),
      localize("Are you sure you want to send your pet away?"),
    );
    button(localize("no")).click();
    assert.equal(replaceRequests.length, 0);
    game.closeAllDisplays();

    for (const [days, care, phrase] of [
      [1, 2, "weren't really ready"],
      [2, 2, "barely had any time together"],
      [5, 1, "fondly look back"],
      [5, 2, "ups and downs"],
      [5, 3, "cherish every moment"],
    ]) {
      parent.birthday = moment().subtract(days, "days").valueOf();
      originalPet.stats.current_care = care;
      const earlier = replaceRequests.length;
      await activities.moveOut(days === 1);
      await wait(0);
      if (days <= 2) {
        const letter = document.querySelector(
          ".screen-wrapper .display.letter",
        );
        assert.ok(letter, language + " move-out letter");
        const text = letter.querySelector("h1 + span");
        assert.equal(text.textContent.includes(phrase), !localized);
        assertNamedCopy(text, parent.name, "farewell letter");
        if (days === 2)
          assertNamedCopy(
            letter.querySelector("h1 + h1"),
            game.userName,
            "farewell greeting",
          );
        assert.equal(
          letter.querySelector("footer").textContent,
          localize("The Collective"),
        );
        assert.equal(replaceRequests.length, earlier);
        button(localize("Ok"), letter).click();
      } else {
        const text = spoken.at(-1);
        assert.equal(text.includes(phrase), !localized);
        if (localized)
          assert.doesNotMatch(text, /[a-z]/i, `${language} ${text}`);
      }
      assert.equal(replaceRequests.length, earlier + 1);
      assert.equal(replaceRequests.at(-1), days !== 1);
    }
    assert.equal(spoken.length, 3);

    const deceased = new Pet(parent);
    game.pet = deceased;
    Object.assign(deceased.stats, {
      is_dead: true,
      is_revived_once: false,
      gold: 0,
    });
    const openGrave = async () => {
      deceased.handleDead();
      game.getGameplayControlsState().onclick();
      await wait(0);
    };
    await openGrave();
    assertNamedCopy(dialog(), parent.name, "revival confirmation");
    assert.equal(button(localize("get a new egg")).disabled, false);
    const revive = (price) => button(localize(`revive ($${price})`));
    revive(250).click();
    await wait(0);
    assert.equal(
      popup().textContent.trim(),
      localize("Don't have enough money!"),
    );
    assert.equal(deceased.stats.is_dead, true);
    popup().close();
    game.closeAllDisplays();

    deceased.stats.gold = 1000;
    deceased.triggerScriptedState = async () => {};
    deceased.playUncomfortableAnimation = (onEnd) => onEnd();
    await openGrave();
    revive(500).click();
    await wait(0);
    assertNamedCopy(dialog(), parent.name, "successful revival");
    assert.equal(deceased.stats.gold, 500);
    assert.equal(deceased.stats.is_dead, false);
    assert.equal(deceased.stats.is_revived_once, true);
    button(localize("ok")).click();

    deceased.stats.is_dead = true;
    await openGrave();
    assert.equal(
      dialog().textContent.trim(),
      localize("Do you want to receive a new egg?"),
    );
    assert.equal(game.getCurrentDisplay().querySelectorAll("button").length, 2);
    button(localize("no")).click();
    assert.equal(game.pet, deceased);
    await openGrave();
    game.transferAndGetFreshEgg = appMethods.transferAndGetFreshEgg;
    button(localize("yes")).click();
    await wait(0);
    const freshEgg = game.pet;
    assert.equal(freshEgg.stats.is_egg, true);
    assert.equal(freshEgg.stats.gold, 500);
    assert.equal(
      freshEgg.petDefinition.deceasedPredecessors.at(-1).name,
      parent.name,
    );
    freshEgg.playEggArrival = false;
    freshEgg.handleEgg();
    await wait(0);
    assert.ok(
      game
        .getCurrentDisplay()
        .textContent.includes(localize("Name your new egg:")),
    );
    assert.ok(game.getCurrentDisplay().querySelector("c-sprite"));
    const stats = await open("open_stats_menu");
    button(localize(s.evaluate('ellipsis("past generations")')), stats).click();
    await wait(0);
    const archive = game.getCurrentDisplay();
    assert.ok(archive.textContent.includes(localize("Select the generation")));
    const entry = archive.querySelector(".pocket-dialog-pet-name");
    assert.equal(entry.textContent, parent.name);
    assert.ok(entry.closest("button").querySelector("c-sprite"));
    entry.closest("button").click();
    await wait(0);
    const family = game.getCurrentDisplay();
    assert.equal(
      family.querySelector(".pocket-dialog-pet-name").textContent,
      parent.name,
    );
    assertLocalizedUiText(
      family.querySelector(".surface-stylized:last-child").textContent,
      language,
      "past family summary",
    );
    freshEgg.removeObject();

    const [partnerA, partnerB] = s.evaluate(`[
      new PetDefinition({name: "Bread", sprite: PET_ADULT_CHARACTERS[0]}),
      new PetDefinition({name: "Garden", sprite: PET_ADULT_CHARACTERS[1]}),
    ]`);
    const egg = game.getPetDefFromParents(partnerA, partnerB);
    const generatedName = egg.name;
    assert.ok(generatedName);
    assert.equal(egg.stats.is_egg, true);
    assert.deepEqual([...egg.friends], [partnerA, partnerB]);
    game.petDefinition = egg;
    game.pet = new Pet(egg);
    const naming = await open("show_set_pet_name_dialog");
    assert.ok(naming.textContent.includes(localize("Name your new egg:")));
    assert.ok(naming.querySelector("c-sprite"));
    const input = naming.querySelector("input");
    assert.equal(input.value, game.getPetDisplayName(egg));
    const chosenName = "Sky  <3 ◆";
    input.value = chosenName;
    button(localize("set")).click();
    await wait(0);
    assert.equal(
      popup().querySelector('span[translate="no"]').textContent,
      localize('Name set to "◆"').replace("◆", chosenName),
    );
    assert.equal(egg.name, chosenName);
    assert.ok(Number.isFinite(egg.stats.egg_hatch_at));
    popup().close();

    for (const [random, delay] of [
      [0, 15000],
      [0.999999, 30000],
    ]) {
      egg.stats.is_egg = true;
      delete egg.stats.egg_hatch_at;
      Math.random = () => random;
      const startedAt = s.window.Date.now();
      game.pet.handleEgg();
      Math.random = originalRandom;
      assert.ok(egg.stats.egg_hatch_at >= startedAt + delay);
      assert.ok(egg.stats.egg_hatch_at <= s.window.Date.now() + delay);
      game.getGameplayControlsState().onclick();
      await wait(0);
      assert.equal(
        popup().textContent.trim(),
        localize("Wait for your egg to hatch"),
      );
      popup().close();
      egg.stats.egg_hatch_at = s.window.Date.now() - 1;
      game.pet.handleEgg();
      assert.equal(egg.stats.is_egg, false);
      assert.equal(game.pet.eggObject, null);
      assert.equal(egg.name, chosenName);
    }
  } finally {
    restoreTimeline();
    game.closeAllDisplays();
    for (const object of game.drawer.objects) {
      if (object && !originalObjects.has(object)) object.removeObject();
    }
    game.pet = originalPet;
    game.petDefinition = parent;
    Object.assign(parent, { birthday, name, nameOrigin, sprite });
    Object.assign(originalPet.stats, originalStats);
    game.userName = userName;
    game.currentScene = originalScene;
    Object.assign(game, appMethods);
    activities.enterDialog = originalDialog;
    Math.random = originalRandom;
    game.toggleGameplayControls(true);
  }
}

function verifyChineseLetterCorpus() {
  const corpus = JSON.parse(read("zh-CN-letters.json"));
  assert.ok(new Set(corpus.sentences).size >= 120);
  const endings = new Map();
  for (const sentence of corpus.sentences) {
    assert.match(sentence, /^\p{Script=Han}+( \p{Script=Han}+)+[。？！]$/u);
    const pair = sentence.slice(0, -1).split(" ").slice(-2).join(" ");
    assert.ok(!corpus.unfinished.includes(pair.split(" ").at(-1)), sentence);
    const mark = sentence.at(-1);
    assert.equal(endings.get(pair) ?? mark, mark, `Ambiguous ending: ${pair}`);
    endings.set(pair, mark);
  }
  const lexicon = new Set(
    corpus.sentences.flatMap((sentence) => sentence.slice(0, -1).split(" ")),
  );
  for (const locale of Object.keys(locales)) {
    const offline = { WorkTimeApp: { games: {} } };
    vm.runInNewContext(read(`offline-${locale}.js`), offline);
    const actual = JSON.parse(
      JSON.stringify(offline.WorkTimeApp.games.pocketOfflineWords[locale]),
    ).letterCorpus;
    if (!locale.startsWith("zh-")) {
      assert.equal(actual, undefined, locale);
      continue;
    }
    const expected =
      locale === "zh-CN"
        ? corpus
        : JSON.parse(read(`${locale}.json`)).letterCorpus;
    assert.deepEqual(actual, expected, locale);
    assert.deepEqual(actual.sentences, corpus.sentences);
    assert.deepEqual(actual.unfinished, corpus.unfinished);
    if (locale === "zh-CN") continue;
    assert.deepEqual(new Set(Object.keys(actual.labels)), lexicon);
    for (const label of Object.values(actual.labels)) {
      assert.match(label, /^\p{Script=Han}+$/u, locale);
    }
    assert.equal(
      new Set(Object.values(actual.labels)).size,
      lexicon.size,
      locale,
    );
  }

  const ratings = { awful: 0, bad: 1, medium: 2, good: 3 };
  const Draft = vm.runInNewContext(
    read("letter-chain.js") + "\nPocketChineseLetter",
    {
      App: {
        petDefinition: { hasTrait: () => false },
        constants: { LETTER_SCORE_RATING: ratings },
      },
    },
  );
  const compose = (words, random = () => 0) => {
    const draft = new Draft(corpus, random);
    for (const word of words.split(" ")) {
      const choices = [...draft.choices()];
      assert.ok(choices.includes(word), `${word} missing from ${choices}`);
      assert.ok(choices.length <= 6);
      assert.equal(new Set(choices).size, choices.length);
      draft.append(word);
    }
    return draft;
  };
  const opening = compose("今天 我 在 公园");
  assert.deepEqual([...opening.choices()].slice(0, 3), ["看见", "遇见", "坐"]);
  assert.deepEqual([...compose("昨天 傍晚 天边").choices()].slice(0, 3), [
    "飘来",
    "挂",
    "亮起",
  ]);
  assert.deepEqual([...compose("早上 我 坐 公交车").choices()].slice(0, 3), [
    "去",
    "到",
    "回",
  ]);
  assert.deepEqual(
    [...compose("今天 的 点心").choices()].sort(),
    ["分给", "还有", "装"].sort(),
  );
  assert.deepEqual(
    [...compose("今天 的 晚霞 照亮 整片").choices()],
    ["草地", "河面", "天空"],
  );
  const unfinished = compose("今天 我 在");
  assert.equal(unfinished.rating(), ratings.awful);
  assert.ok(unfinished.score(false) < -25);
  assert.equal(
    compose("今天 我 在 公园 看见 了 一 只 鸽子").rating(),
    ratings.bad,
  );
  const shortLetter = compose("昨天 我 从 窗边 伸出 手 接住 一 片 雪花");
  assert.equal(shortLetter.preview(), "昨天我从窗边伸出手接住一片雪花。");
  assert.equal(shortLetter.rating(), ratings.good);

  const longPrefix = "昨天 傍晚 我 在 河边 偶然 捡到 一 枚 像 月牙 一样 弯";
  const unfinishedLong = compose(longPrefix);
  assert.equal(unfinishedLong.ending(), "");
  assert.ok(unfinishedLong.score(false) >= 29);
  assert.equal(unfinishedLong.rating(), ratings.medium);

  const good = compose(`${longPrefix} 的 灰色 鹅卵石`);
  const first = "昨天傍晚我在河边偶然捡到一枚像月牙一样弯的灰色鹅卵石。";
  assert.equal(good.preview(), first);
  assert.equal(good.rating(), ratings.good);
  assert.equal(good.score(true) - good.score(false), 1);
  assert.ok(good.choices().includes("今天"));
  assert.equal(good.preview(), first);
  good.append("今天");
  assert.equal(good.preview(), `${first}今天`);

  let seed = 32;
  const question = compose("你 有没有 听过 海浪 打 呼噜", () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
  assert.equal(question.preview(), "你有没有听过海浪打呼噜？");
  assert.equal(question.rating(), ratings.medium);

  const repeat = new Draft({ sentences: ["猫 追 猫。"], unfinished: [] });
  for (let count = 0; count < 40; count++) {
    repeat.append("猫");
    repeat.append("追");
  }
  assert.equal(repeat.score(false), 15 + 2 / 1.5 + 6);
  const words = "鸟 追 云 猫 躲 雨 风 吹 树 花 鱼 水 海 蟹 爬 笑 跑 夜 天 晴";
  const varied = new Draft({ sentences: [`${words}。`], unfinished: [] });
  for (const word of words.split(" ")) varied.append(word);
  assert.equal(varied.score(false), 15 + 12 + 14 + 6);
}

const revisedSushiLabel = {
  "zh-CN": "望远镜寿司",
  "zh-TW": "望遠鏡壽司",
  "zh-HK": "望遠鏡壽司",
};

async function verifyStoryText(s, language) {
  const game = s.evaluate("App");
  const { document } = s.window;
  const choose = async (label, target = game.getCurrentDisplay()) => {
    const button = [...target.querySelectorAll("button")].find(
      (element) => element.textContent.trim().replace(/\s+/gu, " ") === label,
    );
    assert.ok(button, language + " missing " + label);
    button.click();
    await wait(0);
  };
  const raw = (node) => {
    const copy = node.cloneNode(true);
    for (const hint of copy.querySelectorAll(
      ".pocket-story-word-meaning, .pocket-story-sentence",
    ))
      hint.remove();
    return copy.textContent;
  };
  const hints = (node) =>
    [...node.querySelectorAll(".pocket-story-word-meaning")].map((hint) =>
      hint.textContent.trim(),
    );
  const copy = {
    "zh-CN": [
      "我",
      "龙",
      "光从窗户上反射回来。",
      "你说得对。",
      "我想订一个房间。",
      "马上",
    ],
    "zh-TW": [
      "我",
      "龍",
      "光從窗戶上反射回來。",
      "你說得對。",
      "我想訂一個房間。",
      "馬上",
    ],
    "zh-HK": [
      "我",
      "龍",
      "光從窗户上反射回來。",
      "你説得對。",
      "我想訂一個房間。",
      "馬上",
    ],
    ja: [
      "私",
      "ドラゴン",
      "窓に光が反射した。",
      "あなたの言うとおりだった。",
      "私は部屋を予約したい。",
      "すぐに",
    ],
    ko: [
      "나",
      "용",
      "창문에 빛이 반사됐어.",
      "너 말이 맞았어.",
      "나는 방을 예약하고 싶어.",
      "바로",
    ],
    en: [],
  }[language];
  const meaning = (node) =>
    node.querySelector(".pocket-story-sentence")?.textContent;
  const story = s.evaluate("StoryGenerator.prototype");
  const scorer = s.evaluate("ChainLetterScorer.prototype");
  const message = s.evaluate("MessageAnswerGenerator.prototype");
  const getWords = story.getRandomNextWords;
  const scoreLetter = scorer.scoreLetter;
  const generateAnswer = message.generateAnswer;
  const getAnswerArray = message.getAnswerArray;
  const friends = game.petDefinition.friends;
  const wordRequests = [];
  const scoredLetters = [];
  const letterWords = ["i", "read", "a", "book"];
  const bus = { "zh-CN": "公交车", "zh-TW": "公車", "zh-HK": "巴士" }[language];
  const generatedLines = [
    "the light reflected from the window.",
    "you were right.",
    "i want to book a room.",
  ];
  const generatedMeanings = copy.slice(2, 5);
  if (revisedSushiLabel[language]) {
    generatedLines.push("i ate a telesushi.");
    generatedMeanings.push(`我吃了${revisedSushiLabel[language]}。`);
  }
  const friend = s.evaluate('new PetDefinition({ name: "Garden" })');
  let reply;
  let sentInput;
  const restoreTimeline = s.evaluate(`(() => {
    const original = TimelineDirector;
    TimelineDirector = class extends original {
      moveTo = async () => {};
      bob = async () => {};
      static wait = async () => {};
    };
    return () => { TimelineDirector = original; };
  })()`);
  game.petDefinition.friends = [friend];
  story.getRandomNextWords = (lastWord, count) => {
    wordRequests.push([lastWord, count]);
    return [letterWords[wordRequests.length - 1] ?? "apple", "light"];
  };
  scorer.scoreLetter = function (text) {
    const score = scoreLetter.call(this, text);
    scoredLetters.push({ text, rating: this.rate(score) });
    return score;
  };
  message.generateAnswer = function (input) {
    sentInput = input;
    reply = generateAnswer.call(this, input);
    return reply;
  };
  message.getAnswerArray = () => generatedLines;
  try {
    game.closeAllDisplays();
    await s.evaluate("Activities.goToPostOffice()");
    await wait(0);
    await choose(game.translateText("Send letter"));
    const originalRandom = s.window.Math.random;
    try {
      s.window.Math.random = () => 0;
      await choose(friend.name);
    } finally {
      s.window.Math.random = originalRandom;
    }
    const letter = document.querySelector(".screen-wrapper .letter");
    const words = bus
      ? ["早上", "我", "坐", bus, "去", "看", "海"]
      : letterWords;
    const preview = letter.querySelector("#text");
    const send = letter.querySelector("#send");
    assert.equal(letter.querySelector("#buttons").lang, bus ? language : "en");
    for (const [index, word] of words.entries()) {
      const options = [...letter.querySelectorAll(".word-option")];
      if (bus) {
        assert.ok(options.length <= 6);
        assert.ok(
          options.every((option) =>
            /^\p{Script=Han}+$/u.test(option.textContent),
          ),
        );
      } else {
        assert.deepEqual(
          options.map((option) => option.textContent),
          [word, "light"],
        );
      }
      assert.equal(send.disabled, index < 3);
      const choice = options.find((option) => option.textContent === word);
      assert.ok(choice, `${language} missing letter word ${word}`);
      choice.click();
      await wait(0);
      if (!bus)
        assert.equal(
          preview.textContent,
          " " + words.slice(0, index + 1).join(" ") + ".",
        );
    }
    assert.deepEqual(
      wordRequests,
      bus ? [] : ["", ...letterWords].map((word) => [word, 6]),
    );
    if (bus) assert.equal(preview.textContent, `早上我坐${bus}去看海。`);
    assert.equal(meaning(preview), undefined);
    assert.equal(preview.lang, bus ? language : "en");
    send.click();
    await wait(0);
    await choose(game.translateText("Yes"));
    assert.equal(scoredLetters.length, bus ? 0 : 1);
    if (!bus) assert.equal(scoredLetters[0].text, " i read a book");
    assert.equal(
      friend.stats.player_sent_letter.rating,
      bus ? game.constants.LETTER_SCORE_RATING.bad : scoredLetters[0].rating,
    );
    assert.deepEqual(Object.keys(friend.stats.player_sent_letter), [
      "time",
      "rating",
    ]);

    const friendName = friend.name;
    friend.name = "Gdn  & <B>";
    game.closeAllDisplays();
    await s.evaluate("Activities.goToPostOffice()");
    await wait(0);
    await choose(game.translateText("Send letter"));
    await choose(friend.name.replace(/\s+/gu, " "));
    const cooldown = document.querySelector(".screen-wrapper .popup");
    assert.ok(cooldown.querySelector(".persona-avatar c-sprite"));
    assert.equal(
      cooldown.querySelector(".persona-avatar").textContent.trim(),
      friend.name,
    );
    assert.equal(
      cooldown.textContent.includes("too recently"),
      language === "en",
    );
    friend.name = friendName;

    game.closeAllDisplays();
    game.handlers.open_social_media();
    await wait(0);
    await choose(game.translateText("send message"));
    await choose(friend.name);
    const input = "Garden apple light";
    game.getCurrentDisplay().querySelector("textarea").value = input;
    await choose(game.translateText("send"));
    const answer = document.querySelector(".pocket-message-answer");
    assert.equal(
      answer.parentElement.querySelector('small[translate="no"]').textContent,
      friend.name,
    );
    assert.equal(sentInput, input);
    assert.ok(friend.sentMessage);
    assert.equal(raw(answer), reply.answer);
    assert.ok(answer.textContent.includes("👍"));
    assert.ok(reply.answer.includes("\n"));
    assert.equal(
      meaning(answer),
      copy[2] &&
        reply.answer
          .split("\n")
          .map((line) => {
            const index = generatedLines.indexOf(line);
            return index === -1 ? line : generatedMeanings[index];
          })
          .join("\n"),
    );

    const sample = "Apple <note>\nGarden dragon light. 🙂👍";
    const options = {
      sentence: true,
      protectedText: ["Apple"],
      speakers: [friend.name],
    };
    game.renderStoryText(answer, sample, options);
    await wait(0);
    assert.equal(raw(answer), sample);
    assert.equal(answer.querySelector("note"), null);
    assert.deepEqual(hints(answer), copy[1] ? [`(${copy[1]})`] : []);
    assert.equal(meaning(answer), undefined);

    game.renderStoryText(answer, "Garden zintok right away.", options);
    assert.equal(raw(answer), "Garden zintok right away.");
    assert.equal(meaning(answer), copy[5] && `Garden zintok ${copy[5]}.`);

    game.renderStoryText(answer, "Garden read a book.", options);
    assert.equal(raw(answer), "Garden read a book.");
    if (copy[0]) assert.match(meaning(answer), /^Garden/u);

    if (language.startsWith("zh-")) {
      game.renderStoryText(answer, "Garden reads books.\n👍", options);
      assert.equal(raw(answer), "Garden reads books.\n👍");
      assert.equal(
        meaning(answer),
        language === "zh-CN" ? "Garden看书。\n👍" : "Garden看書。\n👍",
      );
    }
  } finally {
    restoreTimeline();
    story.getRandomNextWords = getWords;
    scorer.scoreLetter = scoreLetter;
    message.generateAnswer = generateAnswer;
    message.getAnswerArray = getAnswerArray;
    game.petDefinition.friends = friends;
    game.closeAllDisplays();
  }
}

async function verifyPetSpeech({ window, evaluate }, language) {
  const { App, Pet, wordBank } = evaluate("({ App, Pet, wordBank })");
  const { document, Math: gameMath } = window;
  const { slot1, slot2, slot3, questionStarters } = wordBank;
  const samples = [
    [slot1, "Dragon", slot2, "watch", slot3, "island"],
    [slot1, "Group", slot2, "touch", slot3, "poem"],
    [questionStarters, "Would you like to", slot3, "hat"],
  ];
  const expected = {
    en: ["Dragon watch island", "Group touch poem", "Would you like to hat"],
    "zh-CN": ["龙望着那座岛。", "一群伙伴碰了碰诗稿。", "你想要帽子吗？"],
    "zh-TW": ["龍望著那座島。", "一群夥伴碰了碰詩稿。", "你想要帽子嗎？"],
    "zh-HK": ["龍望着那座島。", "一羣夥伴碰了碰詩稿。", "你想要帽子嗎？"],
    ja: [
      "ドラゴンはあの島を眺めてるよ。",
      "仲間たちは詩の原稿にそっと触れたよ。",
      "帽子がほしい？",
    ],
    ko: [
      "용은 저 섬을 바라봐.",
      "친구들은 시 원고를 살짝 만졌어.",
      "모자를 갖고 싶어?",
    ],
  }[language];
  const offline = { WorkTimeApp: { games: {} } };
  vm.runInNewContext(read("offline-" + language + ".js"), offline);
  const words = offline.WorkTimeApp.games.pocketOfflineWords[language];
  const offlineSpeech = evaluate("PocketLanguage.petSpeechRenderer")(
    words.reviewed,
  );
  const coverage = [
    ...slot1.map((subject) => [subject, "watch", "island"]),
    ...slot2.map((verbOrRole) => ["Dragon", verbOrRole, "island"]),
    ...slot3.map((topic) => ["Group", "touch", topic]),
    ...questionStarters.map((starter) => [starter, "hat"]),
  ];
  for (const parts of coverage) {
    const speech = App.renderPetSpeech(parts);
    assert.equal(offlineSpeech(parts), speech, `${language} ${parts}`);
    if (language !== "en")
      assert.doesNotMatch(speech, /[a-z{}]/i, parts.join(" "));
  }

  const draw = (list, word) => (list.indexOf(word) + 0.5) / list.length;
  const random = gameMath.random;
  const queue = App.queueEvent;
  const speaker = Object.assign(Object.create(Pet.prototype), {
    isMainPet: true,
    stats: { current_expression: 20 },
    petDefinition: App.petDefinition,
  });
  const lastBubble = () =>
    [...document.querySelectorAll(".message-bubble")].at(-1);
  try {
    App.queueEvent = (callback) => callback();
    for (const [index, sample] of samples.entries()) {
      const draws = [0, sample.length === 4 ? 0.9 : 0.1];
      for (let i = 0; i < sample.length; i += 2)
        draws.push(draw(sample[i], sample[i + 1]));
      gameMath.random = () => draws.shift() ?? 0;
      speaker.nextRandomSentenceTime = -1;
      speaker.handleRandomSentences();
      const bubble = lastBubble();
      assert.equal(bubble.textContent, expected[index], language);
      assert.ok(bubble.querySelector("span[style*='animation-delay']"));
      bubble.parentElement.remove();
    }
  } finally {
    gameMath.random = random;
    App.queueEvent = queue;
  }

  if (language !== "ja" && language !== "ko") return;
  for (const line of [
    "Why so poor??",
    "Where...?",
    "You poorer than me...",
    "No money...?",
  ]) {
    speaker.say(line);
    const bubble = lastBubble();
    assert.doesNotMatch(bubble.textContent, /[a-z]/i, line);
    bubble.parentElement.remove();
  }
  const answers = new Set();
  try {
    for (const [group, count] of [10, 5, 5].entries()) {
      for (let index = 0; index < count; index++) {
        const draws = [(group + 0.5) / 3, (index + 0.5) / count];
        gameMath.random = () => draws.shift();
        const answer = App.getMagic8BallAnswer();
        answers.add(answer);
        assert.doesNotMatch(App.translateText(answer), /[a-z]/i, answer);
      }
    }
  } finally {
    gameMath.random = random;
  }
  assert.equal(answers.size, 20);

  const timer = window.setTimeout;
  let showPrompt;
  try {
    window.setTimeout = (callback) => {
      showPrompt = callback;
    };
    Pet.scriptedEventDrivers.playingWithItem.call({
      item: { name: "8ball" },
      itemObject: {},
      pet: {
        y: 10,
        z: 10,
        petDefinition: { spritesheet: {} },
        setState() {},
        stopScriptedState() {},
      },
    });
  } finally {
    window.setTimeout = timer;
  }
  showPrompt();
  await wait(0);
  const confirm = App.getCurrentDisplay();
  const text = confirm.querySelector(".surface-stylized");
  const button = confirm.querySelector("button");
  assert.equal(
    text.querySelector("b").textContent,
    language === "ja" ? "マジック8ボール" : "매직 8볼",
  );
  assert.doesNotMatch(text.textContent, /[a-z]/i);
  assert.equal(
    button.textContent,
    language === "ja" ? "聞いてみる！" : "물어보기!",
  );
  button.click();
  assert.doesNotMatch(lastBubble().textContent, /[a-z]/i);
  lastBubble().parentElement.remove();
}

async function verifyLanguages() {
  const cases = [
    [
      "zh-CN",
      "宠物资料",
      "点外卖",
      "好友",
      "社交动态",
      "清空游戏数据",
      "系统设置",
      "音效",
    ],
    [
      "zh-TW",
      "寵物資料",
      "點外賣",
      "好友",
      "社交動態",
      "清空遊戲資料",
      "系統設定",
      "音效",
    ],
    [
      "zh-HK",
      "寵物資料",
      "點外賣",
      "好友",
      "社交動態",
      "清空遊戲數據",
      "系統設定",
      "音效",
    ],
    [
      "en",
      "Pet information",
      "Snapmeal",
      "friends",
      "social",
      "factory reset",
      "system settings",
      "sound fx",
    ],
    [
      "ja",
      "ペットの情報",
      "出前",
      "友だち",
      "タイムライン",
      "ゲームデータを消去",
      "システム設定",
      "効果音",
    ],
    [
      "ko",
      "펫 정보",
      "음식 배달",
      "친구",
      "소셜 피드",
      "게임 데이터 삭제",
      "시스템 설정",
      "효과음",
    ],
  ];
  const data = {
    settings: { classicMainMenuUI: false },
    records: { newspaper_delivery_ms: Date.now() },
  };
  const localizedSession = (language, verify) =>
    session({ media: true, language, online: true, data }, (s) => {
      const { document } = s.window;
      const game = s.evaluate("App");
      game.pet.stats.is_egg = false;
      game.petDefinition.lifeStage = s.evaluate(
        "PetDefinition.LIFE_STAGE.adult",
      );
      game.petDefinition.name = "Bread";
      const display = () => game.getCurrentDisplay();
      const normalize = (text) => text.trim().replace(/\s+/g, " ");
      const button = (label, container = display()) => {
        const options = [...container.querySelectorAll("button")];
        const match = options.find(
          (element) => normalize(element.textContent) === label,
        );
        assert.ok(
          match,
          `${language} missing ${label} among ${options.map((option) => normalize(option.textContent)).join(", ")}`,
        );
        return match;
      };
      const open = async (name) => {
        game.closeAllDisplays();
        game.handlers[name]();
        const opened = display();
        await wait(0);
        return opened;
      };
      return verify(s, { document, game, display, normalize, button, open });
    });
  for (const [
    language,
    info,
    food,
    friends,
    social,
    reset,
    system,
    sound,
  ] of cases) {
    await localizedSession(language, async (s, ui) => {
      const { document, game, display, normalize, button, open } = ui;
      assert.equal(document.documentElement.lang, language);
      assert.equal(document.title, s.frame.pocketHost.t("name"));
      const playerName = game.petDefinition.name;
      const messages = [
        ...game.definitions.mail.affirmations.flat(),
        ...game.definitions.tweets.generic.map(([post]) => post),
        ...Object.values(game.definitions.letterResponses)
          .flat()
          .map((reply) => reply.replaceAll("%name%", playerName)),
        ...Object.values(s.evaluate("Missions.TYPE_DESCRIPTIONS")),
      ];
      for (const message of messages) {
        const translation = game.translateText(message);
        if (language === "en") assert.equal(translation, message);
        else assert.notEqual(translation, message, language + ": " + message);
        if (message.includes(playerName))
          assert.ok(
            translation.includes(playerName),
            language + ": " + message,
          );
      }
      const [iceCream, greeting] = {
        "zh-CN": ["冰淇淋球", "你好！"],
        "zh-TW": ["冰淇淋球", "你好！"],
        "zh-HK": ["冰淇淋球", "你好！"],
        en: ["scoped icecream", "Hi!"],
        ja: ["アイスクリーム", "こんにちは！"],
        ko: ["아이스크림", "안녕하세요!"],
      }[language];
      for (const [phrase, expected] of [
        ["scoped icecream", iceCream],
        ["Hi!", greeting],
      ]) {
        const bubble = game.displayMessageBubble(phrase);
        assert.equal(bubble.textContent, expected, language);
        bubble.remove();
      }
      await verifyPetSpeech(s, language);
      await open("open_main_menu");
      assert.equal(
        display()
          .querySelector('[data-pocket-action="stats"]')
          .getAttribute("aria-label"),
        info,
      );
      await open("open_profile");
      assert.match(display().textContent, /Bread/);
      assert.equal(game.petDefinition.name, "Bread");
      await open("open_phone");
      const phone = [...display().querySelectorAll(".phone-app > span")];
      assert.equal(phone.length, 6);
      for (const [index, label] of [
        [0, food],
        [1, friends],
        [3, social],
      ])
        assert.equal(phone[index].textContent.trim(), label);
      phone[1].parentElement.querySelector("button").click();
      await wait(0);
      assert.doesNotMatch(
        display().textContent,
        /Hubchi|好友码|好友碼|friend code|Add Friend/i,
      );
      assert.equal(typeof game.apiService, "undefined");
      assert.equal(typeof game.handlers.open_hubchi_search, "undefined");
      assert.equal(typeof s.evaluate("Activities").goToOnlineHub, "undefined");
      assert.equal(Object.hasOwn(game.scene, "online_hub"), false);
      await open("open_settings");
      assert.ok(
        [...display().querySelectorAll("button")].every(
          (element) => !/固定|Pin to tabs|탭에 고정/.test(element.textContent),
        ),
      );
      button(s.frame.pocketHost.t("hideFooterStatus"));
      button(s.frame.pocketHost.t("returnToGames"));
      button(system).click();
      await wait(0);
      assert.ok(normalize(display().textContent).includes(sound));
      if (language !== "en")
        assert.doesNotMatch(
          display().textContent,
          /sound fx|system settin|classic menu/i,
        );
      await open("open_settings");
      button(reset).click();
      await wait(0);
      assert.doesNotMatch(display().textContent, /online ID|玩家\s*ID/i);

      await verifySocialFeed(s, language, open, button);
      await verifyPhoneCalls(s, language, open, button);
      await verifyFriendActivities(s, language, open, button);
      if (language.startsWith("zh-")) {
        assert.equal(
          game.translateText("BREAD  (x10)"),
          {
            "zh-CN": "面包 (×10)",
            "zh-TW": "麵包 (×10)",
            "zh-HK": "麪包 (×10)",
          }[language],
        );
      }
      if (language === "en")
        assert.ok(s.requested.every((name) => !name.startsWith("zh-")));

      game.closeAllDisplays();
      game.animals.treat = game.definitions.food.bread.sprite;
      game.animals.nextAttractMs = s.window.Date.now() - 1;
      const random = s.window.Math.random;
      try {
        s.window.Math.random = () => 0;
        s.evaluate("Activities.goToGarden()");
      } finally {
        s.window.Math.random = random;
      }
      await wait(0);
      const [arrivalText, promptText, confirmationText] = {
        "zh-CN": [
          /选中了你的后院作为新家/u,
          /起个名字吧/u,
          /已取名为「Crown」/u,
        ],
        "zh-TW": [
          /選中了你的後院作為新家/u,
          /起個名字吧/u,
          /已取名為「Crown」/u,
        ],
        "zh-HK": [
          /選中了你的後院作為新家/u,
          /起個名字吧/u,
          /已取名為「Crown」/u,
        ],
        en: [
          /has chosen your backyard/u,
          /Choose a name for/u,
          /Name set to Crown!/u,
        ],
        ja: [
          /裏庭を新しい住みかに選びました/u,
          /名前をつけてください/u,
          /名前を「Crown」にしました/u,
        ],
        ko: [
          /뒷마당을 새 보금자리로 골랐어요/u,
          /이름을 지어 주세요/u,
          /이름을 ‘Crown’\(으\)로 정했어요/u,
        ],
      }[language];
      assert.equal(game.animals.list.length, 1, language);
      const animal = game.animals.list[0];
      const arrival = document.querySelector(".screen-wrapper .popup");
      assert.match(arrival.textContent, arrivalText, language);
      assert.equal(
        arrival.querySelector("c-sprite").getAttribute("src"),
        animal.sprite,
      );
      arrival.close();
      await wait(0);
      const prompt = document.querySelector(".screen-wrapper .prompt");
      assert.match(prompt.textContent, promptText, language);
      assert.equal(
        prompt.querySelector("c-sprite").getAttribute("src"),
        animal.sprite,
      );
      const input = prompt.querySelector("input");
      assert.equal(input.value, game.getPetDisplayName(animal));
      input.value = "Crown";
      prompt.querySelector(".buttons-container button").click();
      await wait(0);
      assert.equal(animal.name, input.value);
      assert.match(
        document.querySelector(".screen-wrapper .popup").textContent,
        confirmationText,
        language,
      );
      arrival.close();
      assert.equal(document.querySelector(".screen-wrapper .prompt"), null);

      const traditionalBackyardCopy = [
        /食物已放好.*過幾個小時/su,
        /食物不見了.*選擇不留下/su,
        /確定把 Crown 放歸野外/u,
        /以下動物因照料不足.*Crown.*開心值降到零/su,
      ];
      const [foodPlaced, visitorLeft, releaseQuestion, animalLeft] = {
        "zh-CN": [
          /食物已放好.*过几个小时/su,
          /食物不见了.*选择不留下/su,
          /确定把 Crown 放归野外/u,
          /以下动物因照料不足.*Crown.*开心值降到零/su,
        ],
        "zh-TW": traditionalBackyardCopy,
        "zh-HK": traditionalBackyardCopy,
        en: [
          /The food has been placed.*Check back in a few hours/su,
          /food you placed out.*chose not to stay/su,
          /release Crown back into the wild/u,
          /these animals left.*Crown.*When animals lose all happiness/su,
        ],
        ja: [
          /エサを置きました.*数時間後に/su,
          /エサがなくなりました.*残らないことにしました/su,
          /Crownを野生に帰しますか/u,
          /次の動物たちが出ていきました.*Crown.*ごきげん度がゼロ/su,
        ],
        ko: [
          /먹이를 놓았어요.*몇 시간 뒤에/su,
          /먹이가 없어졌어요.*머무르지 않기로 했어요/su,
          /‘Crown’\(을\)를 야생으로 돌려보낼까요/u,
          /다음 동물들이 떠났어요.*Crown.*행복도가 0/su,
        ],
      }[language];
      const choose = async (label) => {
        button(game.translateText(label)).click();
        await wait(0);
      };
      game.closeAllDisplays();
      document.querySelector(".pocket-outdoor-home").click();
      assert.equal(game.currentScene, game.scene.home);
      await open("open_care_menu");
      await choose("Animals");
      button(animal.name).click();
      await wait(0);
      await choose("Release");
      assert.match(display().textContent, releaseQuestion, language);
      await choose("no");
      await open("open_care_menu");
      await choose("Animals");
      await choose("Attract Animal");
      game.pet.inventory.food = { bread: 2 };
      await choose("Place food");
      display().querySelector("#accept-btn").click();
      await wait(0);
      const placed = display().querySelector(".surface-stylized");
      assert.match(placed.textContent, foodPlaced, language);
      assert.equal(placed.querySelectorAll("br").length, 2);
      assert.equal(game.animals.treat, game.definitions.food.bread.sprite);

      game.closeAllDisplays();
      game.animals.treatBiteCount = 2;
      game.animals.nextAttractMs = s.window.Date.now() - 1;
      animal.stats.current_happiness = 0;
      try {
        s.window.Math.random = () => 0.5;
        s.evaluate("Activities.goToGarden()");
      } finally {
        s.window.Math.random = random;
      }
      await wait(0);
      const visit = document.querySelector(
        ".screen-wrapper .confirm .surface-stylized",
      );
      assert.match(visit.textContent, visitorLeft, language);
      assert.equal(visit.querySelectorAll("br").length, 2);
      const departure = document.querySelector(
        ".screen-wrapper .generic-list-container:not(.confirm)",
      );
      assert.match(departure.textContent, animalLeft, language);
      assert.equal(
        departure.querySelector("c-sprite").getAttribute("src"),
        animal.sprite,
      );
      assert.equal(game.animals.treat, null);
      assert.equal(game.animals.list.length, 0);
      await verifyGardenTranslations(s, language);
      await verifyMarketTranslations(s, language);
      await verifyMallTranslations(s, language);
      await verifyShopDescriptions(s, language, open, button);
      await verifyRestaurantTranslations(s, language);
      await verifyStoryText(s, language);
      await verifyMiniGameTranslations(s, language, open);
      await verifyDynamicDialogTranslations(s, language, open, button);
      await verifyMissionAndAchievementRewards(s, language, open, button);
      await verifyMailDeliveryTranslations(s, language);
      await verifyLocalizedReviewFollowups(s, language);
      await verifyCatalogLabels(s, language, open, button);
      await verifyRevisedChineseLabels(s, language);
    });

    await localizedSession(language, async (s, { open, button }) => {
      await verifyClinicTranslations(s, language);
      await verifyCareAndGrowthTranslations(s, language, open, button);
      await verifyEggFlow(s, language, open, button);
    });

    await session({ media: false, language }, (s) => {
      const notice = s.window.document.querySelector("#notice");
      assert.equal(
        notice.querySelector("p").textContent,
        s.frame.pocketHost.t("unavailable"),
      );
      assert.equal(notice.querySelector("#pin"), null);
      assert.equal(
        notice.querySelector("button").textContent,
        s.frame.pocketHost.t("returnToGames"),
      );
    });
  }
  await session(
    { media: true, language: "ja", failedFile: "scripts.json" },
    (s) => {
      assert.match(
        s.window.document.querySelector("#game-error p").textContent,
        /読み込めませんでした/,
      );
      s.window.document.querySelector("#game-error button").click();
      assert.equal(s.exits, 1);
    },
  );
}
async function verifyInstalledScreen(shell, pack) {
  const scope = "https://unit.invalid/HWorkTime/";
  const entries = new Map(
    pack.files.map((file) => [new URL(file, scope).href, file]),
  );
  const listeners = {};
  const self = {
    registration: { scope },
    location: new URL(scope),
    WORKTIME_SHELL: shell,
    addEventListener: (name, fn) => {
      listeners[name] = fn;
    },
  };
  const caches = {
    keys: async () => [pack.cache],
    match: async (url, { cacheName }) => {
      if (cacheName !== pack.cache) return undefined;
      if (url === scope + ".worktime-offline-pack")
        return new Response(pack.id);
      return entries.has(url) ? new Response(entries.get(url)) : undefined;
    },
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(site, "service-worker.js"), "utf8"),
    {
      self,
      caches,
      URL,
      Map,
      Set,
      Response,
      importScripts() {},
      fetch() {
        throw Error("Unexpected network request");
      },
    },
  );
  for (const file of [
    "index.html",
    "boot.js",
    "embedded.css",
    "media.json",
    ...(startupScripts.bundle ? [startupScripts.bundle] : []),
  ]) {
    const url = scope + "assets/vendor/pocket-companion/" + file;
    let response;
    listeners.fetch({
      request: {
        method: "GET",
        url,
        mode: file.endsWith(".html") ? "navigate" : "same-origin",
      },
      respondWith(promise) {
        response = promise;
      },
    });
    const cached = await response;
    assert.ok(cached?.ok, file);
    assert.equal((await cached.text()).split("?")[0], url.slice(scope.length));
  }
}

async function verifySchoolAndWorkTranslations() {
  for (const language of Object.keys(locales)) {
    const clock = { now: new Date(2026, 2, 3, 12).getTime() };
    await session(
      { media: true, online: true, language, clock, data: savedPet(clock.now) },
      async (s) => {
        const { App: game, PetDefinition } = s.evaluate(
          "({ App, PetDefinition })",
        );
        const pet = game.petDefinition;
        pet.name = "School  <em> & ◆";
        pet.nameOrigin = "player";
        const words = (value) =>
          game.translateText(value, { protectExactName: false });
        const display = () => game.getCurrentDisplay();
        const text = (element) => element.textContent.trim();
        const assertNamed = (element) => {
          const copy = element.cloneNode(true);
          const name = copy.querySelector(
            ".pocket-dialog-pet-name[translate=no]",
          );
          assert.equal(name.textContent, pet.name);
          assert.equal(copy.querySelector("em"), null);
          name.remove();
          assertLocalizedUiText(copy.textContent, language, "school and work");
        };
        pet.stats.schoolClassesToday = game.constants.SCHOOL.maxClassesPerDay;
        await game.handlers.go_to_school();
        await wait(0);
        const popup = s.window.document.querySelector(".screen-wrapper .popup");
        assertNamed(popup);
        assert.ok(text(popup).includes(words("7:00 AM")));

        game.closeAllDisplays();
        pet.lifeStage = PetDefinition.LIFE_STAGE.adult;
        pet.stats.current_logic = 79;
        const job = (list, label) =>
          [...list.querySelectorAll("button")].find((button) =>
            text(button).includes(words(label)),
          );
        let jobs = game.handlers.open_works_list();
        await wait(0);
        const teacher = job(jobs, "School Teacher");
        const requirement = words("Requires high <b>Logic</b> skill").replace(
          /<[^>]+>/gu,
          "",
        );
        assert.equal(text(teacher.querySelector("small")), requirement);
        assert.equal(teacher.disabled, true);
        pet.stats.current_logic = 80;
        game.closeAllDisplays();
        jobs = game.handlers.open_works_list();
        await wait(0);
        job(jobs, "School Teacher").click();
        await wait(0);
        const offer = display().querySelector(".surface-stylized");
        assertNamed(offer);
        assert.ok(text(offer).includes(words("2h")));
        assert.match(text(offer), /600/u);
      },
    );
  }
}

async function verifyTravelTranslations() {
  for (const language of Object.keys(locales)) {
    await session(
      { media: true, online: true, language, data: savedPet(Date.now()) },
      async (s) => {
        const {
          App: game,
          Activities,
          PetDefinition,
        } = s.evaluate("({ App, Activities, PetDefinition })");
        const pet = game.petDefinition;
        pet.name = "Beach  <em> & ◆";
        pet.nameOrigin = "player";
        const words = (value) =>
          game.translateText(value, { protectExactName: false });
        const display = () => game.getCurrentDisplay();
        const openVacation = async () => {
          game.closeAllDisplays();
          game.handlers.open_phone();
          await wait(0);
          const entry = [...display().querySelectorAll(".phone-app")].find(
            (element) =>
              element.querySelector(".ellipsis").textContent.trim() ===
              words("vacation"),
          );
          assert.ok(entry);
          return entry.querySelector("button");
        };
        pet.lifeStage = PetDefinition.LIFE_STAGE.baby;
        assert.equal((await openVacation()).disabled, true);
        pet.lifeStage = PetDefinition.LIFE_STAGE.adult;
        pet.stats.gold = 0;
        (await openVacation()).click();
        await wait(0);
        const offer = display().querySelector(".surface-stylized");
        const copy = offer.cloneNode(true);
        const names = [...copy.querySelectorAll(".pocket-dialog-pet-name")];
        assert.deepEqual(
          names.map((name) => name.textContent),
          [pet.name, pet.name, pet.name],
        );
        names.forEach((name) => name.remove());
        assert.match(copy.textContent, /250/u);
        assertLocalizedUiText(copy.textContent, language, "vacation");
        const start = [...display().querySelectorAll("button")].find(
          (button) =>
            button.textContent.trim() === words("Start vacation ($250)"),
        );
        start.click();
        await wait(0);
        const lackFunds = s.window.document.querySelector(
          ".screen-wrapper .popup",
        );
        assert.equal(
          lackFunds.textContent.trim(),
          words("Don't have enough money!"),
        );
        assert.equal(pet.stats.gold, 0);
        game.closeAllDisplays();
        game.playAdvancedSound = () => ({ stop() {} });
        Activities.task_foam = (done) => done();
        Activities.seaVacation();
        game.getGameplayControlsState().onclick();
        await wait(0);
        const returnCopy = words(
          "Are you sure you want to end ◆'s vacation?",
        ).replace("◆", () => pet.name);
        assert.equal(
          display().querySelector(".surface-stylized").textContent.trim(),
          returnCopy,
        );
      },
    );
  }
}

async function verifyPhoneDetails(s) {
  const game = s.evaluate("App");
  const display = () => game.getCurrentDisplay();
  const message = () => display().textContent.replace(/\s+/g, " ");
  const button = (label) => {
    const match = Array.from(display().querySelectorAll("button")).find(
      (element) => element.textContent.trim() === label,
    );
    assert.ok(match, `Missing ${label} in ${message()}`);
    return match;
  };
  const openPhoneApp = async (label) => {
    game.closeAllDisplays();
    game.handlers.open_phone();
    await wait(0);
    const caption = Array.from(
      display().querySelectorAll(".phone-app > span"),
    ).find((element) => element.textContent.trim() === label);
    assert.ok(caption, label);
    caption.parentElement.querySelector("button").click();
    await wait(0);
  };

  await openPhoneApp("点外卖");
  display().querySelector(".flex-grid-2x button:not(#submit-order)").click();
  await wait(0);
  assert.equal(
    display().querySelector("#submit-order .badge").textContent,
    "下单",
  );
  display().querySelector("#submit-order").click();
  await wait(0);
  assert.match(message(), /确认下单？\s*订单合计：\s*\$\d+/u);

  await openPhoneApp("社交动态");
  assert.match(message(), /发动态.*浏览动态.*找好友.*发消息/u);
  button("找好友").click();
  await wait(0);
  const candidate = display().querySelector("button.bg-bef-1");
  assert.ok(candidate, "Missing in-game friend candidate");
  candidate.click();
  await wait(0);
  const friends = game.petDefinition.friends;
  const friendCount = friends.length;
  const originalRandom = s.window.Math.random;
  try {
    s.window.Math.random = () => 0.99;
    button("是").click();
  } finally {
    s.window.Math.random = originalRandom;
  }
  assert.equal(friends.length, friendCount + 1);
  const friend = friends.at(-1);
  const friendName = game.getPetDisplayName(friend);

  await openPhoneApp("好友");
  button(friendName).click();
  await wait(0);
  assert.ok(button("好友资料"));
  assert.ok(button("送礼物"));
  button("一起玩").click();
  await wait(0);
  assert.match(message(), /去哪里玩？.*好友家.*自己家.*百货中心.*海滩/u);

  await openPhoneApp("社交动态");
  button("发消息").click();
  await wait(0);
  button(friendName).click();
  await wait(0);
  assert.equal(
    display().querySelector("textarea").placeholder,
    `给 ${friendName} 写条消息`,
  );
  friends.pop();

  const lastBirthday = game.petDefinition.lastBirthday;
  game.petDefinition.lastBirthday = Date.now();
  await openPhoneApp("过生日");
  assert.match(
    message(),
    /小安 还没到进入下一成长阶段的时间。.*距离下次生日还有\s*3 天/u,
  );
  game.petDefinition.lastBirthday = lastBirthday;

  await openPhoneApp("度假");
  assert.match(message(), /要送 小安 去度假吗？.*费用为 250 金币。/u);
  assert.ok(button("开始度假（250 金币）"));

  await openPhoneApp("送走宠物");
  assert.match(
    message(),
    /要把这只宠物送回它的家乡星球吗？.*小安.*你会收到一颗新的宠物蛋来养。/u,
  );
  button("是").click();
  await wait(0);
  assert.match(message(), /确定要送走当前的宠物吗？/u);
  assert.ok(button("确认送走"));

  game.closeAllDisplays();
}

async function verifyUnderworldShop(s) {
  const game = s.evaluate("App");
  const inventory = game.pet.inventory.misc;
  const ticketKey = "underworld tickets";
  const previousAmount = inventory[ticketKey];
  for (const amount of [0, 4]) {
    inventory[ticketKey] = amount;
    game.handlers.open_underworld_menu();
    await wait(0);
    const shop = Array.from(
      game.getCurrentDisplay().querySelectorAll("button"),
    ).find((button) => button.textContent.trim() === "商店");
    assert.ok(shop);
    shop.click();
    await wait(0);
    const card = game.getCurrentDisplay().querySelector(".slider-item");
    assert.match(card.textContent, /冥界门票/u);
    assert.match(card.textContent, new RegExp(`\\(x${amount}\\)`, "iu"));
    assert.match(card.textContent, /x50/iu);
    game.closeAllDisplays();
  }
  if (previousAmount === undefined) delete inventory[ticketKey];
  else inventory[ticketKey] = previousAmount;
}

async function verifyUnderworldTravel({ evaluate, window }) {
  const game = evaluate("App");
  const { food, misc } = game.pet.inventory;
  const candy = game.constants.UNDERWORLD_TREAT_CURRENCY;
  const ticket = "underworld tickets";
  const display = () => game.getCurrentDisplay();
  const location = () =>
    display().querySelector("#activity-name").textContent.trim();
  const confirmCount = () =>
    window.document.querySelectorAll(".screen-wrapper .display.confirm").length;
  const click = async (label) => {
    await wait(0);
    const current = display();
    const buttons = (current.scrollArea ?? current).querySelectorAll("button");
    const button = [...buttons].find(
      (item) => item.textContent.trim() === label,
    );
    assert.ok(button, `Missing button: ${label}`);
    button.click();
  };
  const enter = async (remainingTickets) => {
    await click("进入冥界");
    await wait(0);
    assert.match(display().textContent, /要进入冥界吗？.*1 张\s*冥界门票/su);
    await click("是");
    assert.equal(misc[ticket], remainingTickets);
    assert.equal(game.currentScene.image, game.scene.devil_town_exterior.image);
    await wait(0);
    assert.equal(location(), "聚会场所");
  };
  const assertExitPrompt = (map, remainingTickets) => {
    assert.match(
      display().textContent,
      /确定离开冥界吗？再次进入需要消耗 1 张冥界门票。/u,
    );
    assert.equal(confirmCount(), 1);
    assert.equal(map.isConnected, true);
    assert.equal(game.currentScene.image, game.scene.devil_town_exterior.image);
    assert.equal(misc[ticket], remainingTickets);
  };

  game.closeAllDisplays();
  game.pet.stats.is_egg = false;
  game.petDefinition.lifeStage = evaluate("PetDefinition.LIFE_STAGE.adult");
  food[candy] = 50;
  game.handlers.open_underworld_menu();
  await click("进入冥界");
  await click(game.translateText("open shop"));
  display().querySelector("#accept-btn").click();
  assert.equal(food[candy], 0);
  assert.equal(misc[ticket], 3);
  display().querySelector("#cancel-btn").click();

  await enter(2);
  display().querySelector("#apply").click();
  assert.equal(game.currentScene, game.scene.devil_town_gathering);
  game.gameplayControlsOverwrite();
  await click("返回");
  await wait(0);
  assert.equal(location(), "聚会场所");
  assert.equal(misc[ticket], 2);

  let map = display();
  map.querySelector("#list").click();
  await click("#1 冥界出口");
  await wait(0);
  assert.equal(location(), "冥界出口");
  map.querySelector("#apply").click();
  map.querySelector("#cancel").click();
  await wait(0);
  assertExitPrompt(map, 2);
  await click("取消");
  assert.equal(display(), map);
  assert.equal(location(), "冥界出口");
  assert.equal(confirmCount(), 0);
  map.querySelector("#apply").click();
  await click("离开冥界");
  assert.equal(map.isConnected, false);
  assert.equal(game.currentScene, game.scene.home);
  assert.equal(misc[ticket], 2);

  await enter(1);
  map = display();
  map.querySelector("#cancel").click();
  await wait(0);
  assertExitPrompt(map, 1);
  await click("取消");
  assert.equal(display(), map);
  assert.equal(location(), "聚会场所");
  map.querySelector("#cancel").click();
  await click("离开冥界");
  assert.equal(map.isConnected, false);
  assert.equal(game.currentScene, game.scene.home);
  assert.equal(misc[ticket], 1);

  game.closeAllDisplays();
  await game.handlers.open_activity_list();
  display().querySelector("#cancel").click();
  assert.equal(confirmCount(), 0);
  assert.equal(game.currentScene, game.scene.home);
}

async function verifySaveFiles(s, language) {
  const { window } = s;
  const { document } = window;
  const host = s.frame.pocketHost;
  const game = s.evaluate("App");
  const words = (text) => game.translateText(text, { protectExactName: false });
  const original = structuredClone(s.data);
  const petName = "Save  <em> & ◆";
  const display = () => game.getCurrentDisplay();
  async function click(source, panel = display()) {
    const button = [...panel.querySelectorAll("button")].find(
      (element) => element.textContent.trim() === words(source),
    );
    assert.ok(button, language + " " + source);
    button.click();
    await wait(0);
  }
  game.closeAllDisplays();
  game.handlers.open_settings();
  await wait(0);
  await click(
    language === "en"
      ? s.evaluate('ellipsis("save management")')
      : "save management",
  );
  const menu = display();
  const input = menu.querySelector("input[type=file]");
  const exportButton = menu.querySelector(".fa-upload").closest("button");
  assert.equal(input.closest("label").textContent, words("Import"));
  assert.equal(exportButton.textContent.trim(), words("Export"));
  let exported, filename;
  window.URL.createObjectURL = (blob) => {
    exported = blob;
    return "blob:local-save";
  };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function () {
    filename = this.download;
  };
  exportButton.click();
  await wait(0);
  assert.match(filename, /\.tws$/u);
  assert.ok(exported.size > 0);
  assert.equal(document.querySelector(".screen-wrapper .popup"), null);

  game.importSaveCode("save:%:endsave");
  await wait(0);
  const damaged = document.querySelector(".screen-wrapper .popup");
  assert.equal(damaged.textContent.trim(), words("Save file is corrupted"));
  damaged.close();
  assert.deepEqual(s.data, original);

  const code = await game.getSaveCode({
    ...original,
    user_id: "other",
    pet: { ...original.pet, name: petName, nameOrigin: "player" },
  });
  const file = new window.File([code], filename);
  Object.defineProperty(input, "files", { value: [file] });
  const confirmImport = async () => {
    input.dispatchEvent(new window.Event("change"));
    for (
      let attempt = 0;
      attempt < 10 && !display()?.matches(".confirm");
      attempt++
    )
      await wait(10);
    assert.ok(display().querySelector("c-sprite"));
    assert.equal(
      display().querySelector(".pocket-dialog-pet-name").textContent,
      petName,
    );
    await click("yes");
    assert.equal(
      display().querySelector(".pocket-dialog-pet-name").textContent,
      petName,
    );
    await click("as active pet");
    assert.equal(
      display().querySelector(".surface-stylized").textContent.trim(),
      words("Are you sure? This will <b>remove</b> your current pet").replace(
        /<[^>]+>/gu,
        "",
      ),
    );
  };
  await confirmImport();
  await click("no");
  assert.deepEqual(s.data, original);
  game.closeAllDisplays();
  await confirmImport();
  const write = host.write;
  host.write = (next, confirmed) => {
    assert.equal(confirmed, true);
    return write(next);
  };
  await click("yes");
  assert.equal(s.data.pet.name, petName);
  const success = document.querySelector(".screen-wrapper .popup");
  assert.equal(
    success.textContent.trim(),
    words("◆ is now your pet!").replace("◆", () => petName),
  );
  success.close();
  assert.equal(s.restarts, 1);
}

async function verifySaveManagementTranslations() {
  for (const language of Object.keys(locales)) {
    await session(
      {
        media: true,
        direct: language === "zh-CN" || language === "ja",
        online: language !== "zh-CN" && language !== "ja",
        language,
        data: savedPet(Date.now()),
      },
      (s) => verifySaveFiles(s, language),
    );
  }
  for (const failedSave of ["invalidSave", "saveLoadFailed"]) {
    await session({ media: true, failedSave }, (s) => {
      assert.equal(s.writes, 0);
      assert.equal(
        s.window.document.querySelector("#game-error p").textContent,
        s.frame.pocketHost.t(failedSave),
      );
    });
  }
}

async function verifyUnavailableCamera(s) {
  const { window } = s;
  const game = s.evaluate("App");
  const click = async (label) => {
    const button = [
      ...game.getCurrentDisplay().querySelectorAll("button"),
    ].find((entry) => entry.textContent.trim() === label);
    assert.ok(button, `Missing ${label}`);
    button.click();
    await wait(0);
  };
  game.petDefinition.lifeStage = s.evaluate("PetDefinition.LIFE_STAGE.adult");
  const mission = s.evaluate('Missions.current.find(m => m.type === "cook")');
  const originalCounter = mission.counter;
  const originalExpression = game.pet.stats.current_expression;
  const cameraErrors = [undefined, "NotAllowedError", "NotFoundError"];
  for (const error of cameraErrors) {
    const mediaDevices = error && {
      getUserMedia: async () => {
        throw new window.DOMException(error, error);
      },
    };
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: mediaDevices,
      configurable: true,
    });
    game.closeAllDisplays();
    const originalObjects = game.drawer.objects.filter(Boolean).length;
    game.handlers.open_feeding_menu();
    await wait(0);
    await click("烹饪");
    await click("相机");
    await click(game.translateText("start"));
    assert.equal(game.disableGameplayControls, true);
    assert.ok(game.drawer.objects.filter(Boolean).length > originalObjects);
    game.gameplayControlsOverwrite();
    await wait(0);
    assert.match(
      game.getCurrentDisplay().textContent,
      /无法在这台设备上启用相机/u,
    );
    await click("返回");
    assert.equal(game.disableGameplayControls, false);
    assert.equal(game.gameplayControlsOverwrite, undefined);
    assert.equal(game.drawer.objects.filter(Boolean).length, originalObjects);
    assert.equal(game.pet.isDuringScriptedState(), false);
    assert.equal(
      window.document.querySelector(".screen-wrapper > .webcam-container"),
      null,
    );
    assert.equal(mission.counter, originalCounter);
    assert.equal(game.pet.stats.current_expression, originalExpression);
  }
}

async function verifyStageMissions(s) {
  const game = s.evaluate("App");
  const missions = s.evaluate("Missions");
  const stages = s.evaluate("PetDefinition.LIFE_STAGE");
  const childTasks = ["cook", "order_food", "go_to_restaurant"];
  const teenTasks = ["gift", "check_social_post", "go_to_rabbithole"];
  const schoolTask = "earn_school_points";
  const blockedByStage = {
    baby: [...childTasks, ...teenTasks, schoolTask],
    child: teenTasks,
    teen: [],
    adult: [schoolTask],
    elder: [schoolTask],
  };
  for (const [stage, blocked] of Object.entries(blockedByStage)) {
    game.petDefinition.lifeStage = stages[stage];
    const excluded = Object.keys(missions.TYPES).filter(
      (type) => !missions.canAssign(type),
    );
    assert.deepEqual(excluded.sort(), [...blocked].sort(), stage);
    missions.refreshTime = Date.now() - 1;
    missions.refreshIfNeeded();
    const assigned = Array.from(missions.current, ({ type }) => type);
    assert.equal(new Set(assigned).size, 8, stage);
    assert.ok(
      assigned.every((type) => !blocked.includes(type)),
      stage,
    );
  }

  const completedSchool = {
    type: schoolTask,
    counter: 2,
    targetCount: 2,
    pts: 25,
    isDone: true,
  };
  const unfinishedSchool = {
    type: schoolTask,
    counter: 1,
    targetCount: 2,
    pts: 25,
  };
  const unfinishedMeal = { type: "food", counter: 1, targetCount: 2, pts: 25 };
  missions.current = [unfinishedSchool, unfinishedMeal];
  missions.currentStep = 2;
  missions.currentPts = 100;
  const refreshTime = missions.refreshTime;
  game.petDefinition.lifeStage = stages.teen;
  assert.equal(missions.refreshIfNeeded(), false);
  game.petDefinition.lifeStage = stages.adult;
  missions.openMenu();
  assert.equal(missions.current.length, 2);
  assert.ok(missions.current.includes(unfinishedMeal));
  assert.ok(missions.current.every(({ type }) => type !== schoolTask));
  assert.equal(missions.currentStep, 2);
  assert.equal(missions.currentPts, 100);
  assert.equal(missions.refreshTime, refreshTime);

  game.closeAllDisplays();
  missions.current = [completedSchool, unfinishedMeal];
  const menu = missions.openMenu();
  await wait(0);
  const reward = [...menu.querySelectorAll("button")].find((button) =>
    button.textContent.includes("在学校获得点数"),
  );
  assert.ok(reward && !reward.disabled);
  reward.click();
  assert.equal(missions.currentPts, 125);
  assert.equal(missions.currentStep, 3);
}

async function verifyObsoletePrompts(s) {
  const game = s.evaluate("App");
  assert.ok(
    game.definitions.tweets.generic.every(
      ([text, , background]) =>
        !text.includes("#Hubchi") && !background?.endsWith("online_hub_01.png"),
    ),
  );

  game.closeAllDisplays();
  game.awayTime = "5 minutes";
  s.window.dispatchEvent(
    new s.window.Event("beforeinstallprompt", { cancelable: true }),
  );
  const prompt = game.getCurrentDisplay();
  assert.ok(prompt?.matches(".confirm"));
  prompt.querySelector(".back-btn").click();
  await wait(0);
  assert.equal(game.haveAnyDisplays(), false);
}

async function verifyEvolutionBranch({ evaluate }) {
  const game = evaluate("App");
  const pet = game.petDefinition;
  const previousStage = pet.lifeStage;
  const previousSprite = pet.sprite;
  const previousSetting = game.settings.skillsAffectingEvolution;
  const previousStats = [
    pet.stats.current_care,
    pet.stats.current_expression,
    pet.stats.current_logic,
    pet.stats.current_endurance,
  ];
  const cases = [
    { stage: "baby", care: 1, skills: [80, 60, 30], branch: 1, label: "耐力" },
    { stage: "child", care: 2, skills: [30, 0, 0], branch: 2, label: "逻辑" },
    { stage: "teen", care: 2, skills: [31, 0, 0], branch: 3, label: "表达" },
    { stage: "teen", care: 3, skills: [50, 60, 10], branch: 2, label: "逻辑" },
    { stage: "teen", care: 3, skills: [60, 60, 60], branch: 1, label: "耐力" },
    {
      stage: "teen",
      care: 3,
      skills: [0, 90, 0],
      enabled: false,
      branch: 3,
      label: "表达",
    },
    { stage: "adult", care: 2, skills: [50, 60, 70], branch: 1 },
    { stage: "elder", care: 2, skills: [50, 60, 70] },
  ];
  try {
    for (const {
      stage,
      care,
      skills,
      enabled = true,
      branch,
      label,
    } of cases) {
      game.closeAllDisplays();
      const lifeStage = evaluate(`PetDefinition.LIFE_STAGE.${stage}`);
      const sprite = evaluate(
        `Object.keys(GROWTH_CHART).find(sprite => PetDefinition.getLifeStage(sprite) === ${lifeStage}) ?? PET_ELDER_CHARACTERS[0]`,
      );
      pet.lifeStage = lifeStage;
      pet.sprite = sprite;
      game.settings.skillsAffectingEvolution = enabled;
      [
        pet.stats.current_care,
        pet.stats.current_expression,
        pet.stats.current_logic,
        pet.stats.current_endurance,
      ] = [care, ...skills];

      const candidates = pet.getPossibleEvolutions(false, true);
      const actual = pet.getPossibleEvolutions(false);
      if (branch) assert.equal(actual[0], candidates[branch - 1]);
      else assert.equal(actual, false);

      game.handlers.open_stats();
      const display = game.getCurrentDisplay();
      display.querySelector('[for="tab-2"]').click();
      await wait(0);
      const marks = display.querySelectorAll(
        ".tab.active .pocket-evolution-mark",
      );
      assert.equal(marks.length, label ? 1 : 0);
      if (label) {
        assert.equal(marks[0].parentElement.textContent.trim(), label);
        assert.equal(marks[0].getAttribute("aria-label"), "当前进化分支");
        assert.equal(marks[0].title, "当前进化分支");
        assert.equal(marks[0].getAttribute("role"), "img");
      }
    }
  } finally {
    game.closeAllDisplays();
    pet.lifeStage = previousStage;
    pet.sprite = previousSprite;
    game.settings.skillsAffectingEvolution = previousSetting;
    [
      pet.stats.current_care,
      pet.stats.current_expression,
      pet.stats.current_logic,
      pet.stats.current_endurance,
    ] = previousStats;
  }
}

async function verifyMenuTranslations(s) {
  const game = s.evaluate("App");
  const plant = s.evaluate('new Plant({ name: "tomato" })');
  for (const [open, expected] of [
    [() => game.handlers.open_stats(), /金币.*睡眠/su],
    [() => game.handlers.open_traits(), /勤劳.*容易尿急.*善于议价/su],
    [
      () => game.handlers.open_achievements_list(),
      /摸摸头！.*工作狂.*宠物美容大师.*拼图大师/su,
    ],
    [
      () => game.handlers.open_works_list(),
      /摊位店员.*办公室职员.*健美运动员/su,
    ],
    [() => game.handlers.open_active_buffs("garden"), /当前没有花园增益/u],
    [
      () => game.handlers.open_plant_stats(plant),
      /距离下次生长：.*已缺水.*距离枯死：/su,
    ],
  ]) {
    game.closeAllDisplays();
    open();
    await wait(0);
    assert.match(game.getCurrentDisplay().textContent, expected);
  }

  const petName = game.petDefinition.name;
  try {
    for (const [name, open, expected] of [
      ["Snowy Stars", "open_background_pattern_list", /雪与星.*切换/su],
      ["Patchy", "open_decoration_overlay_list", /斑驳叶片.*切换/su],
    ]) {
      game.petDefinition.name = name;
      game.closeAllDisplays();
      const slider = game.handlers[open]();
      await wait(0);
      assert.match(slider.textContent, expected);
    }
  } finally {
    game.petDefinition.name = petName;
  }

  game.closeAllDisplays();
  game.handlers.open_profile();
  await wait(0);
  const profile = game.getCurrentDisplay();
  assert.match(profile.textContent, /游玩时间/u);
  assert.doesNotMatch(profile.textContent, /用户\s*ID|\buid\s*:/iu);
  assert.equal(profile.querySelector("[data-copy], #copy-btn"), null);

  game.closeAllDisplays();
  const furniture = game.handlers.open_furniture_list();
  furniture.querySelector(".top-slot.right").click();
  await wait(0);
  const couch = Array.from(
    game.getCurrentDisplay().querySelectorAll("button"),
  ).find((button) => button.textContent.trim() === "复古沙发");
  assert.ok(couch);
  couch.click();
  await wait(0);
  assert.match(
    furniture.querySelector(".slider-item").textContent,
    /复古沙发/u,
  );

  game.closeAllDisplays();
  game.handlers.open_market_menu();
  await wait(0);
  const buySeeds = Array.from(
    game.getCurrentDisplay().querySelectorAll("button"),
  ).find((button) => button.textContent.trim() === "购买种子");
  assert.ok(buySeeds);
  buySeeds.click();
  await wait(0);
  const seed = game.getCurrentDisplay().querySelector(".slider-item");
  assert.match(seed.textContent, /番茄种子 \(×\d+\)/u);
  game.closeAllDisplays();
}

function loadOfflinePet() {
  const context = vm.createContext({ Date, structuredClone, setTimeout });
  for (const file of [
    "resources/data/CharacterDefinitions.js",
    "resources/data/GrowthChart.js",
    "src/OfflinePet.js",
  ])
    vm.runInContext(read(file), context, { filename: file });
  return vm.runInContext("PocketPetOffline", context);
}

function savedPet(lastTime, stats = {}) {
  return {
    user_id: "pocket-pet-offline-test",
    last_time: lastTime,
    settings: { automaticAging: false },
    pet: {
      name: "Mochi",
      sprite: "resources/img/character/chara_133b.png",
      birthday: lastTime,
      lastBirthday: lastTime,
      traits: [],
      stats: { is_egg: false, current_hunger: 80, current_fun: 60, ...stats },
    },
  };
}

async function verifyGenderRules() {
  const now = Date.now();
  const legacy = savedPet(now, { is_egg: true, gender: "genderless" });
  legacy.settings.genderedPets = false;
  const friend = {
    name: "Friend",
    sprite: "resources/img/character/chara_133b.png",
    petId: "saved-friend",
    stats: { gender: "invalid", player_friendship: 75 },
  };
  legacy.pet.friends = [friend];
  legacy.pet.family = [
    [{ ...friend, stats: { gender: "venus" } }, { name: "Ancestor" }],
  ];
  legacy.pet.deceasedPredecessors = [
    { name: "Predecessor", family: legacy.pet.family },
  ];

  const model = loadOfflinePet();
  const restore = (data, time = now) =>
    model.restore(data, time, { offline: false });
  const { pet } = await restore(legacy);
  assert.match(pet.stats.gender, /^(mars|venus)$/);
  assert.equal(pet.friends[0].stats.gender, "venus");
  assert.equal(pet.friends[0].stats.player_friendship, 75);
  assert.equal(pet.deceasedPredecessors[0].family[0][0].stats.gender, "venus");
  assert.match(pet.deceasedPredecessors[0].stats.gender, /^(mars|venus)$/);
  assert.deepEqual(pet, (await restore(legacy, now + 1000)).pet);
  assert.equal(legacy.pet.stats.gender, "genderless");
  assert.equal(legacy.pet.deceasedPredecessors[0].stats, undefined);

  const noIds = structuredClone(legacy);
  const friendCopy = {
    ...friend,
    petId: undefined,
    birthday: now - 1000,
    stats: { gender: "mars", player_friendship: 75 },
  };
  const familyCopy = {
    ...friendCopy,
    birthday: new Date(friendCopy.birthday).toISOString(),
    stats: {},
  };
  noIds.pet.friends = [friendCopy];
  noIds.pet.family = [[familyCopy]];
  const linked = (await restore(noIds)).pet;
  assert.equal(
    linked.family[0][0].stats.gender,
    "mars",
    "Recognize copies in pre-ID saves",
  );
  const versionOne = structuredClone(noIds);
  versionOne.settings.genderVersion = 1;
  versionOne.pet.friends[0].petId = linked.friends[0].petId;
  versionOne.pet.family[0][0].stats.gender = "venus";
  assert.equal(
    (await restore(versionOne)).pet.family[0][0].stats.gender,
    "mars",
  );
  assert.equal(
    model.migrateGenderSettings(versionOne.settings).genderedPets,
    false,
  );
  assert.equal(
    model.migrateGenderSettings(versionOne.settings).genderVersion,
    2,
  );
  const ambiguous = structuredClone(noIds);
  ambiguous.pet.friends[0].petId = "friend-one";
  ambiguous.pet.friends.push({
    ...friendCopy,
    petId: "friend-two",
    stats: { gender: "venus" },
  });
  assert.deepEqual(
    Array.from(
      (await restore(ambiguous)).pet.friends,
      (item) => item.stats.gender,
    ),
    ["mars", "venus"],
  );

  let saved;
  await session({ media: true, direct: true, data: legacy }, async (s) => {
    const { App, Activities, PetDefinition } = s.evaluate(
      "({ App, Activities, PetDefinition })",
    );
    const current = App.petDefinition;
    const [partner] = current.friends;
    assert.equal(App.settings.genderedPets, true);
    assert.equal(current.stats.is_egg, true);
    assert.equal(current.restrictPartnerGender, undefined);
    current.stats.gender = "venus";
    assert.equal(App.canPair(partner), true, "The old egg is exempt");
    assert.equal(Activities.findParkPartner(current), undefined);
    assert.match(App.getPetGenderIcon(partner), /雌性宠物/u);
    assert.equal(current.serializeStats(true).friends[0].stats.gender, "venus");
    assert.equal(
      current.serializeStats(true).family[0][0].stats.gender,
      "venus",
    );

    const child = App.getPetDefFromParents(current, partner);
    assert.equal(child.restrictPartnerGender, true);
    assert.match(child.stats.gender, /^(mars|venus)$/);
    assert.equal(child.family.at(-1)[0].stats.gender, "venus");

    current.lifeStage = PetDefinition.LIFE_STAGE.adult;
    current.restrictPartnerGender = true;
    assert.equal(App.canPair(partner), false);
    partner.lifeStage = PetDefinition.LIFE_STAGE.adult;
    const incompatible = "目前没有符合后代预览性别条件的好友。";
    for (const [restricted, gendered, family, message] of [
      [false, true, false, incompatible],
      [true, false, false, incompatible],
      [true, true, false, incompatible],
      [true, true, true, "目前没有符合后代预览条件的好友。"],
    ]) {
      current.restrictPartnerGender = restricted;
      App.settings.genderedPets = gendered;
      partner.stats.is_player_family = family;
      App.handlers.open_fortune_teller();
      const preview = [
        ...App.getCurrentDisplay().querySelectorAll("button"),
      ].find((button) =>
        button.textContent.includes(
          App.translateText("Offspring with ...", { protectExactName: false }),
        ),
      );
      assert.ok(preview);
      preview.click();
      await wait(0);
      const popup = s.window.document.querySelector(".screen-wrapper .popup");
      assert.equal(popup.textContent.trim(), message);
      popup.close();
      App.closeAllDisplays();
    }
    const match = Activities.findParkPartner(current);
    assert.equal(match.stats.gender, "mars");
    assert.equal(match.lifeStage, PetDefinition.LIFE_STAGE.adult);
    assert.equal(App.canPair(match), true);
    current.addFriend(match, 1);
    assert.equal(
      Activities.findParkPartner(current),
      undefined,
      "Low friendship still counts as an available match",
    );
    Activities.wedding(partner);
    assert.equal(App.petDefinition, current);
    assert.match(
      s.window.document.querySelector(".screen-wrapper .popup").textContent,
      /才能结婚/u,
    );
    assert.notEqual(App.currentScene, App.scene.wedding);

    current.stats.gender = "genderless";
    assert.equal(App.canPair(match), false);
    assert.equal(Activities.findParkPartner(current), undefined);
    App.settings.genderedPets = false;
    assert.equal(App.canPair(partner), true);
    assert.equal(App.getPetGenderIcon(partner), "");
    assert.ok(await App.save(false, true));
    saved = s.data;
    App.transferAndGetFreshEgg();
    assert.equal(App.petDefinition.restrictPartnerGender, true);
    assert.match(App.petDefinition.stats.gender, /^(mars|venus)$/);
    assert.equal(
      App.petDefinition.deceasedPredecessors.at(-1).stats.gender,
      "genderless",
    );
  });
  await session({ media: true, direct: true, data: saved }, async (s) => {
    const App = s.evaluate("App");
    assert.equal(App.settings.genderedPets, false);
    assert.equal(App.petDefinition.restrictPartnerGender, true);
    assert.equal(
      App.petDefinition.stats.gender,
      "genderless",
      "Keep an explicit choice after migration",
    );
    const [partner] = App.petDefinition.friends;
    assert.equal(partner.stats.gender, "venus");
    App.settings.genderedPets = true;
    assert.equal(App.canPair(partner), false);
  });
  await session({ media: true, direct: true }, async (s) => {
    const { App, PetDefinition } = s.evaluate("({ App, PetDefinition })");
    const egg = App.petDefinition;
    assert.equal(App.settings.genderedPets, true);
    assert.equal(egg.restrictPartnerGender, true);
    assert.match(egg.stats.gender, /^(mars|venus)$/);
    const fixedRole = { sprite: egg.sprite, name: "Fixed role" };
    const first = new PetDefinition(fixedRole);
    assert.equal(first.stats.gender, new PetDefinition(fixedRole).stats.gender);
  });
}

async function verifyRandomEvolution() {
  const now = Date.now();
  const changeButton = (menu) =>
    [...menu.querySelectorAll("button")].find((button) =>
      button.textContent.includes("修改宿命"),
    );
  const legacy = savedPet(now, { gold: 1000 });
  let unnamedWeddingEgg;
  legacy.pet.friends = [
    {
      ...legacy.pet,
      name: "Friend",
      sprite: "resources/img/character/chara_134b.png",
    },
  ];
  await session({ media: true, direct: true, data: legacy }, async (s) => {
    const { App, Activities, PetDefinition } = s.evaluate(
      "({ App, Activities, PetDefinition })",
    );
    const parent = App.petDefinition;
    const [partner] = parent.friends;
    assert.equal(parent.evolutionMode, "classic");
    assert.equal(App.settings.evolutionMode, "random");
    assert.ok(partner.petId, "Old friends receive a stable identity");
    const expectedBaby = PetDefinition.getOffspringSprite(parent, partner);
    const chooseMode = (label) => {
      App.closeAllDisplays();
      App.handlers.open_settings();
      const settings = App.getCurrentDisplay();
      const evolutionRules = [...settings.querySelectorAll("button")].find(
        (button) => button.textContent.trim() === "进化规则",
      );
      assert.ok(evolutionRules && !evolutionRules.disabled);
      evolutionRules.click();
      const menu = App.getCurrentDisplay();
      const choice = [...menu.querySelectorAll("button")].find(
        (button) => button.textContent === label,
      );
      assert.ok(choice && !choice.disabled);
      choice.click();
      const confirm = App.getCurrentDisplay();
      assert.match(confirm.textContent, /从下一个蛋开始生效/u);
      confirm.querySelector(".buttons-container button").click();
      App.closeAllDisplays();
    };
    chooseMode("经典进化");
    assert.equal(App.settings.evolutionMode, "classic");
    chooseMode("随机进化");
    assert.equal(App.settings.evolutionMode, "random");
    assert.equal(parent.evolutionMode, "classic");
    const timeout = s.window.setTimeout;
    const foam = Activities.task_foam;
    let deliverEgg, finishFoam;
    s.window.setTimeout = (callback, delay, ...args) => {
      if (delay !== 18000) return timeout(callback, delay, ...args);
      deliverEgg = () => callback(...args);
      return 0;
    };
    Activities.task_foam = (middle, end) => {
      finishFoam = end;
      middle();
    };
    try {
      Activities.wedding(partner);
      assert.equal(typeof deliverEgg, "function");
      deliverEgg();
    } finally {
      s.window.setTimeout = timeout;
      Activities.task_foam = foam;
    }
    const egg = App.petDefinition;
    assert.equal(egg.sprite, expectedBaby);
    assert.equal(egg.evolutionMode, "random");
    assert.notEqual(egg.petId, parent.petId);
    App.pet.handleEgg();
    assert.equal(
      s.window.document.querySelector(".screen-wrapper input"),
      null,
    );
    unnamedWeddingEgg = structuredClone(s.data);
    assert.equal(unnamedWeddingEgg.pet.stats.egg_hatch_at, null);
    finishFoam();
    App.pet.handleEgg();
    assert.equal(
      s.window.document.querySelectorAll(".screen-wrapper input").length,
      1,
    );
  });
  await session(
    { media: true, direct: true, data: unnamedWeddingEgg },
    async (s) => {
      const App = s.evaluate("App");
      App.closeAllDisplays();
      App.pet.handleEgg();
      await wait(0);
      assert.match(App.getCurrentDisplay().textContent, /给新宠物蛋起个名字/u);
      assert.equal(App.pet.stats.egg_hatch_at, null);
      App.pet.handleEgg();
      assert.equal(
        s.window.document.querySelectorAll(".screen-wrapper input").length,
        1,
      );
    },
  );

  const randomAdult = structuredClone(legacy);
  randomAdult.pet.petId = "adult-test";
  randomAdult.pet.evolutionMode = "random";
  randomAdult.pet.stats.gold = 1200;
  randomAdult.pet.stats.gender = "mars";
  const [randomAdultFriend] = randomAdult.pet.friends;
  randomAdultFriend.stats = { ...randomAdultFriend.stats, gender: "venus" };
  let afterPreview, afterChange;
  await session({ media: true, direct: true, data: randomAdult }, async (s) => {
    const { App, Activities, PocketPetOffline } = s.evaluate(
      "({ App, Activities, PocketPetOffline })",
    );
    const PetDefinition = s.evaluate("PetDefinition");
    const pet = App.petDefinition;
    const [partner] = pet.friends;
    const preview = App.offspringShape(pet, partner);
    partner.name = "Renamed";
    partner.sprite = "resources/img/character/chara_379b.png";
    partner.prepareSprite();
    assert.equal(App.offspringShape(pet, partner), preview);
    const otherPartner = new PetDefinition({
      name: "Another friend",
      sprite: partner.sprite,
      stats: { gender: "venus" },
    });
    pet.addFriend(otherPartner, 90);
    const initial = structuredClone(pet.evolutionFate);
    assert.equal(initial.candidates.length, 1);

    const openFortune = () => {
      App.closeAllDisplays();
      return App.handlers.open_fortune_teller();
    };
    const reveals = [];
    Activities.goToFortuneTeller = (friend, candidates) => {
      reveals.push({ friend, candidates: Array.from(candidates) });
    };
    const confirmPurchase = async () => {
      const button = App.getCurrentDisplay().querySelector(
        ".buttons-container button",
      );
      assert.match(button.textContent, /100/u);
      button.click();
      await wait(0);
    };
    const verifyDirectReplay = (open) => {
      const before = reveals.length;
      open();
      assert.equal(reveals.length, before + 1);
      assert.equal(
        s.window.document.querySelector(".screen-wrapper .confirm"),
        null,
      );
    };
    const openEvolutionPreview = () =>
      openFortune().querySelector("button:not(.back-btn)").click();
    const unviewedMenu = openFortune();
    assert.ok(changeButton(unviewedMenu).disabled);
    changeButton(unviewedMenu).click();
    assert.equal(App.getCurrentDisplay(), unviewedMenu);
    await App.handlers.change_evolution_fate(pet, pet.lifeStage);
    assert.equal(pet.stats.gold, 1200);
    assert.deepEqual(structuredClone(pet.evolutionFate), initial);
    assert.equal(reveals.length, 0);

    openEvolutionPreview();
    App.getCurrentDisplay()
      .querySelector(".buttons-container .back-btn")
      .click();
    assert.ok(changeButton(App.getCurrentDisplay()).disabled);

    const { pocketHost } = s.frame;
    const write = pocketHost.write;
    const gate = Promise.withResolvers();
    const funBeforePurchase = pet.stats.current_fun;
    pet.traits.push("shopaholic");
    pocketHost.write = (_data, confirmed) => {
      assert.equal(confirmed, true);
      return gate.promise;
    };
    openEvolutionPreview();
    assert.equal(pet.stats.gold, 1200);
    assert.equal(reveals.length, 0);
    await confirmPurchase();
    assert.equal(reveals.length, 0, "Do not show the fortune before saving");
    assert.equal(s.data.pet.stats.gold, 1200);
    assert.ok(changeButton(openFortune()).disabled);
    gate.reject(Error("test fortune commit failure"));
    await wait(0);
    assert.equal(pet.stats.gold, 1200);
    assert.equal(pet.stats.current_fun, funBeforePurchase);
    assert.equal(pet.fortuneViews, undefined);
    assert.equal(reveals.length, 0);
    assert.ok(changeButton(openFortune()).disabled);
    pet.traits.pop();
    pocketHost.write = write;
    openEvolutionPreview();
    await confirmPurchase();
    assert.equal(pet.stats.gold, 1100);
    assert.equal(changeButton(openFortune()).disabled, false);
    afterPreview = structuredClone(s.data);
    verifyDirectReplay(openEvolutionPreview);
    assert.equal(pet.stats.gold, 1100);
    assert.deepEqual(reveals[0], reveals[1]);

    const openOffspringPreview = (friend, freeReplay = false) => {
      const menu = openFortune();
      const translated = App.translateText("Offspring with ...", {
        protectExactName: false,
      });
      const offspring = [...menu.querySelectorAll("button")].find(
        (button) => button.textContent.trim() === translated,
      );
      assert.ok(offspring);
      offspring.click();
      const option = [
        ...App.getCurrentDisplay().querySelectorAll("button"),
      ].find((button) => button.textContent.includes(friend.name));
      assert.ok(option);
      assert.equal(
        option.querySelector("small")?.textContent,
        freeReplay ? "免费重播" : undefined,
      );
      option.click();
    };
    openOffspringPreview(partner);
    assert.equal(pet.stats.gold, 1100);
    await confirmPurchase();
    assert.equal(pet.stats.gold, 1000);
    verifyDirectReplay(() => openOffspringPreview(partner, true));
    assert.equal(pet.stats.gold, 1000);
    assert.deepEqual(reveals[2], reveals[3]);
    assert.deepEqual(reveals[3].candidates, [preview]);
    openOffspringPreview(otherPartner);
    await confirmPurchase();
    assert.equal(pet.stats.gold, 900);
    assert.deepEqual(structuredClone(pet.evolutionFate), initial);

    const views = pet.fortuneViews;
    pet.fortuneViews = { offspring: views.offspring };
    assert.ok(changeButton(openFortune()).disabled);
    pet.fortuneViews = views;

    pocketHost.write = (data, confirmed) => {
      if (confirmed) return Promise.reject(Error("test save conflict"));
      return write(data);
    };
    await App.handlers.change_evolution_fate(pet, pet.lifeStage);
    assert.equal(pet.stats.gold, 900);
    assert.deepEqual(structuredClone(pet.evolutionFate), initial);
    pocketHost.write = write;

    pet.stats.gold = 199;
    await App.handlers.change_evolution_fate(pet, pet.lifeStage);
    assert.equal(pet.stats.gold, 199);
    assert.deepEqual(structuredClone(pet.evolutionFate), initial);
    pet.stats.gold = 900;
    pet.traits.push("moneySaver");
    PocketPetOffline.drawEvolutionFate = (_pet, _stage, changes) => ({
      ...pet.evolutionFate,
      changes,
    });
    changeButton(openFortune()).click();
    const accept = App.getCurrentDisplay().querySelector(
      ".buttons-container button",
    );
    assert.equal(accept.textContent, "修改宿命（200 金币）");
    accept.click();
    await wait(0);
    assert.equal(
      pet.stats.gold,
      700,
      "An identical first result still costs 200 coins",
    );
    assert.equal(pet.evolutionFate.changes, 1);
    assert.deepEqual(
      Array.from(pet.evolutionFate.candidates),
      initial.candidates,
    );
    assert.equal(
      reveals.length,
      6,
      "The new result is shown without a second purchase",
    );
    assert.equal(changeButton(openFortune()).disabled, false);
    verifyDirectReplay(openEvolutionPreview);
    assert.deepEqual(reveals[5], reveals[6]);
    await App.handlers.change_evolution_fate(
      pet,
      pet.lifeStage,
      undefined,
      200,
    );
    assert.equal(
      pet.stats.gold,
      700,
      "An outdated quote cannot charge a new price",
    );
    afterChange = structuredClone(s.data);
    assert.equal(App.getPetDefFromParents(pet, partner).sprite, preview);
  });
  await session(
    { media: true, direct: true, data: afterPreview },
    ({ evaluate }) => {
      const App = evaluate("App");
      App.closeAllDisplays();
      assert.equal(
        changeButton(App.handlers.open_fortune_teller()).disabled,
        false,
      );
    },
  );
  let afterLimit;
  await session({ media: true, direct: true, data: afterChange }, async (s) => {
    const { evaluate } = s;
    const { App, Activities, PocketPetOffline } = evaluate(
      "({ App, Activities, PocketPetOffline })",
    );
    const pet = App.petDefinition;
    assert.equal(pet.stats.gold, 700);
    assert.deepEqual(
      structuredClone(pet.evolutionFate),
      afterChange.pet.evolutionFate,
    );
    assert.deepEqual(
      structuredClone(pet.fortuneViews),
      afterChange.pet.fortuneViews,
    );
    let played;
    Activities.goToFortuneTeller = (_partner, candidates) => {
      played = Array.from(candidates);
    };
    const replay = App.handlers
      .open_fortune_teller()
      .querySelector("button:not(.back-btn)");
    assert.match(replay.textContent, /免费重播/u);
    replay.click();
    assert.deepEqual(played, afterChange.pet.evolutionFate.candidates);
    assert.equal(App.getCurrentDisplay(), undefined);
    assert.equal(pet.stats.gold, 700);

    for (const changed of [false, true]) {
      const older = structuredClone(afterChange);
      const { stage, candidates } = older.pet.evolutionFate;
      older.pet.evolutionFate = { stage, candidates, changed };
      const migrated = await PocketPetOffline.restore(older, now, {
        offline: false,
      });
      assert.deepEqual(structuredClone(migrated.pet.evolutionFate), {
        stage,
        candidates,
        changes: Number(changed),
      });
      assert.equal(
        PocketPetOffline.evolutionFateChangePrice(migrated.pet.evolutionFate),
        changed ? 400 : 200,
      );
    }

    pet.stats.gold = 100_000;
    for (const [index, price] of [
      400, 800, 1600, 3200, 6400, 12800, 25600,
    ].entries()) {
      const before = pet.stats.gold;
      const button = changeButton(App.handlers.open_fortune_teller());
      assert.equal(button.disabled, false);
      button.click();
      const accept = App.getCurrentDisplay().querySelector(
        ".buttons-container button",
      );
      assert.equal(accept.textContent, `修改宿命（${price} 金币）`);
      accept.click();
      await wait(0);
      assert.equal(pet.stats.gold, before - price);
      assert.equal(pet.evolutionFate.changes, index + 2);
      assert.deepEqual(played, Array.from(pet.evolutionFate.candidates));
    }
    const usedButton = changeButton(App.handlers.open_fortune_teller());
    assert.ok(usedButton.disabled);
    assert.match(usedButton.textContent, /已达次数上限/u);
    await App.handlers.change_evolution_fate(pet, pet.lifeStage);
    assert.equal(pet.stats.gold, 49_200);
    assert.equal(pet.evolutionFate.changes, 8);
    afterLimit = structuredClone(s.data);
  });
  await session(
    { media: true, direct: true, data: afterLimit },
    ({ evaluate }) => {
      const App = evaluate("App");
      assert.equal(App.petDefinition.evolutionFate.changes, 8);
      assert.ok(changeButton(App.handlers.open_fortune_teller()).disabled);
    },
  );

  const young = savedPet(now, { current_care: 2, gold: 300 });
  young.settings.skillsAffectingEvolution = false;
  Object.assign(young.pet, {
    petId: "baby-test",
    evolutionMode: "random",
    sprite: "resources/img/character/chara_1b.png",
  });
  await session(
    { media: true, direct: true, data: young },
    async ({ evaluate }) => {
      const {
        App,
        Activities,
        PocketPetOffline: model,
        PetDefinition,
      } = evaluate("({ App, Activities, PocketPetOffline, PetDefinition })");
      const pet = App.petDefinition;
      const forecast = structuredClone(young);
      forecast.settings.automaticAging = true;
      Activities.goToFortuneTeller = () => {};
      const revealNext = () => {
        App.handlers
          .open_fortune_teller()
          .querySelector("button:not(.back-btn)")
          .click();
        return App.getCurrentDisplay().querySelector(
          ".buttons-container button",
        );
      };
      revealNext().click();
      await wait(0);
      assert.equal(pet.stats.gold, 200);
      await App.handlers.change_evolution_fate(pet, pet.lifeStage);
      assert.equal(pet.evolutionFate.changes, 1);
      forecast.pet.evolutionFate = structuredClone(pet.evolutionFate);
      const dead = structuredClone(young);
      dead.pet.birthday = now - 10 * 86_400_000;
      dead.pet.stats.is_dead = true;
      const changed = model.drawEvolutionFate(
        dead.pet,
        PetDefinition.LIFE_STAGE.baby,
        1,
      );
      dead.pet.evolutionFate = structuredClone(changed);
      for (const automaticAging of [false, true]) {
        dead.settings.automaticAging = automaticAging;
        const restored = await model.restore(dead, now, { offline: false });
        assert.equal(restored.pet.sprite, dead.pet.sprite);
        assert.equal(restored.pet.lastBirthday, dead.pet.lastBirthday);
        assert.equal(restored.pet.stats.is_dead, true);
        assert.deepEqual(
          structuredClone(restored.pet.evolutionFate),
          dead.pet.evolutionFate,
        );
        assert.equal(
          model.evolveChoices(restored.pet, dead.settings, () => 0),
          false,
        );
        restored.pet.stats.is_dead = false;
        assert.deepEqual(
          Array.from(model.evolveChoices(restored.pet, dead.settings, () => 0)),
          [changed.candidates[1]],
        );
      }
      let totalHours = 0;
      for (const [step, hours] of [24, 36, 48, 336].entries()) {
        const choices = pet.getPossibleEvolutions(false, true);
        const count = step === 3 ? 1 : 3;
        assert.equal(choices.length, count);
        assert.equal(new Set(choices).size, count);
        const next = choices[count === 1 ? 0 : 1];
        totalHours += hours;
        const restored = await model.restore(
          forecast,
          now + totalHours * 3_600_000 + 1,
          { offline: false },
        );
        assert.equal(restored.pet.sprite, next);
        assert.ok(pet.ageUp());
        assert.equal(pet.sprite, restored.pet.sprite);
        assert.equal(pet.lifeStage, PetDefinition.getLifeStage(next));
        if (step === 0) {
          assert.ok(changeButton(App.handlers.open_fortune_teller()).disabled);
          App.closeAllDisplays();
          assert.match(revealNext().textContent, /100/u);
          App.closeAllDisplays();
        }
        assert.equal(pet.evolutionFate?.changes, step === 3 ? undefined : 0);
      }
      assert.equal(pet.lifeStage, PetDefinition.LIFE_STAGE.elder);
    },
  );
}

async function verifyEvolutionContinuity() {
  const now = Date.now();
  const hour = 3_600_000;
  const saved = savedPet(now, { gold: 250 });
  saved.settings.evolutionMode = "random";
  await session({ media: true, direct: true, data: saved }, async (s) => {
    const {
      App,
      Activities,
      PocketPetOffline: model,
    } = s.evaluate("({ App, Activities, PocketPetOffline })");
    const host = s.frame.pocketHost;
    const write = host.write;
    const gate = Promise.withResolvers();
    let reveals = 0;
    Activities.goToFortuneTeller = () => {
      reveals++;
    };
    host.write = (data, confirmed, fallback) => {
      if (confirmed) return gate.promise.then(() => write(data));
      if (fallback)
        return gate.promise.then(() => {
          write(data);
          return data;
        });
      return write(data);
    };
    App.handlers
      .open_fortune_teller()
      .querySelector("button:not(.back-btn)")
      .click();
    App.getCurrentDisplay().querySelector(".buttons-container button").click();
    App.closeAllDisplays();
    const settings = App.handlers.open_evolution_settings();
    const classic = [...settings.querySelectorAll("button")].find(
      (button) => button.textContent === "经典进化",
    );
    classic.click();
    App.getCurrentDisplay().querySelector(".buttons-container button").click();
    const newSettings = App.getCurrentDisplay();
    s.frame.pocketGame.save();
    assert.equal(s.data.settings.evolutionMode, "random");
    gate.resolve();
    await wait(0);
    assert.equal(s.data.settings.evolutionMode, "classic");
    assert.equal(s.data.pet.stats.gold, 150);
    assert.equal(App.getCurrentDisplay(), newSettings);
    assert.equal(reveals, 0);

    host.write = write;
    const imported = savedPet(now);
    imported.pet.birthday = now - 18 * 24 * hour;
    await App.loadFromJson(imported, []);
    assert.equal(s.data.pet.birthday, imported.pet.birthday);
    assert.ok(s.data.last_time >= now);
    assert.ok(
      model.nextBirthday(model.lifeStages.adult, s.data.pet.birthday) -
        s.data.last_time <=
        12 * hour,
    );
    assert.ok(
      model.nextBirthday(model.lifeStages.adult, s.data.pet.birthday) >
        s.data.last_time,
    );

    const dying = savedPet(now, {
      current_health: 0,
      current_fun: 0,
      current_hunger: 0,
      current_cleanliness: 0,
      current_death_tick: 1,
      death_tick_rate: 1,
    });
    dying.settings.automaticAging = true;
    Object.assign(dying.pet, {
      sprite: "resources/img/character/chara_1b.png",
      birthday: now - 23 * hour,
      evolutionMode: "random",
      petId: "offline-dying",
    });
    const restored = await model.restore(dying, now + 2 * hour);
    assert.equal(restored.pet.stats.is_dead, true);
    assert.equal(restored.pet.sprite, dying.pet.sprite);
    assert.equal(restored.evolvedSprites.length, 0);

    const neglected = structuredClone(dying);
    neglected.settings.skillsAffectingEvolution = false;
    neglected.pet.birthday = now - 24 * hour + 1000;
    Object.assign(neglected.pet.stats, { current_care: 3, death_tick_rate: 0 });
    const firstBranch = model.drawEvolutionFate(
      neglected.pet,
      model.lifeStages.baby,
      0,
    ).candidates[0];
    const afterBirthday = await model.restore(neglected, now + 2000);
    assert.equal(afterBirthday.pet.stats.current_care, 1);
    assert.equal(afterBirthday.pet.sprite, firstBranch);
  });

  const growing = savedPet(now - 5 * 24 * hour, {
    current_care: 2,
    is_at_vacation: true,
  });
  growing.settings = { automaticAging: true, skillsAffectingEvolution: false };
  Object.assign(growing.pet, {
    sprite: "resources/img/character/chara_1b.png",
    evolutionMode: "random",
    petId: "offline-collection",
  });
  await session({ media: true, direct: true, data: growing }, async (s) => {
    const {
      App,
      PocketPetOffline: model,
      PetDefinition,
    } = s.evaluate("({ App, PocketPetOffline, PetDefinition })");
    const restored = await model.restore(growing, now);
    assert.deepEqual(
      Array.from(restored.evolvedSprites, model.getLifeStage),
      [0.5, 1, 2],
    );
    assert.equal(App.petDefinition.sprite, restored.pet.sprite);
    for (const sprite of restored.evolvedSprites) {
      assert.ok(App.getEvent(`ch_unl_${PetDefinition.getCharCode(sprite)}`));
    }
  });
}

async function verifyPendingLetter() {
  const now = Date.now();
  const data = savedPet(now);
  const pending = { time: now - 7 * 60 * 60 * 1000, rating: 3 };
  const { sprite, birthday, lastBirthday } = data.pet;
  data.pet.friends = [
    {
      name: "Garden",
      sprite,
      birthday,
      lastBirthday,
      stats: { player_friendship: 50, player_sent_letter: pending },
    },
  ];
  await session(
    { media: true, direct: true, language: "zh-HK", data },
    async (s) => {
      const { App, Activities, PocketHost } = s.evaluate(
        "({ App, Activities, PocketHost })",
      );
      const [friend] = App.petDefinition.friends;
      assert.deepEqual({ ...friend.stats.player_sent_letter }, pending);
      assert.equal(PocketHost.words.letterCorpus.labels.公交车, "巴士");

      let deliver;
      let gifts = 0;
      App.time = 31_000;
      App.canProceed = (key) => key === "get_letter_response";
      s.window.setTimeout = (callback) => {
        deliver = callback;
      };
      App.queueEvent = (callback, key) => {
        assert.equal(key, "get_friend_letter");
        callback();
      };
      Activities.getMail = ({ onEndFn }) => onEndFn();
      Activities.openGenericGift = ({ onMiddle }) => onMiddle();
      App.pullFromPool = (pool) => {
        assert.ok(pool.length > 0);
        gifts++;
      };
      App.onPeriodicUpdate();
      assert.equal(typeof deliver, "function");
      deliver();
      await wait(0);
      assert.equal(friend.stats.player_sent_letter, false);
      assert.ok(friend.stats.player_friendship > 50);
      const reply = s.window.document.querySelector(".screen-wrapper .letter");
      assert.match(reply.querySelector("span").textContent, /\p{Script=Han}/u);
      reply.querySelector("button").click();
      assert.equal(gifts, 1);
    },
  );
}

async function verifyLocalizedNames() {
  const data = savedPet(Date.now());
  const { sprite, birthday, lastBirthday } = data.pet;
  const friend = (name, stats, nameOrigin) => ({
    name,
    sprite,
    birthday,
    lastBirthday,
    stats,
    nameOrigin,
  });
  data.pet.name = "Daisychu";
  data.pet.friends = [
    friend("Bellatchi", { player_friendship: 62 }),
    friend("Bellachi", { player_friendship: 23 }),
    friend("Alancho", { player_friendship: 10 }),
    friend("Daisychu", { is_player_family: true }),
    friend("Emilyko", { player_friendship: 10 }, "player"),
    friend("Janetchi", { player_friendship: 49 }, "companion"),
  ];

  let saved;
  await session({ media: true, direct: true, data }, async (s) => {
    const game = s.evaluate("App");
    const pet = game.petDefinition;
    const resolve = game.getPetDisplayName;
    assert.equal(resolve(pet), "Daisychu", "Preserve the legacy player's name");
    assert.deepEqual([...pet.friends].map(resolve), [
      "贝拉奇",
      "贝拉奇",
      "Alancho",
      "Daisychu",
      "Emilyko",
      "简奇",
    ]);
    assert.deepEqual(
      [...pet.friends].slice(0, 2).map((def) => def.getFriendship()),
      [62, 23],
    );
    const duplicate = s
      .evaluate("new PetDefinition()")
      .loadStats(data.pet.friends[0]);
    assert.equal(pet.addFriend(duplicate, 1), false);

    game.handlers.open_friends_list();
    await wait(0);
    const buttons = () => [
      ...game.getCurrentDisplay().querySelectorAll("button"),
    ];
    const sameNames = buttons().filter(
      (button) => button.textContent.trim() === "贝拉奇",
    );
    assert.equal(sameNames.length, 2);
    sameNames[0].click();
    await wait(0);
    buttons()
      .find(
        (button) =>
          button.textContent.trim() === game.translateText("Friend profile"),
      )
      .click();
    await wait(0);
    const profile = game.getCurrentDisplay();
    assert.equal(
      profile.querySelector('span.ellipsis[translate="no"]').textContent,
      "贝拉奇",
    );
    assert.equal(
      profile.querySelector('small.ellipsis[translate="no"]').textContent,
      "Bellatchi",
    );
    game.closeAllDisplays();

    const jane = game.getRandomPetDef(undefined, 17501);
    const janet = game.getRandomPetDef(undefined, 2199);
    assert.equal(jane.name, "Janetchi");
    assert.equal(janet.name, jane.name);
    assert.deepEqual({ ...jane.nameParts }, { root: "Jane", suffix: "tchi" });
    assert.deepEqual({ ...janet.nameParts }, { root: "Janet", suffix: "chi" });
    assert.equal(resolve(jane), "简奇");
    assert.equal(resolve(janet), "珍妮特奇");
    assert.equal(
      resolve({ ...janet, nameParts: { root: "Janet", suffix: "ko" } }),
      "简奇",
    );
    for (const [name, expected] of [
      ["Demetrachu", "德梅特拉丘"],
      ["Kimberleechu", "金伯莉丘"],
      ["Sibealchu", "西碧厄尔丘"],
    ])
      assert.equal(resolve({ name, nameOrigin: "companion" }), expected);

    const janetWithSameSprite = s.evaluate("new PetDefinition()").loadStats({
      ...janet.serializeStats(true),
      sprite: jane.sprite,
    });
    assert.equal(pet.addFriend(jane, 31), true);
    assert.equal(pet.addFriend(janetWithSameSprite, 46), true);
    assert.equal(
      pet.addFriend(game.getRandomPetDef(undefined, 17501), 1),
      false,
    );
    const unmarked = s.evaluate("new PetDefinition()").loadStats({
      name: jane.name,
      sprite: jane.sprite,
    });
    assert.equal(pet.addFriend(unmarked, 1), false);

    const animal = game.getRandomAnimalDef();
    assert.match(resolve(animal), /\p{Script=Han}/u);
    assert.deepEqual(
      { ...animal.serialize().nameParts },
      { root: animal.name, suffix: "" },
    );

    pet.nameOrigin = "companion";
    pet.nameParts = { root: "Daisy", suffix: "chu" };
    const submitName = (replacement) => {
      game.handlers.show_set_pet_name_dialog();
      const prompt = game.getCurrentDisplay();
      const input = prompt.querySelector("input");
      assert.equal(input.value, "黛西丘");
      if (replacement) input.value = replacement;
      prompt.querySelector(".buttons-container button").click();
      game.closeAllDisplays();
    };
    submitName();
    assert.equal(pet.name, "Daisychu");
    assert.equal(resolve(pet), "黛西丘");
    assert.equal(pet.nameParts.root, "Daisy");
    submitName("Bellatchi");
    assert.equal(resolve(pet), "Bellatchi");
    s.frame.pocketGame.save();
    saved = s.data;
    assert.equal(saved.pet.name, "Bellatchi");
    assert.equal(saved.pet.nameOrigin, "player");
    assert.equal(saved.pet.nameParts, undefined);
    assert.deepEqual(
      saved.pet.friends.slice(0, 2).map((def) => def.name),
      ["Bellatchi", "Bellachi"],
    );
    assert.deepEqual(
      saved.pet.friends.slice(-3).map((def) => def.nameParts),
      [
        undefined,
        { root: "Jane", suffix: "tchi" },
        { root: "Janet", suffix: "chi" },
      ],
    );
  });
  for (const language of ["en", "zh-TW", "zh-HK"]) {
    await session({ media: true, direct: true, language, data: saved }, (s) => {
      const game = s.evaluate("App");
      assert.equal(game.getPetDisplayName(game.petDefinition), "Bellatchi");
      assert.equal(
        game.getPetDisplayName(game.petDefinition.friends[0]),
        language === "en" ? "Bellatchi" : "貝拉奇",
      );
      const friends = [...game.petDefinition.friends].slice(-3);
      assert.deepEqual(
        friends.map(game.getPetDisplayName),
        language === "en"
          ? ["Janetchi", "Janetchi", "Janetchi"]
          : ["簡奇", "簡奇", "珍妮特奇"],
      );
      assert.deepEqual(
        friends.map((def) => def.getFriendship()),
        [49, 31, 46],
      );
    });
  }
}

async function verifyOvernightDaycare() {
  const at = (hour, minute) => new Date(2026, 11, 4, hour, minute).getTime();
  const pickup = new Date(2026, 11, 5, 8).getTime();
  const clock = { now: at(15, 59) };
  const data = savedPet(clock.now);
  data.pet.friends = [
    {
      name: "Family",
      sprite: data.pet.sprite,
      stats: { is_player_family: true },
    },
  ];
  let overnight;

  await session({ media: true, data, clock }, async (s) => {
    const game = s.evaluate("App");
    const stats = game.pet.stats;
    const display = () => game.getCurrentDisplay();
    const text = () =>
      display().querySelector(".surface-stylized").textContent.trim();
    const buttons = () => [
      ...display().querySelectorAll(".buttons-container button"),
    ];
    const showDropoff = async (time) => {
      game.closeAllDisplays();
      clock.now = time;
      game.handlers.open_care_menu();
      await wait(0);
      const parentButton = [...display().querySelectorAll("button")].find(
        (entry) => entry.textContent.trim() === "托父母照看",
      );
      assert.ok(parentButton);
      parentButton.click();
      await wait(0);
    };
    const assertDialog = (message, labels) => {
      assert.equal(text(), message);
      assert.deepEqual(
        buttons().map((entry) => entry.textContent.trim()),
        labels,
      );
    };

    await showDropoff(at(15, 59));
    assertDialog("父母16:00之前不在家。", ["好的"]);
    const unavailable = display();
    buttons()[0].click();
    assert.equal(unavailable.isConnected, false);

    const confirmation = "现在送去父母家，由父母照看到明天 8:00";
    await showDropoff(at(16, 0));
    assertDialog(confirmation, ["是", "否"]);
    buttons()[0].click();
    await wait(0);
    assert.equal(game.currentScene, game.scene.parentsHome);
    assert.equal(s.data.pet.stats.parent_care_until, pickup);
    assert.equal(s.data.pet.stats.is_at_parents, true);

    game.gameplayControlsOverwrite();
    buttons()[0].click();
    await wait(0);
    assert.equal(game.currentScene, game.scene.home);
    assert.equal(s.data.pet.stats.parent_care_until, null);
    assert.equal(s.data.pet.stats.is_at_parents, false);

    await showDropoff(at(17, 59));
    assertDialog(confirmation, ["是", "否"]);
    clock.now = at(18, 0);
    buttons()[0].click();
    await wait(0);
    assertDialog("今天的送托时间已结束。", ["好的"]);
    assert.equal(stats.is_at_parents, false);

    await showDropoff(at(18, 0));
    assertDialog("今天的送托时间已结束。", ["好的"]);
    await showDropoff(at(17, 59));
    buttons()[0].click();
    await wait(0);
    overnight = structuredClone(s.data);
  });

  clock.now = pickup - 1000;
  await session({ media: true, data: overnight, clock }, async (s) => {
    const game = s.evaluate("App");
    assert.equal(game.currentScene, game.scene.parentsHome);
    assert.equal(game.pet.stats.parent_care_until, pickup);

    game.closeAllDisplays();
    game.gameplayControlsOverwrite();
    const earlyPickup = game.getCurrentDisplay();
    game.fpsLastTime = clock.now;
    clock.now = pickup;
    game.onFrameUpdate(game.lastTime + 20);
    await wait(0);
    assert.equal(game.currentScene, game.scene.home);
    assert.equal(earlyPickup.isConnected, false);
    assert.equal(s.data.pet.stats.parent_care_until, null);
    assert.equal(s.data.pet.stats.is_at_parents, false);

    const legacy = savedPet(at(17, 0), { is_at_parents: true });
    await game.loadFromJson(legacy, []);
    assert.equal(s.data.last_time, pickup);
    assert.equal(s.data.pet.stats.is_at_parents, false);
    assert.equal(s.data.pet.stats.parent_care_until, null);
  });
}

async function verifyOfflineRestore() {
  const model = loadOfflinePet();
  const dusk = new Date(2026, 11, 4, 21).getTime();
  const save = savedPet(dusk - 1000, {
    hunger_depletion_rate: 4,
    fun_depletion_rate: 8,
  });
  const original = structuredClone(save);
  const closeTo = (actual, expected) =>
    assert.ok(
      Math.abs(actual - expected) < 1e-6,
      `${actual} differs from ${expected}`,
    );
  for (const [elapsed, hunger, mood] of [
    [-1000, 80, 60],
    [499, 80, 60],
    [500, 79, 58],
    [1000, 78.8, 57.6],
  ]) {
    const asOf = save.last_time + elapsed;
    const restored = await model.restore(save, asOf);
    assert.equal(restored.asOf, asOf);
    assert.equal(restored.elapsedMs, Math.max(0, elapsed));
    closeTo(restored.pet.stats.current_hunger, hunger);
    closeTo(restored.pet.stats.current_fun, mood);
  }
  assert.deepEqual(
    save,
    original,
    "Predicting care must leave the save untouched",
  );

  const disabled = await model.restore(save, dusk, { offline: false });
  assert.equal(disabled.pet.stats.current_hunger, 80);
  assert.equal(disabled.pet.stats.current_fun, 60);
  const offset = structuredClone(save);
  offset.settings.sleepingHoursOffset = 1;
  const delayedSleep = await model.restore(offset, dusk);
  closeTo(delayedSleep.pet.stats.current_hunger, 78);
  closeTo(delayedSleep.pet.stats.current_fun, 56);

  const pickup = new Date(2026, 11, 4, 18).getTime();
  const daycare = savedPet(pickup - 1000, {
    is_at_parents: true,
    hunger_depletion_rate: 4,
    fun_depletion_rate: 8,
  });
  daycare.pet.traits = ["lightEater", "chill"];
  const beforePickup = await model.restore(daycare, pickup - 500);
  assert.equal(beforePickup.pet.stats.is_at_parents, true);
  assert.equal(beforePickup.pet.stats.parent_care_until, pickup);
  closeTo(beforePickup.pet.stats.current_hunger, 80.2);
  const afterPickup = await model.restore(daycare, pickup);
  assert.equal(afterPickup.pet.stats.is_at_parents, false);
  assert.equal(afterPickup.pet.stats.parent_care_until, null);
  closeTo(afterPickup.pet.stats.current_hunger, 79.7);
  closeTo(afterPickup.pet.stats.current_fun, 59.4);

  const midnight = new Date(2026, 11, 5).getTime();
  const morning = new Date(2026, 11, 5, 8).getTime();
  const overnightStats = {
    is_at_parents: true,
    parent_care_until: morning,
    hunger_depletion_rate: 4,
    fun_depletion_rate: 8,
  };
  const atMidnight = await model.restore(
    savedPet(midnight - 500, overnightStats),
    midnight,
  );
  assert.equal(atMidnight.pet.stats.is_at_parents, true);
  closeTo(atMidnight.pet.stats.current_hunger, 80.4);
  closeTo(atMidnight.pet.stats.current_fun, 60.8);

  const overnight = savedPet(morning - 1000, overnightStats);
  const stillAtParents = await model.restore(overnight, morning - 1);
  assert.equal(stillAtParents.pet.stats.is_at_parents, true);
  assert.equal(stillAtParents.pet.stats.parent_care_until, morning);
  const backHome = await model.restore(overnight, morning);
  assert.equal(backHome.pet.stats.is_at_parents, false);
  closeTo(backHome.pet.stats.current_hunger, 79.4);
  closeTo(backHome.pet.stats.current_fun, 58.8);

  const justBeforePickup = savedPet(morning - 1, overnightStats);
  for (const offline of [true, false]) {
    const expired = await model.restore(justBeforePickup, morning, { offline });
    assert.equal(expired.pet.stats.is_at_parents, false);
    assert.equal(expired.pet.stats.parent_care_until, null);
  }

  const day = 86_400_000;
  const young = savedPet(dusk);
  young.settings.automaticAging = true;
  Object.assign(young.pet, {
    sprite: "resources/img/character/chara_1b.png",
    birthday: dusk - day,
    lastBirthday: dusk - day,
  });
  const atBirthday = await model.restore(young, dusk);
  assert.equal(atBirthday.pet.sprite, young.pet.sprite);
  const grown = await model.restore(young, dusk + 1);
  assert.notEqual(grown.pet.sprite, young.pet.sprite);
  assert.equal(grown.pet.lastBirthday, dusk + 1);
  assert.deepEqual(grown, await model.restore(young, dusk + 1));

  const vacation = savedPet(dusk, {
    is_at_vacation: true,
    hunger_depletion_rate: 0.0001,
  });
  let yields = 0;
  const afterVacation = await model.restore(vacation, dusk + 8 * day, {
    async yieldTask() {
      yields++;
    },
  });
  assert.equal(afterVacation.elapsedMs, 8 * day);
  closeTo(
    afterVacation.pet.stats.current_hunger,
    80 + ((7 * day) / 500) * 0.00001,
  );
  assert.ok(yields > 0, "Long catch-up must yield to the workspace");

  assert.equal((await model.restore({}, dusk)).pet, null);
  assert.equal(model.status(null), null);
  assert.equal(model.status({ stats: { is_dead: true } }), null);
  assert.deepEqual(structuredClone(model.status({ stats: { is_egg: true } })), {
    egg: true,
    name: "",
    sprite: "resources/img/misc/egg_normal_01.png",
    frameSize: 16,
  });
  assert.deepEqual(
    structuredClone(
      model.status({ stats: { current_hunger: 108, current_fun: -9 } }),
    ),
    {
      name: "",
      sprite: "",
      frameSize: 32,
      stage: "adult",
      ageHours: null,
      sleeping: false,
      hunger: 100,
      mood: 0,
      moodLevel: "bored",
    },
  );
  for (const [value, grumpy, expected] of [
    [34.9, false, "bored"],
    [35, false, "neutral"],
    [62.9, true, "bored"],
    [63, true, "neutral"],
    [70, false, "neutral"],
    [70.1, false, "amused"],
  ]) {
    const pet = {
      stats: { current_hunger: 65, current_fun: value },
      traits: grumpy ? ["grumpy"] : [],
    };
    assert.equal(model.status(pet).moodLevel, expected);
  }
}

async function verifyRestoreHandoff() {
  const model = loadOfflinePet();
  const clock = { now: new Date(2026, 11, 4, 12).getTime() };
  const data = savedPet(clock.now - 60_000);
  const prepared = await model.restore(data, clock.now);
  const status = structuredClone(model.status(prepared.pet, clock.now));
  assert.notEqual(status.mood, 60);
  for (const direct of [false, true]) {
    let restores = 0;
    const reports = [];
    await session(
      {
        media: true,
        direct,
        data,
        clock,
        async prepareRestore() {
          restores++;
          return structuredClone(prepared);
        },
        publishPetStatus(snapshot) {
          reports.push(structuredClone(snapshot));
        },
      },
      async ({ evaluate }) => {
        assert.equal(restores, 1);
        assert.deepEqual(
          reports[0],
          status,
          "The child starts at the footer's predicted state",
        );
        const game = evaluate("App");
        assert.equal(
          game.pet.stats.current_hunger,
          prepared.pet.stats.current_hunger,
        );
        assert.equal(
          game.pet.stats.current_fun,
          prepared.pet.stats.current_fun,
        );
        assert.equal(game.awayTime, "1 minutes");
        game.closeAllDisplays();
        game.handlers.open_stats();
        await wait(0);
        const display = game.getCurrentDisplay();
        const bars = Array.from(
          display.querySelectorAll("#tab-1 .progressbar-rod"),
        ).slice(0, 2);
        assert.equal(bars.length, 2);
        const stats = prepared.pet.stats;
        const widths = [
          (stats.current_hunger / stats.max_hunger) * 100,
          (stats.current_fun / stats.max_fun) * 100,
        ];
        for (const [index, bar] of bars.entries()) {
          assert.ok(
            Math.abs(parseFloat(bar.style.width) - widths[index]) < 1e-6,
          );
          assert.doesNotMatch(
            bar.parentElement.parentElement.textContent,
            /\d+%/,
          );
        }
        assert.equal(display.querySelector(".pocket-stat-percent"), null);
        game.closeAllDisplays();
        game.pet.stats.current_hunger = 33;
        game.pet.stats.current_fun = 42;
        clock.now += 100;
        game.fpsLastTime = clock.now - 100;
        game.onFrameUpdate(game.lastTime + 100);
        assert.deepEqual(reports.at(-1), {
          ...status,
          hunger: 33,
          mood: 42,
          moodLevel: "neutral",
        });
        game.pet.stats.current_fun = 35;
        game.publishPetStatus();
        const reportsBefore = reports.length;
        game.pet.stats.current_fun = 34.9;
        game.pet.paintStats();
        game.publishPetStatus();
        game.publishPetStatus();
        assert.equal(reports.length, reportsBefore + 1);
        assert.equal(game.pet.hasMoodlet("bored"), true);
        assert.deepEqual(reports.at(-1), {
          ...status,
          hunger: 33,
          mood: 35,
          moodLevel: "bored",
        });
        const beforeRename = reports.at(-1);
        game.pet.petDefinition.name = "Mochi Jr.";
        game.publishPetStatus();
        assert.deepEqual(reports.at(-1), {
          ...beforeRename,
          name: "Mochi Jr.",
        });
        game.pet.stats.is_sleeping = true;
        game.publishPetStatus();
        assert.deepEqual(reports.at(-1), {
          ...beforeRename,
          name: "Mochi Jr.",
          sleeping: true,
        });
        const beforeBirthdayHour = reports.at(-1);
        clock.now += 3600000;
        game.publishPetStatus();
        assert.deepEqual(reports.at(-1), {
          ...beforeBirthdayHour,
          ageHours: 1,
        });
        const pet = game.pet.petDefinition;
        pet.name = "Janetchi";
        pet.nameOrigin = "companion";
        pet.nameParts = { root: "Jane", suffix: "tchi" };
        game.publishPetStatus();
        assert.deepEqual(reports.at(-1).nameParts, pet.nameParts);
        pet.nameParts = { root: "Janet", suffix: "chi" };
        game.publishPetStatus();
        assert.deepEqual(reports.at(-1).nameParts, pet.nameParts);
        pet.nameOrigin = "player";
        game.publishPetStatus();
        assert.equal(reports.at(-1).nameOrigin, "player");
      },
    );
    clock.now = prepared.asOf;
  }
}

async function verifyClassicMenu() {
  const shellCss = fs.readFileSync(
    path.join(site, "assets/css/pocket-pet.css"),
    "utf8",
  );
  assert.match(shellCss, /\.pocket-pet-case \{[^}]*background: #000;/u);
  assert.match(
    shellCss,
    /\.pocket-pet-frame \{[^}]*width: 100cqmin;[^}]*height: 100cqmin;/u,
  );
  assert.doesNotMatch(shellCss, /gradient\(|box-shadow:|::before|::after/u);
  const verifyTopRow = (css) => {
    assert.match(
      css,
      /\.classic-main-menu__container\s*\{[^}]*height:\s*auto;[^}]*flex-wrap:\s*nowrap[;}]/u,
    );
    assert.match(
      css,
      /\.classic-main-menu__item\s*\{[^}]*width:\s*12\.5%[;}]/u,
    );
    assert.match(
      css,
      /\.classic-main-menu__item\s*>\s*i\s*\{[^}]*font-size:\s*14px[;}]/u,
    );
  };
  verifyTopRow(read("embedded.css"));
  const menuSelector = ".classic-main-menu__container";
  const icons = [
    "fa-dashboard",
    "fa-cutlery",
    "fa-bath",
    "fa-house-chimney-user",
    "fa-door-open",
    "fa-box-open",
    "fa-mobile-alt",
    "fa-gear",
  ];
  const classicItems = (document) => {
    const wrapper = document.querySelector(".graphics-wrapper");
    assert.ok(wrapper.classList.contains("classic-main-menu"));
    const menu = wrapper.querySelector(menuSelector);
    const items = [...menu.querySelectorAll(".classic-main-menu__item")];
    assert.deepEqual(
      items.map((item) => item.querySelector("i").classList.item(1)),
      icons,
    );
    assert.deepEqual(
      items.map((item) => item.dataset.uiIndex),
      icons.map((_icon, index) => String(index)),
    );
    return items;
  };
  const clickOption = async (game, label) => {
    const display = game.getCurrentDisplay();
    assert.ok(display.closest(".screen-wrapper"));
    const button = [...display.querySelectorAll("button")].find((item) =>
      item.textContent.trim().startsWith(label),
    );
    assert.ok(button, label);
    button.click();
    await wait(0);
  };
  let saved;
  let homePosition;
  await session({ media: true }, async (s) => {
    const { document } = s.window;
    const game = s.evaluate("App");
    game.closeAllDisplays();
    game.toggleGameplayControls(true);
    assert.equal(game.settings.classicMainMenuUI, true);
    assert.equal(game.scene.home.petY, "90%");
    classicItems(document).at(-1).click();
    await wait(0);
    await clickOption(game, "系统设置");
    await clickOption(game, "经典菜单");
    assert.equal(document.querySelector(menuSelector), null);
    homePosition = [game.scene.home.petY, game.scene.home.shadowOffset];
    game.closeAllDisplays();

    Object.assign(s.window, { innerWidth: 358, innerHeight: 312 });
    s.window.dispatchEvent(new s.window.Event("resize"));
    assert.equal(
      Number(document.documentElement.style.getPropertyValue("--screen-scale")),
      312 / 192,
    );
    await s.frame.pocketGame.save();
    saved = s.data;
    assert.equal(saved.settings.classicMainMenuUI, false);
  });
  await session({ media: true, direct: true, data: saved }, async (s) => {
    const { document } = s.window;
    verifyTopRow(document.querySelector("#embedded-style").textContent);
    const game = s.evaluate("App");
    game.closeAllDisplays();
    game.toggleGameplayControls(true);
    assert.equal(game.settings.classicMainMenuUI, false);
    assert.equal(document.querySelector(menuSelector), null);
    assert.deepEqual(
      [game.scene.home.petY, game.scene.home.shadowOffset],
      homePosition,
    );
    document.querySelector("[data-open-main-menu]").click();
    await wait(0);
    const display = game.getCurrentDisplay();
    assert.ok(display.classList.contains("pocket-main-menu"));
    assert.ok(display.closest(".screen-wrapper"));
    display.querySelector('[data-pocket-action="settings"]').click();
    await wait(0);
    await clickOption(game, "系统设置");
    await clickOption(game, "经典菜单");
    classicItems(document);
    assert.equal(game.scene.home.petY, "90%");
  });
}

function verifyPocketLeave(s) {
  const { window, frame } = s;
  const { document } = window;
  const game = s.evaluate("App");
  game.closeAllDisplays();
  const heldMenu = game.displayList([{ name: "Held menu" }]);
  const sound = "resources/sounds/ui_click_06.ogg";
  assert.ok(Object.hasOwn(files, sound));
  const sounds = [];
  game.audioChannel = { play: (...args) => sounds.push(args) };
  game.settings.playSound = true;
  let returns = 0;
  const request = () => frame.pocketGame.requestLeave(() => returns++);
  const dialog = () => document.querySelector('[role="alertdialog"]');

  assert.equal(request(), true);
  const first = dialog();
  assert.equal(game.getCurrentDisplay(), first);
  assert.equal(
    first.querySelector("#pocket-leave-title").textContent,
    "要去工作了吗？",
  );
  assert.equal(
    first.querySelector("#pocket-leave-message").textContent,
    "我会等你回来...",
  );
  const [yes, no] = first.querySelectorAll("button");
  assert.deepEqual([yes.textContent, no.textContent], ["是", "否"]);
  assert.ok(no.classList.contains("back-btn"));
  assert.equal(document.activeElement, no);
  assert.equal(request(), true);
  assert.equal(dialog(), first);
  assert.deepEqual(sounds, [[sound, true]]);
  no.click();
  assert.equal(dialog(), null);
  assert.equal(game.getCurrentDisplay(), heldMenu);
  assert.equal(returns, 1);
  assert.equal(s.exits, 0);

  game.settings.playSound = false;
  sounds.length = 0;
  assert.equal(request(), true);
  const second = dialog();
  assert.deepEqual(sounds, []);
  assert.equal(
    second.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Tab", cancelable: true }),
    ),
    false,
  );
  assert.equal(document.activeElement, second.querySelector("button"));
  second.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
  );
  assert.equal(dialog(), null);
  assert.equal(returns, 2);
  assert.equal(s.exits, 0);

  assert.equal(request(), true);
  frame.pocketGame.pause();
  assert.equal(dialog(), null);
  assert.equal(returns, 2);
  assert.equal(request(), false);
  frame.pocketGame.resume();
  assert.equal(game.getCurrentDisplay(), heldMenu);
  assert.equal(request(), true);
  dialog().querySelector("button").click();
  assert.equal(dialog(), null);
  assert.equal(s.exits, 1);
}

async function verifyPocketPause() {
  let time = 500;
  let frameId = 0;
  const frames = new Map();
  const animationClock = {
    now: () => time,
    request(callback) {
      frames.set(++frameId, callback);
      return frameId;
    },
    cancel(id) {
      frames.delete(id);
    },
  };
  await session({ media: true, animationClock }, async (s) => {
    const { window, frame } = s;
    const game = s.evaluate("App");
    const display = game.displayList([{ name: "Held menu" }]);
    const animation = {
      playState: "running",
      pause() {
        this.playState = "paused";
      },
      play() {
        this.playState = "running";
      },
    };
    window.document.getAnimations = () => [animation];
    let drawnAt;
    const timerCalls = [];
    window.requestAnimationFrame((stamp) => (drawnAt = stamp));
    window.setTimeout((value) => timerCalls.push(value), 4, "timeout");
    const interval = window.setInterval(() => {
      timerCalls.push("interval");
      window.clearInterval(interval);
    }, 4);

    frame.pocketGame.pause();
    frame.pocketGame.pause();
    assert.equal(animation.playState, "paused");
    assert.equal(frames.size, 0);
    const canceled = window.setTimeout(() => timerCalls.push("canceled"));
    window.clearTimeout(canceled);
    time = 10000;
    await wait(30);
    assert.deepEqual(timerCalls, []);
    assert.equal(drawnAt, undefined);
    assert.equal(game.getCurrentDisplay(), display);

    frame.pocketGame.resume();
    frame.pocketGame.resume();
    assert.equal(animation.playState, "running");
    time = 10016;
    const requested = [...frames.values()];
    frames.clear();
    for (const callback of requested) callback(time);
    assert.equal(drawnAt, 516);
    await wait(30);
    assert.deepEqual(timerCalls.sort(), ["interval", "timeout"]);
    assert.equal(game.getCurrentDisplay(), display);
  });
}

async function verifyCanvasShortcuts() {
  const now = new Date(2026, 11, 4, 12).getTime();
  const data = savedPet(now);
  data.settings.classicMainMenuUI = false;
  await session(
    { media: true, clock: { now }, data },
    async ({ window, evaluate, frame }) => {
      const game = evaluate("App");
      const missions = evaluate("Missions");
      const Object2d = evaluate("Object2d");
      const canvas = game.drawer.canvas;
      const mission = {
        type: missions.TYPES.clean_room,
        counter: 0,
        targetCount: 5,
      };
      missions.current = [mission];
      game.closeAllDisplays();
      game.toggleGameplayControls(true);
      game.pet.stopScriptedState();
      game.pet.x = 20;
      game.pet.y = 45;
      canvas.getBoundingClientRect = () => ({
        left: 10,
        top: 20,
        width: 192,
        height: 288,
      });
      const click = (x, y, pointerType = "mouse") => {
        const event = new window.MouseEvent("click", {
          bubbles: true,
          detail: 1,
          clientX: 10 + 2 * x,
          clientY: 20 + 3 * y,
        });
        Object.defineProperty(event, "pointerType", { value: pointerType });
        canvas.dispatchEvent(event);
      };
      const image = game.preloadedResources["resources/img/misc/poop.png"];
      const spawnPoop = () => {
        game.pet.stats.has_poop_out = 2;
        for (const x of [66, 82])
          new Object2d({
            x,
            y: 72,
            width: 8,
            height: 8,
            image,
            selector: "poop",
          });
      };
      spawnPoop();
      click(70, 75);
      assert.equal(mission.counter, 0, "One click does not clean");
      assert.equal(game.haveAnyDisplays(), false);
      await wait(425);
      assert.equal(
        game.haveAnyDisplays(),
        true,
        "A single click opens the menu",
      );
      game.closeAllDisplays();

      click(70, 75);
      click(86, 75);
      assert.equal(mission.counter, 0, "Different sprites do not form a pair");
      click(45, 15);
      assert.equal(
        game.haveAnyDisplays(),
        true,
        "Open floor still opens the menu immediately",
      );
      game.closeAllDisplays();

      click(70, 75);
      frame.pocketGame.pause();
      frame.pocketGame.resume();
      click(70, 75);
      assert.equal(mission.counter, 0, "Pausing cancels an incomplete pair");
      click(70, 75);
      click(70, 75);
      click(70, 75);
      assert.equal(mission.counter, 1, "Rapid repeats count one cleaning");
      assert.equal(game.haveAnyDisplays(), false);
      assert.equal(game.disableGameplayControls, true);
      assert.equal(
        game.pet.stats.has_poop_out,
        2,
        "The sweep plays before removal",
      );

      const finishSweeping = () => {
        const drawer = game.drawer;
        const mop = drawer.objects.find(
          (object) =>
            object?.config.image ===
            game.preloadedResources["resources/img/misc/cleaner.png"],
        );
        assert.ok(mop, "The shortcut creates the normal cleaning animation");
        game.deltaTime = 2200;
        drawer.draw([mop], true);
        const fade = drawer.objects.at(-1);
        drawer.draw([fade], true);
        drawer.draw([fade], true);
        assert.equal(game.pet.stats.has_poop_out, false);
        assert.equal(drawer.selectObjects("poop").length, 0);
        assert.equal(game.disableGameplayControls, false);
      };
      finishSweeping();

      spawnPoop();
      game.pet.stopScriptedState();
      game.pet.x = 20;
      click(86, 75, "touch");
      click(86, 75, "touch");
      assert.equal(
        mission.counter,
        2,
        "Touch-generated clicks also clean once",
      );
      finishSweeping();

      const want = game.pet.stats.current_want;
      Object.assign(want, {
        type: game.constants.WANT_TYPES.food,
        item: "snacks and bits",
      });
      game.pet.stopScriptedState();
      game.pet.x = 20;
      game.pet.y = 65;
      game.pet.showCurrentWant();
      const thought = game.pet.activeBubble;
      // The test images have no intrinsic dimensions.
      Object.assign(thought, { width: 32, height: 32 });
      game.drawer.setCameraPosition(5, -3);
      game.deltaTime = 100;
      game.drawer.draw([thought], true);
      const x = Math.round(thought.x) + 5 + 16;
      const y = Math.round(thought.y) - 3 + 14;
      const messages = () =>
        window.document.querySelectorAll(".message-bubble");
      assert.equal(messages().length, 0);
      click(x, y);
      assert.equal(messages()[0]?.textContent, "什锦零食桶");
      click(x, y, "touch");
      assert.equal(messages().length, 1, "Repeated taps use one message");
      assert.equal(game.haveAnyDisplays(), false, "The game menu stays closed");

      messages()[0].parentElement.remove();
      click(x, y, "touch");
      assert.equal(messages()[0]?.textContent, "什锦零食桶");
      messages()[0].parentElement.remove();

      want.item = "bread";
      click(x, y);
      assert.equal(
        messages().length,
        0,
        "An old bubble cannot show a new want",
      );
      assert.equal(game.haveAnyDisplays(), true);
    },
  );
}

async function verifyEconomyBalance() {
  const clock = { now: new Date(2026, 2, 3, 12).getTime() };
  let saved;
  await session(
    { media: true, language: "en", clock, data: savedPet(clock.now) },
    async (s) => {
      const { App, Activities } = s.evaluate("({ App, Activities })");
      const stats = App.pet.stats;
      App.displayPopup = () => {};
      stats.gold = 1000;
      stats.current_care = 1;
      stats.current_health = 1;
      App.handleInputCode("hesoyam");
      App.handleInputCode("HESOYAM");
      assert.equal(stats.gold, 1250);
      assert.equal(stats.current_care, stats.max_care);
      assert.equal(stats.current_health, stats.max_health);

      const definitions = App.definitions.rabbit_hole_activities;
      const jobs = definitions.filter((entry) => entry.type === "job");
      App.petDefinition.hasTrait = () => false;
      assert.deepEqual(
        Array.from(jobs, (job) => App.handlers.getJobPay(job)),
        [150, 400, 600, 900],
      );
      assert.deepEqual(
        Array.from(jobs, (job) => job.duration / App.constants.ONE_MINUTE),
        [30, 60, 120, 360],
      );
      const stand = jobs.find((job) => job.name === "Stand Work");
      const office = jobs.find((job) => job.name === "Office Work");
      const teacher = jobs.find((job) => job.name === "school_teacher");
      const goToShift = Activities.goToCurrentRabbitHole;
      Activities.goToCurrentRabbitHole = () => {};
      let choices;
      App.displayConfirm = (_text, options) => {
        choices = options;
      };
      let cards;
      App.displayList = (entries) => {
        cards = entries;
      };
      App.handlers.open_works_list();
      cards.find((card) => card.name.includes("Office Worker")).onclick();
      choices[0].onclick();
      assert.equal(stats.current_rabbit_hole.agreedPay, 400);
      assert.equal(
        stats.current_rabbit_hole.endTime,
        clock.now + office.duration,
      );
      Activities.goToCurrentRabbitHole = goToShift;
      const finishShift = () => {
        stats.current_rabbit_hole.endTime = clock.now - 1;
        Activities.goToCurrentRabbitHole();
      };
      App.fadeScreen = ({ middleFn }) => middleFn();
      finishShift();
      assert.equal(stats.gold, 1650);
      assert.equal(stats.current_rabbit_hole.name, false);

      App.petDefinition.hasTrait = (trait) => trait === "ambitious";
      assert.equal(App.handlers.getJobPay(teacher), 810);
      stats.current_rabbit_hole = { name: teacher.name };
      finishShift();
      assert.equal(stats.gold, 1954);

      App.petDefinition.hasTrait = () => false;
      stats.current_rabbit_hole = { name: stand.name };
      finishShift();
      assert.equal(stats.gold, 2029);
      stats.current_rabbit_hole = { name: office.name, agreedPay: 180 };
      finishShift();
      assert.equal(stats.gold, 2209);
      stats.current_rabbit_hole = { name: office.name, agreedPay: 1350 };
      finishShift();
      assert.equal(stats.gold, 3559);

      stats.current_rabbit_hole = {
        name: office.name,
        agreedPay: 400,
        endTime: clock.now + 10_000,
      };
      App.toggleGameplayControls = (_enabled, onStatus) => onStatus?.();
      Activities.goToCurrentRabbitHole();
      App.gameplayControlsOverwrite?.();
      assert.equal(choices[0].name, "end early");
      choices[0].onclick();
      assert.equal(stats.gold, 3559);
      assert.equal(stats.current_rabbit_hole.name, false);

      App.displaySlider = (entries) => {
        cards = entries;
      };
      const itemIds = [
        "stargazing_chair",
        "stargazing_telescope",
        "stargazing_chart",
      ];
      const shopCard = (name) => cards.find((card) => card.name.includes(name));
      App.isSalesDay = () => false;
      App.handlers.open_furniture_list();
      assert.match(cards.at(-2).name, /STARLIGHT LAMP/);
      assert.match(cards.at(-1).name, /STARGAZING NOOK SET/);
      const bundle = shopCard("STARGAZING NOOK SET");
      assert.match(bundle.name, /\$900/);
      assert.match(shopCard("STARLIGHT LAMP").name, /\$600/);
      assert.ok(!shopCard("STARGAZING CHAIR"));
      stats.gold = 899;
      bundle.onclick();
      choices[0].onclick();
      assert.equal(stats.gold, 899);
      assert.ok(!App.ownedFurniture.some(({ id }) => itemIds.includes(id)));
      stats.gold = 1200;
      App.isSalesDay = () => true;
      App.handlers.open_furniture_list();
      const saleBundle = shopCard("STARGAZING NOOK SET");
      assert.match(saleBundle.name, /\$450/);
      saleBundle.onclick();
      const acceptBundle = choices[0].onclick;
      acceptBundle();
      acceptBundle();
      assert.equal(stats.gold, 750);
      assert.match(shopCard("STARGAZING NOOK SET").name, /OWNED/);
      shopCard("STARLIGHT LAMP").onclick();
      assert.equal(stats.gold, 450);
      const furniture = App.ownedFurniture.filter(({ id }) =>
        itemIds.includes(id),
      );
      assert.deepEqual(
        Array.from(furniture, ({ id }) => id),
        itemIds,
      );
      furniture.forEach((item, position) => {
        item.x = 15 + position * 15;
        item.isActive = true;
      });
      App.scene.home.image = App.getFurnishableBackground(App.scene.home.image);
      App.setScene(App.scene.home);
      assert.equal(App.handleFurnitureSpawn(furniture).length, 3);
      await App.save(false, true);
      saved = s.data;
    },
  );
  await session({ media: true, direct: true, clock, data: saved }, (s) => {
    const App = s.evaluate("App");
    App.displayPopup = () => {};
    assert.equal(App.pet.stats.gold, 450);
    App.handleInputCode("HESOYAM");
    assert.equal(App.pet.stats.gold, 450);
    assert.equal(
      App.ownedFurniture.filter(({ id }) => id.startsWith("stargazing_"))
        .length,
      3,
    );
    assert.equal(
      App.checkResourceOverride("economy-art/starlight-lamp.png"),
      s.frame.pocketHost.codeURL("economy-art/starlight-lamp.png"),
    );
  });
  console.log(
    "Pocket Companion redemption, shift settlement and furniture purchases passed.",
  );
}

async function verifyArcadeRewards() {
  const now = Date.now();
  await session(
    { media: true, data: savedPet(now, { gold: 80 }) },
    async (s) => {
      const { App, Activities, Missions } = s.evaluate(
        "({ App, Activities, Missions })",
      );
      s.evaluate(`TimelineDirector = class extends TimelineDirector {
      bob = async () => {};
      static wait = async () => {};
    }`);
      const { stats } = App.pet;
      assert.equal(stats.gold, 80, "Existing balance");
      const prizes = [];
      const showBubble = App.displayMessageBubble;
      App.displayMessageBubble = (text, ...args) => {
        if (/^\$\d+$/.test(text)) prizes.push(text);
        return showBubble.call(App, text, ...args);
      };
      let wins = 0;
      Missions.done = (type) => {
        if (type === Missions.TYPES.win_game) wins++;
      };
      const settle = Activities.task_winMoney;
      let settlement;
      Activities.task_winMoney = (options) => (settlement = settle(options));

      App.petDefinition.hasTrait = () => false;
      await Activities.task_winMoney({ amount: 50, hasWon: true });
      assert.equal(stats.gold, 180);
      assert.equal(prizes.at(-1), "$100");
      const fun = stats.current_fun;
      await Activities.task_winMoney({ hasWon: false });
      assert.equal(stats.gold, 180);
      assert.equal(prizes.at(-1), "$0");
      assert.equal(wins, 1);

      App.petDefinition.hasTrait = (trait) =>
        ["lucky", "gamer"].includes(trait);
      s.window.Math.random = () => 0.99;
      await Activities.task_winMoney({ amount: 15, hasWon: false });
      assert.equal(stats.gold, 230, "Double the rounded trait-adjusted reward");
      assert.equal(prizes.at(-1), "$50");
      assert.equal(stats.current_fun, fun + (23 / 5) * 1.5);
      assert.equal(wins, 1);

      const achievement =
        App.definitions.achievements.perfect_minigame_catch_win_x_gold;
      assert.equal(
        achievement.description,
        "Win $250 in single game of Catch!",
      );
      assert.match(
        App.translateText(achievement.description),
        /接物挑战中赚到 250 金币/u,
      );
      App.petDefinition.hasTrait = () => false;
      const { document } = s.window;
      for (const [caught, payout, hasWon, unlocks] of [
        [10, 60, false, false],
        [41, 246, true, false],
        [43, 254, true, true],
      ]) {
        const balance = stats.gold;
        const winsBefore = wins;
        Activities.fallingStuffGame();
        const spawner = App.drawer.objects.find((object) => object?.x === -999);
        const displayed = document.querySelector("#moneyWon");
        assert.equal(displayed.textContent, "0");
        App.pet.x = 40;
        App.deltaTime = 0;
        const fall = () => {
          App.lastTime += 1300;
          spawner.onDraw();
          const projectile = App.drawer.objects.at(-1);
          assert.equal(projectile.parent, spawner);
          projectile.x = App.pet.x + projectile.width / 2;
          projectile.y = 79;
          projectile.onDraw(projectile);
        };
        s.window.Math.random = () => 0.99;
        for (let i = 0; i < caught; i++) fall();
        assert.equal(displayed.textContent, String(payout));
        s.window.Math.random = () => 0.3;
        fall();
        fall();
        await settlement;
        assert.equal(stats.gold - balance, payout);
        assert.equal(prizes.at(-1), `$${payout}`);
        assert.equal(wins - winsBefore, Number(hasWon));
        assert.equal(achievement.checkProgress(), unlocks);
      }
      const balance = stats.gold;
      achievement.getReward();
      assert.equal(stats.gold - balance, 400, "Achievement claim reward");
    },
  );
}

async function verifyStartupTiming() {
  const begun = new Set();
  const finished = new Set();
  const milestones = [];
  let finishSave;
  const save = new Promise((resolve) => (finishSave = resolve));
  let finishMedia;
  const media = new Promise((resolve) => (finishMedia = resolve));
  const timing = {
    frameReady: () => begun.add("iframe"),
    phase(name) {
      begun.add(name);
      if (name === "styles") finishSave();
      if (name === "scriptPreload") finishMedia();
      return () => finished.add(name);
    },
    milestone: (name) => milestones.push(name),
  };
  await session(
    {
      bundled: true,
      startupProbe: {
        timing,
        prefetchSave: () => save,
        media: () => {
          assert(
            begun.has("saveRead"),
            "save read starts before media resolves",
          );
          assert(
            begun.has("embeddedData"),
            "offline metadata starts before media resolves",
          );
          assert(!finished.has("saveRead"));
          return startupScripts.bundle ? media : undefined;
        },
      },
    },
    async (s) => {
      const expected = startupScripts.bundle
        ? [startupScripts.bundle]
        : startupScripts;
      assert.deepEqual(
        s.scriptRequests.filter((name) => name !== "boot.js"),
        expected,
      );
      assert.equal(timing.scriptRequests, expected.length);
      for (const phase of [
        "media",
        "saveRead",
        "embeddedData",
        "interfaceData",
        "styles",
        "scripts",
        "gameInit",
        "images",
        "saveRestore",
      ])
        assert(finished.has(phase), phase);
      s.evaluate("App.fpsLastTime = 0; App.onFrameUpdate(performance.now())");
      assert(milestones.includes("firstFrameMs"));
      await wait(330);
      assert(milestones.includes("loadingHiddenMs"));
    },
  );
  if (site !== root) {
    const original = JSON.parse(
      fs.readFileSync(
        path.join(root, "assets/vendor/pocket-companion/scripts.json"),
      ),
    );
    assert.deepEqual(startupScripts.files, original);
    const source = read(startupScripts.bundle);
    const sourceOrder = original.map((file) => source.indexOf(`/* ${file} */`));
    assert(
      sourceOrder.every(
        (position, i) =>
          position >= 0 && (i === 0 || position > sourceOrder[i - 1]),
      ),
    );
  }
}

async function main() {
  await verifyStartupTiming();
  if (process.argv.includes("--startup-only")) return;
  const outdoorOnly = process.argv.includes("--outdoor-only");
  if (!outdoorOnly) {
    await verifyEconomyBalance();
    await verifyArcadeRewards();
  }
  if (process.argv.includes("--economy-only")) return;
  await session(
    { media: true, data: { settings: { classicMainMenuUI: false } } },
    verifyOutdoorControls,
  );
  if (outdoorOnly) {
    console.log("Pocket Companion outdoor controls passed.");
    return;
  }
  verifyChineseLetterCorpus();
  const manifest = JSON.parse(read("media.json"));
  assert.equal(manifest.total, Object.keys(files).length);
  const removedMedia = [
    "resources/img/background/house/online_hub_01.png",
    "resources/img/misc/online_hub_01_front.png",
    "resources/sounds/online_hub_transition_01.ogg",
  ];
  const {
    directory,
    isLocalMedia,
    pocketMediaFilter,
  } = require("../../pocket-pet/assets.cjs");
  const includeAsset = pocketMediaFilter(site);
  const published = site !== root;
  for (const name of removedMedia) {
    assert.equal(Object.hasOwn(files, name), false, name);
    assert.equal(includeAsset(directory + "/" + name), false, name);
    if (published)
      assert.equal(fs.existsSync(path.join(dir, name)), false, name);
  }
  for (const name of startupScripts.files ?? startupScripts) {
    if (name.includes("/libs/") || name.endsWith("StoryGen.js")) continue;
    assert.doesNotMatch(
      read(name),
      /\bHubchi\b|friend codes?|online_(?:hub|interact)|online ID|rudderanalytics|docs\.google\.com\/forms|script\.google\.com\/macros/i,
      name,
    );
  }
  for (const css of [
    "styles.css",
    "themes.css",
    "src/libs/font-awesome/css/solid.min.css",
  ]) {
    for (const match of read(css).matchAll(/url\(\s*["']?([^\s)"']+)/g)) {
      const asset = path.posix.normalize(
        path.posix.join(path.posix.dirname(css), match[1]),
      );
      assert.ok(Object.hasOwn(files, asset), asset);
    }
  }
  for (const name of Object.keys(files)) {
    if (manifest.ready) assert.ok(fs.existsSync(path.join(dir, name)), name);
    else if (isLocalMedia(name)) {
      assert.equal(includeAsset(directory + "/" + name), false, name);
      if (published)
        assert.equal(fs.existsSync(path.join(dir, name)), false, name);
    }
  }
  const app = {
    games: {
      define(entries) {
        this.catalog = entries;
      },
    },
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(site, "assets/js/games/catalog.js"), "utf8"),
    { WorkTimeApp: app },
  );
  const entry = app.games.catalog.find((e) => e.id === "game-pocket-pet");
  assert.equal(entry.presentation, "mini");
  assert.equal(entry.development, undefined);
  for (const asset of [
    ...entry.rules,
    entry.source,
    entry.style,
    ...entry.offline,
  ])
    assert.ok(fs.existsSync(path.join(site, asset)), asset);
  const offline = { self: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(site, "offline-shell.js"), "utf8"),
    offline,
  );
  const pack = offline.self.WORKTIME_SHELL.apps.find((e) => e.id === entry.id);
  assert.equal(pack.development, undefined);
  if (startupScripts.bundle) {
    const installed = new Set(pack.files.map((file) => file.split("?")[0]));
    assert(installed.has(`${directory}/${startupScripts.bundle}`));
    assert(!installed.has(`${directory}/src/Main.js`));
  }
  assert.ok(pack.files.every((file) => !/online_hub/i.test(file)));
  if (manifest.ready) {
    for (const locale of [
      "zh-CN",
      "zh-CN-reviewed",
      "zh-CN-names",
      "zh-CN-letters",
      "zh-TW",
      "zh-HK",
      "ja",
      "ko",
    ])
      assert.ok(
        pack.files.some(
          (file) => file.split("?")[0] === `${directory}/${locale}.json`,
        ),
        locale,
      );
  }
  await verifyInstalledScreen(offline.self.WORKTIME_SHELL, pack);
  if (manifest.menuIcons)
    assert.ok(
      pack.files.some(
        (url) =>
          url.split("?")[0] ===
          "assets/vendor/pocket-companion/main-menu-icons.png",
      ),
    );
  const installedFiles = new Set(
    [...offline.self.WORKTIME_SHELL.assets, ...pack.files].map(
      (url) => url.split("?")[0],
    ),
  );
  const bundledFiles = new Set(
    (startupScripts.files ?? []).map((file) => `${directory}/${file}`),
  );
  for (const file of entry.offline)
    assert(installedFiles.has(file) || bundledFiles.has(file), file);
  for (const file of ["language.js", "src/OfflinePet.js"])
    assert(installedFiles.has(`${directory}/${file}`), file);
  await verifyOfflineRestore();
  await verifyOvernightDaycare();
  await verifyGenderRules();
  await verifyPendingLetter();
  await verifyRestoreHandoff();
  await verifyClassicMenu();
  await verifyPocketPause();
  await session({ media: true }, verifyPocketLeave);
  await verifyCanvasShortcuts();
  await session({ media: false }, async (s) => {
    assert.deepEqual(s.requested, ["media.json"]);
    assert.equal(s.window.document.querySelector("#import").hidden, false);
    s.window.document.querySelector("#notice button").click();
    assert.equal(s.exits, 1);
    assert.equal(s.writes, 0);
  });
  await session({ media: false, failedFile: "media.json" }, async (s) => {
    assert.equal(s.window.document.querySelector("#import").hidden, false);
  });
  await session({ media: false, bundled: true }, async (s) => {
    assert.equal(s.window.document.querySelector("#notice").hidden, true);
    assert.equal(s.window.document.querySelector("#import").hidden, true);
    assert.deepEqual(s.requested, []);
    assert.match(
      s.window.document.querySelector("img[src*='tap_01']").src,
      /^blob:/,
    );
  });
  await session({ media: true, direct: true }, async (s) => {
    verifyRightClick(s);
    assert.deepEqual(s.requested, []);
    assert.match(
      s.window.document.querySelector("img[src*='tap_01']").src,
      /^blob:/,
    );
    assert.match(
      s.evaluate("App.getPreloadedResource('resources/img/ui/tap_01.png').src"),
      /^blob:/,
    );
    const styles = [...s.window.document.querySelectorAll("style")].map(
      (style) => style.textContent,
    );
    assert.ok(
      styles.some((css) =>
        css.includes(
          "blob:" + "file:///offline/pocket/resources/font/PixelColeco.otf",
        ),
      ),
    );
    assert.ok(s.window.document.querySelector(".classic-main-menu__container"));
  });
  await session({ media: true }, verifySceneTranslations);
  await session({ media: true }, verifyLuckyTicket);
  await session({ media: true }, verifySplitTranslations);
  await session({ media: true }, verifyUnderworldTravel);
  await verifyTravelTranslations();
  await verifySchoolAndWorkTranslations();
  await verifyEggNameRestore();
  await verifySaveResets();
  await verifySaveManagementTranslations();
  await verifyRandomEvolution();
  await verifyEvolutionContinuity();
  let saved, arcadeRoutes, adultSprite;
  const gridMenuSave = { settings: { classicMainMenuUI: false } };
  await session({ media: true, data: gridMenuSave }, async (s) => {
    verifyRightClick(s);
    const game = s.evaluate("App");
    adultSprite = s.evaluate("PET_ADULT_CHARACTERS[0]");
    const content = require("../../pocket-pet/content.cjs").inventory(
      s.evaluate,
    );
    const listPath = path.join(root, "scripts/pocket-pet/content.json");
    if (process.argv.includes("--record-content"))
      fs.writeFileSync(listPath, JSON.stringify(content, null, 2) + "\n");
    assert.deepEqual(content, JSON.parse(fs.readFileSync(listPath, "utf8")));
    for (const resource of content.resources)
      assert.ok(Object.hasOwn(files, resource), resource);
    assert.ok(game.pet.stats.is_egg);
    assert.equal(game.petDefinition.evolutionMode, "random");
    await verifyNaming(s);
    const translate = s.evaluate(
      "PocketLanguage.translator(PocketHost.words,()=>['Alice'])",
    );
    assert.equal(translate("Alice"), "Alice");
    assert.equal(translate("Hang out"), "一起玩");
    assert.equal(translate("OUT OF STOCK"), "缺货");
    assert.equal(translate("BREAD  (x10)"), "面包 (×10)");
    assert.equal(translate("MILK  (x∞)"), "牛奶 (×∞)");
    assert.equal(translate("YELLOW TULIP seeds (x∞)"), "黄色郁金香种子 (×∞)");
    assert.equal(translate("★ XIAO LONG BAO (x2)"), "★ 小笼包 (×2)");
    assert.equal(
      translate("Blue has been added to the friends list!"),
      "已添加好友 Blue!",
    );
    assert.equal(translate("auto-saves every 30 secs"), "每 30 秒自动保存");
    assert.equal(
      translate("Guess the food's name from its silhouette!"),
      "根据轮廓猜出食物的名字!",
    );
    const missionLabels = s.evaluate(
      "Object.keys(Missions.TYPES).map((type) => Missions.TYPE_DESCRIPTIONS[type])",
    );
    for (const label of missionLabels)
      assert.doesNotMatch(translate(label), /[a-z▁]/i, label);
    for (const english of [
      "Name your new egg:",
      "Pickup as many fruits as you can before the timer runs out!",
      "fruit collector",
      "homeworld getaways",
      "buy",
      "family tree",
      "water",
      "plant",
      "cooking",
    ]) {
      assert.match(translate(english), /[\u3400-\u9fff]/u, english);
    }
    assert.ok(!content.missions.includes("visit_online_hub"));
    const result = s.evaluate(`(() => {
      const seed = new Plant({name:Object.keys(App.definitions.plant)[0]});
      seed.water(); seed.lastGrowthTime = Date.now() - seed.getStatDurations().growthDelay - 500;
      seed.checkForProgress();
      const mission = Missions.current[0];
      Missions.done(mission.type,mission.targetCount);
      const newborn = new PetDefinition({sprite:PET_BABY_CHARACTERS[0],name:"test"});
      const baby = newborn.lifeStage; newborn.ageUp(true);
      return {plant:seed.age,mission:mission.isDone,grew:newborn.lifeStage>baby};
    })()`);
    assert.deepEqual({ ...result }, { plant: 1, mission: true, grew: true });
    assert.equal(s.window.document.querySelector(".shell-btn"), null);
    assert.equal(game.definitions.main_menu.length, 8);
    game.closeAllDisplays();
    s.evaluate('Missions.openMenu().querySelector("[data-rewards]").click()');
    await wait(0);
    const rewardPools = game
      .getCurrentDisplay()
      .querySelectorAll(".inline-list");
    assert.deepEqual(
      Array.from(rewardPools, (pool) =>
        Array.from(pool.firstElementChild.children, (row) =>
          row.textContent.trim(),
        ),
      ),
      [
        ["金币++++", "食物+++", "道具+", "饰品+"],
        ["食物+", "道具+", "饰品+"],
        [
          "金币++++",
          "表达药水+",
          "逻辑药水+",
          "耐力药水+",
          "疏于照料药水+",
          "乖巧药水+",
          "捣蛋药水+",
          "全恢复药水+",
          "成长药水+",
          "虚无药水+",
        ],
      ],
    );
    game.closeAllDisplays();
    game.pet.stats.is_egg = false;
    game.petDefinition.lifeStage = s.evaluate("PetDefinition.LIFE_STAGE.baby");
    game.handlers.open_food_list({ filterType: "food" });
    await wait(0);
    assert.match(game.getCurrentDisplay().textContent, /牛奶 \(×∞\)/u);
    game.closeAllDisplays();
    game.petDefinition.lifeStage = s.evaluate("PetDefinition.LIFE_STAGE.adult");
    game.drawer.canvas.getBoundingClientRect = () => ({
      left: 32,
      top: 8,
      width: 192,
      height: 192,
    });
    game.drawer.canvas.dispatchEvent(
      new s.window.MouseEvent("mousedown", {
        bubbles: true,
        clientX: 128,
        clientY: 104,
      }),
    );
    assert.equal(game.mouse.x, 48);
    assert.equal(game.mouse.y, 48);
    s.window.document.dispatchEvent(new s.window.MouseEvent("mouseup"));
    game.handlers.open_main_menu();
    const mainMenu = game.getCurrentDisplay();
    assert.ok(mainMenu.classList.contains("pocket-main-menu"));
    const actions = Array.from(mainMenu.querySelectorAll("button"));
    assert.deepEqual(
      actions.map((button) => button.dataset.pocketAction),
      [
        "stats",
        "feeding",
        "bath",
        "care",
        "activity",
        "stuff",
        "phone",
        "settings",
        "back",
      ],
    );
    assert.ok(actions.every((button) => button.getAttribute("aria-label")));
    for (const button of actions) {
      const keyBase = button.querySelector(":scope > .pocket-menu-key-base");
      assert.equal(keyBase?.getAttribute("aria-hidden"), "true");
    }
    actions[1].click();
    assert.ok(
      game.getCurrentDisplay().classList.contains("pocket-menu-two-columns"),
    );
    assert.equal(mainMenu.isConnected, false);
    game.closeAllDisplays();
    game.handlers.open_main_menu();
    const reopenedMenu = game.getCurrentDisplay();
    reopenedMenu.querySelector('[data-pocket-action="back"]').click();
    assert.equal(reopenedMenu.isConnected, false);
    const otherGrid = game.displayGrid([{ name: "Other", onclick() {} }]);
    assert.ok(!otherGrid.classList.contains("pocket-main-menu"));
    assert.equal(otherGrid.querySelector(".pocket-menu-key-base"), null);
    otherGrid.close();
    const twoColumnMenus = new Map([
      ["open_stats_menu", ["stats", "profile", "family tree", "collection"]],
      ["open_feeding_menu", ["food", "snacks", "meds", "cook"]],
      [
        "open_bathroom_menu",
        ["bathe", "use toilet", "brush teeth", "clean room"],
      ],
      ["open_stuff_menu", ["items", "accessories", "furniture", "craft"]],
    ]);
    for (const open of [
      ...twoColumnMenus.keys(),
      "open_care_menu",
      "open_works_list",
      "open_character_collection",
      "open_school_activity_list",
      "open_mall_activity_list",
      "open_market_menu",
      "open_rabbitholes_list",
    ]) {
      game.handlers[open]();
      const display = game.getCurrentDisplay();
      const expectedButtons = twoColumnMenus.get(open);
      assert.ok(display, open);
      assert.equal(
        display.classList.contains("pocket-menu-two-columns"),
        Boolean(expectedButtons),
        open,
      );
      await wait(0);
      const [backButton, scrollArea] = display.children;
      assert.ok(display.matches(".pocket-list-with-header"), open);
      assert.ok(backButton.matches(".back-btn:not(.sticky-top)"), open);
      assert.ok(scrollArea.matches(".pocket-menu-scroll.menu-animation"), open);
      assert.equal(backButton.dataset.uiIndex, "0");
      assert.equal(display.scrollArea, scrollArea);
      if (expectedButtons) {
        assert.equal(scrollArea.firstElementChild.dataset.uiIndex, "1");
        assert.deepEqual(
          Array.from(scrollArea.children)
            .slice(0, expectedButtons.length)
            .map((button) => button.textContent.trim()),
          expectedButtons.map((label) => translate(label)),
          open,
        );
      }
      if (open === "open_stats_menu") {
        assert.ok(
          [...display.querySelectorAll("button")].some(
            (button) => button.textContent.trim() === "昵称",
          ),
        );
        const historyButton = display.querySelector(
          "button.pocket-menu-single-line:disabled",
        );
        assert.equal(
          historyButton?.textContent.trim(),
          "历代记录",
          "Past generations has a single-line label even on the disabled button",
        );
        const { current_want: currentWant } = game.pet.stats;
        const previousWantType = currentWant.type;
        currentWant.type = null;
        try {
          scrollArea.firstElementChild.click();
        } finally {
          currentWant.type = previousWantType;
        }
        const stats = game.getCurrentDisplay();
        const summary = stats.querySelector(
          ".tab.active .pocket-status-summary",
        );
        await wait(0);
        assert.deepEqual(
          [...summary.querySelectorAll(".stats-label")].map((label) =>
            label.textContent.trim(),
          ),
          ["金币", "饱食度", "心情", "睡眠", "乖巧度"],
        );
        assert.ok(
          summary.textContent.includes(`$${Math.floor(game.pet.stats.gold)}`),
        );
        assert.equal(summary.querySelectorAll(".progressbar").length, 4);
        const care = summary.nextElementSibling;
        const [careTitle, quickActions, discipline, wish] = care.children;
        assert.equal(careTitle.textContent, "照顾宠物");
        assert.deepEqual(
          [...quickActions.children].map((button) => button.dataset.careAction),
          ["pet", "sleep"],
        );
        assert.equal(quickActions.firstElementChild.textContent, "抚摸");
        assert.match(quickActions.lastElementChild.textContent, /睡觉/);
        assert.equal(discipline.getAttribute("aria-label"), "管教");
        assert.deepEqual(
          [...discipline.querySelectorAll("button")].map((button) =>
            button.getAttribute("aria-label"),
          ),
          ["表扬", "训斥"],
        );
        assert.equal(wish.textContent.trim(), "当前心愿");
        assert.equal(wish.disabled, true);
        const [statusTab, skillsTab] = stats.querySelectorAll(".tab-title");
        skillsTab.click();
        assert.equal(
          stats.querySelector(".tab.active .pocket-status-care"),
          null,
        );
        const skills = stats.querySelector(
          ".tab.active .pocket-status-summary",
        );
        assert.deepEqual(
          [...skills.querySelectorAll(".stats-label")].map((label) =>
            label.textContent.trim(),
          ),
          ["表达", "逻辑", "耐力", "照料星级："],
        );
        assert.equal(skills.querySelectorAll(".progressbar").length, 3);
        const stars = skills.querySelector(".pocket-status-stars");
        assert.equal(stars.children.length, game.pet.stats.max_care);
        assert.equal(
          [...stars.children].filter((star) => star.style.opacity !== "0.5")
            .length,
          game.pet.stats.current_care,
        );
        assert.match(
          skills.nextElementSibling.textContent,
          /进化时，若照料评分超过 1 星，足够高的技能会优先于照料评分。/,
        );
        statusTab.click();
        assert.ok(summary.closest(".tab").classList.contains("active"));

        try {
          currentWant.type = game.constants.WANT_TYPES.food;
          game.handlers.open_stats();
          const activeCare = game
            .getCurrentDisplay()
            .querySelector(".pocket-status-care");
          const activeWish = activeCare.querySelector(".pocket-status-wish");
          assert.equal(activeWish.disabled, false);
          assert.ok(
            activeWish.nextElementSibling.matches(".pocket-status-discipline"),
          );
        } finally {
          currentWant.type = previousWantType;
        }
      }
      if (open === "open_care_menu") {
        const [missionBoard, backyard, garden, animals] = scrollArea.children;
        assert.match(missionBoard.textContent.trim(), /^任务板/);
        assert.equal(backyard.textContent.trim(), "后院");
        assert.equal(garden.textContent.trim(), "花园");
        assert.equal(animals.textContent.trim(), "动物");
        assert.doesNotMatch(scrollArea.textContent, /抚摸|睡觉|管教|当前心愿/);
        missionBoard.click();
        await wait(0);
        assert.equal(
          game.getCurrentDisplay().firstElementChild.textContent.trim(),
          "任务板",
        );
      }
      if (open === "open_works_list") {
        await wait(0);
        assert.match(display.textContent, /工作按现实时间计时/);
      }
      game.closeAllDisplays();
    }
    let mounts = 0;
    const parentList = game.displayList([
      { name: "Parent", onclick: () => {}, _mount: () => mounts++ },
    ]);
    const childList = game.displayList([{ name: "Child", onclick: () => {} }]);
    childList.firstElementChild.click();
    assert.equal(game.getCurrentDisplay(), parentList);
    assert.equal(mounts, 2, "Returning to the parent menu remounts its items");
    assert.ok(parentList.scrollArea.matches(".menu-animation"));
    game.closeAllDisplays();
    const headerlessList = game.displayList(
      [{ name: "Headerless", onclick: () => {} }],
      false,
    );
    assert.equal(headerlessList.scrollArea, headerlessList);
    assert.equal(headerlessList.firstElementChild.textContent, "Headerless");
    game.closeAllDisplays();
    await game.handlers.open_activity_list();
    const activityPicker = game.getCurrentDisplay();
    activityPicker.querySelector("#list").click();
    const locationButtons = [
      ...game.getCurrentDisplay().querySelectorAll("button"),
    ].filter((button) => /^#\d+ /u.test(button.textContent.trim()));
    assert.deepEqual(
      locationButtons.map((button) => button.textContent.trim()),
      [
        "#1 家",
        "#2 百货中心",
        "#3 集市",
        "#4 游戏厅",
        "#5 故乡之旅",
        "#6 占卜师",
        "#7 公园",
        "#8 学校",
        "#9 医院",
        "#10 餐厅",
        "#11 打工",
        "#12 冥界入口",
        "#13 邮局",
      ],
    );
    for (const [number, name] of [
      [2, "百货中心"],
      [3, "集市"],
      [4, "游戏厅"],
    ]) {
      const locationButton = [
        ...game.getCurrentDisplay().querySelectorAll("button"),
      ].find((button) => button.textContent.trim() === `#${number} ${name}`);
      locationButton.click();
      assert.equal(
        activityPicker.querySelector("#activity-name").textContent,
        name,
      );
      if (number !== 4) activityPicker.querySelector("#list").click();
    }
    activityPicker.querySelector("#cancel").click();
    game.handlers.open_game_list();
    await wait(0);
    const buttons = [
      ...s.window.document.querySelectorAll(".screen-wrapper button"),
    ];
    assert.ok(buttons.length >= 11, "Local arcade games");
    const arcade = s.evaluate(`(() => {
      const routes = [];
      const originals = new Map();
      for (const key of Object.getOwnPropertyNames(Activities).filter(k=>k.endsWith("Game"))) {
        originals.set(key,Activities[key]);
        Activities[key]=()=>routes.push(key);
      }
      const popup = App.displayPopup;
      App.displayPopup=(text,delay,start)=>start?.();
      try {
        const list=App.getCurrentDisplay();
        list._listItems.filter(item=>item.onclick && !item._disable).forEach(item=>item.onclick());
      } finally {
        App.displayPopup=popup;
        for (const [key,fn] of originals) Activities[key]=fn;
      }
      return routes;
    })()`);
    arcadeRoutes = Array.from(arcade);
    assert.equal(
      new Set(arcade).size,
      11,
      "Every arcade entry opens its original local activity",
    );
    assert.ok(buttons.some((b) => b.textContent.includes("钓鱼冲刺")));
    const previousLifeStage = game.petDefinition.lifeStage;
    for (const stage of ["child", "adult"]) {
      game.closeAllDisplays();
      game.petDefinition.lifeStage = s.evaluate(
        `PetDefinition.LIFE_STAGE.${stage}`,
      );
      game.handlers.open_phone();
      await wait(0);
      const labels = Array.from(
        s.window.document.querySelectorAll(".phone-app > span"),
        (label) => label.textContent.trim(),
      );
      assert.deepEqual(
        labels,
        ["点外卖", "好友", "过生日", "社交动态", "度假", "送走宠物"],
        `Phone menu at the ${stage} life stage`,
      );
    }
    game.petDefinition.lifeStage = previousLifeStage;
    await verifyPhoneDetails(s);
    await verifyUnderworldShop(s);
    await verifyMenuTranslations(s);
    await verifyEvolutionBranch(s);
    game.closeAllDisplays();
    game.handlers.open_settings();
    const settingsMenu = game.getCurrentDisplay();
    const settingsButtons = Array.from(
      settingsMenu.querySelectorAll("button"),
      (button) => button.textContent.trim(),
    );
    assert.ok(!settingsButtons.includes("固定到功能标签"));
    assert.ok(settingsButtons.includes("返回游戏列表"));
    const footerToggle = [...settingsMenu.querySelectorAll("button")].find(
      (button) => button.textContent === "取消外部显示状态",
    );
    assert.ok(footerToggle);
    footerToggle.click();
    assert.equal(s.frame.pocketHost.isFooterVisible(), false);
    assert.equal(footerToggle.textContent, "在外部显示状态");
    assert.equal(game.getCurrentDisplay(), settingsMenu);
    footerToggle.click();
    assert.equal(s.frame.pocketHost.isFooterVisible(), true);
    assert.equal(footerToggle.textContent, "取消外部显示状态");
    assert.doesNotMatch(
      settingsButtons.join("\n"),
      /模组|输入代码|制作人员|为游戏评分|^版本\s*\d|^(?:mods|input code|credits|rate us!|version\s+\d)/im,
    );
    assert.ok(
      !settingsButtons.some((label) =>
        /^(玩法设置|gameplay settings)$/i.test(label),
      ),
      "Gameplay settings are hidden from the embedded pet menu",
    );
    assert.ok(settingsButtons.includes("进化规则"));
    assert.equal(
      settingsMenu.querySelector(".content-separator + .content-separator"),
      null,
    );
    const saveButton = settingsMenu
      .querySelector(".fa-floppy-disk")
      .closest("button");
    saveButton.click();
    await wait(0);
    assert.ok(saveButton.disabled);
    assert.equal(saveButton.textContent.trim(), "已保存!");
    const systemSettings = [...settingsMenu.querySelectorAll("button")].find(
      (button) => button.textContent.trim() === "系统设置",
    );
    assert.ok(systemSettings);
    systemSettings.click();
    await wait(0);
    const systemMenu = game.getCurrentDisplay();
    const systemOptions = [
      ...systemMenu.querySelectorAll("button:not(.back-btn)"),
    ];
    assert.deepEqual(
      systemOptions.map((button) => button.textContent.split("：")[0].trim()),
      ["音效", "背景音乐", "经典菜单", "点击特效"],
    );
    systemMenu.querySelector(".back-btn").click();
    const changeTheme = [
      ...game.getCurrentDisplay().querySelectorAll("button"),
    ].find((button) => button.textContent.trim() === "更换主题");
    changeTheme.click();
    await wait(0);
    const themeMenu = game.getCurrentDisplay();
    const themeOptions = [
      ...themeMenu.querySelectorAll("button:not(.back-btn)"),
    ];
    assert.deepEqual(
      themeOptions.map((button) => button.textContent.trim()),
      [
        "默认",
        "帕尔迪斯",
        "夕阳",
        "尤尼",
        "薰衣草色",
        "粉红色",
        "蔚蓝色",
        "灰色",
        "红色",
        "蓝色",
        "绿色",
        "紫色",
        "黑色",
        "板岩蓝",
      ],
    );
    const previousTheme = game.settings.theme;
    themeOptions
      .find((button) => button.textContent.trim() === "蔚蓝色")
      .click();
    assert.equal(game.settings.theme, "color azure");
    assert.ok(s.window.document.body.matches(".theme-color.azure"));
    game.settings.theme = previousTheme;
    game.applySettings();
    themeMenu.querySelector(".back-btn").click();
    const back = [
      ...s.window.document.querySelectorAll(".screen-wrapper button"),
    ].find((b) => b.textContent.includes("返回游戏列表"));
    assert.ok(back);
    back.click();
    assert.equal(s.exits, 1);
    game.closeAllDisplays();
    const hunger = (game.pet.stats.current_hunger = 15);
    game.pet.feed(game.definitions.food.bread.sprite, 12, "food", true);
    assert.ok(game.pet.stats.current_hunger > hunger);
    s.frame.pocketGame.save();
    assert.ok(s.writes);
    assert.equal(s.data.pet.name, "小安");
    assert.equal(s.data.user_name, "小雨Mi2");
    saved = structuredClone(s.data);
    assert.ok(saved.missions && saved.records && saved.plants && saved.animals);
  });
  const refreshTime = Date.now() + 3600000;
  const localMission = { type: "cook", counter: 1, targetCount: 3, pts: 25 };
  const onlineMissions = ["online_interact", "visit_online_hub"].map(
    (type) => ({
      type,
      counter: 0,
      targetCount: 1,
      pts: 25,
    }),
  );
  const pendingSchool = {
    type: "earn_school_points",
    counter: 1,
    targetCount: 3,
    pts: 25,
  };
  for (const current of [
    [...onlineMissions, localMission, pendingSchool],
    onlineMissions,
  ]) {
    const data = {
      ...saved,
      pet: { ...saved.pet, sprite: adultSprite },
      ingame_events_history: { ch_unl_384: true },
      missions: { current, currentStep: 2, currentPts: 100, refreshTime },
    };
    await session({ media: true, data }, async (s) => {
      const missions = s.data.missions;
      assert.equal(missions.currentStep, 2);
      assert.equal(missions.currentPts, 100);
      assert.equal(missions.refreshTime, refreshTime);
      const types = s.evaluate("Missions.TYPES");
      assert.ok(
        missions.current.every(({ type }) => Object.hasOwn(types, type)),
      );
      assert.ok(
        missions.current.every(({ type }) => type !== pendingSchool.type),
      );
      if (current.includes(localMission)) {
        assert.equal(missions.current.length, 2);
        assert.deepEqual(
          missions.current.find(({ type }) => type === localMission.type),
          localMission,
        );
        const game = s.evaluate("App");
        game.closeAllDisplays();
        game.handlers.open_stats_menu();
        await wait(0);
        const stats = game.getCurrentDisplay();
        const collectionButton = [...stats.querySelectorAll("button")].find(
          (button) => button.textContent.trim() === "图鉴",
        );
        assert.ok(collectionButton);
        collectionButton.click();
        const collection = game.getCurrentDisplay();
        assert.match(
          collection.querySelector(".back-btn").textContent,
          /\(2\/384\)/u,
        );
        const cells = [...collection.querySelectorAll(".collection__char")];
        const sprites = cells.map((cell) =>
          cell.firstElementChild.getAttribute("src"),
        );
        const unlocked = [
          adultSprite,
          "resources/img/character/chara_384b.png",
        ];
        const allSprites = Array.from(s.evaluate("ALL_PLAYABLE_CHARACTERS"));
        assert.deepEqual(sprites, [
          ...unlocked,
          ...allSprites.filter((sprite) => !unlocked.includes(sprite)),
        ]);
        assert.ok(
          cells.every(
            (cell, index) =>
              cell.classList.contains("locked") === index >= unlocked.length,
          ),
        );
        for (const [index, sprite] of unlocked.entries()) {
          const image =
            cells[index].firstElementChild.shadowRoot?.querySelector("img");
          assert.ok(image, `Missing rendered image for ${sprite}`);
          assert.equal(image.getAttribute("src"), sprite);
          assert.equal(image.width, 32);
          assert.equal(image.height, 32);
          assert.equal(image.style.objectFit, "none");
        }
        game.closeAllDisplays();
        await verifyUnavailableCamera(s);
        await verifyStageMissions(s);
        await verifyObsoletePrompts(s);
      } else {
        assert.equal(missions.current.length, 8);
      }
    });
  }
  for (const activity of arcadeRoutes) {
    await session({ media: true, data: saved }, async (s) => {
      const game = s.evaluate("App");
      game.closeAllDisplays();
      game.petDefinition.lifeStage = s.evaluate(
        "PetDefinition.LIFE_STAGE.adult",
      );
      let problem;
      Promise.resolve(s.evaluate("Activities")[activity]()).catch((error) => {
        problem = error;
      });
      await wait(25);
      if (problem) throw Error(activity + ": " + problem.stack);
      assert.ok(
        game.disableGameplayControls || game.getCurrentDisplay(),
        activity,
      );
    });
  }
  saved.last_time -= 30 * 60 * 1000;
  await session({ media: true, data: saved }, async (s) => {
    const game = s.evaluate("App");
    assert.equal(game.petDefinition.name, "小安");
    assert.equal(game.userName, "小雨Mi2");
    assert.equal(game.awayTime, "30 minutes");
    const welcome = game.getCurrentDisplay();
    const message = welcome.querySelector(".surface-stylized");
    assert.equal(message.querySelectorAll("br").length, 1);
    assert.equal(
      message.textContent.trim(),
      "欢迎回来！小安 在你离开的 30 分钟里很想你。",
    );
    assert.equal(
      welcome.querySelector(".buttons-container button").textContent,
      "好",
    );
    // All needs exhausted advances the original sickness/death counter.
    // This fixture holds animation frames, which normally mark the main pet.
    game.pet.isMainPet = true;
    Object.assign(game.pet.stats, {
      is_egg: false,
      is_ghost: false,
      is_sleeping: false,
      current_death_tick: 0,
      current_health: 0,
      current_cleanliness: 0,
      current_hunger: 0,
      current_fun: 0,
    });
    game.pet.statsManager(true, 12);
    assert.equal(game.pet.stats.is_dead, true);
    s.frame.pocketGame.save();
    assert.ok(s.data.last_time > saved.last_time);
  });
  await verifyLocalizedNames();
  await verifyLanguages();
  console.log(
    "Pocket Companion: offline package and care handoff, arcade, six interface languages, Chinese posts, removed online features, and save recovery passed.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
