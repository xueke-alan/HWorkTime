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
const base = "https://unit.invalid/game/";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const locales = Object.fromEntries(
  ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].map((id) => [id, {}]),
);
vm.runInNewContext(
  fs.readFileSync(path.join(site, "assets/js/locales/pocket-pet.js"), "utf8"),
  { WorkTimeApp: { data: { locales } } },
);
function local(url) {
  assert.ok(url.startsWith(base), "Unexpected request: " + url);
  return decodeURIComponent(url.slice(base.length));
}
class LocalScripts extends ResourceLoader {
  fetch(url) {
    const name = local(url);
    if (name.endsWith(".css")) {
      require("postcss").parse(read(name)); // jsdom lacks CSS nesting support.
      return Promise.resolve(Buffer.alloc(0));
    }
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
  },
  run,
) {
  let failure,
    writes = 0,
    exits = 0;
  const requested = [];
  const external = [];
  const requestPath = (url) => {
    const absolute = new URL(url, base).href;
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
      return structuredClone(data);
    },
    write(next) {
      data = JSON.parse(JSON.stringify(next));
      writes++;
    },
    exit() {
      exits++;
    },
    folderState: () => ({ supported: true, status: "available" }),
    importZip: async () => true,
  };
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
    host.openMedia = () => {
      verifyLoading();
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
          return Promise.resolve(
            Buffer.from(read(url.slice(directBase.length))),
          );
        }
      })()
    : new LocalScripts();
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
            if (!/^(data:|blob:)/.test(value)) requestPath(value);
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
    const unavailable = failedFile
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
    const wantsGame = (media || bundled) && !failedFile;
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
      frame,
      get data() {
        return data;
      },
      get writes() {
        return writes;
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
  const chosenName = "团团 Sky <b>&amp;";
  let saved;
  await session(
    { media: true, clock: { now }, data: { user_name: "小雨" } },
    async (s) => {
      const game = s.evaluate("App");
      const generated = game.petDefinition.name;
      assert.ok(game.pet.stats.is_egg);
      game.handlers.show_set_pet_name_dialog();
      const prompt = game.getCurrentDisplay();
      const input = prompt.querySelector("input");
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
      game.pet.handleEgg();
      game.pet.hatchTime = now - 1;
      game.pet.handleEgg();
      assert.equal(game.pet.stats.is_egg, false);
      s.frame.pocketGame.save();
      saved = structuredClone(s.data);
    },
  );
  await session(
    { media: true, clock: { now: now + 7 * 60_000 }, data: saved },
    async (s) => {
      const game = s.evaluate("App");
      assert.equal(game.petDefinition.name, chosenName);
      assert.equal(game.pet.stats.is_egg, false);
      const message = game
        .getCurrentDisplay()
        .querySelector(".surface-stylized");
      const name = message.querySelector("b");
      assert.equal(name.textContent, chosenName);
      assert.ok(name.classList.contains("text-transform-none"));
      assert.equal(
        message.textContent.trim(),
        `欢迎回来！${chosenName}想你啦！离开 7 分钟`,
      );
    },
  );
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

  const username = await openStatsItem("档案");
  submit(username, "小雨");
  assert.equal(game.userName, "小雨");
  assert.equal(username.isConnected, false);

  game.closeAllDisplays();
  game.handlers.show_set_username_dialog();
  const retry = game.getCurrentDisplay();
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
  assert.equal(petName.querySelector("input").value, game.petDefinition.name);
  submit(petName, "小安");
  assert.equal(game.petDefinition.name, "小安");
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
    [minigame, true, "游戏中心"],
    [playdate, 0, "Bread"],
    [playdate, 1, "好友"],
  ]) {
    Object.assign(want, { type, item: key });
    game.handlers.open_care_menu();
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
  try {
    for (const [health, result, advice] of [
      [1, "非常健康！", []],
      [0.6, "身体健康！", []],
      [0.4, "生病了！", ["去市场买点药……", "买到后马上喝下去！"]],
      [0.1, "病得很重！", ["去市场买点药……", "买到后马上喝下去！"]],
    ]) {
      game.pet.stats.current_health = game.pet.stats.max_health * health;
      let completed = false;
      evaluate("Activities").goToClinic(() => {
        completed = true;
      });
      await wait(0);
      assert.equal(completed, true);
      const bubbles = [...window.document.querySelectorAll(".message-bubble")];
      assert.deepEqual(
        bubbles.map((bubble) => bubble.textContent),
        ["你好！", "让我检查一下……", "检查结果是……", result, ...advice],
      );
      assert.ok(
        bubbles.every((bubble) => bubble.querySelector(".message-bubble_icon")),
      );
      for (const bubble of bubbles) bubble.parentElement.remove();
    }
  } finally {
    restoreTimeline();
    game.fadeScreen = fadeScreen;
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
      `本次刮中 ${matches} 格，共 3 格。`,
    );
    assert.deepEqual(
      [...popup().querySelectorAll("b")].map((count) => count.textContent),
      [String(matches), "3"],
    );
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
  assert.match(confirmText(), /Bread 将担任摊位店员，工作 .*，报酬为 .*。/su);
  game.closeAllDisplays();

  game.handlers.open_rabbitholes_list();
  await click(/去看电影/u);
  await click(/一个人|独自一人/u);
  assert.match(confirmText(), /确定要去看电影吗？Bread 将外出约 .*分钟。/u);
  game.closeAllDisplays();

  missions.currentPts = 1000;
  missions.openRewardsMenu();
  await click(/普通宝箱/u);
  assert.match(confirmText(), /要打开普通宝箱吗？需要消耗\s*75\s*任务积分。/u);
  assert.ok(game.getCurrentDisplay().querySelector(".surface-stylized i"));
  game.closeAllDisplays();

  game.handlers.open_underworld_menu();
  await click(/进入地下城/u);
  assert.match(
    confirmText(),
    /你还没有地下城门票。.*可到商店购买，所需货币为：.*怪奇糖果/su,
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

async function verifyGardenTranslations(s, language) {
  const game = s.evaluate("App");
  const { AGE } = s.evaluate("Plant");
  const display = () => game.getCurrentDisplay();
  const text = () => display().textContent.trim();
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
  const openMenu = async () => {
    game.closeAllDisplays();
    game.getGameplayControlsState().onclick();
    await wait(0);
  };
  const traditional = [
    /種子.*市場/su,
    /種子.*\(×1\)/su,
    /1 小時 1 分鐘/u,
    /確定移除.*已枯萎.*嗎？/su,
    /確定清理所有枯萎的植物嗎？/u,
  ];
  const [noSeed, seedCount, growthTime, removeOne, removeAll] = {
    "zh-CN": [
      /种子.*市场/su,
      /种子.*\(×1\)/su,
      /1 小时 1 分钟/u,
      /确定移除.*已枯萎.*吗？/su,
      /确定清理所有枯萎的植物吗？/u,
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
      /시든 식물을 모두 제거할까요\?/u,
    ],
  }[language];

  game.closeAllDisplays();
  game.pet.inventory.seeds = {};
  game.pet.inventory.harvests = {};
  s.evaluate("Activities.goToInnerGarden()");
  await openMenu();
  await choose("plant");
  assert.match(text(), noSeed, language);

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
      accept.click();
      await wait(0);
      const popup = document.querySelector(".screen-wrapper .popup");
      assert.equal(popup.textContent.trim(), shortfall, language);
      assert.equal(game.pet.stats.gold, 0);
      assert.equal(game.pet.inventory[category][item], undefined);
      popup.close();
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
  } finally {
    game.isSalesDay = originalSalesDay;
    game.getOutOfStockCounter = originalStock;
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
  await wait(0);
  const job = [...display().querySelectorAll("small")].find(
    (label) =>
      label.querySelector("b")?.textContent === game.translateText("Logic"),
  );
  assert.ok(job, language);
  assert.equal(job.textContent.includes("Requires high"), !localized);

  game.closeAllDisplays();
  game.handlers.open_rabbitholes_list();
  await wait(0);
  const travel = [...display().querySelectorAll(".list-text i")].find(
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
    await wait(0);
    const appearance = [...display().querySelectorAll("button")].find(
      (button) =>
        button.textContent
          .trim()
          .startsWith(game.translateText("change character")),
    );
    assert.ok(appearance, language);
    appearance.click();
    await wait(0);
    const warning = display().querySelector(".list-text .blink");
    assert.ok(warning, language);
    assert.equal(
      warning.textContent.includes("backup your save file"),
      !localized,
    );
    assert.ok(display().querySelector('div[style="color: red;"] > b'));
  } finally {
    game.petDefinition.spriteSkin = skin;
    game.closeAllDisplays();
  }

  const originalWait = s.evaluate("TimelineDirector.wait");
  try {
    s.evaluate("TimelineDirector").wait = async () => {};
    await s.evaluate(
      'Activities.ghost_befriendingGame(new PetDefinition({name: "Tomato"}))',
    );
    await wait(0);
    const prompt = document.querySelector(".message-bubble small");
    assert.equal(
      prompt.querySelector('[translate="no"]').textContent,
      "Tomato",
    );
    assert.equal(
      prompt.textContent.trim().replace(/\s+/gu, " "),
      "Tomato " + game.translateText("is..."),
    );
  } finally {
    s.evaluate("TimelineDirector").wait = originalWait;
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
  const reader = s.evaluate('new PetDefinition({ name: "Bread" })');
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
      checkPost(entry[0], reader.name);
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
  const friend = s.evaluate('new PetDefinition({ name: "Garden" })');
  const originalFriends = game.petDefinition.friends;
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
    await open("open_phone");
    const friendsMenu = [
      ...game.getCurrentDisplay().querySelectorAll(".phone-app span"),
    ].find(
      (label) => label.textContent.trim() === game.translateText("friends"),
    );
    assert.ok(friendsMenu, `${language} missing phone friends menu`);
    friendsMenu.parentElement.querySelector("button").click();
    await wait(0);
    button(friend.name).click();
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
      assert.equal(quote, game.translateText(source), `${language} ${source}`);
      assert.equal(quote === source, language === "en");
      assert.equal(
        dialog.querySelector('small[translate="no"]').textContent,
        friend.name,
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
  const friend = s.evaluate('new PetDefinition({ name: "Garden" })');
  friend.lifeStage = s.evaluate("PetDefinition.LIFE_STAGE.adult");
  const originalFriends = player.friends;
  const originalTrait = player.hasTrait;
  const originalSceneSetter = game.setScene;
  const originalScript = petPrototype.triggerScriptedState;
  const originalThought = petPrototype.showThought;
  const originalRandom = Math.random;
  const originalTimeout = s.window.setTimeout;
  const stats = ["current_fun", "current_cleanliness", "current_health"];
  const originalStats = stats.map((key) => player.stats[key]);
  const fields = ["x", "targetX", "inverted"];
  const originalPosition = fields.map((key) => game.pet[key]);
  const scenes = [];
  const popup = () => document.querySelector(".screen-wrapper .popup");
  const localized = language !== "en";

  const openFriend = async () => {
    await open("open_friends_list");
    button(friend.name).click();
    await wait(0);
  };
  const dateDialog = () =>
    game.getCurrentDisplay().querySelector(".surface-stylized");
  const checkDialog = (content, names, untranslatedText) => {
    assert.equal(
      content.textContent.includes(untranslatedText),
      !localized,
      language,
    );
    if (localized) {
      assert.deepEqual(
        [...content.querySelectorAll('span[translate="no"]')].map(
          (name) => name.textContent,
        ),
        names,
      );
    }
  };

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
    button(game.translateText("Friend profile")).click();
    await wait(0);
    assert.equal(
      dateDialog().querySelector('.ellipsis[translate="no"]').textContent,
      friend.name,
    );

    for (const amount of [59, 60]) {
      friend.stats.player_friendship = amount;
      await openFriend();
      button(game.translateText("go on date")).click();
      await wait(0);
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
    const outcomes = [
      [
        0,
        0,
        `Oh no! ${player.name} and ${friend.name} didn't really hit it off!`,
      ],
      [0, 0.9, `${friend.name} didn't quite connect with ${player.name}!`],
      [100, 0, `${player.name} didn't quite connect with ${friend.name}!`],
      [100, 0.2, null],
    ];
    for (const [value, random, failure] of outcomes) {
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
        const text = popup().textContent.trim();
        assert.equal(text, game.translateText(failure), language);
        assert.equal(text === failure, !localized);
        assert.equal(
          text.includes(player.name) && text.includes(friend.name),
          true,
        );
        popup().close();
        assert.ok(failed);
        assert.equal(player.stats.current_fun, value - 35);
      } else {
        checkDialog(
          dateDialog(),
          [player.name, friend.name, friend.name],
          "had a wonderful time together",
        );
        button(game.translateText("propose")).click();
        await wait(0);
        checkDialog(
          dateDialog(),
          [player.name, friend.name],
          "Confirm the wedding",
        );
        assert.ok(dateDialog().querySelector("c-sprite"));
        button(game.translateText("cancel")).click();
        assert.equal(failed, false);
        assert.equal(player.stats.current_fun, value + 40);
      }
      assert.deepEqual(scenes.splice(0), [game.scene.home]);
    }
  } finally {
    game.closeAllDisplays();
    player.friends = originalFriends;
    player.hasTrait = originalTrait;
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

  await open("open_works_list");
  const workNote =
    "Work progresses in real time. You can close the game while your pet is at work and come back later.";
  assert.ok(
    game.getCurrentDisplay().textContent.includes(game.translateText(workNote)),
  );
  assert.equal(game.translateText(workNote) === workNote, english);

  const inventory = game.pet.inventory.misc;
  const ticket = "underworld tickets";
  const amount = inventory[ticket];
  inventory[ticket] = 0;
  try {
    await open("open_underworld_menu");
    button(game.translateText("Enter Underworld")).click();
    await wait(0);
    const confirmation = game
      .getCurrentDisplay()
      .querySelector(".surface-stylized");
    assert.equal(confirmation.querySelectorAll("c-sprite").length, 2);
    assert.equal(
      confirmation.textContent.includes("purchase some from the shop"),
      english,
    );
    const currency = game.constants.UNDERWORLD_TREAT_CURRENCY;
    assert.ok(confirmation.textContent.includes(game.translateText(currency)));
    assert.equal(inventory[ticket], 0);
    button(game.translateText("close")).click();
  } finally {
    if (amount === undefined) delete inventory[ticket];
    else inventory[ticket] = amount;
    game.closeAllDisplays();
  }
}

async function verifyEggFlow(s, language, open, button) {
  const game = s.evaluate("App");
  const activities = s.evaluate("Activities");
  const Pet = s.evaluate("Pet");
  const moment = s.evaluate("moment");
  const { document, Math } = s.window;
  const originalPet = game.pet;
  const parent = game.petDefinition;
  const originalBirthday = parent.birthday;
  const originalCare = originalPet.stats.current_care;
  const originalRandom = Math.random;
  const originalScene = game.currentScene;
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
  const localize = (text) => game.translateText(text);
  const localized = language !== "en";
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
    await open("open_phone");
    const moveOutApp = [
      ...game.getCurrentDisplay().querySelectorAll(".phone-app span"),
    ].find((entry) => entry.textContent.trim() === localize("move out"));
    assert.ok(moveOutApp, `${language} missing move-out option`);
    moveOutApp.parentElement.querySelector("button").click();
    await wait(0);
    const notice = game.getCurrentDisplay().querySelector(".surface-stylized");
    assert.ok(notice.querySelector(".persona-avatar c-sprite"));
    assert.ok(notice.textContent.includes(parent.name));
    assert.equal(notice.textContent.includes("fresh new egg"), !localized);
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
        const letter = game.getCurrentDisplay();
        const text = letter.querySelector("span").textContent;
        assert.equal(text.includes(phrase), !localized);
        assert.ok(text.includes(parent.name));
        assert.equal(
          letter.querySelector("footer").textContent,
          localize("The Collective"),
        );
        assert.equal(replaceRequests.length, earlier);
        button(localize("Ok")).click();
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
    await open("show_set_pet_name_dialog");
    const naming = game.getCurrentDisplay();
    assert.ok(naming.textContent.includes(localize("Name your new egg:")));
    assert.ok(naming.querySelector("c-sprite"));
    const input = naming.querySelector("input");
    assert.equal(input.value, generatedName);
    const chosenName = "Sky  <3 ◆";
    input.value = chosenName;
    button(localize("set")).click();
    await wait(0);
    const popup = () => document.querySelector(".screen-wrapper .popup");
    assert.equal(
      popup().querySelector('span[translate="no"]').textContent,
      localize('Name set to "◆"').replace("◆", chosenName),
    );
    assert.equal(egg.name, chosenName);
    popup().close();

    for (const [random, delay] of [
      [0, 15000],
      [0.999999, 30000],
    ]) {
      egg.stats.is_egg = true;
      Math.random = () => random;
      game.pet.handleEgg();
      Math.random = originalRandom;
      assert.equal(game.pet.hatchTime - game.pet.eggStartTime, delay);
      game.getGameplayControlsState().onclick();
      await wait(0);
      assert.equal(
        popup().textContent.trim(),
        localize("Wait for your egg to hatch"),
      );
      popup().close();
      game.pet.hatchTime = s.window.Date.now() - 1;
      game.pet.handleEgg();
      assert.equal(egg.stats.is_egg, false);
      assert.equal(game.pet.eggObject, null);
      assert.equal(egg.name, chosenName);
    }
  } finally {
    restoreTimeline();
    game.closeAllDisplays();
    if (game.pet !== originalPet) game.pet.removeObject();
    game.pet = originalPet;
    game.petDefinition = parent;
    parent.birthday = originalBirthday;
    originalPet.stats.current_care = originalCare;
    game.currentScene = originalScene;
    Object.assign(game, appMethods);
    activities.enterDialog = originalDialog;
    Math.random = originalRandom;
    game.toggleGameplayControls(true);
  }
}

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
      "我读了一本书。",
      "光从窗户上反射回来。",
      "你说得对。",
      "我想订一个房间。",
      "马上",
    ],
    "zh-TW": [
      "我",
      "龍",
      "我讀了一本書。",
      "光從窗戶上反射回來。",
      "你說得對。",
      "我想訂一個房間。",
      "馬上",
    ],
    "zh-HK": [
      "我",
      "龍",
      "我讀了一本書。",
      "光從窗户上反射回來。",
      "你説得對。",
      "我想訂一個房間。",
      "馬上",
    ],
    ja: [
      "私",
      "ドラゴン",
      "私は本を一冊読んだ。",
      "窓に光が反射した。",
      "あなたの言うとおりだった。",
      "私は部屋を予約したい。",
      "すぐに",
    ],
    ko: [
      "나",
      "용",
      "나는 책을 한 권 읽었어.",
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
  const generatedLines = [
    "the light reflected from the window.",
    "you were right.",
    "i want to book a room.",
  ];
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
    await choose(friend.name);
    const letter = document.querySelector(".screen-wrapper .letter");
    for (const [index, word] of letterWords.entries()) {
      const options = [...letter.querySelectorAll(".word-option")];
      assert.deepEqual(options.map(raw), [word, "light"]);
      assert.deepEqual(
        hints(options[0]),
        index === 0 && copy[0] ? [`(${copy[0]})`] : [],
      );
      assert.deepEqual(hints(options[1]), []);
      assert.equal(letter.querySelector("#send").disabled, index < 3);
      options[0].click();
      await wait(0);
      assert.equal(
        raw(letter.querySelector("#text")),
        " " + letterWords.slice(0, index + 1).join(" ") + ".",
      );
    }
    assert.deepEqual(
      wordRequests,
      ["", ...letterWords].map((word) => [word, 6]),
    );
    assert.equal(meaning(letter.querySelector("#text")), copy[2]);
    letter.querySelector("#send").click();
    await wait(0);
    await choose(game.translateText("Yes"));
    assert.equal(scoredLetters.length, 1);
    assert.equal(scoredLetters[0].text, " i read a book");
    assert.equal(
      friend.stats.player_sent_letter.rating,
      scoredLetters[0].rating,
    );

    game.closeAllDisplays();
    await s.evaluate("Activities.goToPostOffice()");
    await wait(0);
    await choose(game.translateText("Send letter"));
    await choose(friend.name);
    const cooldown = document.querySelector(".screen-wrapper .popup");
    assert.ok(cooldown.querySelector(".persona-avatar c-sprite"));
    assert.match(cooldown.textContent, /Garden/u);
    assert.equal(
      cooldown.textContent.includes("too recently"),
      language === "en",
    );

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
      copy[3] &&
        reply.answer
          .split("\n")
          .map((line) => {
            const index = generatedLines.indexOf(line);
            return index === -1 ? line : copy[3 + index];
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
    assert.equal(meaning(answer), copy[6] && `Garden zintok ${copy[6]}.`);

    game.renderStoryText(answer, "Garden read a book.", options);
    assert.equal(raw(answer), "Garden read a book.");
    if (copy[0]) assert.match(meaning(answer), /^Garden/u);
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
    await session({ media: true, language, online: true }, async (s) => {
      const { document } = s.window;
      const game = s.evaluate("App");
      game.pet.stats.is_egg = false;
      game.petDefinition.lifeStage = s.evaluate(
        "PetDefinition.LIFE_STAGE.adult",
      );
      game.petDefinition.name = "Bread";
      const display = () => game.getCurrentDisplay();
      const normalize = (text) => text.trim().replace(/\s+/g, " ");
      const button = (label) => {
        const match = [...display().querySelectorAll("button")].find(
          (element) => normalize(element.textContent) === label,
        );
        assert.ok(match, language + " missing " + label);
        return match;
      };
      const open = async (name) => {
        game.closeAllDisplays();
        game.handlers[name]();
        await wait(0);
      };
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
          /在你的后院安家啦/u,
          /起个名字吧/u,
          /已取名为「Pocket Friend」/u,
        ],
        "zh-TW": [
          /在你的後院安家啦/u,
          /起個名字吧/u,
          /已取名為「Pocket Friend」/u,
        ],
        "zh-HK": [
          /在你的後院安家啦/u,
          /起個名字吧/u,
          /已取名為「Pocket Friend」/u,
        ],
        en: [
          /has chosen your backyard/u,
          /Choose a name for/u,
          /Name set to Pocket Friend!/u,
        ],
        ja: [
          /裏庭にやってきました/u,
          /名前をつけてください/u,
          /名前を「Pocket Friend」にしました/u,
        ],
        ko: [
          /뒷마당에 자리를 잡았어요/u,
          /이름을 지어 주세요/u,
          /이름을 ‘Pocket Friend’\(으\)로 정했어요/u,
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
      assert.equal(input.value, animal.name);
      input.value = "Pocket Friend";
      prompt.querySelector(".buttons-container button").click();
      await wait(0);
      assert.equal(animal.name, input.value);
      assert.match(
        document.querySelector(".screen-wrapper .popup").textContent,
        confirmationText,
        language,
      );

      const traditionalBackyardCopy = [
        /食物已經放好啦.*過幾個小時/su,
        /食物已經被吃完了.*沒有留下/su,
        /確定把 Pocket Friend 放歸野外/u,
        /以下動物因為沒得到照顧.*Pocket Friend.*開心值降到零/su,
      ];
      const [foodPlaced, visitorLeft, releaseQuestion, animalLeft] = {
        "zh-CN": [
          /食物已经放好啦.*过几个小时/su,
          /食物已经被吃完了.*没有留下/su,
          /确定把 Pocket Friend 放归野外/u,
          /以下动物因为没得到照顾.*Pocket Friend.*开心值降到零/su,
        ],
        "zh-TW": traditionalBackyardCopy,
        "zh-HK": traditionalBackyardCopy,
        en: [
          /The food has been placed.*Check back in a few hours/su,
          /food you placed out.*chose not to stay/su,
          /release Pocket Friend back into the wild/u,
          /these animals left.*Pocket Friend.*When animals lose all happiness/su,
        ],
        ja: [
          /エサを置きました.*数時間後に/su,
          /エサがなくなりました.*帰ってしまいました/su,
          /Pocket Friendを野生に帰しますか/u,
          /次の動物たちがいなくなりました.*Pocket Friend.*ごきげん度がゼロ/su,
        ],
        ko: [
          /먹이를 놓았어요.*몇 시간 뒤에/su,
          /먹이가 없어졌어요.*머무르지 않았지만/su,
          /‘Pocket Friend’ 친구를 자연으로 돌려보낼까요/u,
          /다음 동물들이 떠났어요.*Pocket Friend.*행복도가 0/su,
        ],
      }[language];
      const choose = async (label) => {
        button(game.translateText(label)).click();
        await wait(0);
      };
      game.closeAllDisplays();
      game.getGameplayControlsState().onclick();
      await wait(0);
      await choose("Animals");
      await choose(animal.name);
      await choose("Release");
      assert.match(display().textContent, releaseQuestion, language);
      await choose("no");
      game.closeAllDisplays();
      game.getGameplayControlsState().onclick();
      await wait(0);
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
      document.querySelector("#garden-screen").remove();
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
      await verifyRestaurantTranslations(s, language);
      await verifyStoryText(s, language);
      await verifyLocalizedReviewFollowups(s, language);
      await verifyEggFlow(s, language, open, button);
      await verifyCatalogLabels(s, language, open, button);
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
  for (const file of ["index.html", "boot.js", "embedded.css", "media.json"]) {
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

  await openPhoneApp("好友");
  button(friend.name).click();
  await wait(0);
  assert.ok(button("好友资料"));
  assert.ok(button("送礼物"));
  button("一起玩").click();
  await wait(0);
  assert.match(message(), /去哪里玩？.*好友家.*自己家.*商场.*海滩/u);

  await openPhoneApp("社交动态");
  button("发消息").click();
  await wait(0);
  button(friend.name).click();
  await wait(0);
  assert.equal(
    display().querySelector("textarea").placeholder,
    `给 ${friend.name} 写条消息`,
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
  assert.match(message(), /要送 小安 去海边度假吗？.*费用为 250 金币。/u);
  assert.ok(button("开始度假（250 金币）"));

  await openPhoneApp("送走宠物");
  assert.match(
    message(),
    /要把这只宠物送回它的家乡星球吗？.*小安.*你会收到一颗新的宠物蛋。/u,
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
    assert.match(card.textContent, /地下城门票/u);
    assert.match(card.textContent, new RegExp(`\\(x${amount}\\)`, "iu"));
    assert.match(card.textContent, /x50/iu);
    game.closeAllDisplays();
  }
  if (previousAmount === undefined) delete inventory[ticketKey];
  else inventory[ticketKey] = previousAmount;
}

async function verifySaveFiles(s) {
  const { window } = s;
  const game = s.evaluate("App");
  game.closeAllDisplays();
  game.handlers.open_settings();
  await wait(0);
  const settings = game.getCurrentDisplay();
  const saveManagement = [...settings.querySelectorAll("button")].find(
    (button) => button.textContent.trim() === "存档管理",
  );
  assert.ok(saveManagement);
  saveManagement.click();
  await wait(0);
  const menu = game.getCurrentDisplay();
  const input = menu.querySelector("input[type=file]");
  const exportButton = menu.querySelector(".fa-upload").closest("button");
  assert.ok(input);
  assert.equal(menu.querySelector(".fa-copy"), null);
  assert.equal(menu.querySelectorAll("button:not(.back-btn)").length, 2);

  let exportedBlob;
  window.URL.createObjectURL = (blob) => {
    exportedBlob = blob;
    return "blob:local-save";
  };
  window.URL.revokeObjectURL = () => {};
  let filename;
  window.HTMLAnchorElement.prototype.click = function () {
    filename = this.download;
  };
  exportButton.click();
  await wait(0);
  assert.match(filename, /\.tws$/u);
  assert.ok(exportedBlob.size > 0);

  const file = new window.File([exportedBlob], filename);
  Object.defineProperty(input, "files", { value: [file] });
  input.dispatchEvent(new window.Event("change"));
  for (
    let attempt = 0;
    attempt < 10 && !game.getCurrentDisplay()?.matches(".confirm");
    attempt++
  ) {
    await wait(10);
  }
  const importPrompt = game.getCurrentDisplay();
  assert.ok(importPrompt.matches(".confirm"));
  assert.match(importPrompt.textContent, /小安/u);
  assert.ok(importPrompt.querySelector(".back-btn"));
  game.closeAllDisplays();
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
    button.textContent.includes("在学校获得分数"),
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
      /距离下次生长：.*已缺水.*距离枯萎：/su,
    ],
    [() => game.handlers.open_decoration_overlay_list(), /绿叶.*切换/su],
  ]) {
    game.closeAllDisplays();
    open();
    await wait(0);
    assert.match(game.getCurrentDisplay().textContent, expected);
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
  closeTo(beforePickup.pet.stats.current_hunger, 80.2);
  const afterPickup = await model.restore(daycare, pickup);
  assert.equal(afterPickup.pet.stats.is_at_parents, false);
  closeTo(afterPickup.pet.stats.current_hunger, 79.7);
  closeTo(afterPickup.pet.stats.current_fun, 59.4);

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
    homePosition = [game.scene.home.petY, game.scene.home.shadowOffset];
    assert.equal(document.querySelector(menuSelector), null);
    document.querySelector("[data-open-main-menu]").click();
    await wait(0);
    game
      .getCurrentDisplay()
      .querySelector('[data-pocket-action="settings"]')
      .click();
    await wait(0);
    await clickOption(game, "系统设置");
    await clickOption(game, "经典菜单");
    classicItems(document);
    assert.equal(game.scene.home.petY, "90%");
    game.closeAllDisplays();

    Object.assign(s.window, { innerWidth: 358, innerHeight: 312 });
    s.window.dispatchEvent(new s.window.Event("resize"));
    assert.equal(
      Number(document.documentElement.style.getPropertyValue("--screen-scale")),
      312 / 192,
    );
    await s.frame.pocketGame.save();
    saved = s.data;
    assert.equal(saved.settings.classicMainMenuUI, true);
  });
  await session({ media: true, direct: true, data: saved }, async (s) => {
    const { document } = s.window;
    verifyTopRow(document.querySelector("#embedded-style").textContent);
    const game = s.evaluate("App");
    game.closeAllDisplays();
    game.toggleGameplayControls(true);
    classicItems(document).at(-1).click();
    await wait(0);
    await clickOption(game, "系统设置");
    await clickOption(game, "经典菜单");
    assert.equal(document.querySelector(menuSelector), null);
    assert.deepEqual(
      [game.scene.home.petY, game.scene.home.shadowOffset],
      homePosition,
    );
    game.closeAllDisplays();
    document.querySelector("[data-open-main-menu]").click();
    await wait(0);
    const display = game.getCurrentDisplay();
    assert.ok(display.classList.contains("pocket-main-menu"));
    assert.ok(display.closest(".screen-wrapper"));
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
    "要走了吗？",
  );
  assert.equal(
    first.querySelector("#pocket-leave-message").textContent,
    "我会一直想你",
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
  await session(
    { media: true, clock: { now }, data: savedPet(now) },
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
      assert.equal(messages()[0]?.textContent, "零嘴拼盘");
      click(x, y, "touch");
      assert.equal(messages().length, 1, "Repeated taps use one message");
      assert.equal(game.haveAnyDisplays(), false, "The game menu stays closed");

      messages()[0].parentElement.remove();
      click(x, y, "touch");
      assert.equal(messages()[0]?.textContent, "零嘴拼盘");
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

async function main() {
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
  for (const name of JSON.parse(read("scripts.json"))) {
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
  assert.ok(pack.files.every((file) => !/online_hub/i.test(file)));
  if (manifest.ready) {
    for (const locale of [
      "zh-CN",
      "zh-CN-reviewed",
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
  for (const file of entry.offline) assert.ok(installedFiles.has(file), file);
  await verifyOfflineRestore();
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
    s.evaluate("App.handlers.open_main_menu()");
    assert.ok(s.window.document.querySelector(".pocket-main-menu"));
  });
  await session({ media: true }, verifySceneTranslations);
  await session({ media: true }, verifyLuckyTicket);
  await session({ media: true }, verifySplitTranslations);
  await verifyEggNameRestore();
  let saved, arcadeRoutes, adultSprite;
  await session({ media: true }, async (s) => {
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
        scrollArea.firstElementChild.click();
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
        const [statusTab, skillsTab] = stats.querySelectorAll(".tab-title");
        skillsTab.click();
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
          /照料星级为 2 星或 3 星时，如果最高技能值超过 30，就按该技能选择进化路线。/,
        );
        statusTab.click();
        assert.ok(summary.closest(".tab").classList.contains("active"));
      }
      if (open === "open_care_menu") {
        await wait(0);
        assert.match(display.textContent, /管教/);
        assert.match(display.textContent, /抚摸宠物/);
        assert.match(display.textContent, /当前心愿/);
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
        "#2 商场",
        "#3 市场",
        "#4 游戏中心",
        "#5 故乡之旅",
        "#6 占卜师",
        "#7 公园",
        "#8 学校",
        "#9 医院",
        "#10 餐厅",
        "#11 打工",
        "#12 地下城入口",
        "#13 邮局",
      ],
    );
    locationButtons[3].click();
    assert.equal(
      activityPicker.querySelector("#activity-name").textContent,
      "游戏中心",
    );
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
        await verifySaveFiles(s);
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
    assert.equal(message.querySelectorAll("br").length, 2);
    assert.equal(
      message.textContent.trim(),
      "欢迎回来！小安想你啦！离开 30 分钟",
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
  await verifyLanguages();
  console.log(
    "Pocket Companion: offline package and care handoff, arcade, six interface languages, Chinese posts, removed online features, and save recovery passed.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
