"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createCanvas } = require("@napi-rs/canvas");

const output = path.resolve(__dirname, "../../assets/images/zoo-ranch");
const requested = new Set(process.argv.slice(2));
const palette = {
  ink: "#2b4133",
  wood: "#584734",
  timber: "#8b6648",
  amber: "#ba8c58",
  gold: "#d29c49",
  parchment: "#f4e5bf",
  cream: "#fff2cf",
  light: "#fff9e4",
  teal: "#416e60",
  moss: "#64875b",
  sage: "#a1bf78",
  lime: "#c5dd9b",
  muted: "#817561",
};

function png(name, width, height, draw) {
  if (requested.size && !requested.has(name)) return;
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  const rect = (color, x, y, w, h) => {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
  };
  draw(rect);
  fs.writeFileSync(
    path.join(output, name + ".png"),
    canvas.toBuffer("image/png"),
  );
}

png("amethyst", 64, 16, (rect) => {
  const facets = [
    "      ooo",
    "     olhbo",
    "    ollhpbo",
    "   ollvhppdo",
    "  ohlvvhppddo",
    "  ovlvvphppdo",
    "   ovvlhppdo",
    "    ovlppdo",
    "     ovpdo",
    "      ovdo",
    "       odo",
    "        o",
  ];
  const colors = {
    o: "#40254f",
    l: "#c586ec",
    b: "#9d63c2",
    v: "#9a52cd",
    p: "#783eb2",
    d: "#5b337c",
  };
  const highlights = ["#e0a9f5", "#f3ccff", "#fff0ff", "#eac0fa"];
  for (const [frame, highlight] of highlights.entries()) {
    facets.forEach((row, y) => {
      [...row].forEach((pixel, x) => {
        if (pixel === " ") return;
        rect(
          pixel === "h" ? highlight : colors[pixel],
          frame * 16 + x,
          y + 2,
          1,
          1,
        );
      });
    });
    if (frame === 2) {
      rect("#fff4ff", 42, 4, 1, 3);
      rect("#fff4ff", 41, 5, 3, 1);
    }
  }
});

png("diamond", 64, 16, (rect) => {
  const facets = [
    "   ooooooooo",
    "  olhlhhhmddo",
    " olhlhlhhmdddo",
    "olllllllllllmdo",
    " odllmmlllmmdo",
    "  odlmlllmmdo",
    "   odllmmddo",
    "    odlmddo",
    "     olddo",
    "      odo",
    "       o",
  ];
  const colors = { o: "#14374c", l: "#8ce7fc", m: "#4bb5d9", d: "#24789e" };
  const highlights = ["#bcefff", "#d6f8ff", "#f7ffff", "#a9e9ff"];
  for (const [frame, highlight] of highlights.entries()) {
    facets.forEach((row, y) => {
      [...row].forEach((pixel, x) => {
        if (pixel === " ") return;
        rect(
          pixel === "h" ? highlight : colors[pixel],
          frame * 16 + x,
          y + 3,
          1,
          1,
        );
      });
    });
    if (frame === 2) {
      rect("#f7ffff", 37, 1, 1, 5);
      rect("#f7ffff", 35, 3, 5, 1);
    }
  }
});

function sparkStrip(name, { center, bright, speck, light, mid, dark }) {
  const frames = [
    [[7, 7, 1, center]],
    [
      [7, 7, 3, bright],
      [4, 4, 1, speck],
      [11, 10, 1, speck],
    ],
    [
      [4, 4, 2, bright],
      [12, 4, 1, light],
      [9, 11, 2, mid],
      [3, 10, 1, dark],
    ],
    [
      [2, 3, 0, mid],
      [13, 3, 0, bright],
      [4, 12, 0, light],
      [11, 13, 0, dark],
    ],
  ];
  png(name, 64, 16, (rect) => {
    frames.forEach((particles, frame) => {
      for (const [x, y, radius, color] of particles) {
        rect(color, frame * 16 + x - radius, y, radius * 2 + 1, 1);
        rect(color, frame * 16 + x, y - radius, 1, radius * 2 + 1);
      }
    });
  });
}

sparkStrip("amethyst-spark", {
  center: "#f9deff",
  bright: "#edb6fc",
  speck: "#b36ae0",
  light: "#d498f4",
  mid: "#bd79ed",
  dark: "#a25bd0",
});

sparkStrip("diamond-spark", {
  center: "#ecfcff",
  bright: "#b6efff",
  speck: "#408fd1",
  light: "#8ed9f4",
  mid: "#6fc8ec",
  dark: "#3578ad",
});

// These frames have a clear center strip for nine-slice stretching.
function frame(name, edge, bevel, fill, light, shade, inset = 2, innerEdge) {
  png(name, 18, 18, (rect) => {
    rect(edge, 2, 0, 14, 18);
    rect(edge, 0, 2, 18, 14);
    rect(bevel, 2, 1, 14, 16);
    rect(bevel, 1, 2, 16, 14);
    rect(fill, inset, inset, 18 - 2 * inset, 18 - 2 * inset);
    rect(light, inset + 1, inset, 16 - 2 * inset, 1);
    rect(shade, inset, 16 - inset, 18 - 2 * inset, 2);
    rect(edge, 1, 1, 1, 1);
    rect(edge, 16, 16, 1, 1);
    if (innerEdge) {
      rect(innerEdge, 3, 3, 12, 1);
      rect(innerEdge, 3, 14, 12, 1);
      rect(innerEdge, 3, 4, 1, 10);
      rect(innerEdge, 14, 4, 1, 10);
    }
  });
}

frame(
  "frame",
  palette.wood,
  palette.amber,
  palette.cream,
  palette.light,
  "#e1c791",
  3,
);
frame("bar", palette.wood, palette.amber, "#cfe2b1", "#eaf2cf", "#99b781", 3);
frame("card", "#9c7751", "#d5b782", "#ffedbf", palette.light, "#e2c992");
frame(
  "card-creative",
  "#774a91",
  "#b396c7",
  "#f4e5f7",
  "#fff4fa",
  "#d8bde8",
  3,
);
frame("card-gold", "#945819", "#ecaf36", "#fff0b2", "#fffbe0", "#e3ba5c", 3);
frame(
  "button",
  palette.wood,
  palette.amber,
  palette.parchment,
  palette.light,
  "#c6a473",
);
frame(
  "button-focus",
  palette.teal,
  palette.moss,
  "#fff3cd",
  palette.light,
  "#d2b675",
);
frame(
  "button-selected",
  palette.teal,
  palette.moss,
  palette.lime,
  "#e7f2bc",
  palette.sage,
);
frame(
  "button-roaming",
  "#315b74",
  "#57959a",
  palette.parchment,
  palette.light,
  "#c6a473",
  2,
  "#237781",
);
frame(
  "button-roaming-focus",
  "#315b74",
  "#57959a",
  "#fff3cd",
  palette.light,
  "#d2b675",
  2,
  "#237781",
);
frame(
  "button-roaming-selected",
  "#315b74",
  "#57959a",
  palette.lime,
  "#e7f2bc",
  palette.sage,
  2,
  "#237781",
);
frame(
  "button-disabled",
  palette.muted,
  "#ac9d7b",
  "#dfd2b1",
  "#eadfc7",
  "#bfb191",
);
frame("badge", palette.teal, palette.moss, "#e8edbf", "#f8f4d9", "#bdcd91");

function disk(rect, color, radius, centerX, centerY, offsetY = 0) {
  for (
    let y = Math.ceil(centerY - radius);
    y <= Math.floor(centerY + radius);
    y++
  ) {
    const half = Math.sqrt(radius ** 2 - (y - centerY) ** 2);
    const left = Math.ceil(centerX - half);
    const right = Math.floor(centerX + half);
    if (right >= left) rect(color, left, y + offsetY, right - left + 1, 1);
  }
}

for (const [name, border, shade, fill, shine] of [
  ["catalog-locked", "#9b8866", "#c7ac82", "#e4d2a9", "#eee1bf"],
  ["catalog-owned", "#58805c", "#a1be77", "#cee29b", "#eaf3bf"],
  ["catalog-highlight", "#335b49", "#99bb62", "#e0eaa8", "#fff4bd"],
  ["catalog-creative-locked", "#774a91", "#b396c7", "#e4d2a9", "#eee1bf"],
  ["catalog-creative-owned", "#774a91", "#b396c7", "#cee29b", "#eaf3bf"],
  ["catalog-gold-locked", "#996121", "#d6a247", "#ead6a0", "#f8e6ba"],
  ["catalog-gold-owned", "#996121", "#f1b733", "#ffe080", "#fff6c6"],
]) {
  png(name, 36, 36, (rect) => {
    disk(rect, border, 17, 17.5, 17.5);
    disk(rect, shade, 15, 17.5, 17.5, 1);
    disk(rect, fill, 14, 17.5, 17.5, -1);
    rect(shine, 10, 6, 8, 1);
    rect(shine, 8, 7, 3, 1);
    rect(border, 17, 30, 3, 1);
  });
}

png("paper", 12, 12, (rect) => {
  rect("#fff1d0", 0, 0, 12, 12);
  rect("#e7d3a4", 2, 3, 1, 1);
  rect("#f1e0b6", 8, 8, 2, 1);
});

png("controls", 112, 16, (rect) => {
  // Left arrow with a centered two-pixel shaft.
  rect(palette.ink, 2, 7, 12, 2);
  for (let step = 0; step < 4; step++) {
    rect(palette.ink, 6 - step, 3 + step, 2, 1);
    rect(palette.ink, 6 - step, 12 - step, 2, 1);
  }
  const icons = [
    // Previous, next, down and check.
    [
      [3, 0, 2, 1],
      [2, 1, 2, 1],
      [1, 2, 2, 2],
      [2, 4, 2, 1],
      [3, 5, 2, 1],
    ],
    [
      [1, 0, 2, 1],
      [2, 1, 2, 1],
      [3, 2, 2, 2],
      [2, 4, 2, 1],
      [1, 5, 2, 1],
    ],
    [
      [0, 0, 2, 1],
      [6, 0, 2, 1],
      [1, 1, 2, 1],
      [5, 1, 2, 1],
      [2, 2, 4, 1],
      [3, 3, 2, 1],
    ],
    [
      [0, 3, 2, 2],
      [1, 4, 2, 2],
      [2, 5, 2, 2],
      [3, 4, 2, 2],
      [4, 3, 2, 2],
      [5, 2, 2, 2],
      [6, 1, 2, 2],
    ],
  ];
  icons.forEach((points, index) => {
    for (const [x, y, w, h] of points)
      rect(palette.ink, (index + 1) * 16 + 4 + x, 4 + y, w, h);
  });
  rect(palette.ink, 85, 6, 6, 2);
  rect(palette.gold, 86, 6, 4, 1);
  rect("#588653", 98, 8, 12, 3);
  rect("#739c61", 96, 9, 16, 1);
});

png("rule", 5, 3, (rect) => {
  rect("#c1a47a", 0, 0, 5, 1);
  rect("#f7e6bd", 0, 1, 5, 1);
  rect("#aa8d64", 0, 0, 1, 1);
});

png("scroll-track", 10, 12, (rect) => {
  rect("#ba9e71", 0, 0, 10, 12);
  rect("#e6cfa1", 1, 0, 8, 12);
  rect("#cfb384", 4, 2, 2, 3);
});

png("scroll-thumb", 10, 12, (rect) => {
  rect("#647c58", 1, 0, 8, 12);
  rect("#9eb477", 2, 0, 6, 12);
  rect("#cbd99c", 2, 1, 1, 9);
  rect("#6f905e", 4, 4, 4, 1);
  rect("#6f905e", 4, 7, 4, 1);
});

png("pasture", 160, 160, (rect) => {
  function hill(y, color, steps) {
    steps.forEach((height, col) => rect(color, col * 8, y - height, 8, 160));
  }
  function tree(x, y) {
    rect("#5d583e", x + 8, y + 18, 5, 11);
    rect("#9a7a4e", x + 8, y + 18, 2, 9);
    rect("#466956", x + 1, y + 7, 20, 14);
    rect("#466956", x + 5, y + 2, 13, 23);
    rect("#649462", x + 3, y + 6, 15, 14);
    rect("#8bad68", x + 7, y + 4, 9, 10);
    rect("#bed086", x + 7, y + 5, 5, 3);
    rect("#e8a56e", x + 4, y + 12, 2, 2);
    rect("#e8a56e", x + 15, y + 15, 2, 2);
  }
  function cloud(x, y) {
    rect("#e3eee0", x, y + 6, 32, 5);
    rect("#fff1d1", x + 3, y + 3, 27, 6);
    rect("#fff1d1", x + 10, y, 13, 5);
  }

  rect("#9fc7cd", 0, 0, 160, 160);
  rect("#bbd9d2", 0, 43, 160, 54);
  disk(rect, "#f3d68b", 9, 123, 43);
  disk(rect, "#ffebad", 7, 122, 42);
  cloud(11, 35);
  cloud(90, 48);
  hill(
    69,
    "#91ada2",
    [0, 3, 6, 8, 11, 13, 12, 9, 7, 5, 4, 5, 7, 10, 13, 16, 17, 15, 11, 7],
  );
  hill(
    81,
    "#769d83",
    [9, 13, 15, 15, 12, 8, 6, 5, 5, 7, 9, 10, 13, 14, 14, 12, 9, 8, 7, 8],
  );
  hill(
    93,
    "#9eb96d",
    [0, 1, 2, 3, 3, 4, 5, 4, 3, 3, 4, 4, 5, 6, 6, 5, 4, 4, 3, 3],
  );

  tree(3, 65);
  tree(138, 64);
  tree(145, 70);
  rect("#805847", 26, 76, 33, 16);
  rect("#c28660", 28, 76, 29, 15);
  for (let x = 29; x < 58; x += 5) rect("#af7054", x, 76, 1, 14);
  rect("#85564f", 24, 73, 39, 6);
  rect("#a65d55", 27, 70, 33, 4);
  rect("#bd6f61", 31, 67, 25, 4);
  rect("#d99076", 35, 63, 17, 5);
  rect("#654c47", 40, 82, 10, 10);
  rect("#8e674c", 41, 84, 8, 8);
  rect("#f2d795", 31, 81, 5, 5);
  rect("#866b4c", 33, 81, 1, 5);
  rect("#97714e", 0, 94, 160, 2);
  rect("#d0a676", 0, 92, 160, 2);
  for (let x = 5; x < 160; x += 17) {
    rect("#8c6849", x, 89, 3, 11);
    rect("#d9ac7a", x, 89, 2, 10);
  }

  hill(
    105,
    "#b8ce82",
    [0, 1, 1, 2, 2, 2, 1, 0, 0, 0, 0, 1, 2, 2, 2, 1, 2, 1, 0, 0],
  );
  for (let i = 0; i < 68; i++) {
    const x = (i * 53 + 2) % 160;
    const y = 102 + ((i * 17) % 43);
    rect(i % 3 ? "#90ae68" : "#d5da8c", x, y, 3, 1);
    if (i % 5 === 0) rect(i % 2 ? "#fff0b0" : "#dfa283", x + 1, y - 1, 1, 2);
  }
  rect("#729775", 113, 112, 35, 14);
  rect("#729775", 117, 108, 26, 23);
  rect("#76aead", 114, 113, 32, 12);
  rect("#76aead", 118, 110, 24, 18);
  rect("#bad8c0", 118, 113, 12, 1);
  rect("#bad8c0", 131, 121, 12, 1);
  rect("#77a366", 119, 121, 6, 3);
  rect("#edc6b2", 121, 120, 2, 1);
  hill(
    147,
    "#d4bc87",
    [2, 3, 3, 4, 5, 5, 5, 4, 2, 1, 1, 2, 3, 4, 4, 4, 3, 4, 5, 5],
  );
  for (let x = 4; x < 160; x += 17) rect("#e3cb95", x, 150 + (x % 3), 9, 1);
});
