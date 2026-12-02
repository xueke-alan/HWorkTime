"use strict";
// The factory runs in a dedicated worker, including when opened from a local file.
WorkTimeApp.games.hongzhongEngine = function hongzhongEngine() {
  const red = 27;
  const seats = (fn) => Array.from({ length: 4 }, (_, i) => fn(i));
  const counts = () => Array(28).fill(0);
  const name = (i) =>
    i === red ? "C" : (i % 9) + 1 + "mps"[Math.floor(i / 9)];
  const tiles = (hand) => hand.flatMap((n, i) => Array(n).fill(i));
  const isBird = (i) => i === red || [0, 4, 8].includes(i % 9);
  const actionTypes = [
    "none",
    "hora",
    "dahai",
    "pon",
    "ankan",
    "kakan",
    "daiminkan",
  ];
  function action(type, tile) {
    return {
      type,
      tile,
      code: actionTypes.indexOf(type) * 32 + (tile ?? 0),
      event: { type, pai: tile === undefined ? undefined : name(tile) },
    };
  }

  // For each budget of 0..4 melds and 0..1 pair, find how many natural
  // tiles can fit in that shape. Jokers fill uncovered positions afterwards.
  const suitCache = new Map();
  function suitOverlap(suit) {
    const key = suit.reduce((n, c) => n * 5 + c, 0);
    const cached = suitCache.get(key);
    if (cached) return cached;
    const best = new Uint8Array(10);
    const i = suit.findIndex((n) => n > 0);
    if (i >= 0) {
      function use(indices, groups, pairs) {
        const rest = suit.slice();
        let used = 0;
        for (const j of indices)
          if (rest[j]) {
            rest[j]--;
            used++;
          }
        const sub = suitOverlap(rest);
        const offset = groups * 2 + pairs;
        for (let m = groups; m <= 4; m++)
          for (let p = pairs; p <= 1; p++) {
            const k = 2 * m + p;
            best[k] = Math.max(best[k], used + sub[k - offset]);
          }
      }
      const skipped = suit.slice();
      skipped[i]--;
      best.set(suitOverlap(skipped));
      use([i, i], 0, 1);
      use([i, i, i], 1, 0);
      for (let start = Math.max(0, i - 2); start <= Math.min(i, 6); start++)
        use([start, start + 1, start + 2], 1, 0);
    }
    suitCache.set(key, best);
    return best;
  }
  function pairOverlap(hand) {
    let pairs = 0,
      singles = 0;
    for (let i = 0; i < red; i++) {
      pairs += Math.floor(hand[i] / 2);
      singles += hand[i] % 2;
    }
    return pairs * 2 + Math.min(7 - pairs, singles);
  }
  function missing(hand, melds) {
    const groups = 4 - melds;
    const suits = [0, 9, 18].map((i) => suitOverlap(hand.slice(i, i + 9)));
    let covered = 0;
    for (let m = 0; m <= groups; m++)
      for (let n = 0; n <= groups - m; n++) {
        const a = 2 * m,
          b = 2 * n,
          c = 2 * (groups - m - n);
        for (let pair = 0; pair < 3; pair++)
          covered = Math.max(
            covered,
            suits[0][a + Number(pair === 0)] +
              suits[1][b + Number(pair === 1)] +
              suits[2][c + Number(pair === 2)],
          );
      }
    if (!melds) covered = Math.max(covered, pairOverlap(hand));
    return Math.max(0, 3 * groups + 2 - covered - hand[red]);
  }
  function value(hand, melds, unseen) {
    const distance = missing(hand, melds);
    let improving = 0;
    for (let i = 0; i <= red; i++)
      if (unseen[i] > 0) {
        hand[i]++;
        if (missing(hand, melds) < distance) improving += unseen[i];
        hand[i]--;
      }
    // At most 112 unseen tiles, so a step nearer always takes precedence.
    return improving - 128 * distance;
  }
  function bestDiscard(hand, melds, unseen) {
    let best = -Infinity,
      tile;
    for (let i = 0; i <= red; i++)
      if (hand[i]) {
        hand[i]--;
        const score = value(hand, melds, unseen);
        hand[i]++;
        if (score > best) {
          best = score;
          tile = i;
        }
      }
    return { tile, score: best };
  }
  function choose({ hand, melds, unseen, options }) {
    if (!options.length) return -1;
    const win = options.find((a) => a.type === "hora");
    if (win) return win.code;
    if (options.length === 1) return options[0].code;
    const discards = options.some((a) => a.type === "dahai");
    const base = discards
      ? bestDiscard(hand, melds, unseen)
      : { score: value(hand, melds, unseen) };
    let score = base.score;
    let code = discards ? action("dahai", base.tile).code : action("none").code;
    for (const a of options) {
      if (!["pon", "ankan", "kakan", "daiminkan"].includes(a.type)) continue;
      const next = hand.slice();
      next[a.tile] -= { pon: 2, ankan: 4, kakan: 1, daiminkan: 3 }[a.type];
      const groups = melds + Number(a.type !== "kakan");
      const candidate =
        a.type === "pon"
          ? bestDiscard(next, groups, unseen).score
          : value(next, groups, unseen) + 1;
      if (candidate > score) {
        score = candidate;
        code = a.code;
      }
    }
    return code;
  }

  class Table {
    constructor(seed, salt) {
      this.randomState = (seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
      this.scores = seats(() => 0);
      this.round = -1;
      this.begin();
    }
    random() {
      this.randomState =
        (Math.imul(1664525, this.randomState) + 1013904223) >>> 0;
      return this.randomState / 4294967296;
    }
    begin() {
      if (this.round >= 0 && (!this.result || this.ended))
        throw Error("Invalid new hand");
      this.round++;
      this.players = seats(() => ({ hand: counts(), river: [], melds: [] }));
      this.kongDelta = seats(() => 0);
      this.wall = Array.from({ length: 112 }, (_, i) => Math.floor(i / 4));
      for (let i = 111; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [this.wall[i], this.wall[j]] = [this.wall[j], this.wall[i]];
      }
      this.result = null;
      this.ended = false;
      this.offered = null;
      this.actor = this.round;
      for (let n = 0; n < 13; n++)
        for (let i = 0; i < 4; i++)
          this.players[(this.actor + i) % 4].hand[this.wall.shift()]++;
      this.drawn = this.wall.shift();
      this.players[this.actor].hand[this.drawn]++;
      const lucky = this.players.findIndex((p) => p.hand[red] === 4);
      if (lucky < 0) this.turn();
      else {
        this.phase = "opening";
        this.options = seats((s) =>
          s === lucky ? [action("hora"), action("none")] : [],
        );
      }
    }
    turn() {
      this.phase = "turn";
      this.offered = null;
      this.options = seats(() => []);
      const { hand, melds } = this.players[this.actor];
      const moves = this.options[this.actor];
      if (this.drawn !== null && !missing(hand, melds.length))
        moves.push(action("hora"));
      for (let i = 0; i <= red; i++)
        if (hand[i]) {
          moves.push(action("dahai", i));
          if (i === red || !this.wall.length || this.drawn === null) continue;
          if (hand[i] === 4) moves.push(action("ankan", i));
          if (melds.some((m) => m.type === "pon" && m.tile === i))
            moves.push(action("kakan", i));
        }
    }
    draw(seat, tail = false) {
      if (!this.wall.length) {
        this.finish({ type: "draw" });
        return;
      }
      this.actor = seat;
      this.drawn = tail ? this.wall.pop() : this.wall.shift();
      this.players[seat].hand[this.drawn]++;
      this.turn();
    }
    reactions(tile, rob) {
      this.drawn = null;
      this.phase = rob ? "rob" : "claim";
      this.offered = { seat: this.actor, tile };
      this.options = seats((s) => {
        const moves = [],
          { hand, melds } = this.players[s];
        if (s === this.actor || tile === red) return moves;
        if (rob) {
          const withTile = hand.slice();
          withTile[tile]++;
          if (!missing(withTile, melds.length))
            moves.push(action("hora", tile));
        } else {
          if (hand[tile] >= 2) moves.push(action("pon", tile));
          if (hand[tile] === 3 && this.wall.length)
            moves.push(action("daiminkan", tile));
        }
        if (moves.length) moves.push(action("none"));
        return moves;
      });
      if (this.options.every((o) => !o.length)) this.pass();
    }
    pay(from, to, amount, delta) {
      this.scores[from] -= amount;
      this.scores[to] += amount;
      delta[from] -= amount;
      delta[to] += amount;
    }
    kong(seat, type, tile, from) {
      const p = this.players[seat];
      if (type === "kakan") {
        p.hand[tile]--;
        p.melds.find((m) => m.tile === tile && m.type === "pon").type = type;
      } else {
        p.hand[tile] -= type === "ankan" ? 4 : 3;
        p.melds.push({ type, tile });
      }
      if (type === "daiminkan") this.pay(from, seat, 3, this.kongDelta);
      else
        for (let s = 0; s < 4; s++)
          if (s !== seat)
            this.pay(s, seat, type === "ankan" ? 2 : 1, this.kongDelta);
      this.draw(seat, true);
    }
    pass() {
      if (this.phase === "rob")
        this.kong(this.actor, "kakan", this.offered.tile);
      else this.draw((this.actor + 1) % 4);
    }
    finish(result) {
      this.options = seats(() => []);
      this.offered = null;
      this.phase = "done";
      this.result = { ...result, kongDelta: this.kongDelta.slice() };
      this.ended = this.round === 3;
    }
    win(seat, kind) {
      const birds = this.wall.splice(0, 4);
      const hits = birds.filter(isBird).length;
      const baseDelta = seats(() => 0),
        birdDelta = seats(() => 0);
      for (let s = 0; s < 4; s++)
        if (s !== seat) {
          const payer = kind === "robKong" ? this.actor : s;
          this.pay(payer, seat, 1, baseDelta);
          this.pay(payer, seat, 2 * hits, birdDelta);
        }
      this.finish({
        type: "hora",
        seat,
        kind,
        birds: birds.map(name),
        hits,
        baseDelta,
        birdDelta,
        points: baseDelta[seat] + birdDelta[seat],
      });
    }
    step(codes) {
      if (this.result || !Array.isArray(codes) || codes.length !== 4)
        throw Error("Invalid move");
      const moves = this.options.map((list, s) => {
        const a = list.find((entry) => entry.code === codes[s]);
        if (!a && (list.length || codes[s] !== -1))
          throw Error("Illegal action");
        return a;
      });
      if (this.phase === "opening") {
        const seat = moves.findIndex((a) => a?.type === "hora");
        if (seat >= 0) this.win(seat, "fourRed");
        else this.turn();
      } else if (this.phase === "turn") {
        const s = this.actor,
          a = moves[s],
          p = this.players[s];
        if (a.type === "hora") {
          this.win(
            s,
            !p.melds.length && pairOverlap(p.hand) + p.hand[red] >= 14
              ? "sevenPairs"
              : "selfDraw",
          );
        } else if (a.type === "dahai") {
          p.hand[a.tile]--;
          p.river.push(a.tile);
          this.reactions(a.tile, false);
        } else if (a.type === "kakan") this.reactions(a.tile, true);
        else this.kong(s, a.type, a.tile);
      } else {
        const from = this.actor,
          tile = this.offered.tile;
        for (let offset = 1; offset < 4; offset++) {
          const seat = (from + offset) % 4,
            a = moves[seat];
          if (!a || a.type === "none") continue;
          if (a.type === "hora") {
            this.players[from].hand[tile]--;
            this.players[seat].hand[tile]++;
            this.win(seat, "robKong");
          } else {
            this.players[from].river.pop();
            if (a.type === "daiminkan") this.kong(seat, a.type, tile, from);
            else {
              this.players[seat].hand[tile] -= 2;
              this.players[seat].melds.push({ type: "pon", tile });
              this.actor = seat;
              this.turn();
            }
          }
          return;
        }
        this.pass();
      }
    }
    decision(seat) {
      const { hand, melds } = this.players[seat];
      const unseen = hand.map((n) => 4 - n);
      for (const [s, p] of this.players.entries()) {
        for (const tile of p.river) unseen[tile]--;
        for (const m of p.melds)
          if (s === seat || m.type !== "ankan")
            unseen[m.tile] -= m.type === "pon" ? 3 : 4;
      }
      return {
        hand: hand.slice(),
        melds: melds.length,
        unseen,
        options: this.options[seat],
      };
    }
    view() {
      return {
        turnSeat: this.options.findIndex((options) =>
          options.some((a) => a.event.type !== "none"),
        ),
        round: this.round,
        remaining: this.wall.length,
        result: this.result,
        ended: this.ended,
        offered: this.offered && {
          seat: this.actor,
          tile: name(this.offered.tile),
        },
        drawn:
          this.actor === 0 && this.drawn !== null ? name(this.drawn) : null,
        players: this.players.map((p, s) => ({
          score: this.scores[s],
          count: p.hand.reduce((sum, n) => sum + n, 0),
          river: p.river.map(name),
          hand: s === 0 ? tiles(p.hand).map(name) : [],
          melds: p.melds.map((m) =>
            Array(m.type === "pon" ? 3 : 4).fill(
              s !== 0 && m.type === "ankan" ? "?" : name(m.tile),
            ),
          ),
        })),
      };
    }
  }
  function listen(Engine = Table, policy = choose) {
    let table;
    self.onmessage = ({ data }) => {
      try {
        let move;
        if (data.type === "init") {
          table = new Engine(data.seed, data.salt);
          for (const entry of data.moves)
            entry === "next" ? table.begin() : table.step(entry);
        } else if (data.type === "next") {
          table.begin();
          move = "next";
        } else {
          move = seats((s) =>
            s === 0 ? data.code : policy(table.decision(s)),
          );
          table.step(move);
        }
        self.postMessage({
          view: table.view(),
          actions: table.options[0],
          move,
        });
      } catch (error) {
        self.postMessage({ error: error.message });
      }
    };
  }
  return { Table, choose, missing, value, listen, action, seats, tiles, name };
};
