"use strict";
// Semantic pixel painting, in a shared 30×30 coordinate space. Each picture
// has its own material regions; the three swatches model light, body and shade.
// Only answer pixels receive paint, so clues and every puzzle silhouette stay intact.
WorkTimeApp.games.nonogramArt = (() => {
  const materials = {
    red: ["#ff7776", "#e54447", "#b52c3b"],
    coral: ["#ff9b86", "#ee735f", "#bf4c4e"],
    orange: ["#ffbb70", "#ee8a37", "#c65c27"],
    gold: ["#ffe599", "#eab953", "#b7802d"],
    yellow: ["#fff1a1", "#f5d353", "#d8a837"],
    cream: ["#fff1d0", "#e9d4ad", "#c7ab82"],
    ivory: ["#fff9e9", "#ede7d6", "#ccc7b9"],
    snow: ["#edf7fc", "#d3e8f2", "#a8cbdc"],
    ice: ["#d6f7fa", "#96dce9", "#54b2cb"],
    sand: ["#ffe0a5", "#e4b976", "#bc8b50"],
    terra: ["#ecad81", "#c87752", "#985037"],
    wood: ["#d9a775", "#b77e4e", "#885737"],
    brown: ["#a27860", "#79513e", "#51382e"],
    bark: ["#b2926b", "#846543", "#5c4834"],
    copper: ["#ecb48b", "#c58b61", "#996040"],
    green: ["#9ac77b", "#68a157", "#427a43"],
    leaf: ["#b1ce69", "#7fa84d", "#557b39"],
    forest: ["#70aa7c", "#41815b", "#2b5b46"],
    teal: ["#93d4c3", "#57ab9b", "#347b76"],
    cyan: ["#9bdfed", "#5bb7d1", "#3488ab"],
    blue: ["#9bc6ea", "#629bc9", "#3d6f9f"],
    navy: ["#647d9e", "#405a7e", "#293e5d"],
    purple: ["#c1a2df", "#9471bc", "#694e91"],
    pink: ["#f7bbce", "#df89ac", "#b65d8b"],
    silver: ["#e1e8ed", "#b7c6d0", "#839ba9"],
    steel: ["#a6b8c3", "#7c939f", "#536d7b"],
    black: ["#69747e", "#46515b", "#2c363f"],
  };
  const near = (x, y, cx, cy, rx, ry = rx) =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  const band = (x, y, width) => Math.abs(x - y) < width;
  const painters = {
    heart: (x, y) => (x < 14 && y < 14 ? "coral" : "red"),
    umbrella: (x, y) =>
      y > 18 ? "wood" : x < 12 ? "blue" : x > 18 ? "navy" : "cyan",
    boat: (x, y) => (y > 18 ? "wood" : x < 18 ? "cream" : "ivory"),
    cup: (x, y) => (y < 6 ? "brown" : x > 23 ? "teal" : "cyan"),
    note: (x, y) => (y > 20 ? "navy" : y < 6 ? "gold" : "blue"),
    pine: (x, y) => (y > 27 ? "bark" : y < 13 ? "green" : "forest"),
    house: (x, y) => (y < 15 ? "terra" : y > 26 ? "brown" : "cream"),
    fish: (x, y) =>
      x > 25 ? "orange" : y > 20 ? "ice" : y < 10 ? "teal" : "cyan",
    mushroom: (x, y) =>
      y > 27
        ? "wood"
        : y >= 18
          ? "ivory"
          : near(x, y, 22, 9, 2.5) || near(x, y, 11, 5, 2)
            ? "cream"
            : "red",
    hourglass: (x, y) =>
      y < 5 || y > 25
        ? "wood"
        : Math.abs(x - 15) > 7
          ? "copper"
          : y > 19 || near(x, y, 15, 15, 3, 5)
            ? "sand"
            : "ice",
    lighthouse: (x, y) =>
      y < 8 ? "red" : y > 26 ? "steel" : y > 13 && y < 19 ? "red" : "ivory",
    tulip: (x, y) => (y > 17 ? "green" : y < 7 ? "pink" : "red"),
    teapot: (x, y) =>
      y < 5 || y > 25 ? "gold" : x > 23 ? "copper" : x < 7 ? "teal" : "green",
    whale: (x, y) => (y > 19 ? "ice" : x > 24 ? "blue" : "navy"),
    castle: (x, y) => (y < 7 ? "navy" : y > 25 ? "steel" : "cream"),
    apple: (x, y) => (y < 10 ? (x > 16 ? "leaf" : "bark") : "red"),
    bell: (x, y) => (y > 26 ? "copper" : y < 8 ? "gold" : "yellow"),
    cactus: (x, y) => (y > 22 ? "terra" : x < 15 ? "green" : "forest"),
    key: (x, y) => (x > 17 && y > 12 ? "gold" : "copper"),
    penguin: (x, y) =>
      y > 26 ? "orange" : x > 18 && y > 8 && y < 14 ? "gold" : "black",
    anchor: (x, y) => (y > 7 && y < 11 ? "wood" : y < 7 ? "steel" : "navy"),
    snowman: (x, y) =>
      y < 8
        ? "black"
        : y < 12
          ? near(x, y, 15, 11, 1.2)
            ? "orange"
            : "snow"
          : y < 14
            ? "red"
            : (x < 8 || x > 22) && y < 20
              ? "wood"
              : near(x, y, 15, 19, 0.8) || near(x, y, 15, 23, 0.8)
                ? "black"
                : "snow",
    boot: (x, y) => (y > 25 ? "black" : y < 12 ? "wood" : "brown"),
    gift: (x, y) =>
      y < 9 || Math.abs(x - 15) < 2.5 || (y > 11 && y < 15) ? "gold" : "red",
    cloud: (x, y) => (y > 22 ? "blue" : y < 13 ? "snow" : "silver"),
    snail: (x, y) => (y > 23 || x > 23 ? "sand" : x > 18 ? "wood" : "copper"),
    diamond: (x, y) =>
      y < 9 ? "ice" : Math.abs(x - 15) < (30 - y) / 4 ? "cyan" : "blue",
    dog: (x, y) =>
      near(x, y, 15, 21, 5, 3)
        ? "black"
        : y > 17 && x > 7 && x < 23
          ? "cream"
          : "wood",
    cherries: (x, y) => (y < 15 ? "forest" : x < 15 ? "red" : "coral"),
    lamp: (x, y) => (y < 14 ? "gold" : y > 26 ? "wood" : "copper"),
    rocket: (x, y) =>
      y > 25
        ? "orange"
        : y < 8 || x < 9 || x > 21
          ? "red"
          : y > 20
            ? "steel"
            : "ivory",
    swan: (x, y) =>
      y > 26 ? "blue" : x > 23 && y < 8 ? "orange" : y > 19 ? "snow" : "ivory",
    camera: (x, y) =>
      near(x, y, 15, 18, 5, 4)
        ? "blue"
        : near(x, y, 15, 18, 7, 6)
          ? "steel"
          : y < 10
            ? "silver"
            : "black",
    butterfly: (x, y) =>
      Math.abs(x - 15) < 2
        ? "black"
        : near(Math.abs(x - 15), y, 8, 9, 3, 4)
          ? "gold"
          : y > 17
            ? "purple"
            : "orange",
    mirror: (x, y) =>
      Math.abs(x - 15) > 11 || y > 25 ? "gold" : y < 10 ? "ice" : "blue",
    owl: (x, y) =>
      Math.abs(x - 15) < 2 && y > 14 && y < 20
        ? "gold"
        : y > 8 && y < 19 && Math.abs(x - 15) < 9
          ? "cream"
          : "brown",
    train: (x, y) =>
      y > 22 ? "black" : x > 19 ? "red" : y < 10 ? "black" : "navy",
    guitar: (x, y) =>
      x > 17 && y < 14 ? "brown" : x < 12 && y > 21 ? "copper" : "gold",
    bicycle: (x, y) =>
      y > 18 || y < 10 ? "black" : Math.abs(x - 15) < 10 ? "red" : "steel",
    turtle: (x, y) =>
      near(x, y, 15, 16, 8, 6)
        ? near(x, y, 15, 15, 4, 4)
          ? "leaf"
          : "green"
        : "forest",
    airplane: (x, y) =>
      Math.abs(x - 15) < 3 ? "silver" : Math.abs(x - 15) > 9 ? "red" : "blue",
    windmill: (x, y) =>
      y > 19 ? "cream" : near(x, y, 15, 15, 3) ? "gold" : "brown",
    elephant: (x, y) =>
      near(x, y, 17, 13, 4, 5) ? "pink" : y > 23 ? "steel" : "silver",
    wateringCan: (x, y) => (x > 21 ? "copper" : x < 8 ? "teal" : "green"),
    crown: (x, y) =>
      near(x, y, 15, 23, 2)
        ? "red"
        : near(x, y, 8, 23, 1.4) || near(x, y, 22, 23, 1.4)
          ? "blue"
          : "gold",
    strawberry: (x, y) =>
      y < 10
        ? "forest"
        : [10, 15, 20, 24].some((yy, i) =>
              near(Math.abs(x - 15), y, i % 2 ? 3 : 6, yy, 0.8, 1.2),
            )
          ? "yellow"
          : "red",
    fox: (x, y) =>
      near(x, y, 15, 25, 2, 2) || y < 6 ? "black" : y > 20 ? "ivory" : "orange",
    submarine: (x, y) =>
      y < 13
        ? "steel"
        : y > 18 && y < 25 && x > 7 && x < 25
          ? "gold"
          : "yellow",
    palmTree: (x, y) => (y < 17 ? "forest" : y > 27 ? "sand" : "bark"),
    gramophone: (x, y) =>
      y < 16 && x > 12 ? "gold" : y > 24 ? "wood" : "brown",
    octopus: (x, y) =>
      y > 21 && Math.floor(y) % 4 < 1 ? "pink" : y > 17 ? "purple" : "coral",
    dragonfly: (x, y) =>
      Math.abs(x - 15) < 2.5 ? "forest" : y < 13 ? "ice" : "teal",
    robot: (x, y) =>
      y < 5
        ? "red"
        : y < 15
          ? "silver"
          : y < 22 && Math.abs(x - 15) < 4
            ? "gold"
            : y > 25
              ? "navy"
              : "blue",
    telescope: (x, y) => (y > 18 ? "wood" : x < 12 ? "steel" : "navy"),
    hotAirBalloon: (x, y) =>
      y > 25
        ? "wood"
        : y > 22
          ? "brown"
          : Math.abs(x - 15) < 3
            ? "gold"
            : Math.abs(x - 15) < 7
              ? "ivory"
              : "red",
    ferrisWheel: (x, y) =>
      near(x, y, 15, 14, 3)
        ? "gold"
        : near(x, y, 15, 14, 10, 10)
          ? "blue"
          : y > 23
            ? "steel"
            : "orange",
    peacock: (x, y) =>
      Math.abs(x - 15) < 3 && y > 13
        ? "navy"
        : near(Math.abs(x - 15), y, 8, 10, 2.5, 3)
          ? "gold"
          : y > 24
            ? "gold"
            : "teal",
    headphones: (x, y) =>
      y < 12 ? "black" : Math.abs(x - 15) > 7 ? "purple" : "steel",
    skateboard: (x, y) => (y > 23 ? "black" : y > 20 ? "steel" : "orange"),
    mountain: (x, y) =>
      x > 21 && y < 10
        ? "yellow"
        : y < 16
          ? "snow"
          : y > 25
            ? "forest"
            : "steel",
    tractor: (x, y) =>
      near(x, y, 7.5, 24, 6) || near(x, y, 23, 24, 4.5)
        ? "black"
        : y < 14
          ? "steel"
          : "green",
    suitcase: (x, y) =>
      y < 8
        ? "brown"
        : Math.abs(x - 9) < 1.4 || Math.abs(x - 21) < 1.4
          ? y > 13 && y < 17
            ? "gold"
            : "brown"
          : "wood",
    jellyfish: (x, y) => (y < 15 ? "pink" : x < 15 ? "purple" : "cyan"),
    piano: (x, y) => (y > 13 && y < 19 ? "ivory" : "black"),
    cat: (x, y) =>
      y < 11 && Math.abs(x - 15) > 8
        ? "pink"
        : y > 21 && Math.abs(x - 15) > 6
          ? "black"
          : "orange",
    scorpion: (x, y) =>
      y < 10 && x > 20 ? "brown" : x < 8 ? "copper" : "sand",
    seahorse: (x, y) =>
      x < 10 && y > 12 && y < 18 ? "copper" : y > 20 ? "gold" : "yellow",
    lantern: (x, y) =>
      Math.abs(x - 15) < 5 && y > 12 && y < 23
        ? y < 18
          ? "yellow"
          : "orange"
        : y > 23
          ? "black"
          : "copper",
    violin: (x, y) =>
      x > 19 && y < 10
        ? "brown"
        : Math.abs(x + y - 30) < 1 && y > 13
          ? "gold"
          : "terra",
    satellite: (x, y) =>
      x < 10 || (x > 20 && y > 16)
        ? Math.floor(x) % 4 < 1 || Math.floor(y) % 4 < 1
          ? "blue"
          : "navy"
        : y < 10
          ? "gold"
          : "ivory",
    mandala: (x, y) =>
      near(x, y, 15, 15, 4)
        ? "gold"
        : near(x, y, 15, 15, 8)
          ? "pink"
          : y < 15
            ? "purple"
            : "teal",
    gear: (x, y) =>
      near(x, y, 15, 15, 6)
        ? "copper"
        : near(x, y, 15, 15, 10)
          ? "silver"
          : "steel",
    sunFace: (x, y) => (near(x, y, 15, 15, 8) ? "yellow" : "orange"),
    compassRose: (x, y) =>
      !near(x, y, 15, 15, 10) ? "gold" : y < 15 ? "red" : "navy",
    royalShield: (x, y) =>
      !near(x, y, 15, 14, 9, 10) ? "gold" : x < 15 ? "blue" : "navy",
    heartRibbon: (x, y) => (y > 14 && y < 20 ? "gold" : "red"),
    cutDiamond: (x, y) =>
      y < 11
        ? "ice"
        : Math.abs(x - 15) < (28 - y) / 3
          ? "cyan"
          : x < 15
            ? "blue"
            : "teal",
    ornateCross: (x, y) =>
      near(x, y, 15, 13, 3)
        ? "red"
        : Math.abs(x - 15) < 2 || Math.abs(y - 13) < 2
          ? "gold"
          : "copper",
    royalCrown: (x, y) =>
      near(x, y, 15, 18, 2)
        ? "red"
        : y > 24
          ? "copper"
          : y < 9
            ? "yellow"
            : "gold",
    nauticalAnchor: (x, y) =>
      y < 10 ? "steel" : y > 10 && y < 14 ? "wood" : "navy",
    friendlyDragon: (x, y) =>
      x < 7 && y < 18
        ? "teal"
        : y > 20 && x > 9 && x < 16
          ? "cream"
          : y < 7
            ? "gold"
            : "green",
    risingPhoenix: (x, y) =>
      Math.abs(x - 15) < 3
        ? "gold"
        : y > 21
          ? "red"
          : Math.abs(x - 15) > 7
            ? "coral"
            : "orange",
    eagleHead: (x, y) =>
      near(x, y, 15, 17, 4, 7) ? "gold" : y < 11 ? "brown" : "ivory",
    koiFish: (x, y) =>
      y > 25
        ? "blue"
        : x < 8
          ? "orange"
          : y < 9 || y > 20
            ? "red"
            : x > 21
              ? "ivory"
              : x < 15
                ? "coral"
                : "ivory",
    gardenButterfly: (x, y) =>
      Math.abs(x - 15) < 2
        ? "black"
        : y > 18
          ? "teal"
          : near(Math.abs(x - 15), y, 9, 10, 6, 7)
            ? "orange"
            : "purple",
    gardenFlower: (x, y) =>
      y > 19 ? "green" : near(x, y, 15, 11, 4) ? "gold" : "pink",
    oldOak: (x, y) =>
      y > 20 || near(x, y, 15, 20, 3, 5) ? "bark" : y < 10 ? "leaf" : "forest",
    knightSword: (x, y) =>
      y > 18 && Math.abs(x - 15) < 3
        ? "wood"
        : y > 17 && y < 21
          ? "gold"
          : Math.abs(x - 15) < 3.5
            ? "silver"
            : "navy",
    ornateKey: (x, y) =>
      x < 11 && y > 20 ? "yellow" : band(x, y, 2) ? "gold" : "copper",
    diamondRing: (x, y) => (y < 13 ? (x < 15 ? "ice" : "cyan") : "gold"),
    parisTower: (x, y) => (y < 12 ? "copper" : y > 24 ? "brown" : "steel"),
    desertPyramid: (x, y) =>
      x > 20 && y < 10 ? "yellow" : y > 27 ? "sand" : x < 14 ? "sand" : "terra",
    castleTower: (x, y) =>
      near(x, y, 15, 14, 4)
        ? "black"
        : y < 10
          ? "steel"
          : y > 24
            ? "brown"
            : "cream",
    suspensionBridge: (x, y) =>
      y > 26
        ? "blue"
        : y > 22
          ? "wood"
          : (x > 4 && x < 8) || (x > 21 && x < 25)
            ? "terra"
            : "steel",
    cozyCottage: (x, y) =>
      y < 14
        ? "terra"
        : y > 26
          ? "wood"
          : x > 11 && x < 18 && y > 19
            ? "brown"
            : "cream",
    spaceRobot: (x, y) =>
      y < 5
        ? "red"
        : y < 16
          ? "silver"
          : Math.abs(x - 15) < 4 && y < 24
            ? "blue"
            : y > 25
              ? "navy"
              : "gold",
    spaceRocket: (x, y) =>
      y > 24
        ? "orange"
        : y < 7 || x < 9 || x > 21
          ? "red"
          : near(x, y, 15, 12, 4)
            ? "blue"
            : y > 19
              ? "steel"
              : "ivory",
    oceanSailboat: (x, y) =>
      y > 27
        ? "blue"
        : y > 21
          ? "wood"
          : Math.abs(x - 16) < 1.5
            ? "brown"
            : y < 6 && x > 16
              ? "red"
              : x < 16
                ? "ivory"
                : "cream",
    fortuneSeal: (x, y) =>
      Math.abs(x - 15) + Math.abs(y - 15) > 12 ? "gold" : "red",
    happyFace: (x, y) =>
      near(Math.abs(x - 15), y, 9, 16, 2) ? "pink" : "yellow",
    plus: (x, y) => (x < 12 || y < 12 ? "cyan" : "teal"),
    arrowUp: (x, y) => (y < 18 ? "green" : "forest"),
    envelope: (x, y) => (y < 12 ? "ivory" : x < 12 ? "cream" : "sand"),
    goblet: (x, y) => (y < 15 ? "gold" : y < 25 ? "yellow" : "copper"),
    pennant: (x, y) => (y < 18 && x > 5 ? "red" : "wood"),
    padlock: (x, y) => (y < 12 ? "silver" : y < 25 ? "gold" : "copper"),
    pawPrint: (x, y) => (y < 12 ? "pink" : x < 15 ? "wood" : "brown"),
    lightBulb: (x, y) => (y < 18 ? "yellow" : "steel"),
    kite: (x, y) => (y > 23 ? "gold" : x < 15 ? "pink" : "purple"),
    shovel: (x, y) => (y > 18 ? "steel" : y < 12 ? "wood" : "copper"),
    acorn: (x, y) => (y < 18 ? "bark" : "copper"),
    candle: (x, y) => (y < 13 ? "orange" : y > 26 ? "copper" : "cream"),
    icePop: (x, y) => (y > 24 ? "wood" : y < 11 ? "pink" : "red"),
    bowl: (x, y) => (y < 12 ? "ice" : y > 26 ? "navy" : "blue"),
    mitten: (x, y) => (y > 24 ? "cream" : y > 16 && y < 20 ? "pink" : "red"),
    paintBrush: (x, y) => (y > 22 ? "brown" : y > 16 ? "silver" : "teal"),
    puzzlePiece: (x, y) => (y < 9 ? "yellow" : x > 19 ? "terra" : "orange"),
    duck: (x, y) => (y > 19 ? "gold" : x > 24 && y < 14 ? "orange" : "yellow"),
    cupcake: (x, y) => (y < 9 ? "red" : y > 20 ? "wood" : "pink"),
    clover: (x, y) => (x < 15 && y < 16 ? "leaf" : y > 25 ? "forest" : "green"),
    lemon: (x, y) => (y < 10 ? "green" : "yellow"),
    pear: (x, y) => (y < 8 ? (x > 18 ? "forest" : "bark") : "leaf"),
    ginkgoLeaf: (x, y) => (y > 20 ? "wood" : y < 9 ? "yellow" : "gold"),
    chessPawn: (x, y) => (y < 14 ? "ivory" : y > 23 ? "copper" : "cream"),
    chessRook: (x, y) => (y < 12 ? "silver" : y > 23 ? "navy" : "steel"),
    quill: (x, y) => (y > 20 ? "wood" : x + y < 22 ? "ice" : "blue"),
    necktie: (x, y) =>
      y < 11 ? "purple" : band(x + y, 28, 3) ? "pink" : "navy",
    baseballCap: (x, y) => (y > 19 ? "navy" : x < 13 ? "cyan" : "blue"),
    saxophone: (x, y) => (y < 6 ? "brown" : x > 20 ? "copper" : "gold"),
    pineCone: (x, y) => (y < 8 ? "bark" : y % 6 < 3 ? "copper" : "wood"),
    bookStack: (x, y) =>
      y + 0.35 * (x - 15) < 12
        ? "red"
        : y + 0.35 * (x - 15) < 20
          ? "teal"
          : "navy",
    sandcastle: (x, y) => (y < 8 ? "red" : y > 24 ? "sand" : "gold"),
    terrarium: (x, y) =>
      y < 7
        ? "wood"
        : y > 22
          ? "brown"
          : x < 6 || x > 24 || y < 12
            ? "ice"
            : "leaf",
    mokaPot: (x, y) =>
      x > 23 || y < 6 ? "black" : y < 16 ? "silver" : "steel",
    windChime: (x, y) =>
      y < 13 ? "wood" : x < 12 ? "copper" : x < 19 ? "gold" : "silver",
    craneBird: (x, y) =>
      y > 20 || (x < 7 && y > 11)
        ? "black"
        : y < 6
          ? x > 25
            ? "gold"
            : "red"
          : "snow",
    campfire: (x, y) =>
      y > 23
        ? "bark"
        : Math.abs(x - 15) < 4 && y > 9
          ? "yellow"
          : y < 12
            ? "coral"
            : "orange",
    cableCar: (x, y) => (y < 12 ? "steel" : y > 23 ? "navy" : "red"),
    mantaRay: (x, y) =>
      y > 20 ? "navy" : Math.abs(x - 15) < 5 ? "steel" : "blue",
    conchShell: (x, y) =>
      x < 15 && y > 16 ? "ivory" : x + y > 37 ? "terra" : "pink",
    waterfall: (x, y) =>
      y > 24 || (Math.abs(x - 15) < 3 && y > 8)
        ? "cyan"
        : y < 9
          ? "forest"
          : "steel",
    observatory: (x, y) =>
      x > 20 && y < 13
        ? "steel"
        : y < 17
          ? "silver"
          : y > 24
            ? "navy"
            : "cream",
    pagoda: (x, y) =>
      y > 26 ? "steel" : y < 6 ? "gold" : y % 8 > 5 ? "terra" : "red",
    stoneArch: (x, y) => (y < 13 ? "silver" : x > 18 ? "steel" : "sand"),
    paddleSteamer: (x, y) =>
      y > 26 ? "blue" : y > 19 ? "wood" : y < 12 ? "black" : "ivory",
    rooster: (x, y) =>
      y < 5 || (y < 11 && x > 24)
        ? "red"
        : y > 23
          ? "gold"
          : x < 9
            ? "forest"
            : "copper",
    kingfisher: (x, y) =>
      y > 24
        ? "bark"
        : x > 21 && y < 12
          ? "navy"
          : y > 12 && x > 12
            ? "orange"
            : "cyan",
    deepSeaDiver: (x, y) =>
      y > 18 ? "wood" : near(x, y, 15, 10, 5) ? "ice" : "copper",
    carousel: (x, y) =>
      y > 24 ? "red" : y > 14 ? "gold" : x < 11 || x > 20 ? "red" : "cream",
    sundial: (x, y) =>
      y > 21 ? "steel" : x > 13 && y < 12 ? "copper" : "sand",
    watermelonSlice: (x, y) => {
      const rim = ((x - 15) / 13) ** 2 + ((y - 8) / 19) ** 2;
      return rim > 0.87 ? "forest" : rim > 0.71 ? "leaf" : "red";
    },
    cassetteTape: (x, y) =>
      y > 18 || y < 8
        ? "black"
        : near(x, y, 8, 14.5, 4) || near(x, y, 22, 14.5, 4)
          ? "silver"
          : y < 12
            ? "orange"
            : "ivory",
    bambooPanda: (x, y) =>
      y < 8 ||
      near(x, y, 10.6, 12.3, 3.3) ||
      near(x, y, 19.3, 12.3, 3.3) ||
      (y > 18 && (!near(x, y, 15, 23, 6, 5) || y > 26))
        ? "black"
        : y < 19
          ? "snow"
          : "ivory",
    typewriter: (x, y) =>
      y < 10
        ? "ivory"
        : y < 15
          ? "silver"
          : y > 24 || (y > 17 && x > 5 && x < 24)
            ? "black"
            : "teal",
    filmProjector: (x, y) =>
      y < 12
        ? near(x, y, 8, 8, 3.6) || near(x, y, 20, 8, 3.6)
          ? "black"
          : "silver"
        : y > 22 || x > 25
          ? "steel"
          : "navy",
    accordion: (x, y) =>
      x < 7 && y > 8 && y < 21
        ? "ivory"
        : x > 21 || x < 8
          ? "red"
          : Math.floor(x / 1.6) % 2
            ? "brown"
            : "wood",
    rhinoceros: (x, y) =>
      x > 24 && y < 18
        ? "ivory"
        : y > 22
          ? "steel"
          : y < 15 && x < 15
            ? "silver"
            : "navy",
    waterTower: (x, y) =>
      y < 10 ? "navy" : y > 20 ? "wood" : y < 15 ? "cyan" : "blue",
    harborSeal: (x, y) =>
      y > 26
        ? "blue"
        : x > 22 && y > 15
          ? "ivory"
          : near(x, y, 15, 17, 1.1) || near(x, y, 9, 19, 1.1)
            ? "navy"
            : y > 19
              ? "steel"
              : "silver",
    toriiGate: (x, y) =>
      y < 8 || y > 26 ? "black" : y < 11 || y > 17 ? "red" : "coral",
    sewingMachine: (x, y) =>
      y < 5
        ? "red"
        : y > 23
          ? "wood"
          : y > 17 && x < 9
            ? "silver"
            : y < 13 && x > 23
              ? "gold"
              : "teal",
    streetcar: (x, y) =>
      y < 8 || y > 24 ? "steel" : y < 17 ? "cream" : y > 20 ? "navy" : "green",
    toucan: (x, y) =>
      y > 26
        ? "bark"
        : x > 18 && y < 13
          ? x > 25
            ? "red"
            : "orange"
          : x > 12 && y > 8 && y < 16
            ? "ivory"
            : "black",
    pineapple: (x, y) =>
      y < 10
        ? x < 15
          ? "leaf"
          : "forest"
        : Math.floor((x + y) / 3) % 2
          ? "yellow"
          : "gold",
    shoreCrab: (x, y) =>
      y < 14 ? "coral" : y > 20 || x < 8 || x > 22 ? "red" : "orange",
    camperVan: (x, y) =>
      y > 23 || near(x, y, 8, 24, 3) || near(x, y, 23, 24, 3)
        ? "black"
        : y < 16
          ? "ivory"
          : "cyan",
    hedgehog: (x, y) =>
      x > 20 && y > 15
        ? x > 26
          ? "black"
          : "cream"
        : y > 23
          ? "wood"
          : y < 14
            ? "bark"
            : "brown",
    broccoli: (x, y) =>
      y > 18
        ? "leaf"
        : near(x, y, 8, 11, 5, 6) || near(x, y, 20, 7, 4, 3)
          ? "green"
          : "forest",
    sunflower: (x, y) =>
      y > 20 ? "green" : near(x, y, 14.5, 11, 6, 5) ? "brown" : "yellow",
    snareDrum: (x, y) =>
      y < 9
        ? "wood"
        : y < 15
          ? "ivory"
          : y > 24 || x < 6 || x > 24
            ? "silver"
            : "red",
    harvestPumpkin: (x, y) =>
      y < 8
        ? x > 18
          ? "leaf"
          : "bark"
        : Math.abs(x - 15) > 6
          ? "terra"
          : "orange",
    igloo: (x, y) =>
      x > 19 && y > 14 ? "ice" : y > 23 ? "blue" : y < 14 ? "snow" : "silver",
    monstera: (x, y) =>
      y > 23 || band(x + 2, y, 1.3) ? "leaf" : x > 14 ? "forest" : "green",
    lotusBlossom: (x, y) =>
      y > 24 ? "leaf" : y < 13 && Math.abs(x - 15) < 5 ? "ivory" : "pink",
    giraffe: (x, y) =>
      y > 25 ||
      (x > 17 && y < 4) ||
      near(x, y, 14, 19, 3, 2) ||
      near(x, y, 19, 12, 2, 3) ||
      near(x, y, 6, 20, 2, 3)
        ? "brown"
        : x > 21 && y < 9
          ? "cream"
          : "gold",
    mapleLeaf: (x, y) =>
      band(x, 15, 1.2) && y > 14 ? "copper" : y < 15 ? "red" : "orange",
    lunarRover: (x, y) =>
      y > 26
        ? "steel"
        : y > 20
          ? "black"
          : y < 11
            ? "silver"
            : x > 24
              ? "blue"
              : "gold",
    flamingo: (x, y) =>
      x > 25 && y > 5 ? "black" : y > 19 || x > 24 ? "coral" : "pink",
    microscope: (x, y) =>
      y > 26 || (y > 17 && x < 18)
        ? "black"
        : x > 19
          ? "teal"
          : y < 8
            ? "steel"
            : "silver",
    maracas: (x, y) =>
      y > 15
        ? "wood"
        : y > 10 || (x > 16 && y < 6)
          ? "gold"
          : x < 15
            ? "red"
            : "teal",
  };
  const cache = new WeakMap();
  function colors(level) {
    if (cache.has(level)) return cache.get(level);
    const painter = painters[level.id];
    if (!painter) throw new Error("Missing nonogram painting: " + level.id);
    const n = level.rows.length;
    const result = level.rows.flatMap((row, r) =>
      [...row].map((cell, c) => {
        if (cell !== "#") return null;
        const x = ((c + 0.5) * 30) / n;
        const y = ((r + 0.5) * 30) / n;
        const material = painter(x, y);
        const light = (x - 15) * 0.45 + (y - 15) * 0.7;
        return materials[material][light < -5 ? 0 : light > 7 ? 2 : 1];
      }),
    );
    Object.freeze(result);
    cache.set(level, result);
    return result;
  }
  return { colors, ids: Object.keys(painters) };
})();
