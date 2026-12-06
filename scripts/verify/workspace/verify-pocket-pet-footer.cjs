"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { parse } = require("acorn");
const { JSDOM } = require("jsdom");

const root = path.resolve(__dirname, "../../..");
const site = process.argv.includes("--published")
  ? path.join(root, "_site")
  : root;
const read = (file) => fs.readFileSync(path.join(site, file), "utf8");
const tick = () => new Promise(setImmediate);
const key = "worktime.games.tamaweb.v1";
const footerKey = "worktime.games.pocket-pet.footer-visible.v1";
const sprite = "resources/img/character/chara_95b.png";

async function verify() {
  const dom = new JSDOM("<main></main>", {
    url: "https://worktime.test/",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const { document } = window;
  let now = new globalThis.Date(2026, 0, 8, 14).getTime();
  const birthday = new globalThis.Date(now - 2 * 86400000).toISOString();
  const Date = class extends globalThis.Date {
    static now() {
      return now;
    }
  };
  const encode = (data) => JSON.stringify({ format: "tamaweb-1.15.3", data });
  const pet = (hunger, mood) => ({
    name: "Pet",
    birthday,
    sprite,
    stats: { is_egg: false, current_hunger: hunger, current_fun: mood },
  });
  const saved = (hunger, mood, last_time = now) => ({
    last_time,
    pet: pet(hunger, mood),
    settings: { automaticAging: false },
  });
  let browser = encode(saved(80, 60, now - 1800000));
  let folder = null;
  let useDisk = false;
  let blockRead = false;
  let failWrite = false;
  let failDiskWrite = false;
  let diskWriteGate;
  let writes = 0;
  let lastFooter;
  let latest;
  let entry;
  let open;
  const opened = [];
  const loadedScripts = new Set();
  const WorkTimeApp = {
    i18n: { locale: "en", t: (name) => name.split(".").at(-1) },
    ui: {},
    services: {
      assets: {
        scripts: async (files) => {
          for (const file of files) {
            if (loadedScripts.has(file)) continue;
            run(file);
            loadedScripts.add(file);
          }
        },
        url: (file) => file,
      },
      gameArchive: {
        keys: { "game-tamaweb": key },
        pendingRecovery() {
          if (blockRead) throw Error("Browser storage blocked");
          return false;
        },
        session: () => ({
          getItem() {
            if (blockRead) throw Error("Browser storage blocked");
            return browser;
          },
          setItem(name, value) {
            assert.equal(name, key);
            if (failWrite) throw Error("Failed commit");
            writes++;
            browser = value;
          },
        }),
      },
      appBridge: {
        register(id, actions) {
          assert.equal(id, "game-pocket-pet");
          open = actions.open;
          return {
            publishFooter(status) {
              lastFooter = status;
            },
            dispose() {
              lastFooter = undefined;
              open = undefined;
            },
          };
        },
      },
    },
    games: {
      register(value) {
        entry = value;
      },
      pocketPetMedia: {
        async words(locale) {
          run("assets/vendor/pocket-companion/offline-" + locale + ".js");
          return WorkTimeApp.games.pocketOfflineWords[locale];
        },
        async openSave() {
          if (!useDisk) return null;
          return {
            readSave: async () => folder,
            async writeSave(previous, next) {
              assert.equal(previous, folder);
              if (failDiskWrite) throw Error("Failed folder commit");
              if (diskWriteGate) await diskWriteGate.promise;
              folder = next;
            },
          };
        },
      },
    },
  };
  const context = vm.createContext({
    WorkTimeApp,
    window,
    document,
    location: window.location,
    Date,
    DOMException,
    setTimeout,
    clearTimeout,
    Intl,
  });
  function run(file) {
    vm.runInContext(read(file), context, { filename: file });
  }
  run("assets/js/games/pocket-pet-rules.js");
  if (site === root) run("assets/js/services/pocket-pet-status.js");
  else {
    const view = read("assets/js/ui/view-runtime.min.js");
    const statements = parse(view, { ecmaVersion: "latest" }).body;
    const assignment = statements
      .filter((statement) => statement.type === "ExpressionStatement")
      .flatMap(({ expression }) =>
        expression.type === "SequenceExpression"
          ? expression.expressions
          : [expression],
      )
      .find(
        (expression) =>
          expression.type === "AssignmentExpression" &&
          view.slice(expression.left.start, expression.left.end) ===
            "WorkTimeApp.services.pocketPetStatus",
      );
    assert.ok(assignment, "Published view runtime includes the footer service");
    vm.runInContext(view.slice(assignment.start, assignment.end), context);
  }
  run("assets/js/games/pocket-pet.js");
  const status = WorkTimeApp.services.pocketPetStatus;
  const start = () => status.start((id) => opened.push(id));
  let destroy = start();
  const frame = () => document.querySelector("iframe");
  const launch = () => {
    const game = entry.create({
      container: document.querySelector("main"),
      signal: new AbortController().signal,
    });
    game.resume();
    return game;
  };
  const assertFooter = (expected) => {
    assert.equal(lastFooter.kind, "pet");
    assert.equal(lastFooter.hunger, expected.hunger);
    assert.equal(lastFooter.moodLevel, expected.moodLevel);
    assert.equal(lastFooter.name, expected.name ?? "Pet");
    assert.equal(lastFooter.sprite, expected.sprite ?? sprite);
    assert.equal(lastFooter.frameSize, expected.frameSize ?? 24);
    assert.equal(lastFooter.pose, expected.sleeping ? "asleep" : "awake");
    assert.equal(lastFooter.actionLabel, "footerDetails");
    assert.equal(lastFooter.openLabel, "footerOpen");
    assert.equal(
      lastFooter.hintText,
      `footerMood\t${expected.mood}%\nfooterHunger\t${expected.hunger}%\nfooterSleep\t${expected.sleeping ? "footerAsleep" : "footerAwake"}`,
    );
  };
  let game;
  try {
    assert.equal(window.localStorage.getItem(footerKey), null);
    assert.equal(status.isFooterVisible(), false);
    assert.equal(lastFooter, null);
    await tick();
    assert.equal(lastFooter, null, "A saved pet is hidden by default");
    const model = context.PocketPetOffline;
    assert.ok(model);
    const restore = model.restore;
    let attempts = 0;
    let restoreGate;
    model.restore = async (...args) => {
      const attempt = ++attempts;
      if (restoreGate) await restoreGate.promise;
      const result = await restore(...args);
      latest = { attempt, result };
      return result;
    };
    assert.equal(writes, 0, "The closed footer reads without saving");
    assert.equal(frame(), null);
    open();
    assert.deepEqual(opened, ["game-pocket-pet"]);

    game = launch();
    const first = frame();
    const host = first.pocketHost;
    assert.equal(host.isFooterVisible(), false);
    host.setFooterVisible(true);
    assert.equal(window.localStorage.getItem(footerKey), "1");
    assert.equal(lastFooter.growthText, "footerStageTeen");
    const base = await host.read();
    const opens = host.prepareRestore();
    assert.equal(host.prepareRestore(), opens);
    const result = await opens;
    assert.equal(attempts, 1);
    assert.equal(latest.result, result);
    assert.deepEqual(result.pet.stats, (await restore(base, now)).pet.stats);
    const displayed = model.status(result.pet);
    assertFooter(displayed);
    host.publishPetStatus(displayed);
    assertFooter(displayed);
    assert.equal(writes, 0, "Opening has not committed the recovery preview");

    const fed = saved(96, 83);
    fed.pet.name = "Mochi";
    fed.pet.birthday = now - 8 * 3600000;
    fed.pet.stats.is_sleeping = true;
    const fedStatus = model.status(fed.pet);
    assert.equal(fedStatus.sleeping, true);
    assert.equal(host.isFooterVisible(), true);
    host.setFooterVisible(false);
    assert.equal(lastFooter, null);
    assert.equal(window.localStorage.getItem(footerKey), "0");
    host.publishPetStatus(fedStatus);
    assert.equal(lastFooter, null);
    host.setFooterVisible(true);
    assert.equal(window.localStorage.getItem(footerKey), "1");
    assert.equal(writes, 0);
    assertFooter(fedStatus);
    assert.equal(lastFooter.growthText, "footerStageTeen");
    first.pocketGame = { save: () => host.write(fed) };
    game.pause();
    await tick();
    assert.equal(writes, 1);
    assertFooter(fedStatus);
    assert.equal(lastFooter.growthText, "footerStageTeen");

    const egg = saved(96, 83);
    egg.pet.name = "Bun";
    egg.pet.stats.is_egg = true;
    browser = encode(egg);
    window.dispatchEvent(new window.StorageEvent("storage", { key }));
    await tick();
    assert.equal(lastFooter.name, "Bun");
    assert.equal(lastFooter.hunger, null);
    assert.equal(lastFooter.pose, "egg");
    assert.equal(lastFooter.growthText, "");
    assert.equal(lastFooter.hintText, "footerEgg");
    assert.equal(lastFooter.sprite, "resources/img/misc/egg_normal_01.png");
    browser = encode(fed);

    now += 1200000;
    useDisk = true;
    folder = encode(saved(71, 66, now - 120000));
    game.resume();
    const obsolete = frame();
    await obsolete.pocketHost.read();
    restoreGate = Promise.withResolvers();
    const pending = obsolete.pocketHost.prepareRestore();
    await tick();
    const newer = saved(92, 64, now - 60000);
    folder = encode(newer);
    restoreGate.resolve();
    restoreGate = undefined;
    assert.equal(
      await pending,
      null,
      "A newer save invalidates the in-flight result",
    );
    assert.notEqual(frame(), obsolete);
    assert.equal(obsolete.pocketHost, null);
    const fresh = frame();
    const freshHost = fresh.pocketHost;
    const freshSave = await freshHost.read();
    assert.equal(freshSave.last_time, newer.last_time);
    const freshState = await freshHost.prepareRestore();
    assert.deepEqual(
      freshState.pet.stats,
      (await restore(newer, now)).pet.stats,
    );
    freshHost.publishPetStatus(model.status(freshState.pet));

    useDisk = false;
    failWrite = true;
    fresh.pocketGame = {
      save: () => assert.throws(() => freshHost.write(saved(100, 100))),
    };
    game.pause();
    await tick();
    assert.equal(JSON.parse(browser).data.last_time, freshSave.last_time);
    assertFooter(model.status(freshState.pet));

    failWrite = false;
    const oldSave = (browser = folder = encode(saved(71, 68)));
    const reset = { reset_at: now };
    useDisk = true;
    game.resume();
    let hostAfterReset = frame().pocketHost;
    await hostAfterReset.read();
    let saveStatus;
    frame().contentWindow.PocketHostStatus = (key) => (saveStatus = key);
    failDiskWrite = true;
    assert.equal(await hostAfterReset.clear(reset), false);
    assert.equal(saveStatus, "clearFailed");
    assert.equal(browser, oldSave);
    assert.equal(folder, oldSave);

    failDiskWrite = false;
    diskWriteGate = Promise.withResolvers();
    const clearing = hostAfterReset.clear(reset);
    await tick();
    assert.equal(browser, oldSave, "Clear waits for the folder write");
    diskWriteGate.resolve();
    diskWriteGate = undefined;
    assert.equal(await clearing, true);
    assert.equal(browser, encode(reset));
    assert.equal(folder, browser);
    hostAfterReset.restart();
    hostAfterReset = frame().pocketHost;
    assert.equal(encode(await hostAfterReset.read()), encode(reset));
    assert.equal((await hostAfterReset.prepareRestore()).pet, null);

    for (const succeeds of [true, false]) {
      game.pause();
      blockRead = true;
      const initial = saved(71, 68);
      initial.pet.stats.gold = 250;
      folder = encode(initial);
      game.resume();
      const closing = frame();
      const host = closing.pocketHost;
      await host.read();
      const paid = structuredClone(initial);
      paid.pet.stats.gold = 150;
      const later = { ...paid, settings: { evolutionMode: "classic" } };
      const rollback = { ...later, pet: initial.pet };
      const gate = (diskWriteGate = Promise.withResolvers());
      const commit = host.write(paid, true).then(
        () => true,
        () => false,
      );
      await tick();
      let deferred;
      closing.pocketGame = {
        save: () => {
          deferred = host.write(later, false, rollback);
        },
      };
      game.pause();
      assert.equal(frame(), null);
      game.resume();
      const readBack = frame().pocketHost.read();
      diskWriteGate = undefined;
      if (succeeds) gate.resolve();
      else gate.reject(Error("Fortune write failed"));
      assert.equal(await commit, succeeds);
      const expected = succeeds ? later : rollback;
      assert.deepEqual(await deferred, expected);
      assert.equal(encode(await readBack), encode(expected));
      assert.equal(folder, encode(expected));
    }
    game.pause();
    blockRead = false;

    // An unavailable portable copy can return after either kind of reset.
    const portable = encode({ ...saved(71, 68, now), user_name: "Player" });
    for (const result of [reset, { ...reset, user_name: "Player" }]) {
      game.pause();
      browser = folder = portable;
      useDisk = false;
      game.resume();
      hostAfterReset = frame().pocketHost;
      await hostAfterReset.read();
      assert.equal(await hostAfterReset.clear(result), true);
      assert.equal(folder, portable);
      useDisk = true;
      hostAfterReset.restart();
      hostAfterReset = frame().pocketHost;
      assert.equal(encode(await hostAfterReset.read()), encode(result));
      assert.equal((await hostAfterReset.prepareRestore()).pet, null);
      assert.equal(folder, encode(result));
    }
    game.pause();

    const damaged = "{invalid JSON";
    const intact = encode(saved(71, 68));
    for (const [browserCopy, folderCopy] of [
      [damaged, intact],
      [intact, damaged],
    ]) {
      browser = browserCopy;
      folder = folderCopy;
      game.resume();
      await assert.rejects(frame().pocketHost.read(), {
        message: "invalidSave",
      });
      assert.equal(browser, browserCopy);
      assert.equal(folder, folderCopy);
      game.pause();
    }

    useDisk = false;
    blockRead = true;
    game.resume();
    await assert.rejects(frame().pocketHost.read(), {
      message: "saveLoadFailed",
    });
    game.pause();

    useDisk = true;
    const olderPet = saved(54, 68);
    delete olderPet.pet.birthday;
    folder = encode(olderPet);
    window.dispatchEvent(new window.StorageEvent("storage", { key }));
    await tick();
    assertFooter({ hunger: 54, mood: 68, moodLevel: "neutral" });
    assert.equal(lastFooter.growthText, "footerStageTeen");

    folder = null;
    window.dispatchEvent(new window.StorageEvent("storage", { key }));
    await tick();
    assert.equal(lastFooter.kind, "pet");
    assert.equal(lastFooter.pose, "empty");
    assert.equal(lastFooter.growthText, "");
    assert.equal(lastFooter.hintText, "footerEmpty");
    assert.equal(frame(), null);

    destroy();
    window.localStorage.setItem(footerKey, "0");
    destroy = start();
    assert.equal(status.isFooterVisible(), false);
    await tick();
    assert.equal(lastFooter, null);

    destroy();
    window.localStorage.setItem(footerKey, "1");
    destroy = start();
    assert.equal(status.isFooterVisible(), true);
    await tick();
    assert.equal(lastFooter.pose, "empty");

    function setLanguage(locale) {
      WorkTimeApp.i18n.locale = locale;
      document.dispatchEvent(new window.Event("worktime:languagechange"));
    }
    const localizedSave = saved(80, 60);
    Object.assign(localizedSave.pet, {
      name: "Candischi",
      nameOrigin: "companion",
      nameParts: { root: "Candis", suffix: "chi" },
    });
    blockRead = false;
    useDisk = false;
    browser = encode(localizedSave);
    setLanguage("zh-CN");
    window.dispatchEvent(new window.StorageEvent("storage", { key }));
    await tick();
    assert.equal(
      lastFooter.name,
      "坎迪斯奇",
      "Restored names match the profile",
    );
    assert.equal(JSON.parse(browser).data.pet.name, "Candischi");

    game = launch();
    const localizedHost = frame().pocketHost;
    const livePet = {
      ...localizedSave.pet,
      name: "Janetchi",
      nameParts: { root: "Janet", suffix: "chi" },
    };
    localizedHost.publishPetStatus(model.status(livePet));
    await tick();
    assert.equal(
      lastFooter.name,
      "珍妮特奇",
      "Live names use the saved name parts",
    );
    livePet.nameParts = { root: "Jane", suffix: "tchi" };
    localizedHost.publishPetStatus(model.status(livePet));
    await tick();
    assert.equal(lastFooter.name, "简奇");
    setLanguage("zh-TW");
    await tick();
    assert.equal(lastFooter.name, "簡奇");
    setLanguage("zh-HK");
    setLanguage("en");
    await tick();
    assert.equal(lastFooter.name, "Janetchi", "The latest locale wins");
    setLanguage("zh-CN");
    localizedHost.publishPetStatus(
      model.status({ ...livePet, nameOrigin: "player" }),
    );
    assert.equal(lastFooter.name, "Janetchi", "Player names stay as entered");
    game.pause();
    await tick();
    assert.equal(lastFooter.name, "坎迪斯奇");

    window.localStorage.removeItem(footerKey);
    window.dispatchEvent(
      new window.StorageEvent("storage", { key: footerKey }),
    );
    assert.equal(status.isFooterVisible(), false);
    assert.equal(lastFooter, null);
  } finally {
    game?.dispose();
    destroy();
    window.close();
  }
  assert.equal(lastFooter, undefined);
  console.log(
    "Pocket Companion footer, save selection, restoration and factory reset passed.",
  );
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
