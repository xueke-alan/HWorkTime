"use strict";
/** Projects live pet state or the restored save into the footer. */
WorkTimeApp.services.pocketPetStatus = (() => {
  const id = "game-pocket-pet";
  const footerVisibilityKey = "worktime.games.pocket-pet.footer-visible.v1";
  const languageFile = "assets/vendor/pocket-companion/language.js";
  const nameResolvers = new Map();
  const stageLabels = {
    baby: "footerStageBaby",
    child: "footerStageChild",
    teen: "footerStageTeen",
    adult: "footerStageAdult",
    elder: "footerStageElder",
  };
  const engineFiles = [
    "resources/data/CharacterDefinitions.js",
    "resources/data/GrowthChart.js",
    "src/OfflinePet.js",
  ].map((file) => "assets/vendor/pocket-companion/" + file);
  let saves = Promise.resolve();
  let view = null;
  let liveOwner = null;
  let footerVisible = false;

  function updateFooterVisibility(visible) {
    if (footerVisible === visible) return;
    footerVisible = visible;
    view?.render();
  }

  function syncFooterVisibility() {
    try {
      updateFooterVisibility(
        window.localStorage.getItem(footerVisibilityKey) === "1",
      );
    } catch {
      /* Keep the current preference while storage is unavailable. */
    }
  }

  async function readSave(
    storage = WorkTimeApp.services.gameArchive.session(),
  ) {
    await saves;
    const games = WorkTimeApp.games;
    if (!games.pocketPetRules || !games.pocketPetMedia)
      await games.load(id, true);
    return games.pocketPetRules.readSave(storage, games.pocketPetMedia);
  }

  async function restore(save, asOf, active) {
    if (!save.pet) return { pet: null, asOf, elapsedMs: 0 };
    if (!globalThis.PocketPetOffline)
      await WorkTimeApp.services.assets.scripts(engineFiles);
    if (!active()) return null;
    const result = await globalThis.PocketPetOffline.restore(save, asOf, {
      offline: location.port !== "5500",
      yieldTask: async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (!active())
          throw new DOMException("Pet state changed", "AbortError");
      },
    });
    return active() ? result : null;
  }

  function loadNameResolver(locale) {
    if (!nameResolvers.has(locale)) {
      const task = Promise.all([
        WorkTimeApp.services.assets.scripts([languageFile]),
        WorkTimeApp.games.pocketPetMedia.words(locale),
      ])
        .then(([, words]) =>
          globalThis.PocketLanguage.petNameResolver(words.names),
        )
        .catch(() => {
          nameResolvers.delete(locale);
        });
      nameResolvers.set(locale, task);
    }
    return nameResolvers.get(locale);
  }

  function start(openGame) {
    const { appBridge, gameArchive } = WorkTimeApp.services;
    const registration = appBridge.register(id, { open: () => openGame(id) });
    syncFooterVisibility();
    let current = null;
    let revision = 0;
    let renderRevision = 0;
    let timer;
    let disposed = false;
    async function render() {
      const token = ++renderRevision;
      if (!footerVisible) {
        registration.publishFooter(null);
        return;
      }
      let name = current?.name;
      const locale = WorkTimeApp.i18n.locale;
      if (
        ["companion", "animal", "fixed"].includes(current?.nameOrigin) &&
        locale.startsWith("zh-")
      ) {
        const resolveName = await loadNameResolver(locale);
        if (disposed || token !== renderRevision) return;
        name = resolveName?.(current) ?? name;
      }
      const t = WorkTimeApp.i18n.t;
      const translated = (name) => t("games.pocketPet." + name);
      const actionLabel = translated("footerDetails");
      const openLabel = translated("footerOpen");
      const hungerLabel = translated("footerHunger");
      const moodLabel = translated("footerMood");
      if (current) {
        const pose = current.egg
          ? "egg"
          : current.sleeping
            ? "asleep"
            : "awake";
        const stage = stageLabels[current.stage];
        const formatter = new Intl.NumberFormat(locale, {
          style: "percent",
        });
        const hintText = current.egg
          ? translated("footerEgg")
          : [
              `${moodLabel}\t${formatter.format(current.mood / 100)}`,
              `${hungerLabel}\t${formatter.format(current.hunger / 100)}`,
              `${translated("footerSleep")}\t${translated(current.sleeping ? "footerAsleep" : "footerAwake")}`,
            ].join("\n");
        registration.publishFooter({
          kind: "pet",
          name: name || translated("footerName"),
          growthText: stage ? translated(stage) : "",
          sprite: current.sprite,
          frameSize: current.frameSize,
          pose,
          hunger: current.egg ? null : current.hunger,
          moodLevel: current.egg ? null : current.moodLevel,
          actionLabel,
          openLabel,
          hintText,
        });
        return;
      }
      registration.publishFooter({
        kind: "pet",
        name: translated("footerName"),
        growthText: "",
        sprite: "",
        frameSize: 0,
        pose: "empty",
        hunger: null,
        moodLevel: null,
        actionLabel,
        openLabel,
        hintText: translated("footerEmpty"),
      });
    }
    function show(status) {
      current = status;
      render();
    }
    function recoveringArchive() {
      try {
        return gameArchive.pendingRecovery?.();
      } catch {
        return false;
      }
    }
    async function refresh() {
      clearTimeout(timer);
      const token = ++revision;
      const active = () =>
        !disposed && !document.hidden && !liveOwner && revision === token;
      if (!active()) return;
      try {
        if (recoveringArchive()) return;
        const { data } = await readSave();
        if (!active()) return;
        const result = await restore(data, Date.now(), active);
        if (active() && result)
          show(
            globalThis.PocketPetOffline?.status(result.pet, result.asOf) ??
              null,
          );
      } catch {
        if (active()) show(null);
      } finally {
        if (active()) timer = setTimeout(refresh, 60000);
      }
    }
    function storageChanged(event) {
      if (event.key === null || event.key === footerVisibilityKey)
        syncFooterVisibility();
      if (
        event.key === null ||
        [
          gameArchive.keys["game-tamaweb"],
          gameArchive.REVISION,
          gameArchive.JOURNAL,
        ].includes(event.key)
      )
        void refresh();
    }
    function gameSaved(event) {
      if (event.detail === "game-tamaweb") void refresh();
    }
    const unlistenFolder =
      WorkTimeApp.services.runtimeFolder?.subscribe(refresh);
    document.addEventListener("visibilitychange", refresh);
    document.addEventListener("worktime:languagechange", render);
    window.addEventListener("storage", storageChanged);
    window.addEventListener("worktime:gamearchive", refresh);
    window.addEventListener("worktime:gamesaved", gameSaved);
    view = { show, refresh, render };
    render();
    void refresh();
    return () => {
      disposed = true;
      clearTimeout(timer);
      view = null;
      unlistenFolder?.();
      window.removeEventListener("worktime:gamesaved", gameSaved);
      window.removeEventListener("worktime:gamearchive", refresh);
      window.removeEventListener("storage", storageChanged);
      document.removeEventListener("worktime:languagechange", render);
      document.removeEventListener("visibilitychange", refresh);
      registration.dispose();
    };
  }

  return {
    start,
    isFooterVisible: () => footerVisible,
    setFooterVisible(visible) {
      if (footerVisible === visible) return;
      try {
        window.localStorage.setItem(footerVisibilityKey, visible ? "1" : "0");
      } catch {
        /* The preference can remain in memory. */
      }
      updateFooterVisibility(visible);
    },
    readSave,
    restore,
    queueSave(save) {
      saves = saves.then(save);
      return saves;
    },
    showLive(owner, status) {
      liveOwner = owner;
      view?.show(status);
    },
    endLive(owner) {
      if (liveOwner !== owner) return;
      liveOwner = null;
      void view?.refresh();
    },
  };
})();
