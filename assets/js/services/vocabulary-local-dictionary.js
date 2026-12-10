"use strict";
WorkTimeApp.services.vocabularyLocalDictionary = (() => {
  const hex = /^[a-f0-9]{64}$/;
  const site = "assets/data/vocabulary/dictionary/";
  let hosted;
  let binding;
  let ready;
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
    const name = key + ".json";
    const bytes = await (
      current.hosted
        ? await response(site + current.description.generation + "/" + name)
        : await file(current.root, name)
    ).arrayBuffer();
    if ((await digest(bytes)) !== current.description.checksums[key])
      throw Error("Invalid local dictionary data");
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  async function response(url, options) {
    const result = await fetch(url, options);
    if (!result.ok) throw Error("Dictionary resource unavailable");
    return result;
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

  function describe(description) {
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
    return {
      description,
      eligibility: Object.fromEntries(
        ["meaning", "uk", "us"].map((key) => [
          key,
          new Set(description.eligible[key]),
        ]),
      ),
    };
  }

  async function audioDirectory(handle, description) {
    const root = await handle.getDirectoryHandle(description.generation);
    if ((await file(root, "audio.bin")).size !== description.audioBytes)
      throw Error("Invalid local dictionary audio file");
    return root;
  }

  async function localManifest(handle) {
    const description = JSON.parse(
      await (await file(handle, "manifest.json")).text(),
    );
    const available = describe(description);
    available.root = await audioDirectory(handle, description);
    return available;
  }

  async function openBinding(handle, validate) {
    let local;
    try {
      local = await localManifest(handle);
    } catch (error) {
      if (!hosted) throw error;
    }
    if (validate && local) await validateLocal(local);
    if (
      hosted &&
      hosted.description.generation !== local?.description.generation
    ) {
      try {
        const root = await audioDirectory(handle, hosted.description);
        return { handle, local, audio: { ...hosted, root } };
      } catch (error) {
        if (!local) throw error;
      }
    }
    return { handle, local, audio: local };
  }

  function load() {
    if (ready) return ready;
    ready = (async () => {
      try {
        const published = await response(site + "manifest.json", {
          cache: "no-cache",
        });
        hosted = { ...describe(await published.json()), hosted: true };
      } catch {
        // A previously connected full pack also works without the site.
      }
      try {
        const handle = await saved("readonly");
        if (!handle) return;
        if ((await handle.queryPermission({ mode: "read" })) !== "granted")
          throw Error("Local dictionary permission");
        binding = await openBinding(handle, false);
        reason = "localDictionaryReady";
      } catch {
        reason = "localDictionaryFailed";
      }
    })();
    return ready;
  }

  async function validateLocal(available) {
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
      await load();
      const next = await openBinding(handle, true);
      await saved("readwrite", handle);
      binding = next;
      stop();
      shards.clear();
      reason = "localDictionaryReady";
      return true;
    } catch (error) {
      if (error.name !== "AbortError") reason = "localDictionaryFailed";
      return false;
    }
  }

  async function permitted(current) {
    if (!current || current !== binding) return false;
    try {
      if (
        (await current.handle.queryPermission({ mode: "read" })) === "granted"
      )
        return current === binding;
    } catch {
      // Permission can change while the page is open.
    }
    if (current === binding) {
      binding = undefined;
      stop();
      shards.clear();
      reason = "localDictionaryFailed";
    }
    return false;
  }

  async function readEntry(pack, entry, key) {
    if (!pack?.description.checksums[key]) return null;
    const cacheKey = (pack.hosted ? "hosted/" : "local/") + key;
    if (!shards.has(cacheKey)) {
      if (shards.size === 8) shards.delete(shards.keys().next().value);
      const pending = readShard(pack, key).catch(() => {
        if (shards.get(cacheKey) === pending) shards.delete(cacheKey);
        return null;
      });
      shards.set(cacheKey, pending);
    }
    const data = await shards.get(cacheKey);
    const record = data && Object.hasOwn(data, entry.id) && data[entry.id];
    return record?.id === entry.id && record.word === entry.word
      ? { ...record, generation: pack.description.generation }
      : null;
  }

  async function read(entry) {
    if (!entry) return null;
    try {
      await load();
      const key = (await digest(new TextEncoder().encode(entry.id))).slice(
        0,
        2,
      );
      const hostedRecord = await readEntry(hosted, entry, key);
      if (hostedRecord) return hostedRecord;
      const current = binding;
      const local = current?.local;
      if (local && (await permitted(current)) && current === binding) {
        const record = await readEntry(local, entry, key);
        if (record && current === binding) return record;
      }
      return null;
    } catch {
      return null;
    }
  }

  async function clip(record, reference) {
    if (!record || !reference) return null;
    try {
      await load();
      const current = binding;
      const pack =
        current?.local?.description.generation === record.generation
          ? current?.local
          : current?.audio;
      if (
        !pack ||
        record.generation !== pack.description.generation ||
        !Number.isSafeInteger(reference.offset) ||
        reference.offset < 0 ||
        !Number.isSafeInteger(reference.size) ||
        reference.size < 4 ||
        reference.size > 8 * 1024 * 1024 ||
        !hex.test(reference.sha256) ||
        !(await permitted(current))
      )
        return null;
      const end = reference.offset + reference.size;
      if (end > pack.description.audioBytes) return null;
      const audio = (await file(pack.root, "audio.bin")).slice(
        reference.offset,
        end,
        "audio/mpeg",
      );
      return audio.size === reference.size &&
        (await digest(await audio.arrayBuffer())) === reference.sha256 &&
        current === binding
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
    has: (id, field) =>
      (field === "meaning" ? hosted : binding?.audio)?.eligibility[field]?.has(
        id,
      ) === true || binding?.local?.eligibility[field]?.has(id) === true,
    get audioAvailable() {
      return !!binding?.audio;
    },
    get available() {
      return !!(hosted || binding?.local);
    },
    get reason() {
      return reason;
    },
  };
})();
