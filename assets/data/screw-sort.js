"use strict";
WorkTimeApp.data.screwSort = (() => {
  // Polygon coordinates are fractions of the cut blank. The very same outline
  // determines the painted face, center of mass and coverage of lower screws.
  const outlines = {
    r: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    l: [
      [0, 0],
      [1, 0],
      [1, 0.58],
      [0.44, 0.58],
      [0.44, 1],
      [0, 1],
    ],
    t: [
      [0, 0],
      [1, 0],
      [1, 0.6],
      [0.65, 0.6],
      [0.65, 1],
      [0.35, 1],
      [0.35, 0.6],
      [0, 0.6],
    ],
    h: [
      [0.13, 0],
      [0.87, 0],
      [1, 0.43],
      [0.86, 1],
      [0.14, 1],
      [0, 0.57],
    ],
    b: [
      [0, 0],
      [0.32, 0],
      [0.4, 0.22],
      [0.6, 0.22],
      [0.68, 0],
      [1, 0],
      [1, 1],
      [0.68, 1],
      [0.6, 0.78],
      [0.4, 0.78],
      [0.32, 1],
      [0, 1],
    ],
    z: [
      [0, 0],
      [0.58, 0],
      [0.58, 0.1],
      [1, 0.1],
      [1, 1],
      [0.42, 1],
      [0.42, 0.61],
      [0, 0.61],
    ],
  };
  function centroid(points) {
    let crossSum = 0,
      x = 0,
      y = 0;
    points.forEach(([ax, ay], i) => {
      const [bx, by] = points[(i + 1) % points.length];
      const cross = ax * by - bx * ay;
      crossSum += cross;
      x += (ax + bx) * cross;
      y += (ay + by) * cross;
    });
    return { x: x / (3 * crossSum), y: y / (3 * crossSum) };
  }
  // Rows run from the front of the frame to the back. Each piece gives its
  // width, optional lowercase cut, then screw colors from left to right. A dash is air.
  function frame(id, queue, rows) {
    const boards = [],
      screws = [];
    let width = 0;
    rows.forEach((row, depth) => {
      let left = 0;
      for (const piece of row.split(" ")) {
        const span = Number(piece[0]) * 54,
          hasCut = Object.hasOwn(outlines, piece[1]),
          shape = hasCut ? piece[1] : "r",
          colors = piece.slice(hasCut ? 2 : 1);
        if (colors !== "-") {
          const board = {
            x: left + 2,
            y: depth * 49 + 4,
            w: span - 4,
            h: 60,
            depth,
            shape,
            outline: outlines[shape],
            center: centroid(outlines[shape]),
            screws: [],
          };
          for (let index = 0; index < colors.length; index++) {
            const fraction =
              colors.length === 1
                ? 0.5
                : 0.16 + (0.68 * index) / (colors.length - 1);
            board.screws.push(screws.length);
            screws.push({
              board: boards.length,
              color: colors[index],
              x: board.x + Math.round(board.w * fraction),
              y:
                board.y +
                (depth === 0
                  ? 29
                  : index === 1 && colors.length === 3
                    ? 36
                    : 8),
            });
          }
          boards.push(board);
        }
        left += span;
      }
      width = Math.max(width, left);
    });
    return {
      id,
      queue: [...queue],
      boards,
      screws,
      width,
      height: 68 + (rows.length - 1) * 49,
    };
  }
  const previousLevels = [
    frame("first", "ABC", ["1- 2lCA 1-", "2hAB 2tBC", "1- 2bABC 1-"]),
    frame("fork", "ABCD", ["2hD 2zDC", "1B 2lCA 1C", "2bBA 2tDAB"]),
    frame("reserve", "ABCDE", [
      "2tEA 2bDC",
      "1E 2zDBA 1B",
      "2lEC 2hCA",
      "1- 2DB 1-",
    ]),
    frame("routes", "ABCDEFAB", [
      "2AB 2tDE 2hCA",
      "1F 2lCA 2bCD 1B",
      "2hFB 2zAA 2tBE",
      "1B 2bBD 2lEA 1F",
    ]),
    frame("lattice", "ABCDEFGCFADEBG", [
      "1- 2lDC 2EA 2bAA 1-",
      "2hCB 4tBF 2lCB",
      "3bCA 2FG 3zEG",
      "1G 3lFG 3hDD 1F",
      "2BF 2hAC 2tED 2bEC",
      "1- 2tAG 2zEF 2DB 1-",
      "2- 2DE 2BG 2-",
    ]),
    frame("last-slot", "ABCDEFGHCFAGEBDH", [
      "2hBA 2lEC 2FD 2tBD",
      "1A 3bCA 3lFG 1B",
      "2ED 2hFC 2tFA 2zFG",
      "3lEH 2GE 3bCE",
      "1G 2tHB 2hCF 2HH 1A",
      "2zAE 4tGH 2lGC",
      "1- 2DD 2bBB 2hHD 1-",
    ]),
  ];
  // Each pattern is cut from a 100 × 100 blank. The rounded contours are
  // shared by the acrylic face, the pin hit test and the gravity calculation.
  const rounded = (coords) => {
    let points = coords.split(" ").map((pair) => pair.split(",").map(Number));
    for (let pass = 0; pass < 3; pass++) {
      const cut = [];
      points.forEach(([x, y], i) => {
        const [u, v] = points[(i + 1) % points.length];
        cut.push(
          [0.75 * x + 0.25 * u, 0.75 * y + 0.25 * v],
          [0.25 * x + 0.75 * u, 0.25 * y + 0.75 * v],
        );
      });
      points = cut;
    }
    return points;
  };
  function pattern(edge, pins, ...windows) {
    return {
      edge: rounded(edge),
      pins: pins.split(" ").map((p) => p.split(",").map(Number)),
      windows: windows.map(rounded),
    };
  }
  const patterns = {
    bear: pattern(
      "4,14 12,1 31,0 36,13 64,13 69,0 88,1 96,14 92,30 83,33 90,55 88,70 100,85 92,99 73,99 63,90 37,90 27,99 8,99 0,85 12,70 10,55 17,33 8,30",
      "22,19 78,19 50,69",
    ),
    frame: pattern(
      "0,0 50,0 100,0 100,50 100,100 50,100 0,100 0,50",
      "20,20 80,21 50,86",
      "27,25 50,25 73,25 73,50 73,73 50,73 27,73 27,50",
    ),
    blossom: pattern(
      "47,16 55,2 74,0 87,10 83,31 96,35 102,51 93,66 74,67 76,85 62,99 46,94 39,78 28,92 9,88 4,72 15,57 1,49 0,32 13,21 33,30 31,16 37,9",
      "22,38 73,23 57,78",
    ),
    bow: pattern(
      "0,3 18,0 44,33 56,33 82,0 100,3 94,46 100,97 80,100 57,68 43,68 19,100 0,96 7,48",
      "20,38 80,39 50,50",
    ),
    wing: pattern(
      "1,67 5,28 29,4 53,0 70,13 63,30 84,19 100,30 93,57 70,78 37,92 8,100",
      "26,40 76,47 28,75",
    ),
    leaf: pattern(
      "1,80 5,45 27,15 64,0 99,2 95,42 72,76 40,97 8,100",
      "25,66 74,26 51,53",
    ),
    star: pattern(
      "50,-6 66,26 103,32 77,57 84,98 50,80 16,98 23,57 -3,32 34,26",
      "27,44 72,44 50,69",
    ),
    ribbon: pattern(
      "0,0 100,0 100,35 68,39 67,91 53,102 33,94 32,39 0,35",
      "20,18 80,18 50,78",
    ),
    heart: pattern(
      "50,22 61,4 82,0 99,12 103,38 93,59 50,100 7,59 -3,38 1,12 18,0 39,4",
      "25,30 75,30 50,67",
    ),
    bead: pattern("0,0 100,0 100,100 0,100", "22,46 78,46 50,73"),
    crescent: pattern("85,3 54,0 22,12 4,36 2,62 16,85 41,99 72,97 95,81 66,83 44,70 35,50 40,30 55,13", "25,32 30,76 62,91"),
    tail: pattern("0,4 28,9 49,32 69,10 99,1 93,35 68,60 58,72 68,96 32,96 42,71 28,58 8,36", "20,24 80,24 50,74"),
    shellback: pattern("0,61 8,35 28,10 50,2 72,10 92,35 100,61 89,81 63,92 31,94 9,82", "20,55 78,55 49,26"),
    fin: pattern("2,93 20,69 32,36 56,12 88,2 75,23 74,54 87,80 99,92 66,88 41,98", "47,45 68,73 27,81"),
    seahorse: pattern("26,0 42,11 60,6 75,19 97,26 92,39 66,37 61,48 69,63 72,82 62,95 42,100 24,93 20,80 32,68 49,70 48,80 36,82 46,88 55,82 52,69 36,59 22,42 29,28 13,30 25,18", "46,25 42,49 61,78"),
    scallop: pattern("37,96 24,83 4,54 0,35 9,23 19,27 24,11 36,10 42,17 49,2 62,7 68,18 81,12 89,25 99,33 95,55 74,83 64,96", "21,40 77,40 50,77"),
    antler: pattern("44,100 42,73 25,57 11,48 1,18 13,21 24,39 31,40 27,10 39,15 45,42 51,49 61,38 60,4 71,6 74,31 89,16 98,17 86,43 70,54 57,70 59,99", "24,43 71,39 50,80"),
    feather: pattern("0,100 18,74 14,52 25,57 25,37 40,42 43,21 65,8 98,0 93,29 74,52 55,56 60,61 40,74 28,76 10,98", "66,27 44,54 25,72"),
    maple: pattern("47,100 45,78 18,82 22,70 0,51 14,48 11,30 31,40 27,14 41,22 50,0 60,24 75,14 70,39 91,29 87,48 100,51 78,70 81,81 55,76 54,100", "26,54 74,54 50,31"),
    ginkgo: pattern("46,98 44,68 25,63 6,51 0,33 10,16 30,6 45,5 51,26 59,4 76,8 93,21 100,37 90,53 71,62 54,68 57,97", "22,34 77,34 50,57"),
    bell: pattern("45,4 62,4 60,19 75,27 85,53 99,70 85,85 71,75 57,93 42,82 28,91 18,77 4,81 15,58 23,32 42,20", "29,56 70,52 50,31"),
    mushroom: pattern("1,52 10,27 29,9 51,2 75,12 93,31 100,52 86,63 61,60 64,85 74,96 27,97 37,80 40,60 14,65", "23,42 76,41 50,77"),
    cloud: pattern("1,62 8,42 24,39 27,21 43,11 60,17 69,31 80,27 95,39 98,54 91,65 100,72 88,83 21,88 4,80", "20,64 77,51 45,32"),
    lightning: pattern("52,0 89,2 62,40 93,39 21,100 38,60 6,62", "57,21 37,49 51,65"),
    comet: pattern("0,68 7,44 25,34 43,35 65,11 61,29 99,0 82,32 96,25 62,64 46,72 39,90 20,98 4,87", "20,72 43,56 69,37"),
    planet: pattern("0,68 18,51 23,31 38,14 58,9 72,18 79,32 99,26 98,40 80,54 75,72 59,88 38,90 24,80 6,85", "39,36 63,65 17,69", "34,60 48,48 67,41 61,50 48,58"),
    key: pattern("4,27 17,11 38,10 52,25 54,41 96,66 96,85 84,82 80,91 70,84 70,71 47,57 33,66 14,62 2,48", "16,41 43,30 77,65", "18,28 29,20 40,31 31,45 21,43"),
    horseshoe: pattern("10,0 29,6 24,34 29,58 40,72 56,73 70,60 77,38 73,7 92,1 99,39 92,67 75,89 52,99 27,91 9,72 1,43", "16,31 86,36 49,86"),
    puzzle: pattern("4,10 35,10 34,2 47,-3 62,1 64,10 94,10 94,42 83,36 73,42 73,54 82,61 94,57 94,91 60,91 63,79 55,72 44,73 37,81 40,91 5,91 5,58 15,62 25,54 24,44 15,37 5,41", "24,24 75,75 50,50"),
    buckle: pattern("2,19 12,8 86,8 98,21 98,79 86,91 13,91 2,78", "12,48 88,48 50,65", "22,31 39,31 39,68 22,68", "61,31 78,31 78,68 61,68"),
  };
  // Front to back: x/y are the center of the piece in the illustration.
  // The one-letter tint belongs to the material, independent of screw color.
  // prettier-ignore
  const art = [
    [ // A teddy with a bow tie and a window in its belly.
      ["frame",191,211,127,107,-5,"y"], ["bow",190,152,101,49,4,"b"],
      ["heart",255,193,67,69,15,"p"], ["bear",189,163,210,247,0,"l"],
    ],
    [ // A butterfly with two pairs of wings.
      ["star",190,112,64,64,0,"y"], ["bead",192,185,48,150,0,"m"],
      ["heart",117,224,81,91,24,"p"], ["bow",184,151,122,64,-3,"l"],
      ["heart",264,224,81,91,-24,"p"], ["wing",116,138,136,162,-28,"b"], ["wing",265,138,-136,162,28,"b"],
    ],
    [ // A bouquet, tied with a ribbon.
      ["blossom",135,106,106,99,-14,"p"], ["blossom",238,98,110,110,15,"l"],
      ["star",185,146,72,72,-6,"y"], ["bow",195,226,99,68,7,"b"],
      ["leaf",272,170,80,88,10,"m"], ["leaf",121,176,-90,87,-8,"m"],
      ["heart",199,175,139,157,0,"g"], ["ribbon",189,239,100,108,-4,"p"],
    ],
    [ // Two swimming fish: mouths, fins, scales, tails and bubbles.
      ["frame",162,130,100,85,-11,"y"],["bow",255,121,93,78,-12,"p"],["star",83,119,56,59,-15,"m"],
      ["bead",76,68,30,30,0,"b"],["leaf",167,181,74,65,12,"g"],["wing",155,117,148,108,17,"b"],["bead",53,94,21,21,0,"l"],
      ["heart",198,233,98,87,10,"l"],["bow",110,247,76,66,10,"m"],["frame",239,226,84,73,9,"b"],
      ["bead",301,197,26,26,0,"p"],["leaf",214,270,63,55,35,"p"],["wing",219,225,-141,100,-12,"y"],["bead",321,165,34,34,0,"m"],
    ],
  ];
  // A flower wreath and a large butterfly use rotational and mirror symmetry.
  const wreath = [];
  function orbit(kind, i, n, radius, w, h, twist, tint, phase = 0) {
    const a = (i / n) * 2 * Math.PI + phase;
    return [
      kind,
      192 + radius * Math.sin(a),
      170 - radius * Math.cos(a),
      w,
      h,
      (a * 180) / Math.PI + twist,
      tint,
    ];
  }
  for (let i = 0; i < 7; i++)
    wreath.push(
      orbit(i % 2 ? "star" : "blossom", i, 7, 106, 83, 81, 0, "pylbyml"[i]),
    );
  wreath.push(["bow", 189, 265, 92, 65, 0, "p"]);
  for (let i = 0; i < 7; i++)
    wreath.push(orbit("leaf", i, 7, 101, 90, 73, 48, "mg"[i % 2], 0.32));
  for (let i = 0; i < 7; i++)
    wreath.push(orbit("frame", i, 7, 91, 75, 68, 0, "bglm"[i % 4], 0.13));
  art.push(wreath);
  const butterfly = [];
  // prettier-ignore
  const wings=[
    ["blossom",95,98,83,85,-16,"l"],["frame",138,147,83,74,17,"y"],["heart",107,227,83,91,23,"p"],
    ["star",61,154,59,64,-14,"m"],["leaf",144,244,78,86,4,"g"],["bead",166,79,26,49,-22,"l"],
    ["bow",94,162,94,80,-18,"b"],["blossom",148,202,83,86,23,"l"],["wing",98,117,112,137,-25,"p"],
    ["wing",117,222,122,127,23,"m"],["heart",132,145,139,147,-24,"b"],["leaf",146,216,117,116,4,"y"],
  ];
  butterfly.push(
    ["star", 192, 116, 65, 65, 0, "y"],
    ["bead", 192, 185, 49, 149, 0, "l"],
  );
  for (const [kind, x, y, w, h, tilt, tint] of wings)
    butterfly.push(
      [kind, x, y, w, h, tilt, tint],
      [kind, 384 - x, y, -w, h, -tilt, tint],
    );
  art.push(butterfly);
  // Which end carries each screw matters when a piece swings into the next layer.
  const reversedPins = {
    lattice: [1, 2, 3, 4, 13, 16, 19],
    "last-slot": [0, 3, 5, 10, 14, 16, 17, 20, 22, 23, 25],
  };
  function compose(pieces, pinGroups, colors, reverse = []) {
    const screws = [],
      boards = pieces.map(([kind, x, y, width, height, degrees, tint], i) => {
        const p = patterns[kind],
          a = (degrees * Math.PI) / 180,
          cos = Math.cos(a),
          sin = Math.sin(a);
        const w = Math.abs(width * cos) + Math.abs(height * sin),
          h = Math.abs(width * sin) + Math.abs(height * cos);
        function project([u, v]) {
          const dx = (u / 100 - 0.5) * width,
            dy = (v / 100 - 0.5) * height;
          return [
            0.5 + (dx * cos - dy * sin) / w,
            0.5 + (dx * sin + dy * cos) / h,
          ];
        }
        const outline = p.edge.map(project),
          windows = p.windows.map((ring) => ring.map(project)),
          center = centroid(outline);
        if (windows.length) {
          const area = (ring) =>
            Math.abs(
              ring.reduce((sum, [ax, ay], j) => {
                const [bx, by] = ring[(j + 1) % ring.length];
                return sum + ax * by - bx * ay;
              }, 0),
            );
          let mass = area(outline);
          for (const window of windows) {
            const cut = centroid(window), removed = area(window);
            mass -= removed;
            center.x += (center.x - cut.x) * removed / mass;
            center.y += (center.y - cut.y) * removed / mass;
          }
        }
        const ids = pinGroups[i];
        for (const [j, id] of ids.entries()) {
          const pinIndex = reverse.includes(i)
            ? ids.length - 1 - j
            : j;
          let [u, v] = project(p.pins[pinIndex]);
          if (ids.length === 1) {
            // Hang the single-pin ornament in its designed orientation. Place
            // the pin inside the uppermost solid band along its plumb line.
            u = center.x;
            const crossings = [outline, ...windows]
              .flatMap((ring) =>
                ring.flatMap(([ax, ay], k) => {
                  const [bx, by] = ring[(k + 1) % ring.length];
                  return ax > u !== bx > u
                    ? [ay + ((u - ax) * (by - ay)) / (bx - ax)]
                    : [];
                }),
              )
              .sort((a, b) => a - b);
            v = (crossings[0] + Math.min(crossings[1], center.y)) * 0.5;
          }
          screws[id] = {
            board: i,
            color: colors[id],
            x: x + (u - 0.5) * w,
            y: y + (v - 0.5) * h,
          };
        }
        const path = [outline, ...windows]
          .map(
            (ring) =>
              "M" +
              ring
                .map(
                  ([u, v]) => (u * 100).toFixed(2) + " " + (v * 100).toFixed(2),
                )
                .join("L") +
              "Z",
          )
          .join("");
        return {
          x: x - w / 2,
          y: y - h / 2,
          w,
          h,
          outline,
          windows,
          path,
          center,
          screws: ids,
          shape: kind,
          tint,
        };
      });
    return { boards, screws, width: 384, height: 340 };
  }
  const legacyNumbers = [1, 11, 23, 34, 43, 50];
  const originals = previousLevels.map((level, i) => ({
    ...level,
    previous: level,
    nameIndex: i,
    activeBoxes: 2,
    ...compose(art[i], level.boards.map(b => b.screws), level.screws.map(s => s.color), reversedPins[level.id]),
  }));
  // Each chapter has a frontispiece. Its landmarks give the layers the silhouette
  // of a single illustration. Coordinates are in the same 384 × 340 artboard.
  // Landmark format: cut, center x/y, width/height, tilt, glass tint.
  // prettier-ignore
  const chapters = [
    [ // Moon over a cloud bank
      ["crescent",187,134,170,166,-12,"y"], ["cloud",142,211,160,88,-5,"b"], ["star",263,112,82,83,14,"p"], ["cloud",248,209,118,78,9,"l"], ["star",111,111,63,73,-12,"m"],
    ],
    [ // A shell on a curling wave
      ["scallop",192,158,145,142,0,"p"], ["fin",119,210,112,106,-25,"b"], ["tail",271,180,96,101,45,"m"], ["scallop",251,245,84,74,18,"y"], ["seahorse",135,98,89,101,-16,"l"],
    ],
    [ // Fanned ginkgo bouquet
      ["ginkgo",188,111,128,126,-8,"y"], ["maple",112,149,107,108,-31,"p"], ["ginkgo",260,140,115,114,31,"m"], ["leaf",145,211,115,82,-9,"g"], ["bow",199,240,114,73,8,"l"], ["bell",258,217,91,96,20,"b"],
    ],
    [ // A mother turtle and her hatchlings
      ["shellback",185,160,160,142,-12,"m"], ["fin",103,127,86,91,-57,"g"], ["shellback",271,110,83,77,22,"y"], ["fin",234,215,90,88,113,"b"], ["tail",107,218,85,89,-39,"l"], ["shellback",287,234,76,73,-18,"p"],
    ],
    [ // Garden butterfly and bluebells
      ["wing",128,131,120,134,-27,"l"], ["wing",250,131,-120,134,27,"b"], ["heart",130,218,101,96,32,"p"], ["heart",252,218,101,96,-32,"y"], ["bell",191,164,69,135,0,"m"], ["blossom",193,254,84,73,0,"g"],
    ],
    [ // Shoal of seahorses amongst waving fins
      ["seahorse",190,157,142,174,-5,"y"], ["fin",106,210,97,109,-32,"g"], ["tail",257,110,106,96,27,"p"], ["seahorse",274,203,-98,120,9,"l"], ["scallop",181,257,92,71,2,"m"], ["fin",110,105,86,73,-19,"b"],
    ],
    [ // A stag with two branching antlers
      ["heart",191,211,126,130,0,"y"], ["antler",132,105,104,129,-19,"p"], ["antler",249,105,-104,129,19,"l"], ["feather",106,177,86,86,-75,"m"], ["feather",275,177,-86,86,75,"g"], ["ginkgo",191,254,71,58,180,"b"],
    ],
    [ // A locksmith's ring of charms
      ["horseshoe",190,156,145,153,7,"b"], ["key",262,191,115,104,33,"y"], ["buckle",118,209,106,77,-28,"l"], ["puzzle",206,246,85,85,14,"m"], ["key",110,123,88,82,-36,"g"], ["star",260,97,73,69,19,"p"],
    ],
    [ // Woodland canopy above a mushroom ring
      ["maple",188,124,142,129,5,"p"], ["mushroom",116,208,111,111,-17,"l"], ["mushroom",253,214,128,116,15,"y"], ["ginkgo",101,101,88,89,-28,"m"], ["feather",274,105,84,91,19,"g"], ["bell",191,253,74,71,0,"b"],
    ],
    [ // A ringed planet and its comet train
      ["planet",191,157,161,145,-12,"l"], ["comet",112,106,99,92,-21,"b"], ["crescent",270,103,82,91,34,"y"], ["lightning",264,220,95,101,21,"p"], ["star",177,254,88,87,9,"m"], ["comet",96,214,88,90,-33,"g"],
    ],
  ];
  function campaignGlass(number, seed, colors, boxCount) {
    const chapter = chapters[Math.floor((number - 1) / 10)];
    const pieces = [], pinGroups = [];
    let nextPin = 0;
    // Use pairs as well as triples so reaching the pivot is a real decision.
    const pairs = Math.floor(boxCount / 4) * 3;
    const pieceCount = boxCount + pairs / 3;
    let random = seed;
    function roll() {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      return random / 4294967296;
    }
    const finale = number % 10 === 0;
    const mirror = !finale && number % 3 === 0 ? -1 : 1;
    const start = finale || number === 51 ? 0 : (number % chapter.length);
    const lanes = Math.min(chapter.length, finale ? pieceCount - 1 :
      Math.max(2, Math.ceil(pieceCount / (number < 21 ? 2 : number < 51 ? 3 : 5))));
    // The deeper tiers repeat these landmarks with offsets to leave rims and
    // peripheral pins visible. The largest silhouette is the backmost piece.
    for (let i = 0; i < pieceCount; i++) {
      const lane = i % lanes, tier = Math.floor(i / lanes);
      const layers = Math.ceil((pieceCount - lane) / lanes);
      const landmark = chapter[(lane + start) % chapter.length];
      const [base, x, y, w, h, tilt, tint] = landmark;
      const back = tier === layers - 1;
      const accent = chapter[(start + lane + tier + 1) % chapter.length];
      const cut = back ? base : accent[0];
      const scale = back ? 1 : 0.59 + 0.24 * roll();
      const spread = 12 + 13 * roll();
      const phase = (lane + tier * 2.4 + roll()) * 1.75;
      const dx = back ? 0 : spread * Math.cos(phase);
      const dy = back ? 0 : spread * Math.sin(phase);
      const angle = back ? tilt : tilt + 76 * (roll() - 0.5);
      pieces.push([cut, 192 + mirror * (x - 192 + dx), y + dy,
        mirror * w * scale, h * scale, mirror * angle, back ? tint : accent[6]]);
      const count = i < pairs ? 2 : 3;
      pinGroups.push(Array.from({ length: count }, () => nextPin++));
    }
    return compose(pieces, pinGroups, colors);
  }
  // Fixed editions: geometry seed, box order, then colors in screw ID order.
  // prettier-ignore
  const editions = [
    [1890216789, "BAC", "CBAAACBBC"],
    [3678388774, "BCA", "CAABCCABB"],
    [2702370973, "ABC", "BCCCBAAAB"],
    [4009014244, "BAC", "ABACBBACC"],
    [3751746879, "BCAB", "BAAABCBCBBCB"],
    [688873764, "BACB", "ABBCBBACBBCA"],
    [2511642904, "BCAB", "BBBAABACBBCC"],
    [2445404939, "ABCA", "ABAAACCABACB"],
    [3373458436, "CABC", "CBBACCBCAACC"],
    [4229896996, "DBCA", "CACCABBDDDAB"],
    [715609278, "CBAD", "CCABCBDAABDD"],
    [3909636273, "CBAD", "ABCBCABADCDD"],
    [64610538, "CBDA", "CACDDCABDABB"],
    [707420654, "BDCAB", "CACDBDBBDACBABB"],
    [371298468, "CADBA", "DABAABDBCDAACAC"],
    [1787746502, "CABDC", "CDCCDBCCABBDAAC"],
    [2468772402, "BCDAB", "DCABDBDABBCCABB"],
    [453199294, "CDBAC", "ACBBDAACCDBCCCD"],
    [3829265237, "BEDAC", "AEDECBDCDBAEABC"],
    [1403184838, "DBAEC", "BDBCDBAAEACECED"],
    [2583306366, "EBDAC", "DEEAEADABCCBDCB"],
    [3907153491, "ABCDEB", "CCDABBCABEBADBEBED"],
    [660792440, "ACEDBE", "ABBADEDCCEEAECEEBD"],
    [2481246630, "CADEBD", "ECDDEDADCDBBECBAAD"],
    [4292552286, "EABDCB", "EDBEDBBCBBCBADAECA"],
    [3659878771, "ACDEBAC", "ACADAEACACEADBCEBBDCC"],
    [3234879525, "DCAEBDA", "CDCEBCDBAAEEDADBDAADA"],
    [2478437239, "CFEADBC", "DDBFBACCBCEFDECACCEAF"],
    [2459622970, "BEDFACE", "EBDFDEFCFEBDAAEECACEB"],
    [1277843375, "CABDEFDC", "CABCEDCEAACFDBDCEDDBDFCF"],
    [855762661, "CABEFDCA", "BFCFACEDBCFAADECBCEAAACD"],
    [3485340025, "ECFADBCAB", "AACEDFACCBCAAADBBBCBFDFEECB"],
    [1713143689, "EBAFDCBAC", "BFEBEFDBABFAEACCCACACBABDCD"],
    [2389267843, "BADEFCDEB", "CDEDFCFEBDEBBAADDBEBBDEECFA"],
    [3954848051, "CABFEDBECD", "EDCAEBADDBCEDBEFDCCECFCEDFBABB"],
    [2250353228, "ECFBADEBDF", "BEBEFBDEECEBAFBDAFDECFDFDDBCAF"],
    [1358626980, "AGEDFCBEFG", "CDDAEDGCEEGAFGFFFBBAFBGEFGEEGC"],
    [3000176639, "BAFCEDGEACGF", "DFCEGAEBEACECDBFEABGAGACECAGFFDGFGCF"],
    [1276012635, "CFGEDBACGBDFAE", "FBGCBBCGEFCCGACGDFFEEBDCDFEAEDEAAABBAGGDDF"],
    [91868915, "FEBCDGADBFAGECF", "CBEACFGGEADFCEFBGBDGDDFGDAAFGAFFECBEBCAEBFFCD"],
    [2966999974, "GBCFEADGBCADFED", "DEGCFGACGBAFEDBEBGFCDFEFADGEDDCCCBAADFGBDBAED"],
    [2826336777, "ADHGFCEBGADHFBE", "GHGABBHBAABFGAEACDEAFFDDCHHCDHHFEDBGBGFDGEEEF"],
    [1427285738, "BGHCDEAFEHGCADF", "GGAAHABBFEFHGDDGCCGHECFAEBCCFGEHHEACADDDDFHFE"],
    [1202312425, "HCDEGAFBGDFBCHAE", "HGEHECADHCGGBHFFDACHEFHDCBAGDDBDBBCEAFGFGFAEBAEC"],
    [2206415883, "GCHEFBADHBCEAFDG", "FCEDCGBGBECHHFDBDBHDAAFCAFBDEEHDEBCAHGEHGAGFCAGF"],
    [4041406888, "CBHEGFDACHGBFEDA", "CDACBEDBBACHDFEECHBHHHAAGHDGGGBBCEGFDFEDEFAAGFFC"],
    [586286103, "DCGFEBAHFGBCAEHDB", "EGBGDDFFBGFAAABCGFDEADFBFBHAECDGHABBBHEDBCECGHHEHCC"],
    [2225090301, "GHFCEABDFGBADCHEF", "CDFBCEEACEDBAHDHGBGEBEBGGACGFHFHHFFFCDFGAADAFBHDCEF"],
    [977962510, "EABFCHGDECADGFHBA", "BGEBGHCDHAAAFGHABAADCAAFBFDEBFEEFDDDBECHHGFCEACGGHC"],
    [1203665424, "DEGBHCAFGCBHFDAEG", "HCEEDDCFBDBCAGEACGFCHEBHBCEDHGGBEBGGFDDHAGFFAFGAHAG"],
    [2099516472, "HGFABCDEABDCFGHEFG", "FHHBFGCDABCEADEGGDBBABAGAFHFHBDDGEGCDEFFFGEGCAEFCHCGFH"],
    [355000492, "FBDHEAGCDHAGCBEFDC", "HEABBGEGFDDHACBDAGFBDHDFHDCEBCDCGAAECACCFGDGCDEFHCBHEF"],
    [2211807555, "FDCHBAGEBDAHCEGFCA", "HCHHEHDFAAAFEBFDBEBCEGCCHCEGGGACGFADBBGDDEADBFCACAFCAH"],
    [3291510233, "ABCEHDFGBADCGEFHCG", "AHFHGGBFFDFCEGGEDGDACGBDDEHBHCACFABDFCEACCGHGCCBAHBEEG"],
    [1938984950, "CEDGFHABCDEGHBAFEDC", "CCDDHFDGCCEEBCEGBHDFFEFBAHBGGAABEHACGHHBECFEGEADCDAFCDDED"],
    [2982380045, "DGHFEABCHADECFGBECF", "AFACBBCBBEGHGEAFBDEDBFEADAEDFDFGFDHCCCHFCCCFHHGEEGEAHGCFE"],
    [3192091344, "GHEDFCBAHCFABDGEAFH", "GBHCHDHBEEGBDHHDCCEEHHHFFDAAFGGCDABFECFAFAAGAEFFHDCFBBAGA"],
    [691506705, "EADGHCFBEHFCGADBEHDA", "EDHHDCGAEGDFHEGBDBBHBHAACGDAEEGFADDAFAFEHFDCBEHDAEBCAHGFCECH"],
    [1066815113, "BDECGFHABFCAGHDECBDF", "DEDFFEEAGDBHFCBFBCGADHEFHGAFCBEDCEBCBFGBCDCHHAGBHBAFACDDCFDG"],
    [3948060691, "HIGCFADBEICBDFEHGABE", "EFCDIBFAHDAEBDCBIGEDGIBEAIDBGDIFHCEAFBECBCHAGGEBHHFHBFAEEGCI"],
    [1727204003, "DIBCAHEFGDAHIGBEFCHB", "ACHICAHDGDFBECHBAGHDBBEDABACHEFHIIFDCBBGHBIHGABFEEIGHEDCGFIF"],
    [2539804457, "FGBAEHCDIACDIFGEBHAGC", "EAIAEGCABEGFIABECGFIDACBEGHFEHCHICBDGCHCFBIGDFHGICAAGDADFABCGHD"],
    [425715439, "CBGDIFHAEDCFBAHGIEHCG", "EAIIGHBDBCFDGEBIIGGEAGBFIDFHCCCGABDAFECHFHHEGCGHCBHACFHEDDHGCIA"],
    [987730031, "AEICGDBFHIDBHFACEGFBD", "BDEBCIECIHDIADBGCEIFCDDBEFGIGFGBGFDBHBHHAHDCBDAAAGBCDEHFFFFEIFA"],
    [4199596719, "CFHGADBIEGACBHFEIDBGAC", "ECFBDDACFGDHIEECGFGAHCBAGIAGAFBBCAAGEAGAECFGIIHEGDDICBHCHBDBBHCIBF"],
    [3234448095, "EFDCHBGIADHIAEBCFGACFG", "FGDBEFFHBEBDCAHFCADDIBFIEAIGACAEGCHCEIIFAGHFAGIGHBCDCDAAFEFHGCGBCG"],
    [2761764039, "ICEADHFBGEDICGHFBACGHB", "CFGBEIFCDBCDCHACFEECDGFBDDIEGACGHHIAIEDGBGCFAHGBAIHHBIHHAFGGHCBBEB"],
    [2945713562, "IDAHFCGBECAFHDEGIBEGAB", "DCFBECBDABFHFGHEGBDEIIDFGEEFAGGDGCECDGGEIHBEICHAAABGBAFIEHBIHBCAAA"],
    [4105483053, "CGFADBEIHGFDHCEIABGEDHA", "CIGEBFEAADHCEDHBFDCCHIBEAIAHGGHHIABHIABFCEEBFFEDGGDDAGGCHEAHDDFDGIAEG"],
    [3855688364, "IGBAFCDEHABDFIGCHEADCEH", "DEHIBDCIIEGGABBFHDFCEIAHGHCAADACECHBGEADHDDCGEHGEFIEHEAFDCHBDIABCCFAF"],
    [2039879612, "IDFHCEBGACEIHGDBAFIEAGB", "DCICGIEEBFBEBCIIACIDHHFAEEDEFAHGIEIBABCACHEFGAABHBFGAGDGBEHAGDGIDFIBG"],
    [2337874679, "EIBDGAHFCIBAFDECHGDFCEB", "EFEHFIDABHABHBGFIBAEBIGIFGBFEDBIFCGFGACEDECFAEICHCAFDBDCCDEHCDGHCBDED"],
    [3148606193, "GHECFBDAIFGBHECDAICEHAID", "DBGAHFFHFEBBAGACBGEACGDAEFGEHHDICECHDCFIDICIEIEIHIDEGFHHAABHDBIEICACDDAC"],
    [1920460895, "FIEDBACGHBEDICFAGHCIFGBH", "EGFGECIBBBCCCIFDEGEDFDHFFCAAIIEHCIABCICFBHIGEHHCHADBIDHGADBGBIBHGFFFAGHG"],
    [539809159, "GAFEICDBHEGFADIBCHGICHBF", "ECIAICCACHFFHGIHBIBBAEFEHGIGCHGDAEGBFCFDDFEHIIDBGHGBCDEGBDIBGBHFFIAACCHF"],
    [2153225844, "CGAIBFHDEGCABFEIDHBEGICH", "AEHICFEBGCEDGGGCCIHEBGBIFIAEABCHIAFEDEEGEBFBAHFHICGGDDDBDICICHBIHHACFGHB"],
    [752664161, "FCIGADHBECHDBIAGFEDHIBEFA", "AFHEFBEBIGHDIFEDEEADCBFCDIGFCHGIDEDGGAFHAHHBBECIADACDGIDIIBHHAAIBBFHACBEFEF"],
    [2090545175, "AIBGDHCFEBIDHAEGFCEIAHDCB", "CECHABBGDDFBFDFAGDHACGHIAABDICEGIIIIEAHHCGEHDCIEBDFBIDHCEEAAHBFBBDCGEHCAEFI"],
    [301851627, "FEBACHIGDEAGHDBCFIEBGCHADI", "IEBEGEBEICHBBIFHDAEIEGBBEBHADAHDEIGCGGCAGHICGFAHCADIDDCHFDFDCCAABECIHAFGBHGDFI"],
    [3192124569, "ECBIGFHADGCABHDEFIGHCFBADE", "BAAAAFFBDCHGDECAEADFFHCICGABBGHFIBEDFCBHGBACAIEGEGIDHGCBIEHEFEHDBFCCEDGHFGIDHD"],
    [969346792, "IHDFBGCAEBHDGEIACFIAHFBCGED", "AIHICEAIFHBBFBCHDDEHDIGDDGIEBBDAEEIFBCCCGDFBEACAGBHACGHGHGAIGCEAGFHFADBFHFDIFEECI"],
    [1069775692, "CGEADIFHBGICHDFEBAIFEHDBCAG", "ACHCCCBFIGHIAAAIGIABIFEBEAGEAHHHAIFBFCEDCFAFDFIGEDBDICDHBGDEGBHHFDFIDBCHDCEEGEBGG"],
    [1761700221, "DEAHGFBCIDFGBEACHIAGHBCFDIE", "BCIHBDDCICDIAEDBDGFDGEEHFEAAIGHHDIBHHFBHGIFGEAAAGCDFDFIEBGAAEIFEBCHGGAECCCFIBBCHF"],
    [3355295775, "FDBGIEACHEDBGHIACFBGHACFIDEH", "IFBEFHIECFBGBBBCGAFDIGHICIEHBIEEDHDHFAAAFAHBEEAGDADCHGDBIFAEGGCAIBGCHDFHCHDDHICHFCEG"],
    [1569222822, "HEBCJIGDAFJIACDFGEBHDAECGHBJ", "JJBGHCEIAACCFICCBJJEJIIFDHJHDCDDDBCEJGHHGEICGJDBFEFGGBADHEBHDCGIEABAEAHJDFGBAHEAAGFB"],
    [2873385282, "FBCEJHGDIAFHDAEJCBIGJEHGDFBCI", "JBGFACBDBHDCEFAJJHFCBFGIFHDCHHIDAGECGDHIFHCJGIIDCJDEHEGIJHIADAGDEEFIBJBIJEGBCEGEJBCFBFA"],
    [1064018233, "HAFBIDJGECFHBJDGCIEAGCJAIDBFH", "BCHAFAIGAHFABBBGHCAEBADGHJICDDEEJFJHFFHADJDGBBCBJJFHEIGHFCGECCJFIIADJIGGIBACJDHCDEFDGII"],
    [1906065926, "CGHAJBFDIEFGHJIECDABICHBDJEGA", "CGACBIIJBGAFIBDCADJFGEJIEIFEJCGJCBJCADDFHCBHGIHBAAEHHECEACADHEDEGDJGHHBGJHFADEGIBFDJIBI"],
    [872805047, "JFHCDEGIBAGIHBDACEJFBDHCGIEJFA", "BHAGDBGGBFEIJJHJIDAGAFAHIEHCCJGEHFBACDCFICIEBGAHHAHJEAEJDAFCCBCEIDGGBDFIJHBFIIFEFDJJBCDGED"],
    [2320263131, "AGBFCJDEHIFDGBIAHJECDGIJHBFECA", "AAEFEJBJACAIIDIDDCBEHBFAIGGAAFJJHFHBIHEDGEGAFEFIBEGIHBBDDCFHCIJJGHHAGJBBDJDFCGHDGFJECCCIEC"],
    [2199615371, "CIEHFAGBJDFHICJBEGADCFGEDAIHBJA", "CHAIJAFABDIHFGEBAFHCABDJGJEBIAIDEGFDGDDHEJEGCIFEIDAIIGHGABHBJEECCHFJFCDAHGBJGEABFBADCCIFJAJHC"],
    [3985782976, "CBAHFEGDIJFCEJGHIADBHJFIGACDEBF", "FICCAACDECFBGBEAGECFCFAJCGDFFBCHCBGEIBIJEHHJFHJIHAAHIJIDDBJFGIEFAIEBGGIDJFJFGBFHDBHAEJDGHEADD"],
    [2174721732, "ABJFCHEIDGJHBDEICAFGICDAFJEBHGAE", "BHBCBEIAFGHHJDDHEAJBFDFJJCAJDAJDEAFAGBIFHJGGEEGEAJGICACIAIFCBCCGGCBEHFFDAEHJAIDEEIAIBGHBHDECIDEF"],
    [506067434, "BDEICGJAHFEGDIBHCAJFHDGICEBFJAHI", "GCCIEEFEFIDBGJFIJIJGGDCDHDHHIDBBAAGJDHHFAIDEBBJHJIGAIEHFHHFGBHECCICBHIGJIEDFGAAIJDEAAJCFEBACHBFC"],
  ];
  let edition = 0;
  return Array.from({ length: 100 }, (_, i) => {
    const number = i + 1, original = legacyNumbers.indexOf(number);
    if (original >= 0) return originals[original];
    const [seed, queue, colors] = editions[edition++];
    let glass;
    const geometry = () => glass ??= campaignGlass(number, seed, colors, queue.length);
    return {
      id: "glass-" + String(number).padStart(3, "0"),
      chapter: Math.floor(i / 10), variation: i % 10,
      width: 384, height: 340, activeBoxes: number > 50 ? 3 : 2,
      queue: [...queue],
      get boards() { return geometry().boards; },
      get screws() { return geometry().screws; },
    };
  });
})();
