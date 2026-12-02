"use strict";
/** Classic-script game catalog. Factories own only their supplied container.
 * create({container, signal}) returns {dispose, resize?, pause?, resume?}.
 * dispose is required; signal is aborted before dispose on every departure.
 * resize receives {width, height} in CSS pixels. Games may persist their own
 * state separately; the shell never reads or writes work records or game saves.
 */
WorkTimeApp.games = (() => {
  const entries = new Map();
  const definitions = new Map();
  async function load(id, rulesOnly = false) {
    if (!rulesOnly) WorkTimeApp.services.gamePrefetch?.cancel();
    const definition = definitions.get(id);
    if (!definition) {
      if (entries.has(id)) return entries.get(id);
      throw Error("Unknown game: " + id);
    }
    const { assets } = WorkTimeApp.services;
    const rules = assets.scripts(definition.rules);
    if (rulesOnly) await rules;
    else {
      await Promise.all([
        rules,
        WorkTimeApp.ui.loadFeature("game-session"),
        assets.style(definition.style),
      ]);
      await assets.script(definition.source, {
        validate: () => typeof entries.get(id)?.create === "function",
      });
    }
    return entries.get(id);
  }
  return {
    define(catalog) {
      for (const definition of catalog) {
        if (definitions.has(definition.id) || entries.has(definition.id))
          throw Error("Duplicate game definition");
        definitions.set(definition.id, Object.freeze(definition));
        entries.set(
          definition.id,
          Object.freeze({ ...definition, lazy: true }),
        );
      }
    },
    load,
    resources: () => [...definitions.values()],
    prepareArchive: (ids = [...definitions.keys()]) =>
      Promise.all(
        ids.filter((id) => id !== "game-tile-meld").map((id) => load(id, true)),
      ),
    register(entry) {
      if (
        !entry ||
        typeof entry.id !== "string" ||
        !/^[a-z][a-z0-9-]*$/.test(entry.id) ||
        typeof entry.nameKey !== "string" ||
        !entry.nameKey ||
        typeof entry.descriptionKey !== "string" ||
        !entry.descriptionKey ||
        typeof entry.create !== "function" ||
        (entries.has(entry.id) && !entries.get(entry.id).lazy)
      )
        throw Error("Invalid or duplicate game registration");
      entries.set(entry.id, Object.freeze({ ...entry }));
    },
    list() {
      const { t, locale } = WorkTimeApp.i18n;
      const collator = new Intl.Collator(locale, { numeric: true });
      const menuNeighbor = {
        "game-nonogram": "game-sudoku",
        "game-chess": "game-xiangqi",
        "game-memory": "game-link",
        "game-draughts": "game-gomoku",
        "game-reversi": "game-gomoku",
      };
      const menuName = (entry) =>
        t(entries.get(menuNeighbor[entry.id])?.nameKey ?? entry.nameKey);
      return [...entries.values()].sort(
        (a, b) =>
          collator.compare(menuName(a), menuName(b)) ||
          a.id.localeCompare(b.id),
      );
    },
    get: (id) => entries.get(id),
    createIcon(icon = "sports-esports") {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "ui-icon");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("focusable", "false");
      const use = document.createElementNS(svg.namespaceURI, "use");
      use.setAttribute("href", "#icon-" + icon);
      svg.append(use);
      return svg;
    },
  };
})();
