"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
const {
  historyDatabase,
} = require("../../lib/rummikub-history-test-store.cjs");
const { setupDouble } = require("../../lib/level-picker-view-double.cjs");
const {
  diskDirectory,
  memoryStore,
  unavailable,
} = require("../../lib/game-online-test-fixtures.cjs");

const project = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const root = published ? path.join(project, "_site") : project;
const files = [
  "assets/js/games/battleship-rules.js",
  "assets/js/services/shared-folder-transport.js",
  "assets/js/services/game-online-session.js",
  "assets/js/games/online-lobby.js",
  "assets/js/games/battleship-online.js",
];
const serverDataName =
  "H7q2Km9P-w3Nz6TbR-V4h8Xs2C-p6Yj3FaQ-M9r5Du7L-k2Wg8Ze4-S6n3Bx9J-t5Pc7Av2";
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const idForCode = (code, suffix) =>
  Array.from(code)
    .reduce((index, letter) => index * 32 + alphabet.indexOf(letter), 0)
    .toString(16)
    .padStart(8, "0") + suffix.slice(8);

async function verifyAuthorizationDialog(
  settings,
  chooseDirectory,
  runtime,
  pickerCalls,
) {
  const dom = new JSDOM(
    '<section class="editor"><div id="sidebarContent" class="sidebar-content"><div id="settingsPane"><section id="pageDisplaySettingsPane"></section></div></div></section>',
    { pretendToBeVisual: true },
  );
  const { document } = dom.window;
  const intervals = new Map();
  let intervalId = 0;
  dom.window.setInterval = (callback, delay) => {
    assert.equal(delay, 5000);
    intervals.set(++intervalId, callback);
    return intervalId;
  };
  dom.window.clearInterval = (id) => intervals.delete(id);
  const globals = {
    window: dom.window,
    document,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const original = Object.fromEntries(
    Object.keys(globals).map((key) => [key, globalThis[key]]),
  );
  Object.assign(globalThis, globals);
  const { createElement: h, act } = require("react");
  const { createPortal } = require("react-dom");
  const { createRoot } = require("react-dom/client");
  const ts = require("typescript");
  const file = "src/workspace/PageDisplaySettings.tsx";
  const source = await fs.readFile(path.join(project, file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const module = { exports: {} };
  const imports = {
    "../ApplicationTheme": { useLanguage() {} },
    "../components/Select": () => null,
    "./PreferenceFields": { usePreference: () => ({ value: true }) },
    "./pixelpets/appearance-names.json": { breeds: [], coats: [] },
    "./pixelpets/summary-pet-state": {
      useSummaryPet: () => ({ species: "cat" }),
    },
    "antd/es/button": ({
      children,
      htmlType,
      type,
      loading,
      icon,
      danger,
      ...props
    }) =>
      h(
        "button",
        {
          ...props,
          type: htmlType || "button",
          disabled: loading || props.disabled,
          "data-danger": danger || undefined,
        },
        icon,
        children,
      ),
    "antd/es/modal": ({
      title,
      open,
      children,
      footer,
      getContainer,
      onCancel,
      closable = true,
      keyboard = true,
    }) =>
      open
        ? createPortal(
            h(
              "section",
              {
                role: "dialog",
                "aria-label": title,
                onKeyDown(event) {
                  if (keyboard && event.key === "Escape") onCancel?.();
                },
              },
              closable &&
                h("button", { "aria-label": "Close", onClick: onCancel }),
              children,
              h("footer", null, footer),
            ),
            getContainer(),
          )
        : null,
    "./sidebar-modal-motion": { resolveSidebarModalOrigin: () => undefined },
    "./ToolbarSegmented": ({ className, options, value, onChange }) =>
      h(
        "div",
        { className, role: "radiogroup" },
        options.map((option) =>
          h(
            "span",
            {
              key: option.value,
              role: "radio",
              "aria-checked": option.value === value,
              onClick: () => onChange(option.value),
            },
            option.icon,
            option.label,
          ),
        ),
      ),
    "./SwitchField": {
      SwitchField: ({ id, disabled }) =>
        h("button", { id: id + "Switch", role: "switch", disabled }),
    },
  };
  const resolve = (name) =>
    imports[name] || (name.startsWith(".") ? {} : require(name));
  let runtimeFolderName = runtime.name;
  const runtimeListeners = new Set();
  const WorkTimeApp = {
    services: {
      sharedFolderTransport: {
        ...settings,
        async renameDirectory(id, name) {
          const saved = await settings.renameDirectory(id, name);
          return {
            ...saved,
            directories: saved.directories.map((entry) =>
              entry.id === id
                ? { ...entry, directory: Object.create(entry.directory) }
                : entry,
            ),
          };
        },
      },
      assets: { async script() {} },
      preferences: { page: {} },
      runtimeFolder: {
        get state() {
          return { name: runtimeFolderName };
        },
        async ensureOnlineServer() {},
        subscribe(onChange) {
          runtimeListeners.add(onChange);
          return () => runtimeListeners.delete(onChange);
        },
      },
    },
    ui: {
      selectPageSettingsTab(key) {
        document
          .getElementById("pageDisplaySettingsPane")
          .setAttribute("data-active-more-settings-page", key);
        for (const page of document.querySelectorAll(
          "[data-more-settings-page]",
        ))
          page.hidden = page.dataset.moreSettingsPage !== key;
      },
    },
    i18n: { t: (key, values) => key + (values?.address ?? values?.name ?? "") },
  };
  let clipboard;
  let copyBlocked = false;
  const navigator = {
    userActivation: { isActive: false },
    clipboard: {
      async writeText(value) {
        if (copyBlocked) throw new Error("Clipboard unavailable");
        clipboard = value;
      },
    },
  };
  vm.compileFunction(
    outputText,
    ["module", "exports", "require", "WorkTimeApp", "navigator"],
    { filename: file },
  )(module, module.exports, resolve, WorkTimeApp, navigator);
  const view = createRoot(document.getElementById("pageDisplaySettingsPane"));
  const button = (label) =>
    Array.from(document.querySelectorAll("button")).find(
      (element) => element.textContent === "settings.onlineServer" + label,
    );
  const dialog = () => document.querySelector('[role="dialog"]');
  const statuses = () =>
    Array.from(
      document.querySelectorAll("[data-server-status]"),
      (element) => element.dataset.serverStatus,
    );
  const shareName = () =>
    document.querySelector(".online-folder-list .online-server-share-name")
      ?.textContent;
  const targetAddress = () =>
    document.querySelector(".online-server-share-name + .online-server-address")
      ?.textContent;
  const tick = () =>
    act(async () => {
      await Promise.all(
        Array.from(intervals.values(), (callback) => callback()),
      );
    });
  const click = (element) => act(async () => element.click());
  const waitFor = async (condition) => {
    for (let attempt = 0; attempt < 100 && !condition(); attempt++) {
      await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    }
    assert.ok(condition());
  };
  const enterValue = (selector, value) =>
    act(async () => {
      const input = document.querySelector(selector);
      Object.getOwnPropertyDescriptor(
        dom.window.HTMLInputElement.prototype,
        "value",
      ).set.call(input, value);
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  const enterAddress = () => enterValue("#onlineServerAddress", "192.168.1.20");
  const startWizard = () => click(button("AddLocation"));
  const next = () => click(button("Next"));
  try {
    await act(async () => view.render(h(module.exports.default)));
    assert.deepEqual(
      Array.from(
        document.querySelectorAll("[data-more-settings-page]"),
        (page) => page.dataset.moreSettingsPage,
      ),
      ["general", "pets", "online"],
    );
    const checkedTab = () =>
      document.querySelector(
        '.more-settings-switcher [aria-checked="true"] span',
      ).id;
    assert.equal(checkedTab(), "moreGeneralSettingsTab");
    const online = document.getElementById("moreOnlineSettings");
    assert.equal(online.hidden, true);
    assert.equal(document.getElementById("moreGeneralSettings").hidden, false);
    await click(document.getElementById("moreOnlineSettingsTab"));
    assert.equal(online.hidden, false);
    assert.equal(checkedTab(), "moreOnlineSettingsTab");
    const nickname = online.querySelector(
      ".online-nickname-row > #onlineNickname",
    );
    assert.equal(nickname.required, true);
    assert.equal(nickname.nextElementSibling.tagName, "BUTTON");
    assert.equal(
      nickname.nextElementSibling.textContent,
      "settings.onlineNicknameSave",
    );
    assert.equal(
      document.querySelector("#moreGeneralSettings #onlineNickname"),
      null,
    );
    const divider = online.querySelector("hr.settings-content-divider");
    assert.ok(
      divider.parentElement.previousElementSibling.querySelector(
        ".online-server-card",
      ),
    );
    const actions = divider.nextElementSibling;
    const [guideButton, addButton] = actions.querySelectorAll("button");
    const guideKey = "settings.onlineShareGuide";
    assert.equal(guideButton.textContent, guideKey + "Button");
    assert.equal(guideButton.getAttribute("aria-haspopup"), "dialog");
    assert.equal(addButton, button("AddLocation"));
    assert.equal(
      button("AddLocation").querySelector("use").getAttribute("href"),
      "#icon-folder-plus",
    );
    await waitFor(() => !nickname.disabled);
    const pauseSwitch = online.querySelector("#onlineServerPausedSwitch");
    assert.equal(nickname.value, "");
    assert.equal(button("AddLocation").disabled, true);
    assert.equal(pauseSwitch.disabled, true);
    assert.equal(guideButton.disabled, false);
    const beforeGuide = await settings.readLobby();
    const pickerCountBeforeGuide = pickerCalls.length;
    await click(guideButton);
    assert.equal(dialog().getAttribute("aria-label"), guideKey + "Open");
    const guide = dialog().querySelector(".online-share-guide-steps");
    const illustrations = Array.from(guide.children, (item) => {
      const illustration = item.querySelector('[aria-hidden="true"]');
      assert.equal(illustration.querySelector("button, input, a"), null);
      return Array.from(
        illustration.querySelectorAll(".online-share-guide-highlight"),
        (target) => target.textContent.trim(),
      );
    });
    assert.deepEqual(
      Array.from(
        guide.querySelectorAll("h3"),
        (heading) => heading.textContent,
      ),
      ["Folder", "Enable", "Allow", "Address"].map(
        (step) => guideKey + step + "Title",
      ),
    );
    assert.deepEqual(
      Array.from(guide.querySelectorAll(".online-share-guide-scene"), (scene) =>
        Array.from(scene.children, (window) =>
          window.classList[1].replace("online-share-guide-window--", ""),
        ),
      ),
      [
        ["explorer"],
        ["properties", "advanced"],
        ["properties", "access"],
        ["run"],
      ],
    );
    assert.deepEqual(illustrations, [
      ["›" + runtime.name, "server", guideKey + "Properties"],
      [
        guideKey + "AdvancedSharing",
        "✓" + guideKey + "ShareThisFolder",
        guideKey + "Confirm",
      ],
      [
        guideKey + "Share",
        "xwx1234567",
        guideKey + "Add",
        `${guideKey}PermissionLevel${guideKey}ReadWrite`,
        guideKey + "Share",
      ],
      ["cmd", guideKey + "IPv4 10.0.0.20"],
    ]);
    const breadcrumb = guide.querySelector(".online-share-guide-breadcrumb");
    assert.ok(breadcrumb.firstElementChild.matches(".online-share-guide-line"));
    assert.equal(breadcrumb.querySelector("code").textContent, runtime.name);
    const setRuntimeFolderName = (name) =>
      act(async () => {
        runtimeFolderName = name;
        for (const listener of runtimeListeners) listener();
      });
    await setRuntimeFolderName("新的运行目录");
    assert.equal(breadcrumb.querySelector("code").textContent, "新的运行目录");
    await setRuntimeFolderName("");
    assert.equal(breadcrumb.querySelector("code"), null);
    assert.equal(
      breadcrumb.querySelectorAll(".online-share-guide-line").length,
      2,
    );
    await setRuntimeFolderName(runtime.name);
    assert.equal(
      guide.querySelector(".online-share-guide-permission-user code")
        .textContent,
      "xwx1234567",
    );
    assert.match(guide.lastElementChild.textContent, /ipconfig/);
    assert.equal(
      dialog().querySelector("footer button").textContent,
      "copy.6c14bd7f6f",
    );
    await click(dialog().querySelector("footer button"));
    assert.equal(dialog(), null);
    await click(guideButton);
    await click(dialog().querySelector('[aria-label="Close"]'));
    assert.equal(dialog(), null);
    await click(guideButton);
    await act(async () =>
      dialog().dispatchEvent(
        new dom.window.KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
        }),
      ),
    );
    assert.equal(dialog(), null);
    await click(guideButton);
    await act(async () =>
      document
        .getElementById("settingsPane")
        .dispatchEvent(new dom.window.Event("settings-tab-leave")),
    );
    assert.equal(dialog(), null);
    assert.equal(pickerCalls.length, pickerCountBeforeGuide);
    assert.deepEqual(await settings.readLobby(), beforeGuide);
    await enterValue("#onlineNickname", "Previous");
    assert.equal(button("AddLocation").disabled, true);
    await click(nickname.nextElementSibling);
    await waitFor(() => !button("AddLocation").disabled);
    await waitFor(() => !pauseSwitch.disabled);
    await startWizard();
    assert.equal(document.querySelector("#onlineServerAddressError"), null);
    await next();
    assert.ok(document.querySelector("#onlineServerAddressError"));
    await enterAddress();
    await next();
    assert.equal(document.querySelector("#onlineServerAddressError"), null);
    const address = "\\\\192.168.1.20\\server";
    const visibleSteps = () =>
      Array.from(
        dialog().querySelectorAll("[data-online-wizard-step]"),
        (element) => element.dataset.onlineWizardStep,
      );
    const addressInput = dialog().querySelector("#onlineServerAddress");
    assert.equal(addressInput.value, "192.168.1.20");
    assert.equal(addressInput.readOnly, true);
    assert.deepEqual(visibleSteps(), ["0", "1"]);
    await click(button("Back"));
    assert.equal(addressInput.readOnly, false);
    assert.deepEqual(visibleSteps(), ["0"]);
    await next();
    assert.equal(dialog().querySelector("#onlineServerPath").value, address);
    assert.equal(
      dialog().querySelector('[aria-current="step"] [data-online-wizard-step]')
        .dataset.onlineWizardStep,
      "1",
    );
    assert.equal(
      dialog().querySelectorAll(".online-server-wizard-row").length,
      4,
    );
    assert.equal(
      dialog().querySelectorAll(".online-server-wizard-content[inert]").length,
      2,
    );
    await click(button("Copy"));
    assert.equal(clipboard, address);
    assert.deepEqual(visibleSteps(), ["0", "1", "2"]);
    assert.match(
      dialog().querySelector('[aria-current="step"] .online-server-wizard-rail')
        .textContent,
      /onlineServerAuthorizeStep$/,
    );
    assert.equal(
      dialog().querySelector("#onlineServerPath").nextElementSibling,
      button("Copy"),
    );
    await click(button("Back"));
    copyBlocked = true;
    await click(button("Copy"));
    assert.deepEqual(visibleSteps(), ["0", "1"]);
    const pathInput = dialog().querySelector("#onlineServerPath");
    assert.equal(pathInput.selectionStart, 0);
    assert.equal(pathInput.selectionEnd, address.length);
    await next();
    assert.deepEqual(visibleSteps(), ["0", "1", "2"]);
    assert.equal(dialog().querySelector("#onlineServerPath"), pathInput);
    const illustration = dialog().querySelector(".online-server-illustration");
    assert.ok(
      illustration
        .closest('[aria-current="step"]')
        .querySelector(".online-server-wizard-icon"),
    );
    assert.ok(illustration.closest(".online-server-wizard-content"));
    assert.match(
      illustration.querySelector(
        ".online-server-illustration-toolbar .online-server-illustration-note",
      ).textContent,
      /^1settings\.onlineServerPickerPaste$/,
    );
    assert.match(
      illustration.querySelector(
        ".online-server-illustration-actions .online-server-illustration-note",
      ).textContent,
      /^2settings\.onlineServerPickerApprove$/,
    );
    assert.equal(
      illustration.querySelector(".online-server-illustration-address")
        .textContent,
      address,
    );
    assert.equal(
      illustration.querySelector(
        ".online-server-illustration-footer .online-server-illustration-confirm",
      ).textContent,
      "settings.onlineServerPickerConfirm",
    );
    assert.equal(illustration.querySelector("button, input"), null);
    const connect = () => button("AuthorizeShared");
    chooseDirectory("cancel");
    const previousCalls = pickerCalls.length;
    await click(connect());
    await waitFor(() =>
      /onlineServerTempUnavailable/.test(dialog().textContent),
    );
    assert.equal(pickerCalls.length, previousCalls);
    await click(connect());
    assert.equal(pickerCalls.at(-1).startIn, undefined);
    await act(async () =>
      document
        .getElementById("settingsPane")
        .dispatchEvent(new dom.window.Event("settings-tab-leave")),
    );
    assert.equal(dialog(), null);
    await startWizard();
    await enterAddress();
    await next();
    await next();
    chooseDirectory("cancel", true);
    const beforePreparing = pickerCalls.length;
    await click(connect());
    await waitFor(() => /onlineServerPickerReady/.test(dialog().textContent));
    assert.equal(pickerCalls.length, beforePreparing);
    const temporary = await runtime.getDirectoryHandle("temp");
    const fileName = "HWorkTime-连接-192.168.1.20.txt";
    const file = await (await temporary.getFileHandle(fileName)).getFile();
    assert.match(
      await file.text(),
      /^\\\\192\.168\.1\.20\\server\r\n\r\nsettings\.onlineServerGuide/,
    );
    navigator.userActivation.isActive = true;
    await click(connect());
    assert.ok(await temporary.isSameEntry(pickerCalls.at(-1).startIn));
    assert.equal(
      dialog().querySelector(".online-server-illustration-address").textContent,
      address,
    );
    chooseDirectory("wrong");
    await click(connect());
    await waitFor(() => !connect().disabled);
    assert.match(dialog().textContent, /onlineServerInvalidServer/);
    chooseDirectory("server");
    await click(connect());
    await waitFor(() => visibleSteps().includes("3"));
    assert.deepEqual(visibleSteps(), ["0", "1", "2", "3"]);
    const name = dialog().querySelector("#onlineSharedServerName");
    assert.equal(name.value, "");
    assert.equal(name.placeholder, "李四(192.168.1.20)");
    assert.equal(
      dialog().querySelector(
        '[data-online-wizard-step="2"] .online-server-authorized',
      ).textContent,
      "settings.onlineServerAuthorizeGrantedNamed李四",
    );
    assert.equal((await settings.readLobby()).directories.length, 1);
    await click(button("Finish"));
    await waitFor(() => !dialog());
    assert.equal(dialog(), null);
    assert.equal(
      document.querySelector(".online-folder-list strong").textContent,
      "李四(192.168.1.20)",
    );
    await waitFor(() => shareName() === "settings.onlineServerShareName李四");
    assert.equal(
      targetAddress(),
      "settings.onlineServerTargetAddress192.168.1.20",
    );
    const remove = online.querySelector("button.online-folder-remove");
    assert.equal(remove.textContent, "settings.onlineFolderRemove");
    assert.equal(
      remove.firstElementChild.querySelector("use").getAttribute("href"),
      "#icon-minus",
    );
    const edit = remove.previousElementSibling;
    await enterValue("#onlineNickname", "");
    assert.equal(edit.disabled, true);
    assert.equal(remove.disabled, true);
    await enterValue("#onlineNickname", "Previous");
    assert.equal(edit.disabled, false);
    assert.equal(remove.disabled, false);
    assert.equal(edit.textContent, "settings.onlineServerEdit");
    const peerStatus = online.querySelector(
      ".online-folder-list .online-server-status",
    );
    const nameField = ".online-folder-list input.online-server-card-title";
    await click(edit);
    assert.equal(peerStatus.dataset.serverStatus, "Available");
    assert.equal(document.activeElement, document.querySelector(nameField));
    await act(async () =>
      document.activeElement.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
        }),
      ),
    );
    assert.equal(document.querySelector(nameField), null);
    assert.equal(peerStatus.dataset.serverStatus, "Available");
    await startWizard();
    await enterAddress();
    await next();
    await next();
    chooseDirectory("server");
    const beforeConnect = pickerCalls.length;
    await click(connect());
    await waitFor(() => visibleSteps().includes("3"));
    assert.equal(pickerCalls.length, beforeConnect + 1);
    assert.ok(await temporary.isSameEntry(pickerCalls.at(-1).startIn));
    assert.deepEqual(await fs.readdir(temporary.folder), [fileName]);
    await enterValue("#onlineSharedServerName", "测试共享");
    await click(button("Finish"));
    await waitFor(() => !dialog());
    assert.equal(
      document.querySelector(".online-folder-list strong").textContent,
      "测试共享",
    );
    await waitFor(() => statuses().join() === "Available,Available");
    assert.equal(intervals.size, 2);
    const lobby = await settings.readLobby();
    const shared = lobby.directories.find(({ id }) => id !== lobby.ownId);
    const peer = shared.directory;
    const shareInfo = path.join(peer.folder, "server-info.json");
    await fs.unlink(shareInfo);
    await tick();
    assert.equal(shareName(), "settings.onlineServerShareName—");
    await fs.writeFile(shareInfo, JSON.stringify({ nickname: "主机新名称" }));
    await tick();
    assert.equal(shareName(), "settings.onlineServerShareName主机新名称");
    const permission = peer.queryPermission;
    const getDirectory = peer.getDirectoryHandle;
    await settings.setOwnPaused(true);
    peer.queryPermission = async () => "denied";
    await tick();
    await waitFor(() => statuses().join() === "Paused,Permission");
    const title = online.querySelector("strong.online-server-card-title");
    const titleSlot = title.parentElement;
    const cardGrid = titleSlot.parentElement;
    assert.ok(cardGrid.classList.contains("online-shared-server-heading"));
    assert.ok(titleSlot.nextElementSibling.matches(".online-server-status"));
    assert.equal(
      edit.closest(".online-server-card-actions").parentElement,
      cardGrid,
    );
    await click(edit);
    const input = document.querySelector(nameField);
    assert.equal(input.parentElement, titleSlot);
    assert.equal(input.className, title.className);
    assert.equal(input.value, "测试共享");
    assert.equal(edit.textContent, "settings.onlineServerConfirm");
    assert.equal(remove.disabled, true);
    await enterValue(nameField, "   ");
    assert.equal(edit.disabled, true);
    await enterValue(nameField, "  本机新名称  ");
    const resumePermissionCheck = Promise.withResolvers();
    peer.queryPermission = () => resumePermissionCheck.promise;
    await click(edit);
    await waitFor(() => !document.querySelector(nameField));
    assert.equal(peerStatus.dataset.serverStatus, "Permission");
    await act(async () => resumePermissionCheck.resolve("denied"));
    assert.equal(
      document.querySelector(".online-folder-list strong").textContent,
      "本机新名称",
    );
    assert.equal(edit.textContent, "settings.onlineServerEdit");
    assert.equal(remove.disabled, false);
    const renamed = (await settings.readLobby()).directories.find(
      ({ id }) => id === shared.id,
    );
    assert.equal(renamed.label, "本机新名称");
    assert.equal(renamed.address, shared.address);
    assert.ok(await renamed.directory.isSameEntry(peer));
    assert.equal(shareName(), "settings.onlineServerShareName主机新名称");
    assert.equal(
      targetAddress(),
      "settings.onlineServerTargetAddress192.168.1.20",
    );
    assert.ok(
      document
        .querySelector(".online-server-status")
        .textContent.endsWith("GuestsPaused"),
    );
    peer.queryPermission = permission;
    peer.getDirectoryHandle = async () => {
      throw unavailable();
    };
    await tick();
    await waitFor(() => statuses().join() === "Paused,Unavailable");
    await act(async () => {
      online.hidden = true;
    });
    await waitFor(() => intervals.size === 0);
    peer.getDirectoryHandle = getDirectory;
    await settings.setOwnPaused(false);
    await peer.getDirectoryHandle("paused", { create: true });
    await act(async () => {
      online.hidden = false;
    });
    await waitFor(() => statuses().join() === "Available,Paused");
    await peer.removeEntry("paused");
    const storedShare = async () =>
      (await settings.readLobby()).directories.find(
        ({ id }) => id === shared.id,
      );
    await click(remove);
    assert.equal(
      dialog().getAttribute("aria-label"),
      "settings.onlineServerRemovePrompt本机新名称",
    );
    assert.equal(
      dialog().parentElement,
      document.getElementById("sidebarContent"),
    );
    assert.ok(await storedShare());
    await click(dialog().querySelector("footer button"));
    assert.equal(dialog(), null);
    assert.ok(await storedShare());

    await click(remove);
    await act(async () =>
      document
        .getElementById("settingsPane")
        .dispatchEvent(new dom.window.Event("settings-tab-leave")),
    );
    assert.equal(dialog(), null);
    assert.ok(await storedShare());

    await click(remove);
    await click(dialog().querySelector('footer button[data-danger="true"]'));
    await waitFor(
      () => !dialog() && !online.querySelector(".online-folder-list"),
    );
    assert.equal(await storedShare(), undefined);
    await fs.writeFile(shareInfo, JSON.stringify({ nickname: "李四" }));
    await settings.saveServer(shared, "测试共享");
  } finally {
    await act(async () => view.unmount());
    dom.window.close();
    Object.assign(globalThis, original);
  }
}

async function verifyRuntimeStartup(runtime, settings) {
  const prepared = Promise.withResolvers();
  const WorkTimeApp = {
    services: {
      assets: { async script() {} },
      sharedFolderTransport: {
        ...settings,
        registerOwnServer(root) {
          const registration = settings.registerOwnServer(root);
          registration.then(prepared.resolve, prepared.reject);
          return registration;
        },
      },
    },
  };
  const database = {
    transaction() {
      const transaction = {
        objectStore: () => ({
          get() {
            const request = { result: { layoutVersion: 1, handle: runtime } };
            queueMicrotask(() => {
              request.onsuccess();
              transaction.oncomplete();
            });
            return request;
          },
        }),
      };
      return transaction;
    },
  };
  const indexedDB = {
    open() {
      const request = { result: database };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  const script = await fs.readFile(
    path.join(project, "assets/js/services/runtime-folder.js"),
    "utf8",
  );
  vm.runInNewContext(script, {
    WorkTimeApp,
    indexedDB,
    navigator: {},
    window: Object.assign(new EventTarget(), { showDirectoryPicker() {} }),
  });
  const timeout = setTimeout(
    () => prepared.reject(new Error("Startup did not prepare the server")),
    2000,
  );
  try {
    await WorkTimeApp.services.runtimeFolder.initialize();
    const lobby = await prepared.promise;
    assert.equal(WorkTimeApp.services.runtimeFolder.state.status, "available");
    assert.equal(
      lobby.directories.find(({ id }) => id === lobby.ownId).directory.name,
      serverDataName,
    );
    assert.equal(
      await WorkTimeApp.services.runtimeFolder.ensureOnlineServer(),
      lobby,
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function verifyInterface(runtime, remote, fleet, controls) {
  const dom = new JSDOM("<main></main>", { pretendToBeVisual: true });
  const { document } = dom.window;
  let hidden = false;
  Object.defineProperty(document, "hidden", { get: () => hidden });
  const abort = new dom.window.AbortController();
  const online = memoryStore();
  let lobby;
  let archiveWrites = 0;
  let registered;
  let setupCatalog;
  let guest;
  let hostSession;
  let selectedDirectory = runtime;
  let legacy;
  let directory;
  let otherDirectory;
  let guestSnapshot;
  const pickerCalls = [];
  const probeTimer = Symbol("probe timeout");
  let expireProbe;
  let runtimeReady = false;
  const WorkTimeApp = {
    games: {
      register(entry) {
        registered = entry;
      },
      createGameSetup(options) {
        setupCatalog = setupDouble(options, (tag) =>
          document.createElement(tag),
        );
        return setupCatalog;
      },
    },
    services: {
      runtimeFolder: {
        withLocalFiles: (action) =>
          runtimeReady ? action(runtime) : Promise.resolve(null),
        async ensureOnlineServer() {},
      },
      gameArchive: {
        keys: { "game-battleship": "battleship" },
        session: () => ({
          getItem: () => null,
          setItem: () => archiveWrites++,
        }),
      },
    },
    ui: { native: { createElement: (tag) => document.createElement(tag) } },
    i18n: {
      t: (key, params) =>
        key.split(".").at(-1) +
        (params?.code ?? params?.name ?? params?.address ?? params?.side ?? ""),
    },
  };
  const context = vm.createContext({
    WorkTimeApp,
    window: {
      showDirectoryPicker: async (options) => {
        pickerCalls.push(options);
        if (!selectedDirectory)
          throw new DOMException("Cancelled", "AbortError");
        return selectedDirectory;
      },
    },
    document,
    crypto,
    TextEncoder,
    structuredClone,
    AbortController: dom.window.AbortController,
    setTimeout(callback, delay) {
      if (delay !== 90000) return setTimeout(callback, delay);
      expireProbe = callback;
      return probeTimer;
    },
    clearTimeout(timer) {
      if (timer === probeTimer) expireProbe = undefined;
      else clearTimeout(timer);
    },
  });
  for (const file of [...files, "assets/js/games/battleship.js"])
    vm.runInContext(await fs.readFile(path.join(root, file), "utf8"), context, {
      filename: file,
    });
  const sessions = WorkTimeApp.services.gameOnlineSession;
  const openSession = sessions.open;
  sessions.open = (options) => (hostSession = openSession(options));
  WorkTimeApp.services.sharedFolderTransport.store = () => ({
    async read(key) {
      if (key === "battleship:lobby:v2") return lobby;
      if (key === "battleship:lobby") return legacy;
      return online.read(key);
    },
    async save(key, value) {
      if (key === "battleship:lobby:v2") lobby = value;
      else await online.save(key, value);
    },
  });
  const container = document.querySelector("main");
  const game = registered.create({ container, signal: abort.signal });
  const action = (id) => container.querySelector(`[data-action="${id}"]`);
  const waterColor = (board) =>
    container.querySelector(`.sea-${board}`).dataset.water;
  const scoreNames = () =>
    Array.from(
      container.querySelectorAll(".sea-scores strong"),
      (label) => label.textContent,
    );
  const setupPage = () => container.querySelector("#battleship-settings");
  const status = () =>
    setupPage().hidden
      ? container.querySelector("[data-online-status]")?.textContent
      : container.querySelector(".sea-online [role=status]")?.textContent;
  const ownFolder = () =>
    lobby.directories.find(({ id }) => id === lobby.ownId);
  const otherFolder = () =>
    lobby.directories.find(({ id }) => id !== lobby.ownId);
  const until = async (condition, attempts = 200) => {
    for (let tries = 0; tries < attempts; tries++) {
      if (condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.fail(
      "Game interface did not reach the requested state: " + status(),
    );
  };
  try {
    action("online").click();
    assert.equal(status(), "onlineStatusConfigureDirectory");
    assert.equal(action("online-directory"), null);
    assert.equal(action("online-create").hidden, true);
    assert.deepEqual(
      Array.from(setupCatalog.data.sections[0].fields, ({ id }) => id),
      ["size", "rule"],
    );
    assert.equal(
      setupCatalog.data.sections[0].content,
      container.querySelector(".sea-online"),
    );
    assert.equal(action("size-10").getAttribute("aria-pressed"), "true");
    assert.equal(action("single").getAttribute("aria-pressed"), "true");
    action("ai").click();
    const settings = WorkTimeApp.services.sharedFolderTransport;
    const legacyRoom = settings.newId();
    legacy = {
      directory: runtime,
      lastRoom: legacyRoom,
      lastRoomCode: "090",
      nickname: "Previous",
    };
    assert.equal((await settings.readLobby()).nickname, "Previous");
    assert.equal((await settings.readLobby()).directories.length, 0);
    assert.equal(
      settings.serverAddress("192.168.1.20").path,
      "\\\\192.168.1.20\\server",
    );
    for (const invalid of [
      "192.168.001.2",
      "256.1.2.3",
      "server",
      "192.168.1.2:80",
      "1.2.3",
    ])
      assert.equal(settings.serverAddress(invalid), null);
    await assert.rejects(settings.authorizeServer("192.168.1.20"), {
      code: "InvalidServer",
    });
    controls.failFolderAt = 7;
    await assert.rejects(
      settings.registerOwnServer(remote),
      /initialization failure/,
    );
    const remoteServer = await remote.getDirectoryHandle("server");
    const partial = [];
    for await (const name of remoteServer.keys()) partial.push(name);
    assert.equal(partial.length, 6);
    await settings.registerOwnServer(remote);
    const complete = [];
    for await (const name of remoteServer.keys()) complete.push(name);
    assert.equal(complete.length, 64);
    assert.ok(partial.every((name) => complete.includes(name)));
    otherDirectory = ownFolder().directory;
    selectedDirectory = remoteServer;
    assert.equal(
      (await settings.authorizeServer("192.168.1.20")).label,
      "Previous(192.168.1.20)",
    );
    await fs.unlink(path.join(otherDirectory.folder, "server-info.json"));
    assert.equal(
      (await settings.authorizeServer("192.168.1.20")).label,
      "server(192.168.1.20)",
    );
    await settings.saveNickname("张三");
    assert.equal(
      (await settings.authorizeServer("192.168.1.20")).label,
      "张三(192.168.1.20)",
    );
    await settings.saveNickname("李四");
    lobby.nickname = "Previous";
    if (published) await settings.registerOwnServer(runtime);
    else await verifyRuntimeStartup(runtime, settings);
    directory = ownFolder().directory;
    assert.equal(ownFolder().lastRoom, undefined);
    assert.equal(lobby.nickname, "Previous");
    assert.equal(await settings.ownPaused(), false);
    const server = await runtime.getDirectoryHandle("server");
    const names = [];
    for await (const name of server.keys()) names.push(name);
    assert.equal(names.length, 64);
    for (const name of names.filter((name) => name !== serverDataName)) {
      const decoy = await server.getDirectoryHandle(name);
      assert.equal((await decoy.keys().next()).done, true);
    }
    assert.equal(
      new Set(names.map((name) => name.toLowerCase())).size,
      names.length,
    );
    assert.ok(
      names.every((name) =>
        /^(?:[0-9A-Za-z]{8}-){7}[0-9A-Za-z]{8}$/.test(name),
      ),
    );
    names.sort(
      new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" })
        .compare,
    );
    assert.ok(
      names.indexOf(serverDataName) >= 24 &&
        names.indexOf(serverDataName) <= 39,
    );
    await settings.registerOwnServer(runtime);
    const sameNames = [];
    for await (const name of server.keys()) sameNames.push(name);
    assert.deepEqual(sameNames.sort(), names.sort());
    selectedDirectory = await remote.getDirectoryHandle("server");
    if (published) {
      const selected = await settings.authorizeServer("192.168.1.20");
      assert.equal(selected.label, "李四(192.168.1.20)");
      const registered = await settings.saveServer(selected, selected.label);
      const shared = registered.directories.find(({ address }) => address);
      await assert.rejects(settings.renameDirectory(shared.id, "  "), {
        code: "InvalidServerName",
      });
      await settings.renameDirectory(shared.id, " 测试共享 ");
    } else {
      lobby.nickname = undefined;
      await verifyAuthorizationDialog(
        settings,
        (choice, enableRuntime) => {
          if (enableRuntime) runtimeReady = true;
          selectedDirectory = {
            cancel: null,
            wrong: runtime,
            server: remoteServer,
          }[choice];
        },
        runtime,
        pickerCalls,
      );
    }
    selectedDirectory = remoteServer;
    const otherId = otherFolder().id;
    const again = await settings.authorizeServer("192.168.1.20");
    assert.equal(again.label, "测试共享");
    await settings.saveServer(again, again.label);
    assert.equal(otherFolder().id, otherId);
    assert.equal(lobby.directories.length, 2);
    assert.notEqual(ownFolder().label, otherFolder().label);
    lobby.nickname = undefined;
    action("online").click();
    await until(() => status() === "onlineStatusNicknameRequired");
    assert.equal(action("online-create").disabled, true);
    assert.equal(action("online-join").disabled, true);
    action("ai").click();
    await assert.rejects(settings.saveNickname("　 "), {
      code: "NicknameRequired",
    });
    await assert.rejects(settings.saveNickname("x".repeat(25)), {
      code: "NicknameRequired",
    });
    await settings.saveNickname("  Captain  ");
    assert.equal(lobby.nickname, "Captain");
    const unavailable = {
      id: settings.newId(),
      label: "Unavailable fixture",
      address: "192.168.1.21",
      nickname: "Previous host",
      directory: await remote.getDirectoryHandle("missing-layout", {
        create: true,
      }),
    };
    await settings.setOwnPaused(true);
    await otherDirectory.getDirectoryHandle("paused", { create: true });
    action("online").click();
    await until(() => status() === "onlineStatusPaused");
    const pausedChoices = container.querySelector(".sea-folder-group");
    assert.equal(pausedChoices.hidden, false);
    assert.equal(pausedChoices.querySelectorAll("input:disabled").length, 2);
    assert.equal(pausedChoices.querySelector("input:checked"), null);
    assert.equal(action("online-create").hidden, true);
    action("ai").click();
    await otherDirectory.removeEntry("paused");
    lobby.directories.push(unavailable);
    action("online").click();
    await until(() => status() === "onlineStatusDirectoryReady");
    assert.equal(
      action("online-resume").hidden,
      true,
      "A remembered number alone cannot be resumed",
    );
    const picker = container.querySelector(".sea-folder-group");
    const cards = Array.from(picker.querySelectorAll(".sea-folder-card"));
    const radios = cards.map((card) => card.querySelector("input[type=radio]"));
    const [ownRadio, remoteRadio, unavailableRadio] = radios;
    assert.ok(setupPage().contains(picker));
    assert.deepEqual(
      radios.map((radio) => radio.value),
      [ownFolder().id, otherFolder().id, unavailable.id],
    );
    assert.deepEqual(
      radios.map((radio) => radio.checked),
      [false, true, false],
    );
    assert.equal(container.querySelector(".sea-online select"), null);
    assert.equal(cards[1].querySelector("strong").textContent, "测试共享");
    assert.equal(
      cards[1].querySelector("input[aria-label], button, [contenteditable]"),
      null,
    );
    assert.equal(
      cards[1].querySelector(".sea-folder-choice use").getAttribute("href"),
      "#icon-check",
    );
    const badge = (index) =>
      cards[index].querySelector(".online-server-status");
    await until(
      () =>
        badge(0).dataset.serverStatus === "Paused" &&
        badge(1).dataset.serverStatus === "Available" &&
        badge(2).dataset.serverStatus === "Unavailable",
    );
    assert.equal(badge(0).textContent, "onlineServerStatusGuestsPaused");
    assert.equal(ownRadio.disabled, true);
    assert.equal(badge(2).textContent, "onlineServerStatusUnavailable");
    assert.match(
      cards[1].textContent,
      /onlineTargetHost李四.*onlineServerTargetAddress192\.168\.1\.20/,
    );
    assert.match(
      cards[2].textContent,
      /onlineTargetHostPrevious host.*onlineServerTargetAddress192\.168\.1\.21/,
    );
    assert.equal(cards[2].hidden, false);
    assert.equal(unavailableRadio.disabled, true);
    unavailableRadio.click();
    cards[0].click();
    assert.deepEqual(
      radios.map((radio) => radio.checked),
      [false, true, false],
    );
    await settings.setOwnPaused(false);
    await until(() => badge(0).dataset.serverStatus === "Available", 350);
    assert.equal(ownRadio.disabled, false);
    ownRadio.click();
    assert.deepEqual(
      radios.map((radio) => radio.checked),
      [true, false, false],
    );
    await settings.removeDirectory(unavailable.id);
    const diagnostics = container.querySelector(".sea-online-diagnostics");
    assert.equal(diagnostics.open, false);
    assert.equal(
      diagnostics.querySelector("summary").textContent,
      "onlineDiagnostics",
    );
    assert.ok(diagnostics.contains(action("online-write-probe")));
    assert.ok(diagnostics.contains(action("online-read-probe")));
    const probeStatus = () =>
      diagnostics.querySelector("[role=status]").textContent;
    diagnostics.open = true;
    action("online-write-probe").click();
    await until(() => probeStatus() === "onlineStatusProbeWritten");
    diagnostics.querySelector("input").value = diagnostics
      .querySelector("output")
      .textContent.slice("onlineProbe".length);
    action("online-read-probe").click();
    await until(() => probeStatus() === "onlineStatusProbeRead");
    const watchProbe = action("online-watch-probe");
    watchProbe.click();
    await until(() => probeStatus() === "onlineStatusProbeWatchUnsupported");
    let observer;
    context.FileSystemObserver = class {
      constructor(callback) {
        this.notify = (changes) => callback(changes);
        observer = this;
      }
      async observe(handle) {
        assert.equal(handle.folder, path.join(directory.folder, "probes"));
        this.listening = true;
      }
      disconnect() {
        this.listening = false;
      }
    };
    const startWatching = async () => {
      watchProbe.click();
      await until(() => probeStatus() === "onlineStatusProbeWatching");
      assert.equal(watchProbe.textContent, "onlineCancelProbeWatch");
      const code = diagnostics
        .querySelector("output")
        .textContent.slice("onlineProbe".length);
      assert.match(code, /^[a-f0-9]{32}$/);
      return code;
    };
    const peer = WorkTimeApp.services.sharedFolderTransport.open(directory, {
      guest: true,
    });
    const change = (code) => ({
      type: "appeared",
      relativePathComponents: [code + ".json"],
    });
    const notifiedCode = await startWatching();
    await peer.writeProbe(notifiedCode);
    observer.notify([change("0".repeat(32)), { type: "unknown" }]);
    assert.equal(probeStatus(), "onlineStatusProbeWatching");
    observer.notify([change(notifiedCode)]);
    await until(() => probeStatus() === "onlineStatusProbeNotified");
    assert.equal(observer.listening, false);
    assert.equal(expireProbe, undefined);

    const missedCode = await startWatching();
    await peer.writeProbe(missedCode);
    expireProbe();
    await until(() => probeStatus() === "onlineStatusProbeNoNotice");
    assert.equal(observer.listening, false);

    await startWatching();
    expireProbe();
    await until(() => probeStatus() === "onlineStatusProbeMissing");
    const cancelledCode = await startWatching();
    watchProbe.click();
    assert.equal(observer.listening, false);
    assert.equal(expireProbe, undefined);
    diagnostics.querySelector("input").value = cancelledCode.toUpperCase();
    action("online-send-probe").click();
    await until(() => probeStatus() === "onlineStatusProbeSent");
    assert.equal(await peer.readProbe(cancelledCode), true);
    observer.notify([change(cancelledCode)]);
    assert.equal(probeStatus(), "onlineStatusProbeSent");
    assert.equal(status(), "onlineStatusDirectoryReady");
    assert.equal(diagnostics.open, true);
    diagnostics.open = false;
    action("online-create").click();
    await until(
      () =>
        status() === "onlineStatusWaitingPlayer" &&
        action("online-enter").hidden,
    );
    const { lastRoom: savedRoom, lastRoomCode: savedCode } = ownFolder();
    assert.match(savedCode, /^[2-9A-HJ-NP-Z]{3}$/);
    assert.match(savedRoom, /^[a-f0-9]{32}$/);
    await settings.registerOwnServer(runtime);
    assert.equal(ownFolder().lastRoom, savedRoom);
    assert.equal(
      container.querySelector(".sea-online output").textContent,
      "onlineCode" + savedCode,
    );
    assert.equal(container.querySelector(".sea-room-join input").maxLength, 3);
    assert.equal(container.querySelector(".sea-play").hidden, true);
    assert.equal(action("online-start").disabled, true);
    assert.equal(action("online-enter").hidden, true);
    action("online-leave").click();
    assert.equal(document.activeElement, ownRadio);
    await until(() => !action("online-resume").hidden);
    assert.equal(container.querySelector(".sea-resume-card").hidden, false);
    assert.equal(
      container.querySelector(".sea-resume-room").textContent,
      "onlineCode" + savedCode,
    );
    action("online-resume").click();
    await until(() => status() === "onlineStatusWaitingForReturn");
    assert.equal(action("online-enter").disabled, true);
    action("online-enter").click();
    assert.equal(setupPage().hidden, false);
    const protocol = WorkTimeApp.games.battleshipOnline;
    guest = openSession({
      transport: WorkTimeApp.services.sharedFolderTransport.open(directory, {
        guest: true,
      }),
      store: memoryStore(),
      game: protocol,
      roomId: await WorkTimeApp.services.sharedFolderTransport
        .open(directory)
        .resolveRoomCode(savedCode),
      mode: "join",
      nickname: "Sailor",
      onChange(snapshot) {
        guestSnapshot = snapshot;
      },
    });
    // The game controller pauses local interaction when another browser covers the window.
    hidden = true;
    game.pause();
    document.dispatchEvent(new dom.window.Event("visibilitychange"));
    await guest.start();
    await settings.setOwnPaused(true);
    await guest.syncNow();
    assert.equal(guestSnapshot.status, "Paused");
    await guest.submit({ type: "ready", fleet });
    assert.ok(!guestSnapshot.view.state.ready[1]);
    await settings.setOwnPaused(false);
    await until(() => guestSnapshot.status === "Connected");
    assert.ok(!guestSnapshot.view.state.ready[1]);
    hidden = false;
    game.resume();
    document.dispatchEvent(new dom.window.Event("visibilitychange"));
    await until(() => !action("online-start").disabled);
    assert.match(
      container.querySelector(".sea-online-players").textContent,
      /Captain.*Sailor/,
    );
    assert.ok(container.querySelector('[data-action="online-kick"]'));
    action("online-start").click();
    await until(
      () =>
        guestSnapshot.view.locked &&
        !action("online-enter").hidden &&
        !action("online-enter").disabled,
    );
    action("online-enter").click();
    assert.equal(setupPage().hidden, true);
    assert.equal(waterColor("deploy"), "blue");
    assert.equal(
      container.querySelectorAll(".sea-deploy [data-cell]").length,
      100,
    );
    action("ready").click();
    await until(
      () => !action("ready") && !!container.querySelector(".sea-target"),
    );
    assert.equal(waterColor("own"), "blue");
    assert.equal(waterColor("target"), "green");
    assert.deepEqual(scoreNames(), ["Captain", "Sailor"]);
    await guest.submit({ type: "ready", fleet });
    await until(() => status() === "onlineStatusYourTurn");
    assert.equal(
      container.querySelectorAll(".sea-own .sea-ship-slot").length,
      5,
    );
    assert.ok(!container.querySelector(".sea-play .sea-online-players"));
    action("setup").click();
    assert.equal(action("online-sync").hidden, false);
    action("online-sync").click();
    await until(() => status() === "onlineStatusYourTurn");
    action("resume").click();
    const target = container.querySelector('.sea-target [data-cell="0"]');
    const other = container.querySelector('.sea-target [data-cell="1"]');
    const shotStatus = container.querySelector(".sea-status strong");
    target.click();
    assert.ok(target.hasAttribute("data-pending-shot"));
    assert.equal(target.dataset.mark, "water");
    assert.equal(shotStatus.textContent, "onlineStatusSendingShot");
    assert.equal(other.getAttribute("aria-disabled"), "true");
    other.click();
    await until(() => status() === "onlineStatusTheirTurn");
    assert.equal(target.dataset.mark, "hit");
    assert.equal(target.hasAttribute("data-pending-shot"), false);
    assert.equal(other.dataset.mark, "water");
    assert.equal(
      container.querySelectorAll(".sea-target .sea-ship-slot").length,
      0,
    );
    action("setup").click();
    action("online-leave").click();
    await until(() => !container.querySelector(".sea-resume-card").hidden);
    assert.match(
      container.querySelector(".sea-resume-card").textContent,
      /Sailor/,
    );
    remoteRadio.click();
    assert.deepEqual(
      radios.map((radio) => radio.checked),
      [false, true, false],
    );
    assert.equal(action("online-resume").hidden, true);
    const shared = settings.open(otherDirectory);
    const differentRoom = idForCode(savedCode, settings.newId());
    assert.equal(await shared.reserveRoomCode(differentRoom), savedCode);
    await shared.createRoom(differentRoom, {
      roomId: differentRoom,
      creator: settings.newId(),
      protocol: 2,
      hostName: "Remote Captain",
      game: protocol.id,
      rules: protocol.rules,
      config: protocol.config,
    });
    action("size-12").click();
    action("streak").click();
    assert.equal(action("size-12").getAttribute("aria-pressed"), "true");
    assert.equal(action("streak").getAttribute("aria-pressed"), "true");
    const roomCode = container.querySelector(".sea-room-join input");
    roomCode.value = savedCode.toLowerCase();
    action("online-join").click();
    await until(() =>
      /onlineJoinPreview/.test(
        container.querySelector(".sea-online").textContent,
      ),
    );
    assert.equal(otherFolder().lastRoom, undefined);
    action("online-join").click();
    await until(() => status() === "onlineStatusPlace");
    assert.equal(otherFolder().lastRoom, differentRoom);
    assert.equal(ownFolder().lastRoom, savedRoom);
    assert.equal(picker.disabled, true);
    assert.equal(remoteRadio.matches(":disabled"), true);
    assert.equal(action("size-12").hidden, true);
    action("online-enter").click();
    assert.equal(waterColor("deploy"), "green");
    assert.equal(
      container.querySelectorAll(".sea-deploy [data-cell]").length,
      100,
    );
    action("ready").click();
    await until(
      () => !action("ready") && !!container.querySelector(".sea-target"),
    );
    assert.equal(waterColor("own"), "green");
    assert.equal(waterColor("target"), "blue");
    assert.deepEqual(scoreNames(), ["Captain", "Remote Captain"]);
    action("setup").click();
    action("online-leave").click();
    action("online-create").click();
    await until(() => status() === "onlineStatusWaitingPlayer");
    const expandedRoom = await shared.readRoom(otherFolder().lastRoom);
    assert.equal(expandedRoom.roomId, otherFolder().lastRoom);
    assert.deepEqual({ ...expandedRoom.config }, { size: 12, rule: "streak" });
    assert.equal(ownFolder().lastRoom, savedRoom);
    guest.dispose();
    guest = openSession({
      transport: shared,
      store: memoryStore(),
      game: protocol,
      roomId: expandedRoom.roomId,
      mode: "join",
      nickname: "Sailor",
      onChange(snapshot) {
        guestSnapshot = snapshot;
      },
    });
    await guest.start();
    await until(() => !action("online-start").disabled);
    action("online-start").click();
    await until(
      () =>
        guestSnapshot.view.locked &&
        !action("online-enter").hidden &&
        !action("online-enter").disabled,
    );
    action("online-enter").click();
    assert.equal(
      container.querySelectorAll(".sea-deploy [data-cell]").length,
      144,
    );
    assert.equal(
      container.querySelectorAll(".sea-deploy .sea-ship-slot").length,
      7,
    );
    action("ready").click();
    await until(() => !!container.querySelector(".sea-target"));
    const expandedFleet = [
      [139, 140, 141, 142, 143],
      [0, 1, 2, 3],
      [24, 25, 26, 27],
      [48, 49, 50],
      [72, 73, 74],
      [96, 97, 98],
      [120, 121],
    ];
    await guest.submit({ type: "ready", fleet: expandedFleet });
    await until(() => status() === "onlineStatusYourTurn");
    assert.equal(
      container.querySelectorAll(".sea-target [data-cell]").length,
      144,
    );
    for (const [cell, mark, nextStatus] of [
      [143, "hit", "onlineStatusYourTurn"],
      [132, "miss", "onlineStatusTheirTurn"],
    ]) {
      const target = container.querySelector(
        `.sea-target [data-cell="${cell}"]`,
      );
      target.click();
      await until(
        () =>
          status() === "onlineStatusWaitingResult" ||
          target.dataset.mark === mark,
      );
      await guest.syncNow();
      await until(
        () => target.dataset.mark === mark && status() === nextStatus,
      );
    }

    const verify = protocol.verify;
    let verifyCalls = 0;
    let allowVerification;
    const verificationGate = new Promise((resolve) => {
      allowVerification = resolve;
    });
    protocol.verify = async (room, match) => {
      verifyCalls++;
      const result = await verify(room, match);
      await verificationGate;
      return result;
    };
    const hostRecord = await online.read("room:" + expandedRoom.roomId);
    const hostFleet = hostRecord.privateState.fleet.flat();
    const miss = Array.from({ length: 144 }, (_, cell) => cell).find(
      (cell) => !hostFleet.includes(cell),
    );
    const fire = (session, cell) =>
      session.submit({
        type: "shot",
        cell,
        head: guestSnapshot.view.state.head,
      });
    await guest.syncNow();
    await fire(guest, miss);
    await hostSession.syncNow();
    await guest.syncNow();
    const targetBoard = container.querySelector(".sea-target");
    for (const cell of expandedFleet.flat().filter((cell) => cell !== 143)) {
      await fire(hostSession, cell);
      await guest.syncNow();
      await hostSession.syncNow();
    }
    const ending = () => container.querySelector(".sea-result");
    await until(() => status() === "onlineStatusPendingVerification");
    assert.equal(
      targetBoard.querySelector("[data-final-shot]").dataset.impact,
      "sunk",
    );
    await until(() => verifyCalls === 1);
    await new Promise((resolve) => setTimeout(resolve, 720));
    assert.equal(ending().hidden, true);
    assert.equal(container.querySelector(".sea-board-result"), null);
    assert.equal(container.querySelector("[data-result-animation]"), null);
    allowVerification();
    await until(() => !ending().hidden);
    assert.equal(container.querySelector(".sea-target"), targetBoard);
    assert.deepEqual(scoreNames(), ["Captain", "Sailor"]);
    assert.equal(ending().textContent, "resultVictoryresultWinnerCaptain");
    assert.equal(
      container.querySelector(
        '.sea-own .sea-board-result[data-outcome="victory"]',
      ).textContent,
      "resultVictory",
    );
    assert.equal(targetBoard.querySelector(".sea-board-result"), null);
    assert.ok(
      container.querySelector(
        '[data-outcome="victory"][data-result-animation]',
      ),
    );
    assert.equal(verifyCalls, 1);

    guest.dispose();
    action("setup").click();
    action("online-leave").click();
    await until(() => !action("online-resume").hidden);
    assert.equal(action("online-resume").textContent, "onlineViewResult");
    action("online-resume").click();
    await until(() => setupPage().hidden && ending() && !ending().hidden);
    assert.equal(ending().textContent, "resultVictoryresultWinnerCaptain");
    assert.ok(
      container.querySelector(
        '.sea-own .sea-board-result[data-outcome="victory"]',
      ),
    );
    assert.equal(container.querySelector("[data-result-animation]"), null);
    assert.equal(container.querySelector("[data-impact]"), null);

    protocol.verify = async () => "VerificationFailed";
    action("setup").click();
    action("online-leave").click();
    await until(() => !action("online-resume").hidden);
    action("online-resume").click();
    await until(
      () => setupPage().hidden && status() === "onlineStatusVerificationFailed",
    );
    assert.equal(ending().hidden, true);
    assert.equal(container.querySelector("[data-result-animation]"), null);
    protocol.verify = verify;
    action("setup").click();
    action("online-leave").click();
    assert.equal(remoteRadio.checked, true);
    await otherDirectory.getDirectoryHandle("paused", { create: true });
    await until(() => badge(1).dataset.serverStatus === "Paused", 350);
    assert.equal(remoteRadio.disabled, true);
    assert.deepEqual(
      radios.map((radio) => radio.checked),
      [true, false, false],
    );
    await otherDirectory.removeEntry("paused");
    action("ai").click();
    assert.equal(container.querySelector(".sea-online"), null);
    assert.equal(archiveWrites, 0);
    await settings.removeDirectory(otherFolder().id);
    assert.equal(lobby.directories.length, 1);
    assert.equal(ownFolder().lastRoom, savedRoom);
    action("size-10").click();
    action("single").click();
    action("start").click();
    assert.equal(
      container.querySelectorAll(".sea-deploy [data-cell]").length,
      100,
    );
  } finally {
    guest?.dispose();
    abort.abort();
    game.dispose();
    dom.window.close();
  }
}

async function verifyCleanup(base, transfer, sessions, game, finishedRoomId) {
  const folder = path.join(base, "cleanup-fixture");
  await fs.mkdir(folder);
  const day = 86400000;
  const created = Math.floor(Date.now() / 1000) * 1000;
  const controls = { permission: true, fileTime: created };
  const transport = transfer.open(diskDirectory(folder, controls));
  const roomId = idForCode("M7K", transfer.newId());
  const creator = transfer.newId();
  const code = await transport.reserveRoomCode(roomId);
  const room = {
    roomId,
    code,
    creator,
    protocol: 3,
    hostName: "Captain",
    game: game.id,
    rules: game.rules,
    config: game.config,
  };
  await transport.createRoom(roomId, room);
  function roomFile(name) {
    return path.join(folder, "rooms", roomId, name);
  }
  async function sweep(time) {
    controls.fileTime = time;
    while (await sessions.cleanupRooms(transport, game, time)) {
      // Each call covers at most ten directory entries.
    }
  }
  await sweep(created + 29 * 60000);
  await assert.rejects(fs.access(roomFile("retirement-candidate.json")), {
    code: "ENOENT",
  });
  await sweep(created + 31 * 60000);
  await fs.access(roomFile("retirement-candidate.json"));
  assert.equal(await transport.resolveRoomCode(code), roomId);
  controls.fileTime = created + 12 * 3600000;
  await transport.writePresence(roomId, creator);
  await sweep(created + 25 * 3600000);
  assert.equal(
    await transport.resolveRoomCode(code),
    roomId,
    "A returning player resets the grace period",
  );
  const retireAt = created + 50 * 3600000;
  await sweep(retireAt);
  await assert.rejects(transport.readRoom(roomId), { code: "RoomRetired" });
  await assert.rejects(transport.writePresence(roomId, creator), {
    code: "RoomRetired",
  });
  await assert.rejects(transport.resolveRoomCode(code), {
    code: "RoomMissing",
  });
  const replacementId = idForCode(code, transfer.newId());
  assert.equal(await transport.reserveRoomCode(replacementId), code);
  await transport.createRoom(replacementId, { ...room, roomId: replacementId });
  await sweep(retireAt + 29 * day);
  await fs.access(roomFile("room.json"));
  // Keep the replacement active through the old room's purge.
  controls.fileTime = retireAt + 30 * day;
  await transport.writePresence(replacementId, creator);
  await sweep(retireAt + 30 * day);
  await assert.rejects(fs.access(roomFile("room.json")), { code: "ENOENT" });
  assert.equal(await transport.resolveRoomCode(code), replacementId);
  assert.equal((await transport.readRoom(replacementId)).roomId, replacementId);

  const ongoingAt = retireAt + 31 * day;
  const activeRoomId = idForCode("T9Q", transfer.newId());
  const activeCode = await transport.reserveRoomCode(activeRoomId);
  const activeRoom = { ...room, roomId: activeRoomId, code: activeCode };
  controls.fileTime = ongoingAt;
  await transport.createRoom(activeRoomId, activeRoom);
  await transport.writeRecord(activeRoomId, {
    eventId: transfer.newId(),
    roomId: activeRoomId,
    actorId: transfer.newId(),
    seat: 1,
    slot: "join",
    type: "join",
    parentId: null,
    payload: "Sailor",
  });
  await transport.setLifecycle(activeRoom, "active");
  await sweep(ongoingAt + 6 * day);
  assert.equal(await transport.resolveRoomCode(activeCode), activeRoomId);
  const activeFiles = path.join(folder, "rooms", activeRoomId);
  await assert.rejects(
    fs.access(path.join(activeFiles, "retirement-candidate.json")),
    { code: "ENOENT" },
  );
  await sweep(ongoingAt + 7 * day);
  await fs.access(path.join(activeFiles, "retirement-candidate.json"));
  await sweep(ongoingAt + 8 * day);
  await assert.rejects(transport.readRoom(activeRoomId), {
    code: "RoomRetired",
  });

  const finishAt = ongoingAt + 9 * day;
  const source = path.join(base, "rooms", finishedRoomId);
  const destination = path.join(folder, "rooms", finishedRoomId);
  await fs.cp(source, destination, { recursive: true });
  const finished = await transport.readRoom(finishedRoomId);
  await fs.cp(
    path.join(base, "room-codes", finished.code),
    path.join(folder, "room-codes", finished.code),
    { recursive: true },
  );
  for (const relative of ["lifecycle.json", "events", "presence"]) {
    const entry = path.join(destination, relative);
    const names = relative.endsWith(".json")
      ? [entry]
      : (await fs.readdir(entry)).map((name) => path.join(entry, name));
    for (const file of names)
      await fs.utimes(file, finishAt / 1000, finishAt / 1000);
  }
  await sweep(finishAt + day - 1000);
  await assert.rejects(
    fs.access(path.join(destination, "retirement-candidate.json")),
    { code: "ENOENT" },
  );
  await sweep(finishAt + day);
  await fs.access(path.join(destination, "retirement-candidate.json"));
  await sweep(finishAt + 2 * day);
  await assert.rejects(transport.readRoom(finishedRoomId), {
    code: "RoomRetired",
  });
}

async function verifyLocalRoomCleanup() {
  const source = await fs.readFile(path.join(root, files[1]), "utf8");
  const { indexedDB } = historyDatabase();
  const held = new Set();
  const locks = {
    async request(name, options, work) {
      const token = { name };
      held.add(token);
      try {
        return await (work ?? options)();
      } finally {
        held.delete(token);
      }
    },
    async query() {
      return { held: [...held], pending: [] };
    },
  };
  function tab() {
    const WorkTimeApp = { services: {} };
    vm.runInNewContext(source, {
      WorkTimeApp,
      indexedDB,
      crypto,
      navigator: { locks: globalThis.navigator?.locks ?? locks },
    });
    return WorkTimeApp.services.sharedFolderTransport;
  }
  const host = tab(),
    guest = tab(),
    store = host.store();
  const room = (i) => i.toString(16).padStart(32, "0");
  const lobbyKey = "battleship:lobby:v2";
  await store.save(lobbyKey, {
    directories: [
      {
        id: "own",
        lastRoom: room(0),
        gameRooms: { chess: { lastRoom: room(1) } },
      },
      { id: "remote", address: "10.0.0.1" },
    ],
  });
  for (let i = 0; i < 24; i++) {
    await store.save("room:" + room(i), { seat: 0 });
    await store.save("room:" + room(i) + ":operations", { items: [] });
  }
  const first = await host.enterRoom("remote", room(2), "222", "go");
  const second = await guest.enterRoom("remote", room(2), "222", "go");
  await first();
  for (const i of [20, 23, 18, 22, 23, 21])
    await guest.rememberRoom("remote", room(i), "333", "go");
  await store.save("untouched", { value: 42 });
  const orphan = "room:" + room(25) + ":operations";
  await store.save(orphan, { items: [] });
  assert.equal(await guest.cleanupLocalRooms(), true);
  assert.equal(await guest.cleanupLocalRooms(), false);
  const keep = new Set([0, 1, 2, 21, 23, 22, 18]);
  for (let i = 0; i < 24; i++) {
    const key = "room:" + room(i);
    for (const part of [
      key,
      key + ":operations",
      "revision:" + key,
      "revision:" + key + ":operations",
    ])
      assert.equal(!!(await store.read(part)), keep.has(i), part);
  }
  assert.equal(await store.read(orphan), undefined);
  assert.equal(await store.read("revision:" + orphan), undefined);
  assert.deepEqual(await store.read("untouched"), { value: 42 });
  await second();
  await guest.cleanupLocalRooms();
  assert.ok(await store.read("room:" + room(2)));
  assert.equal(await store.read("room:" + room(18)), undefined);
  assert.deepEqual(
    (await store.read(lobbyKey)).recentRooms,
    [2, 21, 23, 22].map(room),
  );
}

async function main() {
  await verifyLocalRoomCleanup();
  if (published) {
    const read = async (file) => fs.readFile(path.join(root, file), "utf8");
    let definition;
    vm.runInNewContext(await read("assets/js/games/catalog.js"), {
      WorkTimeApp: {
        games: {
          define(entries) {
            definition = entries.find(({ id }) => id === "game-battleship");
          },
        },
      },
    });
    assert.deepEqual(Array.from(definition.rules), files);
    const manifest = JSON.parse(await read("resource-manifest.json"));
    for (const file of [...files, definition.source, definition.style])
      assert.ok(manifest.resources[file], file);
    const gameCss = await read("assets/css/game-session.css");
    assert.match(gameCss, /\.sea-folder-list\s*\{[^}]*grid-template-columns:/);
    assert.match(
      gameCss,
      /\.sea-folder-card:has\(\.sea-folder-radio:disabled\)\s*\{[^}]*cursor:\s*default/,
    );
    assert.match(
      gameCss,
      /\.sea-folder-radio:checked\s*~\s*\.sea-folder-choice use\s*\{[^}]*display:\s*inline/,
    );
    assert.match(
      gameCss,
      /\.sea-folder-card \.online-server-status\s*\{[^}]*grid-area:\s*2\s*\/\s*2/,
    );
    const workspace = JSON.parse(await read("workspace/.vite/manifest.json"));
    const workspaceEntry = workspace["src/workspace-entry.ts"];
    const settingsId = "src/workspace/SettingsPane.tsx";
    assert.ok(
      [
        workspaceEntry,
        ...workspaceEntry.imports.map((key) => workspace[key]),
      ].some((chunk) => chunk.dynamicImports?.includes(settingsId)),
      "The workspace can load the settings entry",
    );
    assert.match(
      await read("workspace/" + workspace[settingsId].file),
      /settings\.onlineShareGuideOpen/,
    );
    const settingsCss = await read("assets/css/settings-pane.css");
    assert.match(settingsCss, /\.online-server-card\s*\{/);
    assert.match(
      settingsCss,
      /\.online-server-status\[data-server-status=["']?Unavailable/,
    );
    assert.match(settingsCss, /\.online-share-guide-highlight\b/);
    assert.match(
      settingsCss,
      /@container online-share-guide\s*\(min-width:\s*740px\)\s*\{\s*\.online-share-guide-steps\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/,
    );
    for (const [scene, width, height] of [
      ["explorer", 1274, 839],
      ["advanced", 807, 616],
      ["access", 1008, 614],
      ["run", 401, 234],
    ])
      assert.match(
        settingsCss,
        new RegExp(
          `\\.online-share-guide-scene--${scene}\\{aspect-ratio:\\s*${width}\\s*/\\s*${height}\\b`,
        ),
      );
    const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
    const locales = Object.fromEntries(languages.map((locale) => [locale, {}]));
    const i18n = vm.createContext({
      WorkTimeApp: { data: { locales, localeGroups: {} } },
    });
    for (const locale of languages) {
      vm.runInContext(
        await read(`assets/js/locales/runtime/${locale}.js`),
        i18n,
      );
      assert.ok(locales[locale]["settings.onlineFolderChoose"], locale);
      assert.ok(locales[locale]["settings.onlineNickname"], locale);
      assert.ok(locales[locale]["settings.onlineNicknameSave"], locale);
      assert.ok(locales[locale]["settings.moreOnline"], locale);
      assert.ok(locales[locale]["settings.onlineServerPickerAddress"], locale);
      assert.ok(locales[locale]["settings.onlineServerAddShared"], locale);
      assert.ok(locales[locale]["settings.onlineServerAddLocation"], locale);
      for (const key of [
        "Button",
        "Open",
        "FolderHelp",
        "EnableHelp",
        "AllowHelp",
        "AddressHelp",
        "Run",
        "RunOpen",
      ])
        assert.ok(locales[locale]["settings.onlineShareGuide" + key], locale);
      assert.ok(locales[locale]["settings.onlineServerNameRequired"], locale);
      assert.ok(locales[locale]["settings.onlineServerEdit"], locale);
      assert.ok(locales[locale]["settings.onlineServerConfirm"], locale);
      assert.match(
        locales[locale]["settings.onlineServerRemovePrompt"],
        /\{name\}/,
        locale,
      );
      assert.match(
        locales[locale]["settings.onlineServerShareName"],
        /\{name\}/,
        locale,
      );
      assert.match(
        locales[locale]["settings.onlineServerTargetAddress"],
        /\{address\}/,
        locale,
      );
      assert.ok(
        locales[locale]["settings.onlineServerAuthorizeShared"],
        locale,
      );
      assert.ok(
        locales[locale]["settings.onlineServerStatusAvailable"],
        locale,
      );
    }
    for (const locale of languages) {
      vm.runInContext(
        await read(`assets/js/locales/runtime/games/${locale}.js`),
        i18n,
      );
      assert.ok(
        locales[locale]["games.battleship.onlineStatusVerified"],
        locale,
      );
      assert.ok(locales[locale]["games.battleship.onlineStatusPaused"], locale);
      assert.ok(
        locales[locale]["games.battleship.onlineStatusProbeNoNotice"],
        locale,
      );
      assert.match(
        locales[locale]["games.battleship.onlineTargetHost"],
        /\{name\}/,
        locale,
      );
    }
    assert.equal(
      JSON.parse(await read(".worktime-installed-version")).version,
      require("../../../package.json").version,
    );
  }
  const WorkTimeApp = { games: {}, services: {} };
  let nextPoll;
  let poll;
  let presenceTime = 0;
  const context = vm.createContext({
    WorkTimeApp,
    crypto,
    TextEncoder,
    structuredClone,
    performance: { now: () => presenceTime },
    setTimeout(callback, delay) {
      nextPoll = delay;
      poll = callback;
    },
    clearTimeout() {},
  });
  for (const file of files)
    vm.runInContext(await fs.readFile(path.join(root, file), "utf8"), context, {
      filename: file,
    });
  const { sharedFolderTransport: transfer, gameOnlineSession: sessions } =
    WorkTimeApp.services;
  const game = WorkTimeApp.games.battleshipOnline;
  const folder = await fs.mkdtemp(
    path.join(os.tmpdir(), "hworktime-battleship-"),
  );
  const controls = { permission: true, failNext: false };
  const transport = transfer.open(diskDirectory(folder, controls));
  const secondTransport = transfer.open(diskDirectory(folder, controls));
  const alive = new Set();
  function client(
    mode,
    roomId,
    store = memoryStore(),
    activeTransport = transport,
    nickname = mode === "create" ? "Captain" : "Sailor",
    roomCode,
  ) {
    let snapshot;
    const session = sessions.open({
      transport: activeTransport,
      store,
      game,
      roomId,
      mode,
      nickname,
      roomCode,
      config: game.config,
      onChange(value) {
        snapshot = value;
      },
    });
    alive.add(session);
    return {
      start: () => session.start(),
      sync: () => session.syncNow(),
      stop: () => session.stop(),
      submit: (action) => session.submit(action),
      close() {
        session.dispose();
        alive.delete(session);
      },
      get data() {
        return snapshot;
      },
      get match() {
        return snapshot.view.state;
      },
      get status() {
        return snapshot.status;
      },
      store,
    };
  }
  const fleet = [
    [0, 1, 2, 3, 4],
    [20, 21, 22, 23],
    [40, 41, 42],
    [60, 61, 62],
    [80, 81],
  ];
  const fire = (side, cell) =>
    side.submit({ type: "shot", cell, head: side.match.head });

  async function verifyLiveSync() {
    const observers = [];
    context.FileSystemObserver = class {
      constructor(notify) {
        this.notify = notify;
      }
      async observe(handle) {
        assert.equal(handle.name, "events");
        observers.push(this);
      }
      disconnect() {
        this.disconnected = true;
      }
      emit(type, eventId) {
        this.notify([
          { type, relativePathComponents: eventId ? [eventId + ".json"] : [] },
        ]);
      }
    };
    async function until(predicate, message) {
      const deadline = Date.now() + 5000;
      while (!predicate()) {
        assert.ok(Date.now() < deadline, message);
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }
    const roomId = transfer.newId();
    const host = client("create", roomId);
    const guest = client("join", roomId, memoryStore(), secondTransport);
    try {
      await host.start();
      await until(() => observers.length === 1, "Host should observe events");
      await guest.start();
      await until(() => observers.length === 2, "Guest should observe events");
      observers[0].emit("appeared", guest.data.view.accepted[0].eventId);
      await until(
        () => host.data.view.actors[1],
        "An event notification should wake a waiting room without a timer",
      );

      await host.submit({ type: "ready", fleet });
      assert.equal(nextPoll, 175, "Waiting for the opponent's fleet");
      await guest.submit({ type: "ready", fleet });
      assert.equal(nextPoll, 175, "Waiting for the opponent's first shot");
      await host.sync();
      await guest.sync();
      await host.sync();
      assert.equal(nextPoll, 1000, "Waiting for this player's own shot");
      controls.eventReads = controls.eventStats = controls.eventScans = 0;
      await poll();
      assert.equal(controls.eventScans, 0);
      assert.equal(controls.eventStats, 0, "A warm poll targets the next shot");
      assert.equal(controls.eventReads, 0);

      await fire(host, 0);
      assert.equal(nextPoll, 175, "Waiting for the opponent's next shot");
      const resultPoll = poll;
      controls.eventReads = controls.eventScans = 0;
      observers[1].emit("appeared", host.match.head);
      await until(
        () => guest.match.charts[0].marks[0] === "hit",
        "The receiver calculates the attack from the exchanged fleet",
      );
      assert.equal(
        controls.eventReads,
        1,
        "Receiver reads exactly one attack event",
      );
      assert.equal(
        controls.eventScans,
        0,
        "Receiver directly locates the attack",
      );
      observers[0].emit("errored");
      assert.equal(observers[0].disconnected, true);
      controls.eventStats = 0;
      await resultPoll();
      assert.equal(host.match.charts[0].marks[0], "hit");
      assert.equal(controls.eventStats, 0, "No result file is needed");
      assert.equal(nextPoll, 175, "Waiting for the opponent's next shot");
      guest.stop();
      assert.equal(observers[1].disconnected, true);
    } finally {
      host.close();
      guest.close();
      delete context.FileSystemObserver;
    }
  }

  try {
    const roomWithZeroCode = "0".repeat(32);
    const anotherRoom = idForCode("K7M", transfer.newId());
    const legacy = path.join(folder, "room-codes", "000");
    await fs.mkdir(legacy, { recursive: true });
    const legacyValue = { roomId: roomWithZeroCode };
    await fs.writeFile(
      path.join(legacy, roomWithZeroCode + ".json"),
      JSON.stringify({
        value: legacyValue,
        checksum: await transfer.digest(JSON.stringify(legacyValue)),
      }),
    );
    assert.equal(await secondTransport.reserveRoomCode(anotherRoom), "K7M");
    assert.equal(
      await secondTransport.resolveRoomCode("000"),
      roomWithZeroCode,
    );
    assert.equal(await transport.resolveRoomCode("k7m"), anotherRoom);
    await assert.rejects(transport.resolveRoomCode("0O1"), {
      code: "RoomCode",
    });
    await assert.rejects(transport.resolveRoomCode("1"), { code: "RoomCode" });
    // Preserve both claims when two hosts reserve the same number concurrently.
    const collision = path.join(
      folder,
      "room-codes",
      "000",
      anotherRoom + ".json",
    );
    await fs.writeFile(collision, "{}");
    await assert.rejects(transport.resolveRoomCode("000"), {
      code: "RoomCodeConflict",
    });
    assert.equal(await transport.resolveRoomCode("K7M"), anotherRoom);
    for (const [writer, reader] of [
      [transport, secondTransport],
      [secondTransport, transport],
    ]) {
      const probe = transfer.newId();
      await writer.writeProbe(probe);
      assert.equal(await reader.readProbe(probe), true);
    }
    const roomId = transfer.newId();
    const unnamed = client(
      "create",
      transfer.newId(),
      memoryStore(),
      transport,
      "",
    );
    await unnamed.start();
    assert.equal(unnamed.status, "NicknameRequired");
    unnamed.close();
    const code = await transport.reserveRoomCode(roomId);
    let a = client("create", roomId, memoryStore(), transport, "Captain", code);
    await a.start();
    assert.equal(nextPoll, 1000, "Waiting for an opponent");
    const duplicate = client(
      "join",
      roomId,
      memoryStore(),
      secondTransport,
      "  ＣＡＰＴＡＩＮ  ",
    );
    await duplicate.start();
    assert.equal(duplicate.status, "NicknameTaken");
    assert.equal((await transport.listRecords(roomId)).records.length, 0);
    duplicate.close();
    const b = client("join", roomId, duplicate.store, secondTransport);
    await b.start();
    assert.equal(nextPoll, 1000, "Both players still placing fleets");
    assert.equal(a.data.local.seat, 0);
    assert.equal(b.data.local.seat, 1);
    assert.notEqual(a.data.local.actorId, b.data.local.actorId);
    assert.deepEqual(Array.from(b.data.view.names), ["Captain", "Sailor"]);
    await a.sync();
    assert.equal(
      a.data.peerActive,
      false,
      "A single pulse could have been left by a closed tab",
    );
    presenceTime += 1500;
    await b.sync();
    await a.sync();
    assert.equal(
      a.data.peerActive,
      true,
      "A changing pulse confirms the opponent is present",
    );
    presenceTime += 5000;
    await a.sync();
    assert.equal(
      a.data.peerActive,
      false,
      "A pulse that stops changing expires",
    );

    await a.submit({ type: "ready", fleet });
    assert.equal(nextPoll, 175, "Waiting for the second fleet");
    await b.submit({ type: "ready", fleet });
    assert.equal(nextPoll, 175, "Waiting for the opponent's first shot");
    await a.sync();
    await b.sync();
    await a.sync();
    const preBattle = await transport.listRecords(roomId);
    controls.eventReads = controls.eventScans = 0;
    await a.start();
    assert.equal(controls.eventScans, 1);
    assert.equal(
      controls.eventReads,
      0,
      "Warm scans read metadata, not unchanged event bodies",
    );
    assert.equal(
      await sessions.checkResume({ transport, store: a.store, game, roomId }),
      "Ready",
    );
    assert.equal(
      await sessions.checkResume({
        transport,
        store: memoryStore(),
        game,
        roomId,
      }),
      "Unavailable",
    );
    const missingFleet = memoryStore();
    const saveKey = "room:" + roomId;
    await missingFleet.save(saveKey, {
      ...(await a.store.read(saveKey)),
      privateState: null,
    });
    assert.equal(
      await sessions.checkResume({
        transport,
        store: missingFleet,
        game,
        roomId,
      }),
      "Unavailable",
    );
    assert.deepEqual(
      Array.from(preBattle.records, (record) => record.value.type).sort(),
      ["fleet", "fleet", "join", "ready", "ready"],
    );
    assert.ok(
      preBattle.records
        .filter(({ value }) => value.type === "ready")
        .every(({ value }) => /^[a-f0-9]{64}$/.test(value.payload)),
    );
    const earlyReady = sessions.replay(
      a.data.room,
      preBattle.records.filter(({ value }) => value.type !== "join"),
      game,
    );
    assert.equal(earlyReady.conflict, false);
    assert.equal(earlyReady.waiting, true);
    assert.equal(earlyReady.state.ready[1], null);

    controls.permission = false;
    assert.equal(
      await sessions.checkResume({ transport, store: a.store, game, roomId }),
      "Permission",
    );
    await a.sync();
    assert.equal(a.status, "Permission");
    controls.permission = true;
    await a.start();

    controls.failNext = true;
    await fire(a, 0);
    assert.equal(a.status, "IO");
    assert.equal(nextPoll, 1000, "I/O retries retain the standard backoff");
    const pending = a.data.local.pending.eventId;
    await b.sync();
    assert.equal(b.status, "Sync");
    const saved = a.store;
    a.close();
    a = client("resume", roomId, saved);
    await a.start();
    assert.equal(a.status, "Connected");
    assert.equal(a.match.head, pending);
    assert.equal(a.match.charts[0].marks[0], "hit");
    a.stop();
    await b.sync();
    assert.equal(b.match.charts[0].marks[0], "hit");
    assert.equal(b.match.turn, 1);
    controls.eventScans = controls.eventReads = 0;
    await fire(b, 90);
    assert.equal(
      controls.eventScans,
      0,
      "Opening fire directly checks the expected event",
    );
    assert.equal(
      controls.eventReads,
      0,
      "Normal shot does not read its own event back",
    );
    assert.equal(b.match.history.at(-1).cell, 90);
    assert.equal(
      a.match.head,
      pending,
      "Paused player has not processed the next shot",
    );
    await a.start();
    await b.sync();
    assert.equal(a.match.charts[1].marks[90], "miss");

    const waters = [
      91, 92, 93, 94, 95, 96, 97, 98, 99, 10, 11, 12, 13, 14, 15, 16, 17, 18,
    ];
    for (const [index, target] of fleet.flat().slice(1).entries()) {
      await fire(a, target);
      await b.sync();
      await a.sync();
      if (a.match.winner !== null) break;
      await fire(b, waters[index]);
      await a.sync();
      await b.sync();
    }
    await b.sync();
    await a.sync();
    assert.equal(a.match.winner, 0);
    assert.equal(
      await sessions.checkResume({ transport, store: a.store, game, roomId }),
      "Finished",
    );
    assert.equal(nextPoll, 1000, "Battle finished");
    assert.equal(b.match.winner, 0);
    assert.equal(a.match.history.length, 33);
    assert.equal(
      JSON.stringify(a.match.history),
      JSON.stringify(b.match.history),
    );
    assert.equal(await game.verify(a.data.room, a.match), "Verified");
    const shotRecords = (await transport.listRecords(roomId)).records.filter(
      ({ value }) => value.type === "shot",
    );
    assert.equal(shotRecords.length, a.match.history.length);
    assert.ok(
      shotRecords.every(
        ({ value }) => value.eventId === game.eventId(a.data.room, value),
      ),
    );
    assert.equal(
      (await transport.listRecords(roomId)).records.some(
        ({ value }) => value.type === "shot-result",
      ),
      false,
    );
    const badFleet = structuredClone(a.data.view);
    badFleet.state.revealed[0].payload.salt = transfer.newId();
    await assert.rejects(game.validateView(a.data.room, badFleet), {
      code: "Conflict",
    });
    const obsolete = transfer.newId();
    const obsoleteCode = await transport.reserveRoomCode(obsolete);
    await transport.createRoom(obsolete, {
      ...a.data.room,
      roomId: obsolete,
      code: obsoleteCode,
      rules: 1,
    });
    const retained = transfer.newId();
    const retainedCode = await transport.reserveRoomCode(retained);
    await transport.createRoom(retained, {
      ...a.data.room,
      roomId: retained,
      code: retainedCode,
      game: "gomoku",
      rules: 1,
    });
    while (await sessions.cleanupRooms(transport, game)) {}
    await assert.rejects(fs.access(path.join(folder, "rooms", obsolete)), {
      code: "ENOENT",
    });
    await assert.rejects(transport.resolveRoomCode(obsoleteCode), {
      code: "RoomMissing",
    });
    assert.equal((await transport.readRoom(retained)).game, "gomoku");
    await verifyCleanup(folder, transfer, sessions, game, roomId);
    await verifyLiveSync();
    const unrevealed = structuredClone(a.data.view);
    unrevealed.state.revealed[0] = null;
    assert.equal(
      await game.verify(a.data.room, unrevealed.state),
      "PendingVerification",
    );
    const tampered = structuredClone(a.match);
    tampered.history[0].result.result = "miss";
    assert.equal(
      await game.verify(a.data.room, tampered),
      "VerificationFailed",
    );
    const replayed = sessions.replay(
      a.data.room,
      (await transport.listRecords(roomId)).records.reverse(),
      game,
    );
    assert.equal(replayed.state.winner, 0);
    assert.equal(replayed.waiting, false);

    const progress = a.match.history.length;
    const records = (await transport.listRecords(roomId)).records;
    const first = records.find(({ value }) => value.slot === "shot:1").value;
    const firstFile = path.join(
      folder,
      "rooms",
      roomId,
      "events",
      ...(a.data.room.protocol === 4 ? [first.eventId[0]] : []),
      first.eventId + ".json",
    );
    const bytes = await fs.readFile(firstFile);
    const stableTime = Math.floor(Date.now() / 1000);
    await fs.utimes(firstFile, stableTime, stableTime);
    const auditCache = new Map();
    await transport.listRecords(roomId, auditCache);
    const changedFirst = { ...first, payload: 5 };
    const changedBytes = JSON.stringify({
      checksum: await transfer.digest(JSON.stringify(changedFirst)),
      value: changedFirst,
    });
    assert.equal(Buffer.byteLength(changedBytes), bytes.length);
    await fs.writeFile(firstFile, changedBytes);
    await fs.utimes(firstFile, stableTime, stableTime);
    const cached = await transport.listRecords(roomId, auditCache);
    assert.equal(
      cached.records.find(({ value }) => value.eventId === first.eventId).value
        .payload,
      first.payload,
    );
    const audited = await transport.listRecords(roomId, auditCache, true);
    assert.equal(
      audited.records.find(({ value }) => value.eventId === first.eventId).value
        .payload,
      5,
    );
    await fs.writeFile(firstFile, bytes);
    await fs.unlink(firstFile);
    await a.sync();
    assert.equal(a.status, "Sync");
    assert.equal(
      a.match.history.length,
      progress,
      "A missing read freezes the last confirmed state",
    );
    const recovered = client("resume", roomId, a.store);
    await recovered.start();
    assert.equal(
      recovered.status,
      "Sync",
      "Confirmed history was persisted across restart",
    );
    recovered.close();
    await fs.writeFile(firstFile, bytes);

    await transport.writeRecord(roomId, {
      ...first,
      eventId: transfer.newId(),
      payload: 5,
    });
    await a.sync();
    await b.sync();
    for (const side of [a, b]) {
      assert.equal(side.status, "Conflict");
      assert.equal(
        side.match.history.length,
        0,
        "Late fork rolls back to the common prefix",
      );
    }

    const otherId = transfer.newId();
    const host = client("create", otherId);
    await host.start();
    const guest = client("join", otherId);
    await guest.start();
    const guestEvent = guest.data.view.accepted.find(
      (value) => value.type === "join",
    );
    await transport.writeRecord(otherId, {
      ...guestEvent,
      eventId: transfer.newId(),
      actorId: transfer.newId(),
    });
    await host.sync();
    assert.equal(host.status, "Conflict");
    assert.equal(host.data.view.actors[1], undefined);

    const invalidId = transfer.newId();
    await transport.createRoom(invalidId, {
      ...a.data.room,
      roomId: invalidId,
      protocol: 99,
    });
    const oldClient = client("join", invalidId);
    await oldClient.start();
    assert.equal(oldClient.status, "Version");
    assert.equal((await transport.listRecords(invalidId)).records.length, 0);

    const partialRoom = transfer.newId();
    const controlsA = { permission: true, failNext: true };
    const controlsB = { permission: true, failNext: false };
    const gate = Promise.withResolvers();
    let arrivals = 0;
    function simultaneousReady(device) {
      const connection = transfer.open(diskDirectory(folder, device));
      return {
        ...connection,
        async writeRecord(room, record, fresh) {
          if (record.type === "ready" && arrivals < 2) {
            if (++arrivals === 2) gate.resolve();
            await gate.promise;
          }
          return connection.writeRecord(room, record, fresh);
        },
      };
    }
    const partialA = client(
      "create",
      partialRoom,
      memoryStore(),
      simultaneousReady(controlsA),
    );
    const partialB = client(
      "join",
      partialRoom,
      memoryStore(),
      simultaneousReady(controlsB),
    );
    await partialA.start();
    await partialB.start();
    controlsB.failNext = true;
    await Promise.all(
      [partialA, partialB].map((side) => side.submit({ type: "ready", fleet })),
    );
    const beforeRepair = await transport.listRecords(partialRoom);
    assert.deepEqual(
      Array.from(beforeRepair.incomplete).sort(),
      [
        partialA.data.local.pending.eventId,
        partialB.data.local.pending.eventId,
      ].sort(),
    );
    await partialA.sync();
    await partialB.sync();
    await partialA.sync();
    for (const side of [partialA, partialB]) {
      assert.equal(side.status, "Connected");
      assert.ok(side.match.ready.every(Boolean));
      assert.equal(side.data.local.pending, null);
    }
    assert.equal(
      (await transport.listRecords(partialRoom)).incomplete.length,
      0,
    );

    const otherPath = path.join(folder, "other", path.basename(folder));
    await fs.mkdir(otherPath, { recursive: true });
    await verifyInterface(
      diskDirectory(folder, controls),
      diskDirectory(otherPath, controls),
      fleet,
      controls,
    );
    console.log(
      "Battleship multiplayer entry, probes, full two-player match, recovery, verification and conflicts passed.",
    );
  } finally {
    for (const session of alive) session.dispose();
    await fs.rm(folder, { recursive: true, force: true });
  }
}

main().catch((failure) => {
  console.error(failure);
  process.exitCode = 1;
});
