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
    const status = WorkTimeApp.services.pocketPetStatus;
    const storage = WorkTimeApp.services.gameArchive.session();
    const t = (key, params) =>
      WorkTimeApp.i18n.t("games.pocketPet." + key, params);
    const shell = document.createElement("div");
    shell.className = "pocket-pet-case";
    let frame = null;
    let disposed = false;
    let suspended = false;
    function closeFrame() {
      if (!frame) return;
      const previous = frame;
      if (previous.pocketClosing) return;
      previous.pocketClosing = true;
      // App.save serializes synchronously before its promise continuation.
      try {
        previous.pocketGame?.save();
      } finally {
        previous.pocketMedia?.release();
        previous.pocketHost = null;
        previous.remove();
        shell.remove();
        frame = null;
        suspended = false;
        status.endLive(previous);
      }
    }
    function pause({ retainFrame = false } = {}) {
      if (!retainFrame) return closeFrame();
      if (!frame || suspended) return;
      suspended = true;
      frame.pocketGame?.pause?.();
      frame.pocketGame?.save();
    }
    function resume() {
      if (disposed || signal.aborted) return;
      if (frame && frame.pocketHost.language !== WorkTimeApp.i18n.locale)
        closeFrame();
      if (frame) {
        suspended = false;
        frame.pocketGame?.resume?.();
        return;
      }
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
      let bootSave;
      let preparing;
      const active = () =>
        frame === view && !view.pocketClosing && !disposed && !signal.aborted;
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
        status.queueSave(async () => {
          try {
            if (diskText !== next) {
              await disk.writeSave(diskText, next);
              diskText = next;
            }
            view.contentWindow?.PocketHostStatus?.("");
          } catch (error) {
            view.contentWindow?.PocketHostStatus?.(
              error.message === "saveConflict"
                ? "saveConflict"
                : browserAvailable
                  ? "diskSaveFailed"
                  : "saveFailed",
            );
          }
        });
      };
      async function readLatest() {
        try {
          return await status.readSave(storage);
        } catch (error) {
          if (error.message === "invalidSave") throw Error(t("invalidSave"));
          throw error;
        }
      }
      view.pocketHost = {
        language: WorkTimeApp.i18n.locale,
        isPaused: () => suspended,
        t,
        isFooterVisible: status.isFooterVisible,
        setFooterVisible(visible) {
          if (active()) status.setFooterVisible(visible);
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
          const wasSuspended = suspended;
          closeFrame();
          if (wasSuspended) return;
          resume();
          frame?.focus();
        },
        async read() {
          const save = await readLatest();
          if (!active()) return {};
          bootSave = save.text;
          disk = save.disk;
          lastRead = save.browserText;
          diskText = save.folderText;
          browserAvailable = save.browserAvailable;
          if (save.fromFolder) {
            writeBrowser(save.text);
            lastRead = save.text;
          } else if (disk && save.text !== null && save.text !== diskText) {
            queueDiskSave(save.text);
          }
          return save.data;
        },
        prepareRestore() {
          if (!preparing) {
            const host = this;
            const currentSave = async () => {
              const save = await readLatest();
              if (!active()) return null;
              if (save.text === bootSave) return save;
              host.restart();
              return null;
            };
            preparing = (async () => {
              const save = await currentSave();
              if (!save) return null;
              const result = await status.restore(
                save.data,
                Date.now(),
                active,
              );
              return result && (await currentSave()) ? result : null;
            })().catch((error) => {
              if (!active() || error.name === "AbortError") return null;
              throw error;
            });
          }
          return preparing;
        },
        publishPetStatus(snapshot) {
          if (active()) status.showLive(view, snapshot);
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
      requestLeave: (restoreFocus) =>
        frame?.pocketGame?.requestLeave?.(restoreFocus) ?? false,
      pause,
      resume,
      refresh() {
        if (
          !frame ||
          suspended ||
          frame.pocketHost.language === WorkTimeApp.i18n.locale
        )
          return;
        const focused = document.activeElement === frame;
        resume();
        if (focused) frame?.focus({ preventScroll: true });
      },
      dispose() {
        closeFrame();
        disposed = true;
      },
    };
  },
});
