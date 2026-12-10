"use strict";
/** Classic-script game catalog. Factories own only their supplied container.
 * create({container, signal, onReturn?}) returns {dispose, resize?, pause?, resume?}.
 * Mini games may return toolbar:false and focusTarget() to own their in-game
 * navigation; onReturn delegates returning to the list to the shared controller.
 * dispose is required; signal is aborted before dispose on every departure.
 * resize receives {width, height} in CSS pixels. Games may persist their own
 * state separately; the shell never reads or writes work records or game saves.
 */
WorkTimeApp.games = (() => {
  const entries = new Map();
  const definitions = new Map();
  const archiveAliases = new Map();
  let catalogLoaded = false;
  async function ensureCatalog() {
    if (!catalogLoaded)
      await WorkTimeApp.services.assets.script("assets/js/games/catalog.js");
  }
  const isVisible = (id) =>
    !(definitions.get(id) ?? entries.get(id))?.development ||
    WorkTimeApp.isDevelopmentEnabled();
  async function load(id, rulesOnly = false) {
    if (!definitions.has(id) && !entries.has(id)) await ensureCatalog();
    if (!rulesOnly) {
      if (!isVisible(id)) throw Error("Game unavailable: " + id);
      WorkTimeApp.services.gamePrefetch?.cancel();
    }
    const definition = definitions.get(id);
    if (!definition) {
      if (entries.has(id)) return entries.get(id);
      throw Error("Unknown game: " + id);
    }
    const { assets } = WorkTimeApp.services;
    const play = !rulesOnly && definition.play;
    const rules = play ? undefined : assets.scripts(definition.rules);
    if (rulesOnly) await rules;
    else {
      const feature =
        definition.feature ??
        (definition.presentation === "mini" ||
        definition.presentation === "sidebar"
          ? undefined
          : "game-session");
      await Promise.all([
        rules,
        feature ? WorkTimeApp.ui.loadFeature(feature) : undefined,
        assets.style(definition.style),
      ]);
      await assets.script(play || definition.source, {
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
        for (const alias of definition.archiveAliases ?? [])
          archiveAliases.set(alias, definition.id);
        entries.set(
          definition.id,
          Object.freeze({ ...definition, lazy: true }),
        );
      }
      catalogLoaded = true;
    },
    load,
    resources: () =>
      [...definitions.values()].filter(({ id }) => isVisible(id)),
    async prepareArchive(ids) {
      await ensureCatalog();
      return Promise.all(
        (ids ?? [...definitions.keys()])
          .filter(
            (id) => !WorkTimeApp.services.gameArchive?.isRetiredGame?.(id),
          )
          .map((id) => load(archiveAliases.get(id) ?? id, true)),
      );
    },
    register(entry) {
      const definition = definitions.get(entry?.id);
      if (definition) entry = { ...definition, create: entry.create };
      if (
        !entry ||
        typeof entry.id !== "string" ||
        !/^[a-z][a-z0-9-]*$/.test(entry.id) ||
        typeof entry.nameKey !== "string" ||
        !entry.nameKey ||
        typeof entry.descriptionKey !== "string" ||
        !entry.descriptionKey ||
        typeof entry.create !== "function" ||
        (entry.presentation !== undefined &&
          !["mini", "sidebar", "workspace"].includes(entry.presentation)) ||
        (entries.has(entry.id) && !entries.get(entry.id).lazy)
      )
        throw Error("Invalid or duplicate game registration");
      entries.set(entry.id, Object.freeze({ ...entry }));
    },
    list() {
      const { t, locale } = WorkTimeApp.i18n;
      const collator = new Intl.Collator(locale, { numeric: true });
      const menuName = (entry) =>
        t(entries.get(entry.menuNeighbor)?.nameKey ?? entry.nameKey);
      const menuOrder = (entry) => entry.menuOrder ?? entry.id;
      return [...entries.values()]
        .filter(({ id }) => isVisible(id))
        .sort(
          (a, b) =>
            collator.compare(menuName(a), menuName(b)) ||
            menuOrder(a).localeCompare(menuOrder(b)),
        );
    },
    get: (id) => (isVisible(id) ? entries.get(id) : undefined),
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
