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
  let pinned = false;
  let bootWindow;
  const host = {
    language,
    t: (key, values = {}) =>
      locales[language]["games.pocketPet." + key].replace(
        /\{(\w+)\}/g,
        (_match, name) => values[name],
      ),
    pinned: () => pinned,
    togglePin() {
      pinned = !pinned;
    },
    read: () => structuredClone(data),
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
      window.requestAnimationFrame = () => 1;
      window.cancelAnimationFrame = () => {};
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
    const status = () => window.document.querySelector("#notice p").textContent;
    const wantsGame = (media || bundled) && !failedFile;
    for (let n = 0; n < 160; n++) {
      if (failure) throw failure;
      if (wantsGame ? booted() : status() === unavailable) break;
      if (
        wantsGame &&
        !window.document.querySelector("#notice").hidden &&
        status() !== host.t("loading")
      )
        throw Error(status());
      await wait(25);
    }
    if (wantsGame)
      assert.ok(
        booted(),
        "Game boot timed out: " +
          window.document.body.textContent.slice(0, 240),
      );
    else assert.equal(status(), unavailable);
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
      button(s.frame.pocketHost.t("pin"));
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

      if (language.startsWith("zh-")) {
        const posts = game.definitions.tweets.generic;
        assert.equal(posts.length, 33);
        // Use a different pet name so the custom name deliberately equal to a
        // food label above can be tested independently of item translations.
        game.petDefinition.name = "Bread Pet";
        for (const [message] of posts) {
          const translated = game.translateText(message);
          assert.notEqual(translated, message, message);
          assert.doesNotMatch(translated, /[a-z▁]/i, message);
          assert.equal(
            translated.includes("#"),
            message.includes("#"),
            message,
          );
        }
        const sample = posts.find(([message]) =>
          message.includes("#SmallDreams"),
        );
        posts.splice(0, posts.length, sample);
        await open("open_social_media");
        button(game.translateText("explore posts")).click();
        await wait(0);
        const actual = document.querySelector(".screen-wrapper .post-text");
        assert.match(
          actual.textContent,
          language === "zh-CN" ? /#小小的梦/ : /#小小的夢/,
        );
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
    });

    await session({ media: false, language }, (s) => {
      const notice = s.window.document.querySelector("#notice");
      const pin = notice.querySelector("#pin");
      assert.equal(
        notice.querySelector("p").textContent,
        s.frame.pocketHost.t("unavailable"),
      );
      assert.equal(pin.textContent, s.frame.pocketHost.t("pin"));
      pin.click();
      assert.equal(pin.textContent, s.frame.pocketHost.t("unpin"));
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
        s.window.document.querySelector("#notice p").textContent,
        /読み込めませんでした/,
      );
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
  for (const file of entry.offline)
    assert.ok(
      pack.files.some((url) => url.split("?")[0] === file),
      file,
    );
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
  let saved, arcadeRoutes, adultSprite;
  await session({ media: true }, async (s) => {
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
    game.petDefinition.name = "小安";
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
      }
      if (open === "open_care_menu") {
        await wait(0);
        assert.match(display.textContent, /抚摸宠物/);
        assert.match(display.textContent, /当前心愿/);
      }
      if (open === "open_works_list") {
        await wait(0);
        assert.match(display.textContent, /打工按现实时间计时/);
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
    game.closeAllDisplays();
    game.handlers.open_settings();
    const settingsMenu = game.getCurrentDisplay();
    const settingsButtons = Array.from(
      settingsMenu.querySelectorAll("button"),
      (button) => button.textContent.trim(),
    );
    assert.ok(settingsButtons.includes("固定到功能标签"));
    assert.ok(settingsButtons.includes("返回游戏列表"));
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
    assert.equal(game.awayTime, "30 minutes");
    // All needs exhausted advances the original sickness/death counter.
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
    game.pet.statsManager(12, true);
    assert.equal(game.pet.stats.is_dead, true);
    s.frame.pocketGame.save();
    assert.ok(s.data.last_time > saved.last_time);
  });
  await verifyLanguages();
  console.log(
    "Pocket Companion: offline package, arcade, six interface languages, Chinese posts, removed online features, and save recovery passed.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
