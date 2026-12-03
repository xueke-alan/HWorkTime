import { mountView } from "../../mount-view";
import { LevelPicker } from "./LevelPicker";
import { categoryDirection, keyOf, makeRanges, validate } from "./model";
import { createPickerMotion } from "./motion";
import { normalizeAppearance } from "./appearance";
import type {
  GameSetupOptions,
  PickerData,
  PickerOptions,
  LevelKey,
} from "./types";
import "./level-picker.css";

export { makeRanges };
export function createLevelPicker(options: PickerOptions) {
  return mountPicker(options);
}

export function createGameSetup(options: GameSetupOptions) {
  return mountPicker(
    { sections: [], ...options },
    {
      actionAttribute: options.actionAttribute,
      returnControlId: options.returnControlId,
    },
  );
}

function mountPicker(
  options: PickerOptions,
  setup?: Pick<GameSetupOptions, "actionAttribute" | "returnControlId">,
) {
  validate(options);
  const page = document.createElement("section");
  page.className = "game-level-picker";
  if (setup) page.classList.add("game-setup-page");
  page.id = options.id;
  page.hidden = options.visible === false;
  page.inert = page.hidden;
  page.setAttribute("aria-labelledby", options.id + "-title");
  options.container.classList.add("game-level-picker-session");
  options.container.append(page);
  const content = document.createElement("div");
  content.style.display = "contents";
  page.append(content);
  const view = mountView(content);
  // Existing replay modules own this fixed extension, outside the React root.
  const historyHost = document.createElement("aside");
  historyHost.className = "game-level-picker-history";
  page.append(historyHost);
  const overlayHost = document.createElement("div");
  overlayHost.className = "game-level-picker-overlays";
  page.append(overlayHost);
  historyHost.hidden = page.hidden;
  let data: PickerData = options;
  let appearance = normalizeAppearance(options.appearance);
  let disposed = false;
  let epoch = 0;
  let error = "";
  const pending = new Set<string>();
  const motion = createPickerMotion(page);
  function render() {
    if (disposed) return;
    page.dataset.size = appearance.size;
    page.dataset.categoryColumns = String(appearance.categoryColumns);
    page.dataset.levelColumns = String(appearance.levelColumns);
    view.render(
      <LevelPicker
        data={data}
        id={options.id}
        pending={pending}
        error={error}
        active={!page.hidden}
        setup={setup}
        historyHost={setup ? historyHost : undefined}
        run={run}
      />,
    );
  }
  function run(
    key: string,
    action: (valid: () => boolean) => void | Promise<void>,
  ) {
    if (
      disposed ||
      page.hidden ||
      pending.has(key) ||
      data.canInteract?.() === false
    )
      return;
    const token = epoch;
    error = "";
    try {
      const result = action(() => !disposed && token === epoch && !page.hidden);
      if (result && typeof result.then === "function") {
        if (token === epoch && !disposed) {
          pending.add(key);
          render();
        }
        void result
          .catch(() => {
            if (!disposed && token === epoch)
              error = WorkTimeApp.i18n.t("games.levelPicker.error");
          })
          .finally(() => {
            if (!disposed && token === epoch) {
              pending.delete(key);
              render();
            }
          });
      }
    } catch {
      if (!disposed && token === epoch) {
        error = WorkTimeApp.i18n.t("games.levelPicker.error");
        render();
      }
    }
  }
  function focus(id?: LevelKey, category = false) {
    if (disposed || page.hidden) return;
    const attr = category ? "data-category-id" : "data-level-id";
    const target = Array.from(
      page.querySelectorAll<HTMLElement>(`[${attr}]`),
    ).find(
      (node) =>
        node.getAttribute(attr) === keyOf(id) && !node.hasAttribute("disabled"),
    );
    (
      target ??
      page.querySelector<HTMLElement>(
        '[aria-pressed="true"], button:not(:disabled)',
      )
    )?.focus({ preventScroll: true });
  }
  function update(next: Partial<PickerData>) {
    if (disposed) return;
    const before = data;
    data = { ...data, ...next };
    try {
      validate(data);
    } catch (failure) {
      data = before;
      throw failure;
    }
    if (next.appearance) {
      motion.stop();
      appearance = normalizeAppearance({ ...appearance, ...next.appearance });
    }
    const from = keyOf(before.selectedCategoryId),
      to = keyOf(data.selectedCategoryId);
    if (from !== to && from !== "") {
      epoch++;
      pending.clear();
      motion.change(from, to, categoryDirection(before, data), () => {
        render();
        const entries = page.querySelector<HTMLElement>(
          ".game-level-picker-entries",
        );
        if (entries) entries.scrollTop = 0;
      });
    } else render();
  }
  function setVisible(visible: boolean) {
    if (disposed || page.hidden === !visible) return;
    epoch++;
    pending.clear();
    error = "";
    motion.stop();
    page.hidden = !visible;
    historyHost.hidden = !visible;
    page.inert = !visible;
    render();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    epoch++;
    pending.clear();
    motion.stop();
    options.signal.removeEventListener("abort", dispose);
    view.dispose();
    page.remove();
    historyHost.remove();
    options.container.classList.remove("game-level-picker-session");
  }
  render();
  options.signal.addEventListener("abort", dispose, { once: true });
  if (options.signal.aborted) dispose();
  return {
    update,
    setVisible,
    focus,
    historyHost,
    overlayHost,
    dispose,
    show({ focusLevelId }: { focusLevelId?: LevelKey } = {}) {
      setVisible(true);
      focus(focusLevelId ?? data.currentLevelId ?? undefined);
    },
    hide() {
      setVisible(false);
    },
    focusCategory(id: LevelKey) {
      focus(id, true);
    },
    focusReturn() {
      page
        .querySelector<HTMLElement>(".game-level-picker-back")
        ?.focus({ preventScroll: true });
    },
  };
}
