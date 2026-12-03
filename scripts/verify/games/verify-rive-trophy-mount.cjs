"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const vm = require("node:vm");
const source = ts.transpileModule(
  fs.readFileSync(
    path.resolve(__dirname, "../../../src/games/RiveTrophy.tsx"),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;

async function check(
  initiallyExpanded,
  unlocked = true,
  openDuringLoad = true,
) {
  const slots = [],
    effects = [],
    played = [];
  let cursor = 0,
    resolvePlayer,
    disposed = false,
    stopped = 0;
  const instance = {
    play: (name) => played.push(name),
    stop: () => stopped++,
    dispose: () => {
      disposed = true;
    },
  };
  const loading = new Promise((resolve) => {
    resolvePlayer = resolve;
  });
  const react = {
    useRef(value) {
      return (slots[cursor++] ||= { current: value });
    },
    useState(value) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = value;
      return [
        slots[i],
        (next) => {
          slots[i] = next;
        },
      ];
    },
    useLayoutEffect(effect, deps) {
      const i = cursor++,
        previous = slots[i];
      if (
        !previous ||
        deps.some((value, index) => value !== previous.deps[index])
      )
        effects.push(() => {
          previous?.cleanup?.();
          slots[i] = { deps, cleanup: effect() };
        });
    },
  };
  const jsx = {
    jsx: (type, props) => ({ type, props }),
    jsxs: (type, props) => ({ type, props }),
  };
  const exported = {};
  vm.runInNewContext(source, {
    exports: exported,
    require: (name) =>
      name === "react"
        ? react
        : name === "react/jsx-runtime"
          ? jsx
          : { createTrophyPlayer: () => loading },
  });
  let expanded = initiallyExpanded,
    interaction = 0;
  function render() {
    cursor = 0;
    const view = exported.RiveTrophy({
      tier: "gold",
      unlocked,
      expanded,
      interaction,
    });
    slots[0].current = {};
    while (effects.length) effects.shift()();
    return view;
  }
  async function flush() {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  }
  render();
  await flush();
  if (!initiallyExpanded && openDuringLoad) {
    expanded = true;
    render();
  }
  resolvePlayer(instance);
  await flush();
  if (!expanded) {
    assert.equal(
      render().props["data-ready"],
      false,
      "Loading the player keeps the static gold thumbnail in place",
    );
    assert.deepEqual(played, []);
    expanded = true;
  }
  assert.equal(
    render().props["data-ready"],
    true,
    "Expanded previews show the ready canvas",
  );
  assert.deepEqual(
    played,
    unlocked ? ["Click"] : [],
    "First open plays Winner even while the runtime is loading",
  );
  for (let click = 1; click <= 3; click++) {
    interaction = click;
    render();
  }
  assert.deepEqual(
    played,
    unlocked ? ["Click", "Click", "Click", "Click"] : [],
    "Every subsequent click replays Winner",
  );
  expanded = false;
  interaction = 0;
  assert.equal(
    render().props["data-ready"],
    false,
    "Returning to the showcase displays its steady thumbnail",
  );
  assert.ok(stopped > 0, "Closing stops the active animation");
  expanded = true;
  render();
  assert.equal(
    played.at(-1),
    unlocked ? "Click" : undefined,
    "Only earned trophies celebrate on reopening",
  );
  for (const slot of slots) slot?.cleanup?.();
  assert.ok(disposed);
}
Promise.resolve()
  .then(() => check(false))
  .then(() => check(true))
  .then(() => check(false, false))
  .then(() => check(true, false))
  .then(() => check(false, true, false))
  .then(() => {
    console.log(
      "Initial open, delayed runtime load, repeated Winner clicks, reopening and disposal passed.",
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
