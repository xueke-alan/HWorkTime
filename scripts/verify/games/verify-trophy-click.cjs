"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "../../..");
const compiled = ts.transpileModule(
  fs.readFileSync(path.join(root, "src/games/menu.tsx"), "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;

async function flush() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}
async function verify() {
  for (const tier of ["bronze", "silver", "gold"])
    for (const unlocked of [false, true]) {
      const slots = [],
        pending = [],
        fountains = [];
      let cursor = 0,
        selectedTier,
        restore;
      const react = {
        useRef(value) {
          return (slots[cursor++] ||= { current: value });
        },
        useState(value) {
          const index = cursor++;
          if (!(index in slots)) slots[index] = value;
          return [
            slots[index],
            (next) => {
              slots[index] =
                typeof next === "function" ? next(slots[index]) : next;
            },
          ];
        },
        useLayoutEffect(effect, deps) {
          const index = cursor++,
            previous = slots[index];
          if (!previous || deps.some((value, i) => value !== previous.deps[i]))
            pending.push(() => {
              previous?.cleanup?.();
              slots[index] = { deps, cleanup: effect() };
            });
        },
      };
      const jsx = {
        jsx: (type, props) => ({ type, props }),
        jsxs: (type, props) => ({ type, props }),
      };
      const exported = {};
      const button = {
        dataset: { tier },
        getBoundingClientRect: () => ({
          left: 0,
          top: 0,
          width: 56,
          height: 64,
        }),
        animate: () => ({ cancel() {} }),
      };
      const host = { querySelector: () => button, closest: () => null };
      vm.runInNewContext(compiled + "\nexports.Test = GameTrophies;", {
        exports: exported,
        require: (name) =>
          name === "react"
            ? react
            : name === "react/jsx-runtime"
              ? jsx
              : name === "./gold-trophy-ribbons"
                ? {
                    createGoldTrophyRibbons(target, options) {
                      assert.equal(target, host);
                      assert.equal(options.compact, true);
                      const fountain = { active: false };
                      fountains.push(fountain);
                      return {
                        start() {
                          fountain.active = true;
                        },
                        dispose() {
                          fountain.active = false;
                        },
                      };
                    },
                  }
                : {},
        setTimeout(callback, delay) {
          assert.equal(delay, 400);
          restore = callback;
          return 1;
        },
        clearTimeout() {},
        WorkTimeApp: {
          services: {
            gameArchive: {
              achievements: () =>
                ["bronze", "silver", "gold"].map((name) => ({
                  tier: name,
                  unlocked,
                  target: 1,
                  requirementKey: "condition",
                })),
            },
          },
          i18n: { t: (key) => key },
        },
      });
      function render() {
        cursor = 0;
        const tree = exported.Test({
          id: "game",
          selectedTier,
          onSelect: (value) => {
            selectedTier = value;
          },
        });
        slots[0].current = host;
        while (pending.length) pending.shift()();
        if (tree.props["data-gold-celebration"])
          assert.ok(
            unlocked && !selectedTier,
            "Only a collapsed showcase with an earned gold cup gets the golden celebration",
          );
        assert.equal(
          fountains.filter(({ active }) => active).length,
          tree.props["data-gold-celebration"] ? 1 : 0,
          "The compact fountain starts and stops with the showcase without duplicates",
        );
        assert.deepEqual(
          Array.from(
            tree.props.children,
            (slot) =>
              slot.props.children.props.children[0].props.children.props[
                "data-tier"
              ],
          ),
          ["bronze", "gold", "silver"],
          "All three fixed slots remain in their original order",
        );
        const slot = tree.props.children.find(
          (slot) =>
            slot.props.children.props.children[0].props.children.props[
              "data-tier"
            ] === tier,
        );
        const item = slot.props.children;
        for (const sibling of tree.props.children) {
          if (sibling === slot) continue;
          assert.equal(
            sibling.props.inert,
            !!selectedTier,
            "Covered trophy slots keep their place but cannot receive input",
          );
        }
        return {
          group: tree.props,
          button: item.props.children[0].props.children.props,
          minimize: item.props.children[2],
        };
      }
      render();
      await flush();
      let view = render();
      assert.equal(
        view.group["data-gold-celebration"],
        unlocked,
        "Earned gold enables the small celebration after the shared effects load",
      );
      view.button.onClick({ currentTarget: button, stopPropagation() {} });
      assert.equal(selectedTier, tier);
      view = render();
      for (let click = 1; click <= 2; click++) {
        view.button.onClick({ currentTarget: button, stopPropagation() {} });
        view = render();
        assert.equal(
          selectedTier,
          tier,
          "Repeated clicks keep every trophy enlarged",
        );
        assert.equal(
          view.button.children.props.interaction,
          click,
          "Each repeated click reaches the Rive player",
        );
      }
      let stopped = false;
      view.minimize.props.onClick({
        stopPropagation() {
          stopped = true;
        },
      });
      assert.ok(stopped, "Minimize does not bubble into replay");
      assert.equal(
        selectedTier,
        undefined,
        "Minus button restores the small trophies",
      );
      view = render();
      await flush();
      view = render();
      assert.equal(
        view.group["data-gold-celebration"],
        unlocked,
        "Minimizing restores the earned-gold showcase celebration",
      );
      view.button.onClick({ currentTarget: button, stopPropagation() {} });
      view = render();
      view.group.onPointerLeave({ pointerType: "mouse" });
      restore();
      assert.equal(
        selectedTier,
        undefined,
        "Pointer-leave restoration remains available",
      );
      render();
      await flush();
      view = render();
      assert.equal(
        view.group["data-gold-celebration"],
        unlocked,
        "Pointer-leave restoration also resumes the compact celebration",
      );
      for (const slot of slots) slot?.cleanup?.();
      await flush();
      assert.ok(
        fountains.every(({ active }) => !active),
        "Unmounting the menu disposes compact fountains",
      );
    }
  // The entire detail region routes clicks to the same trophy button.
  {
    const exported = {};
    const jsx = {
      jsx: (type, props) => ({ type, props }),
      jsxs: (type, props) => ({ type, props }),
    };
    let replayed = 0;
    vm.runInNewContext(compiled + "\nexports.Menu = GameMenu;", {
      exports: exported,
      require: (name) => {
        if (name === "react")
          return {
            useRef: () => ({ current: null }),
            useLayoutEffect() {},
            useState: (value) => [
              value === null ? { id: "game", tier: "bronze" } : value,
              () => {},
            ],
          };
        if (name === "react/jsx-runtime") return jsx;
        if (name === "../ApplicationTheme") return { useLanguage() {} };
        if (name === "../useDevelopmentEnabled")
          return { default: () => false };
        if (name === "./menu-search")
          return { searchGames: (entries) => entries };
        return {};
      },
      WorkTimeApp: { i18n: { t: (key) => key, number: String } },
    });
    const tree = exported.Menu({
      entries: [{ id: "game", nameKey: "name", descriptionKey: "desc" }],
      selected: "game",
      loadingId: null,
      options: {},
      choose() {},
    });
    function find(node) {
      if (node?.props?.className === "game-menu-detail") return node;
      const children = node?.props?.children;
      for (const child of Array.isArray(children) ? children : [children]) {
        if (!child) continue;
        const found = find(child);
        if (found) return found;
      }
    }
    const detail = find(tree);
    assert.ok(detail);
    const intro = detail.props.children.find(
      (child) => child?.props?.className === "game-menu-intro",
    );
    assert.ok(
      intro && intro.props.inert && intro.props["aria-hidden"],
      "Covered introduction stays mounted to preserve layout",
    );
    detail.props.ref.current = {
      querySelector: () => ({ click: () => replayed++ }),
    };
    detail.props.onClick();
    assert.equal(
      replayed,
      1,
      "Blank space and captions use the same replay action",
    );
  }
  console.log(
    "All three tiers, earned/locked previews, repeated click playback and delayed restoration passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
