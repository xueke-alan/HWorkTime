"use strict";
// Exercise the actual description effect with deterministic animations in Node.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "../../..");
const animations = [];
class Span {
  children = [];
  content = "";
  attributes = {};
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
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  animate(frames, options) {
    let resolve;
    const animation = {
      frames,
      options,
      cancelled: false,
      finished: new Promise((done) => {
        resolve = done;
      }),
      finish: () => resolve(),
      cancel() {
        this.cancelled = true;
        resolve();
      },
    };
    animations.push(animation);
    return animation;
  }
}
const host = new Span();
const refs = [{ current: host }, { current: false }];
let refIndex = 0;
let effect;
let cleanup;
const document = { hidden: false, createElement: () => new Span() };
const exportsObject = {};
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync(path.join(root, "src/analysis/FadingText.tsx"), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText,
  {
    exports: exportsObject,
    document,
    require: (name) => {
      if (name === "react")
        return {
          useRef: () => refs[refIndex++],
          useLayoutEffect: (callback) => {
            effect = callback;
          },
        };
      if (name === "react/jsx-runtime") return { jsx: () => null };
      throw Error("Unexpected dependency: " + name);
    },
  },
);
function render(value) {
  cleanup?.();
  refIndex = 0;
  exportsObject.default({ value });
  cleanup = effect();
}
async function verify() {
  render("暂无可查看的完整工作日记录");
  assert.equal(animations.length, 0);
  render("本月工作日最晚下班记录。");
  assert.equal(host.children[0].textContent, "本月工作日最晚下班记录。");
  assert.equal(host.children[1].textContent, "暂无可查看的完整工作日记录");
  assert.equal(host.children[1].attributes["aria-hidden"], "true");
  assert.equal(animations[0].frames[0].opacity, 0);
  assert.equal(animations[1].frames.at(-1).opacity, 0);
  const interrupted = [...animations];
  render("暂无完整工作日记录。");
  assert.ok(interrupted.every((animation) => animation.cancelled));
  assert.equal(host.children[1].textContent, "本月工作日最晚下班记录。");
  await new Promise(setImmediate);
  assert.equal(
    host.children[0].textContent,
    "暂无完整工作日记录。",
    "Cancelled completions cannot overwrite the newest text",
  );
  render("");
  assert.equal(
    host.children[0].textContent,
    "\u00a0",
    "An empty description keeps its line box",
  );
  assert.equal(host.children[1].textContent, "暂无完整工作日记录。");
  animations.slice(-2).forEach((animation) => animation.finish());
  await new Promise(setImmediate);
  assert.equal(host.children.length, 0);
  assert.equal(host.textContent, "\u00a0");
  render("暂无完整工作日记录。");
  assert.equal(host.children[1].textContent, "\u00a0");
  document.hidden = true;
  const count = animations.length;
  render("本月工作日最晚下班记录。");
  assert.equal(animations.length, count);
  assert.equal(host.textContent, "本月工作日最晚下班记录。");
  cleanup?.();
  console.log(
    "Sidebar description fade-in/out, empty line height, rapid replacement and hidden-document cleanup verified without a browser.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
