"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const { Worker } = require("node:worker_threads");
const acorn = require("acorn");
const postcss = require("postcss");

const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const site = published ? path.join(root, "_site") : root;
const read = (asset) => fs.readFileSync(path.join(site, asset), "utf8");
const clean = (value) => JSON.parse(JSON.stringify(value));
const context = vm.createContext({
  WorkTimeApp: { games: {}, services: {} },
  performance,
  setTimeout,
  clearTimeout,
});
const load = (asset) =>
  vm.runInContext(read(asset), context, { filename: asset });
for (const module of ["rules", "ai", "engine", "grid"])
  load(`assets/js/games/rummikub-${module}.js`);
load("assets/js/services/game-archive.js");
const {
  rummikubRules: rules,
  rummikubAi: ai,
  rummikubGrid: grid,
  rummikubEngine: engine,
} = context.WorkTimeApp.games;
const { gameArchive: archive } = context.WorkTimeApp.services;
const [joker, second] = rules.jokerIds;
const [red, blue, black, orange] = rules.colors.map(
  (_, color) => (rank, copy) => rules.tileId(color, rank, copy),
);
const face = (id) => rules.tiles[id].face;
const deck = rules.tiles.map(({ id }) => id);
const run = (tile, ...ranks) => ranks.map((rank) => tile(rank));
const action = (board, faces = {}) => ({ type: "play", board, faces });

function fixture(hands, board = [], settings = {}) {
  const used = new Set([...hands.flat(), ...board.flat()]);
  return {
    ...rules.create(hands.length),
    hands,
    deck: deck.filter((id) => !used.has(id)),
    board,
    opened: hands.map(() => Boolean(board.length)),
    turn: 0,
    ...settings,
  };
}

const first = (view) => {
  for (const candidate of ai.search(view)) if (candidate) return candidate;
  return null;
};
const valid = (view, play) =>
  rules
    .playOptions(view, play.board)
    .some(
      ({ faces }) =>
        Object.keys(faces).length === Object.keys(play.faces).length &&
        Object.keys(faces).every((id) => faces[id] === play.faces[id]),
    );

test("deals 106 unique tiles, starts with highest draw, and restores the deal", () => {
  for (const seats of [2, 3, 4]) {
    const starters = new Set();
    for (let index = 1; index <= 60; index++) {
      const seed = (index * 0x9e3779b9) >>> 0;
      const state = rules.create(seats, "normal", seed);
      starters.add(state.turn);
      assert.equal(
        state.hands.every((hand) => hand.length === 14),
        true,
      );
      assert.equal(state.deck.length, 106 - 14 * seats);
      assert.equal(new Set([...state.hands.flat(), ...state.deck]).size, 106);
      assert.equal(state.timed, true);
      assert.deepEqual(clean(rules.restore(state)), clean(state));
    }
    assert.equal(starters.size, seats);
  }
  const firstDeal = rules.create(4, "normal", 19);
  assert.deepEqual(clean(firstDeal), clean(rules.create(4, "normal", 19)));
  assert.equal(rules.points([joker, second]), 60);
  assert.equal(
    rules.restore({
      ...firstDeal,
      deck: [...firstDeal.deck.slice(1), firstDeal.hands[0][0]],
    }),
    null,
  );
});

test("opens with at least thirty points of rack tiles; a joker uses its represented value", () => {
  const rack = [red(9), red(10), joker, blue(11), blue(12), second];
  const table = [run(orange, 3, 4, 5)];
  const state = fixture([rack, [black(1)]], table, { opened: [false, true] });
  const opening = [...table, [red(9), red(10), joker]];
  assert.equal(
    rules.apply(state, action(opening, { [joker]: face(red(8)) })),
    null,
  );
  assert.equal(
    rules.apply(
      state,
      action([...table, [joker, red(9), red(10)]], { [joker]: face(red(8)) }),
    ),
    null,
  );
  const next = rules.apply(state, action(opening, { [joker]: face(red(11)) }));
  assert.equal(next.opened[0], true);
  assert.equal(next.hands[0].includes(joker), false);
  const below = fixture([[red(2), red(3), joker], [blue(6)]]);
  assert.equal(first(rules.view(below)), null);
  assert.equal(rules.openingProgress([opening[1]], rack), 30);
  assert.equal(rules.groupKind(run(red, 12, 13, 1)), null);
  assert.equal(rules.groupKind([red(3), red(3, 1), blue(3)]), null);
  assert.equal(rules.groupKind([red(3), blue(3), black(3), orange(3)]), "set");
  assert.equal(
    rules.playOptions(rules.view(state), [[...table[0], red(9)], opening[1]])
      .length,
    0,
  );
  const ambiguous = fixture([[blue(10), joker, second], [red(1)]]);
  assert.ok(
    rules.playOptions(rules.view(ambiguous), [[blue(10), joker, second]])
      .length > 1,
  );
});

test("supports the four joker release patterns and rejects silently changing a joker in place", () => {
  const examples = [
    {
      board: [[red(3), blue(3), joker]],
      old: black(3),
      newBoard: [
        [red(3), blue(3), orange(3)],
        [joker, red(11), red(12)],
      ],
      hand: [orange(3), red(11), red(12)],
      next: red(10),
    },
    {
      board: [[red(2), red(3), joker, red(5), red(6)]],
      old: red(4),
      newBoard: [
        run(red, 1, 2, 3),
        run(red, 5, 6, 7),
        [joker, blue(11), blue(12)],
      ],
      hand: [red(1), red(7), blue(11), blue(12)],
      next: blue(10),
    },
    {
      board: [[blue(6), blue(7), joker]],
      old: blue(8),
      newBoard: [run(blue, 5, 6, 7), [red(10), black(10), joker]],
      hand: [blue(5), red(10), black(10)],
      next: blue(10),
    },
    {
      board: [
        [black(1), black(2), joker],
        [red(1), blue(1), orange(1)],
        [red(2), blue(2), orange(2)],
      ],
      old: black(3),
      newBoard: [
        [red(1), blue(1), orange(1), black(1)],
        [red(2), blue(2), orange(2), black(2)],
        [joker, black(10), black(11)],
      ],
      hand: run(black, 10, 11),
      next: black(9),
    },
  ];
  for (const example of examples) {
    const state = fixture([example.hand, [blue(13)]], example.board, {
      faces: { [joker]: face(example.old) },
    });
    const confirmed = rules.apply(
      state,
      action(example.newBoard, { [joker]: face(example.next) }),
    );
    assert.ok(confirmed);
    assert.equal(confirmed.hands[0].length, 0);
    assert.ok(rules.restore(confirmed));
  }
  const original = [[joker, red(11), red(12)]];
  const set = run(red, 4, 5, 6);
  const state = fixture([set, [blue(1)]], original, {
    faces: { [joker]: face(red(10)) },
  });
  assert.equal(
    rules.apply(
      state,
      action([[red(11), red(12), joker], set], { [joker]: face(red(13)) }),
    ),
    null,
  );
  assert.equal(rules.apply(state, action([set])), null);
  assert.equal(
    rules.apply(
      state,
      action([...original, set, set], { [joker]: face(red(10)) }),
    ),
    null,
  );
  assert.ok(
    rules.apply(state, action([...original, set], { [joker]: face(red(10)) })),
  );
});

test("draw ends the turn; timeout rolls back table edits and draws up to three", () => {
  const board = [run(red, 1, 2, 3)];
  const state = fixture([[blue(1)], [blue(2)]], board);
  const drawn = rules.apply(state, { type: "draw", incomplete: true });
  assert.equal(drawn.hands[0].length, 2);
  assert.equal(drawn.turn, 1);
  assert.deepEqual(clean(drawn.board), board);
  const penalized = rules.apply(state, { type: "timeout", incomplete: true });
  assert.equal(penalized.hands[0].length, 4);
  assert.deepEqual(clean(penalized.board), board);
  assert.equal(
    rules.apply(state, { type: "timeout", incomplete: false }).hands[0].length,
    2,
  );
  assert.equal(
    rules.apply(
      { ...state, deck: state.deck.slice(0, 2) },
      { type: "timeout", incomplete: true },
    ).hands[0].length,
    3,
  );
  assert.equal(
    rules.apply(
      { ...state, timed: false },
      { type: "timeout", incomplete: true },
    ),
    null,
  );
  assert.equal(rules.apply(state, { type: "pass" }), null);
});

test("empty stock triggers adjudication and only a confirmed block scores the game", () => {
  let state = {
    ...fixture([[red(1)], [blue(1)], [black(5), joker]]),
    deck: [],
  };
  for (let seat = 0; seat < 3; seat++)
    state = rules.apply(state, { type: "pass" });
  assert.equal(rules.checking(state), true);
  assert.equal(rules.result(state), null);
  assert.equal(rules.apply(state, { type: "pass" }), null);
  assert.equal(rules.resolveBlocked(state, true).passes, 0);
  const result = rules.result(rules.resolveBlocked(state, false));
  assert.deepEqual(clean(result.handPoints), [1, 1, 35]);
  assert.deepEqual(clean(result.winners), [0, 1]);
  assert.deepEqual(clean(result.scores), [17, 17, -34]);
});

test("counts games per round, preserves results across games, and compares wins then points", () => {
  for (const seats of [2, 3, 4]) {
    let state = rules.create(seats, "hard", 99, false, 2);
    for (let index = 0; index < 2 * seats; index++) {
      const placed = run(red, 9, 10, 11);
      const ended = rules.apply(
        fixture(
          [
            placed,
            ...Array.from({ length: seats - 1 }, (_, seat) => [blue(seat + 1)]),
          ],
          [],
          {
            rounds: state.rounds,
            results: state.results,
            difficulty: state.difficulty,
            timed: state.timed,
          },
        ),
        action([placed]),
      );
      assert.equal(rules.standings(ended).wins[0], index + 1);
      assert.equal(rules.matchFinished(ended), index === 2 * seats - 1);
      assert.deepEqual(clean(rules.result(ended).winners), [0]);
      assert.ok(rules.restore(ended));
      state = rules.nextGame(ended, 100 + index);
      if (state) assert.equal(state.results.length, index + 1);
    }
    assert.equal(state, null);
  }
  const seed = rules.create(2, "normal", 8, false, 2);
  assert.deepEqual(
    clean(
      rules.standings({
        ...seed,
        results: [
          [0, 3],
          [3, 0],
        ],
      }).winners,
    ),
    [0, 1],
  );
  assert.deepEqual(
    clean(
      rules.standings({
        ...seed,
        results: [
          [0, 5],
          [3, 0],
        ],
      }).winners,
    ),
    [0],
  );
  assert.deepEqual(
    clean(
      rules.standings({
        ...seed,
        results: [
          [0, 5],
          [30, 0],
          [0, 5],
        ],
      }).winners,
    ),
    [0],
  );
});

test("round-trips a draft with joker choice and clock, and keeps older backups importable", async () => {
  const state = fixture([[red(10), blue(10), joker], [blue(1)]]);
  const draft = [
    [26, red(10)],
    [27, blue(10)],
    [28, joker],
  ];
  const envelope = {
    version: 1,
    state,
    layout: [],
    draft,
    draftChoice: 1,
    clock: { remaining: 34_450, deadline: null },
  };
  const id = "game-rummikub";
  const migrated = {
    ...envelope,
    layoutVersion: grid.layoutVersion,
    draft: draft.map(([, id], column) => [grid.slotForCell(2, column), id]),
  };
  assert.deepEqual(clean(archive.normalize(id, envelope)), clean(migrated));
  const rackLayout = {
    mode: "sets",
    rows: [[[null, red(10), blue(10)]], [[null], [joker]]],
  };
  assert.deepEqual(
    clean(archive.normalize(id, { ...envelope, rackLayout })),
    clean({
      ...migrated,
      rackLayout: { mode: "sets", rows: [[[red(10), blue(10)]], [[joker]]] },
    }),
  );
  assert.deepEqual(
    clean(
      archive.normalize(id, {
        ...envelope,
        rackLayout: {
          ...rackLayout,
          rows: [[[red(10), red(10)]], [[joker]]],
        },
      }),
    ),
    clean(migrated),
  );
  assert.throws(
    () => archive.normalize(id, { ...envelope, draft: [[0, blue(1)]] }),
    { code: "invalid" },
  );
  assert.throws(() => archive.normalize(id, { ...envelope, draftChoice: 4 }), {
    code: "invalid",
  });
  assert.throws(
    () =>
      archive.normalize(id, {
        ...envelope,
        clock: { remaining: 60_001, deadline: null },
      }),
    { code: "invalid" },
  );
  const timed = {
    ...envelope,
    clock: { remaining: 34_450, deadline: 1700000000000 },
  };
  assert.deepEqual(clean(archive.normalize(id, timed).clock), timed.clock);

  const storage = new Map([["worktime.games.tile-meld.v1", "old local data"]]);
  const owner = archive.create(() => ({
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  }));
  owner.session().setItem(archive.keys[id], JSON.stringify(envelope));
  assert.equal(owner.progressSummary(id).kind, "saved");
  const value = owner.snapshot();
  value.games["game-tile-meld"] = { state: "retired" };
  assert.deepEqual(Object.keys(archive.validate(value).games), [id]);
  await owner.replace(value, async () => ({ persisted: true }));
  assert.deepEqual(clean(owner.snapshot().games[id]), clean(migrated));
  assert.equal(storage.get("worktime.games.tile-meld.v1"), "old local data");

  const raw = Object.fromEntries(
    Object.keys(archive.keys)
      .filter((entry) => entry !== id)
      .map((entry) => [entry, null]),
  );
  storage.set(
    archive.JOURNAL,
    JSON.stringify({
      version: 1,
      revision: "legacy",
      before: { ...raw, "game-tile-meld": "old" },
    }),
  );
  owner.recover();
  assert.equal(storage.has(archive.JOURNAL), false);
  assert.deepEqual(clean(owner.snapshot().games[id]), clean(migrated));
});

test("the rack puts complete melds first and keeps all loose cards together", () => {
  const hand = [
    black(2),
    blue(2),
    orange(6),
    black(9, 1),
    red(5),
    red(9),
    orange(9),
    red(2),
    black(9),
    blue(4),
  ];
  const sameRank = grid.handGroups(hand, "sets");
  assert.deepEqual(clean(sameRank.melds), [
    [red(2), blue(2), black(2)],
    [red(9), black(9, 1), orange(9)],
  ]);
  assert.deepEqual(clean(sameRank.loose), [
    blue(4),
    red(5),
    orange(6),
    black(9),
  ]);

  // Two complete runs cover all six tiles; a single run of four leaves two spare.
  const duplicateRuns = [red(1), red(2), red(2, 1), red(3), red(3, 1), red(4)];
  const duplicateSets = [
    red(7),
    red(7, 1),
    blue(7),
    blue(7, 1),
    black(7),
    orange(7),
  ];
  for (const [cards, mode, kind] of [
    [duplicateRuns, "runs", "run"],
    [duplicateSets, "sets", "set"],
  ]) {
    const { melds, loose } = grid.handGroups(cards, mode);
    assert.equal(melds.length, 2);
    assert.ok(melds.every((group) => rules.groupKind(group) === kind));
    assert.deepEqual(clean(melds.flat().sort(rules.order)), cards);
    assert.equal(loose.length, 0);
  }

  const wild = grid.handGroups(
    [red(1), red(3), blue(9), blue(11), joker, second],
    "runs",
  );
  assert.deepEqual(clean(wild.melds), [
    [red(1), joker, red(3)],
    [blue(9), second, blue(11)],
  ]);
  assert.equal(wild.loose.length, 0);
});

test("rack grooves fill left to right before continuing on the second row", () => {
  const first = run(red, 1, 2, 3);
  const second = run(blue, 9, 10, 11);
  const loose = [red(9), black(8), orange(3), joker];
  const hand = { melds: [first, second], loose };
  const rows = (width) => clean(grid.handRows(hand, width, 50, 5, 15));
  assert.deepEqual(rows(405), [
    [first, second, loose.slice(0, 1)],
    [loose.slice(1)],
  ]);
  assert.deepEqual(rows(250), [[first], [second, loose]]);
  assert.deepEqual(rows(150), [[first], [second, loose]]);
  assert.deepEqual(clean(grid.handRows({ melds: [], loose }, 110, 50, 5, 15)), [
    [loose.slice(0, 2)],
    [loose.slice(2)],
  ]);
  assert.deepEqual(
    clean(grid.handRows({ melds: [], loose: [] }, 300, 50, 5, 15)),
    [[], []],
  );
});

test("the rack keeps staged positions and re-sorts on confirmed plays and draws", () => {
  const existing = run(blue, 9, 10, 11);
  const played = run(red, 9, 10, 11);
  const kept = [red(4), red(5), red(6), blue(4), black(4)];
  const hand = [...played, ...kept];
  const state = fixture([hand, [orange(5)]], [existing]);
  const drawn = orange(4);
  state.deck = [...state.deck.filter((id) => id !== drawn), drawn];

  function controller(mode) {
    let savedRack;
    const game = vm.createContext({
      rules,
      grid,
      state,
      committedCells: new Map(existing.map((id, slot) => [slot, id])),
      rackLayout: {
        mode,
        rows: [
          [[played[0], kept[0], played[1]]],
          [[played[2], ...kept.slice(1)]],
        ],
      },
      rackSortPending: false,
      handSort: mode,
      clock: null,
      tick: null,
      clearTimeout() {},
      newClock: () => null,
      schedule() {},
      sizeBoard() {},
      editable: () => false,
      t: (key) => key,
      getComputedStyle: () => ({
        paddingLeft: "5",
        paddingRight: "5",
        columnGap: "5",
      }),
      node(tag, className, parent) {
        const element = {
          className,
          children: [],
          dataset: {},
          attributes: {},
          style: { setProperty() {} },
          setAttribute(name, value) {
            this.attributes[name] = value;
          },
          getBoundingClientRect: () => ({ width: 50 }),
          remove() {
            parent.children.splice(parent.children.indexOf(element), 1);
          },
        };
        parent.children.push(element);
        return element;
      },
      tile(parent, id) {
        const card = game.node("span", "tm-tile", parent);
        card.id = id;
        return card;
      },
      save() {
        savedRack = clean(game.rackLayout);
      },
      render() {
        game.boardView = {
          rows: { children: [] },
          geometry: grid.geometry(650, 240, game.draft.cells.keys()),
          rack: {
            grooves: [{ clientWidth: 260 }, { clientWidth: 260 }],
            tracks: [{ children: [] }, { children: [] }],
          },
        };
        game.renderBoard();
        game.fitRack();
      },
    });
    loadControllerFunctions(game, [
      "makeDraft",
      "canMove",
      "moveTile",
      "commit",
      "renderBoard",
      "fitRack",
      "sortRack",
    ]);
    game.makeDraft();
    game.render();
    return {
      game,
      positions: () =>
        game.boardView.rack.tracks.map(({ children }) =>
          children.map((group) => group.children.map(({ id }) => id ?? null)),
        ),
      staged: () =>
        game.boardView.canvas.children.filter(({ dataset }) => dataset.staged),
      saved: () => savedRack,
    };
  }

  for (const mode of ["runs", "sets"]) {
    const play = controller(mode);
    assert.equal(play.game.moveTile(existing[0], -1), true);
    assert.equal(play.staged().length, 0);
    assert.equal(play.game.moveTile(existing[0], 0), true);
    assert.equal(play.game.moveTile(played[0], 4), false);
    assert.equal(play.game.moveTile(played[0], 3), true);
    for (const [index, id] of played.entries())
      assert.equal(play.game.moveTile(id, index + 4), true);
    assert.deepEqual(
      play.staged().map(({ id }) => id),
      played,
    );
    assert.ok(
      play
        .staged()
        .every(
          ({ attributes }) => attributes["aria-description"] === "stagedTile",
        ),
    );
    assert.deepEqual(play.positions(), [
      [[null, kept[0], null]],
      [[null, ...kept.slice(1)]],
    ]);
    assert.equal(play.game.commit(action([[played[0]]])), false);
    assert.equal(play.game.moveTile(played[0], "hand"), true);
    assert.deepEqual(
      play.staged().map(({ id }) => id),
      played.slice(1),
    );
    assert.equal(play.positions()[0][0][0], played[0]);
    assert.equal(play.game.moveTile(played[0], 4), true);
    play.game.makeDraft(new Map(play.game.draft.cells));
    play.game.render();
    assert.deepEqual(
      play.staged().map(({ id }) => id),
      played,
    );
    assert.equal(play.game.commit(action([existing, played])), true);
    assert.equal(play.staged().length, 0);
    const meld =
      mode === "runs" ? kept.slice(0, 3) : [red(4), blue(4), black(4)];
    assert.deepEqual(play.positions()[0][0], meld);
    assert.deepEqual(play.saved(), { mode, rows: play.positions() });
    assert.deepEqual(play.positions().flat(2).toSorted(), kept.toSorted());

    for (const take of [
      { type: "draw" },
      { type: "timeout", incomplete: true },
    ]) {
      const draw = controller(mode);
      assert.equal(draw.game.moveTile(played[0], 3), true);
      assert.equal(draw.game.commit(take), true);
      assert.equal(draw.staged().length, 0);
      const expected = clean(
        grid.createRackLayout(
          draw.game.state.hands[0],
          [],
          mode,
          250,
          50,
          5,
          5,
        ),
      );
      assert.deepEqual(draw.positions(), expected.rows);
      assert.deepEqual(draw.saved(), expected);
      assert.ok(draw.positions().flat(2).includes(drawn));
    }
  }
});

test("explicit rack sorting compacts visible tiles and reserves spots for staged tiles", () => {
  const meld = run(red, 9, 10, 11);
  const loose = blue(6);
  const staged = [orange(3), black(2)];
  const rack = grid.createRackLayout(
    [loose, ...meld],
    staged,
    "runs",
    250,
    50,
    5,
    15,
  );
  assert.deepEqual(clean(rack), {
    mode: "runs",
    rows: [[meld, [loose]], [staged]],
  });
  assert.deepEqual(
    clean(grid.restoreRackLayout(rack, [loose, ...meld, ...staged])),
    clean(rack),
  );
  assert.equal(grid.restoreRackLayout(rack, [loose, ...meld]), null);
});

test("the board leaves one playable cell around tiles and a pan-only buffer beyond it", () => {
  const at = (row, column, geometry) =>
    grid.slotAt(
      geometry.offsetX +
        (column - geometry.columnStart + 0.5) * geometry.cellWidth,
      geometry.offsetY + (row - geometry.rowStart + 0.5) * geometry.cellHeight,
      geometry,
    );
  const layout = new Map([[0, red(1)]]);
  const initial = grid.geometry(650, 480, layout.keys());
  assert.equal(initial.cellWidth * grid.columns, 650);
  assert.deepEqual(
    [
      initial.firstColumn,
      initial.lastColumn,
      initial.firstRow,
      initial.lastRow,
    ],
    [-1, 1, -1, 1],
  );
  assert.deepEqual(
    [initial.columnStart, initial.columnEnd, initial.rowStart, initial.rowEnd],
    [-3, 3, -2, 2],
  );
  assert.ok(initial.offsetX > 0 && initial.offsetY > 0);
  assert.equal(grid.slotAt(0, 0, initial), undefined);
  for (const [row, col] of [
    [0, -3],
    [0, -2],
    [0, 2],
    [0, 3],
    [-2, 0],
    [2, 0],
  ])
    assert.equal(at(row, col, initial), undefined);
  const edges = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];
  for (const [index, [row, col]] of edges.entries()) {
    const slot = at(row, col, initial);
    assert.equal(slot, grid.slotForCell(row, col));
    assert.equal(grid.place(layout, blue(index + 1), slot, new Set()), true);
  }
  const expanded = grid.geometry(650, 480, layout.keys());
  assert.equal(expanded.columnStart, initial.columnStart - 1);
  assert.equal(expanded.columnEnd, initial.columnEnd + 1);
  assert.equal(expanded.rowStart, initial.rowStart - 1);
  assert.equal(expanded.rowEnd, initial.rowEnd + 1);
  assert.equal(expanded.cellWidth, initial.cellWidth);
  assert.equal(at(0, 0, expanded), 0);
  for (const [row, col] of edges)
    assert.equal(at(row, col, expanded), at(row, col, initial));
  layout.delete(grid.slotForCell(0, 1));
  assert.equal(
    grid.geometry(650, 480, layout.keys()).lastColumn,
    initial.lastColumn,
  );

  const tall = grid.geometry(240, 600, [], 0.75);
  assert.ok((tall.rowEnd - tall.rowStart + 1) * tall.cellHeight >= 600);
  const lowest = grid.slotForCell(grid.maxRows - 1, 0);
  const atLimit = grid.geometry(650, 240, [lowest]);
  assert.equal(atLimit.lastRow, grid.maxRows - 1);
  assert.equal(atLimit.rowEnd, grid.maxRows);
  assert.equal(grid.slotForCell(grid.maxRows, 0), undefined);
});

test("wheel zoom clamps both ends and keeps the same slot under the pointer", () => {
  assert.equal(grid.wheelZoom(1, 5000), 0.75);
  assert.equal(grid.wheelZoom(1, -80), 1);
  const zoomedOut = grid.wheelZoom(1, 80);
  assert.ok(zoomedOut < 1);
  const zoomedBack = grid.wheelZoom(zoomedOut, -40);
  assert.ok(zoomedBack > zoomedOut && zoomedBack < 1);
  assert.equal(grid.wheelZoom(zoomedOut, -5000), 1);
  const occupied = [grid.slotForCell(-3, -4), grid.slotForCell(10, 15)];
  const before = grid.geometry(650, 240, occupied);
  const after = grid.geometry(650, 240, occupied, zoomedOut);
  const x = 143;
  const y = 134;
  const leftBefore = -before.columnStart * before.cellWidth;
  const topBefore = -before.rowStart * before.cellHeight;
  const left = grid.zoomOffset(
    leftBefore,
    x,
    before.cellWidth,
    after.cellWidth,
  );
  const top = grid.zoomOffset(
    topBefore,
    y,
    before.cellHeight,
    after.cellHeight,
  );
  assert.equal(after.columnStart, before.columnStart);
  assert.equal(after.rowStart, before.rowStart);
  assert.equal(
    grid.slotAt(left + x, top + y, after),
    grid.slotAt(leftBefore + x, topBefore + y, before),
  );
});

test("an edge tile can extend a group across the former border and survive a reload", () => {
  const group = [red(12), blue(12), orange(12), black(12)];
  const board = [group.slice(0, 3)];
  const hand = [red(4), group[3]];
  const state = fixture([hand, [blue(1)]], board);
  const layout = new Map(
    board[0].map((id, col) => [grid.slotForCell(-2, 10 + col), id]),
  );
  const geometry = grid.geometry(650, 240, layout.keys());
  const target = grid.slotAt(
    geometry.offsetX + (13 - geometry.columnStart + 0.5) * geometry.cellWidth,
    geometry.offsetY + (-2 - geometry.rowStart + 0.5) * geometry.cellHeight,
    geometry,
  );
  assert.equal(target, grid.slotForCell(-2, 13));
  assert.equal(
    grid.canPlace(layout, group[3], target, new Set(board.flat())),
    false,
  );
  const staged = new Map(layout);
  assert.equal(grid.place(staged, group[3], target, new Set()), true);
  assert.deepEqual(clean(grid.groups(staged)), [group]);
  const envelope = {
    version: 1,
    state,
    layoutVersion: grid.layoutVersion,
    layout: grid.ordered(layout),
    draft: grid.ordered(staged),
    clock: { deadline: null, remaining: 60_000 },
  };
  assert.deepEqual(
    clean(archive.normalize("game-rummikub", envelope)),
    clean(envelope),
  );
  const next = rules.apply(state, action(grid.groups(staged)));
  const confirmed = {
    ...envelope,
    state: next,
    layout: grid.ordered(staged),
    draft: undefined,
  };
  assert.deepEqual(
    clean(archive.normalize("game-rummikub", confirmed)),
    clean(confirmed),
  );
  assert.deepEqual(
    clean(grid.ordered(grid.arrange([group], layout))),
    clean(grid.ordered(staged)),
  );
});

test("the scrollable canvas fills the board and remains draggable", () => {
  const stylesheet = postcss.parse(read("assets/css/rummikub.css"));
  const declarations = (selector) => {
    const styles = {};
    stylesheet.walkRules(".game-rummikub " + selector, (rule) => {
      rule.walkDecls(({ prop, value }) => {
        styles[prop] = value;
      });
    });
    return styles;
  };
  const desk = declarations(".tm-desk");
  assert.equal(desk.position, "relative");
  assert.equal(desk.contain, "size");
  const viewport = declarations(".tm-groups");
  assert.equal(viewport.position, "absolute");
  assert.equal(viewport.inset, "0");
  assert.equal(viewport.overflow, "auto");
  assert.equal(viewport.cursor, "grab");
  assert.equal(declarations(".tm-groups[data-panning]").cursor, "grabbing");
  assert.equal(
    declarations(".tm-board-grid")["background-position"].replace(/\s+/g, " "),
    "0 0, 0 0, var(--tm-board-left) var(--tm-board-top)",
  );
});

test("grid preserves joker position, rejects tampering, and supports temporary reorganization", () => {
  const board = [[red(7), joker, red(9)]];
  const layout = grid.arrange(board);
  assert.ok(grid.restore(grid.ordered(layout), board));
  assert.equal(
    grid.restore(
      [
        [0, joker],
        [1, red(7)],
        [2, red(9)],
      ],
      board,
    ),
    null,
  );
  const moved = new Map(layout);
  assert.equal(
    grid.place(moved, red(7), grid.slotForCell(1, 1), new Set()),
    true,
  );
  assert.ok(grid.restoreDraft(grid.ordered(moved), layout, [], true));
  assert.equal(grid.restoreDraft(grid.ordered(moved), layout, [], false), null);
  assert.equal(grid.canPlace(layout, blue(1), 3, new Set(board.flat())), false);
  assert.equal(grid.canPlace(layout, blue(1), 4, new Set(board.flat())), true);
});

test("AI finds a legal table split, proves an impossible opener, and falls back when workers fail", async () => {
  const board = [run(blue, 1, 2, 3, 4), [red(4), orange(4), black(4)]];
  const state = fixture([[red(3), red(5)], [blue(7)]], board);
  const view = rules.view(state);
  assert.equal(Object.hasOwn(view, "hands"), false);
  assert.equal(Object.hasOwn(view, "deck"), false);
  const reachable = first(view);
  assert.ok(reachable && valid(view, reachable));
  const noPlay = rules.view(fixture([run(blue, 1, 2, 3), [red(1)]]));
  assert.equal(first(noPlay), null);
  const service = engine({ spawn: async () => null });
  const result = await new Promise((resolve) =>
    service.request([view], "normal", (actions, degraded) =>
      resolve({ actions, degraded }),
    ),
  );
  assert.equal(result.degraded, true);
  assert.ok(rules.apply(state, result.actions[0]));
  const checked = await new Promise((resolve) =>
    service.request([noPlay, view], "exact", resolve),
  );
  assert.equal(checked[0], null);
  assert.ok(valid(view, checked[1]));
  service.dispose();
});

test("worker timeout uses a legal fallback and ignores late replies", async () => {
  const state = fixture([run(red, 9, 10, 11), [blue(1)]]);
  const view = rules.view(state);
  let timeout;
  let sent;
  let terminated = false;
  const worker = {
    postMessage(message) {
      sent = message;
    },
    terminate() {
      terminated = true;
    },
  };
  const service = engine({
    spawn: () => worker,
    timers: {
      setTimeout(callback) {
        timeout = callback;
        return 1;
      },
      clearTimeout() {
        timeout = null;
      },
    },
  });
  const replies = [];
  service.request([view], "hard", (actions, degraded) =>
    replies.push({ actions, degraded }),
  );
  await new Promise(setImmediate);
  assert.ok(sent && timeout);
  timeout();
  assert.equal(terminated, true);
  assert.equal(replies[0].degraded, true);
  assert.ok(rules.apply(state, replies[0].actions[0]));
  worker.onmessage({ data: { id: sent.id, actions: [{ type: "pass" }] } });
  assert.equal(replies.length, 1);
  service.dispose();
});

function loadControllerFunctions(game, names) {
  const source = read("assets/js/games/rummikub.js");
  const registration = acorn
    .parse(source, { ecmaVersion: "latest" })
    .body.find(
      ({ expression }) => expression?.callee?.property?.name === "register",
    ).expression;
  const create = registration.arguments[0].properties.find(
    ({ key }) => key.name === "create",
  );
  const functions = create.value.body.body.filter(({ id }) =>
    names.includes(id?.name),
  );
  assert.equal(functions.length, names.length);
  vm.runInContext(
    functions.map(({ start, end }) => source.slice(start, end)).join("\n"),
    game,
  );
}

test("finished rounds and matches keep the board open and reveal each seat's tiles and score", () => {
  function node(tag, className, parent, textContent) {
    const element = {
      tag,
      className,
      textContent,
      classList: new Set(),
      dataset: {},
      children: [],
      append(...children) {
        this.children.push(...children);
        children.forEach((child) => {
          child.parentNode = this;
        });
      },
      replaceChildren() {
        this.children.length = 0;
      },
      setAttribute() {},
    };
    parent?.append(element);
    return element;
  }
  const root = Object.assign(node("div", "game-rummikub"), {
    contains: () => false,
  });
  root.dataset.view = "table";
  const notice = node("div", "tm-notice");
  const body = node("div", "tm-body", root);
  const status = node("div", "tm-status", notice);
  const header = node("div", "tm-header", root);
  const state = fixture(
    [[red(1), red(2)], [orange(3)], []],
    [run(blue, 9, 10, 11)],
  );
  const flights = new Map();
  const game = vm.createContext({
    node,
    rules,
    state,
    root,
    notice,
    body,
    header,
    status,
    flights,
    document: { activeElement: null },
    signal: {},
    t(key, data) {
      if (key === "tileCount") return String(data.count);
      if (data?.score !== undefined) return key + " " + data.score;
      return key;
    },
    i18n: { locale: "en" },
    player: (seat) => String(seat),
    setup: false,
    paused: false,
    shellPaused: false,
    playingSeat: null,
    reducedMotion: { matches: false },
    flightLayer: { animate() {} },
    scrollRegions: [],
    selected: null,
    draft: { changed: false },
    progress: {},
    gameNumber: {},
    roundNumber: {},
    message: {},
    saveWarning: false,
    timeoutDraw: null,
    degraded: false,
    switches: node("div", "tm-switches", header),
    editable: () => !rules.finished(game.state),
    rememberBoard() {},
    clearDrag() {},
    fitBoard() {},
    renderClock() {},
    captureTiles: () => ({}),
    clearFlights: () => flights.clear(),
    flyTiles: () => flights.set("last tile", {}),
    schedule() {},
    withIcon: (el) => el,
    section: (parent, text, className) =>
      node("section", className, parent, text),
    button(parent, action, text, disabled) {
      return Object.assign(node("button", "", parent, text), {
        action,
        disabled,
      });
    },
    tile(parent, id, action, disabled, sample) {
      assert.equal(action, null);
      assert.equal(sample, true);
      node("span", "tm-tile", parent, id);
    },
    renderRack(parent, active) {
      node("div", "tm-rack", parent).active = active;
    },
  });
  loadControllerFunctions(game, ["render", "renderTable"]);
  const board = () =>
    body.children[0].children.find(
      ({ className }) => className === "tm-panel tm-desk",
    );
  const actions = () =>
    body.children[0].children
      .find(({ className }) => className === "tm-rail")
      .children[1].children.find(
        ({ className }) => className === "tm-turn-actions",
      )?.children ?? [];
  const seatFields = (index) =>
    body.children[0].children[0].children.map(
      (seat) => seat.children[1].children[index],
    );
  const remaining = () => seatFields(1);
  game.render(undefined, { type: "play", seat: 2 });
  assert.ok(board());
  assert.equal(status.textContent, "playing");
  assert.equal(
    actions().some(({ action }) => action === "next-game"),
    false,
  );
  assert.deepEqual(
    remaining().map(({ textContent }) => textContent),
    ["2", "1", "0"],
  );
  assert.ok(
    seatFields(2).every(({ className }) => className === "tm-seat-opening"),
  );
  assert.ok(seatFields(3).every((field) => field === undefined));
  game.render();
  assert.equal(root.dataset.view, "table");
  assert.ok(board());
  assert.equal(status.textContent, "won");
  assert.deepEqual(
    actions().map(({ action }) => action),
    ["next-game"],
  );
  const [human, opponent, winner] = remaining();
  assert.deepEqual(
    human.children.map(({ textContent }) => textContent),
    [red(1), red(2)],
  );
  assert.deepEqual(
    opponent.children.map(({ textContent }) => textContent),
    [orange(3)],
  );
  assert.equal(winner.textContent, "0");
  assert.ok(
    seatFields(2).every(({ className }) => className === "tm-seat-score"),
  );
  assert.deepEqual(
    seatFields(2).map(({ textContent }) => textContent),
    ["roundScore -3", "roundScore -3", "roundScore +6"],
  );
  assert.deepEqual(
    seatFields(3).map(({ textContent }) => textContent),
    ["cumulativeScore -3", "cumulativeScore -3", "cumulativeScore +6"],
  );
  assert.equal(
    body.children[0].children.find(({ className }) => className === "tm-rack")
      .active,
    false,
  );
  const priorScores = [0, 2, 1];
  game.state = { ...state, results: [priorScores] };
  game.render();
  assert.deepEqual(
    seatFields(3).map(({ textContent }) => textContent),
    ["cumulativeScore 0", "cumulativeScore -5", "cumulativeScore +5"],
  );
  game.state = { ...state, results: [priorScores, priorScores] };
  game.render();
  assert.ok(board());
  assert.equal(status.textContent, "matchWon");
  assert.deepEqual(actions(), []);
  assert.equal(remaining()[1].children[0].textContent, orange(3));
  assert.equal(seatFields(2)[2].textContent, "roundScore +6");
  assert.deepEqual(
    seatFields(3).map(({ textContent }) => textContent),
    ["totalScore +3", "totalScore -7", "totalScore +4"],
  );
});

test("computer turns wait for the minimum, then play as soon as ready", () => {
  const play = action([run(red, 9, 10, 11)]);
  const state = fixture(
    [[black(1)], [...play.board[0], blue(4)], [orange(1)]],
    [],
    { turn: 1 },
  );

  function controller() {
    let now = 0;
    let pending = null;
    const timers = new Map();
    const moves = [];
    const game = vm.createContext({
      rules,
      ai,
      state,
      busy: false,
      clock: null,
      tick: null,
      timer: null,
      paused: false,
      degraded: false,
      knownPlays: [],
      playingSeat: null,
      performance: { now: () => now },
      Date: { now: () => now },
      blocked: () => game.paused,
      remaining: () => Math.max(0, game.clock.deadline - now),
      setTimeout(callback, delay) {
        const id = Symbol();
        timers.set(id, { callback, at: now + delay });
        return id;
      },
      clearTimeout: (id) => timers.delete(id),
      engine: {
        request(views, mode, done) {
          assert.equal(pending, null);
          pending = done;
        },
        cancel() {
          pending = null;
        },
      },
      renderClock() {},
      save() {},
      clearDrag() {},
      clearFlights() {},
      commit(move) {
        const next = rules.apply(game.state, move);
        if (!next) return false;
        game.clearTimeout(game.tick);
        game.clock = null;
        game.tick = null;
        game.state = next;
        moves.push([now, move.type]);
        game.schedule();
        return true;
      },
    });
    loadControllerFunctions(game, ["schedule", "stop", "expire", "tickClock"]);
    return {
      game,
      moves,
      get solving() {
        return pending !== null;
      },
      reply(move, fallbackUsed = false) {
        assert.ok(pending, "the solver starts as soon as its turn starts");
        const done = pending;
        pending = null;
        done([move], fallbackUsed);
      },
      advance(to) {
        for (;;) {
          const next = [...timers].sort(([, a], [, b]) => a.at - b.at)[0];
          if (!next || next[1].at > to) break;
          const [id, { at, callback }] = next;
          timers.delete(id);
          now = at;
          callback();
        }
        now = to;
      },
    };
  }

  const normal = controller();
  normal.game.playingSeat = 2;
  normal.game.schedule();
  assert.equal(normal.solving, false);
  normal.game.playingSeat = null;
  normal.game.schedule();
  assert.equal(normal.solving, true);
  normal.advance(200);
  normal.reply(play);
  normal.advance(999);
  assert.deepEqual(normal.moves, []);
  normal.advance(1000);
  assert.deepEqual(normal.moves, [[1000, "play"]]);
  assert.equal(normal.solving, true);
  normal.advance(2200);
  normal.reply(rules.drawAction(rules.view(normal.game.state)), true);
  assert.equal(normal.game.degraded, true);
  assert.deepEqual(normal.moves, [
    [1000, "play"],
    [2200, "draw"],
  ]);

  const paused = controller();
  paused.game.knownPlays[1] = play;
  paused.game.schedule();
  paused.advance(500);
  paused.game.paused = true;
  paused.game.stop();
  paused.advance(1500);
  assert.deepEqual(paused.moves, []);
  paused.game.paused = false;
  paused.game.schedule();
  paused.advance(2499);
  assert.deepEqual(paused.moves, []);
  paused.advance(2500);
  assert.deepEqual(paused.moves, [[2500, "play"]]);

  const timed = controller();
  timed.game.clock = { remaining: 250, deadline: null };
  timed.game.schedule();
  timed.reply(play);
  timed.advance(1400);
  assert.deepEqual(timed.moves, [[251, "timeout"]]);
});

test("computer plays reveal one tile at a time in board group order", () => {
  const old = red(8);
  const left = run(red, 9, 10, 11);
  const right = run(blue, 1, 2, 3);
  const committedCells = new Map([
    [0, old],
    ...left.map((id, index) => [index + 1, id]),
    ...right.map((id, index) => [index + 5, id]),
  ]);
  const rect = (left) => ({ left, top: 5, width: 45, height: 55 });
  const played = [];
  const hidden = new Set();
  const tiles = grid.ordered(committedCells).map(([slot, id]) => ({
    dataset: { tileId: String(id) },
    rect: rect(slot * 50),
    classList: {
      add: () => hidden.add(id),
      remove: () => hidden.delete(id),
    },
    closest: () => null,
    cloneNode() {
      return {
        classList: { add() {}, remove() {} },
        style: {},
        remove() {},
        animate(keyframes, options) {
          const animation = {};
          played.push({ id, options, animation, style: this.style });
          return animation;
        },
      };
    },
  }));
  let transitions = 0;
  const game = vm.createContext({
    grid,
    committedCells,
    playingSeat: 1,
    flights: new Map(),
    root: { getBoundingClientRect: () => rect(0) },
    body: { querySelectorAll: () => tiles.toReversed() },
    flightLayer: { append() {} },
    visibleRect: (tile) => tile.rect,
    render: () => transitions++,
  });
  loadControllerFunctions(game, ["flyTiles"]);
  game.flyTiles(
    {
      tiles: new Map([[String(old), { rect: rect(100) }]]),
      seats: [rect(450), rect(450)],
    },
    { type: "play", seat: 1 },
  );
  assert.deepEqual(
    played.map(({ id, options }) => [id, options.delay, options.duration]),
    [
      [old, 0, 480],
      [left[0], 480, 300],
      [left[1], 780, 300],
      [left[2], 1080, 300],
      [right[0], 1520, 300],
      [right[1], 1820, 300],
      [right[2], 2120, 300],
    ],
  );
  for (const { style, options } of played.slice(1)) {
    assert.equal(style.opacity, "0");
    assert.equal(options.fill, "forwards");
  }
  assert.equal(hidden.size, tiles.length);
  for (const { animation } of played.slice(0, -1)) animation.onfinish();
  assert.equal(transitions, 0);
  played.at(-1).animation.onfinish();
  assert.equal(hidden.size, 0);
  assert.equal(transitions, 1);
});

test("the solver proves a blocked rack and finds plays on a crowded table", async () => {
  const highs = await require("highs")();
  const impossible = fixture([[blue(13)], [black(7)]], [run(red, 1, 2, 3)]);
  assert.equal(
    ai.optimize(highs, rules.view(impossible), 1, true).impossible,
    true,
  );
  let state = rules.create(3, "normal", 1, false);
  while (!rules.checking(state) && !rules.finished(state) && state.moves < 160)
    state = rules.apply(state, ai.fallback(rules.view(state)));
  assert.ok(rules.checking(state));
  assert.ok(state.board.flat().length > 85);
  const view = rules.view(state, 1);
  const { action: playable } = ai.optimize(highs, view, 2, true);
  assert.ok(playable && valid(view, playable));
  assert.equal(rules.resolveBlocked(state, Boolean(playable)).stalled, false);
});

test(
  "the packaged worker runs the solver and reports legal moves",
  { timeout: 8000 },
  async () => {
    load("assets/vendor/rummikub/worker-source.js");
    const { rummikubWorkerSource } = context.WorkTimeApp.games;
    const worker = new Worker(
      `
    const { parentPort, workerData } = require("node:worker_threads");
    const vm = require("node:vm");
    const self = {
      location: { href: "blob:https://example.invalid/rummikub" },
      postMessage: (value) => parentPort.postMessage(value),
    };
    const context = { self, WorkerGlobalScope: function () {}, performance, atob,
      TextDecoder, TextEncoder, setTimeout, clearTimeout };
    vm.runInNewContext(workerData, context);
    vm.runInContext("optimizer.then((engine) => self.postMessage({ ready: !!engine }))", context);
    parentPort.on("message", (data) => self.onmessage({ data }));
  `,
      { workerData: rummikubWorkerSource, eval: true },
    );
    try {
      const state = fixture([[red(9), red(10), joker], [blue(1)]]);
      const views = [rules.view(state, 0), rules.view(state, 1)];
      let initialized;
      const response = await new Promise((resolve, reject) => {
        worker.on("error", reject);
        worker.on("exit", (code) => reject(Error("Worker exited: " + code)));
        worker.on("message", (message) => {
          if ("ready" in message) initialized = message.ready;
          if (message.actions) resolve(message);
        });
        worker.postMessage({ id: 1, views: clean(views), mode: "exact" });
      });
      assert.equal(initialized, true);
      assert.equal(response.id, 1);
      assert.ok(valid(views[0], response.actions[0]));
      assert.equal(response.actions[1], null);
    } finally {
      await worker.terminate();
    }
  },
);

test("catalog, locale, and offline manifest switch to Rummikub", async () => {
  context.WorkTimeApp.services.assets = { scripts() {} };
  load("assets/js/games/registry.js");
  load("assets/js/games/catalog.js");
  const games = context.WorkTimeApp.games;
  const entry = games.get("game-rummikub");
  assert.ok(entry);
  assert.equal(games.get("game-tile-meld"), undefined);
  await games.prepareArchive(["game-tile-meld", entry.id]);
  for (const asset of [...entry.rules, entry.source, entry.style])
    assert.ok(read(asset));
  const shell = { self: {} };
  vm.runInNewContext(read("offline-shell.js"), shell);
  const { version } = require(path.join(root, "package.json"));
  assert.ok(
    shell.self.WORKTIME_SHELL.cache.startsWith(`worktime-shell-${version}-`),
  );
  const manifests = JSON.stringify(shell.self.WORKTIME_SHELL);
  assert.match(manifests, /assets\/vendor\/rummikub\/worker-source\.js/);
  assert.doesNotMatch(manifests, /tile-meld/);
  assert.match(
    read("assets/js/locales/runtime/zh-CN.js"),
    /"games\.rummikub\.name":"拉密"/,
  );
  assert.doesNotMatch(read("assets/js/locales/runtime/zh-CN.js"), /"彩序"/);
  if (published) {
    const workspace = path.join(site, "workspace/assets");
    const displayed = fs
      .readdirSync(workspace)
      .filter((file) => /^workspace-entry-.*\.js$/.test(file))
      .map((file) => fs.readFileSync(path.join(workspace, file), "utf8"))
      .map(
        (source) => source.match(/id:"siteVersion",children:"([^"]+)"/)?.[1],
      );
    assert.deepEqual(displayed, [version]);
  }
});
