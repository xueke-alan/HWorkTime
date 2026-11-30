"use strict";
WorkTimeApp.services.vocabularyLocalDictionary = (() => {
  const hex = /^[a-f0-9]{64}$/;
  let selected;
  let pack;
  let ready;
  let epoch = 0;
  let reason = "localDictionaryNone";
  const shards = new Map();
  let playback = 0;
  let player;
  let audioURL;

  async function digest(bytes) {
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }
  async function file(root, name) {
    return (await root.getFileHandle(name)).getFile();
  }

  async function readShard(current, key) {
    const bytes = await (await file(current.root, key + ".json")).arrayBuffer();
    if ((await digest(bytes)) !== current.description.checksums[key])
      throw Error("Invalid local dictionary data");
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  async function saved(mode, value) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("worktime-local-dictionary", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("pack");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () =>
        reject(Error("Local dictionary storage blocked"));
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("pack", mode);
        const store = tx.objectStore("pack");
        const request =
          mode === "readonly"
            ? store.get("directory")
            : store.put(value, "directory");
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  async function manifest(handle) {
    const description = JSON.parse(
      await (await file(handle, "manifest.json")).text(),
    );
    if (
      description.format !== 2 ||
      !hex.test(description.generation) ||
      !Number.isSafeInteger(description.cards) ||
      description.cards < 1 ||
      !Number.isSafeInteger(description.audioBytes) ||
      description.audioBytes < 0 ||
      !description.checksums ||
      !["meaning", "uk", "us"].every(
        (key) =>
          Array.isArray(description.eligible?.[key]) &&
          description.eligible[key].length <= description.cards &&
          description.eligible[key].every((id) => typeof id === "string") &&
          new Set(description.eligible[key]).size ===
            description.eligible[key].length,
      ) ||
      !Object.entries(description.checksums).length ||
      Object.entries(description.checksums).some(
        ([name, hash]) => !/^[a-f0-9]{2}$/.test(name) || !hex.test(hash),
      )
    )
      throw Error("Invalid local dictionary manifest");
    const root = await handle.getDirectoryHandle(description.generation);
    if ((await file(root, "audio.bin")).size !== description.audioBytes)
      throw Error("Invalid local dictionary audio file");
    return {
      root,
      description,
      eligibility: Object.fromEntries(
        ["meaning", "uk", "us"].map((key) => [
          key,
          new Set(description.eligible[key]),
        ]),
      ),
    };
  }

  function load() {
    if (ready) return ready;
    const token = epoch;
    ready = (async () => {
      try {
        const handle = await saved("readonly");
        if (!handle || token !== epoch) return;
        if ((await handle.queryPermission({ mode: "read" })) !== "granted")
          throw Error("Local dictionary permission");
        const available = await manifest(handle);
        if (token === epoch) {
          selected = handle;
          pack = available;
          reason = "localDictionaryReady";
        }
      } catch {
        if (token === epoch) reason = "localDictionaryFailed";
      }
    })();
    return ready;
  }

  async function bind() {
    if (typeof window.showDirectoryPicker !== "function") {
      reason = "localDictionaryUnsupported";
      return false;
    }
    try {
      const handle = await window.showDirectoryPicker({
        id: "hworktime-local-dictionary",
        mode: "read",
      });
      const available = await manifest(handle);
      const ids = new Set();
      for (const key of Object.keys(available.description.checksums)) {
        const rows = await readShard(available, key);
        for (const [id, row] of Object.entries(rows)) {
          if (
            ids.has(id) ||
            row?.id !== id ||
            available.eligibility.meaning.has(id) !== !!row.meaning ||
            ["uk", "us"].some(
              (accent) =>
                available.eligibility[accent].has(id) !==
                !!row.readings?.[accent]?.audio,
            )
          )
            throw Error("Invalid local dictionary eligibility index");
          ids.add(id);
        }
      }
      if (
        ids.size !== available.description.cards ||
        Object.values(available.eligibility).some((group) =>
          [...group].some((id) => !ids.has(id)),
        )
      )
        throw Error("Invalid local dictionary card count");
      await saved("readwrite", handle);
      epoch++;
      ready = Promise.resolve();
      selected = handle;
      pack = available;
      stop();
      shards.clear();
      reason = "localDictionaryReady";
      return true;
    } catch (error) {
      if (error.name !== "AbortError") reason = "localDictionaryFailed";
      return false;
    }
  }

  async function usable() {
    await load();
    if (!pack || !selected) return null;
    const current = pack;
    try {
      if ((await selected.queryPermission({ mode: "read" })) === "granted")
        return current === pack ? current : null;
    } catch {
      // Permission can change while the page is open.
    }
    if (current === pack) {
      pack = null;
      stop();
      shards.clear();
      reason = "localDictionaryFailed";
    }
    return null;
  }

  async function read(entry) {
    if (!entry) return null;
    try {
      const current = await usable();
      if (!current) return null;
      const key = (await digest(new TextEncoder().encode(entry.id))).slice(
        0,
        2,
      );
      const checksum = current.description.checksums[key];
      if (!checksum || current !== pack) return null;
      if (!shards.has(key)) {
        if (shards.size === 8) shards.delete(shards.keys().next().value);
        const pending = readShard(current, key).catch(() => {
          if (shards.get(key) === pending) shards.delete(key);
          return null;
        });
        shards.set(key, pending);
      }
      const data = await shards.get(key);
      const record = data && Object.hasOwn(data, entry.id) && data[entry.id];
      return current === pack &&
        record?.id === entry.id &&
        record.word === entry.word
        ? { ...record, generation: current.description.generation }
        : null;
    } catch {
      return null;
    }
  }

  async function clip(record, reference) {
    if (!reference) return null;
    try {
      const current = await usable();
      if (
        !current ||
        record.generation !== current.description.generation ||
        !Number.isSafeInteger(reference.offset) ||
        reference.offset < 0 ||
        !Number.isSafeInteger(reference.size) ||
        reference.size < 4 ||
        reference.size > 8 * 1024 * 1024 ||
        !hex.test(reference.sha256)
      )
        return null;
      const end = reference.offset + reference.size;
      if (end > current.description.audioBytes) return null;
      const audio = (await file(current.root, "audio.bin")).slice(
        reference.offset,
        end,
        "audio/mpeg",
      );
      return audio.size === reference.size &&
        (await digest(await audio.arrayBuffer())) === reference.sha256 &&
        current === pack
        ? audio
        : null;
    } catch {
      return null;
    }
  }

  function stop() {
    playback++;
    player?.pause();
    player = null;
    if (audioURL) URL.revokeObjectURL(audioURL);
    audioURL = null;
  }

  async function play(getClip) {
    stop();
    const token = playback;
    try {
      const blob = await getClip();
      if (token !== playback) return "cancelled";
      if (!blob) return "unavailable";
      audioURL = URL.createObjectURL(blob);
      player = new Audio(audioURL);
      player.addEventListener(
        "ended",
        () => {
          if (token === playback) stop();
        },
        { once: true },
      );
      await player.play();
      return token === playback ? "played" : "cancelled";
    } catch (error) {
      if (token !== playback) return "cancelled";
      stop();
      return error.name === "NotAllowedError" ? "blocked" : "unavailable";
    }
  }

  return {
    load,
    bind,
    read,
    clip,
    play,
    stop,
    has: (id, field) => pack?.eligibility[field]?.has(id) === true,
    get available() {
      return !!pack;
    },
    get reason() {
      return reason;
    },
  };
})();
