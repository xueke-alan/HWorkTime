"use strict";
const assert = require("node:assert/strict");

// IndexedDB request/transaction double for command-line regression tests.
function historyDatabase() {
  const data = new Map();
  let tail = Promise.resolve(),
    opened = false,
    quota = false;
  const db = {
    close() {},
    createObjectStore(name) {
      data.set(name, new Map());
      return { createIndex() {} };
    },
    transaction() {
      const before = tail;
      let finish,
        snapshot,
        active = true,
        pending = 0;
      tail = new Promise((resolve) => {
        finish = resolve;
      });
      before.then(() => {
        snapshot = structuredClone(data);
        setImmediate(complete);
      });
      function complete() {
        if (!active || pending) return;
        active = false;
        for (const [name, rows] of snapshot) data.set(name, rows);
        tx.oncomplete?.();
        finish();
      }
      function request(action) {
        assert(active);
        const req = {};
        pending++;
        before.then(() => {
          if (!active) return;
          try {
            req.result = structuredClone(action());
            req.onsuccess?.();
          } catch (error) {
            req.error = tx.error = error;
            req.onerror?.();
            tx.abort();
          } finally {
            pending--;
            setImmediate(complete);
          }
        });
        return req;
      }
      function write(name, value, key = value.id) {
        if (quota && name === "matches")
          throw Object.assign(Error("Full"), { name: "QuotaExceededError" });
        snapshot.get(name).set(key, structuredClone(value));
        return key;
      }
      const tx = {
        objectStore(name) {
          return {
            get: (key) => request(() => snapshot.get(name).get(key)),
            getAll: () => request(() => [...snapshot.get(name).values()]),
            getAllKeys: () => request(() => [...snapshot.get(name).keys()]),
            put: (value, key) => request(() => write(name, value, key)),
            add: (value) =>
              request(() => {
                assert(!snapshot.get(name).has(value.id));
                return write(name, value);
              }),
            delete: (key) => request(() => snapshot.get(name).delete(key)),
            index: () => ({
              openCursor(range) {
                const req = {};
                pending++;
                before.then(() => {
                  const compare = (a, b) =>
                    a[0] - b[0] || a[1].localeCompare(b[1]);
                  const key = (row) => [row.completedAt, row.id];
                  const rows = [...snapshot.get(name).values()]
                    .sort((a, b) => compare(key(b), key(a)))
                    .filter((row) => !range || compare(key(row), range) < 0);
                  let index = 0;
                  function emit() {
                    let continued = false;
                    const value = rows[index++];
                    req.result = value
                      ? {
                          value: structuredClone(value),
                          continue() {
                            continued = true;
                            queueMicrotask(emit);
                          },
                        }
                      : null;
                    req.onsuccess?.();
                    if (!continued) {
                      pending--;
                      setImmediate(complete);
                    }
                  }
                  emit();
                });
                return req;
              },
            }),
          };
        },
        abort() {
          if (!active) return;
          active = false;
          tx.onabort?.();
          finish();
        },
      };
      return tx;
    },
  };
  return {
    indexedDB: {
      open() {
        const req = { result: db };
        queueMicrotask(() => {
          if (!opened) {
            opened = true;
            req.onupgradeneeded?.();
          }
          req.onsuccess?.();
        });
        return req;
      },
    },
    IDBKeyRange: { upperBound: (key) => key },
    full(value) {
      quota = value;
    },
  };
}
module.exports = { historyDatabase };
