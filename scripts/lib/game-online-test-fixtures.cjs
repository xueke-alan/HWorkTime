"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const unavailable = () =>
  Object.assign(new Error("Unavailable"), { name: "NotFoundError" });

function diskDirectory(folder, controls) {
  const eventFolder =
    path.basename(folder) === "events" ||
    path.basename(path.dirname(folder)) === "events";
  return {
    name: path.basename(folder),
    kind: "directory",
    folder,
    async isSameEntry(other) {
      return folder === other.folder;
    },
    async queryPermission() {
      return controls.permission ? "granted" : "denied";
    },
    async requestPermission() {
      return this.queryPermission();
    },
    async getDirectoryHandle(name, { create = false } = {}) {
      const next = path.join(folder, name);
      if (
        create &&
        name.length === 71 &&
        controls.failFolderAt &&
        --controls.failFolderAt === 0
      )
        throw new Error("Simulated directory initialization failure");
      if (create) await fs.mkdir(next, { recursive: true });
      if (!(await fs.stat(next).catch(() => null))?.isDirectory())
        throw unavailable();
      return diskDirectory(next, controls);
    },
    async *keys() {
      if (path.basename(folder) === "events")
        controls.eventScans = (controls.eventScans ?? 0) + 1;
      else if (eventFolder)
        controls.eventShardScans = (controls.eventShardScans ?? 0) + 1;
      const names = await fs.readdir(folder);
      if (eventFolder)
        controls.eventNames = (controls.eventNames ?? 0) + names.length;
      yield* names;
    },
    async *entries() {
      for (const entry of await fs.readdir(folder, { withFileTypes: true }))
        yield [
          entry.name,
          { kind: entry.isDirectory() ? "directory" : "file" },
        ];
    },
    async removeEntry(name, { recursive = false } = {}) {
      if (name === "paused") {
        await fs.rmdir(path.join(folder, name)).catch((failure) => {
          if (failure.code === "ENOENT") throw unavailable();
          throw failure;
        });
        return;
      }
      assert.match(name, /^[a-f0-9]{32}(?:\.json)?$/);
      await fs.rm(path.join(folder, name), { recursive });
    },
    async getFileHandle(name, { create = false } = {}) {
      const file = path.join(folder, name);
      try {
        await fs.access(file);
      } catch {
        if (!create) throw unavailable();
        await fs.writeFile(file, "", { flag: "ax" }).catch((failure) => {
          if (failure.code !== "EEXIST") throw failure;
        });
      }
      return {
        async getFile() {
          if (eventFolder && controls.eventDelayMs)
            await new Promise((resolve) =>
              setTimeout(resolve, controls.eventDelayMs),
            );
          if (eventFolder) controls.eventStats = (controls.eventStats ?? 0) + 1;
          const info = await fs.stat(file).catch(() => {
            throw unavailable();
          });
          return {
            size: info.size,
            lastModified: info.mtimeMs,
            text: async () => {
              if (eventFolder)
                controls.eventReads = (controls.eventReads ?? 0) + 1;
              return fs.readFile(file, "utf8");
            },
          };
        },
        async createWritable() {
          let content;
          return {
            async write(text) {
              content = text;
            },
            async close() {
              if (controls.failNext && eventFolder) {
                controls.failNext = false;
                await fs.writeFile(file, content.slice(0, 10));
                throw new Error("Simulated disconnect");
              }
              await fs.writeFile(file, content);
              if (eventFolder)
                controls.eventWrites = (controls.eventWrites ?? 0) + 1;
              if (controls.fileTime)
                await fs.utimes(
                  file,
                  controls.fileTime / 1000,
                  controls.fileTime / 1000,
                );
            },
            async abort() {},
          };
        },
      };
    },
  };
}

function memoryStore() {
  const data = new Map();
  return {
    async read(key) {
      return structuredClone(data.get(key));
    },
    async save(key, value) {
      data.set(key, structuredClone(value));
    },
  };
}

function memoryDirectory(controls, clock = Date.now) {
  function directory(name) {
    const entries = new Map();
    return {
      name,
      kind: "directory",
      async queryPermission() {
        return controls.permission ? "granted" : "denied";
      },
      async *keys() {
        yield* entries.keys();
      },
      async getDirectoryHandle(child, { create = false } = {}) {
        if (create && !entries.has(child)) entries.set(child, directory(child));
        const handle = entries.get(child);
        if (handle?.kind !== "directory") throw unavailable();
        return handle;
      },
      async getFileHandle(child, { create = false } = {}) {
        if (create && !entries.has(child)) {
          let content = "",
            modified = clock();
          entries.set(child, {
            kind: "file",
            async getFile() {
              const text = content;
              return {
                size: Buffer.byteLength(text),
                lastModified: modified,
                text: async () => text,
              };
            },
            async createWritable() {
              let next;
              return {
                async write(text) {
                  next = text;
                },
                async close() {
                  content = next;
                  modified = clock();
                },
                async abort() {},
              };
            },
          });
        }
        const handle = entries.get(child);
        if (handle?.kind !== "file") throw unavailable();
        return handle;
      },
    };
  }
  return directory("memory");
}

module.exports = { diskDirectory, memoryStore, memoryDirectory, unavailable };
