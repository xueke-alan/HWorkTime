"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const acorn = require("acorn");
const postcss = require("postcss");
const { JSDOM } = require("jsdom");

const published = process.argv.includes("--published");
const root = path.resolve(__dirname, "../../..", published ? "_site" : ".");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const flush = () => new Promise(setImmediate);
const onboardingKey = "worktime.onboarding.v1";
const installKey = "worktime.installReminder.dismissed.v1";

function onboardingSource() {
  if (!published) return read("assets/js/onboarding.js");
  const bundle = read("assets/js/ui/startup-runtime.min.js");
  const entry = bundle.indexOf("WorkTimeApp.ui.onboarding=");
  assert.ok(entry >= 0, "Onboarding is included in the startup bundle");
  const expression = acorn.parseExpressionAt(bundle, entry, {
    ecmaVersion: "latest",
  });
  const assignment = expression.expressions?.[0] ?? expression;
  assert.equal(assignment.left.property.name, "onboarding");
  return bundle.slice(entry, assignment.end);
}

async function setup(options = {}) {
  const dom = new JSDOM(
    '<html data-app-state="ready"><body><textarea id="pasteText"></textarea></body></html>',
    {
      url: "https://example.test/",
      runScripts: "outside-only",
      pretendToBeVisual: true,
    },
  );
  const { window } = dom;
  const { document, navigator, localStorage } = window;
  const $ = (selector) => document.querySelector(selector);
  const dispatch = (name) => document.dispatchEvent(new window.Event(name));
  const clipboard = { queries: 0, reads: 0, denied: 0, focused: true };
  const errors = [];
  window.addEventListener("error", (event) => {
    errors.push(event.error);
    event.preventDefault();
  });
  document.hasFocus = () => clipboard.focused;
  if (options.read !== false)
    Object.defineProperty(navigator, "clipboard", {
      value: {
        readText() {
          clipboard.reads++;
          return (
            options.read?.() ?? Promise.resolve("sample clipboard content")
          );
        },
      },
    });
  Object.defineProperty(navigator, "permissions", {
    value: {
      async query(request) {
        assert.equal(request.name, "clipboard-read");
        clipboard.queries++;
        if (options.permission === "unsupported") throw new TypeError();
        return { state: await (options.permission ?? "prompt") };
      },
    },
  });
  document.addEventListener(
    "worktime:clipboarddenied",
    () => clipboard.denied++,
  );
  window.HTMLDialogElement.prototype.showModal = function () {
    assert.equal($("dialog[open]"), null, "Dialogs must not stack");
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new window.Event("close"));
  };
  const dialogSelector = document.querySelector.bind(document);
  document.querySelector = (selector) =>
    dialogSelector(selector === "dialog:modal" ? "dialog[open]" : selector);

  const folderState = {
    status: "needsInitialization",
    supported: true,
    name: "",
    ...options.folder,
  };
  const folder = {
    state: folderState,
    async initialize() {},
    subscribe: () => () => {},
    async choose() {
      Object.assign(folderState, { name: "archive", status: "available" });
      return true;
    },
    async authorize() {
      folderState.status = "available";
      return true;
    },
  };
  const pwa = {
    state: { installed: false, installable: false, ...options.install },
    subscribe: () => () => {},
  };

  const styles = [],
    scripts = [];
  const app = (window.WorkTimeApp = {
    ui: {},
    services: {
      autoBackupFolder: folder,
      pwaInstall: pwa,
      assets: {
        async script(file, options) {
          scripts.push(file);
          window.eval(read(file));
          if (options?.validate) assert.ok(options.validate(), file);
        },
        async style(file) {
          styles.push(file);
        },
      },
    },
    i18n: { language: "zh-CN", t: (key) => key },
  });
  try {
    window.eval(read("assets/js/ui/workspace-file.min.js"));
    await Promise.all([app.ui.loadFileWorkspace(), app.ui.loadFileWorkspace()]);
    assert.equal(
      scripts.length,
      1,
      "One local script supplies all startup dependencies",
    );
    // The workspace registers its real view adapters before mounting the main UI.
    await assert.rejects(
      app.ui.fileWorkspace.mountWorkspace(),
      /Missing workspace container/,
    );
    window.eval(read("assets/js/services/clipboard.js"));
    window.eval(read("assets/js/services/runtime-folder-text.js"));
    const source = onboardingSource();
    if (options.protocol)
      window.eval(
        "((location) => {\n" + source + '\n})({ protocol: "file:" });',
      );
    else window.eval(source);

    if (options.dismissInstall) localStorage.setItem(installKey, "true");
    if (options.completion)
      localStorage.setItem(onboardingKey, options.completion);
    clipboard.focused = options.focused ?? true;
    dispatch("worktime:ready");
    await flush();
    return {
      window,
      $,
      clipboard,
      errors,
      folder,
      pwa,
      dispatch,
      localStorage,
      styles,
      scripts,
      app,
    };
  } catch (error) {
    window.close();
    throw error;
  }
}

async function verify(options, run) {
  const fixture = await setup(options);
  try {
    await run(fixture);
    assert.deepEqual(fixture.errors, []);
  } finally {
    fixture.window.close();
  }
}

const welcome = "#onboardingDialog[open]";
const recovery = "#startupPermissionsDialog[open]";
const allow = "[data-onboarding-clipboard]";
const finish = "[data-onboarding-next]";
const choose = ".onboarding-folder-button";
const installButton = "[data-onboarding-install]";
const clipboardStatus = "[data-onboarding-clipboard-status]";
const clipboardStep = '[data-onboarding-step="clipboard"]';

function verifyStyles() {
  const file = "assets/css/onboarding.css";
  const stylesheet = postcss.parse(read(file));
  const definitions = [];
  stylesheet.walkRules(".onboarding-steps", (rule) =>
    rule.walkDecls("grid-template-columns", (decl) =>
      definitions.push([
        rule.parent.type,
        rule.parent.params,
        decl.value.replaceAll(/\s/g, ""),
      ]),
    ),
  );
  assert.deepEqual(definitions, [
    ["root", undefined, "repeat(3,minmax(0,1fr))"],
    ["atrule", "(max-width:760px)", "minmax(0,1fr)"],
  ]);
  const currentCard = stylesheet.nodes.find(
    (rule) => rule.selector === ".onboarding-item[data-state=current]",
  );
  assert.equal(
    currentCard?.nodes.find((decl) => decl.prop === "background")?.value,
    "var(--accent-light)",
  );
  const wideLayout = stylesheet.nodes.find(
    (rule) => rule.type === "atrule" && rule.params === "(min-width:761px)",
  );
  const declaration = (selector, property) =>
    wideLayout?.nodes
      .find((rule) => rule.selector === selector)
      ?.nodes.find((decl) => decl.prop === property)?.value;
  assert.equal(
    declaration(".onboarding-item", "grid-template-rows"),
    "subgrid",
  );
  assert.equal(
    declaration(".onboarding-step-actions", "grid-template-rows"),
    "subgrid",
  );
  assert.equal(declaration(".onboarding-install-dismiss", "grid-row"), "1");
  assert.equal(
    declaration(".onboarding-step-actions > .ui-button", "grid-row"),
    "2",
  );
  if (published) {
    const index = read("index.html");
    assert.match(index, /assets\/js\/ui\/startup-runtime\.min\.js/);
    const modulePath = index.match(
      /name="workspace-module" content="([^"]+)"/,
    )[1];
    const dependency = read(modulePath).match(
      /"(\.\/assets\/workspace-entry-[\w-]+\.js)"/,
    )[1];
    const workspaceBundle = path.join(path.dirname(modulePath), dependency);
    assert.ok(
      read(workspaceBundle).includes("data-onboarding-clipboard"),
      "The hosted workspace bundle includes the clipboard step",
    );
  }
}

async function main() {
  verifyStyles();
  await verify(
    { completion: true },
    async ({ app, window, scripts, styles }) => {
      const { document } = window;
      const host = document.createElement("section");
      host.id = "settingsPane";
      document.body.append(host);
      let mounts = 0;
      app.i18n.apply = (element) => {
        assert.equal(element, host);
        mounts++;
      };
      let wanted = true;
      const stale = app.ui.loadSettingsView(() => wanted);
      wanted = false;
      await stale;
      assert.equal(
        mounts,
        0,
        "A switched-away settings view must not mount late",
      );
      assert.equal(app.ui.workspaceViews.mountCityField, undefined);
      const [agenda] = await Promise.all([
        app.ui.fileWorkspace.loadAgenda(),
        app.ui.loadAgendaView(),
        app.ui.loadSettingsView(() => true),
        app.ui.loadSettingsView(() => true),
      ]);
      assert.equal(mounts, 1);
      for (const file of ["select.css", "date-input.css"])
        assert(styles.includes("assets/js/ui/file-chunks/" + file), file);
      assert(!styles.some((file) => file.endsWith("level-picker.css")));
      assert.equal(typeof agenda.mount, "function");
      assert.equal(typeof app.ui.workspaceViews.AgendaDayFrame, "function");
      assert.equal(typeof app.ui.workspaceViews.mountCityField, "function");
      assert(scripts.length > 1, "Optional views are still deferred");
      assert.equal(
        new Set(scripts).size,
        scripts.length,
        "Each classic module loads once",
      );
    },
  );
  let releaseRead;
  const clipboardRead = new Promise((resolve) => {
    releaseRead = resolve;
  });
  await verify(
    { read: () => clipboardRead },
    async ({
      $,
      window,
      clipboard,
      folder,
      pwa,
      dispatch,
      localStorage,
      styles,
      app,
    }) => {
      assert.deepEqual(styles, ["assets/css/onboarding.css"]);
      assert.deepEqual(
        [...$(welcome).querySelectorAll(".onboarding-item")].map((item) => [
          item.dataset.onboardingStep,
          item.querySelector(".onboarding-node").textContent,
        ]),
        [
          ["folder", "01"],
          ["install", "02"],
          ["clipboard", "03"],
        ],
      );
      assert.equal(
        $('[data-onboarding-step="folder"]').getAttribute("aria-current"),
        "step",
      );
      assert.equal($(allow).disabled, false);
      assert.equal(
        $(installButton).previousElementSibling,
        $("[data-onboarding-dismiss-install]").closest("label"),
      );
      assert.equal($(finish).disabled, true);
      assert.equal($(recovery), null);
      assert.equal(clipboard.reads, 0);
      let retries = 0;
      window.document.addEventListener(
        "worktime:autobackupretry",
        () => retries++,
      );

      const cancel = new window.Event("cancel", { cancelable: true });
      $(welcome).dispatchEvent(cancel);
      assert.equal(cancel.defaultPrevented, true);
      const selectFolder = folder.choose;
      folder.choose = async () => false;
      $(choose).click();
      await flush();
      assert.equal($(finish).disabled, true);
      folder.choose = selectFolder;
      $(choose).click();
      await flush();
      assert.equal(retries, 1);
      assert.equal($(choose).textContent, "已选择：archive");
      assert.equal($(finish).disabled, false);

      $(installButton).click();
      assert.match($("[data-onboarding-manual]").textContent, /浏览器菜单/);
      pwa.state.installable = true;
      pwa.prompt = async () => {
        pwa.state.installed = true;
      };
      $(installButton).click();
      assert.equal(pwa.state.installed, true);
      await flush();
      assert.equal($(installButton).hidden, true);

      app.i18n.language = "en";
      dispatch("worktime:languagechange");
      assert.equal(
        $(clipboardStep).querySelector("h3").textContent,
        "Clipboard access",
      );
      $(allow).click();
      assert.equal(clipboard.reads, 1, "Reading starts in the click handler");
      assert.equal($(finish).disabled, true);
      assert.equal($(choose).disabled, true);
      releaseRead("sample clipboard content");
      await flush();
      assert.equal($(clipboardStep).dataset.state, "complete");
      assert.equal($(allow).hidden, true);
      assert.equal(window.document.activeElement, $(finish));
      assert.equal($("#pasteText").value, "");
      assert.doesNotMatch($(welcome).textContent, /sample clipboard content/);
      $(finish).click();
      assert.equal($(welcome), null);
      assert.equal($(recovery), null);
      assert.equal(localStorage.getItem(onboardingKey), "done");
    },
  );

  for (const [permission, expectedText] of [
    ["denied", /网站权限/],
    ["granted", /^$/],
    ["unsupported", /^$/],
  ]) {
    await verify({ permission }, async ({ $, clipboard }) => {
      assert.equal($(allow).hidden, permission !== "unsupported");
      assert.match($(clipboardStatus).textContent, expectedText);
      assert.equal($(recovery), null);
      assert.equal(clipboard.reads, 0);
    });
  }

  await verify({ read: false }, async ({ $, clipboard }) => {
    assert.equal($(allow).hidden, true);
    assert.match($(clipboardStatus).textContent, /手动粘贴/);
    assert.equal(clipboard.queries, 0);
  });
  await verify(
    { protocol: "file:", completion: "done" },
    async ({ $, clipboard }) => {
      $(installButton).click();
      assert.match($("[data-onboarding-manual]").textContent, /在线地址/);
      assert.equal($(allow).hidden, true);
      assert.equal(clipboard.queries, 0);
      assert.equal($(finish).disabled, true);
    },
  );
  await verify(
    {
      read: () => Promise.reject(new Error("Not allowed")),
      folder: { status: "available", name: "archive" },
    },
    async ({ $, clipboard, localStorage }) => {
      $(allow).click();
      await flush();
      assert.match($(clipboardStatus).textContent, /重试/);
      assert.equal(clipboard.denied, 0);
      assert.equal($(allow).disabled, false);
      assert.equal($(finish).disabled, false);
      $("[data-onboarding-dismiss-install]").click();
      assert.equal(localStorage.getItem(installKey), "true");
      $(finish).click();
      assert.equal($(recovery), null);
    },
  );

  let resolvePermission;
  const permission = new Promise((resolve) => {
    resolvePermission = resolve;
  });
  await verify(
    {
      permission,
      folder: { status: "available", name: "archive" },
    },
    async ({ $, clipboard }) => {
      assert.equal($(allow).disabled, true);
      $(finish).click();
      assert.equal($(welcome), null);
      resolvePermission("prompt");
      await flush();
      assert.equal($(recovery), null, "Finishing skips a late clipboard offer");
      assert.equal(clipboard.reads, 0);
    },
  );

  await verify(
    {
      dismissInstall: true,
      folder: { status: "permission", name: "archive" },
    },
    async ({ $, clipboard, localStorage, folder, dispatch }) => {
      assert.equal($(welcome), null);
      assert.ok($(recovery).classList.contains("has-both-permissions"));
      $("#startupFolderAuthorize").click();
      await flush();
      assert.equal($("#startupFolderPermission").hidden, true);
      assert.equal($("#startupClipboardPermission").hidden, false);
      $("#clipboardPermissionSkip").click();
      assert.equal($(recovery), null);
      assert.equal(clipboard.reads, 0);
      Object.assign(folder.state, { status: "needsInitialization", name: "" });
      dispatch("worktime:folderreset");
      await flush();
      assert.equal($(finish).disabled, true);
      assert.equal(localStorage.getItem(installKey), "true");
    },
  );

  await verify(
    {
      focused: false,
      dismissInstall: true,
      folder: { status: "available", name: "archive" },
    },
    async ({ $, clipboard, window }) => {
      assert.equal(clipboard.queries, 0);
      clipboard.focused = true;
      window.dispatchEvent(new window.Event("focus"));
      await flush();
      assert.equal(clipboard.queries, 1);
      assert.equal($(welcome), null);
      assert.ok($(recovery));
      $("#clipboardPermissionAllow").click();
      await flush();
      assert.equal(clipboard.reads, 1);
      assert.equal($(recovery), null);
    },
  );
  console.log(
    "Onboarding layout rules and folder, install, clipboard, and recovery flows verified in " +
      (published ? "_site." : "source."),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
