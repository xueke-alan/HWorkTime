"use strict";
// Inventory from the loaded, pinned game. Keep English data keys so translations
// can never alter unlocks, resource paths or archive contents.
function inventory(evaluate) {
  const {
    App,
    Activities,
    Missions,
    VERSION,
    SPRITES,
    SOUNDS,
    ALL_PLAYABLE_CHARACTERS,
    NPC_CHARACTERS,
    ANIMAL_CHARACTERS,
  } = evaluate(
    "({ App, Activities, Missions, VERSION, SPRITES, SOUNDS, ALL_PLAYABLE_CHARACTERS, NPC_CHARACTERS, ANIMAL_CHARACTERS })",
  );
  const data = {};
  const resources = new Set([
    ...SPRITES,
    ...SOUNDS,
    ...ALL_PLAYABLE_CHARACTERS,
    ...NPC_CHARACTERS,
    ...ANIMAL_CHARACTERS,
  ]);
  function refs(value) {
    if (
      typeof value === "string" &&
      /^resources\/.+\.(png|svg|ogg|jpg|gif)$/i.test(value)
    )
      resources.add(value);
    else if (value && typeof value === "object")
      Object.values(value).forEach(refs);
  }
  refs(App.definitions);
  for (const [key, values] of Object.entries(App.definitions)) {
    if (Array.isArray(values))
      data[key] = Array.from(values, (item) =>
        typeof item === "string"
          ? item
          : item.id || item.name || item.image || null,
      );
    else if (values && typeof values === "object")
      data[key] = Object.keys(values);
  }
  return {
    version: VERSION,
    menus: Object.keys(App.handlers)
      .filter((k) => k !== "shell_button")
      .sort(),
    activities: Object.getOwnPropertyNames(Activities)
      .filter((k) => typeof Activities[k] === "function" && !/^dbg_/i.test(k))
      .sort(),
    missions: Object.keys(Missions.TYPES).sort(),
    characters: [...ALL_PLAYABLE_CHARACTERS].sort(),
    data,
    resources: [...resources].sort(),
  };
}
module.exports = { inventory };
