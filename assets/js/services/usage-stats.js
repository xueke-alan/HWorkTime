"use strict";

WorkTimeApp.services.createUsageStats = function ({
  window,
  document,
  store,
  getFolder,
  idle,
  uuid,
  wall = () => Date.now(),
  monotonic = () => performance.now(),
}) {
  const interval = 15000;
  const locations = {
    game: ["game", "usage-stats.json"],
    usage: ["usage", "stats.json"],
  };
  const tools = new Set(["music", "reader", "vocabulary", "typing"]);
  const stamp = () => ({ wall: wall(), time: monotonic() });
  const keyOK = (key) => /^[a-z0-9-]+$/.test(key);
  const dateOK = (date) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    new Date(date + "T00:00:00Z").toJSON()?.startsWith(date);
  const natural = (value) => Number.isSafeInteger(value) && value >= 0;
  const object = (value) =>
    value && typeof value === "object" && !Array.isArray(value);
  const readOwn = (value, key) => (Object.hasOwn(value, key) ? value[key] : 0);
  const validFile = (data, kind) =>
    object(data) &&
    data.schemaVersion === 1 &&
    typeof data.fileId === "string" &&
    keyOK(data.fileId) &&
    natural(data.revision) &&
    object(data.lastAppliedSequenceByWriter) &&
    Object.entries(data.lastAppliedSequenceByWriter).every(
      ([key, value]) => keyOK(key) && natural(value),
    ) &&
    object(data.dailyTotalsMs) &&
    Object.entries(data.dailyTotalsMs).every(
      ([date, totals]) =>
        dateOK(date) &&
        object(totals) &&
        Object.entries(totals).every(
          ([key, value]) =>
            (kind === "game" ? keyOK(key) : tools.has(key)) && natural(value),
        ),
    );

  function dayKey(ms) {
    const date = new Date(ms);
    return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function portions(key, start, duration) {
    const items = [];
    let cursor = Math.floor(start),
      remaining = Math.floor(duration);
    while (remaining > 0) {
      const midnight = new Date(cursor);
      midnight.setHours(24, 0, 0, 0);
      const ms = Math.min(remaining, midnight.getTime() - cursor);
      items.push({ date: dayKey(cursor), key, ms });
      remaining -= ms;
      cursor += ms;
    }
    return items;
  }

  function sum(daily, items) {
    for (const { date, key, ms } of items) {
      const totals = (daily[date] ||= {});
      const value = readOwn(totals, key) + ms;
      if (!natural(value)) throw Error("Invalid usage total");
      totals[key] = value;
    }
  }

  function summarize(daily, date) {
    const start = new Date(date + "T12:00:00");
    start.setDate(start.getDate() - 6);
    const threshold = dayKey(start.getTime());
    const result = { today: { ...daily[date] }, last7Days: {}, allTime: {} };
    for (const [day, totals] of Object.entries(daily)) {
      for (const [key, value] of Object.entries(totals)) {
        result.allTime[key] = readOwn(result.allTime, key) + value;
        if (day >= threshold && day <= date)
          result.last7Days[key] = readOwn(result.last7Days, key) + value;
      }
    }
    return result;
  }

  let rootTask,
    folderRoot,
    folderRootId,
    hasPage = true,
    listening = false;
  let flushTask,
    requested = false,
    retry,
    retryWait = 2000;
  let pictures = {};
  const empty = (status = "empty") => ({ status, dailyTotalsMs: {} });
  const resolveRoot = () => {
    rootTask ||= Promise.resolve()
      .then(async () => {
        const handle = await getFolder()?.getLocalRoot();
        if (handle && handle === folderRoot) return folderRootId;
        const id = await store.bind(handle);
        if (handle) {
          folderRoot = handle;
          folderRootId = id;
        }
        return id;
      })
      .catch((error) => {
        rootTask = null;
        throw error;
      });
    // Segments reserve their binding before a checkpoint attaches its handler.
    void rootTask.catch(() => {});
    return rootTask;
  };

  async function readFile(root, kind, rootId) {
    const [directoryName, name] = locations[kind];
    let directory, data;
    try {
      directory = await root.getDirectoryHandle(directoryName);
      const handle = await directory.getFileHandle(name);
      const file = await handle.getFile();
      if (file.size === 0 && (await store.creating(rootId, kind)))
        return { directory };
      try {
        data = JSON.parse(await file.text());
      } catch {
        return { status: "invalidFile" };
      }
    } catch (error) {
      if (error.name === "NotFoundError") return { directory };
      if (error.name === "TypeMismatchError") return { status: "invalidFile" };
      throw error;
    }
    if (!validFile(data, kind))
      return { status: data?.schemaVersion > 1 ? "newerFile" : "invalidFile" };
    return { directory, data };
  }

  async function writeFile(root, directory, kind, data) {
    const [directoryName, name] = locations[kind];
    const dest =
      directory ||
      (await root.getDirectoryHandle(directoryName, { create: true }));
    const handle = await dest.getFileHandle(name, { create: true });
    const writer = await handle.createWritable();
    try {
      await writer.write(JSON.stringify(data, null, 2) + "\n");
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
  }

  async function syncFile(root, kind, rootId) {
    const { data, directory, status } = await readFile(root, kind, rootId);
    if (status) return empty(status);
    const plan = await store.reconcile(rootId, kind, data);
    if (plan.status !== "ready") return empty(plan.status);
    const source = data || {
      schemaVersion: 1,
      fileId: plan.id,
      revision: 0,
      dailyTotalsMs: {},
      lastAppliedSequenceByWriter: {},
    };
    if (!plan.pending.length)
      return { status: "saved", dailyTotalsMs: source.dailyTotalsMs };
    const next = structuredClone(source);
    next.revision++;
    for (const item of plan.pending) {
      sum(next.dailyTotalsMs, item.portions);
      next.lastAppliedSequenceByWriter[item.author] = Math.max(
        item.sequence,
        readOwn(next.lastAppliedSequenceByWriter, item.author),
      );
    }
    await writeFile(root, directory, kind, next);
    await store.confirm(kind, next, plan.pending);
    return { status: "saved", dailyTotalsMs: next.dailyTotalsMs };
  }

  async function withPending(kind, rootId, picture) {
    const daily = structuredClone(picture?.dailyTotalsMs || {});
    const pending = await store.provisional(rootId, kind);
    for (const item of pending) sum(daily, item.portions);
    return {
      status: picture?.status || (pending.length ? "staged" : "empty"),
      dailyTotalsMs: daily,
      pending: pending.length,
    };
  }

  const kinds = Object.keys(locations);
  function renewLater() {
    if (!listening || !hasPage || retry) return;
    retry = window.setTimeout(() => {
      retry = null;
      if (idle && !document.hidden) {
        const abort = new AbortController();
        const deadline = window.setTimeout(() => abort.abort(), 5000);
        void idle({ signal: abort.signal })
          .catch(() => {})
          .finally(() => {
            window.clearTimeout(deadline);
            if (listening && hasPage) void flush();
          });
      } else void flush();
    }, retryWait);
    retryWait = Math.min(retryWait * 2, 30000);
  }

  async function sync() {
    let id;
    try {
      id = await resolveRoot();
    } catch {
      pictures = Object.fromEntries(
        kinds.map((kind) => [kind, empty("storageError")]),
      );
      renewLater();
      return;
    }
    const folder = getFolder();
    const canLock = Boolean(window.navigator?.locks);
    let results;
    if (canLock && folder) {
      try {
        results = await folder.withLocalFiles(
          async (root) => {
            const actual = await store.bind(root);
            if (actual !== id) {
              rootTask = null;
              folderRoot = null;
              requested = true;
              return null;
            }
            return Promise.all(
              kinds.map(async (kind) => {
                try {
                  return await syncFile(root, kind, actual);
                } catch {
                  return empty("writeError");
                }
              }),
            );
          },
          { checkBinding: true },
        );
      } catch {
        results = kinds.map(() => empty("writeError"));
      }
    }
    const next = {};
    let attemptAgain = false;
    for (const [index, kind] of kinds.entries()) {
      try {
        const picture = results?.[index];
        const status =
          !canLock && id ? "noFileLock" : id ? "folderUnavailable" : undefined;
        next[kind] = await withPending(
          kind,
          id,
          picture || (status && empty(status)),
        );
        attemptAgain ||=
          canLock &&
          (next[kind].pending > 0 ||
            ["rollback", "writeError"].includes(picture?.status));
      } catch {
        next[kind] = empty("storageError");
      }
    }
    pictures = next;
    if (attemptAgain) renewLater();
    else retryWait = 2000;
  }

  function flush() {
    requested = true;
    if (!flushTask) {
      flushTask = (async () => {
        while (requested) {
          requested = false;
          await sync();
        }
        return pictures;
      })().finally(() => {
        flushTask = null;
      });
    }
    return flushTask;
  }

  let saving = Promise.resolve();
  const failedCheckpoints = new Set();
  function submit(kind, entries, binding, token) {
    if (!entries.length) return saving;
    saving = saving
      .then(async () => {
        const id = await binding;
        if (await store.record(id, kind, entries, token, wall)) {
          failedCheckpoints.delete(kind);
          void flush();
        }
      })
      .catch(() => {
        failedCheckpoints.add(kind);
      });
    return saving;
  }

  let channel,
    owner,
    gameId,
    desired,
    game,
    gameTimer,
    gameCheckpoints,
    gameWork = Promise.resolve();
  function elapsed(start, end) {
    const ms = Math.max(0, end.time - start.time);
    return ms > interval * 2 ? interval : ms;
  }
  function checkpointGame(end) {
    const start = game.start;
    if (end.time <= start.time) return saving;
    game.start = end;
    return submit(
      "game",
      portions(game.id, start.wall, elapsed(start, end)),
      game.binding,
      game.token,
    );
  }
  async function stopGame(end) {
    window.clearInterval(gameCheckpoints);
    if (!game) return;
    const { token } = game;
    await checkpointGame(end);
    game = null;
    await store.release(owner, token.generation);
    channel?.postMessage("released");
  }
  function runGame(action) {
    gameWork = gameWork.then(action).catch(() => {
      pictures.game = empty("storageError");
    });
    return gameWork;
  }
  function pulse() {
    if (!desired) return;
    return runGame(async () => {
      const wanted = desired;
      if (!wanted) return;
      const token = await store.lease((owner ||= uuid()), wall);
      if (!token || wanted !== desired) {
        if (!token) {
          window.clearInterval(gameCheckpoints);
          game = null;
        }
        if (token && !game) await store.release(owner, token.generation);
        return;
      }
      const at = stamp();
      if (!game || game.token.generation !== token.generation) {
        game = { id: wanted, token, start: at, binding: resolveRoot() };
        window.clearInterval(gameCheckpoints);
        gameCheckpoints = window.setInterval(() => {
          const end = stamp();
          void runGame(() => game && checkpointGame(end));
        }, interval);
      }
    });
  }
  function updateGame() {
    const next =
      hasPage && !document.hidden && document.hasFocus() ? gameId : null;
    if (next === desired) return;
    desired = next;
    const at = stamp();
    window.clearInterval(gameTimer);
    window.clearInterval(gameCheckpoints);
    if (game || !next) void runGame(() => stopGame(at));
    if (next) {
      void pulse();
      gameTimer = window.setInterval(pulse, 2000);
    }
  }

  const activeTools = new Set(),
    segments = new Map();
  let toolTimer;
  function updateTools(checkpoint = false) {
    const at = stamp();
    for (const key of tools) {
      if (key === "music") continue;
      const active = hasPage && !document.hidden && activeTools.has(key);
      const segment = segments.get(key);
      if (segment && (!active || checkpoint)) {
        void submit(
          "usage",
          portions(key, segment.start.wall, elapsed(segment.start, at)),
          segment.binding,
        );
        segments.delete(key);
      }
      if (active && !segments.has(key))
        segments.set(key, { start: at, binding: resolveRoot() });
    }
    if (segments.size && !toolTimer)
      toolTimer = window.setInterval(() => updateTools(true), interval);
    if (!segments.size && toolTimer) {
      window.clearInterval(toolTimer);
      toolTimer = null;
    }
  }

  const musicMeters = new Set();
  function musicMeter() {
    let previous,
      queued = [],
      since,
      binding,
      remainder = 0;
    function commit() {
      if (queued.length) void submit("usage", queued, binding);
      queued = [];
      since = null;
    }
    function observe(position, rate, running, discontinuity = false) {
      const at = stamp();
      if (!discontinuity && previous?.running) {
        const advanced =
          ((position - previous.position) / previous.rate) * 1000;
        const available = Math.max(0, at.time - previous.time);
        if (advanced > 0 && advanced <= available + 1000) {
          const duration = advanced + remainder;
          const ms = Math.floor(duration);
          remainder = duration - ms;
          if (ms) {
            if (!queued.length) {
              since = previous.time;
              binding = resolveRoot();
            }
            for (const item of portions("music", previous.wall, ms)) {
              const last = queued.at(-1);
              if (last?.date === item.date) last.ms += item.ms;
              else queued.push(item);
            }
          }
        }
      }
      previous = {
        ...at,
        position,
        rate,
        running: Boolean(running && hasPage && rate > 0),
      };
      if (!previous.running || (since !== null && at.time - since >= interval))
        commit();
    }
    const meter = {
      commit,
      stop() {
        previous = null;
        commit();
      },
    };
    musicMeters.add(meter);
    return {
      observe,
      close() {
        meter.stop();
        musicMeters.delete(meter);
      },
    };
  }

  function folderChanged() {
    for (const meter of musicMeters) meter.commit();
    if (game) {
      const at = stamp();
      void runGame(async () => {
        if (game && at.time >= game.start.time) {
          await checkpointGame(at);
          game.binding = resolveRoot();
        }
      });
    }
    rootTask = null;
    folderRoot = null;
    updateTools(true);
    void flush();
  }
  function visibility() {
    updateGame();
    updateTools();
  }
  function hide() {
    hasPage = false;
    visibility();
    for (const meter of musicMeters) meter.stop();
    void flush();
  }
  function show() {
    hasPage = true;
    visibility();
    void flush();
  }

  return {
    start() {
      if (listening) return;
      listening = true;
      if (typeof window.BroadcastChannel === "function") {
        channel = new window.BroadcastChannel("worktime-usage-stats");
        channel.onmessage = pulse;
      }
      window.addEventListener("focus", updateGame);
      window.addEventListener("blur", updateGame);
      window.addEventListener("pagehide", hide);
      window.addEventListener("pageshow", show);
      document.addEventListener("visibilitychange", visibility);
      document.addEventListener("worktime:runtimefolderchange", folderChanged);
      show();
    },
    dispose() {
      if (!listening) return;
      listening = false;
      hide();
      gameId = null;
      activeTools.clear();
      window.clearTimeout(retry);
      retry = null;
      channel?.close();
      channel = null;
      window.removeEventListener("focus", updateGame);
      window.removeEventListener("blur", updateGame);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener(
        "worktime:runtimefolderchange",
        folderChanged,
      );
    },
    setGame(id) {
      gameId = typeof id === "string" && keyOK(id) ? id : null;
      updateGame();
    },
    setTool(id, active) {
      if (!tools.has(id) || id === "music") return;
      if (active) activeTools.add(id);
      else activeTools.delete(id);
      updateTools();
    },
    musicMeter,
    validateFile: validFile,
    async migrateDirectory(source, target) {
      await store.migrate(source, target);
    },
    flush,
    async read(kind, date = dayKey(wall())) {
      if (!Object.hasOwn(locations, kind) || !dateOK(date))
        throw Error("Invalid usage query");
      await gameWork;
      await saving;
      await flush();
      const { status, dailyTotalsMs, pending = 0 } = pictures[kind] || empty();
      return {
        status: failedCheckpoints.has(kind) ? "storageError" : status,
        pending,
        dailyTotalsMs,
        ...summarize(dailyTotalsMs, date),
      };
    },
  };
};

const usageStatsId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
WorkTimeApp.services.usageStats = WorkTimeApp.services.createUsageStats({
  window,
  document,
  uuid: usageStatsId,
  store: WorkTimeApp.services.createUsageStatsStore(
    window.indexedDB,
    usageStatsId,
  ),
  getFolder: () => WorkTimeApp.services.runtimeFolder,
  idle: (options) => WorkTimeApp.services.backgroundActivity.whenIdle(options),
});
