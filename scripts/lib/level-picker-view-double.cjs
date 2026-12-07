"use strict";
const { pickerModules } = require("./level-picker-modules.cjs");
const model = pickerModules()("model");
/** Data-to-node test boundary for imperative game session fixtures. */
function pickerDouble(
  options,
  element,
  textNode = (value) => ({ nodeValue: value }),
  setup = false,
) {
  let data = { ...options };
  const page = element("section"),
    categories = element("nav"),
    grid = element("div"),
    tools = element("div"),
    historyHost = element("aside"),
    overlayHost = element("div");
  page.id = options.id;
  page.className = setup ? "game-setup-page" : "game-level-picker";
  page.hidden = options.visible === false;
  categories.className = "game-level-picker-categories";
  grid.className = "game-level-picker-grid";
  options.container.append(page);
  page.append(categories);
  page.append(tools);
  page.append(grid);
  const heading = element("h3");
  heading.className = "game-level-picker-heading";
  if (setup) {
    page.append(historyHost);
    page.append(overlayHost);
    page.append(heading);
  }
  const controls = new Map();
  let mountedContent = [];
  function control(key, parent) {
    if (!controls.has(key)) {
      const el = element("button");
      const click = (event) => {
        if (
          !el.disabled &&
          !el.hidden &&
          !page.hidden &&
          data.canInteract?.() !== false
        )
          el.run?.(event?.currentTarget ?? el);
      };
      el.addEventListener("click", click);
      if (setup) el.onclick = click;
      controls.set(key, el);
      parent.append(el);
    }
    return controls.get(key);
  }
  function label(el, value) {
    el.textContent = value;
    if (!setup) el.replaceChildren(textNode(value));
  }
  function identify(el, value, attribute = options.actionAttribute) {
    if (!attribute || value == null) return;
    el.dataset[
      attribute
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
    ] = String(value);
  }
  const api = {
    page,
    categories,
    grid,
    historyHost,
    overlayHost,
    get data() {
      return data;
    },
    update(next) {
      data = { ...data, ...next };
      model.validate(data);
      if (setup) heading.textContent = data.title;
      const sectionContent = (data.sections ?? []).flatMap(({ content }) =>
        content ? [content] : [],
      );
      for (const content of mountedContent)
        if (!sectionContent.includes(content)) content.remove();
      for (const content of sectionContent)
        if (!mountedContent.includes(content)) page.append(content);
      mountedContent = sectionContent;
      for (const el of controls.values()) el.hidden = true;
      if (data.onReturn) {
        const back = control("return", tools);
        back.className = "game-level-picker-back";
        back.hidden = false;
        identify(back, options.returnControlId);
        label(back, data.returnLabel ?? "return");
        back.run = () => data.onReturn();
      }
      for (const category of data.categories ?? []) {
        const el = control("category:" + category.id, categories);
        el.hidden = false;
        identify(el, category.controlId ?? category.id);
        label(
          el,
          category.label +
            (category.progress
              ? ` · ${category.progress.completed}/${category.progress.total}`
              : ""),
        );
        el.setAttribute(
          "aria-pressed",
          String(
            model.keyOf(category.id) === model.keyOf(data.selectedCategoryId),
          ),
        );
        el.run = (source) => {
          if (category.run) category.run(source, () => !page.hidden);
          else if (
            model.keyOf(category.id) !== model.keyOf(data.selectedCategoryId)
          )
            data.onCategoryChange?.(category.id);
        };
      }
      for (const action of [
        ...(data.actions ?? []),
        ...(data.sections ?? []).flatMap((section) => section.actions ?? []),
      ]) {
        const el = control("action:" + action.id, tools);
        el.hidden = false;
        el.disabled = action.disabled;
        label(el, action.label);
        if (setup) {
          el.className = "game-level-picker-action";
          el.dataset.pickerAction = action.id;
          identify(el, action.id);
          if (el.replaceChildren) {
            el.replaceChildren();
            for (const item of [
              action.label,
              action.description,
              action.detail,
            ].filter(Boolean)) {
              const copy = element("span");
              copy.textContent = item;
              el.append(copy);
            }
            action.decorate?.(el);
          }
        }
        el.run = (source) => action.run(source);
      }
      if (setup)
        for (const section of data.sections ?? [])
          for (const field of section.fields ?? []) {
            if (field.kind === "checkbox") continue;
            for (const option of field.options) {
              const el = control(
                "field:" + field.id + ":" + option.value,
                tools,
              );
              el.hidden = false;
              identify(el, option.id ?? option.value, field.controlAttribute);
              label(el, option.label);
              el.setAttribute(
                "aria-pressed",
                String(field.value === option.value),
              );
              el.run = () => field.onChange(option.value);
            }
          }
      for (const level of data.levels ?? []) {
        const el = control("level:" + level.id, grid);
        el.hidden =
          level.categoryId != null &&
          model.keyOf(level.categoryId) !==
            model.keyOf(data.selectedCategoryId);
        el.disabled = level.locked;
        el.card = level;
        el.dataset.levelStatus = model.statusOf(level);
        label(el, level.title || String(level.number));
        if (level.previewKey && data.mountPreview) {
          const preview = element("canvas");
          preview.width = 640;
          preview.height = 360;
          el.append(preview);
          data.mountPreview(preview, level.previewKey, () => !page.hidden);
        }
        el.run = (source) => data.onSelectLevel(level.id, source);
      }
    },
    setVisible(value) {
      page.hidden = !value;
    },
    focus() {},
    focusCategory() {},
    focusReturn() {
      controls.get("return")?.focus();
    },
    dispose() {},
  };
  api.update({});
  return api;
}
const setupDouble = (options, element) =>
  pickerDouble(options, element, undefined, true);
module.exports = { pickerDouble, setupDouble };
