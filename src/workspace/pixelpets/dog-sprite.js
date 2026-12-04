/*! pixelpets — Copyright (c) 2026 JOhnsonKC201 (MIT). See licenses/pixelpets.txt.
 * v0.3.0 breed palettes, sit and play-bow sprites, and tail shapes from
 * src/dog-sprite.js and src/renderer.js at 88245a86c182ee79ef0cf999230d9d8c7d4660d5.
 * Adapted to the HWorkTime canvas and module imports.
 */
import { CELL, ellipse, setCell, triangle } from "./cat-sprite.js";

export const DEFAULT_DOG_BREED = "Black Lab";

// ---- breed palettes ---------------------------------------------------------
// Dog noses are overwhelmingly black or liver, never the pink a cat gets, so the
// `nose` values here run dark on purpose. `tongue` is dog-only (panting).
export const DOG_PATTERNS = [
  {
    name: "Golden Retriever",
    coat: "#e0a95c",
    mark: "#c98f42",
    white: "#f4e0bb",
    patch: "#e0a95c",
    eye: "#6b4423",
    nose: "#2c2320",
    inner: "#c98f7a",
    outline: "#7a5326",
    tongue: "#e8747f",
  },
  {
    name: "Shiba Inu",
    coat: "#dd8a45",
    mark: "#c06f2e",
    white: "#f7efe0",
    patch: "#dd8a45",
    eye: "#4a3222",
    nose: "#241d1a",
    inner: "#d69a86",
    outline: "#6f3f18",
    tongue: "#e8747f",
  },
  {
    name: "Corgi",
    coat: "#e2984d",
    mark: "#c67b32",
    white: "#faf3e6",
    patch: "#e2984d",
    eye: "#4a3222",
    nose: "#241d1a",
    inner: "#d99e8b",
    outline: "#6d4118",
    tongue: "#e8747f",
  },
  {
    name: "Beagle",
    coat: "#d9a463",
    mark: "#33302e",
    white: "#f8f4ea",
    patch: "#b06a2c",
    eye: "#4a3222",
    nose: "#241d1a",
    inner: "#cf9583",
    outline: "#4a3520",
    tongue: "#e8747f",
  },
  {
    name: "Siberian Husky",
    coat: "#9aa6b4",
    mark: "#333a44",
    white: "#f6f8fb",
    patch: "#9aa6b4",
    eye: "#6db4d6",
    nose: "#20242a",
    inner: "#b9a0a4",
    outline: "#242a33",
    tongue: "#e8747f",
  },
  {
    name: "Dalmatian",
    coat: "#f4f3ef",
    mark: "#2b2d33",
    white: "#ffffff",
    patch: "#f4f3ef",
    eye: "#5a4433",
    nose: "#20222a",
    inner: "#e0b6b6",
    outline: "#6e6a63",
    tongue: "#e8747f",
  },
  {
    name: "German Shepherd",
    coat: "#c98f45",
    mark: "#2f2a26",
    white: "#dcb277",
    patch: "#c98f45",
    eye: "#4a3222",
    nose: "#1e1a18",
    inner: "#c08e7c",
    outline: "#3d2f1e",
    tongue: "#e8747f",
  },
  {
    name: "Border Collie",
    coat: "#f4f2ec",
    mark: "#2b2d33",
    white: "#ffffff",
    patch: "#2b2d33",
    eye: "#5a4433",
    nose: "#20222a",
    inner: "#dcb2b2",
    outline: "#6b665f",
    tongue: "#e8747f",
  },
  {
    name: "Dachshund",
    coat: "#8a4f28",
    mark: "#6b3a1c",
    white: "#a86a38",
    patch: "#8a4f28",
    eye: "#4a3222",
    nose: "#211a16",
    inner: "#b5837a",
    outline: "#3a2010",
    tongue: "#e8747f",
  },
  {
    name: "Pug",
    coat: "#e3c489",
    mark: "#33302e",
    white: "#eed9ae",
    patch: "#e3c489",
    eye: "#3f2c1f",
    nose: "#221e1c",
    inner: "#cfa192",
    outline: "#6e5730",
    tongue: "#e8747f",
  },
  {
    name: "Black Lab",
    coat: "#2f3138",
    mark: "#25272d",
    white: "#2f3138",
    patch: "#2f3138",
    eye: "#8a6a3a",
    nose: "#16181c",
    inner: "#6a4c52",
    outline: "#15171b",
    tongue: "#e8747f",
  },
  {
    name: "Poodle",
    coat: "#f0ece2",
    mark: "#ddd6c6",
    white: "#fbf8f1",
    patch: "#f0ece2",
    eye: "#4a3a2c",
    nose: "#22201e",
    inner: "#e2bcbc",
    outline: "#948d7e",
    tongue: "#e8747f",
  },
  {
    name: "Australian Shepherd",
    coat: "#9d9ba0",
    mark: "#3a3a42",
    white: "#f4f2ee",
    patch: "#a9702f",
    eye: "#6db4d6",
    nose: "#20222a",
    inner: "#c9a5a5",
    outline: "#33333c",
    tongue: "#e8747f",
  },
  {
    name: "Chihuahua",
    coat: "#dcb783",
    mark: "#c39a63",
    white: "#f2e4ca",
    patch: "#dcb783",
    eye: "#3f2c1f",
    nose: "#231d1a",
    inner: "#d6a794",
    outline: "#8a6636",
    tongue: "#e8747f",
  },
];

// Build archetypes. `ear`, `tail` and `legLen` do most of the visual work.
const DOG_BUILDS = {
  retriever: {
    bodyW: 1.1,
    headRx: 6.7,
    headRy: 5.5,
    ear: "floppy",
    tail: "feather",
    fluff: true,
    marking: "solid",
  },
  spitz: {
    bodyW: 1.0,
    headRx: 6.2,
    headRy: 5.3,
    ear: "perk",
    tail: "curl",
    snoutRx: 3.2,
    marking: "solid",
  },
  dwarf: {
    bodyW: 1.14,
    headRx: 6.6,
    headRy: 5.5,
    ear: "big",
    tail: "stub",
    legLen: 0.58,
    marking: "solid",
  },
  hound: {
    bodyW: 1.02,
    headRx: 6.4,
    headRy: 5.4,
    ear: "long",
    tail: "straight",
    brows: true,
    marking: "tri",
  },
  working: {
    bodyW: 1.12,
    headRx: 6.8,
    headRy: 5.6,
    ear: "perk",
    tail: "curl",
    snoutDark: true,
    fluff: true,
    marking: "mask",
  },
  spotted: {
    bodyW: 1.04,
    headRx: 6.4,
    headRy: 5.3,
    ear: "floppy",
    tail: "straight",
    marking: "spots",
  },
  shepherd: {
    bodyW: 1.08,
    headRx: 6.6,
    headRy: 5.5,
    ear: "big",
    tail: "plume",
    snoutDark: true,
    brows: true,
    marking: "saddle",
  },
  collie: {
    bodyW: 1.0,
    headRx: 6.3,
    headRy: 5.3,
    ear: "semi",
    tail: "plume",
    fluff: true,
    marking: "patch",
  },
  longdog: {
    bodyW: 1.2,
    headRx: 5.9,
    headRy: 4.9,
    ear: "long",
    tail: "straight",
    legLen: 0.5,
    snoutRx: 3.9,
    snoutRy: 2.6,
    marking: "solid",
  },
  brachy: {
    bodyW: 1.16,
    headRx: 7.0,
    headRy: 5.8,
    ear: "rose",
    tail: "curl",
    snoutRx: 2.6,
    snoutRy: 2.0,
    snoutY: 11.2,
    snoutDark: true,
    eyeRx: 2.3,
    eyeRy: 2.4,
    marking: "solid",
  },
  labrador: {
    bodyW: 1.12,
    headRx: 6.7,
    headRy: 5.5,
    ear: "floppy",
    tail: "straight",
    marking: "solid",
  },
  poodle: {
    bodyW: 1.02,
    headRx: 6.3,
    headRy: 5.4,
    ear: "round",
    tail: "plume",
    fluff: true,
    marking: "curly",
  },
  merledog: {
    bodyW: 1.06,
    headRx: 6.5,
    headRy: 5.4,
    ear: "floppy",
    tail: "plume",
    fluff: true,
    marking: "merle",
  },
  toy: {
    bodyW: 0.82,
    headRx: 6.0,
    headRy: 5.4,
    ear: "big",
    tail: "curl",
    snoutRx: 2.7,
    snoutRy: 2.3,
    eyeRx: 2.3,
    eyeRy: 2.4,
    marking: "solid",
  },
};

//  Golden     Shiba    Corgi    Beagle   Husky      Dalmatian  Shepherd    Collie    Dachshund  Pug       Lab         Poodle    Aussie      Chihuahua
export const DOG_PATTERN_BUILD = [
  "retriever",
  "spitz",
  "dwarf",
  "hound",
  "working",
  "spotted",
  "shepherd",
  "collie",
  "longdog",
  "brachy",
  "labrador",
  "poodle",
  "merledog",
  "toy",
];

export function dogBuildFor(index) {
  return DOG_BUILDS[DOG_PATTERN_BUILD[index]];
}

// ---- sitting dog ------------------------------------------------------------
// Parametric like composeSit: a build descriptor B varies the silhouette so each
// breed is a different DOG, not a palette swap.
//   B = { bodyW, headRx, headRy, snoutRx, snoutRy, snoutY, ear, legLen,
//         eyeRx, eyeRy, brows, fluff, marking }
export function composeSitDog(B) {
  B = B || {};
  const CX = 12;
  const bw = B.bodyW || 1;
  // Head deliberately SMALLER than the cat's relative to the body. An oversized
  // round skull is what makes a small pixel quadruped read as a meerkat or a
  // teddy; a dog's head is roughly a third of its seated height.
  const headRx = B.headRx || 5.6,
    headRy = B.headRy || 4.7;
  const headY = 6.8;
  const snoutRx = B.snoutRx || 3.3,
    snoutRy = B.snoutRy || 2.8;
  const snoutY = B.snoutY == null ? 10.6 : B.snoutY;
  const ear = B.ear || "floppy";
  const legLen = B.legLen == null ? 1 : B.legLen;
  const eRx = B.eyeRx || 1.7,
    eRy = B.eyeRy || 1.8;
  const fluff = !!B.fluff;

  // --- body: rump, then a BROAD chest, then a neck ---------------------------
  // The chest is the tell. A cat's sitting silhouette tapers to a narrow front;
  // a dog's flares out. The neck sits LOW so it never swallows the muzzle - that
  // was what flattened the face into a cat's in the first pass.
  ellipse(CX, 25.6, 7.7 * bw, 4.4, "C"); // haunch / seated rump
  ellipse(CX, 20.0, 5.9 * bw, 6.2, "C"); // chest (wider than the cat's 5.2)
  ellipse(CX, 15.2, 3.7 * bw, 3.0, "C"); // neck
  if (fluff) {
    ellipse(CX - 5.2 * bw, 18.0, 2.2, 3.2, "C");
    ellipse(CX + 5.2 * bw, 18.0, 2.2, 3.2, "C");
  } // shoulder floof

  // --- hanging ears go BEHIND the skull so they read as attached -------------
  // They must extend clearly BELOW the jaw or they just look like a lumpy head.
  const earOx = headRx - 0.6;
  if (ear === "floppy" || ear === "long" || ear === "round") {
    const drop = ear === "long" ? 5.6 : ear === "round" ? 3.6 : 4.4;
    const eyC = ear === "long" ? 10.4 : ear === "round" ? 7.6 : 9.0;
    const exr = ear === "round" ? 2.6 : 2.2;
    ellipse(CX - earOx, eyC, exr, drop, "K");
    ellipse(CX + earOx, eyC, exr, drop, "K");
  }

  // --- skull ---------------------------------------------------------------
  ellipse(CX, headY, headRx, headRy, "C");

  // --- perked ears sit ON TOP of the skull ---------------------------------
  // Dog perk-ears are broader at the base and less needle-like than a cat's.
  if (ear === "perk" || ear === "semi" || ear === "big") {
    const ew = ear === "big" ? 2.9 : 2.5,
      eo = ear === "big" ? 3.9 : 3.6;
    const apex = ear === "big" ? -1.6 : ear === "semi" ? 0.6 : -0.6;
    triangle(CX - eo - 0.6, apex, CX - eo - ew, 7.4, CX - eo + ew, 5.6, "K");
    triangle(CX + eo + 0.6, apex, CX + eo + ew, 7.4, CX + eo - ew, 5.6, "K");
    const iw = ew * 0.5;
    triangle(
      CX - eo - 0.4,
      apex + 2.0,
      CX - eo - iw,
      6.9,
      CX - eo + iw,
      5.8,
      "I",
    );
    triangle(
      CX + eo + 0.4,
      apex + 2.0,
      CX + eo + iw,
      6.9,
      CX + eo - iw,
      5.8,
      "I",
    );
    // semi-perk (collie / shiba): the top third folds forward over itself
    if (ear === "semi") {
      ellipse(CX - eo - 0.2, apex + 1.2, 1.7, 1.3, "K");
      ellipse(CX + eo + 0.2, apex + 1.2, 1.7, 1.3, "K");
    }
  }
  // rose ear (pug/bulldog): a small folded nub tucked high on the skull
  if (ear === "rose") {
    ellipse(CX - headRx + 0.8, 3.8, 1.8, 1.9, "K");
    ellipse(CX + headRx - 0.8, 3.8, 1.8, 1.9, "K");
  }

  // --- THE SNOUT: the single most important dog cue -------------------------
  // Drawn after the skull, centred low enough that its lower arc breaks the
  // skull's silhouette. The carve pass at the bottom of this function then traces
  // a jaw line around it, which is what actually sells the protrusion at 4px/cell.
  ellipse(CX, snoutY, snoutRx, snoutRy, "W");
  if (B.snoutDark)
    ellipse(CX, snoutY - snoutRy * 0.2, snoutRx * 0.95, snoutRy * 0.78, "K"); // muzzle mask (shepherd/husky/pug)

  // nose: big, dark, and parked at the TIP of the snout, not up on the face
  const noseY = snoutY - snoutRy * 0.3;
  ellipse(CX, noseY, 1.6, 1.1, "N");

  // mouth: carved to '.' so outlineHalo() paints it dark on ANY coat, including
  // solid blacks where a drawn line would vanish. A shallow dog grin, not a cat's
  // tight w-mouth: a short stem under the nose, then two flares.
  const my = Math.round(noseY + 1.4);
  setCell(CX, my, ".");
  setCell(CX - 1, my + 1, ".");
  setCell(CX + 1, my + 1, ".");
  setCell(CX - 2, my + 1, ".");
  setCell(CX + 2, my + 1, ".");

  // --- eyes ----------------------------------------------------------------
  // Set wide and high on the skull, ABOVE the muzzle line, which is what gives a
  // dog its forward-facing look. Smaller than the cat's - big round eyes read as
  // kitten, not canine.
  const eyeY = headY - 0.6;
  ellipse(CX - 3.0, eyeY, eRx, eRy, "E");
  ellipse(CX + 3.0, eyeY, eRx, eRy, "E");
  // tan "eyebrow" pips - a strong breed cue on shepherds, beagles, rotties
  if (B.brows) {
    ellipse(CX - 3.0, eyeY - 2.5, 1.3, 0.9, "X");
    ellipse(CX + 3.0, eyeY - 2.5, 1.3, 0.9, "X");
  }

  // --- front legs + paws ----------------------------------------------------
  // legLen shrinks for the dwarf breeds (corgi, dachshund) - short legs are the
  // whole point of those silhouettes, so they scale rather than just recolour.
  const pawY = 28.4;
  const legRy = 5.0 * legLen,
    legCy = pawY - legRy * 0.84;
  ellipse(CX - 2.3, legCy, 1.8, legRy, "C");
  ellipse(CX + 2.3, legCy, 1.8, legRy, "C");
  ellipse(CX - 2.3, pawY, 2.1, 1.7, "W", ["C"]);
  ellipse(CX + 2.3, pawY, 2.1, 1.7, "W", ["C"]);

  // --- chest blaze ----------------------------------------------------------
  // Most dogs carry a lighter bib; on solid coats white==coat so this is a no-op.
  ellipse(CX, 20.5, fluff ? 3.0 : 2.4, 4.8, "W", ["C"]);

  applyMarking(B.marking, {
    cx: CX,
    top: 14.0,
    bot: 29.0,
    w: 6.6 * bw,
    headY,
    headRx,
  });

  // --- carve separations LAST so the halo traces them on every coat ----------
  // This is the only way internal edges survive on solid blacks, where every
  // drawn line is the same colour as the coat.
  carveJaw(CX, snoutY, snoutRx, snoutRy);
  if (ear === "floppy" || ear === "long" || ear === "round") {
    // seam each hanging ear off the cheek so it reads as a separate flap
    const seamTop = Math.round(headY - 1),
      seamBot = Math.round(headY + headRy + 1.6);
    for (let r = seamTop; r <= seamBot; r++) {
      setCell(Math.round(CX - earOx + 2.0), r, ".");
      setCell(Math.round(CX + earOx - 2.0), r, ".");
    }
  }
  for (let r = 22; r <= 29; r++) setCell(CX, r, "."); // between the front legs
  for (let r = 24; r <= 29; r++) {
    setCell(CX - 5, r, ".");
    setCell(CX + 5, r, ".");
  } // leg vs haunch
  setCell(CX - 2, 29, ".");
  setCell(CX + 2, 29, "."); // toe splits
}

// Trace the underside of the muzzle so it reads as a volume standing proud of the
// skull rather than a paler patch painted on a flat face. Used by every pose.
function carveJaw(cx, sy, srx, sry) {
  const wide = Math.round(srx + 0.4);
  for (let dc = -wide; dc <= wide; dc++) {
    const t = dc / (wide || 1);
    const r = Math.round(sy + sry * Math.sqrt(Math.max(0, 1 - t * t)) + 0.9);
    setCell(cx + dc, r, ".");
  }
}

// ---- breed markings ---------------------------------------------------------
// Each is a distinct coat STRUCTURE, applied over the built body. Positions are
// RELATIVE to a body box the calling pose describes, so the same breed composes
// correctly whether it is sitting, bowing, curled or begging - absolute grid
// coordinates would only ever be right for one pose.
//   box = { cx, top, bot, w, headY, headRx }   (top/bot bound the torso+rump)
function applyMarking(kind, box) {
  if (!kind || kind === "solid" || !box) return;
  const { cx, top, bot, w } = box;
  const headY = box.headY == null ? top - 4 : box.headY;
  const headRx = box.headRx || 5.4;
  const H = Math.max(1, bot - top);
  const y = (f) => top + H * f; // fraction down the torso
  const x = (f) => cx + w * f; // fraction across the half-width

  if (kind === "spots") {
    // dalmatian
    const pips = [
      [-0.62, 0.16],
      [-0.3, 0.44],
      [0.52, 0.28],
      [0.7, 0.62],
      [-0.66, 0.72],
      [0.24, 0.06],
      [0.66, 0.02],
      [-0.1, 0.86],
      [0.34, 0.8],
      [-0.44, 0.32],
    ];
    for (const [fx, fy] of pips)
      ellipse(x(fx), y(fy), 1.2, 1.2, "K", ["C", "W"]);
    ellipse(cx - headRx * 0.72, headY - 0.4, 1.4, 1.3, "K", ["C"]);
  } else if (kind === "saddle") {
    // german shepherd: dark cape over the back
    // A cape, not a coat of paint: it stops well short of the chest and the legs,
    // otherwise the whole dog just turns black and the breed stops reading.
    for (let r = Math.round(y(0.02)); r <= Math.round(y(0.68)); r++) {
      const t = (r - y(0.02)) / Math.max(1, y(0.68) - y(0.02));
      const half = w * (1.02 - t * 0.3);
      for (let c = Math.round(cx - half); c <= Math.round(cx + half); c++)
        setCell(c, r, "K");
    }
    ellipse(cx, y(0.42), w * 0.4, H * 0.36, "C", ["K"]); // chest stays light under the cape
  } else if (kind === "tri") {
    // beagle / bernese: dark back + tan points
    for (let r = Math.round(y(0.0)); r <= Math.round(y(0.46)); r++) {
      const half = w * 0.98;
      for (let c = Math.round(cx - half); c <= Math.round(cx + half); c++)
        setCell(c, r, "K");
    }
    ellipse(cx, y(0.34), w * 0.44, H * 0.34, "W", ["K"]);
    ellipse(x(-0.8), y(0.72), 1.8, 2.0, "X", ["C", "K"]);
    ellipse(x(0.8), y(0.72), 1.8, 2.0, "X", ["C", "K"]);
  } else if (kind === "merle") {
    // australian shepherd: mottled patches
    const blots = [
      [-0.72, 0.1],
      [0.62, 0.26],
      [-0.46, 0.62],
      [0.44, 0.76],
      [-0.14, 0.02],
      [0.78, 0.56],
      [-0.8, 0.86],
    ];
    for (const [fx, fy] of blots) ellipse(x(fx), y(fy), 1.8, 1.5, "K", ["C"]);
    ellipse(cx + headRx * 0.66, headY - 0.2, 1.9, 1.8, "K", ["C"]);
  } else if (kind === "mask") {
    // husky: dark cap + goggle stripes
    ellipse(cx, headY - 2.0, headRx * 0.94, 2.5, "K", ["C"]);
    ellipse(cx - headRx * 0.8, headY + 1.0, 1.3, 2.3, "K", ["C"]);
    ellipse(cx + headRx * 0.8, headY + 1.0, 1.3, 2.3, "K", ["C"]);
  } else if (kind === "patch") {
    // border collie / cow-patch
    ellipse(x(-0.84), y(0.24), 2.7, H * 0.3, "K", ["C", "W"]);
    ellipse(x(0.78), y(0.7), 2.5, H * 0.22, "K", ["C", "W"]);
    ellipse(cx + headRx * 0.7, headY - 0.4, 2.2, 2.2, "K", ["C"]);
  } else if (kind === "points") {
    // rottweiler/dobie tan points, no cape
    ellipse(cx, y(0.4), w * 0.34, H * 0.26, "X", ["C", "K"]);
    ellipse(x(-0.36), y(0.98), 1.9, 1.6, "X", ["C", "W"]);
    ellipse(x(0.36), y(0.98), 1.9, 1.6, "X", ["C", "W"]);
  } else if (kind === "curly") {
    // poodle: scalloped rim reads as curls
    // Nick the silhouette rather than dotting the middle - a curly coat shows at
    // this size as a bumpy OUTLINE, and stray interior dots just look like dirt.
    const rim = [
      [-0.96, 0.08],
      [0.96, 0.08],
      [-1.0, 0.4],
      [1.0, 0.4],
      [-0.88, 0.72],
      [0.88, 0.72],
      [-0.66, 0.96],
      [0.66, 0.96],
    ];
    for (const [fx, fy] of rim) ellipse(x(fx), y(fy), 1.6, 1.6, "C");
    for (const [fx, fy] of rim)
      setCell(Math.round(x(fx)), Math.round(y(fy)), ".");
  }
}

// ---- play bow (the dog answer to the cat's hunting crouch) -------------------
// Front end flat on the floor, elbows down, rump HIGH, tail up. This is the
// universal canine play invitation, so it is what the dog does when it wants to
// chase the cursor or start a game of fetch.
export function composeBowDog(B) {
  B = B || {};
  const bw = B.bodyW || 1;
  const ear = B.ear || "floppy";
  // 30x22, drawn in three-quarter profile facing LEFT. The whole read depends on
  // one silhouette: a steep diagonal from a high rump down to a chest flat on the
  // floor. Keep the rump strictly above the shoulders or it collapses into a loaf.
  ellipse(22.0, 6.6, 4.8 * bw, 4.4, "C"); // raised rump - the highest mass
  ellipse(16.0, 11.4, 5.0 * bw, 3.4, "C"); // back, raking steeply down to the front
  ellipse(10.0, 15.6, 4.2, 3.0, "C"); // shoulders, pressed flat to the floor
  // tail flagged straight UP off the rump - with the chest down, this is the
  // unmistakable read of a play bow rather than a dog simply lying down
  for (let a = 0; a < 5; a++)
    ellipse(
      24.6 + a * 0.8,
      4.4 - a * 1.05,
      1.5 - a * 0.12,
      1.5 - a * 0.12,
      "C",
    );
  // rear legs folded under the hiked rump
  ellipse(23.0, 14.6, 2.1, 4.2, "C");
  ellipse(23.0, 18.4, 2.3, 1.6, "W", ["C"]);
  // front legs stretched FORWARD along the ground - the giveaway of a play bow
  ellipse(7.0, 17.6, 3.6, 1.7, "C");
  ellipse(3.8, 18.0, 2.0, 1.5, "W", ["C"]);
  ellipse(10.6, 18.2, 3.2, 1.6, "C");
  ellipse(7.8, 18.6, 1.9, 1.4, "W", ["C"]);
  if (ear === "floppy" || ear === "long" || ear === "round") {
    ellipse(7.2, 16.2, 1.9, 3.2, "K"); // ear swings forward and hangs
  }
  ellipse(5.4, 14.6, 3.9, 3.4, "C"); // head, dropped to the floor
  if (ear === "perk" || ear === "semi" || ear === "big") {
    triangle(3.8, 9.4, 2.4, 13.6, 6.4, 12.6, "K");
    triangle(7.4, 9.2, 6.2, 13.4, 10.0, 12.4, "K");
  }
  ellipse(15.0, 14.4, 4.2, 1.7, "W", ["C"]); // pale belly line along the underside
  applyMarking(B.marking, {
    cx: 16.0,
    top: 7.0,
    bot: 17.5,
    w: 5.6 * bw,
    headY: 14.6,
    headRx: 3.9,
  });
  ellipse(2.5, 16.2, 2.4, 1.9, "W"); // snout laid flat on the ground
  ellipse(1.5, 15.8, 1.3, 1.0, "N");
  ellipse(6.0, 13.6, 1.6, 1.7, "E"); // one visible eye, looking up at you
  if (B.brows) ellipse(6.2, 11.4, 1.2, 0.8, "X");
  carveJaw(2.5, 16.2, 2.4, 1.9);
  for (let r = 13; r <= 19; r++) setCell(20, r, "."); // seam the rear leg off the rump
}

export function drawDogTongue(g, sp, t, color) {
  const mx = sp.muzzle.x,
    my = sp.muzzle.y;
  const lol = 3 + Math.sin(t / 260) * 1.6; // the tongue bobs with the breath
  const w = 5,
    h = 4 + lol;
  g.fillStyle = "rgb(90,32,40)"; // dark rim so it reads on any coat
  g.fillRect(
    Math.round(mx - w / 2) - 1,
    Math.round(my + 2),
    w + 2,
    Math.round(h) + 1,
  );
  g.fillStyle = color;
  g.fillRect(Math.round(mx - w / 2), Math.round(my + 2), w, Math.round(h));
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.fillRect(Math.round(mx - 1), Math.round(my + 4), 1, Math.round(h) - 3); // centre crease
}

const TAIL_SHAPE = {
  straight: {
    n: 8,
    len: 0.055,
    rest: [-0.55, -0.45, -0.36, -0.28, -0.22, -0.16, -0.1, -0.05],
    thick: 7,
    taper: 3.2,
  },
  feather: {
    n: 9,
    len: 0.052,
    rest: [-0.7, -0.62, -0.55, -0.48, -0.42, -0.36, -0.3, -0.24, -0.18],
    thick: 9,
    taper: 4.6,
  },
  plume: {
    n: 9,
    len: 0.05,
    rest: [-0.95, -0.88, -0.8, -0.72, -0.64, -0.56, -0.48, -0.4, -0.32],
    thick: 8.5,
    taper: 4.2,
  },
  curl: {
    n: 9,
    len: 0.048,
    rest: [-1.3, -1.55, -1.85, -2.2, -2.6, -3.0, -3.4, -3.8, -4.15],
    thick: 7.5,
    taper: 3.4,
  },
  stub: {
    n: 4,
    len: 0.045,
    rest: [-0.85, -0.7, -0.55, -0.42],
    thick: 8,
    taper: 3.0,
  },
};

export function drawDogTail(ctx, t, pal, petting, mood, shape) {
  const S = TAIL_SHAPE[shape];
  const baseX = 24 * CELL * 0.19,
    baseY = -30 * CELL * 0.3;
  const segLen = 30 * CELL * S.len;
  // Wag rate and amplitude both ride the mood: a calm dog sways, an excited one
  // whips. `wagBoost` spikes on greetings, treats and a caught ball.
  const excite = Math.min(mood + (petting ? 0.55 : 0), 1.6);
  const rate = 260 - excite * 130;
  const amp = (0.2 + excite * 0.34) * (petting ? 1.25 : 1);
  const wag = Math.sin(t / rate) * amp;
  const pts = [[baseX, baseY]];
  let x = baseX,
    y = baseY,
    dev = 0;
  for (let i = 0; i < S.n; i++) {
    const w = (i + 1) / S.n;
    dev += wag * w * w * 0.9; // the whole tail swings from the base
    const ang = S.rest[i] + dev;
    x += Math.cos(ang) * segLen;
    y = Math.min(y + Math.sin(ang) * segLen, -2);
    pts.push([x, y]);
  }
  let reach = 0;
  for (const p of pts) reach = Math.max(reach, Math.abs(p[0] - baseX));
  if (reach > 52) {
    const f = 52 / reach;
    for (const p of pts) p[0] = baseX + (p[0] - baseX) * f;
  }
  const sm = [pts[0]];
  let px = pts[0][0],
    py = pts[0][1];
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2,
      my = (pts[i][1] + pts[i + 1][1]) / 2;
    for (let k = 1; k <= 4; k++) {
      const u = k / 4,
        v = 1 - u;
      sm.push([
        v * v * px + 2 * v * u * pts[i][0] + u * u * mx,
        v * v * py + 2 * v * u * pts[i][1] + u * u * my,
      ]);
    }
    px = mx;
    py = my;
  }
  sm.push(pts[pts.length - 1]);
  const n = sm.length - 1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const pass of [0, 1]) {
    for (let j = 0; j < n; j++) {
      const f = (j + 0.5) / n;
      ctx.strokeStyle = pass === 0 ? pal.O : f > 0.8 ? pal.W : pal.C;
      ctx.lineWidth = S.thick - S.taper * f + (pass === 0 ? 3 : 0);
      ctx.beginPath();
      ctx.moveTo(sm[j][0], sm[j][1]);
      ctx.lineTo(sm[j + 1][0], sm[j + 1][1]);
      ctx.stroke();
    }
  }
}
