"use strict";
/** Device-local directory capability; deliberately excluded from archive serialization. */
WorkTimeApp.services.runtimeFolder = (() => {
  let database,
    initialization,
    handle = null,
    status = "loading",
    busy = false,
    layoutVersion = 0,
    candidate = null,
    revision = 0,
    progress = "",
    detail = "",
    imports = 0,
    importQueue = Promise.resolve(),
    reloadPending = false,
    closed = false;
  let migration = [];
  let onlineRoot = null;
  let onlineTask;
  const initialDirectories = ["backups", "ebooks", "music", "game"];
  const backupDirectories = [
    "automatic",
    "manual",
    "automatic/day",
    "automatic/hour",
  ];
  const initialPaths = [
    ...initialDirectories,
    ...backupDirectories.map((path) => "backups/" + path),
  ];
  const repairRoots = new WeakMap();
  const listeners = new Set();
  const channel =
    typeof BroadcastChannel === "function"
      ? new BroadcastChannel("worktime-runtime-folder")
      : null;
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    closed = true;
    channel?.close();
    void database?.then((db) => db.close()).catch(() => {});
  });
  channel?.addEventListener("message", () => {
    reloadPending = true;
    void reload();
  });
  const supported = () => typeof window.showDirectoryPicker === "function";
  function notify() {
    if (
      onlineRoot &&
      (onlineRoot !== handle || (!busy && status !== "available"))
    ) {
      WorkTimeApp.services.sharedFolderTransport?.forgetOwnServer();
      onlineRoot = null;
      onlineTask = null;
    }
    if (!closed && !busy && !imports && status === "available")
      void prepareOnlineServer().catch(() => {});
    listeners.forEach((listener) => listener());
    void reload();
  }

  function prepareOnlineServer(retry = false) {
    if (closed || busy || imports || status !== "available" || !handle)
      return Promise.resolve(null);
    if (!retry && onlineRoot === handle && onlineTask) return onlineTask;
    const selected = handle;
    onlineRoot = selected;
    onlineTask = (async () => {
      await WorkTimeApp.services.assets.script(
        "assets/js/services/shared-folder-transport.js",
      );
      return withLocalFiles((root) =>
        root === selected
          ? WorkTimeApp.services.sharedFolderTransport.registerOwnServer(root)
          : null,
      );
    })();
    const task = onlineTask;
    void task.then(
      (result) => {
        if (!result && onlineTask === task) onlineTask = null;
      },
      () => {},
    );
    return task;
  }

  async function ensureOnlineServer(retry = false) {
    await initialize();
    return prepareOnlineServer(retry);
  }
  async function reload() {
    if (closed || !reloadPending || busy || imports) return;
    reloadPending = false;
    try {
      // Coalesce broadcasts and serialize reloading with local and remote writes.
      await run(() =>
        locked(async () => {
          initialization = null;
          candidate = null;
          await initialize();
          revision++;
          document.dispatchEvent(new Event("worktime:runtimefolderchange"));
        }),
      );
    } catch {
      status = "storageFailed";
      notify();
    }
  }
  function fail(code, message = "") {
    detail = message;
    status = code;
    notify();
    return Object.assign(Error(code), { folderCode: code });
  }
  function open() {
    if (!database)
      database = new Promise((resolve, reject) => {
        let failed = false;
        const request = indexedDB.open("worktime-backup-folder", 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore("settings");
        request.onsuccess = () => {
          const db = request.result;
          if (failed) {
            db.close();
            return;
          }
          db.onversionchange = () => {
            db.close();
            database = null;
          };
          resolve(db);
        };
        request.onerror = () => {
          failed = true;
          reject(request.error || Error("Storage unavailable"));
        };
        request.onblocked = () => {
          failed = true;
          reject(Error("Storage blocked"));
        };
      }).catch((error) => {
        database = null;
        throw error;
      });
    return database;
  }
  async function store(value, aliases = []) {
    const db = await open();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("settings", "readwrite");
      const settings = tx.objectStore("settings");
      if (value)
        settings.put(
          { handle: value, layoutVersion: 1, migration: aliases },
          "runtime",
        );
      else {
        settings.delete("runtime");
        settings.delete("directory");
      }
      tx.oncomplete = resolve;
      tx.onabort = tx.onerror = () =>
        reject(tx.error || Error("Storage unavailable"));
    });
  }
  async function refreshPermission() {
    if (!supported()) {
      status = "unsupported";
      return;
    }
    if (!handle) {
      status = "needsInitialization";
      return;
    }
    try {
      status =
        (await handle.queryPermission({ mode: "readwrite" })) === "granted"
          ? layoutVersion === 1
            ? "available"
            : "needsInitialization"
          : "permission";
    } catch {
      status = "failed";
    }
  }
  async function readSaved() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("settings");
      const request = tx.objectStore("settings").get("runtime");
      let value;
      request.onsuccess = () => {
        value = request.result;
        if (!value) {
          const legacy = tx.objectStore("settings").get("directory");
          legacy.onsuccess = () => {
            value = legacy.result
              ? { handle: legacy.result, layoutVersion: 0 }
              : null;
          };
        }
      };
      tx.oncomplete = () => resolve(value || null);
      tx.onabort = tx.onerror = () =>
        reject(tx.error || Error("Storage unavailable"));
    });
  }
  function initialize() {
    if (!initialization)
      initialization = (async () => {
        try {
          const saved = await readSaved();
          layoutVersion = saved?.layoutVersion || 0;
          migration = saved?.migration || [];
          const next = saved?.handle || null;
          const sameOnlineRoot =
            next &&
            onlineRoot &&
            (await onlineRoot.isSameEntry(next).catch(() => false));
          handle = sameOnlineRoot ? onlineRoot : next;
          await refreshPermission();
        } catch {
          status = "storageFailed";
        }
        notify();
      })();
    return initialization;
  }
  async function run(action, importing = false) {
    if (busy || (imports && !importing))
      throw Object.assign(Error("busy"), { folderCode: "busy" });
    busy = true;
    notify();
    try {
      return await action();
    } finally {
      busy = false;
      notify();
    }
  }
  // Call picker/permission APIs before awaiting anything to preserve the click gesture.
  function choose() {
    if (!supported()) return Promise.reject(fail("unsupported"));
    return run(async () => {
      let selected;
      try {
        selected = await window.showDirectoryPicker({
          mode: "readwrite",
          id: "worktime-auto-backup",
        });
      } catch (error) {
        if (error.name === "AbortError") return false;
        throw fail(
          ["SecurityError", "NotSupportedError"].includes(error.name)
            ? "unsupported"
            : error.name === "NotAllowedError"
              ? "permission"
              : "failed",
        );
      }
      await initialize();
      return locked(() => configure(selected));
    });
  }
  function reset() {
    return run(() =>
      locked(async () => {
        await initialize();
        try {
          await store(null);
        } catch {
          throw fail("storageFailed");
        }
        handle = candidate = null;
        migration = [];
        layoutVersion = 0;
        status = "needsInitialization";
        changed();
        document.dispatchEvent(new Event("worktime:folderreset"));
        return true;
      }),
    );
  }
  // A selection is a proposal, never the active handle or recovery candidate.
  function pickReplacement() {
    if (!supported()) return Promise.reject(Error("unsupported"));
    return run(async () => {
      let selected;
      try {
        selected = await window.showDirectoryPicker({
          mode: "readwrite",
          id: "worktime-auto-backup",
        });
      } catch (error) {
        if (error.name === "AbortError") return null;
        throw error;
      }
      await initialize();
      return { selected, source: handle };
    });
  }
  function changeFolder(
    selection,
    { migrate = false, signal, progress: report = () => {} } = {},
  ) {
    return run(() =>
      locked(async () => {
        initialization = null;
        await initialize();
        const source = handle;
        const previousStatus = status;
        const check = () => {
          if (signal?.aborted)
            throw new DOMException("Cancelled", "AbortError");
        };
        try {
          if (
            !source ||
            !selection?.source ||
            !(await source.isSameEntry(selection.source))
          )
            throw Object.assign(Error("sourceChanged"), {
              folderCode: "sourceChanged",
            });
          const target = selection.selected;
          if (await source.isSameEntry(target))
            throw Object.assign(Error("sameFolder"), {
              folderCode: "sameFolder",
            });
          if (
            (await source.resolve(target)) !== null ||
            (await target.resolve(source)) !== null
          )
            throw Object.assign(Error("nestedFolder"), {
              folderCode: "nestedFolder",
            });
          if (
            (await target.queryPermission({ mode: "readwrite" })) !== "granted"
          )
            throw Object.assign(Error("permission"), {
              folderCode: "permission",
            });
          if (
            migrate &&
            (await source.queryPermission({ mode: "readwrite" })) !== "granted"
          )
            throw Object.assign(Error("sourcePermission"), {
              folderCode: "sourcePermission",
            });
          await WorkTimeApp.services.assets.script(
            "assets/js/services/runtime-migration.js",
          );
          const result = await WorkTimeApp.services.runtimeMigration.copy(
            source,
            target,
            { migrate, signal, progress: report },
          );
          check();
          const aliases = migrate
            ? result.music.map((item) => ({
                path: item.path,
                fingerprints: [
                  ...new Set([
                    ...(migration.find(
                      (old) =>
                        old.path === item.path &&
                        old.fingerprints.includes(item.before),
                    )?.fingerprints || []),
                    item.before,
                    item.after,
                  ]),
                ],
              }))
            : [];
          report({ ...result, phase: "saving" });
          check();
          // No cancellation after the atomic IndexedDB commit begins.
          try {
            if (migrate)
              await WorkTimeApp.services.usageStats?.migrateDirectory(
                source,
                target,
              );
            await store(target, aliases);
          } catch (error) {
            error.folderCode = "storageFailed";
            throw error;
          }
          handle = target;
          candidate = null;
          migration = aliases;
          layoutVersion = 1;
          status = "available";
          detail = progress = "";
          changed();
          notify();
          return result;
        } catch (error) {
          // Replacement failures never turn a proposal into the recovery target.
          status = previousStatus;
          notify();
          throw error;
        }
      }),
    );
  }
  function authorize() {
    return run(async () => {
      const selected = candidate || handle;
      if (!selected) throw fail("needsInitialization");
      try {
        if (
          (await selected.requestPermission({ mode: "readwrite" })) !==
          "granted"
        )
          throw fail("permission");
      } catch (error) {
        throw fail(error.folderCode || "permission");
      }
      return locked(() => configure(selected));
    });
  }
  const repairError = (folderCode) =>
    Object.assign(Error(folderCode), { folderCode });
  async function repairRoot(expected) {
    const saved = await readSaved().catch(() => {
      throw repairError("storageFailed");
    });
    if (
      !expected ||
      !saved?.handle ||
      saved.layoutVersion !== 1 ||
      !(await expected.isSameEntry(saved.handle))
    ) {
      reloadPending = true;
      throw repairError("sourceChanged");
    }
    if (
      (await saved.handle.queryPermission({ mode: "readwrite" })) !== "granted"
    )
      throw repairError("permission");
    return saved.handle;
  }
  function authorizeRepair() {
    return run(async () => {
      const expected = handle;
      if (!expected || candidate || layoutVersion !== 1)
        throw repairError("sourceChanged");
      // Like the picker, request permission in the button's activation gesture.
      if (
        (await expected.requestPermission({ mode: "readwrite" })) !== "granted"
      )
        throw repairError("permission");
      await locked(() => repairRoot(expected));
    });
  }
  function scanRepair(options = {}) {
    return run(async () => {
      const expected = handle;
      if (!expected || candidate || layoutVersion !== 1)
        throw repairError("sourceChanged");
      if ((await expected.queryPermission({ mode: "readwrite" })) !== "granted")
        throw repairError("permission");
      await WorkTimeApp.services.assets.script(
        "assets/js/services/runtime-repair.js",
      );
      const repair = WorkTimeApp.services.runtimeRepair;
      const [resources] = await Promise.all([
        repair.catalog(options.signal),
        WorkTimeApp.services.assets
          .script("assets/js/games/pocket-pet-rules.js")
          .catch(() => {}),
      ]);
      options.signal?.throwIfAborted();
      const root = await locked(() => repairRoot(expected));
      // Directory reads and hashing can take minutes. Keep the shared lock
      // available for backups and resource reads while building the preview.
      const plan = await repair.scan(root, resources, {
        ...options,
        directories: [...initialPaths, "english", "usage"],
      });
      await locked(() => repairRoot(expected));
      options.signal?.throwIfAborted();
      const preview = {
        paths: plan.tasks.flatMap((task) =>
          (task.items || [task]).map(({ path }) => ({ path, kind: task.kind })),
        ),
        issues: plan.issues,
        bytes: plan.bytes,
      };
      repairRoots.set(preview, { expected, plan });
      return preview;
    });
  }
  async function repairFolder(preview, options = {}) {
    let refreshLibraries = false;
    const result = await run(async () => {
      const entry = repairRoots.get(preview);
      if (!entry) throw repairError("sourceChanged");
      repairRoots.delete(preview);
      const access = (action) =>
        locked(async () => action(await repairRoot(entry.expected)));
      const result = await WorkTimeApp.services.runtimeRepair.apply(
        entry.plan,
        access,
        options,
      );
      if (result.stopped === "permission") status = "permission";
      else if (!result.stopped) {
        const hasDirectoryFailure = result.issues.some(({ path }) =>
          initialPaths.includes(path),
        );
        if (
          status !== "available" &&
          !result.cancelled &&
          !hasDirectoryFailure
        ) {
          await refreshPermission();
          if (status === "available") detail = progress = "";
        }
        refreshLibraries = result.repaired.some(
          (path) => path === "ebooks" || path === "music",
        );
      }
      return result;
    });
    if (refreshLibraries) changed();
    return result;
  }
  function write(name, text, { kind } = {}) {
    if (!["day", "hour", "manual"].includes(kind))
      return Promise.reject(Error("Invalid backup kind"));
    const directoryPath = kind === "manual" ? "manual" : "automatic/" + kind;
    if (
      !name ||
      /[\\/\u0000-\u001f]/.test(name) ||
      name === "." ||
      name === ".."
    )
      return Promise.reject(Error("Invalid backup filename"));
    return run(() =>
      locked(async () => {
        if (candidate || status === "storageFailed")
          throw fail(
            status === "available" ? "needsInitialization" : status,
            detail,
          );
        // Read the committed root while holding the same lock as folder switching.
        initialization = null;
        await initialize();
        const backups = await getDirectory("backups");
        const directory = await prepareBackups(backups, directoryPath);
        let writable;
        let uniqueName;
        let written = false;
        try {
          // A UUID also protects files created in the same second or another page.
          const dot = name.lastIndexOf(".");
          uniqueName =
            name.slice(0, dot) + "-" + crypto.randomUUID() + name.slice(dot);
          const file = await directory.getFileHandle(uniqueName, {
            create: true,
          });
          writable = await file.createWritable();
          await writable.write(text);
          await writable.close();
          written = true;
          if (kind !== "manual")
            await pruneBackups(directory, kind === "hour" ? 72 : 14);
          status = "available";
          detail = "";
          return true;
        } catch (error) {
          // A cleanup failure must preserve the newly committed backup.
          if (!written) {
            try {
              await writable?.abort();
            } catch {}
            try {
              if (uniqueName) await directory.removeEntry(uniqueName);
            } catch {}
          }
          throw fail(
            error.name === "NotAllowedError" ? "permission" : "failed",
            "backups/" + directoryPath,
          );
        }
      }),
    );
  }
  async function pruneBackups(directory, limit) {
    const files = [];
    for await (const [name, entry] of directory.entries()) {
      if (entry.kind !== "file") continue;
      // Read the timestamp independently of the localized filename prefix.
      const match = name.match(/(\d{8}-\d{6})(?:-[0-9a-f-]{36})?\.json$/i);
      if (match)
        files.push({
          name,
          timestamp: match[1],
          modified: (await entry.getFile()).lastModified,
        });
    }
    files.sort(
      (a, b) =>
        a.timestamp.localeCompare(b.timestamp) ||
        a.modified - b.modified ||
        a.name.localeCompare(b.name),
    );
    for (const file of files.slice(0, Math.max(0, files.length - limit)))
      await directory.removeEntry(file.name);
  }
  async function prepareBackups(backups, selectedPath) {
    const directories = new Map([["", backups]]);
    for (const path of backupDirectories) {
      const slash = path.lastIndexOf("/");
      const parent = slash < 0 ? "" : path.slice(0, slash);
      try {
        directories.set(
          path,
          await directories
            .get(parent)
            .getDirectoryHandle(path.slice(slash + 1), {
              create: true,
            }),
        );
      } catch (error) {
        throw fail(
          error.name === "TypeMismatchError"
            ? "conflict"
            : error.name === "NotAllowedError"
              ? "permission"
              : "failed",
          "backups/" + path,
        );
      }
    }
    return directories.get(selectedPath);
  }
  function locked(action) {
    return navigator.locks
      ? navigator.locks.request("worktime-runtime-folder", action)
      : action();
  }
  function changed() {
    revision++;
    if (closed) return;
    channel?.postMessage("changed");
    document.dispatchEvent(new Event("worktime:runtimefolderchange"));
  }
  async function configure(selected) {
    candidate = selected;
    if ((await selected.queryPermission({ mode: "readwrite" })) !== "granted")
      throw fail("permission");
    status = "initializing";
    detail = "";
    notify();
    for (const name of initialDirectories) {
      progress = name;
      notify();
      try {
        const directory = await selected.getDirectoryHandle(name, {
          create: true,
        });
        if (name === "backups") await prepareBackups(directory);
      } catch (error) {
        if (error.folderCode) throw error;
        throw fail(
          error.name === "TypeMismatchError"
            ? "conflict"
            : error.name === "NotAllowedError"
              ? "permission"
              : "failed",
          name,
        );
      }
    }
    const aliases =
      handle && (await handle.isSameEntry(selected)) ? migration : [];
    try {
      await store(selected, aliases);
    } catch {
      throw fail("storageFailed");
    }
    handle = selected;
    migration = aliases;
    candidate = null;
    layoutVersion = 1;
    progress = "";
    await refreshPermission();
    changed();
    notify();
    if (status !== "available") throw fail(status, selected.name);
    return true;
  }
  async function getDirectory(kind) {
    if (!["backups", "ebooks", "music"].includes(kind))
      throw Error("Invalid runtime directory");
    await initialize();
    if (status === "storageFailed") throw fail("storageFailed");
    if (candidate)
      throw fail(
        status === "initializing"
          ? "busy"
          : ["conflict", "permission", "failed"].includes(status)
            ? status
            : "needsInitialization",
        detail || progress,
      );
    await refreshPermission();
    if (status !== "available") throw fail(status);
    try {
      return await handle.getDirectoryHandle(kind);
    } catch (error) {
      throw fail(
        error.name === "NotAllowedError" ? "permission" : "needsInitialization",
        kind,
      );
    }
  }
  async function optionalDirectory(parent, name) {
    try {
      return await parent.getDirectoryHandle(name);
    } catch (error) {
      if (error.name === "NotFoundError") return null;
      throw error;
    }
  }
  async function equalResourceFiles(left, right) {
    if (left.size !== right.size) return false;
    for (let at = 0; at < left.size; at += 1024 ** 2) {
      const a = new Uint8Array(
        await left.slice(at, at + 1024 ** 2).arrayBuffer(),
      );
      const b = new Uint8Array(
        await right.slice(at, at + 1024 ** 2).arrayBuffer(),
      );
      if (a.some((value, index) => value !== b[index])) return false;
    }
    return true;
  }
  // Move only recognised resource trees. Conflicts and unknown entries stay intact.
  async function moveResourceTree(source, target) {
    for await (const [name, entry] of source.entries()) {
      if (entry.kind === "directory") {
        const next = await target.getDirectoryHandle(name, { create: true });
        await moveResourceTree(entry, next);
        try {
          await source.removeEntry(name);
        } catch (error) {
          if (
            !["InvalidModificationError", "NotFoundError"].includes(error.name)
          )
            throw error;
        }
      } else {
        const original = await entry.getFile();
        let destination;
        try {
          destination = await target.getFileHandle(name);
        } catch (error) {
          if (error.name !== "NotFoundError") throw error;
        }
        if (!destination) {
          destination = await target.getFileHandle(name, { create: true });
          const stream = await destination.createWritable();
          try {
            await stream.write(original);
            await stream.close();
          } catch (error) {
            await stream.abort().catch(() => {});
            await target.removeEntry(name).catch(() => {});
            throw error;
          }
        }
        const fresh = await entry.getFile();
        if (
          fresh.size === original.size &&
          fresh.lastModified === original.lastModified &&
          (await equalResourceFiles(original, await destination.getFile()))
        )
          await source.removeEntry(name);
      }
    }
  }
  async function migrateGameResources(selected, directory) {
    const legacy = await optionalDirectory(selected, "dependencies");
    if (!legacy) return;
    const names = ["pikafish", "rapfi", "misty-jungle", "utttai"];
    for (const name of names) {
      const old = await optionalDirectory(legacy, name);
      if (!old) continue;
      const target = await directory.getDirectoryHandle(name, { create: true });
      await moveResourceTree(old, target);
      try {
        await legacy.removeEntry(name);
      } catch (error) {
        if (!["InvalidModificationError", "NotFoundError"].includes(error.name))
          throw error;
      }
    }
    try {
      await selected.removeEntry("dependencies");
    } catch (error) {
      if (!["InvalidModificationError", "NotFoundError"].includes(error.name))
        throw error;
    }
  }
  // Background access never requests permission or changes folder status.
  async function getLocalRoot() {
    await initialize();
    return handle;
  }
  async function withLocalFiles(action, { checkBinding = false } = {}) {
    await initialize();
    if (
      closed ||
      busy ||
      imports ||
      candidate ||
      !handle ||
      layoutVersion !== 1
    )
      return null;
    const selected = handle;
    return locked(async () => {
      if (closed || busy || imports || candidate || handle !== selected)
        return null;
      if (checkBinding) {
        // A different tab may have switched roots before our broadcast arrived.
        const saved = await readSaved();
        if (
          !saved?.handle ||
          saved.layoutVersion !== 1 ||
          !(await selected.isSameEntry(saved.handle))
        ) {
          reloadPending = true;
          void reload();
          return null;
        }
      }
      if ((await selected.queryPermission({ mode: "readwrite" })) !== "granted")
        return null;
      return action(selected);
    });
  }
  function withGameResources(action) {
    return withLocalFiles(async (selected) => {
      const directory = await selected.getDirectoryHandle("game", {
        create: true,
      });
      await migrateGameResources(selected, directory);
      return action(directory);
    });
  }
  function importFiles(kind, files, options = {}) {
    if (busy)
      return Promise.reject(
        Object.assign(Error("busy"), { folderCode: "busy" }),
      );
    if (!["music", "ebooks"].includes(kind))
      return Promise.reject(Error("Invalid media kind"));
    const selected = [...files];
    imports++;
    notify();
    const operation = async () => {
      if (busy)
        await new Promise((resolve) => {
          const listener = () => {
            if (!busy) {
              listeners.delete(listener);
              resolve();
            }
          };
          listeners.add(listener);
        });
      return run(
        () =>
          locked(async () => {
            initialization = null;
            await initialize();
            const directory = await getDirectory(kind);
            await WorkTimeApp.services.assets.script(
              "assets/js/services/runtime-import.js",
            );
            return WorkTimeApp.services.runtimeImport.copy(
              directory,
              kind,
              selected,
              options,
            );
          }),
        true,
      );
    };
    const task = importQueue.catch(() => {}).then(operation);
    importQueue = task;
    return task.finally(() => {
      imports--;
      notify();
    });
  }
  return {
    initialize,
    choose,
    pickReplacement,
    changeFolder,
    authorizeRepair,
    scanRepair,
    repairFolder,
    reset,
    authorize,
    write,
    getDirectory,
    getLocalRoot,
    withLocalFiles,
    ensureOnlineServer,
    withGameResources,
    importFiles,
    get state() {
      return {
        name: (handle || candidate)?.name || "",
        pendingName: candidate?.name || "",
        canRepair: !!handle && !candidate && layoutVersion === 1,
        status,
        busy: busy || imports > 0,
        supported: supported(),
        layoutVersion,
        revision,
        progress,
        detail,
        migration,
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();
