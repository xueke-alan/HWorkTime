"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const unavailable = () =>
  Object.assign(new Error("Unavailable"), { name: "NotFoundError" });

function diskDirectory(folder, controls) {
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
      if (folder.endsWith("events"))
        controls.eventScans = (controls.eventScans ?? 0) + 1;
      yield* await fs.readdir(folder);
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
          if (folder.endsWith("events"))
            controls.eventStats = (controls.eventStats ?? 0) + 1;
          const info = await fs.stat(file).catch(() => {
            throw unavailable();
          });
          return {
            size: info.size,
            lastModified: info.mtimeMs,
            text: async () => {
              if (folder.endsWith("events"))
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
              if (controls.failNext && folder.endsWith("events")) {
                controls.failNext = false;
                await fs.writeFile(file, content.slice(0, 10));
                throw new Error("Simulated disconnect");
              }
              await fs.writeFile(file, content);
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

module.exports = { diskDirectory, memoryStore, unavailable };
