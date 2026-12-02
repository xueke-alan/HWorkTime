"use strict";

const assert = require("node:assert/strict");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");

async function verifySidebarApps() {
  const f = fixture();
  f.document.defaultView = f.window;
  f.window.getComputedStyle = f.context.getComputedStyle;
  f.app.ui.motion.syncEditorTitle = () => {};
  f.run("assets/js/ui/sidebar-apps.js");
  const editor = new f.Node("aside", { class: "editor" });
  const content = new f.Node("div", { id: "sidebarContent" });
  const background = new f.Node("section");
  content.append(background);
  const area = new f.Node("div");
  editor.append(content, area);
  let active = "tools";
  const apps = f.app.ui.createSidebarApps({
    editor,
    area,
    slots: {
      reader: { mini: "readerPanel", panel: "readerSidebarPanel" },
      vocabulary: { mini: "vocabularyMiniPanel", panel: "vocabularyPanel" },
    },
    current: () => active,
    hide(id, options) {
      assert.equal(id, active);
      assert.equal(options.focus, true);
      active = "tools";
      apps.render();
    },
    show(id) {
      active = id;
      apps.render();
    },
  });
  assert.deepEqual(Array.from(apps.ids), ["reader", "vocabulary"]);
  assert.equal(
    apps.controls,
    "toolsPanel readerPanel readerSidebarPanel vocabularyMiniPanel vocabularyPanel",
  );
  for (const id of apps.ids) {
    const tool = apps.forApp(id);
    const { mini, panel } = tool;
    Object.assign(mini.rect, { top: 560, height: 280 });
    Object.assign(panel.rect, { top: 120, height: 720 });
    const trigger = new f.Node("button", { "data-sidebar-app-expand": id });
    trigger.dataset.sidebarAppExpand = id;
    mini.append(trigger);
    const anchors = id === "vocabulary" ? [".word", ".streak"] : [];
    for (const selector of anchors) {
      mini.append(new f.Node("div", { class: selector.slice(1) }, 580, 36));
      panel.append(new f.Node("div", { class: selector.slice(1) }, 150, 36));
    }
    area.append(mini);
    const focus = [];
    let ready;
    const unregister = tool.attach({
      anchors,
      ready: () => ready?.promise,
      mount() {},
      focusTarget(mode) {
        focus.push(mode);
        return mode === "mini" ? trigger : panel;
      },
    });
    await tool.open("mini");
    const live = () => f.effects.filter((effect) => !effect.cancelled);
    assert.equal(f.document.activeElement, trigger);
    assert.equal(tool.available("mini"), true);
    assert.equal(
      apps.onExpandClick({ target: trigger, defaultPrevented: true }),
      undefined,
    );
    const expand = apps.onExpandClick({ target: trigger });
    assert.equal(apps.expanded, id);
    assert.equal(panel.parentElement, content);
    assert.equal(mini.hidden, true);
    assert.equal(panel.hidden, false);
    assert.equal(background.inert, true);
    const preview = () => content.querySelector("[data-sidebar-app-preview]");
    const effectOn = (element) =>
      live().find((effect) => effect.element === element);
    if (anchors.length) {
      const layer = preview();
      assert.ok(layer.inert);
      assert.ok(layer.querySelector("button[data-sidebar-app-expand]"));
      assert.equal(layer.querySelector("[id]"), null);
      assert.deepEqual(
        Array.from(effectOn(layer).keyframes, (frame) => frame.opacity),
        [1, 0],
      );
      const liveWord = panel.querySelector(".word");
      assert.equal(effectOn(liveWord).keyframes[0].translate, "0px -10px");
      assert.equal(
        effectOn(layer.firstElementChild).keyframes[1].transform,
        "translate(0px,10px)",
      );
    } else {
      assert.equal(preview(), null);
      assert.equal(live().length, 2);
    }
    assert.equal(
      live()[0].options.duration,
      f.app.ui.sidebarRowMotion.timing.enter,
    );
    assert.equal(live()[1].options.duration, live()[0].options.duration);
    assert.ok(
      live().every(
        (effect) => effect.startTime === f.document.timeline.currentTime,
      ),
    );
    for (const effect of live()) effect.finish();
    apps.forApp(id === "reader" ? "vocabulary" : "reader").cancel();
    assert.equal(await expand, true);
    if (anchors.length) {
      const collapse = tool.open("mini");
      const outgoing = preview();
      Object.assign(outgoing.rect, { top: 340, height: 500 });
      outgoing.style.opacity = "0.45";
      const word = outgoing.querySelector(".word");
      word.rect.top = 365;
      const incoming = tool.open("sidebar", { focus: false });
      assert.equal(await collapse, false);
      assert.equal(outgoing.parentElement, null);
      assert.equal(effectOn(preview()).keyframes[0].opacity, "0.45");
      assert.equal(effectOn(panel).keyframes[0].top, "220px");
      // Refreshing the live word during the blend must not erase the compact face.
      panel.querySelector(".word").remove();
      panel.append(new f.Node("div", { class: "word" }, 150, 36));
      assert.ok(preview().querySelector(".word"));
      for (const effect of live()) effect.finish();
      assert.equal(await incoming, true);
      assert.equal(preview(), null);
    }
    assert.equal(background.inert, false);
    const click = (settings) =>
      apps.onLeftClick({
        target: {
          closest: (selector) =>
            selector === "#pageSettingsOpen" ? settings : true,
        },
      });
    click(true);
    assert.equal(live().length, 0);
    ready = Promise.withResolvers();
    click(false);
    const left = apps.collapse({ focus: false });
    assert.equal(
      live()[0].options.duration,
      f.app.ui.sidebarRowMotion.timing.leave,
    );
    for (const effect of live()) effect.finish();
    await new Promise(setImmediate);
    assert.equal(tool.mode, "sidebar");
    assert.ok(panel.classList.contains("sidebar-app-collapsing"));
    assert.equal(effectOn(panel).keyframes[1].height, "280px");
    assert.equal(effectOn(background).keyframes[1].opacity, "1");
    if (anchors.length)
      assert.equal(effectOn(preview()).keyframes[1].opacity, 1);
    ready.resolve();
    await left;
    ready = undefined;
    assert.equal(preview(), null);
    assert.equal(live().length, 0);
    assert.equal(apps.expanded, undefined);
    assert.deepEqual(focus, ["mini", "sidebar"]);
    assert.equal(editor.children.length, 2);
    const opening = tool.open("sidebar");
    assert.equal(apps.collapseForSettings(), true);
    const closing = apps.collapse({ focus: false });
    assert.equal(
      live().some((effect) => effect.element === background),
      false,
    );
    assert.equal(panel.inert, true);
    apps.stopMotion();
    assert.equal(await opening, false);
    assert.equal(await closing, true);
    assert.equal(panel.inert, false);
    assert.equal(mini.hidden, false);
    const fromSettings = apps.expandFromSettings(id);
    assert.equal(
      live().some((effect) => effect.element === background),
      false,
    );
    apps.stopMotion();
    await fromSettings;
    editor.classList.add("agenda-sidebar");
    apps.syncLayout();
    await tool.open("sidebar");
    assert.equal(panel.parentElement, area);
    assert.equal(tool.available("sidebar"), false);
    editor.classList.add("agenda-auxiliary-open");
    assert.equal(tool.available("sidebar"), true);
    assert.equal(apps.collapseForSettings(), false);
    click(false);
    assert.equal(apps.expanded, id);
    assert.equal(live().length, 0);
    editor.classList.remove("agenda-sidebar", "agenda-auxiliary-open");
    apps.syncLayout();
    assert.equal(panel.parentElement, content);
    ready = Promise.withResolvers();
    const abandoned = apps.collapse();
    apps.leaveFor("weather");
    assert.equal(tool.available("sidebar"), true);
    active = "weather";
    apps.render();
    assert.equal(await abandoned, false);
    ready.resolve();
    assert.equal(panel.hidden, true);
    assert.equal(mini.hidden, true);
    assert.equal(live().length, 0);
    ready = undefined;
    await tool.open("mini");
    tool.close();
    assert.equal(active, "tools");
    unregister();
    assert.equal(await tool.open("sidebar"), false);
  }
}
module.exports = { verifySidebarApps };
