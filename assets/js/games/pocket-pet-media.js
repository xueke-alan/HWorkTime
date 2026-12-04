"use strict";
WorkTimeApp.games.pocketPetMedia = (() => {
  const directory = "assets/vendor/pocket-companion/";
  const mediaVersion = "1.15.3";
  const maxZipBytes = 20 * 1024 * 1024;
  const maxMediaBytes = 24 * 1024 * 1024;
  const maxEntryBytes = 4 * 1024 * 1024;
  const types = {
    png: "image/png",
    jpg: "image/jpeg",
    ogg: "audio/ogg",
    mp3: "audio/mpeg",
    otf: "font/otf",
    ttf: "font/ttf",
  };
  const assets = WorkTimeApp.services.assets;
  const runtime = () => WorkTimeApp.services.runtimeFolder;
  const invalid = () => Error("invalidPack");
  const missing = (error) => {
    if (error.name !== "NotFoundError") throw error;
    return null;
  };
  async function data() {
    await assets.script(directory + "offline-data.js");
    return WorkTimeApp.games.pocketOfflineData;
  }
  async function words(locale) {
    await assets.script(directory + "offline-" + locale + ".js");
    return WorkTimeApp.games.pocketOfflineWords[locale];
  }
  async function mediaFolder(root, create = false) {
    for (const name of ["game", "pocket-pet", "media", mediaVersion])
      root = await root.getDirectoryHandle(name, { create });
    return root;
  }
  async function fileAt(root, name, create = false) {
    const parts = name.split("/");
    const file = parts.pop();
    for (const part of parts)
      root = await root.getDirectoryHandle(part, { create });
    return root.getFileHandle(file, { create });
  }
  async function write(file, content) {
    const stream = await file.createWritable();
    try {
      await stream.write(content);
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
  }
  async function readText(root, name) {
    const file = await fileAt(root, name).catch(missing);
    return file ? (await file.getFile()).text() : null;
  }
  async function inBatches(entries, action) {
    for (let position = 0; position < entries.length; position += 24)
      await Promise.allSettled(
        entries.slice(position, position + 24).map(action),
      ).then((results) => {
        const failure = results.find((result) => result.status === "rejected");
        if (failure) throw failure.reason;
      });
  }
  function mediaView() {
    const urls = new Map();
    return {
      add(name, blob) {
        const type = types[name.split(".").pop()];
        if (type)
          urls.set(name, URL.createObjectURL(blob.slice(0, blob.size, type)));
      },
      url: (name) => urls.get(name),
      release() {
        urls.forEach((url) => URL.revokeObjectURL(url));
        urls.clear();
      },
    };
  }
  async function openLocal() {
    const folder = runtime();
    if (!folder?.withLocalFiles) return null;
    await folder.initialize();
    if (folder.state.status !== "available") return null;
    const { manifest, edition } = await data();
    return folder.withLocalFiles(async (root) => {
      const media = await mediaFolder(root).catch(missing);
      if (!media || (await readText(media, "edition")) !== edition) return null;
      const view = mediaView();
      try {
        await inBatches(Object.keys(manifest), async (name) => {
          view.add(name, await (await fileAt(media, name)).getFile());
        });
        return view;
      } catch (error) {
        view.release();
        if (error.name === "NotFoundError") throw Error("missingFiles");
        throw error;
      }
    });
  }
  async function openSave() {
    return runtime()?.withLocalFiles?.((root) => ({
      readSave: () => readText(root, "saves/pocket-pet.json"),
      async writeSave(previous, next) {
        const save = async () => {
          if ((await readText(root, "saves/pocket-pet.json")) !== previous)
            throw Error("saveConflict");
          await write(await fileAt(root, "saves/pocket-pet.json", true), next);
        };
        await (navigator.locks
          ? navigator.locks.request("worktime-pocket-pet-save", save)
          : save());
      },
    }));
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
  async function openZip(file) {
    if (!file.size || file.size > maxZipBytes) throw invalid();
    await assets.script(directory + "zip-runtime.js");
    try {
      return await globalThis.PocketPetZip.loadAsync(await file.arrayBuffer());
    } catch {
      throw invalid();
    }
  }
  function zipEntry(archive, name) {
    const entry = archive.file(name);
    if (
      !entry ||
      (entry.unsafeOriginalName && entry.unsafeOriginalName !== name)
    )
      throw invalid();
    return entry;
  }
  async function readZip(file, verifyUpstream) {
    const { manifest } = await data();
    const archive = await openZip(file);
    const names = Object.keys(manifest);
    if (
      verifyUpstream &&
      Object.values(archive.files).filter((entry) => !entry.dir).length !==
        names.length
    )
      throw invalid();
    const budget = { remaining: maxMediaBytes };
    const contents = new Map();
    // Only the expected artwork, audio and fonts are readable from the release ZIP.
    for (const name of names) {
      const blob = await unpack(zipEntry(archive, name), budget);
      if (!blob.size) throw invalid();
      if (verifyUpstream) {
        const gitBlob = new Blob(["blob " + blob.size + "\0", blob]);
        const hash = await crypto.subtle.digest(
          "SHA-1",
          await gitBlob.arrayBuffer(),
        );
        const hex = Array.from(new Uint8Array(hash), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
        if (hex !== manifest[name]) throw invalid();
      }
      contents.set(name, blob);
    }
    return contents;
  }
  async function readPortrait(name) {
    const { manifest, edition, resources } = await data();
    if (
      !/^resources\/img\/(?:character\/[\w-]+|misc\/egg_(?:normal|angel|devil)_01)\.png$/.test(
        name,
      ) ||
      !Object.hasOwn(manifest, name)
    )
      return null;
    const pack = WorkTimeApp.services.pocketPetPack;
    const file = await pack?.get("low").catch(() => null);
    if (file) {
      try {
        const archive = await openZip(file);
        const portrait = await unpack(zipEntry(archive, name), {
          remaining: maxEntryBytes,
        });
        if (portrait.size) return portrait.slice(0, portrait.size, "image/png");
      } catch {
        // The runtime directory can provide the portrait if the pack cannot.
      }
    }
    const local = await runtime()
      ?.withLocalFiles?.(async (root) => {
        const media = await mediaFolder(root).catch(missing);
        if (!media || (await readText(media, "edition")) !== edition)
          return null;
        const handle = await fileAt(media, name).catch(missing);
        return handle && (await handle.getFile());
      })
      .catch(() => null);
    if (local?.size && local.size <= maxEntryBytes)
      return local.slice(0, local.size, "image/png");
    return resources["media.json"].ready ? assets.url(directory + name) : null;
  }
  async function open() {
    const pack = WorkTimeApp.services.pocketPetPack;
    const file = await pack?.get().catch(() => null);
    if (!file) return openLocal();
    const view = mediaView();
    try {
      for (const [name, blob] of await readZip(file, false))
        view.add(name, blob);
      return view;
    } catch {
      view.release();
      await pack.discard(file);
      return openLocal();
    }
  }
  async function importZip(file) {
    const verified = await readZip(file, true);
    const { edition } = await data();
    const installed = await runtime().withLocalFiles(async (root) => {
      const media = await mediaFolder(root, true);
      await inBatches([...verified], async ([name, blob]) =>
        write(await fileAt(media, name, true), blob),
      );
      await write(await fileAt(media, "edition", true), edition);
      return true;
    });
    if (!installed) throw Error("needsFolder");
  }
  return { data, words, open, openSave, importZip, readPortrait, directory };
})();
