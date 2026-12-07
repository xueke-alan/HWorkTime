"use strict";

globalThis.WorkTimePocketMedia = (() => {
  const maxZipBytes = 20 * 1024 * 1024;
  const maxMediaBytes = 24 * 1024 * 1024;
  const maxEntryBytes = 4 * 1024 * 1024;
  const invalid = () => Error("invalidPack");
  const now = () => globalThis.performance?.now() ?? Date.now();
  const elapsed = (start) => Math.round((now() - start) * 10) / 10;

  async function measure(timing, name, action) {
    const start = now();
    try {
      return await action();
    } finally {
      timing[name] = elapsed(start);
    }
  }

  async function inBatches(entries, action) {
    for (let position = 0; position < entries.length; position += 24) {
      const results = await Promise.allSettled(
        entries.slice(position, position + 24).map(action),
      );
      const failure = results.find((result) => result.status === "rejected");
      if (failure) throw failure.reason;
    }
  }

  async function folder(root, path, create) {
    for (const part of path)
      root = await root.getDirectoryHandle(part, { create });
    return root;
  }

  async function fileAt(root, name, create = false) {
    const parts = name.split("/");
    const file = parts.pop();
    return (await folder(root, parts, create)).getFileHandle(file, { create });
  }

  async function readFile(root, name) {
    try {
      return await (await fileAt(root, name)).getFile();
    } catch (error) {
      if (error.name !== "NotFoundError") throw error;
      return null;
    }
  }

  async function writeFile(root, name, content) {
    const stream = await (await fileAt(root, name, true)).createWritable();
    try {
      await stream.write(content);
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
  }

  const mediaFolder = (root, version, create = false) =>
    folder(root, ["game", "pocket-pet", "media", version], create);

  function fallbackKey(packURL, edition, name = "edition") {
    const url = new URL(packURL);
    url.pathname = url.pathname.slice(0, -4) + "/" + name;
    url.searchParams.set("edition", edition);
    return url.href;
  }

  async function installFolder(root, version, edition, files) {
    const media = await mediaFolder(root, version, true);
    // Invalidate a previous completion marker before repairing its files.
    await writeFile(media, "edition", "");
    await inBatches([...files], ([name, blob]) => writeFile(media, name, blob));
    await writeFile(media, "edition", edition);
    return true;
  }

  async function digest(blob, algorithm = "SHA-256") {
    const hash = await crypto.subtle.digest(
      algorithm,
      await blob.arrayBuffer(),
    );
    return Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  }

  function unpack(entry, budget) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      const stream = entry.internalStream("uint8array");
      stream.on("data", (chunk) => {
        size += chunk.length;
        budget.remaining -= chunk.length;
        if (size > maxEntryBytes || budget.remaining < 0) {
          stream.pause();
          reject(invalid());
        } else chunks.push(chunk);
      });
      stream.on("error", () => reject(invalid()));
      stream.on("end", () => resolve(new Blob(chunks)));
      stream.resume();
    });
  }

  async function readZip(zip, names, verify, { exact = false } = {}) {
    if (!zip.size || zip.size > maxZipBytes) throw invalid();
    let archive;
    try {
      archive = await globalThis.PocketPetZip.loadAsync(
        await zip.arrayBuffer(),
      );
    } catch {
      throw invalid();
    }
    if (
      exact &&
      Object.values(archive.files).filter((entry) => !entry.dir).length !==
        names.length
    )
      throw invalid();
    const budget = { remaining: maxMediaBytes };
    const files = new Map();
    await inBatches(names, async (name) => {
      const entry = archive.file(name);
      if (
        !entry ||
        (entry.unsafeOriginalName && entry.unsafeOriginalName !== name)
      )
        throw invalid();
      const blob = await unpack(entry, budget);
      if (!blob.size || !(await verify(name, blob))) throw invalid();
      files.set(name, blob);
    });
    return files;
  }

  function createInstaller({
    edition,
    version,
    entries,
    verify,
    verifyArchiveEntry = verify,
    browser,
    withRoot,
    archives,
    readFallback,
    removeLocalZip,
  }) {
    const names = Object.keys(entries);
    let pending;
    const validSize = (name, blob) =>
      !!blob?.size &&
      blob.size <= maxEntryBytes &&
      (entries[name].bytes === undefined || blob.size === entries[name].bytes);
    async function readBrowser(name, read = browser.read) {
      const blob = await read(name).catch(() => null);
      return validSize(name, blob) ? blob : null;
    }

    async function readFolder(files, missing) {
      return withRoot(async (root) => {
        const media = await mediaFolder(root, version);
        if ((await (await readFile(media, "edition"))?.text()) !== edition)
          return false;
        let complete = true;
        await inBatches(missing, async (name) => {
          const blob = await readFile(media, name).catch(() => null);
          if (validSize(name, blob) && (await verify(name, blob)))
            files.set(name, blob);
          else complete = false;
        });
        return complete ? root : false;
      }).catch(() => false);
    }

    async function readBrowserFiles(timing) {
      const files = new Map();
      await measure(timing, "browserCacheReadMs", async () => {
        const read = await browser.reader().catch(() => null);
        if (read)
          await inBatches(names, async (name) => {
            const blob = await readBrowser(name, read);
            if (blob) files.set(name, blob);
          });
      });
      timing.browserFiles = files.size;
      return files;
    }

    async function readCached() {
      if (!(await browser.complete?.())) return null;
      const timing = {};
      const files = await readBrowserFiles(timing);
      return files.size === names.length ? { files, timing } : null;
    }

    async function prepareFiles(priority, timing) {
      const files = await readBrowserFiles(timing);
      const missing = names.filter((name) => !files.has(name));
      if (missing.length && readFallback) {
        await measure(timing, "legacyCacheReadMs", async () => {
          const read = await readFallback();
          if (read)
            await inBatches(missing, async (name) => {
              const blob = await read(name).catch(() => null);
              if (validSize(name, blob) && (await verify(name, blob)))
                files.set(name, blob);
            });
        });
        timing.legacyFiles = files.size - timing.browserFiles;
      }
      const absent = missing.filter((name) => !files.has(name));
      const localReady = absent.length
        ? await measure(timing, "runtimeFolderReadMs", () =>
            readFolder(files, absent),
          )
        : null;
      if (absent.length)
        timing.runtimeFiles = files.size - (names.length - absent.length);
      if (files.size !== names.length) {
        let nextArchive = now();
        timing.zipLookupMs = 0;
        timing.zipUnpackMs = 0;
        for await (const { blob, source } of archives(priority, timing)) {
          timing.zipLookupMs += elapsed(nextArchive);
          const started = now();
          const expanded = await readZip(blob, names, verifyArchiveEntry).catch(
            () => null,
          );
          timing.zipUnpackMs += elapsed(started);
          nextArchive = now();
          if (!expanded) continue;
          timing.zipSource = source;
          for (const [name, blob] of expanded) files.set(name, blob);
          break;
        }
        if (files.size !== names.length) throw invalid();
      }
      const saved = Promise.all([
        browser
          .save(missing.map((name) => [name, files.get(name)]))
          .catch(() => false),
        saveToFolder(files, localReady).catch(() => false),
      ]).then(([cached]) => cached);
      return { files, saved, timing };
    }

    async function saveToFolder(files, localReady) {
      const root = await withRoot(async (root) => {
        const sameFolder =
          localReady &&
          (root === localReady || (await root.isSameEntry?.(localReady)));
        if (sameFolder || (localReady !== false && (await readEdition(root)))) {
          await removeLocalZip?.(root);
          return null;
        }
        const media = await mediaFolder(root, version, true);
        await writeFile(media, "edition", "");
        return root;
      });
      if (!root) return;

      async function writeBatch(action) {
        const written = await withRoot(async (current) => {
          if (root !== current && !(await root.isSameEntry?.(current)))
            return false;
          await action(await mediaFolder(current, version));
          return true;
        });
        if (!written) throw Error("Pocket Companion runtime folder changed");
      }

      const items = [...files];
      for (let start = 0; start < items.length; start += 24) {
        const batch = items.slice(start, start + 24);
        await writeBatch((media) =>
          inBatches(batch, ([name, blob]) => writeFile(media, name, blob)),
        );
      }
      await writeBatch((media) => writeFile(media, "edition", edition));
      await withRoot(async (current) => {
        if (root === current || (await root.isSameEntry?.(current)))
          await removeLocalZip?.(current);
      });
    }

    async function readEdition(root) {
      try {
        const media = await mediaFolder(root, version);
        return (await (await readFile(media, "edition"))?.text()) === edition;
      } catch (error) {
        if (error.name !== "NotFoundError") throw error;
        return false;
      }
    }

    function withEditionLock(action) {
      const locks = globalThis.navigator?.locks;
      return locks
        ? locks.request("worktime-pocket-pet-media-" + edition, action)
        : action();
    }

    function prepare(priority = "high") {
      if (pending) return pending;
      let publish;
      let fail;
      const result = new Promise((resolve, reject) => {
        publish = resolve;
        fail = reject;
      });
      pending = result;
      const queuedAt = now();
      const install = async () => {
        const prepared = await prepareFiles(priority, {
          lockWaitMs: elapsed(queuedAt),
        });
        publish(prepared);
        await prepared.saved;
      };
      const task = withEditionLock(install);
      void task.catch(fail).finally(() => {
        pending = undefined;
      });
      return result;
    }

    async function portrait(name) {
      if (!Object.hasOwn(entries, name)) return null;
      const cached = await readBrowser(name);
      if (cached) return { blob: cached, saved: Promise.resolve(true) };
      const { files, saved } = await prepare("low");
      return { blob: files.get(name), saved };
    }

    return {
      prepare,
      portrait,
      readCached,
      preserveFolder: (files) =>
        withEditionLock(() => saveToFolder(files, null)),
      needsFolder: async () =>
        Boolean(
          await withRoot(async (root) => !(await readEdition(root))).catch(
            () => false,
          ),
        ),
    };
  }

  return {
    createInstaller,
    digest,
    fallbackKey,
    inBatches,
    installFolder,
    measure,
    maxZipBytes,
    mediaFolder,
    readFile,
    readZip,
    writeFile,
  };
})();
