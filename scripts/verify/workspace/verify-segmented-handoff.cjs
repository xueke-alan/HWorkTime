"use strict";
const { readWorkspaceCss } = require("../../lib/vite-entry-css.cjs");
// Render the installed library's end-of-motion frame without a DOM or browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");
const React = require("react");
const postcss = require("postcss");
const root = path.resolve(__dirname, "../../..");
const thumbPath = require.resolve("@rc-component/segmented/lib/MotionThumb", {
  paths: [path.dirname(require.resolve("antd/package.json"))],
});
const motionPath = require.resolve("@rc-component/motion/lib/CSSMotion", {
  paths: [path.dirname(thumbPath)],
});
function load(file, imports) {
  const entry = { exports: {} };
  const localRequire = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, "utf8"), {
    module: entry,
    exports: entry.exports,
    process,
    require: (name) => imports[name] || localRequire(name),
  });
  return entry.exports;
}
let settled = false;
const targetPose = {
  transform: "translateX(var(--thumb-active-left))",
  width: "var(--thumb-active-width)",
};
const Motion = load(motionPath, {
  react: {
    ...React,
    useContext: () => ({}),
    useRef: (current) => ({ current }),
    useMemo: (factory) => factory(),
    useImperativeHandle() {},
  },
  "./hooks/useStatus": {
    __esModule: true,
    default: () => [
      () => (settled ? "none" : "appear"),
      "active",
      settled ? null : targetPose,
      true,
      true,
    ],
  },
}).genCSSMotion(true);
const state = [
  "analysis",
  { left: 0, right: 86, width: 74 },
  { left: 78, right: 0, width: 86 },
];
let restored = false;
const Thumb = load(thumbPath, {
  react: {
    ...React,
    useRef: (current) => ({ current }),
    useState: () => [state.shift(), () => {}],
    useMemo: (factory) => factory(),
  },
  "@rc-component/motion": { __esModule: true, default: Motion },
  "@rc-component/util": {
    useLayoutEffect() {},
    composeRef: () => () => {},
  },
}).default;
const motion = Thumb({
  prefixCls: "ant-segmented",
  value: "analysis",
  motionName: "ant-segmented-thumb-motion",
  onMotionEnd: () => {
    restored = true;
  },
});
const moving = motion.type.render(motion.props, null);
assert.ok(moving.props.className.includes("ant-segmented-thumb-motion"));
assert.equal(moving.props.style.width, targetPose.width);
assert.equal(moving.props.style.transform, targetPose.transform);
const sourcePose = motion.props.onAppearStart();
assert.equal(sourcePose.width, "var(--thumb-start-width)");
assert.equal(sourcePose.transform, "translateX(var(--thumb-start-left))");
assert.equal(moving.props.style["--thumb-start-width"], "74px");
assert.equal(moving.props.style["--thumb-active-width"], "86px");

// CSSMotion's status-none render precedes MotionThumb's onVisibleChanged
// passive effect. The thumb still exists, but inline width/transform are gone.
settled = true;
const handoff = motion.type.render(motion.props, null);
assert.equal(restored, false);
assert.equal(handoff.props.className, "ant-segmented-thumb");
assert.equal(handoff.props.style.width, undefined);
assert.equal(handoff.props.style.transform, undefined);
assert.equal(handoff.props.style["--thumb-active-width"], "86px");
assert.equal(handoff.props.style["--thumb-active-left"], "78px");

const css = postcss.parse(
  process.argv.includes("--published")
    ? readWorkspaceCss(path.join(root, "_site/workspace"))
    : fs.readFileSync(
        path.join(root, "src/styles/toolbar-segmented.css"),
        "utf8",
      ),
);
const normalize = (selector) =>
  selector.replace(/\s+/g, "").replace(/::(before|after)/g, ":$1");
function declarations(selector) {
  const result = {};
  css.walkRules((rule) => {
    if (rule.selectors.some((part) => normalize(part) === normalize(selector)))
      rule.walkDecls((decl) => {
        result[decl.prop] = decl.value;
      });
  });
  return result;
}
const held = declarations(
  ".toolbar-segmented.ant-segmented .ant-segmented-thumb:not(.ant-segmented-thumb-motion)",
);
assert.equal(held.width, targetPose.width);
// Vite's CSS minifier shortens one-axis translateX(x) to translate(x).
const normalizeTransform = (value) =>
  value.replace(/^translate\(/, "translateX(");
assert.equal(normalizeTransform(held.transform), targetPose.transform);
assert.equal(held.transition, "none", "No second resize during handoff");
const resolveVariables = (value) =>
  value.replace(/var\((--[\w-]+)\)/g, (_, name) => handoff.props.style[name]);
assert.equal(resolveVariables(held.width), "86px");
assert.equal(
  normalizeTransform(resolveVariables(held.transform)),
  "translateX(78px)",
);
motion.props.onVisibleChanged();
assert.equal(restored, true);

const travel = declarations(
  ".toolbar-segmented.ant-segmented .ant-segmented-thumb-motion-appear-active",
);
assert.equal(travel.transition, "none", "No independent transition end events");
assert.equal(
  declarations(
    ".toolbar-segmented--interruptible.toolbar-segmented.ant-segmented .ant-segmented-thumb-motion-appear-active",
  )["animation-name"],
  "workspace-view-slide",
  "Interruptible controls resume at the visible thumb position",
);
assert.match(
  travel.animation,
  /^toolbar-segmented-slide (?:300ms|\.3s) var\(--motion-ease\) both$/,
);
const keyframes = [];
css.walkAtRules("keyframes", (rule) => {
  if (rule.params === "toolbar-segmented-slide") keyframes.push(rule);
});
assert.equal(keyframes.length, 1, "Exactly one clock drives both properties");
for (const [step, expected] of [
  ["from", sourcePose],
  ["to", targetPose],
]) {
  const frame = keyframes[0].nodes.find((node) =>
    (step === "from" ? ["from", "0%"] : ["to", "100%"]).includes(node.selector),
  );
  assert.ok(frame, step + " pose exists");
  const properties = Object.fromEntries(
    frame.nodes.map((node) => [node.prop, node.value]),
  );
  assert.equal(properties.width, expected.width);
  assert.equal(normalizeTransform(properties.transform), expected.transform);
}

// Clearing selection must fade an existing pseudo-element, rather than
// deleting the only rule that creates its paint.
const item = declarations(
  ".toolbar-segmented.ant-segmented .ant-segmented-item::before",
);
assert.equal(item.content, '""');
assert.equal(Number(item.opacity), 0);
assert.match(
  declarations(
    ".toolbar-segmented.ant-segmented:not(:has(.ant-segmented-item-selected-text)) .ant-segmented-item::before",
  ).transition,
  /^opacity (?:180ms|\.18s) ease$/,
);
console.log(
  "Segmented highlight: unequal widths and travel share one animation/end event, destination pose survives handoff without a second resize, and annual-view fade verified without a browser.",
);
