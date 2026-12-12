"use strict";
// Static contrast of design tokens. No assumptions about blended images,
// overlays, or the actual text rasterized by a particular platform.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const postcss = require("postcss");
const { JSDOM } = require("jsdom");
const { readWorkspaceCss } = require("../../lib/vite-entry-css.cjs");
const base = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const read = (file) => fs.readFileSync(path.join(base, file), "utf8");
const site = (file) => read((published ? "_site/" : "") + file);

// Run only classic initialization in an isolated document. No modules,
// resources or network are loaded by the DOM. Capture the boot requests.
async function verifyPaint() {
  const { window } = new JSDOM(site("index.html"), {
    url: "https://example.test/worktime/",
  });
  const { document, localStorage } = window;
  const context = vm.createContext({
    document,
    window,
    localStorage,
    location: { protocol: "file:" },
    navigator: { languages: ["zh-CN"], language: "zh-CN" },
    URL,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
    AbortController,
  });
  const key = "worktime.themePaintCache";
  localStorage.setItem(key, "rose");
  const requested = [];
  document.head.append = (tag) => requested.push(tag.src || tag.href);
  const scripts = [...document.querySelectorAll("script[src]")];
  function evaluate(deferred) {
    for (const script of scripts.filter((tag) => tag.defer === deferred)) {
      const file = script.getAttribute("src").split("?")[0];
      Object.defineProperty(document, "currentScript", {
        configurable: true,
        value: script,
      });
      vm.runInContext(site(file), context, { filename: file });
    }
  }
  try {
    evaluate(false);
    const app = vm.runInContext("WorkTimeApp", context);
    assert.equal(document.documentElement.dataset.theme, "pink");
    assert.equal(
      localStorage.getItem(key),
      "rose",
      "Startup never writes a paint preference",
    );
    assert.equal(app.i18n, undefined);
    assert.equal(app.data.locales, undefined);
    assert.equal(
      app.services.preferences.readTheme(() => {
        throw Error("unavailable");
      }),
      "green",
    );
    localStorage.setItem(key, "blue");
    evaluate(true);
    await app.i18n.ready;
    assert.equal(document.documentElement.dataset.theme, "blue");
    assert.equal(document.documentElement.lang, "zh-CN");
    assert.equal(
      requested.filter((url) => url.includes("workspace-file.min.js")).length,
      1,
    );
    assert.equal(app.services.preferences.page.state.language, "zh-CN");
    const update = () =>
      window.dispatchEvent(
        new window.StorageEvent("storage", { key, storageArea: localStorage }),
      );
    localStorage.setItem(key, "slate");
    update();
    assert.equal(document.documentElement.dataset.theme, "black");
    app.ui.theme.dispose();
    localStorage.setItem(key, "green");
    update();
    assert.equal(
      document.documentElement.dataset.theme,
      "black",
      "Disposed theme no longer repaints",
    );
    app.services.preferences.page.dispose();
  } finally {
    window.close();
  }
}

function verifyCatalogs() {
  const data = {};
  const locales = {
    "zh-TW": "zh_TW",
    "zh-HK": "zh_HK",
    ko: "ko_KR",
    ja: "ja_JP",
  };
  for (const id of ["zh-CN", "en", ...Object.keys(locales)]) {
    vm.runInNewContext(site("assets/js/locales/runtime/" + id + ".js"), {
      WorkTimeApp: { data },
    });
    const messages = Object.entries(data.locales[id]).filter(([key]) =>
      key.startsWith("runtimeFolder."),
    );
    assert(messages.length >= 83, id);
    assert(
      messages.every(([, text]) => text.trim()),
      id,
    );
    if (locales[id])
      assert.deepEqual(
        JSON.parse(JSON.stringify(data.controlLocales[id])),
        require("antd/lib/locale/" + locales[id]).default,
      );
  }
}
const app = { domain: {} };
vm.runInNewContext(read("assets/js/domain/preferences.js"), {
  WorkTimeApp: app,
});
const { themes, isTheme } = app.domain.preferences;
const styles = postcss.parse(
  published
    ? read("_site/assets/css/site.css") +
        "\n" +
        readWorkspaceCss(path.join(base, "_site/workspace"))
    : [
        read("assets/css/tokens.css"),
        read("assets/css/base.css"),
        read("src/styles/foundation.css"),
        read("src/styles/tokens.css"),
      ].join("\n"),
);

function rgb(hex) {
  assert.match(hex, /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i);
  return (
    hex.length === 4
      ? [...hex.slice(1)].map((v) => v + v)
      : hex.slice(1).match(/../g)
  ).map((v) => parseInt(v, 16));
}
function luminance(hex) {
  const [r, g, b] = rgb(hex)
    .map((c) => c / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function verify(label, text, surface) {
  const a = luminance(text),
    b = luminance(surface);
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  assert(ratio >= 4.5, `${label} ${text} on ${surface} = ${ratio.toFixed(2)}`);
  return ratio;
}
const palettes = new Map([["green", {}]]);
let controlFocus = false,
  fieldFocus = false;
styles.walkRules((rule) => {
  if (
    rule.selector.includes(":focus-visible") &&
    rule.nodes.some(
      (node) =>
        node.prop === "outline" && node.value.includes("var(--ui-focus"),
    )
  ) {
    if (rule.selector.includes("button")) controlFocus = true;
    if (
      rule.selector.includes(".time-input") &&
      rule.selector.includes(".date-input")
    )
      fieldFocus = true;
  }
  for (const selector of rule.selectors) {
    const id =
      selector === ":root"
        ? "green"
        : selector.match(/^:root\[data-theme=["']?([\w-]+)["']?\]$/)?.[1];
    if (!id) continue;
    if (!palettes.has(id)) palettes.set(id, {});
    for (const { prop, value } of rule.nodes)
      if (prop?.startsWith("--")) palettes.get(id)[prop] = value;
  }
});
assert(
  controlFocus && fieldFocus,
  "Keyboard focus needs both visible controls and composite field shells",
);
const defaults = palettes.get("green");
assert.equal(defaults["--theme-text-muted"], "var(--muted)");
for (const { id, color } of themes)
  assert.deepEqual(
    rgb(palettes.get(id)["--accent"]),
    rgb(color),
    "Theme picker matches " + id,
  );
for (const [id, values] of palettes) {
  assert(isTheme(id), id);
  const tokens = { ...defaults, ...values };
  for (const name of ["--ink", "--muted", "--accent"])
    verify(id + " " + name, tokens[name], tokens["--paper"]);
}
const roles = [
  "notice",
  ...[
    "neutral",
    "success",
    "warning",
    "planned",
    "info",
    "danger",
    "muted",
  ].map((role) => "badge-" + role),
];
const ratios = roles.map((role) =>
  verify(role, defaults[`--ui-${role}-text`], defaults[`--ui-${role}-surface`]),
);
verifyCatalogs();
verifyPaint()
  .then(() => {
    console.log(
      `Theme tokens · ${themes.length} active palettes · ${palettes.size - themes.length} aliases · ${roles.length} status pairs (min ${Math.min(...ratios).toFixed(2)}:1) · keyboard focus, first paint and six locales passed.`,
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
