"use strict";

/** Transactions shared by the usage counters and the directory writer. */
WorkTimeApp.services.createUsageStatsStore = function (indexedDB, uuid) {
  let connection;
  function database() {
    if (!connection) {
      connection = new Promise((resolve, reject) => {
        const request = indexedDB.open("worktime-usage-stats", 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          db.createObjectStore("settings");
          db.createObjectStore("pending", {
            keyPath: "id",
            autoIncrement: true,
          }).createIndex("scope", "scope");
        };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            connection = null;
          };
          resolve(db);
        };
        request.onerror = () => reject(request.error);
      }).catch((error) => {
        connection = null;
        throw error;
      });
    }
    return connection;
  }

  const result = (request) =>
    new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

  async function transact(action, mode = "readwrite") {
    const db = await database();
    const tx = db.transaction(["settings", "pending"], mode);
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error("Usage transaction aborted"));
    });
    const settings = tx.objectStore("settings");
    const pending = tx.objectStore("pending");
    try {
      const value = await action({
        get: (key) => result(settings.get(key)),
        set: (key, value) => settings.put(value, key),
        list: (scope) => result(pending.index("scope").getAll(scope)),
        all: () => result(pending.getAll()),
        save: (item) => pending.put(item),
        remove: (id) => pending.delete(id),
      });
      await done;
      return value;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* Transaction already finished. */
      }
      await done.catch(() => {});
      throw error;
    }
  }

  const kinds = ["game", "usage"];
  const staging = (root, kind) => `root:${root || "unbound"}:${kind}`;
  const route = (root, kind) => `route:${root}:${kind}`;
  const filePrefix = (root) => `file:${root}:`;
  const fileScope = (root, kind, id) => `${filePrefix(root)}${kind}:${id}`;
  const confirmation = (kind, id) => `confirmed:${kind}:${id}`;
  const own = (object, key) => (Object.hasOwn(object, key) ? object[key] : 0);

  async function move(tx, from, to) {
    for (const item of await tx.list(from)) tx.save({ ...item, scope: to });
  }

  async function writer(tx, root) {
    let id = await tx.get(`writer:${root}`);
    if (!id) tx.set(`writer:${root}`, (id = uuid()));
    return id;
  }

  async function rootRecord(handle) {
    for (;;) {
      const roots = (await transact((tx) => tx.get("roots"), "readonly")) || [];
      let root;
      for (const entry of roots) {
        if (await handle.isSameEntry(entry.handle).catch(() => false)) {
          root = entry;
          break;
        }
      }
      const id = await transact(async (tx) => {
        const current = (await tx.get("roots")) || [];
        // Directory comparisons run outside IndexedDB's transaction lifetime.
        if (
          current.length !== roots.length ||
          current.some((entry, i) => entry.stamp !== roots[i].stamp)
        )
          return null;
        if (root) return root.id;
        const id = uuid();
        tx.set("roots", [...current, { handle, id, stamp: id }]);
        return id;
      });
      if (id) return id;
    }
  }

  async function bind(handle) {
    if (!handle) return transact((tx) => tx.get("lastRoot"), "readonly");
    const id = await rootRecord(handle);
    await transact(async (tx) => {
      if (!(await tx.get("lastRoot")))
        for (const kind of kinds)
          await move(tx, staging(null, kind), staging(id, kind));
      tx.set("lastRoot", id);
    });
    return id;
  }

  async function migrate(source, target) {
    const from = await rootRecord(source);
    const to = await rootRecord(target);
    if (from === to) return;
    await transact(async (tx) => {
      const roots = await tx.get("roots");
      tx.set(
        "roots",
        roots.map((entry) =>
          entry.id === to ? { ...entry, id: from, stamp: uuid() } : entry,
        ),
      );
      tx.set(`rootAlias:${to}`, from);
      if ((await tx.get("lastRoot")) === to) tx.set("lastRoot", from);
      const oldPrefix = filePrefix(to);
      for (const item of await tx.all()) {
        if (item.scope.startsWith(oldPrefix))
          tx.save({
            ...item,
            scope: filePrefix(from) + item.scope.slice(oldPrefix.length),
          });
      }
      for (const kind of kinds) {
        await move(tx, staging(to, kind), staging(from, kind));
        const destination = await tx.get(route(to, kind));
        if (destination && !(await tx.get(route(from, kind))))
          tx.set(route(from, kind), destination);
      }
    });
  }

  async function lease(owner, now) {
    return transact(async (tx) => {
      const time = now();
      const current = await tx.get("lease");
      if (current?.expires > time && current.owner && current.owner !== owner)
        return null;
      const generation =
        current?.owner === owner && current.expires > time
          ? current.generation
          : (current?.generation || 0) + 1;
      const next = { owner, generation, expires: time + 6000 };
      tx.set("lease", next);
      return next;
    });
  }

  function matches(current, token, now) {
    return (
      current?.owner === token.owner &&
      current.generation === token.generation &&
      current.expires > now
    );
  }

  function release(owner, generation) {
    return transact(async (tx) => {
      const current = await tx.get("lease");
      if (current?.owner === owner && current.generation === generation)
        tx.set("lease", { ...current, owner: null, expires: 0 });
    });
  }

  async function record(root, kind, portions, token, now) {
    return transact(async (tx) => {
      if (token && !matches(await tx.get("lease"), token, now())) return false;
      // Resolve a first bind that committed while the checkpoint was queued.
      let destination = root || (await tx.get("lastRoot"));
      while (destination) {
        const migrated = await tx.get(`rootAlias:${destination}`);
        if (!migrated) break;
        destination = migrated;
      }
      const file = destination && (await tx.get(route(destination, kind)));
      const item = {
        portions,
        scope: file
          ? fileScope(destination, kind, file)
          : staging(destination, kind),
      };
      if (file) {
        item.author = await writer(tx, destination);
        item.sequence = ((await tx.get(`sequence:${item.scope}`)) || 0) + 1;
        tx.set(`sequence:${item.scope}`, item.sequence);
      }
      tx.save(item);
      return true;
    });
  }

  function hasProgress(file, known) {
    return (
      !known ||
      (file.revision >= known.revision &&
        Object.entries(known.lastAppliedSequenceByWriter).every(
          ([id, sequence]) =>
            own(file.lastAppliedSequenceByWriter, id) >= sequence,
        ))
    );
  }

  function reconcile(root, kind, file) {
    return transact(async (tx) => {
      const key = route(root, kind);
      const previous = await tx.get(key);
      const staged = await tx.list(staging(root, kind));
      const fileId = file?.fileId || previous;
      const known = fileId && (await tx.get(confirmation(kind, fileId)));
      if (!file && known) return { status: "missing" };
      if (file && !hasProgress(file, known)) return { status: "rollback" };
      if (!fileId && !staged.length) return { status: "empty" };
      const id = fileId || uuid();
      const author = await writer(tx, root);
      const scope = fileScope(root, kind, id);
      let sequence = Math.max(
        (await tx.get(`sequence:${scope}`)) || 0,
        file ? own(file.lastAppliedSequenceByWriter, author) : 0,
      );
      tx.set(key, id);
      for (const item of staged)
        tx.save({ ...item, scope, author, sequence: ++sequence });
      tx.set(`sequence:${scope}`, sequence);
      const pending = await tx.list(scope);
      if (file) acknowledge(tx, kind, file, pending);
      return {
        status: "ready",
        id,
        pending: pending.filter(
          (item) =>
            !file ||
            item.sequence > own(file.lastAppliedSequenceByWriter, item.author),
        ),
      };
    });
  }

  function acknowledge(tx, kind, file, pending) {
    tx.set(confirmation(kind, file.fileId), {
      revision: file.revision,
      lastAppliedSequenceByWriter: file.lastAppliedSequenceByWriter,
    });
    for (const item of pending)
      if (item.sequence <= own(file.lastAppliedSequenceByWriter, item.author))
        tx.remove(item.id);
  }

  return {
    bind,
    migrate,
    lease,
    release,
    record,
    reconcile,
    confirm(kind, file, pending) {
      return transact((tx) => acknowledge(tx, kind, file, pending));
    },
    provisional(root, kind) {
      return transact(async (tx) => {
        const id = root && (await tx.get(route(root, kind)));
        return [
          ...(await tx.list(staging(root, kind))),
          ...(id ? await tx.list(fileScope(root, kind, id)) : []),
        ];
      }, "readonly");
    },
    creating(root, kind) {
      return transact(async (tx) => {
        const id = await tx.get(route(root, kind));
        return Boolean(id && !(await tx.get(confirmation(kind, id))));
      }, "readonly");
    },
  };
};
