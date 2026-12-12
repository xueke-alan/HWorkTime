"use strict";
// Evaluate ordered classic scripts and the local React component in separate
// Node contexts. All file reads, downloads and decoder delays are controlled.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
const root = path.resolve(__dirname, "../../..");
async function entry(base) {
  const filename = path.join(base, "tools/convert-backup.html");
  const { window } = new JSDOM(fs.readFileSync(filename, "utf8"));
  const { document } = window;
  const scope = "file:///fixture/HWorkTime/";
  const requested = [];
  document.head.append = (element) => {
    requested.push(element.src || element.href);
    queueMicrotask(() => element.onload());
  };
  const context = vm.createContext({
    window,
    document,
    navigator: { languages: ["zh-CN"], language: "zh-CN" },
    location: new URL("tools/convert-backup.html", scope),
    crypto: require("node:crypto").webcrypto,
    URL,
    TextEncoder,
    TextDecoder,
    Event: window.Event,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    setTimeout,
    clearTimeout,
  });
  for (const tag of document.querySelectorAll("script[defer][src]")) {
    const file = path.posix.join(
      "tools",
      tag.getAttribute("src").split("?")[0],
    );
    Object.defineProperty(document, "currentScript", {
      configurable: true,
      value: { src: scope + file },
    });
    vm.runInContext(fs.readFileSync(path.join(base, file), "utf8"), context, {
      filename: file,
    });
  }
  await vm.runInContext("WorkTimeApp.i18n.ready", context);
  assert(requested.includes(scope + "assets/js/ui/converter-file.min.js"));
  const result = vm.runInContext(
    `(() => {
    const state = WorkTimeApp.domain.state.defaultState();
    state.memo = "校验 12 月跨日记录";
    state.days["2026-12-11"] = {
      kind: "work", actual: { start: "22:00", end: "06:00", nextDay: true, effectiveMinutes: null },
    };
    const migrated = WorkBackupConversion.convert(state);
    const copy = WorkBackupConversion.convert(migrated);
    const { days, memo } = WorkTimeApp.services.archive.decode(copy);
    return JSON.stringify({ days, memo, modules: copy.modules.map(item => item.id) });
  })()`,
    context,
  );
  assert.throws(() =>
    vm.runInContext("WorkBackupConversion.convert(null)", context),
  );
  window.close();
  return JSON.parse(result);
}

async function verifyEditor() {
  const { window } = new JSDOM('<main id="converter"></main>', {
    runScripts: "outside-only",
  });
  const { document } = window;
  const get = (id) => document.getElementById(id);
  const next = () => new Promise((resolve) => setTimeout(resolve, 0));
  async function until(predicate, message) {
    for (let i = 0; i < 50; i++) {
      if (predicate()) return;
      await next();
    }
    assert.fail(message);
  }
  const downloads = [],
    decodes = [];
  let disposed = false;
  window.WorkTimeApp = {
    services: {
      backup: {
        MAX_BYTES: 1000,
        decode(text, convert) {
          assert.equal(convert, window.WorkBackupConversion.convert);
          return new Promise((resolve, reject) =>
            decodes.push({ text, resolve, reject }),
          );
        },
      },
      downloads: {
        create: () => ({
          download: (...args) => downloads.push(args),
          dispose: () => {
            disposed = true;
          },
        }),
      },
    },
    i18n: { language: "zh-CN", t: (key) => key, message: (text) => text },
  };
  window.WorkBackupConversion = { convert() {} };
  try {
    window.eval(
      fs.readFileSync(
        path.join(root, "_site/assets/js/ui/converter-file.min.js"),
        "utf8",
      ),
    );
    await until(() => get("backupInput"), "Converter must mount");
    const input = get("backupInput"),
      output = get("backupOutput"),
      picker = document.querySelector('input[type="file"]');
    assert.equal(input.labels.length, 1);
    assert.equal(output.labels.length, 1);
    assert.equal(input.getAttribute("aria-describedby"), "status");
    assert(output.readOnly && get("download").disabled);
    function edit(text) {
      const value = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        "value",
      );
      value.set.call(input, text);
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    }
    function select(size = 20) {
      const file = Promise.withResolvers();
      Object.defineProperty(picker, "files", {
        configurable: true,
        value: [{ size, text: () => file.promise }],
      });
      picker.dispatchEvent(new window.Event("change", { bubbles: true }));
      return file;
    }
    const phase = (name) =>
      until(
        () => get("status").dataset.phase === name,
        "Expected phase " + name,
      );
    const stale = select();
    await phase("reading");
    assert.equal(get("convert").disabled, true);
    edit("pasted");
    stale.resolve("outdated");
    await phase("idle");
    assert.equal(input.value, "pasted");
    select(1001);
    await phase("error");
    assert.equal(get("status").textContent, "copy.9e4f8963f1");
    const a = select(),
      b = select();
    b.resolve("newer");
    await phase("idle");
    a.resolve("older");
    await next();
    assert.equal(input.value, "newer");
    get("convert").click();
    await phase("converting");
    assert.equal(decodes[0].text, "newer");
    edit("corrupt");
    await phase("idle");
    decodes[0].resolve({ modules: ["stale"] });
    await next();
    assert.equal(output.value, "");
    get("convert").click();
    decodes[1].reject(new Error("invalid backup"));
    await phase("error");
    assert(get("status").textContent.includes("invalid backup"));
    assert(get("download").disabled);
    edit("valid");
    await phase("idle");
    get("convert").click();
    const archive = { modules: [{ id: "test" }] };
    decodes[2].resolve(archive);
    await phase("success");
    assert.deepEqual(JSON.parse(output.value), archive);
    get("download").click();
    assert.equal(downloads[0][1], output.value);
    edit("another draft");
    await phase("idle");
    assert(get("download").disabled && !output.value);
    window.dispatchEvent(new window.PageTransitionEvent("pagehide"));
    assert(disposed);
  } finally {
    window.close();
  }
}

async function verify() {
  const source = await entry(root);
  assert.equal(source.days["2026-12-11"].actual.nextDay, true);
  assert.equal(source.memo, "校验 12 月跨日记录");
  assert.deepEqual(await entry(path.join(root, "_site")), source);
  await verifyEditor();
  console.log(
    "Converter entry order, invalid archives, overnight data, file selection races, draft edits and download cleanup passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
