"use strict";
WorkTimeApp.games.pocketPetMedia = (() => {
  const directory = "assets/vendor/pocket-companion/";
  const mediaVersion = "1.15.3";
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
  const now = () => globalThis.performance?.now() ?? Date.now();
  const elapsed = (start) => Math.round((now() - start) * 10) / 10;
  async function installer() {
    await assets.script(directory + "media-install.js");
    return globalThis.WorkTimePocketMedia;
  }
  async function data() {
    await assets.script(directory + "offline-data.js");
    return WorkTimeApp.games.pocketOfflineData;
  }
  async function words(locale) {
    await assets.script(directory + "offline-" + locale + ".js");
    return WorkTimeApp.games.pocketOfflineWords[locale];
  }

  function mediaView(files, details) {
    const started = now();
    const urls = new Map();
    for (const [name, blob] of files) {
      const type = types[name.split(".").pop()];
      if (type)
        urls.set(name, URL.createObjectURL(blob.slice(0, blob.size, type)));
    }
    if (details) {
      details.urlCreateMs = elapsed(started);
      details.urlCount = urls.size;
    }
    return {
      url: (name) => urls.get(name),
      release() {
        urls.forEach((url) => URL.revokeObjectURL(url));
        urls.clear();
      },
    };
  }

  async function withInstalled(action) {
    const folder = runtime();
    if (!folder?.withLocalFiles) return null;
    await folder.initialize();
    if (folder.state.status !== "available") return null;
    const [{ edition, manifest }, media] = await Promise.all([
      data(),
      installer(),
    ]);
    return folder.withLocalFiles(async (root) => {
      let installed;
      try {
        installed = await media.mediaFolder(root, mediaVersion);
      } catch (error) {
        if (error.name !== "NotFoundError") throw error;
        return null;
      }
      if (
        (await (await media.readFile(installed, "edition"))?.text()) !== edition
      )
        return null;
      return action(installed, media, manifest);
    });
  }

  async function openSave() {
    const folder = runtime();
    if (!folder?.withLocalFiles) return null;
    await folder.initialize();
    if (folder.state.status !== "available") return null;
    const { readFile, writeFile } = await installer();
    const name = "saves/pocket-pet.json";
    return folder.withLocalFiles((root) => {
      const readSave = async () =>
        (await (await readFile(root, name))?.text()) ?? null;
      return {
        readSave,
        async writeSave(previous, next) {
          const save = async () => {
            if ((await readSave()) !== previous) throw Error("saveConflict");
            await writeFile(root, name, next);
          };
          await (navigator.locks
            ? navigator.locks.request("worktime-pocket-pet-save", save)
            : save());
        },
      };
    });
  }

  async function readPortrait(name) {
    const { manifest, resources } = await data();
    if (
      !/^resources\/img\/(?:character\/[\w-]+|misc\/egg_(?:normal|angel|devil)_01)\.png$/.test(
        name,
      ) ||
      !Object.hasOwn(manifest, name)
    )
      return null;
    const pack = WorkTimeApp.services.pocketPetPack;
    const cached = await pack?.portrait(name).catch(() => null);
    const blob =
      cached ||
      (await withInstalled((root, media) => media.readFile(root, name)).catch(
        () => null,
      ));
    if (blob?.size) return blob.slice(0, blob.size, "image/png");
    return resources["media.json"].ready ? assets.url(directory + name) : null;
  }

  async function open(details) {
    const files = await WorkTimeApp.services.pocketPetPack
      ?.get("high", details)
      .catch(() => null);
    if (files) return mediaView(files, details);
    const folderStart = now();
    const installed = await withInstalled(async (root, media, manifest) => {
      const files = new Map();
      await media.inBatches(Object.keys(manifest), async (name) => {
        const file = await media.readFile(root, name);
        if (!file) throw Error("missingFiles");
        files.set(name, file);
      });
      return files;
    });
    if (details) {
      details.pageFolderReadMs = elapsed(folderStart);
      details.path = installed ? "runtimeFolder" : "looseMedia";
    }
    return installed ? mediaView(installed, details) : null;
  }

  async function importZip(file) {
    const [{ manifest, edition }, media] = await Promise.all([
      data(),
      installer(),
      assets.script(directory + "zip-runtime.js"),
    ]);
    const verified = await media.readZip(
      file,
      Object.keys(manifest),
      async (name, blob) =>
        (await media.digest(
          new Blob([`blob ${blob.size}\0`, blob]),
          "SHA-1",
        )) === manifest[name],
      { exact: true },
    );
    const installed = await runtime().withLocalFiles((root) =>
      media.installFolder(root, mediaVersion, edition, verified),
    );
    if (!installed) throw Error("needsFolder");
  }

  return { data, words, open, openSave, importZip, readPortrait, directory };
})();
