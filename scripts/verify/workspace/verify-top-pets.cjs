"use strict";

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
const overlayCss = fs.readFileSync(path.join(source, "top-pets.css"), "utf8");
function assertOverlayStyles(styles) {
  const layer = styles.match(/\.top-pets-layer\s*\{([^}]+)/)?.[1] ?? "";
  assert.match(layer, /display:\s*contents/);
  assert.doesNotMatch(layer, /\b(?:position|inset|overflow|opacity)\s*:/);
  assert.match(
    styles,
    /\.top-pets-layer\s*>\s*:is\(\.top-pet-sprite,\s*\.top-pet-ball,\s*\.top-pet-menu\)\s*\{[^}]*position:\s*fixed/,
  );
}
assertOverlayStyles(overlayCss);
const assertSpriteStyles = (styles) => {
  const rule = styles.match(/\.top-pet-sprite\s*\{([^}]+)/)?.[1] ?? "";
  assert.match(rule, /outline:\s*(?:none|0)/);
  assert.match(rule, /pointer-events:\s*none/);
  assert.doesNotMatch(styles, /\.top-pet-sprite:focus-visible/);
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
const store = load("pet-store");
const { pets } = store.getTopPets();

assert.deepEqual(
  pets.map(({ type, color, side }) => [type, color, side]),
  [
    ["cat", "orange-tabby", "left"],
    ["fox", "red-fox", "right"],
  ],
);
assert.equal(Object.keys(catalog).length, 31);
assert(!Object.hasOwn(catalog, "cat-extra"));
const creativeCatColor = "creative-mirror-lake-cat";
assert.deepEqual(catalog.cat.colors, [
  "warm-brown",
  "gold-eyed-black",
  "light-blue-gray",
  "orange-tabby",
  "gray-light-face",
  creativeCatColor,
  "creative-crimson-siamese",
  "creative-snowy-night-cat",
]);
for (const [type, { colors }] of Object.entries(catalog))
  assert.equal(
    colors.filter((color) => color.startsWith("creative-")).length,
    3,
    type,
  );
assert.equal(
  Object.values(catalog).reduce((n, { colors }) => n + colors.length, 0),
  215,
);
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
  assert.equal(usedAtlases.size, 220);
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
  let queue = Promise.resolve();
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
        request(_name, action) {
          const task = queue.then(action);
          queue = task.catch(() => {});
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
    assert.equal(images.size, 221);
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
    assert.equal(files.size, 221);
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
    assert.equal(images.size, 221);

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
  cat: "sit",
  kitten: "sit",
  chicken: "peck",
  crane: "dance",
  crow: "caw",
  deer: "eat",
  dog: "bark",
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
    const extra = type === "cat" && sprites.pets["cat-extra"].variants[color];
    if (extra) {
      Object.assign(poses, {
        idle: [extra, "slow-blink"],
        groom: [extra, "groom"],
        yawn: [extra, "yawn"],
      });
    }
    if (type === "cat" && !extra) {
      assert.equal(petPoseDuration(type, color, "groom"), 0);
      assert.equal(petPoseDuration(type, color, "yawn"), 0);
    }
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
  const canvas = {
    ownerDocument: { defaultView: { Image: TestImage } },
    getContext: () => ({
      clearRect() {},
      drawImage: (...args) => calls.push(args),
    }),
  };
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
}

const rails = {
  left: { left: 50, right: 350, top: 90 },
  right: { left: 1520, right: 1820, top: 90 },
};
const stacked = { ...rails, right: { left: 50, right: 350, top: 900 } };
assert(canCross(rails));
assert(!canCross(stacked));
const moved = [];
const scene = new PetScene(
  (...args) => moved.push(args),
  () => 0,
);
const advance = (scene, ms, area = rails) => {
  for (let i = 0; i < ms; i += 25) scene.advance(Math.min(25, ms - i), area);
};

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
  assert.equal(view.frame().animationPose, "idle");
  advanceToPose(view, "walk");
  advanceToPose(view, "gesture");
}

{
  const view = specialScene("kitten");
  advance(view.scene, 2399);
  assert.equal(view.frame().animationPose, "idle");
  advanceToPose(view, "walk");
  advanceToPose(view, "gesture");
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

store.savePetCheckpoints(friends.checkpoints());
const restore = loader()("pet-store");
assert.equal(restore.getTopPets().pets.length, 2);
assert.equal(restore.getPetCheckpoint(pets[0].id).friendId, pets[1].id);
store.moveTopPet(pets[1].id, "right", {
  position: 0.35,
  action: "sit-idle",
  facing: -1,
  upper: true,
});
const restoredUpper = loader()("pet-store");
restoredUpper.getTopPets();
assert.equal(restoredUpper.getPetCheckpoint(pets[1].id).upper, true);
const adultDog = { type: "dog", size: "large", color: "chocolate" };
while (store.getTopPets().pets.length < store.maxTopPets) {
  assert(store.addTopPet(adultDog));
}
assert.equal(store.addTopPet(adultDog), false);
assert.equal(store.getTopPets().pets[2].side, "left");
const firstPet = store.getTopPets().pets[0];
store.editTopPet(firstPet.id, adultDog);
assert.deepEqual(store.getTopPets().pets[0], {
  ...adultDog,
  id: firstPet.id,
  side: firstPet.side,
});
store.removeTopPet(firstPet.id);
assert(store.addTopPet(adultDog));
for (const { id } of store.getTopPets().pets) store.removeTopPet(id);
restore.savePetCheckpoints(friends.checkpoints());
assert.deepEqual(
  loader()("pet-store").getTopPets().pets,
  [],
  "removing every pet survives stale animation snapshots and a reload",
);
const rosterKey = "worktime.top-pets.v1";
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
  const migratedCats = oldCats.map((pet) => ({ ...pet, type: "cat" }));
  const firstLoad = loader()("pet-store");
  assert.deepEqual(firstLoad.getTopPets().pets, migratedCats);
  assert.deepEqual(JSON.parse(storage.get(rosterKey)).pets, migratedCats);
  const nextLoad = loader()("pet-store");
  assert.deepEqual(nextLoad.getTopPets().pets, migratedCats);
  for (const { id } of migratedCats)
    assert.deepEqual(nextLoad.getPetCheckpoint(id), catCheckpoints[id]);
  nextLoad.savePetCheckpoints(new Map(Object.entries(catCheckpoints)));
  const savedCheckpoints = JSON.parse(storage.get(checkpointsKey));
  for (const { id, side } of migratedCats)
    assert.deepEqual(savedCheckpoints[id], {
      ...catCheckpoints[id],
      type: "cat",
      side,
    });
}
const legacy = Array.from({ length: 9 }, (_, index) => ({
  ...adultDog,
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
assert.equal(migration.getPetCheckpoint("old-0").position, 0.6);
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
  const entry = "src/workspace-entry.ts";
  const bundle = [entry, ...(manifest[entry].imports ?? [])]
    .map((id) =>
      fs.readFileSync(path.join(workspace, manifest[id].file), "utf8"),
    )
    .join("\n");
  assert.match(bundle, /top-pets-layer/);
  assert.match(bundle, /planPatrol/);
  assert.match(bundle, /assignBallChaser/);
  assert.match(bundle, /advanceSpecial/);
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
  assert.match(bundle, /topPetForm/);
  assert.match(bundle, /top-pet-editor-preview/);
  assert.match(bundle, /topPetTypeLabel/);
  assert.match(bundle, /topPetColorLabel/);
  assert.match(bundle, /topPetSizeLabel/);
  assert.match(bundle, /addTopPet/);
  assert.match(bundle, /toggleTopPetPointerThrow/);
  assert.match(bundle, /removeTopPet/);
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
  assert.match(html, /id="icon-sphere"/);
  assert.match(html, /id="icon-sphere-off"/);
  const sprite = bundle.match(
    /className:["']top-pet-sprite["'][\s\S]*?className:["']top-pet-bubble["']/,
  )?.[0];
  assert(sprite, "the published bundle renders the pet sprite");
  assert.doesNotMatch(
    sprite,
    /onPointerEnter|onPointerDown|onContextMenu|\.greet\(/,
  );
  const styles = fs.readFileSync(
    path.join(workspace, manifest["style.css"].file),
    "utf8",
  );
  assertOverlayStyles(styles);
  assertSpriteStyles(styles);
  assert.doesNotMatch(styles, /top-pets-present/);
  assert.match(styles, /\.top-pet-editor-preview\s*\{[^}]*block-size:\s*72px/);
  assert.match(
    styles,
    /\.top-pet-editor-preview canvas\s*\{[^}]*image-rendering:\s*pixelated/,
  );
  assert.match(styles, /top-pet-role-field[^}]*grid-column:1\s*\/\s*-1/);
  assert.match(
    styles,
    /top-pet-header-actions[^}]*aspect-ratio:\s*1\.414213562/,
  );
  assert.match(
    styles,
    /top-pet-roster li\s*\{[^}]*grid-template-columns:\s*subgrid[^}]*padding-block:\s*3px/,
  );
  assert.match(styles, /top-pet-roster[^}]*top-pet-edit[^}]*border:\s*0/);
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
  const {
    act,
    createElement,
    Fragment,
    useLayoutEffect,
    useRef,
  } = require("react");
  const dom =
    new JSDOM(`<section id="settingsPane"><div id="mount"></div></section><div id="workspace">
    <section class="work-main"><header class="sidebar-brand"></header>
    <header class="workspace-header"><span class="workspace-header-divider"></span>
    <div class="workspace-header-controls"><button>Next month</button><button hidden>Hidden</button>
    <button id="monthTitle">2026 / 12</button>
    <div class="toolbar-segmented workspace-views">Work views</div>
    <div id="yearViewToggle" hidden><div class="toolbar-segmented">Heatmap and year calendar</div></div>
    </div></header></section>
    <aside class="editor"><header id="sidebarHeader"><div data-sidebar-heading><h2>Current date</h2>
    <button id="rightTitleButton">Title action</button></div></header></aside>
    </div><h3 id="topPetSettingsTitle" tabindex="-1"></h3>`);
  const { window } = dom;
  const { document } = window;
  Object.defineProperties(document.documentElement, {
    clientWidth: { value: 1280 },
    clientHeight: { value: 720 },
  });
  class Observer {
    observe() {}
    disconnect() {}
  }
  let queued;
  let settingsOpened = 0;
  const images = new Map();
  const drawn = new WeakMap();
  window.Image = class extends window.EventTarget {
    complete = false;
    naturalWidth = 0;

    set src(url) {
      this.url = url;
      images.set(url, this);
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
      ui: {
        openPageSettingsTab: (tab, onOpen) => {
          assert.equal(tab, "pets");
          settingsOpened++;
          onOpen();
        },
      },
    },
  });
  const { createRoot } = require("react-dom/client");
  const workspace = document.getElementById("workspace");
  function setBox(element, { left, right, top, bottom = top + 60 }) {
    const rect = {
      left,
      right,
      top,
      bottom,
      width: right - left,
      height: bottom - top,
    };
    element.getClientRects = () => [rect];
    element.getBoundingClientRect = () => rect;
  }
  const left = workspace.querySelector(".workspace-header");
  const panel = workspace.querySelector(".work-main");
  const divider = left.querySelector(".workspace-header-divider");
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
  const rightHeader = { ...rails.right, top: 20, bottom: 89 };
  const leftControls = { ...leftHeader, top: 36, bottom: 72 };
  const rightTitle = { ...rightHeader, top: 38, bottom: 68 };
  const rightPanelBox = { ...rightHeader, top: 18, bottom: 470 };
  setBox(left, leftHeader);
  setBox(panel, { left: 8, right: 350, top: 18, bottom: 470 });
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
  function Button({ htmlType, type, size, wrap, variant, color, ...props }) {
    return createElement("button", { ...props, type: htmlType });
  }
  function Modal({
    open,
    modalRender,
    title,
    children,
    footer,
    afterOpenChange,
    onCancel,
  }) {
    const wasOpen = useRef(false);
    useLayoutEffect(() => {
      if (open || wasOpen.current) afterOpenChange(open);
      wasOpen.current = open;
    }, [open]);
    return (
      open &&
      modalRender(
        createElement(
          Fragment,
          null,
          createElement("h2", null, title),
          createElement(
            "div",
            {
              onKeyDown: (event) => {
                if (event.key === "Escape") onCancel();
              },
            },
            children,
          ),
          footer,
        ),
      )
    );
  }
  let language = "en";
  const widgets = loader({
    "antd/es/button": Button,
    "antd/es/modal": Modal,
    "../../components/Btn": Button,
    "../../ApplicationTheme": { useLanguage: () => language },
  });
  const TopPets = widgets("TopPets").default;
  const sceneClass = widgets("pet-scene").PetScene;
  const originalAdvance = sceneClass.prototype.advance;
  let measured;
  sceneClass.prototype.advance = function (delta, rails) {
    measured = rails;
    return originalAdvance.call(this, delta, rails);
  };
  const rootView = createRoot(document.getElementById("mount"));
  const sprite = () => document.querySelector(".top-pet-sprite");
  const menu = () => document.querySelector("[role=menu]");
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
    await act(() =>
      rootView.render(
        createElement(TopPets, { workspace: { current: workspace } }),
      ),
    );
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
    await act(() => queued(performance.now() + 21));
    assert.deepEqual(
      measured.left.buttons.map(({ key }) => key),
      [realButton, yearModes],
      "switching to the yearly toolbar replaces its invisible controls with the heatmap and calendar switch",
    );
    yearSwitch.hidden = true;
    segmented.style.visibility = "";
    assert(!sprite().hidden);
    assert.equal(
      document.querySelectorAll(".top-pet-sprite:not([hidden])").length,
      2,
    );
    assert.equal(
      document.getElementById("mount").childElementCount,
      0,
      "the overlay has no in-flow host",
    );
    const topOf = (pet) => parseFloat(pet.style.top);
    const positionOf = (pet) => [pet.style.left, pet.style.top];
    const sizeOf = (pet) =>
      parseFloat(pet.style.getPropertyValue("--top-pet-size"));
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
    assert.equal(document.activeElement.textContent, "Throw ball");
    await act(() => key(menu(), "ArrowDown"));
    assert.equal(document.activeElement.textContent, "Jump to the other side");
    await act(() => key(menu(), "Escape"));
    assert(!menu());
    assert.equal(document.activeElement, sprite());

    await act(() => key(sprite(), "F10", true));
    const layer = sprite().closest(".top-pets-layer");
    const positions = [positionOf(sprite()), positionOf(rightPet)];
    await act(async () => {
      workspace.classList.add("is-game-expanded");
    });
    assert(!menu(), "workspace expansion closes the pet menu");
    assert(layer.hasAttribute("inert"));
    assert.equal(queued, undefined, "the expanded workspace pauses pet motion");
    assert.deepEqual([positionOf(sprite()), positionOf(rightPet)], positions);
    assert(!sprite().hidden && !rightPet.hidden, "both sprites can fade out");
    await act(() => key(sprite(), "F10", true));
    assert(!menu(), "the pets remain inactive while the workspace is expanded");
    await act(async () => {
      workspace.classList.remove("is-game-expanded");
    });
    assert(!layer.hasAttribute("inert"));
    await act(() => queued(performance.now()));
    assert(!sprite().hidden && !rightPet.hidden, "both pets return");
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
    assert(menu().querySelectorAll("button")[1].disabled);
    await act(() => menu().querySelectorAll("button")[2].click());
    assert.equal(settingsOpened, 1);
    assert.equal(document.activeElement.id, "topPetSettingsTitle");

    await act(() => rootView.render(null));
    const widgetStore = widgets("pet-store");
    widgetStore.savePetCheckpoints(
      new Map(
        widgetStore.getTopPets().pets.map(({ id, side }) => [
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
    setBox(right, rightHeader);
    setBox(rightPanel, { ...rightPanelBox, top: 9 });
    setBox(title, rightTitle);
    await act(() =>
      rootView.render(
        createElement(TopPets, {
          workspace: { current: workspace },
        }),
      ),
    );
    await act(() => queued(performance.now() + 20));
    for (const [pet, edge] of [
      [sprite(), 7],
      [document.querySelector('[data-pet-type="fox"]'), 9],
    ]) {
      assert(!pet.hidden, "a partially clipped pet remains displayed");
      assert.equal(sizeOf(pet), 36);
      assert.equal(topOf(pet), edge - 36, "the feet stay on the panel border");
    }

    const settings = widgets("TopPetSettings").default;
    document.getElementById("topPetSettingsTitle").remove();
    await act(() => rootView.render(createElement(settings)));
    const add = document.querySelector("#addTopPet");
    const visibility = document.querySelector("#toggleTopPets");
    const pointerThrow = document.querySelector("#toggleTopPetPointerThrow");
    assert.deepEqual(Array.from(add.parentElement.querySelectorAll("button")), [
      visibility,
      pointerThrow,
      add,
    ]);
    assert.equal(visibility.getAttribute("aria-pressed"), "true");
    assert.equal(pointerThrow.getAttribute("aria-pressed"), "false");
    const iconHref = (button) =>
      button.querySelector("use").getAttribute("href");
    assert.equal(iconHref(pointerThrow), "#icon-sphere-off");
    await act(() => visibility.click());
    assert.equal(
      visibility.querySelector("use").getAttribute("href"),
      "#icon-hide",
    );
    assert.equal(widgetStore.getTopPets().enabled, false);
    await act(() => visibility.click());
    await act(() => pointerThrow.click());
    assert.equal(pointerThrow.getAttribute("aria-pressed"), "true");
    assert.equal(iconHref(pointerThrow), "#icon-sphere");
    assert.equal(widgetStore.getTopPets().pointerThrow, true);
    await act(() => pointerThrow.click());
    assert.equal(widgetStore.getTopPets().pointerThrow, false);
    assert.equal(iconHref(pointerThrow), "#icon-sphere-off");
    const roster = () =>
      Array.from(document.querySelectorAll(".top-pet-roster li"));
    const form = () => document.getElementById("topPetForm");
    const preview = () =>
      form().querySelector(".top-pet-editor-preview canvas");
    function loadPreviewAtlas(type, color) {
      const { url } = petSpriteFrame(type, color, "idle");
      images.get(url).finishLoading();
    }
    function assertPreviewFrame(type, color, elapsed = 0) {
      const { url, x, y } = petSpriteFrame(type, color, "idle", elapsed);
      assert.deepEqual(drawn.get(preview()), { url, x, y });
    }
    const control = (id) => document.getElementById(id);
    const { petLabel, colorLabel } = widgets("pet-catalog");
    const selected = (id) =>
      document.getElementById(control(id).getAttribute("aria-describedby"))
        .textContent;
    async function openPicker(id, keyboard = false) {
      const trigger = control(id);
      setBox(trigger.closest(".hw-combobox"), {
        left: 30,
        right: 230,
        top: 80,
        bottom: 114,
      });
      await act(() => (keyboard ? key(trigger, "ArrowDown") : trigger.click()));
      const list = document.getElementById(
        trigger.getAttribute("aria-controls"),
      );
      assert.equal(list.getAttribute("role"), "listbox");
      return list;
    }
    async function choose(id, label) {
      const list = await openPicker(id);
      const option = Array.from(list.querySelectorAll('[role="option"]')).find(
        (row) => row.textContent.trim() === label,
      );
      assert(option, label);
      assert.equal(
        list.closest("#topPetDialog"),
        null,
        "The popup is portaled outside the form",
      );
      await act(() => option.dispatchEvent(pointer("pointerdown", "mouse")));
      assert(form(), "Pointer input in the popup keeps the dialog open");
      await act(() => option.click());
      assert.equal(control(id).getAttribute("aria-expanded"), "false");
    }
    const submit = () =>
      act(() => document.querySelector('button[form="topPetForm"]').click());
    assert.equal(roster().length, 2);
    assert.equal(roster()[0].querySelectorAll("button").length, 1);
    assert.equal(roster()[0].querySelector("canvas").width, 20);
    for (const [index, row] of roster().entries()) {
      const pet = widgetStore.getTopPets().pets[index];
      assert.deepEqual(
        Array.from(
          row.querySelectorAll(":scope > span"),
          (cell) => cell.textContent,
        ),
        [petLabel(pet.type, "en"), colorLabel(pet.color, "en"), "Small"],
      );
      const edit = row.querySelector("button");
      assert.equal(iconHref(edit), "#icon-edit");
      assert.equal(edit.textContent, "");
      assert.match(edit.getAttribute("aria-label"), /^Edit /);
    }
    await act(() => add.click());
    assert(!document.querySelector("#removeTopPet"));
    assert.equal(form().firstElementChild, preview().parentElement);
    assert.equal(preview().style.inlineSize, `${spriteSizes.small}px`);
    const catIdleDuration = petPoseDuration("cat", "orange-tabby", "idle");
    loadPreviewAtlas("cat", "orange-tabby");
    assertPreviewFrame("cat", "orange-tabby");
    const firstPreviewFrame = drawn.get(preview());
    await act(() => queued(1000));
    await act(() => queued(1150));
    assertPreviewFrame("cat", "orange-tabby", 150);
    assert.notDeepEqual(drawn.get(preview()), firstPreviewFrame);
    await act(() => queued(1000 + catIdleDuration + 1));
    assertPreviewFrame("cat", "orange-tabby");
    assert.deepEqual(
      Array.from(form().querySelectorAll('[role="combobox"]'), ({ id }) => id),
      ["topPetType", "topPetColor", "topPetSize"],
    );
    assert.equal(form().querySelector("select"), null);
    assert.equal(document.activeElement, control("topPetType"));
    const roleList = await openPicker("topPetType", true);
    assert.equal(roleList.children.length, Object.keys(catalog).length);
    const catOptions = (list) =>
      Array.from(list.querySelectorAll('[role="option"]'), ({ textContent }) =>
        textContent.trim(),
      ).filter((label) => label.startsWith(petLabel("cat", "en")));
    assert.deepEqual(catOptions(roleList), [petLabel("cat", "en")]);
    assert(parseFloat(roleList.parentElement.style.maxHeight) <= 256);
    await act(() => key(control("topPetType"), "Escape"));
    assert(form(), "Escape closes the popup first");
    await choose("topPetType", petLabel("dog", "en"));
    assert.equal(queued, undefined, "changing the pet cancels the old loop");
    assert.equal(drawn.has(preview()), false, "the old pet clears immediately");
    assert.equal(
      selected("topPetColor"),
      colorLabel(catalog.dog.colors[0], "en"),
    );
    await choose("topPetColor", colorLabel("chocolate", "en"));
    loadPreviewAtlas("dog", catalog.dog.colors[0]);
    assert.equal(queued, undefined, "a superseded atlas cannot start playback");
    assert.equal(drawn.has(preview()), false);
    loadPreviewAtlas("dog", "chocolate");
    assertPreviewFrame("dog", "chocolate");
    assert.equal(widgetStore.getTopPets().pets.length, 2);
    await submit();
    assert.equal(queued, undefined, "closing the editor stops playback");
    assert.equal(roster().length, 3);
    assert.equal(document.activeElement, add);
    assert.equal(widgetStore.getTopPets().pets.at(-1).color, "chocolate");

    const firstEdit = () => roster()[0].querySelector("button");
    await act(() => firstEdit().click());
    assertPreviewFrame("cat", "orange-tabby");
    assert.deepEqual(catOptions(await openPicker("topPetType")), [
      petLabel("cat", "en"),
    ]);
    await act(() => key(control("topPetType"), "Escape"));
    const originalPreview = preview();
    const originalLoop = queued;
    await choose("topPetSize", "Large");
    assert.equal(preview(), originalPreview, "resizing keeps the same canvas");
    assert.equal(queued, originalLoop, "resizing keeps the current animation");
    assert.equal(preview().style.inlineSize, `${spriteSizes.large}px`);
    await act(() => key(control("topPetSize"), "Escape"));
    assert.equal(queued, undefined);
    assert.equal(document.activeElement, firstEdit());
    assert.equal(widgetStore.getTopPets().pets[0].size, "small");
    await act(() => firstEdit().click());
    assert.equal(preview().style.inlineSize, `${spriteSizes.small}px`);
    await choose("topPetSize", "Large");
    await act(() =>
      document
        .getElementById("settingsPane")
        .dispatchEvent(new window.Event("settings-tab-leave")),
    );
    assert(!form());
    assert.equal(queued, undefined, "leaving settings stops playback");
    assert.equal(widgetStore.getTopPets().pets[0].size, "small");
    await act(() => firstEdit().click());
    await choose("topPetSize", "Large");
    await submit();
    assert.equal(widgetStore.getTopPets().pets[0].size, "large");

    while (roster().length < widgetStore.maxTopPets) {
      await act(() => add.click());
      await submit();
    }
    assert(add.disabled);
    assert.equal(document.activeElement.id, "topPetSettingsTitle");
    assert.match(document.getElementById("topPetLimit").textContent, /7/);
    const nextEdit = roster()[1].querySelector("button");
    await act(() => firstEdit().click());
    await act(() => document.querySelector("#removeTopPet").click());
    assert(!add.disabled);
    assert.equal(document.activeElement, nextEdit);
    await act(() => add.click());
    await submit();
    assert.equal(roster().length, 7);

    language = "zh-CN";
    await act(() => rootView.render(createElement(settings)));
    const catRow = roster().find(
      (row) => row.querySelector(".top-pet-name").textContent === "小猫",
    );
    assert(catRow);
    await act(() => catRow.querySelector("button").click());
    await choose("topPetColor", "暖棕");
    assert.equal(selected("topPetColor"), "暖棕");
    await submit();
    assert.equal(catRow.querySelector(".top-pet-color").textContent, "暖棕");
    await act(() => catRow.querySelector("button").click());
    await choose("topPetColor", "镜湖青猫");
    assert.equal(selected("topPetColor"), "镜湖青猫");
    loadPreviewAtlas("cat", creativeCatColor);
    assertPreviewFrame("cat", creativeCatColor);
    assert.equal(catRow.querySelector(".top-pet-color").textContent, "暖棕");
    await submit();
    assert.equal(
      catRow.querySelector(".top-pet-color").textContent,
      "镜湖青猫",
    );
    const catId = widgetStore
      .getTopPets()
      .pets.find(({ color }) => color === creativeCatColor).id;
    const persistedPets = loader()("pet-store").getTopPets().pets;
    assert.equal(
      persistedPets.find(({ id }) => id === catId).color,
      creativeCatColor,
    );
    await act(() => catRow.querySelector("button").click());
    assert.equal(selected("topPetColor"), "镜湖青猫");
    assertPreviewFrame("cat", creativeCatColor);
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
