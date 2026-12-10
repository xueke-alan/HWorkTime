"use strict";
WorkTimeApp.games.pocketPetRules = (() => {
  const saveKey = () => WorkTimeApp.services.gameArchive.keys["game-tamaweb"];
  const fields = new Set([
    "pet",
    "settings",
    "last_time",
    "reset_at",
    "user_id",
    "user_name",
    "ingame_events_history",
    "play_time",
    "shell_background_v2.2",
    "mods",
    "records",
    "room_customization",
    "missions",
    "furniture",
    "plants",
    "animals",
  ]);
  const record = (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value);
  function validData(value) {
    if (Array.isArray(value)) return value.every(validData);
    if (record(value))
      return Object.entries(value).every(
        ([name, item]) =>
          !["__proto__", "constructor", "prototype"].includes(name) &&
          validData(item),
      );
    return (
      value === null ||
      ["boolean", "string"].includes(typeof value) ||
      Number.isFinite(value)
    );
  }
  function restore(value) {
    const data = value?.data;
    if (
      value?.format !== "tamaweb-1.15.3" ||
      !record(data) ||
      !Object.keys(data).every((name) => fields.has(name)) ||
      !validData(data)
    )
      return null;
    if (
      data.pet !== undefined &&
      (!record(data.pet) ||
        typeof data.pet.name !== "string" ||
        !record(data.pet.stats) ||
        typeof data.pet.sprite !== "string")
    )
      return null;
    for (const timestamp of [data.last_time, data.reset_at]) {
      if (
        timestamp !== undefined &&
        !(Number.isSafeInteger(timestamp) && timestamp >= 0)
      )
        return null;
    }
    if (
      data.mods !== undefined &&
      (!Array.isArray(data.mods) ||
        !data.mods.every(
          (mod) =>
            record(mod) &&
            (!mod.replaced_resources ||
              Array.isArray(mod.replaced_resources)) &&
            (!mod.added_resources || Array.isArray(mod.added_resources)),
        ))
    )
      return null;
    if (data.plants !== undefined && !Array.isArray(data.plants)) return null;
    if (
      data.animals !== undefined &&
      !(record(data.animals) && Array.isArray(data.animals.list))
    )
      return null;
    return value;
  }
  function legacy(value) {
    if (
      ![1, 2].includes(value?.version) ||
      typeof value.name !== "string" ||
      typeof value.sleeping !== "boolean" ||
      !Number.isFinite(value.ageMs) ||
      !Number.isSafeInteger(value.lastAt) ||
      !["hunger", "energy", "cleanliness", "happiness"].every(
        (k) =>
          Number.isFinite(value.stats?.[k]) &&
          value.stats[k] >= 0 &&
          value.stats[k] <= 100,
      )
    )
      return null;
    return value;
  }
  function unpackSave(text) {
    if (text === null) return null;
    try {
      const save = restore(JSON.parse(text));
      if (save) return save.data;
    } catch {
      // The caller keeps the original save available for recovery.
    }
    throw Error("invalidSave");
  }
  function newer(candidate, current) {
    if (!candidate || !current) return Boolean(candidate);
    const candidateReset = candidate.reset_at ?? 0;
    const currentReset = current.reset_at ?? 0;
    const candidateTime = Math.max(candidate.last_time ?? 0, candidateReset);
    const currentTime = Math.max(current.last_time ?? 0, currentReset);
    return (
      candidateTime > currentTime ||
      (candidateTime === currentTime && candidateReset > currentReset)
    );
  }
  async function readSave(storage, media) {
    const disk = await media.openSave().catch(() => null);
    let browserText = null;
    let browserAvailable = true;
    try {
      browserText = storage.getItem(saveKey());
    } catch (error) {
      if (!disk) throw error;
      browserAvailable = false;
    }
    const folderText = disk ? await disk.readSave() : null;
    const browser = unpackSave(browserText);
    const folder = unpackSave(folderText);
    const fromFolder = newer(folder, browser);
    return {
      disk,
      browserAvailable,
      browserText,
      folderText,
      fromFolder,
      text: fromFolder ? folderText : browserText,
      data: (fromFolder ? folder : browser) || {},
    };
  }
  return {
    get key() {
      return saveKey();
    },
    restore,
    legacy,
    readSave,
  };
})();
