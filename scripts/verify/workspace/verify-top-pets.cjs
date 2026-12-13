"use strict";
const { readWorkspaceCss } = require("../../lib/vite-entry-css.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { runInThisContext } = require("node:vm");
const { createHash } = require("node:crypto");
const { createCanvas, loadImage } = require("@napi-rs/canvas");
const ts = require("typescript");
const {
  packPath,
  readAtlasPack,
  unpackAtlasPack,
} = require("../../top-pets/atlas-pack.cjs");

const root = path.resolve(__dirname, "../../..");
const source = path.join(root, "src/workspace/top-pets");
const published = process.argv.includes("--published");
const storage = new Map();
const rosterKey = "worktime.top-pets.v1";
const overlayCss = fs.readFileSync(path.join(source, "top-pets.css"), "utf8");
function assertOverlayStyles(styles) {
  const layer = styles.match(/\.top-pets-layer\s*\{([^}]+)/)?.[1] ?? "";
  assert.match(layer, /display:\s*contents/);
  assert.doesNotMatch(layer, /\b(?:position|inset|overflow|opacity)\s*:/);
  assert.match(
    styles,
    /\.top-pets-layer\s*>\s*:is\(\.top-pet-sprite,\s*\.top-pet-ball,\s*\.top-pet-menu\)\s*\{[^}]*position:\s*fixed/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-coin:not\(\[data-restored\]\)\s*>\s*span\s*\{[^}]*zoo-ranch-coin-drop/,
    "restored drops use the overlay fade without replaying the drop animation",
  );
  const ballStyles = styles.match(
    /\.top-pet-ball,\s*\.top-pet-sprite\[data-holding-ball\]::?after\s*\{([^}]+)\}/,
  )?.[1];
  assert(ballStyles, "the free and carried ball share the same style");
  assert.match(ballStyles, /box-sizing:\s*border-box/);
  assert.match(ballStyles, /inline-size:\s*8px/);
  assert.match(ballStyles, /block-size:\s*8px/);
}
assertOverlayStyles(overlayCss);
const assertSpriteStyles = (styles) => {
  const rule = styles.match(/\.top-pet-sprite\s*\{([^}]+)/)?.[1] ?? "";
  assert.match(rule, /outline:\s*(?:none|0)/);
  assert.match(rule, /pointer-events:\s*none/);
  assert.doesNotMatch(styles, /\.top-pet-sprite:focus-visible/);
  const image = styles.match(/\.top-pet-image\s*\{([^}]+)/)?.[1] ?? "";
  assert.match(image, /position:\s*absolute/);
  assert.match(image, /inline-size:\s*var\(--top-pet-size\)/);
  assert.match(image, /block-size:\s*var\(--top-pet-size\)/);
  assert.match(image, /overflow:\s*hidden/);
};
assertSpriteStyles(overlayCss);
assert.doesNotMatch(overlayCss, /\.work-layout|\.workspace|top-pets-present/);

function loader(imports = {}) {
  const modules = new Map();
  function load(name) {
    if (name.endsWith(".css")) return {};
    if (name.endsWith(".json"))
      return JSON.parse(fs.readFileSync(path.join(source, name), "utf8"));
    if (modules.has(name)) return modules.get(name).exports;
    const tsFile = path.join(source, `${name}.ts`);
    const file = fs.existsSync(tsFile)
      ? tsFile
      : path.join(source, `${name}.tsx`);
    const mod = { exports: {} };
    modules.set(name, mod);
    const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX,
      },
    });
    const run = runInThisContext(
      `(function(require, module, exports, localStorage) { ${outputText}\n})`,
      { filename: file },
    );
    run(
      (request) => {
        if (Object.hasOwn(imports, request)) return imports[request];
        if (request === "../../ApplicationTheme")
          return { useLanguage: () => "en" };
        return request.startsWith(".")
          ? load(path.join(path.dirname(name), request))
          : require(request);
      },
      mod,
      mod.exports,
      {
        getItem: (key) => storage.get(key),
        setItem: (key, value) => storage.set(key, value),
      },
    );
    return mod.exports;
  }
  return load;
}

const load = loader();
const { catalog, colorLabel, petLabel } = load("pet-catalog");
const { PetScene, canCross, spriteSizes } = load("pet-scene");
const { petSpriteFrame, petPoseDuration, paintPetSprite } = load("pet-art");
const sprites = load("sprite-catalog.json");
const appearanceCount = 384;
assert.deepEqual(
  load("pet-store").getTopPets().pets,
  [],
  "no default top pets",
);
const oldStarters = [
  {
    id: "first-cat",
    type: "cat",
    color: "orange-tabby",
    size: "small",
    side: "right",
  },
  {
    id: "first-fox",
    type: "fox",
    color: "red-fox",
    size: "small",
    side: "left",
  },
];
const customFox = { ...oldStarters[1], size: "large" };
const manualCat = { ...oldStarters[0], id: "manual-cat", side: "left" };
storage.set(
  rosterKey,
  JSON.stringify({ pets: [oldStarters[0], customFox, manualCat] }),
);
assert.deepEqual(
  loader()("pet-store").getTopPets().pets,
  [customFox, manualCat],
  "only untouched starters are removed from a saved roster",
);
storage.set(
  rosterKey,
  JSON.stringify({
    pets: [manualCat, { ...oldStarters[1], id: "manual-fox", side: "right" }],
  }),
);
const store = loader()("pet-store");
const { pets } = store.getTopPets();

assert.deepEqual(
  pets.map(({ type, color, side }) => [type, color, side]),
  [
    ["cat", "orange-tabby", "left"],
    ["fox", "red-fox", "right"],
  ],
);
assert.equal(Object.keys(catalog).length, 32);
assert(!Object.hasOwn(catalog, "cat-extra"));
assert(!Object.hasOwn(catalog, "kitten"));
const creativeCatColor = "creative-mirror-lake-cat";
assert.deepEqual(catalog.cat.colors, [
  "warm-brown",
  "gold-eyed-black",
  "light-blue-gray",
  "orange-tabby",
  "gray-light-face",
  "cream-point",
  "silver-tabby",
  "black-orange-tortoiseshell",
  creativeCatColor,
  "creative-crimson-siamese",
  "creative-snowy-night-cat",
  "creative-bay-leaf-silver-dapple",
]);
for (const [type, { colors }] of Object.entries(catalog)) {
  assert.equal(colors.length, 12, type);
  assert.equal(
    colors.filter((color) => color.startsWith("creative-")).length,
    4,
    type,
  );
}
assert.equal(new Set(Object.values(spriteSizes)).size, 4);
const localizedLanguages = ["zh-CN", "zh-TW", "zh-HK", "ja", "ko"];
const palette = new Set(Object.values(catalog).flatMap(({ colors }) => colors));
for (const language of localizedLanguages) {
  for (const type of Object.keys(catalog)) {
    assert.notEqual(
      petLabel(type, language),
      petLabel(type, "en"),
      `${language} role ${type}`,
    );
  }
  for (const color of palette) {
    assert.notEqual(
      colorLabel(color, language),
      colorLabel(color, "en"),
      `${language} color ${color}`,
    );
  }
}
assert.equal(colorLabel("orange-tabby", "zh-CN"), "橘虎斑");
assert.equal(colorLabel(creativeCatColor, "zh-CN"), "镜湖青猫");
assert.equal(colorLabel("gold-eyed-black", "zh-HK"), "黑毛金眼");
assert.equal(colorLabel("warm-brown", "unknown"), "Warm brown");
assert.equal(colorLabel("creative-turquoise-tail", "zh-CN"), "松石尾鸡");
assert.equal(colorLabel("creative-pistachio-squirrel", "zh-CN"), "开心果鼠");
assert.equal(petLabel("bear", "zh-CN"), "熊");
assert.equal(petLabel("dragonfly", "zh-CN"), "蜻蜓");
const assetsRoot = path.join(root, published ? "_site" : "");
async function verifySpriteSheets() {
  const atlases = await unpackAtlasPack(assetsRoot, sprites);
  const usedAtlases = new Set();
  for (const [type, { variants }] of Object.entries(sprites.pets)) {
    for (const [color, variant] of Object.entries(variants)) {
      const layout = sprites.layouts[variant.layout];
      const [file, version] = variant.url.split("?v=");
      assert.equal(file, `assets/images/top-pets/${type}/${color}.png`);
      const bytes = atlases.get(file);
      assert.equal(
        createHash("sha256").update(bytes).digest("hex").slice(0, 16),
        version,
      );
      usedAtlases.add(file);
      const image = await loadImage(bytes);
      assert.equal(image.width, layout.size * sprites.columns);
      const ctx = createCanvas(image.width, image.height).getContext("2d");
      ctx.drawImage(image, 0, 0);
      for (const [name, { first, durations }] of Object.entries(layout.clips)) {
        for (const [offset, ms] of durations.entries()) {
          const index = first + offset;
          const x = (index % sprites.columns) * layout.size;
          const y = Math.floor(index / sprites.columns) * layout.size;
          assert(
            ms > 0 && y + layout.size <= image.height,
            `${type}/${color} ${name} ${offset}`,
          );
          const pixels = ctx.getImageData(x, y, layout.size, layout.size).data;
          assert(
            pixels.some((channel, i) => i % 4 === 3 && channel > 0),
            `empty ${type}/${color} ${name} ${offset}`,
          );
          for (const corner of [
            0,
            layout.size - 1,
            pixels.length / 4 - layout.size,
            pixels.length / 4 - 1,
          ])
            assert.equal(
              pixels[corner * 4 + 3],
              0,
              `uncropped ${type}/${color} ${name} ${offset}`,
            );
        }
      }
    }
  }
  assert.equal(usedAtlases.size, appearanceCount);
  const images = path.join(assetsRoot, "assets/images");
  assert.deepEqual(
    fs
      .readdirSync(images)
      .map((file) => `assets/images/${file}`)
      .filter((file) => packPath.test(file)),
    [sprites.pack.file],
  );
}

async function verifyPetMedia() {
  const { pack } = sprites;
  const zip = readAtlasPack(assetsRoot, sprites);
  const assets = {
    url: (relative) =>
      new URL(relative, "https://example.test/HWorkTime/").href,
  };
  const base = "assets/images/top-pets/";
  const marker = assets.url(base + ".complete");
  const variant = sprites.pets.cat.variants["orange-tabby"].url;
  const imagePath = variant.split("?")[0];
  const imageKey = assets.url(imagePath);
  const images = new Map();
  const cache = {
    match: async (key) => images.get(key)?.clone(),
    put: async (key, value) => {
      images.set(key, value.clone());
    },
    delete: async (key) => images.delete(key),
  };

  const messages = new Set();
  const directories = new Set([""]);
  const files = new Map();
  let failWrite = false;
  const missing = () => new DOMException("Missing entry", "NotFoundError");
  function folder(prefix) {
    const child = (name) => (prefix ? `${prefix}/${name}` : name);
    return {
      async getDirectoryHandle(name, { create } = {}) {
        const key = child(name);
        if (create) directories.add(key);
        if (!directories.has(key)) throw missing();
        return folder(key);
      },
      async getFileHandle(name, { create } = {}) {
        const key = child(name);
        if (!create && !files.has(key)) throw missing();
        return {
          getFile: async () => files.get(key),
          async createWritable() {
            let contents;
            return {
              async write(blob) {
                if (failWrite && name === "orange-tabby.png")
                  throw Error("Write failed");
                contents = blob;
              },
              async close() {
                files.set(key, contents);
              },
              async abort() {},
            };
          },
        };
      },
      async removeEntry(name) {
        if (!files.delete(child(name))) throw missing();
      },
    };
  }
  const status = { status: "permission", busy: false, revision: 0 };
  const folderService = {
    state: status,
    withLocalFiles: async (action) =>
      status.status === "available" ? action(folder("")) : null,
    subscribe(listener) {
      messages.add(listener);
      return () => messages.delete(listener);
    },
  };
  const changeFolder = (value) => {
    status.status = value;
    status.revision++;
    messages.forEach((listener) => listener());
  };

  let fetches = 0;
  let network = zip;
  const queues = new Map();
  const window = Object.assign(new EventTarget(), {
    location: { protocol: "https:" },
  });
  const document = Object.assign(new EventTarget(), {
    documentElement: { dataset: { appState: "initializing" } },
  });
  const globals = {
    window,
    document,
    WorkTimeApp: { services: { assets, runtimeFolder: folderService } },
    navigator: {
      locks: {
        request(name, action) {
          const task = (queues.get(name) || Promise.resolve()).then(action);
          queues.set(
            name,
            task.catch(() => {}),
          );
          return task;
        },
      },
    },
    caches: { open: async () => cache },
    async fetch(url, options) {
      assert.equal(url, assets.url(pack.file));
      assert.equal(options.cache, "no-store");
      fetches++;
      if (!network) throw Error("Offline");
      return new Response(network);
    },
  };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  try {
    for (const [key, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
        writable: true,
      });
    }
    const first = loader()("pet-media");
    const otherTab = loader()("pet-media");
    const stop = first.watchTopPetMedia();
    let received;
    first.withTopPetAtlas(variant, (blob) => {
      received = blob;
    });
    assert.equal(
      fetches,
      0,
      "mounting before the runtime folder service is ready does not fetch",
    );
    document.documentElement.dataset.appState = "ready";
    document.dispatchEvent(new Event("worktime:ready"));
    await Promise.all([
      first.prepareTopPetMedia(),
      otherTab.prepareTopPetMedia(),
    ]);
    assert.equal(fetches, 1, "one archive fetch across two cold tabs");
    assert.equal(received.type, "image/png");
    assert.equal(images.size, appearanceCount + 1);
    assert.equal(await images.get(marker).clone().text(), pack.hash);

    network = undefined;
    const offline = loader()("pet-media");
    offline.withTopPetAtlas(variant, (blob) => {
      received = blob;
    });
    await offline.prepareTopPetMedia();
    assert.equal(fetches, 1, "a new offline tab uses extracted cache files");
    assert.equal(
      createHash("sha256")
        .update(Buffer.from(await received.arrayBuffer()))
        .digest("hex")
        .slice(0, 16),
      variant.split("?v=")[1],
    );

    const folderPath = `assets/top-pets/${pack.hash.slice(0, 16)}/`;
    failWrite = true;
    changeFolder("available");
    await first.prepareTopPetMedia();
    assert(
      !files.has(folderPath + ".complete"),
      "partial writes cannot mark a folder complete",
    );
    failWrite = false;
    changeFolder("available");
    await first.prepareTopPetMedia();
    assert.equal(files.size, appearanceCount + 1);
    assert.equal(await files.get(folderPath + ".complete").text(), pack.hash);
    assert.equal(fetches, 1, "authorizing a folder reuses the browser cache");
    stop();

    images.clear();
    await loader()("pet-media").prepareTopPetMedia();
    assert.equal(
      fetches,
      1,
      "an authorized folder can restore the missing browser cache offline",
    );
    assert.equal(images.size, appearanceCount + 1);

    // A bad extracted file and a wrong archive of the same length cannot become ready.
    changeFolder("permission");
    images.set(imageKey, new Response("broken"));
    network = Buffer.from(zip);
    network[0] ^= 1;
    const recovering = loader()("pet-media");
    let recovered = false;
    recovering.withTopPetAtlas(variant, () => {
      recovered = true;
    });
    await recovering.prepareTopPetMedia();
    assert(!recovered);
    assert(!images.has(marker));

    network = zip;
    const stopRecovery = recovering.watchTopPetMedia();
    window.dispatchEvent(new Event("online"));
    await recovering.prepareTopPetMedia();
    assert(recovered);
    assert.equal(fetches, 3, "a validated retry repairs a corrupt cache");
    assert.equal(await images.get(marker).clone().text(), pack.hash);
    stopRecovery();

    // The managed path prioritizes visible animals and reads only requested warm entries.
    const managedImages = new Map();
    globalThis.caches = {
      open: async () => ({
        match: async (key) => managedImages.get(key)?.clone(),
        put: async (key, response) => managedImages.set(key, response.clone()),
        delete: async (key) => managedImages.delete(key),
      }),
    };
    let delivered = false;
    let completed = false;
    let batches = 0;
    const requested = [];
    const managedFetches = [];
    globals.WorkTimeApp.services.resources = {
      managed: () => true,
      async readAtlas(file) {
        const url = assets.url(file);
        requested.push(url);
        return managedImages.get(url)?.clone().blob();
      },
      async storeAtlases(entries, _local, complete) {
        if (complete) {
          assert.equal(complete, pack.file);
          assert.equal(managedImages.size, appearanceCount);
          completed = true;
          return true;
        }
        if (!batches++) {
          assert(
            delivered,
            "first visible atlas is delivered before the first backup batch",
          );
          assert.equal(entries[0][0], imagePath);
        }
        assert(entries.length <= 16);
        for (const [file, blob] of entries)
          managedImages.set(assets.url(file), new Response(blob));
        return true;
      },
    };
    globalThis.fetch = async (url, options) => {
      managedFetches.push(url);
      return globals.fetch(url, options);
    };
    const managed = loader()("pet-media");
    managed.withTopPetAtlas(variant, () => {
      delivered = true;
    });
    await managed.prepareTopPetMedia();
    assert(
      delivered && completed,
      JSON.stringify({
        delivered,
        completed,
        batches,
        fetches,
        entries: managedImages.size,
      }),
    );
    assert.equal(fetches, 4, "a managed install fetches a single archive");
    requested.length = 0;
    const warm = loader()("pet-media");
    let warmResult;
    warm.withTopPetAtlas(variant, (blob) => {
      warmResult = blob;
    });
    await warm.prepareTopPetMedia();
    assert.equal(warmResult.type, "image/png");
    assert.deepEqual(
      requested,
      [imageKey],
      "a warm start reads one visible atlas",
    );
    assert.equal(fetches, 4);

    managedImages.delete(imageKey);
    const partial = loader()("pet-media");
    let repaired;
    partial.withTopPetAtlas(variant, (blob) => {
      repaired = blob;
    });
    await partial.prepareTopPetMedia();
    assert.equal(repaired?.type, "image/png");
    assert.deepEqual(
      managedFetches,
      [assets.url(pack.file), assets.url(pack.file)],
      "cold and incomplete caches fetch the ZIP only, and warm caches fetch nothing",
    );
  } finally {
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else delete globalThis[key];
    }
  }
}
const catFrame = (pose, time) =>
  petSpriteFrame("cat", "orange-tabby", pose, time);
const walk = catFrame("walk", 0);
const catLayout =
  sprites.layouts[sprites.pets.cat.variants["orange-tabby"].layout];
const walkDelays = catLayout.clips[catLayout.poses.walk].durations;
assert.notEqual(walk.index, catFrame("idle", 0).index);
assert.equal(catFrame("walk", walkDelays[0] - 1).index, walk.index);
assert.equal(catFrame("walk", walkDelays[0]).index, walk.index + 1);
assert.equal(
  catFrame(
    "walk",
    walkDelays.reduce((total, ms) => total + ms, 0),
  ).index,
  walk.index,
);
const specialClips = {
  bat: "fly-idle",
  bear: "roar",
  cat: "sit",
  chicken: "peck",
  crane: "dance",
  crow: "caw",
  deer: "eat",
  dog: "bark",
  dragonfly: "fly-idle",
  falcon: "call",
  fox: "howl",
  frog: "croak",
  lion: "roar",
  mouse: "sniff",
  owl: "call",
  panda: "eat",
  parrot: "caw",
  tiger: "roar",
  wolf: "howl",
};
for (const [type, { colors, next, special, start }] of Object.entries(
  catalog,
)) {
  assert(colors.length && next[start], type);
  assert.equal(Boolean(special), Object.hasOwn(specialClips, type), type);
  for (const color of colors) {
    const variant = sprites.pets[type].variants[color];
    const layout = sprites.layouts[variant.layout];
    assert.equal(layout.poses.gesture, specialClips[type], type);
    for (const pose of [
      "walk",
      "run",
      "jump",
      "land",
      "fall",
      "lie",
      "with_ball",
    ])
      assert.equal(petSpriteFrame(type, color, pose).url, variant.url);
    const poses = { idle: [variant, layout.poses.idle] };
    if (special) poses.gesture = [variant, specialClips[type]];
    if (type === "cat") {
      Object.assign(poses, {
        idle: [variant, "slow-blink"],
        groom: [variant, "groom"],
        yawn: [variant, "yawn"],
      });
    }
    if (type === "bear") {
      poses.walk = [variant, "run"];
      poses.lie = [variant, "sleep"];
    }
    if (type === "dragonfly") poses.jump = [variant, "fly-forward"];
    for (const [pose, [source, clipName]] of Object.entries(poses)) {
      const clip = sprites.layouts[source.layout].clips[clipName];
      const duration = petPoseDuration(type, color, pose);
      assert.equal(
        duration,
        clip.durations.reduce((sum, ms) => sum + ms, 0),
      );
      const first = petSpriteFrame(type, color, pose);
      assert.equal(first.url, source.url);
      assert.equal(first.index, clip.first);
      assert.equal(
        petSpriteFrame(type, color, pose, duration - 1).index,
        clip.first + clip.durations.length - 1,
      );
    }
  }
}

{
  const sources = [];
  const calls = [];
  class TestImage {
    complete = true;
    naturalWidth = 256;
    addEventListener() {}
    set src(url) {
      sources.push(url);
    }
  }
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: { Image: TestImage } },
    getContext: () => ({
      clearRect() {},
      drawImage: (...args) => calls.push(args),
    }),
  });
  paintPetSprite(canvas, walk);
  paintPetSprite(canvas, walk);
  paintPetSprite(canvas, catFrame("walk", walkDelays[0]));
  assert.deepEqual(
    sources,
    [walk.url],
    "requests one atlas for multiple frames",
  );
  assert.equal(calls.length, 2, "redraws only when the selected frame changes");
  assert.deepEqual(calls[0].slice(1), [
    walk.x,
    walk.y,
    walk.size,
    walk.size,
    0,
    0,
    walk.size,
    walk.size,
  ]);
  canvas.dispatchEvent(new Event("contextrestored"));
  paintPetSprite(canvas, catFrame("walk", walkDelays[0]));
  assert.equal(calls.length, 3, "a restored canvas repaints the same frame");
}

{
  const { presentPetSprite, pausePetSprite } = loader()("pet-art");
  const tracks = [],
    draws = [];
  class Atlas {
    complete = true;
    naturalWidth = walk.size * 8;
    naturalHeight = walk.size * 16;
  }
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    ownerDocument: { defaultView: { Image: Atlas } },
    getContext: () => ({ drawImage: (...args) => draws.push(args) }),
    animate(keyframes, options) {
      const track = {
        keyframes,
        options,
        currentTime: null,
        pauses: 0,
        resumes: 0,
        cancelled: false,
        pause() {
          this.pauses++;
        },
        play() {
          this.resumes++;
        },
        cancel() {
          this.cancelled = true;
        },
      };
      tracks.push(track);
      return track;
    },
  });
  const present = (pose, elapsed, displaySize = 36) =>
    presentPetSprite(
      canvas,
      "cat",
      "orange-tabby",
      pose,
      elapsed,
      displaySize,
      true,
    );
  assert.equal(present("walk", 40), true);
  const [walkTrack] = tracks;
  assert.equal(walkTrack.currentTime, 40);
  assert.equal(walkTrack.options.iterations, Infinity);
  assert.equal(walkTrack.keyframes[0].offset, 0);
  assert.equal(walkTrack.keyframes.at(-1).offset, 1);
  assert.equal(
    walkTrack.keyframes[0].transform,
    `translate(${(-walk.x * 36) / walk.size}px, ${(-walk.y * 36) / walk.size}px)`,
  );
  assert(
    walkTrack.keyframes.every(
      ({ easing, transform }) =>
        easing === "steps(1, end)" && transform.startsWith("translate("),
    ),
  );
  assert.equal(canvas.style.width, "288px");
  assert.equal(canvas.style.height, "576px");
  assert.equal(present("walk", 160), true);
  assert.equal(
    tracks.length,
    1,
    "A delayed simulation frame keeps the independent sprite timeline",
  );
  assert.equal(
    walkTrack.currentTime,
    40,
    "No seek or per-frame redraw after a late frame",
  );
  pausePetSprite(canvas);
  assert.equal(walkTrack.pauses, 1);
  present("walk", 180);
  assert.equal(walkTrack.resumes, 1);
  assert.equal(
    walkTrack.currentTime,
    180,
    "Resuming uses the current pose time",
  );
  present("walk", 180, 48);
  const resizedWalk = tracks.at(-1);
  assert(walkTrack.cancelled);
  assert.equal(resizedWalk.currentTime, 180);
  assert.equal(canvas.style.width, "384px");
  assert.equal(canvas.style.height, "768px");
  assert.equal(
    resizedWalk.keyframes[0].transform,
    `translate(${(-walk.x * 48) / walk.size}px, ${(-walk.y * 48) / walk.size}px)`,
  );
  present("groom", 0);
  assert.equal(tracks.at(-1).options.iterations, 1);
  assert(resizedWalk.cancelled);
  assert.equal(draws.length, 1, "Changing poses reuses the uploaded atlas");
  const groom = tracks.at(-1);
  canvas.dispatchEvent(new Event("contextrestored"));
  assert.equal(present("groom", 16), true);
  assert(groom.cancelled);
  assert.equal(tracks.at(-1).currentTime, 16);
  assert.equal(draws.length, 2, "a restored canvas uploads the atlas again");
}

const rails = {
  left: { left: 50, right: 350, top: 90 },
  right: { left: 1520, right: 1820, top: 90 },
};
const stacked = { ...rails, right: { left: 50, right: 350, top: 900 } };
assert(canCross(rails));
assert(!canCross(stacked));

const { closestPetGate, PetPassage, randomPetGate } = loader()("pet-passage");
{
  const ground = { side: "left", upper: false, ...rails.left };
  const leftGate = {
    x: 73,
    y: ground.top,
    header: "left",
    edge: "left",
    surface: ground,
  };
  const fromButton = new PetPassage(false, leftGate, 36, 0.0625, {
    x: 160,
    y: 64,
    facing: -1,
    surface: ground,
  });
  const dropped = fromButton.advance(32, leftGate).frame;
  assert.equal(dropped.motion, "fall");
  assert.equal(
    dropped.x,
    160,
    "a perched pet drops to the rail under its feet",
  );
  assert(dropped.y > 64 && dropped.y < ground.top);
  let walking;
  for (let i = 0; i < 20; i++) {
    const { frame } = fromButton.advance(32, leftGate);
    if (!frame.motion) {
      walking = frame;
      break;
    }
  }
  assert.equal(walking.y, ground.top, "the pet walks only after it lands");

  const other = { side: "right", upper: false, left: 370, right: 680, top: 90 };
  const rightGate = {
    x: 680,
    y: other.top,
    header: "right",
    edge: "right",
    surface: other,
  };
  const across = new PetPassage(false, rightGate, 36, 0.0625, {
    x: 330,
    y: ground.top,
    facing: 1,
    surface: ground,
  });
  let sawJump = false;
  let sawLanding = false;
  for (let i = 0; i < 500; i++) {
    const { done, frame } = across.advance(32, rightGate);
    if (done) break;
    if (frame.x > ground.right && frame.x < other.left) {
      assert.equal(
        frame.motion,
        "jump",
        "the pet jumps across the unsupported gap",
      );
      sawJump = true;
    }
    if (sawJump && !frame.motion) {
      assert.equal(frame.y, other.top);
      sawLanding = true;
      break;
    }
  }
  assert(sawJump && sawLanding);

  const upper = { ...ground, upper: true, left: 8, top: 25 };
  const fromLogo = new PetPassage(false, leftGate, 36, 0.0625, {
    x: 30,
    y: upper.top,
    facing: -1,
    surface: upper,
  });
  const aligning = fromLogo.advance(32, leftGate, ground).frame;
  assert(aligning.x > 30 && aligning.y === upper.top && !aligning.clip);
  let fell = false;
  let crossed = false;
  for (let i = 0; i < 180; i++) {
    const { done, frame } = fromLogo.advance(32, leftGate, ground);
    if (done) break;
    if (frame.motion === "fall") {
      fell = true;
      assert.equal(
        frame.x,
        ground.left + 18,
        "the animal drops above the lower header rail",
      );
    }
    if (frame.clip) {
      assert(fell, "the animal lands before it reaches the exit");
      assert.equal(frame.y, ground.top);
      crossed = true;
    }
  }
  assert(fell && crossed);

  const otherUpper = { ...other, upper: true, top: 33 };
  const fallback = new PetPassage(false, leftGate, 36, 0.0625, {
    x: 470,
    y: otherUpper.top,
    facing: -1,
    surface: otherUpper,
  });
  assert.equal(fallback.advance(32, leftGate, other).frame.motion, "fall");
  let jumpedAcross = false;
  for (let i = 0; i < 200; i++) {
    const { frame } = fallback.advance(32, leftGate, other);
    if (frame.motion === "jump") {
      assert(
        frame.y < other.top && frame.y > otherUpper.top,
        "the transfer jumps from the lower rail after dropping, not from the upper rim",
      );
      jumpedAcross = true;
      break;
    }
  }
  assert(jumpedAcross);

  const mainRight = { ...leftGate, x: 350, edge: "right" };
  const sidebarLeft = { ...rightGate, x: 370, edge: "left" };
  const available = [leftGate, mainRight, sidebarLeft, rightGate];
  for (const [index, gate] of available.entries()) {
    assert.equal(
      randomPetGate(available, () => (index + 0.5) / 4),
      gate,
    );
  }
  assert.equal(
    randomPetGate([mainRight, rightGate], () => 0),
    mainRight,
  );
  assert.equal(
    randomPetGate([], () => {
      throw new Error("no available gates");
    }),
    undefined,
  );
  assert.equal(closestPetGate(available, "left", { x: 312, y: 90 }), mainRight);
  assert.equal(
    closestPetGate(available, "right", { x: 385, y: 90 }),
    sidebarLeft,
  );
  assert.equal(
    closestPetGate([mainRight, rightGate], "right", { x: 390, y: 90 }),
    rightGate,
  );
  for (const gate of [mainRight, sidebarLeft]) {
    const outward = gate.edge === "left" ? -1 : 1;
    const position = {
      x: gate.x - 18 * outward,
      y: gate.y,
      facing: outward,
      surface: gate.surface,
    };
    const exit = new PetPassage(false, gate, 36, 0.0625, position);
    const { frame } = exit.advance(32, gate);
    assert.equal(frame.clip, gate, "either inner border can be used for exit");
    assert.equal(frame.x, position.x + 2 * outward);
    assert.equal(frame.facing, outward);
  }
}

const moved = [];
const scene = new PetScene(
  (...args) => moved.push(args),
  () => 0,
);
const advance = (scene, ms, area = rails) => {
  for (let i = 0; i < ms; i += 25) scene.advance(Math.min(25, ms - i), area);
};

{
  const [first, second] = pets;
  const home = [
    { ...first, side: "left" },
    { ...second, side: "right" },
  ];
  const adjacent = {
    left: rails.left,
    right: { left: 375, right: 675, top: 90 },
  };
  const entered = [];
  const patrol = new PetScene(
    (id, side) => entered.push([id, side]),
    () => 0,
  );
  patrol.setRoster(home, () => undefined);
  patrol.joinPatrol(first.id, "right", 393, false, 1, adjacent);
  patrol.joinPatrol(second.id, "left", 332, false, -1, adjacent);
  patrol.setRoster([{ ...home[0], side: "right" }, home[1]], () => undefined);
  assert.equal(
    patrol.sideOf(second.id),
    "left",
    "a save for the first animal leaves the second animal on its entry header",
  );
  patrol.setRoster(
    [
      { ...home[0], side: "right" },
      { ...home[1], side: "left" },
    ],
    () => undefined,
  );
  const firstX = patrol.petFrame(first.id, adjacent).x;
  const secondX = patrol.petFrame(second.id, adjacent).x;
  advance(patrol, 650, adjacent);
  assert(patrol.petFrame(first.id, adjacent).x > firstX);
  assert(patrol.petFrame(second.id, adjacent).x < secondX);
  assert.equal(patrol.petFrame(first.id, adjacent).y, adjacent.right.top);
  assert.equal(patrol.petFrame(second.id, adjacent).y, adjacent.left.top);
  assert.deepEqual(entered, [
    [first.id, "right"],
    [second.id, "left"],
  ]);
}

function specialScene(
  type,
  checkpoint,
  random = () => 0,
  color = catalog[type].colors[0],
) {
  const pet = { ...pets[0], type, color };
  const scene = new PetScene(() => {}, random);
  scene.setRoster([pet], () => checkpoint);
  return { scene, pet, frame: (area = rails) => scene.petFrame(pet.id, area) };
}

function advanceToPose(view, pose, area = rails, timeoutMs = 20000) {
  for (
    let ms = 0;
    ms < timeoutMs && view.frame(area).animationPose !== pose;
    ms += 25
  )
    view.scene.advance(25, area);
  assert.equal(view.frame(area).animationPose, pose, view.pet.type);
}

{
  const view = specialScene("cat");
  const { scene, pet, frame } = view;
  advance(scene, 1099);
  assert.equal(frame().animationPose, "idle");
  advance(scene, 1);
  assert.equal(frame().animationPose, "groom");
  const groomingMs = petPoseDuration(pet.type, pet.color, "groom");
  advance(scene, groomingMs - 1);
  assert.equal(frame().animationPose, "groom");
  advance(scene, 1);
  assert.equal(frame().animationPose, "walk");
  for (let elapsed = groomingMs; elapsed < 12000; elapsed += 25) {
    advance(scene, Math.min(25, 12000 - elapsed));
    if (elapsed + 25 < 12000) assert.notEqual(frame().animationPose, "gesture");
  }
  advanceToPose(view, "gesture");
  assert.equal(scene.checkpoints().get(pet.id).action, "sit-idle");
  advanceToPose(view, "yawn", rails, 30000);
  const yawnMs = petPoseDuration(pet.type, pet.color, "yawn");
  const remaining = yawnMs - frame().animationElapsed;
  advance(scene, remaining - 1);
  assert.equal(frame().animationPose, "yawn");
  advance(scene, 2);
  assert.notEqual(frame().animationPose, "yawn");
  advanceToPose(view, "groom");
  assert(scene.jump(pet.id, rails));
  assert.equal(frame().animationPose, "idle");
}

{
  const view = specialScene("cat", undefined, undefined, creativeCatColor);
  advance(view.scene, 1100);
  assert.equal(view.frame().animationPose, "groom");
  advanceToPose(view, "walk");
  advanceToPose(view, "gesture");
  advanceToPose(view, "yawn", rails, 30000);
}

{
  const view = specialScene("chicken", {
    action: "swipe",
    position: 0.3,
    facing: -1,
  });
  const { scene, pet, frame } = view;
  assert.deepEqual(scene.checkpoints().get(pet.id), {
    action: "sit-idle",
    position: 0.3,
    facing: -1,
    upper: undefined,
    friendId: undefined,
  });
  advance(scene, 1100);
  assert.equal(frame().animationPose, "gesture");
  const saved = scene.checkpoints().get(pet.id);
  assert.equal(saved.action, "sit-idle");
  assert.equal(specialScene("chicken", saved).frame().animationPose, "idle");
  assert(scene.jump(pet.id, rails));
  assert.equal(frame().animationPose, "idle");
}

{
  const { scene, frame } = specialScene("bat");
  const start = frame();
  advance(scene, 1350);
  assert.equal(frame().animationPose, "gesture");
  assert.equal(frame().x, start.x);
  assert(Math.abs(frame().y - (start.y - 10)) < 0.001);
  const low = { left: { ...rails.left, ceiling: start.y - start.size - 3 } };
  assert(Math.abs(frame(low).y - (start.y - 3)) < 0.001);
  advance(scene, 251);
  assert.equal(frame().y, start.y);
}

{
  const { scene, pet, frame } = specialScene("crane");
  const minimum = spriteSizes[pet.size] * 2 + 16;
  const narrow = {
    left: { ...rails.left, right: rails.left.left + minimum - 1 },
  };
  advance(scene, 1100, narrow);
  assert.equal(frame(narrow).animationPose, "idle");
  const neighbor = {
    ...pet,
    id: "near-crane",
    type: "bunny",
    color: catalog.bunny.colors[0],
  };
  scene.setRoster([pet, neighbor], () => ({
    action: "sit-idle",
    position: 0.5,
    facing: 1,
  }));
  const enough = { left: { ...narrow.left, right: narrow.left.right + 1 } };
  advance(scene, 25, enough);
  assert.equal(frame(enough).animationPose, "idle");
  scene.setRoster([pet], () => undefined);
  advance(scene, 25, enough);
  assert.equal(frame(enough).animationPose, "gesture");
}

for (const update of [
  "type",
  "color",
  "size",
  "side",
  "rail",
  "upper",
  "follow",
]) {
  const view = specialScene("fox", {
    position: 0.5,
    action: "sit-idle",
    facing: 1,
    upper: update === "upper",
  });
  const { scene, pet, frame } = view;
  const area =
    update === "upper"
      ? { left: { ...rails.left, upper: { ...rails.left, top: 60 } } }
      : rails;
  advance(scene, 1100, area);
  assert.equal(frame(area).animationPose, "gesture");
  const changed = {
    type: { type: "crane", color: catalog.crane.colors[0] },
    color: { color: catalog.fox.colors[1] },
    size: { size: pet.size === "large" ? "small" : "large" },
    side: { side: "right" },
  }[update];
  if (changed) scene.setRoster([{ ...pet, ...changed }], () => undefined);
  else if (update === "follow") {
    const friend = { ...pet, id: "friend" };
    scene.setRoster([pet, friend], () => ({
      action: "run-right",
      position: 0.5,
      facing: 1,
    }));
    advance(scene, 25);
    assert.equal(scene.checkpoints().get(pet.id).friendId, friend.id);
    advance(scene, 25);
    assert.equal(frame().animationPose, "walk_fast");
  } else advance(scene, 25, update === "rail" ? {} : rails);
  assert.notEqual(frame().animationPose, "gesture", update);
}

{
  const area = { left: rails.left };
  const { scene, pet, frame } = specialScene("dog");
  const aim = { startX: frame().x, endX: frame().x };
  assert(scene.throwBall(area, "left", aim));
  advance(scene, 630, area);
  assert.equal(frame(area).pose, "with_ball");
  advance(scene, 1199, area);
  assert.equal(frame(area).pose, "with_ball");
  advance(scene, 1, area);
  assert.equal(frame(area).animationPose, "gesture");
  assert.equal(frame(area).pose, "idle", "the dog releases the ball to bark");
  assert(scene.throwBall(area, "left", aim));
  advance(scene, 25, area);
  assert.equal(
    frame(area).animationPose,
    "run",
    "another throw interrupts barking",
  );
  advance(scene, 605, area);
  assert.equal(frame(area).pose, "with_ball");
  advance(scene, 1200, area);
  assert.notEqual(
    frame(area).animationPose,
    "gesture",
    "the cooldown applies to catches",
  );
  assert.equal(scene.checkpoints().get(pet.id).action, "walk-right");
}

for (const type of ["dog", "parrot"]) {
  const area = { left: rails.left };
  const view = specialScene(type);
  advance(view.scene, 14999, area);
  assert.notEqual(view.frame(area).animationPose, "gesture");
  advanceToPose(view, "gesture", area);
}

{
  const area = { ...rails, right: { ...rails.right, left: 375, right: 675 } };
  const view = specialScene("crow", {
    action: "sit-idle",
    position: 1,
    facing: 1,
  });
  assert(view.scene.jump(view.pet.id, area));
  advanceToPose(view, "land", area);
  assert(view.frame(area).x > area.left.right);
  advance(view.scene, 475, area);
  assert.equal(view.frame(area).animationPose, "land");
  advance(view.scene, 25, area);
  assert.equal(view.frame(area).animationPose, "gesture");
}

{
  const upper = { ...rails.left, top: 45 };
  const area = { left: { ...rails.left, upper } };
  const view = specialScene("falcon");
  advanceToPose(view, "land", area);
  assert.equal(view.frame(area).y, upper.top);
  advance(view.scene, 500, area);
  assert.equal(view.frame(area).animationPose, "gesture");
}

const walker = pets[0];
const button = { key: {}, left: 120, right: 156, top: 47 };
const buttonRails = { ...rails, left: { ...rails.left, buttons: [button] } };
{
  const view = specialScene("owl", {
    action: "walk-right",
    position: 0.2,
    facing: 1,
  });
  advanceToPose(view, "jump", buttonRails);
  advanceToPose(view, "fall", buttonRails);
  advanceToPose(view, "land", buttonRails);
  assert.equal(view.frame(buttonRails).y, rails.left.top);
  advance(view.scene, 500, buttonRails);
  assert.equal(view.frame(buttonRails).animationPose, "gesture");
}
function walkingScene(random = () => 0) {
  const scene = new PetScene(() => {}, random);
  scene.setRoster([walker], () => ({
    position: 0.2,
    action: "walk-right",
    facing: 1,
  }));
  return scene;
}
let decisions = 0;
const bypass = walkingScene(() => {
  decisions++;
  return 0.9;
});
advance(bypass, 500, buttonRails);
assert.equal(bypass.petFrame(walker.id, buttonRails).y, rails.left.top);
assert.equal(
  decisions,
  1,
  "walking past a button samples the jump chance once per encounter",
);

const hopping = walkingScene();
advance(hopping, 275, buttonRails);
assert(
  hopping.petFrame(walker.id, buttonRails).y < rails.left.top,
  "a walking pet jumps when it reaches a button",
);
advance(hopping, 300, buttonRails);
assert.equal(hopping.petFrame(walker.id, buttonRails).y, button.top);
assert.equal(hopping.petFrame(walker.id, buttonRails).x, 138);
assert.equal(
  hopping.petFrame(walker.id, buttonRails).pose,
  "idle",
  "the pet pauses on the button",
);
advance(hopping, 1400, buttonRails);
assert.equal(
  hopping.petFrame(walker.id, buttonRails).y,
  rails.left.top,
  "the pet returns to its normal rail after perching",
);

const neighbor = { key: {}, left: 175, right: 235, top: 50 };
const farther = { key: {}, left: 250, right: 286, top: 48 };
const neighboring = {
  ...rails,
  left: { ...rails.left, buttons: [button, farther, neighbor] },
};
const chaining = walkingScene();
advance(chaining, 1400, neighboring);
assert.equal(
  chaining.petFrame(walker.id, neighboring).x,
  138,
  "the second jump launches from the first button",
);
advance(chaining, 260, neighboring);
const betweenButtons = chaining.petFrame(walker.id, neighboring);
assert(
  betweenButtons.x > 138 &&
    betweenButtons.x < 193 &&
    betweenButtons.y < button.top,
);
advance(chaining, 290, neighboring);
assert.equal(
  chaining.petFrame(walker.id, neighboring).x,
  193,
  "the pet lands on the near edge of the neighboring button",
);
assert.equal(chaining.petFrame(walker.id, neighboring).y, neighbor.top);
advance(chaining, 1400, neighboring);
assert.equal(
  chaining.petFrame(walker.id, neighboring).y,
  rails.left.top,
  "one outing makes at most one extra jump",
);

let perchDecisions = 0;
const occasional = walkingScene(() => (perchDecisions++ === 0 ? 0 : 0.9));
advance(occasional, 1450, neighboring);
assert.equal(occasional.petFrame(walker.id, neighboring).pose, "fall");
assert.equal(
  perchDecisions,
  2,
  "declining a neighboring jump does not resample the chance each frame",
);

const changing = walkingScene();
advance(changing, 575, buttonRails);
const movedButton = { ...button, left: 134, right: 170, top: 50 };
const resized = { ...rails, left: { ...rails.left, buttons: [movedButton] } };
advance(changing, 25, resized);
assert.equal(changing.petFrame(walker.id, resized).x, 152);
assert.equal(changing.petFrame(walker.id, resized).y, movedButton.top);
advance(changing, 25, rails);
assert(
  changing.petFrame(walker.id, rails).y >= movedButton.top &&
    changing.petFrame(walker.id, rails).y < rails.left.top,
);
advance(changing, 525, rails);
assert.equal(
  changing.petFrame(walker.id, rails).y,
  rails.left.top,
  "removing a button triggers a descent from the current position",
);

const switching = walkingScene();
advance(switching, 575, buttonRails);
advance(switching, 25, resized);
const switchedLeft = { key: {}, left: 78, right: 114, top: 48 };
const switchedRight = { key: {}, left: 169, right: 205, top: 48 };
const switched = {
  ...rails,
  left: { ...rails.left, buttons: [switchedLeft, switchedRight] },
};
advance(switching, 25, switched);
assert.equal(
  switching.petFrame(walker.id, switched).x,
  152,
  "a toolbar change takes off from the current perch",
);
advance(switching, 525, switched);
assert.equal(
  switching.petFrame(walker.id, switched).x,
  187,
  "the nearest button is chosen from the pet's current position after the toolbar changes",
);
assert.equal(switching.petFrame(walker.id, switched).y, switchedRight.top);

const interrupted = walkingScene();
advance(interrupted, 1650, neighboring);
const airborne = interrupted.petFrame(walker.id, neighboring);
const removedDestination = {
  ...rails,
  left: { ...rails.left, buttons: [button, farther] },
};
advance(interrupted, 25, removedDestination);
const falling = interrupted.petFrame(walker.id, removedDestination);
assert(
  Math.abs(falling.x - airborne.x) < 3 && falling.y > airborne.y,
  "a vanishing destination starts descent from the current midair point",
);
advance(interrupted, 525, removedDestination);
assert.equal(
  interrupted.petFrame(walker.id, removedDestination).y,
  rails.left.top,
);

const shifting = walkingScene();
advance(shifting, 575, buttonRails);
const shifted = {
  ...rails,
  left: { ...rails.left, buttons: [{ ...button, left: 200, right: 236 }] },
};
advance(shifting, 25, shifted);
const steppingOff = shifting.petFrame(walker.id, shifted);
assert(
  steppingOff.x < 145 &&
    steppingOff.y > button.top &&
    steppingOff.y < rails.left.top,
  "a major relocation starts descent from the old position instead of moving the pet to the new top",
);

const upperEdge = { left: 10, right: 350, top: 34 };
const withUpper = {
  ...rails,
  left: { ...rails.left, buttons: [button], upper: upperEdge },
};
let mixedChoices = 0;
const choosing = walkingScene(() => (mixedChoices++ === 0 ? 0 : 0.31));
const allAreas = {
  ...withUpper,
  left: { ...withUpper.left, buttons: [button, neighbor] },
};
advance(choosing, 1950, allAreas);
assert.equal(
  choosing.petFrame(walker.id, allAreas).x,
  193,
  "a nearby button remains a possible choice when the panel edge is available",
);

let edgeChoices = 0;
const climbing = walkingScene(() => (edgeChoices++ < 2 ? 0 : 0.95));
advance(climbing, 2100, withUpper);
assert.equal(
  climbing.petFrame(walker.id, withUpper).y,
  upperEdge.top,
  "a button can lead to the panel's upper edge",
);
assert.equal(climbing.checkpoints().get(walker.id).upper, true);
advance(climbing, 6000, withUpper);
assert.equal(
  climbing.checkpoints().get(walker.id).upper,
  true,
  "the pet can remain on the edge across multiple movement decisions",
);

const aboveLogo = new PetScene(
  () => {},
  () => 0.95,
);
aboveLogo.setRoster([walker], () => ({
  position: 0.22,
  upper: true,
  action: "walk-left",
  facing: -1,
}));
advance(aboveLogo, 850, withUpper);
const logoFrame = aboveLogo.petFrame(walker.id, withUpper);
assert(
  logoFrame.x < rails.left.left && logoFrame.y === upperEdge.top,
  "the upper edge extends over the logo beyond the toolbar",
);
assert(aboveLogo.jump(walker.id, withUpper));
assert.equal(
  aboveLogo.petFrame(walker.id, withUpper).x,
  logoFrame.x,
  "requesting a transfer does not move the pet from its current position",
);

const overLogo = {
  left: {
    left: 318,
    right: 690,
    top: 90,
    upper: { left: 12, right: 690, top: 8 },
  },
};
for (const chasingBall of [false, true]) {
  const returning = new PetScene(
    () => {},
    () => 0,
  );
  returning.setRoster([walker], () => ({
    position: 0,
    upper: true,
    action: "walk-left",
    facing: -1,
  }));
  const frame = () => returning.petFrame(walker.id, overLogo);
  const start = frame();
  if (chasingBall) assert(returning.throwBall(overLogo, "left"));

  advance(returning, 400, overLogo);
  assert(frame().x > start.x && frame().x < overLogo.left.left);
  assert.equal(
    frame().y,
    start.y,
    "the pet stays on the border while returning",
  );
  assert.equal(frame().pose, "walk");
  assert.equal(frame().facing, 1);

  for (let i = 0; i < 320 && frame().pose !== "fall"; i++) {
    assert.equal(frame().y, start.y, "the pet walks the whole way to the drop");
    advance(returning, 25, overLogo);
  }
  const launch = frame();
  assert.equal(launch.pose, "fall");
  assert.equal(launch.x, overLogo.left.left + launch.size / 2);
  assert.equal(launch.y, start.y);
  advance(returning, 125, overLogo);
  assert(frame().y < launch.y, "the pet hops before dropping");
  advance(returning, 450, overLogo);
  assert.equal(frame().x, launch.x, "the pet lands directly below its jump");
  assert.equal(frame().y, overLogo.left.top);
}

const fromLower = new PetScene(
  () => {},
  () => 0,
);
fromLower.setRoster([walker], () => ({
  position: 0.6,
  action: "sit-idle",
  facing: 1,
}));
const shallowUpper = { ...upperEdge, top: 8 };
const withShallowUpper = {
  ...withUpper,
  left: { ...withUpper.left, buttons: [], upper: shallowUpper },
};
advance(
  fromLower,
  1100 + petPoseDuration(walker.type, walker.color, "groom") + 600,
  withShallowUpper,
);
assert.equal(
  fromLower.checkpoints().get(walker.id).upper,
  true,
  "the pet can choose the upper edge from the lower rail without a button",
);
assert.equal(
  fromLower.petFrame(walker.id, withShallowUpper).y,
  shallowUpper.top,
);

const adjacent = {
  left: { ...rails.left, upper: shallowUpper },
  right: {
    left: 378,
    right: 690,
    top: 90,
    upper: { left: 378, right: 690, top: 6 },
  },
};

function verifyCrossingRoute(scene, pet, area, upper) {
  const goingRight = pet.side === "left";
  const origin = upper ? area[pet.side].upper : area[pet.side];
  const other = area[goingRight ? "right" : "left"];
  const target = upper ? other.upper : other;
  const frame = () => scene.petFrame(pet.id, area);
  const start = frame();
  advance(scene, 400, area);
  assert(goingRight ? frame().x > start.x : frame().x < start.x);
  assert.equal(frame().y, origin.top);
  assert.equal(frame().pose, "walk");

  for (let i = 0; i < 320 && frame().pose !== "run"; i++) {
    assert.equal(frame().y, origin.top, "the approach stays on the border");
    advance(scene, 25, area);
  }
  const launch = frame();
  const inset = launch.size / 2;
  const takeoffX = goingRight ? origin.right - inset : origin.left + inset;
  const landingX = goingRight ? target.left + inset : target.right - inset;
  assert.equal(launch.pose, "run");
  assert.equal(launch.x, takeoffX, "takeoff starts at the inner edge");
  assert.equal(launch.y, origin.top);

  advance(scene, 325, area);
  assert.equal(frame().x, (takeoffX + landingX) / 2);
  assert(frame().y < Math.min(origin.top, target.top), "the pet arcs across");
  advance(scene, 325, area);
  assert.equal(frame().x, landingX, "the pet lands at the opposite inner edge");
  assert.equal(frame().y, target.top);
}

for (const upper of [false, true]) {
  for (const side of ["left", "right"]) {
    const pet = { ...walker, side };
    const crossing = new PetScene(
      () => {},
      () => 0.9,
    );
    crossing.setRoster([pet], () => ({
      position: side === "left" ? 0.22 : 0.78,
      action: "sit-idle",
      facing: 1,
      upper,
    }));
    assert(crossing.jump(pet.id, adjacent));
    verifyCrossingRoute(crossing, pet, adjacent, upper);
  }
}

const pursuing = walkingScene(() => 0.9);
assert(pursuing.throwBall(adjacent, "left", { startX: 150, endX: 560 }));
verifyCrossingRoute(pursuing, walker, adjacent, false);

const following = new PetScene(
  () => {},
  () => 0.9,
);
const leader = { ...pets[1], side: "left" };
following.setRoster([leader, walker], (id) => ({
  position: id === leader.id ? 1 : 0.25,
  action: "sit-idle",
  facing: 1,
  friendId: id === walker.id ? leader.id : undefined,
}));
assert(following.jump(leader.id, adjacent));
verifyCrossingRoute(following, walker, adjacent, false);

for (const upper of [false, true]) {
  const roaming = new PetScene(
    () => {},
    () => 0,
  );
  roaming.setRoster([walker], () => ({
    position: 0.97,
    action: "walk-right",
    facing: 1,
    upper,
  }));
  advance(roaming, 1300, adjacent);
  const frame = roaming.petFrame(walker.id, adjacent);
  assert(
    frame.x > adjacent.right.left,
    "the pet can roam into the right panel",
  );
  assert.equal(frame.y, upper ? adjacent.right.upper.top : adjacent.right.top);
  assert.equal(Boolean(roaming.checkpoints().get(walker.id).upper), upper);
}

const rightWalker = { ...walker, side: "right" };
const returning = new PetScene(
  () => {},
  () => 0,
);
returning.setRoster([rightWalker], () => ({
  position: 0.03,
  action: "walk-left",
  facing: -1,
  upper: true,
}));
advance(returning, 1300, adjacent);
const returned = returning.petFrame(rightWalker.id, adjacent);
assert(returned.x < adjacent.left.right, "the pet can roam back to the left");
assert.equal(returned.y, adjacent.left.upper.top);

const visiting = new PetScene(
  () => {},
  () => 0,
);
const adjacentButton = { key: {}, left: 280, right: 316, top: 47 };
const withAdjacentButton = {
  ...adjacent,
  left: { ...adjacent.left, buttons: [adjacentButton] },
};
visiting.setRoster([walker], () => ({
  position: 0.85,
  action: "walk-right",
  facing: 1,
}));
advance(visiting, 575, withAdjacentButton);
assert.equal(
  visiting.petFrame(walker.id, withAdjacentButton).y,
  adjacentButton.top,
);
const visitorFrame = () => visiting.petFrame(walker.id, withAdjacentButton);
for (let i = 0; i < 65 && visitorFrame().y !== adjacent.left.top; i++) {
  advance(visiting, 25, withAdjacentButton);
}
assert.equal(
  visitorFrame().y,
  adjacent.left.top,
  "a pet on a button reaches the header border before transferring",
);
assert(visitorFrame().x < adjacent.left.right - visitorFrame().size / 2);
advance(visiting, 1050, withAdjacentButton);
const visited = visiting.petFrame(walker.id, withAdjacentButton);
assert(
  visited.x > adjacent.right.left,
  "a nearby perch can lead across the gap",
);
assert.equal(visited.y, adjacent.right.top);

const tight = walkingScene();
const tightRails = {
  right: { ...rails.right, top: 64 },
  left: { ...rails.left, top: 64, buttons: [{ ...button, top: 12 }] },
};
advance(tight, 575, tightRails);
assert.equal(tight.petFrame(walker.id, tightRails).size, spriteSizes.small);
assert.equal(
  tight.petFrame(walker.id, tightRails).y,
  30,
  "the pet uses the top portion of the button when the viewport is tight",
);
assert(tight.jump(walker.id, tightRails));
advance(tight, 1450, tightRails);
assert.equal(
  tight.petFrame(walker.id, tightRails).y,
  tightRails.left.top,
  "a requested transfer goes through the header rail from a button",
);

scene.setRoster(pets, (id) =>
  id === walker.id
    ? {
        position: 1,
        action: "sit-idle",
        facing: 1,
      }
    : undefined,
);
assert.equal(scene.petFrame(pets[0].id, rails).y, rails.left.top);
const pace = new PetScene(
  () => {},
  () => 0,
);
for (const [action, distance] of [
  ["walk-right", 6.25],
  ["run-right", 12.5],
]) {
  const pet = { ...pets[0], id: action };
  pace.setRoster([pet], () => ({ position: 0.3, action, facing: 1 }));
  const start = pace.petFrame(pet.id, rails).x;
  advance(pace, 100);
  assert(Math.abs(pace.petFrame(pet.id, rails).x - start - distance) < 0.01);
}
assert(scene.jump(pets[0].id, rails));
advance(scene, 500);
const inFlight = scene.petFrame(pets[0].id, rails);
assert(
  inFlight.x > rails.left.right &&
    inFlight.x < rails.right.left &&
    inFlight.y < rails.left.top,
);
advance(scene, 600, { ...rails, right: { ...rails.right, left: 1560 } });
assert.equal(
  moved.length,
  0,
  "a cross-rail jump is still in progress after 1.1 seconds",
);
advance(scene, 700, { ...rails, right: { ...rails.right, left: 1560 } });
assert.equal(moved[0][1], "right");
assert(scene.petFrame(pets[0].id, rails).x > rails.right.left);
assert(!scene.jump(pets[0].id, stacked));
assert(scene.jump(pets[0].id, rails));
advance(scene, 150);
advance(scene, 1000, { right: rails.right });
assert.equal(moved.length, 1, "hidden landing rail cancels transfer");
assert.equal(scene.petFrame(pets[0].id, { left: rails.left }), undefined);
assert(
  scene.petFrame(pets[0].id, rails).x > rails.right.left,
  "when the rail returns, so does the pet",
);

const friends = new PetScene(
  () => {},
  () => 0,
);
friends.setRoster(
  pets.map((pet) => ({ ...pet, side: "left" })),
  () => ({ position: 0.3, action: "walk-right", facing: 1 }),
);
advance(friends, 25);
assert.equal(friends.petFrame(pets[0].id, rails).bubble, "♥");
assert.equal(friends.checkpoints().get(pets[0].id).friendId, pets[1].id);
const shot = new PetScene(
  () => {},
  () => 0,
);
shot.setRoster(pets, () => undefined);
assert(shot.throwBall(rails, "left", { startX: 200, endX: 1710 }));
advance(shot, 500);
assert(shot.ballFrame(rails).x > rails.left.right);
let caught = false;
for (let i = 0; i < 210 && !caught; i++) {
  shot.advance(25, rails);
  caught = pets.some(
    ({ id }) => shot.petFrame(id, rails)?.pose === "with_ball",
  );
}
assert(caught, "at least one eligible pet catches the cross-rail throw");
assert.equal(shot.ballFrame(rails), undefined);

{
  const { scene, frame } = specialScene("turtle", {
    position: 0,
    facing: 1,
  });
  const wide = { left: { ...rails.left, right: 1150 } };
  const aim = { startX: 60, endX: 1100 };
  assert(scene.throwBall(wide, "left", aim));
  const launch = scene.ballFrame(wide);
  assert(!scene.throwBall(wide, "left", { startX: 900, endX: 800 }));
  assert.deepEqual(scene.ballFrame(wide), launch);
  advance(scene, 12500, wide);
  assert(scene.hasBall, "a slow animal keeps chasing beyond 12 seconds");
  assert(!scene.throwBall(wide, "left", aim));
  for (let elapsed = 0; scene.hasBall && elapsed < 20000; elapsed += 25)
    scene.advance(25, wide);
  assert(!scene.hasBall);
  assert.equal(frame(wide).pose, "with_ball");
  assert(scene.throwBall(wide, "left", aim), "pickup unlocks a new throw");
  scene.advance(25, {});
  assert(!scene.hasBall, "a removed rail clears the unreachable ball");
}

{
  const { scene } = specialScene("dog");
  const aim = { startX: 150, endX: 250 };
  assert(scene.throwBall(stacked, "right", aim));
  assert(scene.ballFrame(stacked).y < stacked.left.top);
  scene.setRoster([], () => undefined);
  assert(!scene.hasBall);
  assert(!scene.throwBall(stacked, "right", aim));
}

const crowdedRoster = [
  "cat",
  "fox",
  "bunny",
  "squirrel",
  "dog",
  "frog",
  "panda",
].map((type, index) => ({
  ...walker,
  id: "crowded-" + index,
  type,
  color: catalog[type].colors[0],
}));

{
  const overlap = new PetScene(
    () => {},
    () => 0.95,
  );
  const pair = ["cat", "dog"].map((type) => ({
    ...walker,
    id: type,
    type,
    color: catalog[type].colors[0],
    size: "nano",
    side: "left",
  }));
  overlap.setRoster(pair, () => ({
    position: 0.5,
    action: "walk-right",
    facing: 1,
  }));
  const centers = () => pair.map(({ id }) => overlap.petFrame(id, rails).x);
  assert.equal(centers()[0], centers()[1]);
  for (let i = 0; i < 45; i++) {
    const previous = centers();
    overlap.advance(25, rails);
    for (const [index, x] of centers().entries()) {
      assert(
        Math.abs(x - previous[index]) <= 1.563,
        "animals separate at walking speed",
      );
    }
  }
  const [one, other] = centers();
  assert(
    Math.abs(one - other) >= spriteSizes.nano + 4,
    "two same-speed animals walk apart when they start at the exact same position",
  );
}

{
  const transfers = [];
  const distribution = new PetScene(
    (id, side) => transfers.push([id, side]),
    () => 0.95,
  );
  const herd = crowdedRoster
    .slice(0, 4)
    .map((pet) => ({ ...pet, side: "right" }));
  const asymmetric = {
    left: { left: 20, right: 1220, top: 105 },
    right: { left: 1240, right: 1540, top: 105 },
  };
  distribution.setRoster(herd, (id) => ({
    position: (herd.findIndex((pet) => pet.id === id) + 1) / 5,
    action: "stand-right",
    facing: 1,
  }));
  advance(distribution, 16000, asymmetric);
  assert.equal(
    herd.filter(({ id }) => distribution.sideOf(id) === "right").length,
    1,
    "the larger left header receives animals from the crowded right header",
  );
  assert.equal(transfers.length, 3);
  assert(transfers.every(([, side]) => side === "left"));
  advance(distribution, 12000, asymmetric);
  assert.equal(
    herd.filter(({ id }) => distribution.sideOf(id) === "right").length,
    1,
    "the animals spread out without continually switching headers",
  );

  const blocked = [];
  const landing = new PetScene(
    (id, side, checkpoint) => blocked.push([id, side, checkpoint.position]),
    () => 0.95,
  );
  const guard = { ...herd[0], id: "landing-guard", side: "left" };
  landing.setRoster([herd[2], herd[1], guard], (id) => ({
    position: id === guard.id ? 1 : id === herd[2].id ? 0 : 0.75,
    action: "sit-idle",
    facing: -1,
  }));
  advance(landing, 3200, asymmetric);
  assert.equal(
    blocked.length,
    1,
    "an occupied landing point does not block the transfer",
  );
  assert.equal(blocked[0][1], "left");
  assert(
    blocked[0][2] < 0.98,
    "the transferring animal lands in free space farther inside",
  );
}

const fresh = new PetScene(() => {});
fresh.setRoster(crowdedRoster, () => undefined);
assert.equal(
  new Set([...fresh.checkpoints().values()].map(({ position }) => position))
    .size,
  crowdedRoster.length,
  "new pets start in distinct slots even when all seven live on one side",
);

let seed = 17;
const crowded = new PetScene(
  () => {},
  () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  },
);
crowded.setRoster(crowdedRoster, () => ({
  position: 0.5,
  action: "walk-right",
  facing: 1,
}));
const crowdedRails = {
  left: {
    left: 20,
    right: 540,
    top: 105,
    upper: { left: 10, right: 540, top: 39 },
    buttons: [
      { key: {}, left: 140, right: 175, top: 65 },
      { key: {}, left: 195, right: 231, top: 65 },
    ],
  },
  right: { left: 570, right: 870, top: 105 },
};
advance(crowded, 5000, crowdedRails);
const groupPoses = new Set();
let clearFrames = 0;
for (let time = 0; time < 25000; time += 25) {
  crowded.advance(25, crowdedRails);
  const frames = crowdedRoster.map(({ id }) =>
    crowded.petFrame(id, crowdedRails),
  );
  for (const { pose } of frames) groupPoses.add(pose);
  const overlap = frames.some((first, index) =>
    frames
      .slice(index + 1)
      .some(
        (second) =>
          Math.abs(first.y - second.y) < 20 &&
          Math.abs(first.x - second.x) < 26,
      ),
  );
  if (!overlap) clearFrames++;
}
assert(
  clearFrames >= 700,
  "the pets disperse after resuming a crowded position",
);
for (const pose of ["walk", "run", "idle", "lie", "fall"])
  assert(groupPoses.has(pose), "the dispersed group still uses " + pose);

const fetching = new PetScene(
  () => {},
  () => 0.95,
);
fetching.setRoster(crowdedRoster, (id) => ({
  position: (crowdedRoster.findIndex((pet) => pet.id === id) + 1) / 8,
  action: "sit-idle",
  facing: 1,
}));
assert(fetching.throwBall(crowdedRails, "left", { startX: 110, endX: 355 }));
const chasers = () =>
  [...fetching.checkpoints()]
    .filter(([, { action }]) => action === "chase")
    .map(([id]) => id);
advance(fetching, 150, crowdedRails);
assert.equal(chasers().length, 1, "one pet pursues a throw");
const [firstChaser] = chasers();
const beforePause = fetching.checkpoints().get(firstChaser);
const pausedBall = fetching.ballFrame(crowdedRails);
fetching.setPaused(firstChaser, true);
advance(fetching, 300, crowdedRails);
assert.deepEqual(fetching.checkpoints().get(firstChaser), beforePause);
assert.deepEqual(fetching.ballFrame(crowdedRails), pausedBall);
fetching.setPaused(firstChaser, false);
advance(fetching, 75, crowdedRails);
assert.notDeepEqual(fetching.ballFrame(crowdedRails), pausedBall);
fetching.setRoster(
  crowdedRoster.filter(({ id }) => id !== firstChaser),
  () => undefined,
);
advance(fetching, 150, crowdedRails);
assert.equal(
  chasers().length,
  1,
  "another pet takes over when the chaser leaves",
);
assert.notEqual(chasers()[0], firstChaser);

store.saveRanchCheckpoints(pets, friends.checkpoints());
const restore = loader()("pet-store");
assert.equal(
  restore.readRanchCheckpoints(pets).get(pets[0].id).friendId,
  pets[1].id,
);
const movedPets = pets.map((pet, index) =>
  index === 1 ? { ...pet, side: "right" } : pet,
);
store.saveRanchCheckpoints(
  movedPets,
  new Map([
    [
      pets[1].id,
      { position: 0.35, action: "sit-idle", facing: -1, upper: true },
    ],
  ]),
);
assert.equal(
  restore.readRanchCheckpoints(movedPets).get(pets[1].id).upper,
  true,
);
store.saveRanchCheckpoints([], friends.checkpoints());
assert.equal(
  JSON.parse(storage.get("worktime.zoo-ranch.positions.v1"))[pets[0].id],
  undefined,
  "a stale animation snapshot does not save positions for removed pets",
);
const checkpointsKey = "worktime.top-pets.positions.v1";
{
  const oldCats = [
    { ...pets[0], id: "old-cat" },
    {
      ...pets[0],
      id: "old-extra",
      type: "cat-extra",
      side: "right",
      size: "large",
    },
    {
      ...pets[0],
      id: "old-kitten",
      type: "kitten",
      color: "creative-dawn-and-dusk-kittens",
      size: "nano",
    },
  ];
  const catCheckpoints = {
    "old-cat": {
      position: 0.24,
      action: "walk-left",
      facing: -1,
      upper: true,
      friendId: "old-extra",
    },
    "old-extra": {
      position: 0.71,
      action: "run-right",
      facing: 1,
      upper: false,
      friendId: "old-cat",
    },
    "old-kitten": {
      position: 0.46,
      action: "walk-right",
      facing: 1,
      upper: false,
      friendId: "old-cat",
    },
  };
  storage.set(rosterKey, JSON.stringify({ pets: oldCats }));
  storage.set(
    checkpointsKey,
    JSON.stringify(
      Object.fromEntries(
        oldCats.map(({ id, type, side }) => [
          id,
          { ...catCheckpoints[id], type, side },
        ]),
      ),
    ),
  );
  const migratedCats = oldCats.map((pet) => ({
    ...pet,
    type: "cat",
    color: pet.type === "kitten" ? "creative-snowy-night-cat" : pet.color,
  }));
  const firstLoad = loader()("pet-store");
  assert.deepEqual(firstLoad.getTopPets().pets, migratedCats);
  assert.deepEqual(JSON.parse(storage.get(rosterKey)).pets, migratedCats);
  const nextLoad = loader()("pet-store");
  assert.deepEqual(nextLoad.getTopPets().pets, migratedCats);
  for (const { id } of migratedCats)
    assert.deepEqual(
      nextLoad.readRanchCheckpoints(migratedCats).get(id),
      catCheckpoints[id],
    );
  nextLoad.saveRanchCheckpoints(
    migratedCats,
    new Map(Object.entries(catCheckpoints)),
  );
  const savedCheckpoints = JSON.parse(
    storage.get("worktime.zoo-ranch.positions.v1"),
  );
  for (const { id, side } of migratedCats)
    assert.deepEqual(savedCheckpoints[id], {
      ...catCheckpoints[id],
      type: "cat",
      side,
    });
}
const legacy = Array.from({ length: 9 }, (_, index) => ({
  type: "dog",
  size: "large",
  color: "akita",
  id: `old-${index}`,
  side: "right",
  name: `Pet ${index}`,
}));
storage.set(
  rosterKey,
  JSON.stringify({
    enabled: false,
    pointerThrow: true,
    pets: [
      legacy[0],
      { id: "invalid", type: "unknown" },
      { id: "retired", type: "horse" },
      ...legacy,
    ],
  }),
);
storage.set(
  checkpointsKey,
  JSON.stringify({
    "old-0": {
      type: "dog",
      side: "right",
      position: 0.6,
      facing: -1,
      upper: true,
    },
  }),
);
const migration = loader()("pet-store");
const migrated = migration.getTopPets();
assert.deepEqual(
  migrated.pets.map(({ id }) => id),
  legacy.slice(0, 7).map(({ id }) => id),
);
assert(migrated.pets.every((pet) => !Object.hasOwn(pet, "name")));
assert(
  migrated.pets.every(
    (pet) =>
      pet.color === "golden" && pet.side === "right" && pet.size === "large",
  ),
);
assert.equal(migrated.enabled, false);
assert.equal(migrated.pointerThrow, true);
assert.equal(
  migration.readRanchCheckpoints(migrated.pets).get("old-0").position,
  0.6,
);
assert.deepEqual(JSON.parse(storage.get(rosterKey)), migrated);
storage.set(
  rosterKey,
  JSON.stringify({
    pets: [
      { id: "still-cat", type: "cat", color: "orange" },
      { id: "bad-color", type: "cat", color: "toString" },
    ],
  }),
);
const migratedColors = loader()("pet-store").getTopPets().pets;
assert.equal(migratedColors[0].color, "orange-tabby");
assert.equal(migratedColors[1].color, catalog.cat.colors[0]);
assert.equal(JSON.parse(storage.get(rosterKey)).pets[0].color, "orange-tabby");
storage.set(
  rosterKey,
  JSON.stringify({ pets: [{ id: "retired", type: "snake" }] }),
);
assert.deepEqual(loader()("pet-store").getTopPets().pets, []);

if (published) {
  const workspace = path.join(root, "_site/workspace");
  const manifest = JSON.parse(
    fs.readFileSync(path.join(workspace, ".vite/manifest.json"), "utf8"),
  );
  function bundleFrom(entry) {
    const files = new Set();
    function visit(id) {
      const chunk = manifest[id];
      if (files.has(chunk.file)) return;
      files.add(chunk.file);
      for (const dependency of chunk.imports ?? []) visit(dependency);
    }
    visit(entry);
    return [...files]
      .map((file) => fs.readFileSync(path.join(workspace, file), "utf8"))
      .join("\n");
  }
  const startup = bundleFrom("src/workspace-entry.ts");
  const overlay = "src/workspace/top-pets/TopPets.tsx";
  assert(manifest[overlay].isDynamicEntry);
  assert(
    !startup.includes("top-pets-layer") && !startup.includes("planPatrol"),
  );
  const ranch = "src/workspace/top-pets/RanchOverlay.tsx";
  assert(manifest[ranch].isDynamicEntry);
  assert.doesNotMatch(startup, /worktime-zoo-ranch/);
  assert.match(bundleFrom(ranch), /worktime-zoo-ranch/);
  assert.doesNotMatch(bundleFrom(ranch), /top-pets-layer/);
  const bundle = startup + "\n" + bundleFrom(overlay);
  assert.match(bundle, /top-pets-layer/);
  assert.match(bundle, /planPatrol/);
  assert.match(bundle, /assignBallChaser/);
  assert.match(bundle, /advanceSpecial/);
  assert.match(bundle, /surfaceOf\(/);
  assert.match(bundle, /joinPatrol\(/);
  assert.match(bundle, /spacingGoals\(/);
  assert.match(bundle, /balancePatrol\(/);
  assert.match(bundle, /exitPriority/);
  assert.match(bundle, /inset\(0 \$\{[^}]+\} 0 \$\{[^}]+\}\)/);
  assert.match(bundle, /inset\(-100% -100% -100% \$\{[^}]+\}px\)/);
  assert.match(bundle, /workspace-column-divider/);
  for (const clip of [
    "groom",
    "yawn",
    "fly-idle",
    "peck",
    "dance",
    "bark",
    "caw",
  ])
    assert(
      bundle.includes(JSON.stringify(clip)),
      `Published special clip ${clip}`,
    );
  assert.match(bundle, /querySelector\(["']\.workspace-header-divider["']\)/);
  assert.match(bundle, /querySelector\(["']#sidebarHeader["']\)/);
  assert.match(bundle, /querySelector\(["']\.work-main["']\)/);
  assert.match(
    bundle,
    /querySelectorAll\(["']button:not\(#monthTitle\), \.toolbar-segmented["']\)/,
  );
  assert.doesNotMatch(bundle, /top-pets-present/);
  assert.match(bundle, /worktime\.top-pets\.v1/);
  assert.doesNotMatch(
    bundle,
    /openZooRanchSettings|topPetSettingsTitle|toggleTopPets/,
  );
  assert.match(bundle, /worktime-zoo-ranch/);
  assert.match(bundle, /zoo-ranch-coin/);
  const dropHover = bundle.match(
    /className:["']zoo-ranch-coin["'][^\n]*?onPointerEnter:([^\n]*?),onClick:/,
  )?.[1];
  assert(dropHover, "the published bundle attaches a drop hover handler");
  assert.match(dropHover, /\bpointerType\b/);
  assert.match(dropHover, /["']mouse["']/);
  assert.doesNotMatch(
    bundle,
    /toggleTopPetPointerThrow|Throw with the pointer/,
  );
  for (const label of [
    "橘虎斑",
    "鹦鹉",
    "鸚鵡",
    "茶トラ",
    "주황 줄무늬",
    "镜湖青猫",
  ])
    assert(bundle.includes(label), `Published pet catalog contains ${label}`);
  const html = fs.readFileSync(path.join(root, "_site/index.html"), "utf8");
  assert.match(html, /id="icon-show"/);
  const sprite = bundle.match(
    /className:["']top-pet-sprite["'][\s\S]*?className:["']top-pet-bubble["']/,
  )?.[0];
  assert(sprite, "the published bundle renders the pet sprite");
  assert.doesNotMatch(
    sprite,
    /onPointerEnter|onPointerDown|onContextMenu|\.greet\(/,
  );
  const styles = readWorkspaceCss(workspace);
  assertOverlayStyles(styles);
  assertSpriteStyles(styles);
  assert.doesNotMatch(styles, /top-pets-present/);
  assert.match(styles, /\.zoo-ranch-coin\s*\{[^}]*pointer-events:\s*auto/);
  assert.match(styles, /\.zoo-ranch-pickup\{[^}]*pointer-events:none/);
  assert.match(
    styles,
    /\.zoo-ranch-pickup:{1,2}before\{[^}]*zoo-ranch-pickup-flash/,
  );
  const pickupCountStyles = styles.match(
    /\.zoo-ranch-pickup-count\{([^}]+)\}/,
  )?.[1];
  assert(pickupCountStyles, "the published bundle styles the pickup count");
  assert.match(pickupCountStyles, /top:max\(-10px,/);
  assert.match(pickupCountStyles, /left:min\(8px,/);
  assert.doesNotMatch(pickupCountStyles, /(?:^|;)background(?:-color)?:/);
  assert.match(
    pickupCountStyles,
    /-webkit-text-stroke:1px var\(--ranch-pickup-outline\)/,
  );
  assert.match(pickupCountStyles, /animation:zoo-ranch-pickup-rise/);
  assert(fs.existsSync(path.join(root, "_site/licenses/vscode-pets.txt")));
  assert(!fs.existsSync(path.join(root, "_site/assets/vendor/top-pets")));
  assert.doesNotMatch(bundle, /assets\/vendor\/top-pets\//);
  const scope = { self: {} };
  require("node:vm").runInNewContext(
    fs.readFileSync(path.join(assetsRoot, "offline-shell.js"), "utf8"),
    scope,
  );
  const coreSprites = scope.self.WORKTIME_SHELL.assets.filter((url) =>
    url.startsWith("assets/images/top-pets"),
  );
  assert.equal(
    coreSprites.length,
    0,
    "top pet media is prepared outside the core shell",
  );
  assert(!fs.existsSync(path.join(assetsRoot, "assets/images/top-pets")));
  assert(bundle.includes(sprites.pack.file));
}

async function verifyControls() {
  const { JSDOM } = require("jsdom");
  const { act, createElement } = require("react");
  const dom =
    new JSDOM(`<section id="settingsPane"><div id="mount"></div></section><div id="workspace">
    <section class="work-main"><header class="sidebar-brand"></header>
    <header class="workspace-header"><span class="workspace-header-divider"></span>
    <div class="workspace-header-controls"><button>Next month</button><button hidden>Hidden</button>
    <button id="monthTitle">2026 / 12</button>
    <div class="toolbar-segmented workspace-views">Work views</div>
    <div id="yearViewToggle" hidden><div class="toolbar-segmented">Heatmap and year calendar</div></div>
    </div></header><span class="workspace-column-divider"></span></section>
    <aside class="editor"><header id="sidebarHeader"><div data-sidebar-heading><h2>Current date</h2>
    <button id="rightTitleButton">Title action</button></div></header></aside>
    </div>`);
  const { window } = dom;
  const { document } = window;
  window.innerWidth = 1920;
  window.innerHeight = 720;
  Object.defineProperties(document.documentElement, {
    clientWidth: { value: 1280 },
    clientHeight: { value: 720 },
  });
  const resizeObservers = new Set();
  class Observer {
    elements = new Set();
    constructor(callback) {
      this.callback = callback;
      resizeObservers.add(this);
    }
    observe(element) {
      this.elements.add(element);
    }
    disconnect() {
      resizeObservers.delete(this);
    }
  }
  let queued;
  const sampledOpacity = new WeakMap();
  const getComputedStyle = window.getComputedStyle.bind(window);
  window.getComputedStyle = (element) => {
    const style = getComputedStyle(element);
    if (
      sampledOpacity.has(element) &&
      element.style.transition.startsWith("opacity ")
    )
      style.opacity = String(sampledOpacity.get(element));
    return style;
  };
  let ranchOpened = 0;
  let development = false;
  let delayImages = true;
  const images = new Map();
  const drawn = new WeakMap();
  window.Image = class extends window.EventTarget {
    complete = false;
    naturalWidth = 0;

    set src(url) {
      this.url = url;
      images.set(url, this);
      if (!delayImages) this.finishLoading();
    }

    finishLoading() {
      this.complete = true;
      this.naturalWidth = 1;
      this.dispatchEvent(new window.Event("load"));
    }
  };
  window.HTMLCanvasElement.prototype.getContext = function () {
    return {
      clearRect() {},
      drawImage: (image, x, y) => drawn.set(this, { url: image.url, x, y }),
    };
  };
  Object.assign(globalThis, {
    window,
    document,
    Node: window.Node,
    Element: window.Element,
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
    MutationObserver: window.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: (callback) => {
      queued = callback;
      return 1;
    },
    cancelAnimationFrame: () => {
      queued = undefined;
    },
    WorkTimeApp: {
      isDevelopmentEnabled: () => development,
      ui: {
        openZooRanch: () => {
          ranchOpened++;
        },
      },
      i18n: { t: (key) => key },
      services: { assets: { url: (file) => file } },
    },
  });
  const { createRoot } = require("react-dom/client");
  const workspace = document.getElementById("workspace");
  let geometryReads = 0;
  function setBox(element, { left, right, top, bottom = top + 60 }) {
    const rect = {
      left,
      right,
      top,
      bottom,
      width: right - left,
      height: bottom - top,
    };
    element.getClientRects = () => {
      geometryReads++;
      return [rect];
    };
    element.getBoundingClientRect = () => {
      geometryReads++;
      return rect;
    };
    for (const observer of resizeObservers) {
      if (observer.elements.has(element))
        observer.callback([{ target: element }]);
    }
  }
  const left = workspace.querySelector(".workspace-header");
  const panel = workspace.querySelector(".work-main");
  const divider = left.querySelector(".workspace-header-divider");
  const columnDivider = workspace.querySelector(".workspace-column-divider");
  const controls = left.querySelector(".workspace-header-controls");
  const realButton = controls.querySelector("button");
  const hiddenButton = controls.querySelector("button[hidden]");
  const monthTitle = controls.querySelector("#monthTitle");
  const segmented = controls.querySelector(".workspace-views");
  const yearSwitch = controls.querySelector("#yearViewToggle");
  const yearModes = yearSwitch.querySelector(".toolbar-segmented");
  const right = workspace.querySelector("#sidebarHeader");
  const rightPanel = right.closest(".editor");
  const title = right.querySelector("h2");
  const rightTitleButton = right.querySelector("#rightTitleButton");
  const leftHeader = { ...rails.left, top: 20, bottom: 88 };
  const leftPanelBox = { left: 8, right: 350, top: 18, bottom: 470 };
  const rightHeader = { ...rails.right, top: 20, bottom: 89 };
  const leftControls = { ...leftHeader, top: 36, bottom: 72 };
  const rightTitle = { ...rightHeader, top: 38, bottom: 68 };
  const rightPanelBox = { ...rightHeader, top: 18, bottom: 470 };
  const leftBorder = { left: 72, right: 74, top: 18, bottom: 470 };
  setBox(left, leftHeader);
  setBox(panel, leftPanelBox);
  setBox(columnDivider, leftBorder);
  setBox(divider, { ...leftHeader, top: 88, bottom: 89 });
  setBox(controls, leftControls);
  setBox(right, rightHeader);
  setBox(rightPanel, rightPanelBox);
  setBox(title, rightTitle);
  setBox(rightTitleButton, { ...rightTitle, left: 1570, right: 1750 });
  setBox(realButton, { left: 235, right: 266, top: 36, bottom: 72 });
  setBox(hiddenButton, { left: 275, right: 300, top: 36, bottom: 72 });
  setBox(monthTitle, { left: 100, right: 218, top: 36, bottom: 72 });
  setBox(segmented, { left: 270, right: 330, top: 36, bottom: 72 });
  setBox(yearModes, { left: 217, right: 330, top: 36, bottom: 72 });

  storage.clear();
  let ranchSnapshot = { failed: false };
  const pickedCoins = [];
  let pickedAmethyst;
  let completePickup;
  const widgets = loader({
    "../../ApplicationTheme": { useLanguage: () => "en" },
    "./ranch-store": {
      getRanch: () => ranchSnapshot,
      useRanch: () => ranchSnapshot,
      runRanch: async (command) => {
        if (command.kind === "pickupCrown") {
          pickedAmethyst = command.id;
          ranchSnapshot.save.crowns = [];
          return "ok";
        }
        if (command.kind !== "pickup") return "unchanged";
        if (command.id === 44)
          await new Promise((resolve) => {
            completePickup = resolve;
          });
        pickedCoins.push(command.id);
        ranchSnapshot.save.coins = ranchSnapshot.save.coins.filter(
          ({ id }) => id !== command.id,
        );
        return "ok";
      },
    },
  });
  const TopPets = widgets("TopPets").default;
  const passages = widgets("pet-passage");
  const pickEntry = passages.randomPetGate;
  const draws = [0, 0.99];
  passages.randomPetGate = (gates) =>
    pickEntry(gates, () => draws.shift() ?? 0);
  const sceneClass = widgets("pet-scene").PetScene;
  const originalAdvance = sceneClass.prototype.advance;
  let measured;
  let liveScene;
  sceneClass.prototype.advance = function (delta, rails) {
    measured = rails;
    liveScene = this;
    return originalAdvance.call(this, delta, rails);
  };
  const rootView = createRoot(document.getElementById("mount"));
  const widgetStore = widgets("pet-store");
  const sprite = () => document.querySelector(".top-pet-sprite");
  const leftPet = () => document.querySelector('[data-pet-type="cat"]');
  const fox = () => document.querySelector('[data-pet-type="fox"]');
  const positionOf = (pet) => [pet.style.left, pet.style.top];
  const topOf = (pet) => parseFloat(positionOf(pet)[1]);
  const leftOf = (pet) => parseFloat(positionOf(pet)[0]);
  const sizeOf = (pet) =>
    parseFloat(pet.style.getPropertyValue("--top-pet-size"));
  const assertClip = (pet, side, edge) => {
    assert(!pet.hidden && pet.hasAttribute("inert"));
    const [, amount] =
      pet.style.clipPath.match(
        side === "left"
          ? /^inset\(0 0 0 ([\d.]+)px\)$/
          : /^inset\(0 ([\d.]+)px 0 0\)$/,
      ) ?? [];
    const inset = Number(amount);
    assert(
      inset > 0 && inset < sizeOf(pet),
      "the border reveals part of the sprite",
    );
    assert.equal(
      side === "left" ? leftOf(pet) + inset : leftOf(pet) + sizeOf(pet) - inset,
      edge,
    );
    return sizeOf(pet) - inset;
  };
  let frameTime = 0;
  const frames = (count = 1, step = 60) => {
    for (let i = 0; i < count && queued; i++) {
      const callback = queued;
      queued = undefined;
      frameTime = Math.max(frameTime, performance.now() + 50) + step;
      callback(frameTime);
    }
  };
  const waitForPatrol = async () => {
    const entering = () => document.querySelector(".top-pet-sprite[inert]");
    await act(() => {
      for (let i = 0; i < 1200 && entering(); i++) frames();
    });
    assert(
      !entering(),
      "the animals reach their patrol positions at walking pace",
    );
  };
  const waitForExit = async (exits) => {
    const pending = exits.map(([pet, side, edge, crossesGap]) => ({
      pet,
      side,
      edge,
      crossesGap,
      width: sizeOf(pet),
      x: leftOf(pet),
      y: topOf(pet),
      step: widgets("pet-scene").petWalkSpeed(pet.dataset.petType) * 32,
    }));
    await act(() => {
      for (let i = 0; i < 1200 && pending.length; i++) {
        frames();
        for (let j = pending.length - 1; j >= 0; j--) {
          const exit = pending[j];
          const { pet, side, edge, step } = exit;
          if (pet.hidden) {
            assert(
              exit.width > 0 && exit.width <= step + 0.001,
              "the last visible part walks through the border before the sprite hides",
            );
            pending.splice(j, 1);
            continue;
          }
          const x = leftOf(pet);
          const y = topOf(pet);
          if (!exit.crossesGap) {
            assert.equal(
              y,
              exit.y,
              "the animal stays on the same edge while walking out",
            );
            assert(
              Math.abs(x - exit.x) <= step + 1,
              "the approach uses normal walking pace",
            );
          }
          if (pet.style.clipPath) {
            const width = assertClip(pet, side, edge);
            if (exit.width < sizeOf(pet)) {
              assert(
                Math.abs(exit.width - width - step) < 0.001,
                "the sprite keeps its walking pace while crossing the border",
              );
            }
            exit.width = width;
          }
          exit.x = x;
          exit.y = y;
        }
      }
    });
    assert.equal(pending.length, 0, "the animals finish walking out");
  };
  const menu = () => document.querySelector("[role=menu]");
  const overlay = () => document.querySelector(".top-pets-layer");
  const setExpanded = (expanded) =>
    act(async () => {
      workspace.classList.toggle("is-game-expanded", expanded);
      workspace.dispatchEvent(
        new window.Event("worktime:workspaceexpansionchange"),
      );
    });
  const fading = () =>
    Array.from(overlay()?.children ?? []).filter((item) =>
      item.style.transition.startsWith("opacity "),
    );
  const endFade = (item, propertyName = "opacity") =>
    item.dispatchEvent(
      Object.assign(new window.Event("transitionend", { bubbles: true }), {
        propertyName,
      }),
    );
  const finishFades = () =>
    act(async () => {
      for (const item of fading()) endFade(item);
    });
  const assertFades = (elements, from, to) => {
    assert.deepEqual(fading(), elements);
    for (const item of elements) {
      assert.equal(item.style.opacity, String(to));
      assert.equal(
        item.style.transition,
        `opacity ${Math.round(240 * Math.abs(to - from))}ms cubic-bezier(0.3, 0.1, 0.35, 1)`,
      );
    }
  };
  const startStagedFade = async (elements) => {
    for (let frame = 0; frame < 2; frame++) {
      assert(
        elements.every(
          (item) =>
            !item.hidden &&
            item.style.opacity === "0" &&
            item.style.transition === "none",
        ),
        "the mounted items stay transparent through their first paint",
      );
      assert(queued, "a frame is scheduled to start the shared fade");
      await act(() => frames());
    }
    assertFades(elements, 0, 1);
    assert.equal(queued, undefined, "patrol stays paused throughout the fade");
  };
  const pointer = (type, pointerType, options) =>
    Object.assign(new window.MouseEvent(type, { bubbles: true, ...options }), {
      isPrimary: true,
      pointerId: 1,
      pointerType,
    });
  const key = (node, key, shiftKey = false) =>
    node.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key,
        shiftKey,
        bubbles: true,
        cancelable: true,
      }),
    );
  try {
    const workspaceRef = { current: workspace };
    const renderPets = () =>
      rootView.render(createElement(TopPets, { workspace: workspaceRef }));
    await act(renderPets);
    assert.equal(sprite(), null, "a new standard page has no default top pets");
    const { initialRanch, applyRanchAction } = widgets("ranch-rules");
    const save = initialRanch(widgetStore.getTopPets());
    ranchSnapshot = { failed: false, outside: [], save };
    await act(renderPets);
    assert.equal(sprite(), null, "the two starter animals stay in the ranch");
    for (const { id } of save.animals)
      assert.equal(applyRanchAction(save, { kind: "send", id }), "ok");
    const pets = save.animals.filter(({ outside }) => outside);
    ranchSnapshot = { ...ranchSnapshot, outside: pets };
    await act(renderPets);
    await act(() => queued(performance.now() + 20));
    assert.deepEqual(
      measured.left.upper,
      { left: 11, right: 347, top: 18 },
      "the upper rail uses the whole panel, including the logo area",
    );
    assert.deepEqual(
      measured.left.buttons.map(({ key }) => key),
      [realButton, segmented],
      "the month and year control is excluded from the perches",
    );
    assert.deepEqual(
      measured.right.upper,
      { left: 1523, right: 1817, top: 18 },
      "the right panel has an upper rail independent of its title",
    );
    assert.equal(
      measured.right.buttons.length,
      0,
      "the right title is excluded even when it contains a button",
    );
    segmented.style.visibility = "hidden";
    yearSwitch.hidden = false;
    await act(async () => {
      await Promise.resolve();
      queued(performance.now() + 21);
    });
    assert.deepEqual(
      measured.left.buttons.map(({ key }) => key),
      [realButton, yearModes],
      "switching to the yearly toolbar replaces its invisible controls with the heatmap and calendar switch",
    );
    yearSwitch.hidden = true;
    segmented.style.visibility = "";
    assert(
      leftPet().hidden && fox().hidden,
      "both pets wait for their atlases",
    );
    const [firstImage, ...otherImages] = images.values();
    assert(otherImages.length, "both atlases are requested in parallel");
    firstImage.finishLoading();
    await act(() => frames());
    assert(
      leftPet().hidden && fox().hidden,
      "the group waits for the remaining atlas",
    );
    delayImages = false;
    for (const image of otherImages) image.finishLoading();
    await act(() => frames());
    assert(
      leftPet().hidden && fox().hidden,
      "the first entry frame is covered by the border",
    );
    await act(() => frames());
    assertClip(leftPet(), "left", 73);
    assertClip(fox(), "right", rightPanelBox.right);
    assert.equal(leftOf(leftPet()) + sizeOf(leftPet()) - 73, 2);
    assert(Math.abs(rightPanelBox.right - leftOf(fox()) - 8 / 3) < 0.001);
    const leftWalk = leftOf(leftPet());
    const rightWalk = leftOf(fox());
    await act(() => frames(1, 16));
    assert.equal(leftOf(leftPet()) - leftWalk, 1);
    assert(Math.abs(rightWalk - leftOf(fox()) - 4 / 3) < 0.001);
    await waitForPatrol();
    assert(!sprite().hidden);
    await act(() => frames());
    const readsAtRest = geometryReads;
    await act(() => frames(6));
    assert.equal(
      geometryReads,
      readsAtRest,
      "Patrol frames reuse stable header geometry",
    );
    title.style.opacity = "0.5";
    await act(async () => {
      await Promise.resolve();
      frames();
    });
    assert.equal(
      geometryReads,
      readsAtRest,
      "Sidebar title motion leaves pet geometry cached",
    );
    title.style.opacity = "";
    assert.equal(
      document.querySelectorAll(".top-pet-sprite:not([hidden])").length,
      2,
    );
    assert.equal(
      document.getElementById("mount").childElementCount,
      0,
      "the overlay has no in-flow host",
    );
    const rightPet = document.querySelector('[data-pet-type="fox"]');
    assert.equal(
      topOf(sprite()) + sizeOf(sprite()),
      89,
      "the left pet stands on the rendered toolbar divider",
    );
    assert.equal(
      topOf(rightPet) + sizeOf(rightPet),
      89,
      "the right pet stands on the header's bottom border",
    );
    assert.equal(sizeOf(sprite()), 36, "the default small size is 36 pixels");
    assert.equal(sizeOf(rightPet), 36);
    assert.equal(sprite().style.transform, "");
    assert.equal(rightPet.style.transform, "");
    const movedPanelLeft = leftOf(leftPet()) + 20;
    setBox(panel, { ...leftPanelBox, left: movedPanelLeft });
    await act(() => frames());
    assert(leftOf(leftPet()) < movedPanelLeft, "the frame keeps its route");
    assert.equal(
      leftPet().style.clipPath,
      `inset(-100% -100% -100% ${movedPanelLeft - leftOf(leftPet())}px)`,
      "only the portion to the left of the moving main panel is clipped",
    );
    assert.equal(topOf(leftPet()) + sizeOf(leftPet()), 89);
    setBox(panel, leftPanelBox);
    await act(() => frames());
    assert.equal(leftPet().style.clipPath, "");
    assert(
      topOf(sprite()) < leftControls.bottom,
      "the sprite can overlap toolbar controls",
    );
    assert(
      topOf(rightPet) < rightTitle.bottom,
      "the sprite can overlap the right title",
    );

    setBox(controls, { ...leftControls, bottom: 83 });
    await act(() => queued(performance.now() + 25));
    assert(!sprite().hidden, "a full toolbar does not hide the pet");
    assert.equal(
      sizeOf(sprite()),
      36,
      "the toolbar's content does not shrink the sprite",
    );

    setBox(controls, leftControls);
    const stackedHeader = { ...rails.left, top: 172, bottom: 240 };
    setBox(right, stackedHeader);
    setBox(rightPanel, { ...stackedHeader, top: 170, bottom: 640 });
    setBox(title, { ...stackedHeader, top: 190, bottom: 220 });
    await act(() => queued(performance.now() + 30));
    assert(!rightPet.hidden);
    assert.equal(
      topOf(rightPet) + sizeOf(rightPet),
      240,
      "stacked layouts use the second header's own divider",
    );
    setBox(right, rightHeader);
    setBox(rightPanel, rightPanelBox);
    setBox(title, rightTitle);
    await act(() => queued(performance.now() + 40));
    assert(!rightPet.hidden, "the pet reappears when there is room again");
    await act(() => sprite().dispatchEvent(pointer("pointerover", "mouse")));
    await act(() => queued(performance.now()));
    const bubble = () => sprite().querySelector(".top-pet-bubble").textContent;
    assert.equal(bubble(), "", "mouse hover does not trigger a greeting");
    for (const pointerType of ["mouse", "touch"]) {
      await act(() => {
        sprite().dispatchEvent(pointer("pointerdown", pointerType));
        sprite().dispatchEvent(pointer("pointerup", pointerType));
        sprite().dispatchEvent(
          new window.MouseEvent("click", { bubbles: true, detail: 1 }),
        );
        queued(performance.now());
      });
      assert.equal(
        bubble(),
        "",
        `${pointerType} clicks do not trigger a greeting`,
      );
      assert(!menu(), `${pointerType} clicks do not open the pet menu`);
    }
    await act(() =>
      sprite().dispatchEvent(
        new window.MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          button: 2,
        }),
      ),
    );
    assert(!menu(), "a right click does not open the pet menu");
    await act(() => key(sprite(), "F10", true));
    assert.equal(menu().querySelectorAll("button").length, 2);
    assert.equal(document.activeElement.textContent, "Jump to the other side");
    await act(() => key(menu(), "ArrowDown"));
    assert.equal(document.activeElement, menu().querySelectorAll("button")[1]);
    await act(() => key(menu(), "Escape"));
    assert(!menu());
    assert.equal(document.activeElement, sprite());

    await act(() => key(sprite(), "F10", true));
    const layer = overlay();
    const originalPets = [sprite(), rightPet];
    const positions = originalPets.map(positionOf);
    const canvases = originalPets.map((pet) => pet.querySelector("canvas"));
    const checkpoints = liveScene.checkpoints();
    await setExpanded(true);
    assertFades(originalPets, 1, 0);
    assert(!menu(), "workspace expansion closes the pet menu");
    assert(layer.hasAttribute("inert"));
    assert.deepEqual(originalPets.map(positionOf), positions);
    assert.equal(
      queued,
      undefined,
      "patrol frames stop as soon as fade-out begins",
    );
    await act(() => key(sprite(), "F10", true));
    assert(!menu(), "the pets remain inactive while the workspace is expanded");
    for (const pet of originalPets) sampledOpacity.set(pet, 0.4);
    await setExpanded(false);
    assertFades(originalPets, 0.4, 1);
    assert.equal(
      overlay(),
      layer,
      "an interrupted exit keeps the original canvas nodes",
    );
    assert(
      layer.hasAttribute("inert"),
      "controls stay dormant through fade-in",
    );
    assert.deepEqual(originalPets.map(positionOf), positions);
    for (const pet of originalPets) sampledOpacity.set(pet, 0.7);

    await setExpanded(true);
    assertFades(originalPets, 0.7, 0);
    assert(
      layer.isConnected,
      "stale fade completions leave the current exit mounted",
    );
    await finishFades();
    assert.equal(overlay(), null);
    assert(
      canvases.every((canvas) => !canvas.isConnected),
      "fade-out unmounts the canvases",
    );
    assert.equal(
      queued,
      undefined,
      "the expanded workspace has no pet frame pending",
    );
    assert.deepEqual(liveScene.checkpoints(), checkpoints);

    await setExpanded(false);
    const returnedPets = [sprite(), fox()];
    assert.deepEqual(returnedPets.map(positionOf), positions);
    assert(returnedPets.every((pet) => !pet.hidden && !pet.style.clipPath));
    await startStagedFade(returnedPets);
    await act(async () => {
      endFade(returnedPets[0].firstElementChild);
      endFade(returnedPets[0]);
      endFade(returnedPets[1], "transform");
    });
    assert(
      overlay().hasAttribute("inert"),
      "only the last item's opacity transition unlocks the overlay",
    );
    await finishFades();
    assert(!overlay().hasAttribute("inert"));
    assert(
      returnedPets.every((pet) => !pet.style.opacity && !pet.style.transition),
    );
    assert(queued, "patrol frames resume after fade-in");
    await act(() => key(sprite(), "F10", true));
    assert(menu(), "pet controls resume when the workspace returns");
    await act(() => key(menu(), "Escape"));

    setBox(right, stackedHeader);
    setBox(rightPanel, { ...stackedHeader, top: 170, bottom: 640 });
    setBox(title, { ...stackedHeader, top: 190, bottom: 220 });
    await act(() => queued(performance.now() + 40));
    setBox(sprite(), { left: 100, right: 136, top: 40, bottom: 76 });
    const petCenter = { clientX: 118, clientY: 58 };
    const overlapButton = monthTitle;
    let overlapClicks = 0;
    overlapButton.addEventListener("click", () => overlapClicks++);
    for (const kind of ["mouse", "touch"]) {
      await act(async () => {
        overlapButton.dispatchEvent(pointer("pointerdown", kind, petCenter));
        if (kind === "touch")
          await new Promise((resolve) => window.setTimeout(resolve, 500));
        overlapButton.dispatchEvent(pointer("pointerup", kind, petCenter));
        overlapButton.click();
      });
      assert(!menu(), "the button under a pet keeps the gesture");
    }
    assert.equal(overlapClicks, 2);
    await act(async () => {
      left.dispatchEvent(pointer("pointerdown", "touch", petCenter));
      await new Promise((resolve) => window.setTimeout(resolve, 500));
      left.dispatchEvent(pointer("pointerup", "touch", petCenter));
    });
    assert(menu(), "a touch long press still opens the pet menu");
    const [jumpButton, manageButton] = menu().querySelectorAll("button");
    assert(jumpButton.disabled);
    assert.equal(document.activeElement, manageButton);
    await act(() => manageButton.click());
    assert.equal(ranchOpened, 1);

    await act(() => rootView.render(null));
    widgetStore.saveRanchCheckpoints(
      pets,
      new Map(
        pets.map(({ id, side }) => [
          id,
          {
            position: 0.5,
            facing: side === "left" ? 1 : -1,
            action: "sit-idle",
            upper: true,
          },
        ]),
      ),
    );
    setBox(panel, { left: 8, right: 350, top: 7, bottom: 470 });
    setBox(columnDivider, { ...leftBorder, right: leftBorder.left });
    setBox(right, rightHeader);
    setBox(rightPanel, { ...rightPanelBox, top: 9 });
    setBox(title, rightTitle);
    draws.push(0, 0.99);
    await act(() =>
      rootView.render(
        createElement(TopPets, {
          workspace: { current: workspace },
        }),
      ),
    );
    await act(() => frames(2));
    assertClip(sprite(), "left", 8);
    assertClip(fox(), "right", rightPanelBox.right);
    assert.equal(
      topOf(sprite()) + sizeOf(sprite()),
      89,
      "a saved upper rail position still enters at the header's lower border",
    );
    await waitForPatrol();
    setBox(columnDivider, leftBorder);
    for (const [pet, edge] of [
      [sprite(), 89],
      [fox(), 89],
    ]) {
      assert(!pet.hidden, "both animals are visible on their lower rails");
      assert.equal(sizeOf(pet), 36);
      assert.equal(topOf(pet), edge - 36, "the feet stay on the panel border");
    }

    ranchSnapshot = {
      failed: false,
      outside: pets,
      save: {
        enabled: true,
        pointerThrow: false,
        animals: pets,
        coins: [
          { id: 17, animal: pets[0].id, side: "left", position: 0.4 },
          { id: 19, animal: pets[0].id, side: "left", position: 0.4 },
        ],
      },
    };
    draws.push(0, 0.99);
    await act(() =>
      rootView.render(
        createElement(TopPets, { workspace: { current: workspace } }),
      ),
    );
    await act(() => frames(2));
    await waitForPatrol();
    const [coin, keyboardCoin] = document.querySelectorAll(".zoo-ranch-coin");
    assert(coin && !coin.hidden, "a saved coin is placed on a visible rail");
    assert(keyboardCoin && !keyboardCoin.hidden);
    assert.equal(coin.style.top, `${measured.left.top - 8}px`);
    assert.equal(coin.style.width, "36px");
    assert.equal(coin.style.height, "36px");
    assert(
      Math.abs(
        parseFloat(coin.style.left) - parseFloat(keyboardCoin.style.left),
      ) >= 36 ||
        Math.abs(
          parseFloat(coin.style.top) - parseFloat(keyboardCoin.style.top),
        ) >= 36,
      "the expanded pickup areas of nearby coins do not overlap",
    );
    const ball = document.querySelector(".top-pet-ball");
    const tap = (node, kind, point) => {
      node.dispatchEvent(pointer("pointerdown", kind, point));
      node.dispatchEvent(pointer("pointerup", kind, point));
    };
    const spot = {
      clientX: Number.parseFloat(coin.style.left),
      clientY: Number.parseFloat(coin.style.top),
    };
    setBox(coin, {
      left: spot.clientX - 18,
      right: spot.clientX + 18,
      top: spot.clientY - 18,
      bottom: spot.clientY + 18,
    });
    await act(() => tap(coin, "mouse", spot));
    await act(() => queued(performance.now() + 20));
    assert(ball.hidden, "coin interaction does not trigger a throw");
    await act(() => coin.dispatchEvent(pointer("pointerover", "touch", spot)));
    assert.deepEqual(pickedCoins, [], "touch entry leaves the coin in place");
    await act(async () => {
      coin.dispatchEvent(pointer("pointerover", "mouse", spot));
      assert.deepEqual(pickedCoins, [17], "mouse entry collects the coin");
      coin.click();
    });
    assert.deepEqual(pickedCoins, [17], "a click during pickup is ignored");
    assert.equal(coin.isConnected, false);
    const coinEffects = document.querySelectorAll(
      '.zoo-ranch-pickup[data-kind="coin"]',
    );
    assert.equal(coinEffects.length, 1, "the coin plays one pickup effect");
    const [coinEffect] = coinEffects;
    assert.equal(
      coinEffect.style.getPropertyValue("--ranch-pickup-x"),
      `${spot.clientX}px`,
    );
    assert.equal(
      coinEffect.style.getPropertyValue("--ranch-pickup-y"),
      `${spot.clientY}px`,
    );
    assert.equal(
      coinEffect.querySelector(".zoo-ranch-pickup-count").textContent,
      "+1",
    );
    await act(async () => {
      keyboardCoin.focus();
      keyboardCoin.click();
      await Promise.resolve();
    });
    assert.deepEqual(pickedCoins, [17, 19], "keyboard activation still works");
    assert.equal(document.activeElement, sprite());

    ranchSnapshot.save.coins = [
      {
        id: 20,
        animal: pets[0].id,
        side: "left",
        position:
          (250 - measured.left.left) /
          (measured.left.right - measured.left.left),
        railOffsetY: 36 - measured.left.top,
        diamond: true,
      },
    ];
    await act(() =>
      rootView.render(
        createElement(TopPets, { workspace: { current: workspace } }),
      ),
    );
    await act(() => frames(2));
    const diamond = document.querySelector(
      '[aria-label="games.zooRanch.pickupDiamond"]',
    );
    assert(diamond && !diamond.hidden, "a saved diamond appears on the rail");
    assert.equal(
      diamond.style.left,
      "250px",
      "the drop stays above the button",
    );
    assert.equal(diamond.style.top, "28px", "the icon sits on the button edge");
    assert.equal(diamond.style.clipPath, "inset(0px 0 10px 0)");
    assert.equal(diamond.style.width, "36px");
    assert.equal(diamond.style.height, "36px");
    assert.match(
      diamond.style.getPropertyValue("--ranch-sprite"),
      /\/loot-atlas\.png/,
    );
    assert.equal(diamond.style.getPropertyValue("--ranch-sprite-row"), "-64px");
    await act(() => diamond.click());
    assert.deepEqual(pickedCoins, [17, 19, 20]);
    assert.equal(diamond.isConnected, false);
    const diamondEffect = document.querySelector(
      '.zoo-ranch-pickup[data-kind="diamond"]',
    );
    assert.match(
      diamondEffect
        .querySelector(".zoo-ranch-spark")
        .style.getPropertyValue("--ranch-sprite"),
      /\/loot-atlas\.png/,
    );
    assert.equal(
      diamondEffect
        .querySelector(".zoo-ranch-spark")
        .style.getPropertyValue("--ranch-sprite-row"),
      "-80px",
    );
    assert.equal(
      diamondEffect.querySelector(".zoo-ranch-pickup-count").textContent,
      "+10",
    );

    ranchSnapshot.save.crowns = [
      {
        id: 18,
        animal: pets[0].id,
        side: "left",
        position: 0.7,
        railOffsetY: measured.left.upper.top - measured.left.top,
      },
    ];
    await act(() =>
      rootView.render(
        createElement(TopPets, { workspace: { current: workspace } }),
      ),
    );
    await act(() => frames(2));
    const amethyst = document.querySelector(
      '[aria-label="games.zooRanch.pickupAmethyst"]',
    );
    assert(amethyst && !amethyst.hidden, "a saved reward appears as amethyst");
    assert.equal(
      amethyst.style.top,
      "8px",
      "the upper drop fits in the viewport",
    );
    assert.equal(amethyst.style.width, "36px");
    assert.equal(amethyst.style.height, "36px");
    assert.equal(amethyst.className, coin.className);
    assert.equal(
      amethyst.firstElementChild.tagName,
      coin.firstElementChild.tagName,
    );
    assert.match(
      amethyst.style.getPropertyValue("--ranch-sprite"),
      /\/loot-atlas\.png/,
    );
    assert.equal(
      amethyst.style.getPropertyValue("--ranch-sprite-row"),
      "-32px",
    );
    await act(() => amethyst.dispatchEvent(pointer("pointerover", "mouse")));
    assert.equal(pickedAmethyst, 18, "mouse entry collects the amethyst");
    assert.equal(amethyst.isConnected, false);
    const amethystEffect = document.querySelector(
      '.zoo-ranch-pickup[data-kind="amethyst"]',
    );
    assert(amethystEffect, "the amethyst plays its own pickup effect");
    const amethystSpark = amethystEffect.querySelector(".zoo-ranch-spark");
    const amethystCount = amethystEffect.querySelector(
      ".zoo-ranch-pickup-count",
    );
    assert.match(
      amethystSpark.style.getPropertyValue("--ranch-sprite"),
      /\/loot-atlas\.png/,
    );
    assert.equal(
      amethystSpark.style.getPropertyValue("--ranch-sprite-row"),
      "-48px",
    );
    assert.equal(amethystCount.textContent, "+1");
    await act(() =>
      amethystSpark.dispatchEvent(
        new window.Event("animationend", { bubbles: true }),
      ),
    );
    assert(amethystEffect.isConnected, "the count outlasts the spark");
    await act(() =>
      amethystCount.dispatchEvent(
        new window.Event("animationend", { bubbles: true }),
      ),
    );
    assert.equal(amethystEffect.isConnected, false);
    assert(coinEffect.isConnected, "each pickup effect ends independently");

    const leftBlank = { clientX: leftHeader.right - 8, clientY: 25 };
    const rightBlank = { clientX: 1780, clientY: 25 };
    const buttonPoint = { clientX: 250, clientY: 50 };
    const dragTo = { ...leftBlank, clientX: 160 };
    setBox(sprite(), { left: 100, right: 136, top: 40, bottom: 76 });
    await act(() => {
      tap(realButton, "mouse", buttonPoint);
      tap(title, "mouse", { clientX: 1580, clientY: 50 });
      tap(panel, "mouse", { clientX: 75, clientY: 200 });
      tap(left, "mouse", { clientX: 118, clientY: 58 });
      left.dispatchEvent(pointer("pointerdown", "mouse", leftBlank));
      left.dispatchEvent(pointer("pointermove", "mouse", dragTo));
      left.dispatchEvent(pointer("pointerup", "mouse", leftBlank));
      left.dispatchEvent(pointer("pointerdown", "touch", leftBlank));
      left.dispatchEvent(pointer("pointercancel", "touch", leftBlank));
      left.dispatchEvent(pointer("pointerup", "touch", leftBlank));
      left.dispatchEvent(pointer("pointerdown", "mouse", buttonPoint));
      realButton.dispatchEvent(pointer("pointerup", "mouse", buttonPoint));
    });
    let now = performance.now() + 60;
    const paint = () => queued((now += 25));
    await act(paint);
    assert(ball.hidden, "controls, pets, the page body and drags never throw");

    await act(() => {
      tap(left, "mouse", leftBlank);
      tap(right, "touch", rightBlank);
      paint();
    });
    assert(!ball.hidden, "a legacy off setting still permits a mouse throw");
    assert(Number.parseFloat(ball.style.left) < leftHeader.right);
    await act(() => {
      for (let i = 0; i < 30; i++) paint();
    });
    assert(!ball.hidden, "a landed ball stays visible until the catch");
    await act(() => {
      tap(right, "touch", rightBlank);
      paint();
    });
    assert(Number.parseFloat(ball.style.left) < leftHeader.right);
    await act(() => {
      for (let i = 0; i < 600 && !ball.hidden; i++) paint();
    });
    assert(ball.hidden);
    assert(document.querySelector("[data-holding-ball]"));
    await act(() => {
      tap(right, "touch", rightBlank);
      paint();
    });
    assert(!ball.hidden, "a touch tap throws again after pickup");
    assert(Number.parseFloat(ball.style.left) > rightHeader.left);

    setBox(columnDivider, { ...leftBorder, left: -20, right: -18 });
    setBox(panel, { ...leftPanelBox, right: 1950 });
    setBox(rightPanel, { ...rightPanelBox, left: -20, right: 1950 });
    const recalled = [leftPet(), fox()];
    const beforeRecall = recalled.map(positionOf);
    ranchSnapshot = {
      ...ranchSnapshot,
      outside: [],
      save: {
        ...ranchSnapshot.save,
        coins: [{ id: 20, animal: pets[0].id, side: "left", position: 0.4 }],
      },
    };
    await act(renderPets);
    await act(() => {
      tap(left, "mouse", leftBlank);
      frames();
    });
    assert.deepEqual(recalled.map(positionOf), beforeRecall);
    assert(recalled.every((pet) => !pet.hidden && pet.hasAttribute("inert")));
    setBox(rightPanel, { ...rightPanelBox, left: -20 });
    await waitForExit(
      recalled.map((pet) => [pet, "right", rightPanelBox.right, true]),
    );
    assert(!sprite(), "recall removes each pet after its exit");
    assert(document.querySelector(".zoo-ranch-coin"));
    assert(ball.hidden, "a visible coin alone does not enable throwing");
    setBox(columnDivider, leftBorder);
    setBox(panel, leftPanelBox);
    setBox(rightPanel, rightPanelBox);
    for (const hashEnabled of [true, false]) {
      development = hashEnabled;
      await act(() => window.dispatchEvent(new window.Event("hashchange")));
      assert(document.querySelector(".zoo-ranch-coin"));
    }

    const pair = [
      {
        id: "brown-cat",
        type: "cat",
        color: "warm-brown",
        size: "nano",
        side: "left",
      },
      {
        id: "aurora-dog",
        type: "dog",
        color: "creative-aurora-shepherd",
        size: "nano",
        side: "left",
      },
    ];
    ranchSnapshot = {
      failed: false,
      outside: pair,
      save: { enabled: true, animals: pair, coins: [] },
    };
    draws.length = 0;
    await act(renderPets);
    const cat = () => document.querySelector('[data-pet-type="cat"]');
    const dog = () => document.querySelector('[data-pet-type="dog"]');
    await act(() => frames(2));
    assert.notDeepEqual(
      positionOf(cat()),
      positionOf(dog()),
      "both animals are visible at separate positions even with identical random draws",
    );
    assertClip(cat(), "left", 73);
    assertClip(dog(), "right", leftPanelBox.right);
    await waitForPatrol();
    assert(!cat().hidden && !dog().hidden);
    assert(
      Math.abs(leftOf(cat()) - leftOf(dog())) > sizeOf(cat()),
      "matching random draws do not stack one released animal over the other",
    );

    await act(() => {
      liveScene.joinPatrol(pair[0].id, "left", 255, false, 1, measured);
      liveScene.joinPatrol(pair[1].id, "left", 310, false, 1, measured);
      frames();
    });
    const departingPair = [cat(), dog()];
    const exitStarts = departingPair.map(leftOf);
    ranchSnapshot = { ...ranchSnapshot, outside: [] };
    await act(renderPets);
    await act(() => frames());
    assert(
      leftOf(departingPair[0]) < exitStarts[0],
      "the farther animal takes the free left exit",
    );
    assert(
      leftOf(departingPair[1]) > exitStarts[1],
      "the nearer animal takes the right exit",
    );
    await waitForExit([
      [departingPair[0], "left", 73],
      [departingPair[1], "right", leftPanelBox.right],
    ]);
    assert(!sprite());

    await act(() => rootView.render(null));
    setBox(panel, { ...leftPanelBox, right: 1950 });
    setBox(right, { ...rightHeader, right: rightHeader.left });
    ranchSnapshot = { ...ranchSnapshot, outside: pair };
    await act(renderPets);
    await act(() => frames(2));
    assertClip(cat(), "left", 73);
    assert(
      dog().hidden,
      "the second animal waits if only one entrance is available",
    );
    await waitForPatrol();
    assert(!cat().hidden && !dog().hidden);
    assert(
      leftOf(cat()) - leftOf(dog()) >= sizeOf(dog()),
      "the animals stay visibly separated when sharing the only entrance",
    );
    const lead = dog();
    const follower = cat();
    const waitingPosition = positionOf(follower);
    ranchSnapshot = { ...ranchSnapshot, outside: [] };
    await act(renderPets);
    let leadWasClipped = false;
    await act(() => {
      for (let i = 0; i < 1200 && !lead.hidden; i++) {
        frames();
        if (lead.hidden) break;
        if (lead.style.clipPath) leadWasClipped = true;
        assert.deepEqual(
          positionOf(follower),
          waitingPosition,
          "the next animal waits in place until the first crosses the only exit completely",
        );
        assert(!follower.hidden);
      }
    });
    assert(leadWasClipped && lead.hidden);
    await waitForExit([[follower, "left", 73]]);
    assert(!sprite());

    setBox(panel, leftPanelBox);
    setBox(right, rightHeader);
    ranchSnapshot = { ...ranchSnapshot, outside: pair };
    await act(renderPets);
    await act(() => frames(2));
    await waitForPatrol();
    const third = {
      ...pair[0],
      id: "third-pet",
      type: "fox",
      color: sprites.defaults.fox,
      side: "right",
    };
    const trio = [...pair, third];
    ranchSnapshot = {
      ...ranchSnapshot,
      outside: trio,
      save: { ...ranchSnapshot.save, animals: trio },
    };
    draws.push(0.99);
    await act(renderPets);
    await act(() => frames(2));
    assertClip(fox(), "right", rightPanelBox.right);
    setBox(right, { ...rightHeader, right: rightHeader.left });
    await waitForPatrol();
    await act(() => frames());
    assert.equal(
      document.querySelectorAll(".top-pet-sprite:not([hidden])").length,
      3,
      "all three roaming animals stay visible when the third loses its entrance rail",
    );
    assert.equal(liveScene.sideOf(third.id), "left");

    setBox(right, rightHeader);
    await act(() => {
      frames();
      liveScene.joinPatrol(third.id, "right", 1660, false, 1, measured);
      frames();
    });
    assert(!fox().hidden);
    const belowViewport = window.innerHeight + 20;
    setBox(right, {
      ...rightHeader,
      top: belowViewport,
      bottom: belowViewport + 69,
    });
    await act(() => frames());
    await waitForPatrol();
    assert(
      !fox().hidden,
      "an animal already patrolling returns to a visible header",
    );
    assert.equal(liveScene.sideOf(third.id), "left");

    setBox(right, rightHeader);
    await act(() => {
      frames();
      liveScene.joinPatrol(third.id, "right", 1660, false, 1, measured);
      frames();
    });
    await setExpanded(true);
    await finishFades();
    setBox(right, { ...rightHeader, right: rightHeader.left });
    await setExpanded(false);
    await startStagedFade([cat(), dog()]);
    await finishFades();
    await act(() => {
      for (let i = 0; i < 1200 && fox().hidden; i++) frames();
    });
    assert(
      !fox().hidden,
      "returning from a game recovers a pet on a lost rail",
    );
    await finishFades();
    await waitForPatrol();
    assert.equal(liveScene.sideOf(third.id), "left");
    setBox(right, rightHeader);

    await act(() => {
      liveScene.joinPatrol(third.id, "left", 210, true, 1, measured);
      setBox(panel, { ...leftPanelBox, top: 0 });
      frames();
    });
    assert.equal(measured.left.upper, undefined);
    assert(
      !fox().hidden,
      "a pet leaves an upper rail that is above the screen",
    );
    setBox(panel, leftPanelBox);

    const reward = (id, position) => ({
      id,
      animal: pair[0].id,
      side: "left",
      position,
    });
    ranchSnapshot.save.coins = [
      reward(41, 0.35),
      { ...reward(42, 0.35), diamond: true },
      reward(43, 0.6),
      reward(44, 0.85),
    ];
    ranchSnapshot.save.crowns = [reward(45, 0.35)];
    await act(renderPets);
    await act(() => frames());
    const drops = [...overlay().querySelectorAll(".zoo-ranch-coin")];
    const centers = drops.map((drop) => {
      assert(!drop.hidden, "every drop stays visible when placed together");
      return { x: parseFloat(drop.style.left), y: parseFloat(drop.style.top) };
    });
    for (const [index, center] of centers.entries()) {
      assert(
        centers
          .slice(0, index)
          .every(
            (other) =>
              Math.abs(other.x - center.x) >= 36 ||
              Math.abs(other.y - center.y) >= 36,
          ),
        "different drops do not share a pickup area",
      );
    }
    const firstDrop = document.querySelectorAll(
      '[aria-label="games.zooRanch.pickup"]',
    );
    await act(() => firstDrop[1].click());
    const pickupEffect = overlay().querySelector(".zoo-ranch-pickup");
    assert(pickupEffect, "a live pickup effect is present before expansion");
    const pendingDrop = firstDrop[2];
    await act(() => pendingDrop.click());
    assert(
      completePickup,
      "the pickup finishes while the workspace is expanded",
    );
    await act(() => {
      if (!liveScene.hasBall) assert(liveScene.throwBall(measured, "left"));
      frames();
    });
    const visible = [...overlay().children].filter(
      (element) => !element.hidden,
    );
    assert.equal(
      visible.filter((element) => element.matches(".zoo-ranch-coin")).length,
      4,
    );
    assert(
      visible.some((element) => element.matches(".top-pet-ball")),
      "the live ball joins the fade",
    );
    await setExpanded(true);
    assertFades(visible, 1, 0);
    await act(async () => completePickup());
    await act(renderPets);
    assert(pickedCoins.includes(44));
    assert(
      pendingDrop.isConnected,
      "the pending drop finishes its visual fade",
    );
    assert.deepEqual(
      [...overlay().querySelectorAll(".zoo-ranch-pickup")],
      [pickupEffect],
    );
    await finishFades();
    assert.equal(overlay(), null);
    assert.equal(queued, undefined);
    assert.deepEqual(
      ranchSnapshot.save.coins.map(({ id }) => id),
      [41, 42],
    );

    ranchSnapshot = { ...ranchSnapshot, outside: [] };
    await act(renderPets);
    await setExpanded(false);
    const returnedDrops = [...overlay().querySelectorAll(".zoo-ranch-coin")];
    assert.equal(returnedDrops.length, 3);
    assert(
      returnedDrops.every(
        (drop) => drop.hasAttribute("data-restored") && !drop.hidden,
      ),
    );
    assert(!sprite() && !overlay().querySelector(".zoo-ranch-pickup"));
    await startStagedFade(returnedDrops);
    await finishFades();
    ranchSnapshot.save.coins.push(reward(46, 0.8));
    await act(renderPets);
    await act(() => frames());
    const newDrop = overlay().querySelector(
      ".zoo-ranch-coin:not([data-restored])",
    );
    assert(newDrop && !newDrop.hidden, "new drops keep their normal entrance");
    assert.equal(queued, undefined, "Stationary drops need no idle frames");
    await setExpanded(true);
    assertFades([...returnedDrops, newDrop], 1, 0);
    await finishFades();
    assert.equal(
      overlay(),
      null,
      "a drops-only overlay is unmounted after fade-out",
    );
    assert.equal(queued, undefined);

    await setExpanded(false);
    await act(() => frames());
    assert(queued, "the remounted drops are waiting on their first paint");
    await setExpanded(true);
    assert.equal(
      overlay(),
      null,
      "reopening during the transparent frame cancels the pending fade-in",
    );
    assert.equal(queued, undefined);

    setBox(left, { ...leftHeader, right: leftHeader.left });
    setBox(right, { ...rightHeader, right: rightHeader.left });
    await setExpanded(false);
    const waitingDrops = [...overlay().querySelectorAll(".zoo-ranch-coin")];
    assert(waitingDrops.every((drop) => drop.hidden));
    setBox(left, leftHeader);
    await act(() => frames());
    assertFades(waitingDrops, 0, 1);
    assert(
      waitingDrops.every((drop) => !drop.hidden && drop.hasAttribute("inert")),
    );
    await finishFades();
    await act(() => frames());
    assert(waitingDrops.every((drop) => !drop.hasAttribute("inert")));
    assert.equal(queued, undefined, "Late drops settle without a polling loop");
  } finally {
    await act(() => rootView.unmount());
    window.close();
  }
}

verifySpriteSheets()
  .then(verifyPetMedia)
  .then(verifyControls)
  .then(() => {
    console.log(
      `Top pets verified${published ? " in the published site" : ""}.`,
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
