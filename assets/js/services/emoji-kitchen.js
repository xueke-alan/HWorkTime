"use strict";
WorkTimeApp.services.emojiKitchen = (() => {
  const edition = WorkTimeApp.data.emojiKitchenEdition;
  const { assets } = WorkTimeApp.services;
  let pending, catalog;
  function numberOf(id) {
    if (typeof id !== "string" || !/^EK-\d{5}$/.test(id)) return 0;
    const number = Number(id.slice(3));
    return number <= edition.count ? number : 0;
  }
  function get(id) {
    const number = numberOf(id);
    if (!number) throw new RangeError("Unknown Emoji Kitchen ID: " + id);
    const group = Math.floor((number - 1) / edition.perVolume);
    return { id, url: assets.url(edition.base + group + "/" + id + ".webp") };
  }
  async function index() {
    if (catalog) return catalog;
    pending ??= assets
      .script(edition.base + "index.js", {
        validate: () => !!WorkTimeApp.data.emojiKitchenIndex,
      })
      .then(() => {
        const { rows, ...labels } = WorkTimeApp.data.emojiKitchenIndex;
        const binary = atob(rows);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
        if (bytes.length !== edition.count * 10)
          throw Error("Invalid Emoji Kitchen index");
        catalog = { ...labels, view: new DataView(bytes.buffer) };
        delete WorkTimeApp.data.emojiKitchenIndex;
        return catalog;
      })
      .catch((error) => {
        pending = undefined;
        throw error;
      });
    return pending;
  }
  function read(number, data) {
    const at = (field) =>
      data.view.getUint16((number - 1) * 10 + field * 2, true);
    const id = "EK-" + String(number).padStart(5, "0");
    return {
      ...get(id),
      category: data.categories[at(0)],
      family: data.families[at(1)],
      shape: "S-" + String(at(2)).padStart(4, "0"),
      emoji: [data.emoji[at(3)], data.emoji[at(4)]],
    };
  }
  async function describe(id) {
    const number = numberOf(id);
    if (!number) throw new RangeError("Unknown Emoji Kitchen ID: " + id);
    return read(number, await index());
  }
  async function starterOnly() {
    if (navigator.onLine !== false || location.protocol === "file:")
      return false;
    try {
      return !(await caches.match(assets.url(".worktime-offline-pack"), {
        cacheName: "worktime-app-emoji-kitchen-" + edition.revision,
      }));
    } catch {
      return true;
    }
  }
  async function sample(
    count,
    {
      category,
      exclude = [],
      distinctFamily = true,
      distinctShape = true,
      starter,
      random = Math.random,
    } = {},
  ) {
    if (!Number.isSafeInteger(count) || count < 0)
      throw new RangeError("Invalid sample size");
    const items = [];
    if (!count) return { items, complete: true };
    starter ??= await starterOnly();
    const data = await index();
    const excluded = new Set(exclude);
    const families = new Set(),
      shapes = new Set(),
      swaps = new Map();
    const categoryIndex =
      category === undefined ? -1 : data.categories.indexOf(category);
    if (category !== undefined && categoryIndex < 0)
      return { items, complete: false };
    let remaining = starter ? edition.starter.length : edition.count;
    // Partial Fisher–Yates. A normal deal touches only a handful of the 10,000 rows.
    while (remaining && items.length < count) {
      const pick = Math.floor(random() * remaining);
      const value = swaps.get(pick) ?? pick;
      remaining--;
      swaps.set(pick, swaps.get(remaining) ?? remaining);
      const number = starter ? edition.starter[value] : value + 1;
      if (
        categoryIndex >= 0 &&
        data.view.getUint16((number - 1) * 10, true) !== categoryIndex
      )
        continue;
      const art = read(number, data);
      if (
        excluded.has(art.id) ||
        (distinctFamily && families.has(art.family)) ||
        (distinctShape && shapes.has(art.shape))
      )
        continue;
      families.add(art.family);
      shapes.add(art.shape);
      items.push(art);
    }
    return { items, complete: items.length === count };
  }
  async function sampleLookalikes({ random = Math.random } = {}) {
    if (!edition.hanziSearch) return [];
    // These front-facing trios were reviewed for differences in facial features.
    const { groups, starterCount } = edition.hanziSearch;
    const count = (await starterOnly()) ? starterCount : groups.length;
    if (!count) return [];
    const group = groups[Math.floor(random() * count)];
    const data = await index();
    return group.map((number) => read(number, data));
  }
  return Object.freeze({
    get,
    describe,
    sample,
    sampleLookalikes,
    starterOnly,
  });
})();
