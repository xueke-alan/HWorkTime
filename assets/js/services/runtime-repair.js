"use strict";
/** Check and repair only recognized paths in a committed runtime folder. */
WorkTimeApp.services.runtimeRepair = (() => {
  const backup = WorkTimeApp.services.backup;
  const book = /\.(epub|pdf|txt)$/i;
  const audio = /\.(mp3|m4a|mp4|aac|flac|wav|wave|ogg|oga|opus|webm)$/i;
  const zipRuntime = "assets/vendor/pocket-companion/zip-runtime.js";
  const problem = (code, path) =>
    Object.assign(Error(code), { repairCode: code, path });
  const isMissing = (error) => error.name === "NotFoundError";

  async function directoryAt(root, path, create = false) {
    if (!path) return root;
    let current = "";
    for (const part of path.split("/")) {
      current += (current ? "/" : "") + part;
      try {
        root = await root.getDirectoryHandle(part, { create });
      } catch (error) {
        if (isMissing(error) && !create) return null;
        if (error.name === "TypeMismatchError")
          throw problem("repairConflict", current);
        throw error;
      }
    }
    return root;
  }

  async function fileAt(root, path, create = false) {
    const slash = path.lastIndexOf("/");
    const directory = await directoryAt(
      root,
      slash < 0 ? "" : path.slice(0, slash),
      create,
    );
    try {
      return (
        (await directory?.getFileHandle(path.slice(slash + 1), { create })) ||
        null
      );
    } catch (error) {
      if (isMissing(error) && !create) return null;
      if (error.name === "TypeMismatchError")
        throw problem("repairConflict", path);
      throw error;
    }
  }

  async function sha256(blob) {
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      await blob.arrayBuffer(),
    );
    return Array.from(new Uint8Array(bytes), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  }

  async function matches(blob, spec) {
    return blob.size === spec.bytes && (await sha256(blob)) === spec.hash;
  }

  function fingerprint(file, { value, spec }) {
    if (value !== undefined) return file.size <= 1024 ? file.text() : null;
    return file.size === spec.bytes ? sha256(file) : null;
  }

  async function catalog(signal) {
    const { assets } = WorkTimeApp.services;
    try {
      const response = await fetch(assets.url("resource-manifest.json"), {
        mode: "same-origin",
        signal: AbortSignal.any(
          [signal, AbortSignal.timeout(15000)].filter(Boolean),
        ),
      });
      if (!response.ok) return null;
      const manifest = await response.json();
      return manifest?.resources && typeof manifest.resources === "object"
        ? manifest.resources
        : null;
    } catch {
      signal?.throwIfAborted();
      return null;
    }
  }

  function inventory(resources) {
    const files = new Map();
    const packs = new Map();
    for (const [path, spec] of Object.entries(resources)) {
      if (spec.format !== "zip") continue;
      if (
        path.startsWith("assets/vendor/pocket-pet-media/") &&
        /^[\w.-]+$/.test(spec.mediaVersion) &&
        spec.edition
      ) {
        packs.set(path, {
          path: "game/pocket-pet/media/" + spec.mediaVersion,
          marker: "edition",
          value: spec.edition,
          spec,
          members: [],
        });
      } else if (/^assets\/images\/top-pets-[a-f0-9]{16}\.zip$/.test(path)) {
        packs.set(path, {
          path: "assets/top-pets/" + spec.hash.slice(0, 16),
          marker: ".complete",
          value: spec.hash,
          spec,
          members: [],
        });
      }
    }
    for (const [path, spec] of Object.entries(resources)) {
      const archive = packs.get(spec.archive);
      if (archive) {
        const name =
          spec.entry || path.replace(/^assets\/images\/top-pets\//, "");
        if (name !== path || spec.entry) {
          const resource = { spec, archive: { spec: archive.spec, name } };
          archive.members.push({
            path: archive.path + "/" + name,
            ...resource,
          });
          const key = "resources/" + spec.hash;
          if (!files.has(key)) files.set(key, resource);
        }
        continue;
      }
      if (!spec.archive) files.set("resources/" + spec.hash, { spec });
      if (!path.startsWith("assets/vendor/")) continue;
      const relative = path.slice("assets/vendor/".length);
      if (spec.model)
        files.set(
          (relative.startsWith("overtime-ocr/") ? "models/" : "game/") +
            relative,
          { spec },
        );
      if (
        /^(pikafish|rapfi|misty-jungle|utttai)\/[^/]+\.(onnx|wasm|nnue|lz4|bin)$/.test(
          relative,
        )
      ) {
        files.set("game/" + relative, { spec });
        files.set("dependencies/" + relative, { spec });
      }
    }
    return { files, packs: packs.values() };
  }

  async function scan(
    root,
    resources,
    { directories, signal, progress = () => {} },
  ) {
    const tasks = [],
      issues = new Map(),
      archives = new Map(),
      checks = [];
    let bytes = 0;
    let lastReport = -Infinity;
    async function report(update, force = false) {
      signal?.throwIfAborted();
      const now = performance.now();
      if (!force && now - lastReport < 80) return;
      lastReport = now;
      progress({ phase: "repairScanning", ...update });
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal?.throwIfAborted();
    }
    function note(path, error, fallback = "repairUnreadable") {
      if (signal?.aborted) signal.throwIfAborted();
      if (error?.name === "NotAllowedError") throw error;
      const target = error?.path || path;
      issues.set(target, { path: target, code: error?.repairCode || fallback });
    }
    function hasBlockedParent(path) {
      let slash = path.lastIndexOf("/");
      while (slash > 0) {
        if (issues.has(path.slice(0, slash))) return true;
        slash = path.lastIndexOf("/", slash - 1);
      }
      return false;
    }
    async function inspectCache(item, includeMissing = false) {
      const { path, spec, value } = item;
      if (hasBlockedParent(path)) return null;
      try {
        const handle = await fileAt(root, path);
        if (!handle) return includeMissing ? { ...item, before: null } : null;
        const file = await handle.getFile();
        const signature = await fingerprint(file, item);
        const valid =
          value !== undefined ? signature === value : signature === spec.hash;
        return valid
          ? null
          : {
              ...item,
              before: {
                handle,
                size: file.size,
                modified: file.lastModified,
                signature,
              },
            };
      } catch (error) {
        note(path, error);
        return null;
      }
    }
    function queue(task, source) {
      tasks.push(task);
      if ((source?.format === "zip" && task.kind === "pack") || task.archive)
        archives.set(source.url, source.bytes);
      else bytes += source?.bytes || 0;
    }
    async function inspectPersonal(entry, path, format = "media") {
      try {
        const file = await entry.getFile();
        if (!file.size) throw problem("repairEmpty", path);
        if (format === "media") {
          await file.slice(0, 16).arrayBuffer();
          await file.slice(-16).arrayBuffer();
          return;
        }
        if (file.size > backup.MAX_BYTES)
          throw problem("repairUnverified", path);
        const content = await file.text();
        try {
          if (format === "backup") {
            await backup.decode(content, (value) => {
              if (value?.format === "worktime-full-backup") {
                if (value.version !== 1 || !value.work || !value.games)
                  throw problem("repairUnverified", path);
                WorkTimeApp.services.archive.migrate(value.work);
              } else WorkTimeApp.services.archive.migrate(value);
            });
          } else {
            const json = JSON.parse(content);
            if (!json || typeof json !== "object" || Array.isArray(json))
              throw Error("Expected an object");
            if (
              path === "saves/pocket-pet.json" &&
              !WorkTimeApp.games.pocketPetRules?.restore(json)
            )
              throw Error("Invalid pocket pet save");
            if (
              path === "game/usage-stats.json" ||
              path === "usage/stats.json"
            ) {
              const kind = path.startsWith("game/") ? "game" : "usage";
              if (!WorkTimeApp.services.usageStats?.validateFile(json, kind))
                throw Error("Invalid usage statistics");
            }
          }
        } catch (error) {
          throw error.repairCode ? error : problem("repairUnverified", path);
        }
      } catch (error) {
        note(path, error);
      }
    }
    async function walk(directory, path, match, format) {
      try {
        for await (const entry of directory.values()) {
          const name = path + "/" + entry.name;
          await report({ current: name });
          if (entry.kind === "directory")
            await walk(entry, name, match, format);
          else if (match.test(entry.name))
            checks.push({
              path: name,
              inspect: () =>
                inspectPersonal(
                  entry,
                  name,
                  format === "backup" && /\.txt$/i.test(entry.name)
                    ? "media"
                    : format,
                ),
            });
        }
      } catch (error) {
        note(path, error);
      }
    }
    for (const path of directories) {
      checks.push({
        path,
        async inspect() {
          try {
            if (!(await directoryAt(root, path)))
              queue({ kind: "directory", path });
          } catch (error) {
            note(path, error);
          }
        },
      });
    }
    for (const [path, match, format] of [
      ["backups", /\.(json|txt)$/i, "backup"],
      ["ebooks", book, "media"],
      ["music", audio, "media"],
      ["saves", /\.json$/i, "json"],
    ]) {
      await report({ current: path });
      try {
        const directory = await directoryAt(root, path);
        if (directory) await walk(directory, path, match, format);
      } catch (error) {
        note(path, error);
      }
    }
    for (const path of ["game/usage-stats.json", "usage/stats.json"]) {
      checks.push({
        path,
        async inspect() {
          try {
            const file = await fileAt(root, path);
            if (file) await inspectPersonal(file, path, "json");
          } catch (error) {
            note(path, error);
          }
        },
      });
    }
    if (resources) {
      const { files, packs } = inventory(resources);
      let cachedNames = new Set();
      try {
        const cache = await directoryAt(root, "resources");
        if (cache)
          for await (const entry of cache.values()) {
            await report({ current: "resources/" + entry.name });
            cachedNames.add(entry.name);
          }
      } catch (error) {
        note("resources", error);
        cachedNames = new Set();
      }
      for (const [path, resource] of files) {
        if (
          path.startsWith("resources/") &&
          !cachedNames.has(path.slice("resources/".length))
        )
          continue;
        checks.push({
          path,
          async inspect() {
            const item = await inspectCache({ path, ...resource });
            if (item)
              queue({ kind: "file", ...item }, item.archive?.spec || item.spec);
          },
        });
      }
      for (const pack of packs) {
        await report({ current: pack.path });
        try {
          if (!(await directoryAt(root, pack.path))) continue;
          const items = [];
          let complete = true;
          for (const member of pack.members) {
            checks.push({
              path: member.path,
              async inspect() {
                const item = await inspectCache(member, true);
                if (item) items.push(item);
                else if (
                  issues.has(member.path) ||
                  hasBlockedParent(member.path)
                )
                  complete = false;
              },
            });
          }
          const path = pack.path + "/" + pack.marker;
          checks.push({
            path,
            async inspect() {
              if (complete && pack.members.length) {
                const marker = await inspectCache(
                  { path, value: pack.value },
                  true,
                );
                if (marker) items.push(marker);
              }
              if (items.length)
                queue(
                  {
                    kind: "pack",
                    path: pack.path,
                    items,
                    members: pack.members,
                  },
                  items.some((item) => item.archive) ? pack.spec : null,
                );
            },
          });
        } catch (error) {
          note(pack.path, error);
        }
      }
    } else
      issues.set("resources", {
        path: "resources",
        code: "repairManifestUnavailable",
      });
    const total = checks.length;
    let completed = 0;
    await report({ completed, total, current: checks[0]?.path || "" }, true);
    for (const { path, inspect } of checks) {
      await report({ completed, total, current: path });
      await inspect();
      completed++;
    }
    await report(
      { completed, total, current: checks.at(-1)?.path || "" },
      true,
    );
    return {
      tasks,
      issues: [...issues.values()],
      bytes: [...archives.values()].reduce(
        (total, size) => total + size,
        bytes,
      ),
    };
  }

  async function apply(plan, access, { signal, progress = () => {} }) {
    const result = { repaired: [], issues: [...plan.issues], cancelled: false };
    const archives = new Map();
    const check = () => signal?.throwIfAborted();
    async function download(spec) {
      const response = await fetch(WorkTimeApp.services.assets.url(spec.url), {
        mode: "same-origin",
        cache: "no-store",
        headers: { "X-WorkTime-Repair": "1" },
        signal: AbortSignal.any(
          [signal, AbortSignal.timeout(120000)].filter(Boolean),
        ),
      }).catch(() => null);
      check();
      if (!response?.ok) throw problem("repairDownloadFailed");
      const blob = await response.blob().catch(() => null);
      check();
      if (!blob) throw problem("repairDownloadFailed");
      if (!(await matches(blob, spec))) throw problem("repairChecksumFailed");
      return blob;
    }
    async function replacement(item) {
      if (item.value !== undefined) return item.value;
      if (!item.archive) return download(item.spec);
      const { spec, name } = item.archive;
      if (!archives.has(spec.url)) {
        archives.set(
          spec.url,
          (async () => {
            const blob = await download(spec);
            await WorkTimeApp.services.assets.script(zipRuntime).catch(() => {
              throw problem("repairDownloadFailed");
            });
            check();
            return globalThis.PocketPetZip.loadAsync(
              await blob.arrayBuffer(),
            ).catch(() => {
              throw problem("repairChecksumFailed");
            });
          })(),
        );
      }
      const entry = (await archives.get(spec.url)).file(name);
      if (
        !entry ||
        (entry.unsafeOriginalName && entry.unsafeOriginalName !== name)
      )
        throw problem("repairChecksumFailed");
      const blob = new Blob([
        await entry.async("uint8array").catch(() => {
          throw problem("repairChecksumFailed");
        }),
      ]);
      if (!(await matches(blob, item.spec)))
        throw problem("repairChecksumFailed");
      return blob;
    }
    async function write(root, item, content, members) {
      const { before, path, spec, value } = item;
      let handle = await fileAt(root, path);
      if (handle) {
        const file = await handle.getFile();
        const signature = await fingerprint(file, item);
        if (value !== undefined ? signature === value : signature === spec.hash)
          return false;
        if (
          !before ||
          !(await handle.isSameEntry(before.handle)) ||
          file.size !== before.size ||
          file.lastModified !== before.modified ||
          signature !== before.signature
        )
          throw problem("repairChanged", path);
      } else if (before) throw problem("repairChanged", path);
      if (value !== undefined) {
        for (const member of members) {
          check();
          const file = await (await fileAt(root, member.path))?.getFile();
          if (!file || !(await matches(file, member.spec)))
            throw problem("repairPackIncomplete", path);
        }
      }
      check();
      const created = !handle;
      let writable;
      try {
        handle ||= await fileAt(root, path, true);
        writable = await handle.createWritable();
        await writable.write(content);
        check();
        await writable.close();
      } catch (error) {
        await writable?.abort().catch(() => {});
        if (created && handle) {
          const slash = path.lastIndexOf("/");
          const parent = await directoryAt(root, path.slice(0, slash)).catch(
            () => null,
          );
          const current = await fileAt(root, path).catch(() => null);
          if (
            current &&
            (await current.isSameEntry(handle).catch(() => false)) &&
            (await current.getFile().catch(() => null))?.size === 0
          )
            await parent?.removeEntry(path.slice(slash + 1)).catch(() => {});
        }
        throw error;
      }
      return true;
    }
    const total = plan.tasks.reduce(
      (count, task) => count + (task.items?.length || 1),
      0,
    );
    let completed = 0;
    async function attempt(path, action) {
      check();
      progress({ phase: "repairApplying", current: path, completed, total });
      try {
        if (await action()) result.repaired.push(path);
      } catch (error) {
        if (
          signal?.aborted ||
          error.folderCode ||
          error.name === "NotAllowedError"
        )
          throw error;
        result.issues.push({
          path: error.path || path,
          code: error.repairCode || "repairWriteFailed",
        });
      }
      completed++;
    }
    try {
      await access(() => {});
      for (const task of plan.tasks) {
        if (task.kind === "directory") {
          await attempt(task.path, () =>
            access(async (root) => {
              check();
              if (await directoryAt(root, task.path)) return false;
              await directoryAt(root, task.path, true);
              return true;
            }),
          );
          continue;
        }
        for (const item of task.items || [task]) {
          await attempt(item.path, async () => {
            const content = await replacement(item);
            check();
            return access((root) => write(root, item, content, task.members));
          });
        }
      }
    } catch (error) {
      if (signal?.aborted) result.cancelled = true;
      else if (error.folderCode || error.name === "NotAllowedError")
        result.stopped = error.folderCode || "permission";
      else throw error;
    }
    return result;
  }

  return { catalog, scan, apply };
})();
