"use strict";
// Exercise the real component's layout effects before and after view-runtime.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
const file = path.join(root, "src/analysis/SidebarValue.tsx");
let code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;
const aliases = new Set();
if (process.argv.includes("--published") || process.argv.includes("--file")) {
  const directory = path.join(
    root,
    process.argv.includes("--file")
      ? "_site/assets/js/ui/file-chunks"
      : "_site/workspace/assets",
  );
  const components = [];
  for (const name of fs
    .readdirSync(directory)
    .filter((name) => name.endsWith(".js"))) {
    const source = fs.readFileSync(path.join(directory, name), "utf8");
    if (!source.includes('"analysis-sidebar-value"')) continue;
    const tree = acorn.parse(source, {
      ecmaVersion: "latest",
      sourceType: "module",
    });
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (node.type === "FunctionDeclaration") {
        const body = source.slice(node.start, node.end);
        if (body.length < 3000 && body.includes('"analysis-sidebar-value"')) {
          components.push(body);
          function dependencies(child) {
            if (!child || typeof child !== "object") return;
            if (
              child.type === "MemberExpression" &&
              child.object.type === "Identifier" &&
              ["useRef", "useLayoutEffect", "jsx"].includes(child.property.name)
            )
              aliases.add(child.object.name);
            for (const value of Object.values(child)) {
              if (Array.isArray(value)) value.forEach(dependencies);
              else if (value && typeof value === "object") dependencies(value);
            }
          }
          dependencies(node);
        }
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === "object") visit(value);
      }
    }
    visit(tree);
  }
  assert.equal(components.length, 1, "One built sidebar value component");
  code = "module.exports.default = (" + components[0] + ");";
}

function fixture() {
  class Span {
    children = [];
    content = "";
    get textContent() {
      return this.children.length
        ? this.children.map((child) => child.textContent).join("")
        : this.content;
    }
    set textContent(value) {
      this.children = [];
      this.content = value;
    }
    replaceChildren(...children) {
      this.children = children;
    }
    querySelectorAll() {
      return [];
    }
  }
  const app = { ui: {} },
    element = new Span(),
    refs = [],
    effects = [],
    entry = { exports: {} };
  let refIndex = 0,
    effectIndex = 0,
    pending = [];
  const hooks = {
    useRef(value) {
      const index = refIndex++;
      return (refs[index] ||= { current: value });
    },
    useLayoutEffect(callback, deps) {
      const index = effectIndex++;
      const previous = effects[index];
      if (
        !previous ||
        deps.some((value, i) => !Object.is(value, previous.deps[i]))
      )
        pending.push(() => {
          previous?.cleanup?.();
          effects[index] = { deps, cleanup: callback() };
        });
    },
  };
  const jsx = (tag, props) => {
    assert.equal(tag, "span");
    props.ref.current = element;
    return element;
  };
  vm.runInNewContext(code, {
    module: entry,
    exports: entry.exports,
    WorkTimeApp: app,
    document: { createElement: () => new Span() },
    ...Object.fromEntries(
      [...aliases].map((name) => [name, { ...hooks, jsx }]),
    ),
    require(name) {
      if (name === "react") return hooks;
      assert.equal(name, "react/jsx-runtime");
      return { jsx };
    },
  });
  return {
    app,
    element,
    render(value) {
      refIndex = effectIndex = 0;
      pending = [];
      entry.exports.default({ value });
      for (const commit of pending) commit();
    },
    unmount() {
      for (const effect of effects) effect?.cleanup?.();
    },
  };
}

// WorkEditor mounts the hidden analysis sidebar before any classic view stage.
for (const value of ["—", "0.00 h", "1,234.50 h"]) {
  const early = fixture();
  early.render(value);
  assert.equal(early.element.textContent, value);
  early.render("—");
  assert.equal(early.element.textContent, "—");
  early.unmount(); // Startup failure can happen before the service exists.
}

const mounted = fixture();
mounted.render("—");
const calls = [],
  settled = [];
mounted.app.ui.numbers = {
  set(element, value, options) {
    calls.push({ element, value, options });
    element.textContent = value;
  },
  settle: (element) => settled.push(element),
};
mounted.render("12.50 h");
assert.equal(mounted.element.textContent, "12.50 h");
assert.equal(calls.at(-1).options.animateInitial, false);
assert.equal(calls.at(-1).options.animateWhole, true);
mounted.render("13.50 h");
assert.equal(calls.at(-1).options.animateWhole, false);
assert.equal(calls.at(-1).options.animateWholeOnLengthChange, false);
const numericHost = calls.at(-1).element;
assert.ok(mounted.element.children.includes(numericHost));
mounted.render("14.50 h");
assert.equal(calls.at(-1).element, numericHost);
mounted.render("—");
assert.equal(calls.at(-1).options.animateWhole, true);
mounted.unmount();
assert.equal(settled.at(-1), mounted.element);

console.log(
  "Startup sidebar values: mount/update/unmount before number initialization, later animated updates, stable hosts and cleanup verified without a browser.",
);
