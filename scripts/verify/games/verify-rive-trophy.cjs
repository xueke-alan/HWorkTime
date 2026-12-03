"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const ts = require("typescript");
const native = require("@napi-rs/canvas");
const { RuntimeLoader } = require("@rive-app/canvas");
const { colorFields, prepareTrophies } = require("../../lib/trophy-rive.cjs");
const root = path.resolve(__dirname, "../../..");
const write = process.argv.includes("--write");
const directory = path.join(root, "assets/vendor/rive-trophy");
const output = path.join(root, ".cache/rive-trophy");
function loadTypeScript(file, dependencies = {}) {
  const output = {};
  const compiled = ts.transpileModule(
    fs.readFileSync(path.join(root, file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  );
  vm.runInNewContext(compiled.outputText, {
    exports: output,
    require: (name) => dependencies[name],
    Path2D: native.Path2D,
  });
  return output;
}
const lettering = loadTypeScript("src/games/trophy-lettering.ts");
assert.deepEqual(
  Object.values(lettering.trophyLettering).map((title) => title.label),
  ["Copper", "Silver", "Gold"],
);
const titleRenderer = loadTypeScript("src/games/trophy-title.ts", {
  "./trophy-lettering": lettering,
});
fs.mkdirSync(output, { recursive: true });
global.Path2D = native.Path2D;
global.DOMMatrix = native.DOMMatrix;

async function verify() {
  prepareTrophies(root, { check: true });
  RuntimeLoader.setWasmBinary(
    new Uint8Array(fs.readFileSync(path.join(directory, "rive.wasm"))).buffer,
  );
  const rive = await RuntimeLoader.awaitInstance();
  const original = fs.readFileSync(path.join(directory, "original.riv"));
  const colors = new Set(
    colorFields(original).flatMap((offset) => [
      offset,
      offset + 1,
      offset + 2,
      offset + 3,
    ]),
  );
  const posters = [];
  for (const tier of ["bronze", "silver", "gold"]) {
    const bytes = fs.readFileSync(path.join(directory, tier + ".riv"));
    assert.equal(bytes.length, original.length);
    for (let i = 0; i < bytes.length; i++)
      if (!colors.has(i))
        assert.equal(
          bytes[i],
          original[i],
          "Geometry, interactions and timing remain unchanged",
        );
    const file = await rive.load(new Uint8Array(bytes), undefined, false);
    const artboard = file.defaultArtboard();
    assert.equal(artboard.animationCount(), 6);
    const canvas = native.createCanvas(320, 340);
    const renderer = rive.makeRenderer(canvas);
    const idle = new rive.LinearAnimationInstance(
      artboard.animationByName("Idle"),
      artboard,
    );
    function draw() {
      renderer.clear();
      renderer.save();
      renderer.align(
        rive.Fit.contain,
        rive.Alignment.center,
        { minX: 0, minY: 0, maxX: 320, maxY: 340 },
        { minX: 0, minY: 230, maxX: 590, maxY: 817 },
      );
      artboard.draw(renderer);
      renderer.restore();
      rive.resolveAnimationFrame();
      return canvas.toBuffer("image/png");
    }
    idle.apply(1);
    artboard.advance(0);
    const poster = draw();
    posters.push(poster);
    const pixel = canvas.getContext("2d").getImageData(0, 0, 320, 340).data;
    let painted = 0,
      edge = 0;
    for (let y = 0; y < 340; y++)
      for (let x = 0; x < 320; x++) {
        if (!pixel[(y * 320 + x) * 4 + 3]) continue;
        painted++;
        if (x < 3 || y < 3 || x > 316 || y > 336) edge++;
      }
    assert.ok(
      painted > 10000 && painted < 65000,
      "Visible trophy on a transparent canvas",
    );
    assert.equal(edge, 0, "Idle trophy has safe margins on every side");
    if (write) fs.writeFileSync(path.join(directory, tier + ".png"), poster);
    else
      assert.ok(
        fs.readFileSync(path.join(directory, tier + ".png")).equals(poster),
        "Static fallback matches the current Rive palette",
      );
    fs.writeFileSync(path.join(output, tier + "-preview.png"), poster);
    for (const name of ["Shine", "UpScale + Shine", "Click"]) {
      const timeline = artboard.animationByName(name);
      const animation = new rive.LinearAnimationInstance(timeline, artboard);
      assert.ok(timeline.duration / timeline.fps <= 4);
      let changed = false;
      for (let frame = 0; frame < timeline.duration; frame++) {
        animation.advance(1 / timeline.fps);
        animation.apply(1);
        artboard.advance(1 / timeline.fps);
        if (frame % 15 === 0) changed ||= !draw().equals(poster);
      }
      assert.ok(changed, name + " actually changes rendered pixels");
      animation.delete();
      idle.time = 0;
      idle.apply(1);
      artboard.advance(0);
    }
    idle.delete();
    renderer.delete();
    artboard.delete();
    file.unref();
  }
  assert.ok(
    !posters[0].equals(posters[1]) && !posters[1].equals(posters[2]),
    "Distinct palettes render differently",
  );

  // Run the actual page player against the real WASM and native canvas, with
  // a deterministic frame scheduler in place of a browser.
  const compiled = ts.transpileModule(
    fs.readFileSync(path.join(root, "src/games/rive-trophy-player.ts"), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  );
  const module = {},
    frames = new Map();
  let nextFrame = 0,
    clock = 0,
    disconnected = false,
    removed = false;
  const actualRAF = rive.requestAnimationFrame,
    actualCancel = rive.cancelAnimationFrame;
  const actualAnimation = rive.LinearAnimationInstance;
  let activeShine;
  rive.LinearAnimationInstance = function (timeline, artboard) {
    const instance = new actualAnimation(timeline, artboard);
    if (timeline.name === "Shine") activeShine = instance;
    return instance;
  };
  rive.requestAnimationFrame = (callback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  };
  rive.cancelAnimationFrame = (id) => frames.delete(id);
  const canvas = native.createCanvas(180, 180);
  // The parent is still visually scaled down during the opening FLIP.
  canvas.getBoundingClientRect = () => ({ width: 45, height: 45 });
  canvas.clientWidth = canvas.clientHeight = 180;
  const rayOrigin = new Map();
  const panel = {
    dataset: {},
    style: { setProperty: (key, value) => rayOrigin.set(key, value) },
  };
  const artwork = new Map();
  const rayChanges = [];
  canvas.parentElement = {
    setAttribute: (key, value) => {
      rayChanges.push([key, value]);
      artwork.set(key, value);
    },
    removeAttribute: (key) => {
      rayChanges.push([key, null]);
      artwork.delete(key);
    },
  };
  let expanded = true;
  canvas.closest = (selector) =>
    selector === ".game-menu-detail" ? panel : expanded ? {} : null;
  canvas.offsetLeft = 10;
  canvas.offsetTop = 20;
  canvas.offsetParent = panel;
  const viewport = {
    devicePixelRatio: 1,
    addEventListener() {},
    removeEventListener() {},
  };
  const ribbons = [];
  const ribbonFactory = {
    createGoldTrophyRibbons() {
      const ribbon = { starts: 0, stops: 0, disposed: false };
      ribbons.push(ribbon);
      return {
        start: () => ribbon.starts++,
        stop: () => ribbon.stops++,
        dispose: () => {
          ribbon.disposed = true;
        },
      };
    },
  };
  const documentEvents = new Map();
  const document = {
    baseURI: "https://test.invalid/HWorkTime/",
    hidden: false,
    addEventListener(name, callback) {
      documentEvents.set(name, callback);
    },
    removeEventListener(name) {
      documentEvents.delete(name);
      removed = true;
    },
  };
  vm.runInNewContext(compiled.outputText, {
    exports: module,
    Uint8Array,
    ArrayBuffer,
    URL,
    atob,
    require: (name) =>
      name === "./trophy-title"
        ? titleRenderer
        : name === "./gold-trophy-ribbons"
          ? ribbonFactory
          : {
              RuntimeLoader: {
                setWasmBinary() {},
                awaitInstance: async () => rive,
              },
            },
    location: { protocol: "https:" },
    document,
    window: viewport,
    fetch: async (url) => ({
      ok: true,
      arrayBuffer: async () =>
        new Uint8Array(
          fs.readFileSync(
            path.join(directory, new URL(url).pathname.split("/").pop()),
          ),
        ).buffer,
    }),
    ResizeObserver: class {
      observe() {}
      disconnect() {
        disconnected = true;
      }
    },
  });
  const player = await module.createTrophyPlayer(canvas, "gold", () => true);
  assert.equal(
    ribbons[0].starts,
    0,
    "Golden ribbons wait for the title entrance",
  );
  assert.equal(
    canvas.width,
    180,
    "Raster size uses layout dimensions, not the temporary 45px FLIP bounds",
  );
  assert.equal(canvas.height, 180);
  const rest = canvas.toBuffer("image/png");
  assert.equal(frames.size, 0, "Small trophies do not animate continuously");
  for (const name of ["UpScale + Shine", "Click"]) {
    player.play(name);
    let count = 0;
    while (frames.size && count++ < 300) {
      const [id, callback] = frames.entries().next().value;
      frames.delete(id);
      clock += 1000 / 60;
      callback(clock);
      if (name === "Click" && count === 61)
        fs.writeFileSync(
          path.join(output, "gold-sweep.png"),
          canvas.toBuffer("image/png"),
        );
      if (name === "Click" && (count === 91 || count === 211)) {
        const frame = canvas.toBuffer("image/png");
        fs.writeFileSync(path.join(output, "winner-page.png"), frame);
        const pixels = canvas
          .getContext("2d")
          .getImageData(0, 0, 180, 180).data;
        let titlePixels = 0;
        for (let y = 25; y < 65; y++)
          for (let x = 15; x < 165; x++)
            if (pixels[(y * 180 + x) * 4 + 3] > 0) titlePixels++;
        assert.ok(
          titlePixels > 500,
          "Winner title is visible in the page player's complete artboard",
        );
        let glintPixels = 0;
        for (let y = 43; y < 67; y++)
          for (let x = 61; x < 81; x++) {
            const i = (y * 180 + x) * 4;
            if (
              pixels[i] > 245 &&
              pixels[i + 1] > 245 &&
              pixels[i + 2] > 245 &&
              pixels[i + 3] > 220
            )
              glintPixels++;
          }
        assert.ok(
          glintPixels > 15,
          "The original white Shine glint repeats at the cup rim every two seconds",
        );
      }
    }
    assert.equal(
      frames.size,
      name === "Click" ? 1 : 0,
      "Only expanded celebrations keep the Shine loop running",
    );
    if (name === "Click") {
      assert.ok(
        !canvas.toBuffer("image/png").equals(rest),
        "Completed Winner pose stays visible",
      );
      fs.writeFileSync(
        path.join(output, "winner-held.png"),
        canvas.toBuffer("image/png"),
      );
    } else
      assert.ok(
        canvas.toBuffer("image/png").equals(rest),
        "Other animations restore their static pose",
      );
  }
  const shinePhase = activeShine.time;
  player.play("Click");
  assert.ok(
    Math.abs(activeShine.time - shinePhase) < 0.001,
    "Replaying the title preserves the periodic Shine phase",
  );
  assert.equal(
    ribbons[0].starts,
    1,
    "Replaying the title does not restart the golden fountain",
  );
  document.hidden = true;
  documentEvents.get("visibilitychange")();
  assert.equal(frames.size, 0, "Hidden pages pause the Shine render loop");
  document.hidden = false;
  documentEvents.get("visibilitychange")();
  assert.equal(frames.size, 1, "Returning resumes the single Shine loop");
  player.stop();
  assert.equal(
    ribbons[0].stops,
    1,
    "Closing the gold trophy stops its fountain",
  );
  assert.equal(frames.size, 0);
  viewport.devicePixelRatio = 3;
  player.stop();
  assert.equal(
    canvas.width,
    540,
    "High-density screens retain full pixel density",
  );
  viewport.devicePixelRatio = 1;
  player.stop();
  player.play("Click");
  player.dispose();
  assert.ok(ribbons[0].disposed, "Unmounting disposes the golden fountain");
  assert.equal(frames.size, 0);
  assert.ok(
    disconnected && removed,
    "Resize and visibility listeners are cleaned up",
  );
  const cancelled = await module.createTrophyPlayer(
    canvas,
    "gold",
    () => false,
  );
  assert.equal(cancelled, null, "Stale async mounts do not create a player");
  let fileScripts = 0;
  const fileModule = {};
  const fileApp = {
    data: {},
    services: {
      assets: {
        script: async () => {
          fileScripts++;
          vm.runInNewContext(
            fs.readFileSync(path.join(directory, "file-data.js"), "utf8"),
            { WorkTimeApp: fileApp },
          );
        },
      },
    },
  };
  vm.runInNewContext(compiled.outputText, {
    exports: fileModule,
    Uint8Array,
    ArrayBuffer,
    URL,
    atob,
    require: (name) =>
      name === "./trophy-title"
        ? titleRenderer
        : name === "./gold-trophy-ribbons"
          ? ribbonFactory
          : {
              RuntimeLoader: {
                setWasmBinary() {},
                awaitInstance: async () => rive,
              },
            },
    location: { protocol: "file:" },
    document,
    window: viewport,
    WorkTimeApp: fileApp,
    fetch() {
      throw Error("file:// must not fetch neighboring binary files");
    },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  for (const tier of ["bronze", "silver", "gold"]) {
    const localPlayer = await fileModule.createTrophyPlayer(
      canvas,
      tier,
      () => true,
    );
    assert.ok(localPlayer);
    const origin = [...rayOrigin];
    const x = parseFloat(rayOrigin.get("--trophy-ray-x"));
    const y = parseFloat(rayOrigin.get("--trophy-ray-y"));
    assert.ok(x > 85 && x < 115, "Rays center horizontally on the cup");
    assert.ok(y > 90 && y < 125, "Ray origin uses the completed cup-body pose");
    assert.ok(
      !artwork.has("data-rays-visible"),
      "Idle cups have no ray effect",
    );
    activeShine = undefined;
    localPlayer.play("Click");
    if (tier === "bronze")
      assert.equal(activeShine, undefined, "Bronze never starts Shine");
    assert.ok(
      !artwork.has("data-rays-visible"),
      "Opening does not reveal rays before the title starts",
    );
    let samples = 0;
    let silverRest;
    let silverSweepLeft;
    while (frames.size && samples++ < 360) {
      const [id, callback] = frames.entries().next().value;
      frames.delete(id);
      clock += 1000 / 60;
      callback(clock);
      assert.deepEqual(
        [...rayOrigin],
        origin,
        "Ray origin stays fixed throughout the cup bounce and framing change",
      );
      if (samples === 15)
        assert.ok(
          !artwork.has("data-rays-visible"),
          "Rays stay hidden during the cup-only lead-in",
        );
      if (samples === 31)
        assert.equal(
          artwork.get("data-rays-visible"),
          "true",
          "Rays fade in with the animated title",
        );
      if (tier === "silver" && [200, 296, 307].includes(samples)) {
        const pixels = canvas
          .getContext("2d")
          .getImageData(0, 0, 180, 180).data;
        if (samples === 200) silverRest = pixels;
        else {
          let litPixels = 0,
            totalX = 0;
          for (let y = 55; y < 89; y++)
            for (let x = 42; x < 133; x++) {
              const i = (y * 180 + x) * 4;
              assert.equal(
                pixels[i + 3],
                silverRest[i + 3],
                "Sweep preserves the cup silhouette",
              );
              if (pixels[i + 3] < 220 || pixels[i] - silverRest[i] < 16)
                continue;
              litPixels++;
              totalX += x;
            }
          assert.ok(litPixels > 40, "The sweep visibly brightens the metal");
          if (samples === 296) silverSweepLeft = totalX / litPixels;
          else {
            assert.ok(
              totalX / litPixels > silverSweepLeft + 20,
              "The bright band travels across the cup",
            );
            fs.writeFileSync(
              path.join(output, "silver-sweep.png"),
              canvas.toBuffer("image/png"),
            );
          }
        }
      }
      if (
        tier !== "bronze" &&
        (samples === 91 || samples === 211 || samples === 331)
      ) {
        const expectedPhase = tier === "silver" && samples === 211 ? 2 : 1.5;
        assert.ok(
          Math.abs(activeShine.time - expectedPhase) < 0.02,
          "Silver flashes every four seconds with a two-second rest; gold keeps the two-second cycle",
        );
      }
    }
    assert.equal(
      frames.size,
      tier === "bronze" ? 0 : 1,
      "Only gold and silver keep rendering after the title entrance",
    );
    assert.equal(
      artwork.get("data-rays-visible"),
      "true",
      "The completed celebration keeps its background",
    );
    if (tier === "bronze") {
      const titlePixels = canvas
        .getContext("2d")
        .getImageData(50, 16, 80, 24).data;
      assert.ok(
        titlePixels.some((value, index) => index % 4 === 3 && value > 200),
        "Bronze holds the title after its render loop stops",
      );
    }
    fs.writeFileSync(
      path.join(output, tier + "-title.png"),
      canvas.toBuffer("image/png"),
    );
    const beforeReplay = rayChanges.length;
    for (let replay = 0; replay < 3; replay++) {
      localPlayer.play("Click");
      for (let sample = 0; sample < 40; sample++) {
        const [id, callback] = frames.entries().next().value;
        frames.delete(id);
        clock += 1000 / 60;
        callback(clock);
        assert.equal(
          artwork.get("data-rays-visible"),
          "true",
          "Replay keeps the background visible during the title lead-in",
        );
        assert.equal(
          rayChanges.length,
          beforeReplay,
          "Replay does not toggle the background or interrupt its CSS rotation",
        );
      }
    }
    localPlayer.stop();
    assert.ok(
      !artwork.has("data-rays-visible"),
      "Restoring the thumbnail removes rays",
    );
    localPlayer.play("Click");
    assert.ok(
      !artwork.has("data-rays-visible"),
      "Reopening still waits for the first title entrance",
    );
    localPlayer.stop();
    expanded = false;
    canvas.offsetTop = 200;
    localPlayer.stop();
    assert.deepEqual(
      [...rayOrigin],
      origin,
      "Hidden thumbnails cannot move the selected trophy's ray center",
    );
    expanded = true;
    canvas.offsetTop = 20;
    localPlayer.dispose();
  }
  assert.equal(fileScripts, 1, "Local-file binary payload loads only once");
  rive.requestAnimationFrame = actualRAF;
  rive.cancelAnimationFrame = actualCancel;
  rive.LinearAnimationInstance = actualAnimation;
  console.log(
    "Real Rive palettes, idle margins, held titles, tier-specific Shine intervals, replay phase, visibility and player disposal passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
