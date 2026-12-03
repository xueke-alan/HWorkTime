"use strict";
WorkTimeApp.games.register({
  id: "game-pocket-pet",
  nameKey: "games.pocketPet.name",
  descriptionKey: "games.pocketPet.description",
  icon: "game-pocket-pet",
  presentation: "mini",
  create({ container, signal, onReturn }) {
    const rules = WorkTimeApp.games.pocketPetRules;
    const storage = WorkTimeApp.services.gameArchive.session();
    const t = (key, params) =>
      WorkTimeApp.i18n.t("games.pocketPet." + key, params);
    const shell = document.createElement("div");
    shell.className = "pocket-pet-case";
    let frame = null;
    let disposed = false;
    function pause() {
      if (!frame) return;
      const previous = frame;
      if (previous.pocketClosing) return;
      previous.pocketClosing = true;
      // App.save serializes synchronously before its promise continuation.
      // Remove the entire child realm so hidden activities cannot keep ticking.
      try {
        previous.pocketGame?.save();
      } finally {
        previous.pocketHost = null;
        previous.remove();
        shell.remove();
        frame = null;
      }
    }
    function resume() {
      if (frame || disposed || signal.aborted) return;
      const view = document.createElement("iframe");
      view.className = "pocket-pet-frame";
      view.title = t("name");
      view.setAttribute(
        "sandbox",
        "allow-scripts allow-same-origin allow-downloads",
      );
      let lastRead;
      view.pocketHost = {
        language: WorkTimeApp.i18n.locale,
        t,
        pinned: () =>
          !!WorkTimeApp.ui.dateInfo?.isGamePinned?.("game-pocket-pet"),
        togglePin() {
          const ui = WorkTimeApp.ui.dateInfo;
          ui?.setGamePinned?.("game-pocket-pet", !this.pinned());
        },
        read() {
          const text = storage.getItem(rules.key);
          lastRead = text;
          if (text === null) return {};
          const save = rules.restore(JSON.parse(text));
          if (!save) throw Error(t("invalidSave"));
          return save.data;
        },
        write(data) {
          if (frame !== view || disposed) return;
          if (storage.getItem(rules.key) !== lastRead)
            throw Error(t("saveConflict"));
          const save = rules.restore({ format: "tamaweb-1.15.3", data });
          if (!save) throw Error(t("saveFailed"));
          const text = JSON.stringify(save);
          storage.setItem(rules.key, text);
          lastRead = text;
        },
        exit() {
          if (frame === view) onReturn();
        },
      };
      view.src = "assets/vendor/pocket-companion/index.html";
      frame = view;
      shell.append(view);
      container.append(shell);
    }
    return {
      toolbar: false,
      focusTarget: () => frame,
      pause,
      resume,
      refresh() {
        if (!frame || frame.pocketHost?.language === WorkTimeApp.i18n.locale)
          return;
        const focused = document.activeElement === frame;
        pause();
        resume();
        if (focused) frame?.focus({ preventScroll: true });
      },
      dispose() {
        pause();
        disposed = true;
      },
    };
  },
});
