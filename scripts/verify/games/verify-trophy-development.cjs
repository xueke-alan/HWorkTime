"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const compiled = ts.transpileModule(
  fs.readFileSync(
    path.resolve(__dirname, "../../../src/games/trophy-development.ts"),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
);
let development = true;
class Target {
  constructor(editing = false) {
    this.editing = editing;
  }
  closest() {
    return this.editing ? {} : null;
  }
}
const api = {};
vm.runInNewContext(compiled.outputText, {
  exports: api,
  Element: Target,
  WorkTimeApp: { isDevelopmentEnabled: () => development },
});
const original = ["bronze", "silver", "gold"].map((tier) => ({
  tier,
  unlocked: false,
  target: 1,
  requirementKey: "requirement",
}));
const copy = (value) => JSON.parse(JSON.stringify(value));
let current = original;
for (let index = 0; index < 3; index++) {
  current = api.cycleDevelopmentTrophies(current, 1000 + index);
  assert.deepEqual(
    copy(
      current.filter((trophy) => trophy.unlocked).map((trophy) => trophy.tier),
    ),
    ["bronze", "silver", "gold"].slice(0, index + 1),
  );
  assert.equal(current[index].earnedAt, 1000 + index);
}
current = api.cycleDevelopmentTrophies(current);
assert.ok(
  current.every((trophy) => !trophy.unlocked && trophy.earnedAt === undefined),
);
assert.ok(
  original.every((trophy) => !trophy.unlocked && trophy.earnedAt === undefined),
  "Real awards remain untouched",
);
assert.equal(api.cycleDevelopmentTrophies([]).length, 0);
const existing = copy(original);
existing[0].unlocked = true;
assert.equal(
  api.cycleDevelopmentTrophies(existing)[1].unlocked,
  true,
  "Resume at the next missing tier",
);

let handler,
  hidden = false,
  cycles = 0;
const document = {
  addEventListener(type, callback, capture) {
    assert.equal(type, "keydown");
    assert.equal(capture, true);
    handler = callback;
  },
  removeEventListener(type, callback, capture) {
    assert.equal(callback, handler);
    assert.equal(capture, true);
    handler = null;
  },
};
const host = { closest: () => (hidden ? {} : null) };
const dispose = api.bindDevelopmentTrophies(document, host, () => cycles++);
function press(overrides = {}) {
  const event = {
    key: "Escape",
    target: new Target(),
    preventDefault() {
      this.prevented = true;
    },
    stopImmediatePropagation() {
      this.stopped = true;
    },
    ...overrides,
  };
  handler(event);
  return event;
}
const event = press();
assert.equal(cycles, 1);
assert.ok(event.prevented && event.stopped);
for (const overrides of [
  { repeat: true },
  { isComposing: true },
  { altKey: true },
  { ctrlKey: true },
  { metaKey: true },
  { shiftKey: true },
  { key: "Enter" },
  { target: new Target(true) },
]) {
  assert.ok(!press(overrides).prevented);
}
development = false;
assert.ok(!press().prevented, "Hash changes immediately disable the shortcut");
development = true;
hidden = true;
assert.ok(!press().prevented, "Hidden game menus do not intercept Escape");
assert.equal(cycles, 1);
dispose();
assert.equal(handler, null);
console.log(
  "Developer trophy cycle, existing tiers, in-memory isolation, #dev gate, keyboard exclusions and cleanup passed.",
);
