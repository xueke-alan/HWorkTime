"use strict";
WorkTimeApp.games.register({
  id: "game-pocket-pet",
  nameKey: "games.pocketPet.name",
  descriptionKey: "games.pocketPet.description",
  icon: "game-pocket-pet",
  presentation: "mini",
  create({ container, signal, onReturn, startedAt }) {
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
    let initialStart = startedAt;
    const now = () => window.performance?.now() ?? Date.now();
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
      const frameStart = now();
      const launchStart = initialStart ?? frameStart;
      initialStart = undefined;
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
      let bootReading;
      let preparing;
      let pendingDiskCommit;
      const active = () =>
        frame === view && !view.pocketClosing && !disposed && !signal.aborted;
      const rounded = (value) => Math.round(value * 10) / 10;
      const stages = {
        launcher: { fromMs: 0, durationMs: rounded(frameStart - launchStart) },
      };
      const milestones = {};
      const mediaDetails = {};
      const startup = {
        phase(name, start = now()) {
          return () => {
            stages[name] = {
              fromMs: rounded(start - launchStart),
              durationMs: rounded(now() - start),
            };
          };
        },
        milestone(name) {
          if (!active() || Object.hasOwn(milestones, name)) return;
          milestones[name] = rounded(now() - launchStart);
          if (
            milestones.firstFrameMs === undefined ||
            milestones.loadingHiddenMs === undefined
          )
            return;
          const report = {
            firstInPage: !WorkTimeApp.games.pocketPetStartupTiming,
            scriptRequests: startup.scriptRequests,
            ...milestones,
            stages: { ...stages },
            mediaDetails: { ...mediaDetails },
          };
          WorkTimeApp.games.pocketPetStartupTiming = report;
          console.info("[口袋伙伴] 启动计时 (ms)", report);
        },
      };
      startup.frameReady = startup.phase("iframe", frameStart);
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
      const queueDiskSave = (next, failure) =>
        status.queueSave(async () => {
          try {
            const text = typeof next === "function" ? await next() : next;
            if (diskText !== text) {
              await disk.writeSave(diskText, text);
              diskText = text;
            }
            view.contentWindow?.PocketHostStatus?.("");
            return true;
          } catch (error) {
            view.contentWindow?.PocketHostStatus?.(
              error.message === "saveConflict"
                ? "saveConflict"
                : (failure ??
                    (browserAvailable ? "diskSaveFailed" : "saveFailed")),
            );
            return false;
          }
        });
      const verifyBrowserSave = () => {
        if (browserAvailable && storage.getItem(rules.key) !== lastRead)
          throw Error(t("saveConflict"));
      };
      const validateSave = (data) =>
        rules.restore({ format: "tamaweb-1.15.3", data });
      const encodeSave = (data) => {
        const save = validateSave(data);
        if (!save) throw Error(t("saveFailed"));
        return JSON.stringify(save);
      };
      async function readLatest() {
        try {
          return await status.readSave(storage);
        } catch (error) {
          throw Error(
            t(
              error.message === "invalidSave"
                ? "invalidSave"
                : "saveLoadFailed",
            ),
          );
        }
      }
      view.pocketHost = {
        language: WorkTimeApp.i18n.locale,
        startup,
        validateSave,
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
          const local = await media?.open(mediaDetails);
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
        prefetchSave() {
          bootReading ??= readLatest();
          return bootReading;
        },
        async read() {
          const save = await (bootReading ?? readLatest());
          bootReading = undefined;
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
        write(data, confirmed, fallback) {
          if (frame !== view || disposed) {
            if (confirmed) throw Error(t("saveFailed"));
            return;
          }
          verifyBrowserSave();
          const text = encodeSave(data);
          if (fallback && pendingDiskCommit) {
            const pending = pendingDiskCommit;
            const fallbackText = encodeSave(fallback);
            let accepted = data;
            // Queue the snapshot in the host before the game iframe can close.
            return queueDiskSave(async () => {
              if (await pending) return text;
              accepted = fallback;
              return fallbackText;
            }).then((ok) => {
              if (!ok) throw Error(t("saveFailed"));
              return accepted;
            });
          }
          writeBrowser(text);
          lastRead = text;
          if (disk) {
            const saved = queueDiskSave(text);
            if (confirmed && !browserAvailable) {
              pendingDiskCommit = saved;
              return saved.then((ok) => {
                if (pendingDiskCommit === saved) pendingDiskCommit = null;
                if (!ok) throw Error(t("saveFailed"));
              });
            }
          }
        },
        async clear(data) {
          if (!active()) return false;
          try {
            verifyBrowserSave();
            const text = encodeSave(data);
            if (disk && !(await queueDiskSave(text, "clearFailed")))
              return false;
            if (!active()) return false;
            verifyBrowserSave();
            writeBrowser(text);
            lastRead = text;
            return true;
          } catch (error) {
            view.contentWindow?.PocketHostStatus?.(
              error.message === t("saveConflict")
                ? "saveConflict"
                : "clearFailed",
            );
            return false;
          }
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
