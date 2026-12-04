"use strict";
WorkTimeApp.games.register({
  id: "game-pocket-pet",
  nameKey: "games.pocketPet.name",
  descriptionKey: "games.pocketPet.description",
  icon: "game-pocket-pet",
  presentation: "mini",
  create({ container, signal, onReturn }) {
    const rules = WorkTimeApp.games.pocketPetRules;
    const media = WorkTimeApp.games.pocketPetMedia;
    const storage = WorkTimeApp.services.gameArchive.session();
    const t = (key, params) =>
      WorkTimeApp.i18n.t("games.pocketPet." + key, params);
    const shell = document.createElement("div");
    shell.className = "pocket-pet-case";
    let frame = null;
    let disposed = false;
    let saveQueue = Promise.resolve();
    const unpackSave = (text) => {
      if (text === null) return null;
      try {
        const save = rules.restore(JSON.parse(text));
        if (save) return save.data;
      } catch {
        // Preserve unreadable saves on disk and in the game archive.
      }
      throw Error("invalidSave");
    };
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
        previous.pocketMedia?.release();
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
      let diskText;
      let disk;
      let browserAvailable = true;
      const writeBrowser = (next) => {
        if (!browserAvailable) return;
        try {
          storage.setItem(rules.key, next);
        } catch (error) {
          if (
            !disk ||
            !["SecurityError", "QuotaExceededError"].includes(error.name)
          )
            throw error;
          browserAvailable = false;
        }
      };
      const queueDiskSave = (next) => {
        saveQueue = saveQueue
          .then(async () => {
            if (diskText !== next) {
              await disk.writeSave(diskText, next);
              diskText = next;
            }
            view.contentWindow?.PocketHostStatus?.("");
          })
          .catch((error) => {
            view.contentWindow?.PocketHostStatus?.(
              error.message === "saveConflict"
                ? "saveConflict"
                : browserAvailable
                  ? "diskSaveFailed"
                  : "saveFailed",
            );
          });
      };
      view.pocketHost = {
        language: WorkTimeApp.i18n.locale,
        t,
        pinned: () =>
          !!WorkTimeApp.ui.dateInfo?.isGamePinned?.("game-pocket-pet"),
        togglePin() {
          const ui = WorkTimeApp.ui.dateInfo;
          ui?.setGamePinned?.("game-pocket-pet", !this.pinned());
        },
        offlineData: () => media.data(),
        words: (locale) => media.words(locale),
        codeURL: (file) =>
          WorkTimeApp.services.assets.url(media.directory + file),
        folderState: () => WorkTimeApp.services.runtimeFolder?.state || {},
        async openMedia() {
          const local = await media?.open();
          if (frame !== view) {
            local?.release();
            return null;
          }
          if (local) view.pocketMedia = local;
          return local;
        },
        chooseFolder() {
          const folder = WorkTimeApp.services.runtimeFolder;
          return folder.state.status === "permission"
            ? folder.authorize()
            : folder.choose();
        },
        async importZip(file) {
          await media.importZip(file);
          return true;
        },
        restart() {
          if (frame !== view) return;
          pause();
          resume();
          frame?.focus();
        },
        async read() {
          disk = await media.openSave().catch(() => null);
          if (frame !== view) return {};
          const prepare = (text, folderText) => {
            lastRead = text;
            diskText = folderText;
            let browserSave, folderSave;
            try {
              browserSave = unpackSave(text);
              folderSave = unpackSave(folderText);
            } catch {
              throw Error(t("invalidSave"));
            }
            if (
              folderSave &&
              (!browserSave ||
                (folderSave.last_time || 0) > (browserSave.last_time || 0))
            ) {
              writeBrowser(folderText);
              lastRead = folderText;
              return folderSave;
            }
            if (disk && text !== null && text !== folderText)
              queueDiskSave(text);
            return browserSave || {};
          };
          if (!disk) return prepare(storage.getItem(rules.key), null);
          return saveQueue.then(async () => {
            let text = null;
            try {
              text = storage.getItem(rules.key);
            } catch {
              browserAvailable = false;
            }
            return prepare(text, await disk.readSave());
          });
        },
        write(data) {
          if (frame !== view || disposed) return;
          if (browserAvailable && storage.getItem(rules.key) !== lastRead)
            throw Error(t("saveConflict"));
          const save = rules.restore({ format: "tamaweb-1.15.3", data });
          if (!save) throw Error(t("saveFailed"));
          const text = JSON.stringify(save);
          writeBrowser(text);
          lastRead = text;
          if (disk) queueDiskSave(text);
        },
        exit() {
          if (frame === view) onReturn();
        },
      };
      frame = view;
      if (media && window.location?.protocol === "file:") {
        media
          .data()
          .then((offline) => {
            if (frame !== view) return;
            view.pocketHost.offline = offline;
            view.srcdoc = offline.frame;
          })
          .catch(() => {
            if (frame !== view) return;
            view.title = t("loadError", { file: "offline-data.js" });
            view.srcdoc = "<p>" + view.title + "</p>";
          });
      } else view.src = "assets/vendor/pocket-companion/index.html";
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
