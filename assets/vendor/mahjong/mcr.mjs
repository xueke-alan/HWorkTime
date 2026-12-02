const seats = [0, 1, 2, 3];
const next = (seat) => (seat + 1) % 4;
const names = [..."msp"]
  .flatMap((s) => Array.from({ length: 9 }, (_, i) => String(i + 1) + s))
  .concat(["E", "S", "W", "N", "C", "F", "P"]);
function take(hand, tile) {
  const i = hand.indexOf(tile);
  if (i < 0) throw Error("Tile absent from hand");
  hand.splice(i, 1);
}
function shuffled(seed) {
  const tiles = Array.from({ length: 136 }, (_, i) => Math.floor(i / 4));
  let state = seed >>> 0;
  for (let i = 135; i > 0; i--) {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const j = Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return tiles;
}
function action(code, type, tile, consumed = []) {
  return {
    code,
    event: { type, pai: names[tile], consumed: consumed.map((t) => names[t]) },
  };
}
export class McrTable {
  constructor(wasm, seed, salt) {
    this.wasm = wasm;
    this.wind = salt % 4;
    const tiles = shuffled(seed);
    this.players = seats.map((i) => {
      const wall = tiles.slice(34 * i, 34 * i + 34);
      return {
        hand: wall.splice(0, 13),
        wall,
        river: [],
        claimed: [],
        melds: [],
        score: 0,
      };
    });
    this.options = seats.map(() => []);
    this.embedding = [];
    this.shown = Array(34).fill(0);
    seats.forEach((i) => this.updateEmbedding(i));
    this.draw(0, false);
  }
  updateEmbedding(seat) {
    // Upstream feature.py refreshes these planes when the acting seat's hand
    // changes. The action mask is recomputed for each opponent discard.
    const obs = new Float32Array(38 * 36);
    obs[27 + seat] = 1;
    obs[36 + 27 + this.wind] = 1;
    const fill = (plane, tiles) => {
      const counts = new Uint8Array(34);
      for (const t of tiles) obs[(plane + counts[t]++) * 36 + t] = 1;
    };
    fill(2, this.players[seat].hand);
    seats.forEach((rel) => {
      const p = this.players[(seat + rel) % 4];
      fill(6 + 4 * rel, p.river);
      fill(
        22 + 4 * rel,
        p.melds
          .filter((m) => rel === 0 || m.offer !== 0)
          .flatMap((m) => m.tiles),
      );
    });
    this.embedding[seat] = obs;
  }
  score(seat, tile, self, kong) {
    const p = this.players[seat],
      w = this.wasm;
    const input = new Uint8Array(w.memory.buffer, w.fan_input(), 48);
    input.set(p.hand);
    p.melds.forEach((m, i) => input.set([m.kind, m.tile, m.offer], 16 + 3 * i));
    const flags =
      Number(self) |
      (this.shown[tile] === 3 ? 2 : 0) |
      (kong ? 4 : 0) |
      (this.players[next(this.actor)].wall.length === 0 ? 8 : 0);
    const total = w.fan_score(
      p.hand.length,
      p.melds.length,
      tile,
      flags,
      seat,
      this.wind,
    );
    if (total < 8) return null;
    const labels = [];
    const bytes = new Uint8Array(w.memory.buffer);
    for (let i = 0; w.fan_count(i) >= 0; i++) {
      const count = w.fan_count(i);
      if (!count) continue;
      const start = w.fan_label(i);
      labels.push(
        new TextDecoder().decode(
          bytes.subarray(start, bytes.indexOf(0, start)),
        ) +
          " " +
          count * w.fan_value(i),
      );
    }
    return { total, labels };
  }
  draw(seat, kong) {
    this.actor = seat;
    const p = this.players[seat];
    if (!p.wall.length) {
      this.end = { type: "draw", labels: [] };
      return;
    }
    const t = p.wall.pop();
    this.win = this.score(seat, t, true, kong);
    p.hand.push(t);
    this.updateEmbedding(seat);
    this.discardTurn(seat, true);
    if (this.win) this.options[seat].push(action(1, "hora", t));
  }
  discardTurn(seat, drawn) {
    this.drawn =
      seat === 0 && drawn ? names[this.players[0].hand.at(-1)] : null;
    this.phase = "discard";
    this.actor = seat;
    this.options = seats.map(() => []);
    const p = this.players[seat],
      choices = this.options[seat];
    for (const t of new Set(p.hand)) {
      choices.push(action(2 + t, "dahai", t));
      if (!drawn || !p.wall.length || !this.players[next(seat)].wall.length)
        continue;
      if (p.hand.filter((v) => v === t).length === 4)
        choices.push(action(167 + t, "ankan", t));
      if (p.melds.some((m) => m.kind === 2 && m.tile === t))
        choices.push(action(201 + t, "kakan", t));
    }
  }
  reactions(tile, rob) {
    this.drawn = null;
    this.offered = { seat: this.actor, tile: names[tile] };
    this.phase = rob ? "rob" : "react";
    this.last = tile;
    this.options = seats.map(() => []);
    this.wins = [];
    for (let offset = 1; offset <= 3; offset++) {
      const seat = (this.actor + offset) % 4,
        p = this.players[seat],
        choices = this.options[seat];
      this.wins[seat] = this.score(seat, tile, false, rob);
      if (this.wins[seat]) choices.push(action(1, "hora", tile));
      if (!rob && this.players[next(this.actor)].wall.length) {
        const count = p.hand.filter((t) => t === tile).length;
        if (count >= 2) choices.push(action(99 + tile, "pon", tile));
        if (count === 3 && p.wall.length)
          choices.push(action(133 + tile, "daiminkan", tile));
        if (offset === 1 && tile < 27)
          for (let pos = 0; pos < 3; pos++) {
            const low = tile - pos;
            if (low < 0 || Math.floor(low / 9) !== Math.floor((low + 2) / 9))
              continue;
            const consumed = [low, low + 1, low + 2].filter((t) => t !== tile);
            if (consumed.every((t) => p.hand.includes(t)))
              choices.push(
                action(
                  36 + Math.floor(tile / 9) * 21 + (low % 9) * 3 + pos,
                  "chi",
                  tile,
                  consumed,
                ),
              );
          }
      }
      if (choices.length) choices.push(action(0, "none"));
    }
    if (this.options.every((c) => !c.length)) this.pass();
  }
  pass() {
    if (this.phase === "rob") {
      this.shown[this.last] = 4;
      this.draw(this.actor, true);
    } else {
      this.shown[this.last]++;
      this.draw(next(this.actor), false);
    }
  }
  finish(seat, score, self) {
    this.players.forEach((p, i) => {
      p.score =
        i === seat
          ? 24 + (self ? 3 : 1) * score.total
          : -8 - (self || i === this.actor ? score.total : 0);
    });
    this.end = { type: "hora", seat, ...score };
    this.options = seats.map(() => []);
  }
  step(codes) {
    if (this.end) throw Error("Hand finished");
    const chosen = this.options.map((opts, i) => {
      if (!opts.length) return null;
      const a = opts.find((a) => a.code === codes[i]);
      if (!a) throw Error("Illegal Mahjong action");
      return a;
    });
    if (this.phase === "discard") {
      const seat = this.actor,
        p = this.players[seat],
        a = chosen[seat],
        t = names.indexOf(a.event.pai);
      if (a.code === 1) return this.finish(seat, this.win, true);
      take(p.hand, t);
      if (a.event.type === "ankan") {
        for (let n = 0; n < 3; n++) take(p.hand, t);
        p.melds.push({ kind: 3, tile: t, offer: 0, tiles: [t, t, t, t] });
        return this.draw(seat, true);
      }
      if (a.event.type === "kakan") {
        const meld = p.melds.find((m) => m.kind === 2 && m.tile === t);
        meld.kind = 3;
        meld.tiles.push(t);
        this.updateEmbedding(seat);
        this.reactions(t, true);
        return;
      }
      p.river.push(t);
      p.claimed.push(false);
      this.updateEmbedding(seat);
      this.reactions(t, false);
      return;
    }
    const order = [1, 2, 3].map((offset) => (this.actor + offset) % 4);
    const winner = order.find((i) => chosen[i]?.code === 1);
    if (winner !== undefined)
      return this.finish(winner, this.wins[winner], false);
    const caller =
      order.find((i) => chosen[i]?.code >= 99) ??
      order.find((i) => chosen[i]?.event.type === "chi");
    if (caller === undefined) return this.pass();
    const t = this.last,
      p = this.players[caller],
      a = chosen[caller],
      giver = this.players[this.actor];
    giver.claimed[giver.claimed.length - 1] = true;
    const chow = a.event.type === "chi",
      kong = a.event.type === "daiminkan";
    const consumed = chow
      ? a.event.consumed.map((n) => names.indexOf(n))
      : Array(kong ? 3 : 2).fill(t);
    consumed.forEach((tile) => take(p.hand, tile));
    const tiles = [t, ...consumed].sort((a, b) => a - b);
    const offer = chow ? tiles.indexOf(t) + 1 : (this.actor - caller + 4) % 4;
    p.melds.push({
      kind: chow ? 1 : kong ? 3 : 2,
      tile: chow ? tiles[1] : t,
      offer,
      tiles,
    });
    for (const tile of tiles) this.shown[tile]++;
    this.updateEmbedding(caller);
    if (kong) this.draw(caller, true);
    else this.discardTurn(caller, false);
  }
  view() {
    return {
      round: this.wind * 4,
      ended: !!this.end,
      remaining: this.players.reduce((n, p) => n + p.wall.length, 0),
      drawn: this.drawn,
      offered: this.phase === "discard" ? null : this.offered,
      result: this.end,
      players: this.players.map((p, i) => ({
        hand: i === 0 ? p.hand.map((t) => names[t]) : [],
        count: p.hand.length,
        score: p.score,
        river: p.river.filter((_, j) => !p.claimed[j]).map((t) => names[t]),
        melds: p.melds.map((m) =>
          m.offer === 0 && i !== 0
            ? ["?", "?", "?", "?"]
            : m.tiles.map((t) => names[t]),
        ),
      })),
    };
  }
}
