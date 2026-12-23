"use strict";

WorkTimeApp.services.rummikubHistory ??= (() => {
  let connection;
  const request = (r) =>
    new Promise((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  function open() {
    if (!connection) {
      const r = indexedDB.open("hworktime-rummikub-history", 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore("matches", { keyPath: "id" });
        db.createObjectStore("summaries", { keyPath: "id" }).createIndex(
          "completed",
          ["completedAt", "id"],
        );
        db.createObjectStore("deleted", { keyPath: "id" });
      };
      connection = request(r).catch((error) => {
        connection = null;
        throw error;
      });
      connection.then(
        (db) => {
          db.onversionchange = () => {
            db.close();
            connection = null;
          };
        },
        () => {},
      );
    }
    return connection;
  }
  async function transaction(mode, run) {
    const db = await open();
    const tx = db.transaction(["matches", "summaries", "deleted"], mode);
    const finished = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () =>
        reject(tx.error ?? Error("History transaction aborted"));
      tx.onerror = () => reject(tx.error);
    });
    try {
      const result = await run((name) => tx.objectStore(name), tx);
      await finished;
      return result;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* Already complete. */
      }
      await finished.catch(() => {});
      throw error;
    }
  }
  const validId = (id) => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
  function validateMatch(match) {
    if (
      !match ||
      !validId(match.id) ||
      !Array.isArray(match.names) ||
      match.names.length < 2 ||
      match.names.length > 4 ||
      !match.names.every((name) => typeof name === "string") ||
      !Number.isFinite(match.startedAt) ||
      !Number.isFinite(match.completedAt) ||
      match.startedAt > match.completedAt ||
      !Array.isArray(match.steps) ||
      !match.steps.length ||
      !Array.isArray(match.result?.winners) ||
      !Array.isArray(match.result?.scores)
    )
      throw Error("Invalid Rummikub history");
    const { rummikubRules: rules, rummikubGrid: grid } = WorkTimeApp.games;
    if (!rules || !grid) throw Error("Rummikub rules unavailable");
    let previous;
    for (const [index, step] of match.steps.entries()) {
      const deal = rules.restore(step?.deal);
      if (
        !deal ||
        !grid.restore(step.layout, deal.board) ||
        deal.moves !== index ||
        deal.timed ||
        deal.results.length ||
        deal.hands.length < match.names.length
      )
        throw Error("Invalid replay position");
      if (!index) {
        if (step.operation !== "start" || deal.board.length)
          throw Error("Invalid replay start");
      } else {
        if (!["play", "draw", "pass"].includes(step.operation))
          throw Error("Invalid replay operation");
        const action = {
          type: step.operation,
          board: deal.board,
          faces: deal.faces,
        };
        let next = rules.apply(previous, action);
        if (next && rules.checking(next))
          next = rules.resolveBlocked(next, false);
        if (
          !next ||
          JSON.stringify(rules.restore(next)) !== JSON.stringify(deal)
        )
          throw Error("Invalid replay transition");
      }
      previous = deal;
    }
    if (JSON.stringify(rules.result(previous)) !== JSON.stringify(match.result))
      throw Error("Invalid replay result");
    return match;
  }
  async function insert(store, match) {
    if (
      (await request(store("deleted").get(match.id))) ||
      (await request(store("matches").get(match.id)))
    )
      return;
    const { steps, ...summary } = match;
    await request(store("matches").add(match));
    await request(
      store("summaries").add({ ...summary, turns: steps.length - 1 }),
    );
  }
  async function remove(store, id) {
    if (!validId(id)) throw Error("Invalid Rummikub history ID");
    await request(store("deleted").put({ id }));
    await request(store("matches").delete(id));
    await request(store("summaries").delete(id));
  }
  function validate(value) {
    if (
      value?.version !== 1 ||
      !Array.isArray(value.matches) ||
      !Array.isArray(value.deleted) ||
      !value.deleted.every(validId)
    )
      throw Error("Invalid Rummikub history backup");
    value.matches.forEach(validateMatch);
    return value;
  }
  return {
    async save(match) {
      validateMatch(match);
      return transaction("readwrite", (store) => insert(store, match));
    },
    remove: (id) => transaction("readwrite", (store) => remove(store, id)),
    get: (id) =>
      transaction("readonly", (store) => request(store("matches").get(id))),
    list: (before, limit = 20) =>
      transaction(
        "readonly",
        (store) =>
          new Promise((resolve, reject) => {
            const rows = [];
            const r = store("summaries")
              .index("completed")
              .openCursor(
                before ? IDBKeyRange.upperBound(before, true) : null,
                "prev",
              );
            r.onerror = () => reject(r.error);
            r.onsuccess = () => {
              const cursor = r.result;
              if (!cursor || rows.length >= limit) return resolve(rows);
              rows.push(cursor.value);
              cursor.continue();
            };
          }),
      ),
    capture: () =>
      transaction("readonly", async (store) => ({
        version: 1,
        matches: await request(store("matches").getAll()),
        deleted: await request(store("deleted").getAllKeys()),
      })),
    validate,
    merge(value, apply) {
      validate(value);
      let unsuccessful;
      return transaction("readwrite", async (store, tx) => {
        for (const id of value.deleted) await remove(store, id);
        for (const match of value.matches) await insert(store, match);
        if (!apply) return;
        let settled = false,
          result,
          failure;
        void Promise.resolve()
          .then(apply)
          .then(
            (saved) => {
              result = saved;
              settled = true;
            },
            (error) => {
              failure = error;
              settled = true;
            },
          );
        // Keep the history write pending while the other backup stores restore.
        while (!settled) await request(store("deleted").get(""));
        if (failure) throw failure;
        if (!result.persisted) {
          unsuccessful = result;
          tx.abort();
        }
        return result;
      }).catch((error) => {
        if (unsuccessful) return unsuccessful;
        throw error;
      });
    },
  };
})();
