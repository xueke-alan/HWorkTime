"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
let compiled = ts.transpileModule(
  fs.readFileSync(
    path.join(root, "src/workspace/day-actions-motion.ts"),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
if (process.argv.includes("--published")) {
  const directory = path.join(root, "_site/workspace/assets");
  for (const file of fs
    .readdirSync(directory)
    .filter((file) => file.endsWith(".js"))) {
    const source = fs.readFileSync(path.join(directory, file), "utf8");
    if (!source.includes("cancelDayActionsTransition")) continue;
    const program = acorn.parse(source, {
      ecmaVersion: "latest",
      sourceType: "module",
    });
    const names = new Map();
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (
        node.type === "Property" &&
        ["transitionDayActions", "cancelDayActionsTransition"].includes(
          node.key?.name,
        )
      )
        names.set(node.key.name, node.value);
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === "object") visit(value);
      }
    }
    visit(program);
    if (names.size !== 2) continue;
    for (const [key, value] of names) {
      if (value.type === "Identifier")
        names.set(
          key,
          program.body.find(
            (node) =>
              node.type === "FunctionDeclaration" &&
              node.id.name === value.name,
          ),
        );
    }
    const cancel = names.get("cancelDayActionsTransition");
    const transition = names.get("transitionDayActions");
    if (!cancel || !transition) continue;
    const map = source
      .slice(cancel.body.start, cancel.body.end)
      .match(/([\w$]+)\.get\(/)?.[1];
    assert(map, "Published day-actions controller retains its effect map");
    compiled =
      `const ${map} = new WeakMap();\n` +
      source.slice(cancel.start, cancel.end) +
      "\n" +
      `exports.cancelDayActionsTransition = ${cancel.id.name};\n` +
      `exports.transitionDayActions = (${source.slice(transition.start, transition.end)});`;
    break;
  }
  assert.match(
    compiled,
    /^const [\w$]+ = new WeakMap\(\);/,
    "Published workspace exports both day-actions controllers",
  );
}
const flush = () => new Promise(setImmediate);
function fixture() {
  const effects = [],
    timers = new Map(),
    captured = {},
    reveals = [],
    focusRequests = [];
  let sequence = 0,
    reduced = false;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    setTimeout(callback) {
      const id = ++sequence;
      timers.set(id, callback);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  });
  const document = {
    hidden: false,
    timeline: { currentTime: 42 },
    defaultView: { matchMedia: () => ({ matches: reduced }) },
  };
  function glyph(id, firstIcon = false) {
    return {
      id,
      classList: { contains: (name) => name === "ant-btn-icon" && firstIcon },
      closest: () => (firstIcon ? {} : null),
      animate(frames, options) {
        let finish;
        const effect = {
          id,
          frames,
          options,
          cancelled: false,
          finished: new Promise((resolve) => {
            finish = resolve;
          }),
          finish: () => finish(),
          cancel() {
            this.cancelled = true;
            finish();
          },
        };
        effects.push(effect);
        return effect;
      },
    };
  }
  const normalGlyphs = [
    glyph("leaveIcon", true),
    ...[
      "leaveLabel",
      "resetIcon",
      "resetLabel",
      "sourceIcon",
      "sourceLabel",
    ].map((id) => glyph(id)),
  ];
  const panelGlyphs = [
    "value",
    "unit",
    "fullIcon",
    "fullLabel",
    "doneIcon",
    "doneLabel",
  ].map((id) => glyph(id));
  const normal = {
    hidden: false,
    isConnected: true,
    ownerDocument: document,
    parentElement: {
      style: {
        setProperty(name, value) {
          captured[name] = value;
        },
      },
    },
    querySelector: () => ({
      getBoundingClientRect: () => ({
        left: 119,
        top: 211,
        width: 14,
        height: 14,
      }),
    }),
    getBoundingClientRect: () => ({ left: 100, top: 200 }),
    querySelectorAll: () => normalGlyphs,
  };
  const panel = { hidden: true, querySelectorAll: () => panelGlyphs };
  const request = (open, instant = false) =>
    exports.transitionDayActions(
      normal,
      panel,
      open,
      (allowFocus = true) => {
        normal.hidden = open;
        panel.hidden = !open;
        reveals.push(open);
        focusRequests.push(allowFocus);
        assert.notEqual(
          normal.hidden,
          panel.hidden,
          "Exactly one group is visible",
        );
      },
      instant,
    );
  return {
    effects,
    captured,
    reveals,
    focusRequests,
    normal,
    panel,
    document,
    timers,
    normalGlyphs,
    request,
    reduce() {
      reduced = true;
    },
    cancel: (settle) => exports.cancelDayActionsTransition(normal, settle),
    async finish() {
      effects.filter((e) => !e.cancelled).forEach((e) => e.finish());
      await flush();
    },
    async timeout() {
      [...timers.values()][0]();
      await flush();
    },
  };
}
async function main() {
  const f = fixture();
  f.request(true);
  assert.equal(
    f.normal.hidden,
    false,
    "Outgoing text fades before swapping surfaces",
  );
  assert.equal(f.effects.length, 5);
  assert(f.effects.every((effect) => effect.startTime === 42));
  assert.equal(f.captured["--day-leave-icon-left"], "19px");
  assert.equal(f.captured["--day-leave-icon-top"], "11px");
  assert.equal(f.captured["--day-leave-icon-width"], "14px");
  f.document.timeline.currentTime = 162;
  await f.finish();
  assert.equal(f.panel.hidden, false);
  assert.equal(f.effects.length, 11);
  assert(f.effects.slice(5).every((effect) => effect.startTime === 162));
  assert(
    f.effects.some(
      (e) =>
        e.id === "unit" &&
        e.frames[0].opacity === 0 &&
        e.frames[1].opacity === 1,
    ),
  );
  for (const effect of f.effects) {
    assert(
      !["leaveIcon", "button", "inputSurface", "group"].includes(effect.id),
    );
    assert(
      effect.frames.every(
        (frame) => Object.keys(frame).length === 1 && "opacity" in frame,
      ),
    );
  }
  await f.finish();
  assert.equal(f.timers.size, 0);
  assert(f.effects.every((e) => e.cancelled));
  f.request(false);
  await f.finish();
  assert.equal(f.normal.hidden, false);
  await f.finish();
  assert.deepEqual(f.reveals, [true, false]);

  const rapid = fixture();
  rapid.request(true);
  rapid.request(false);
  await rapid.finish();
  assert.deepEqual(
    rapid.reveals,
    [false],
    "An interrupted open must never reveal stale input",
  );
  assert.equal(rapid.timers.size, 0);
  rapid.request(true);
  await rapid.finish();
  rapid.request(false);
  await rapid.finish();
  await rapid.finish();
  assert.equal(rapid.panel.hidden, true);
  assert(rapid.effects.every((e) => e.cancelled));

  const systemPreference = fixture();
  systemPreference.reduce();
  systemPreference.request(true);
  assert.ok(systemPreference.effects.length > 0);
  await systemPreference.finish();
  await systemPreference.finish();
  assert.equal(systemPreference.panel.hidden, false);
  assert.equal(systemPreference.timers.size, 0);

  for (const mode of ["instant", "hidden", "unavailable", "throw"]) {
    const test = fixture();
    if (mode === "hidden") test.document.hidden = true;
    if (mode === "unavailable") test.normalGlyphs[1].animate = undefined;
    if (mode === "throw")
      test.normalGlyphs[2].animate = () => {
        throw Error("unavailable");
      };
    test.request(true, mode === "instant");
    assert.equal(
      test.panel.hidden,
      false,
      mode + " reaches the requested state",
    );
    assert.equal(test.timers.size, 0);
    assert(test.effects.every((e) => e.cancelled));
  }
  const fallback = fixture();
  fallback.request(true);
  await fallback.timeout();
  assert.equal(fallback.panel.hidden, false);
  await fallback.timeout();
  assert.equal(fallback.timers.size, 0);
  const navigation = fixture();
  navigation.request(true);
  navigation.cancel(true);
  assert.deepEqual(navigation.focusRequests, [false]);
  assert.equal(navigation.panel.hidden, false);
  await navigation.finish();
  assert.deepEqual(navigation.reveals, [true]);
  navigation.request(false, true);
  await navigation.finish();
  assert.equal(navigation.panel.hidden, true);
  const disposed = fixture();
  disposed.request(true);
  disposed.cancel();
  await disposed.finish();
  assert.equal(disposed.reveals.length, 0);
  const detached = fixture();
  detached.request(true);
  detached.normal.isConnected = false;
  await detached.finish();
  assert.equal(detached.reveals.length, 0);
  console.log(
    "Day actions motion verified: content-only fades, fixed leave icon, unit reveal, interruption, navigation, fallback and disposal without a browser.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
