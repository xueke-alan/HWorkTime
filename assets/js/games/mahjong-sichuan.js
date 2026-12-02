"use strict";
// Both factories are embedded in the offline worker. The shared hand evaluator
// has one extra counter for wildcards, which stays zero in this ruleset.
WorkTimeApp.games.sichuanEngine = function sichuanEngine(shared) {
  const { seats, tiles, name, action, missing } = shared;
  const suit = (tile) => Math.floor(tile / 9);
  const terminal = (tile) => tile % 9 === 0 || tile % 9 === 8;
  const suitSize = (hand, s) =>
    hand.slice(9 * s, 9 * s + 9).reduce((a, b) => a + b, 0);
  const triples = [];
  for (let a = 0; a < 27; a++)
    for (let b = a; suit(b) === suit(a); b++)
      for (let c = b; suit(c) === suit(a); c++) triples.push([a, b, c]);
  function exchangeOptions(hand) {
    return triples.flatMap((group, i) => {
      if (
        !group.every(
          (t, j) => hand[t] > group.slice(0, j).filter((v) => v === t).length,
        )
      )
        return [];
      return [
        {
          type: "exchange",
          group,
          code: 500 + i,
          event: { type: "exchange", tiles: group.map(name) },
        },
      ];
    });
  }
  function terminalGroups(hand) {
    const rest = hand.slice();
    // A terminal-containing sequence can only be 123 or 789. Its
    // middle tiles determine its multiplicity uniquely.
    for (let start = 0; start < 27; start += 9) {
      if (rest[start + 3] || rest[start + 4] || rest[start + 5]) return false;
      for (const [end, a, b] of [
        [0, 1, 2],
        [8, 7, 6],
      ]) {
        if (rest[start + a] !== rest[start + b]) return false;
        rest[start + end] -= rest[start + a];
        if (rest[start + end] < 0) return false;
      }
    }
    const ends = [0, 8, 9, 17, 18, 26].map((i) => rest[i] % 3);
    return ends.filter((n) => n === 2).length === 1 && !ends.includes(1);
  }
  function scoreHand(p, hand, extras = []) {
    if (suitSize(hand, p.voidSuit) || missing(hand, p.melds.length))
      return null;
    const patterns = [];
    let fan = 0;
    function add(key, n = 1) {
      patterns.push(key);
      fan += n;
    }
    const seven = !p.melds.length && hand.every((n) => n % 2 === 0);
    if (seven) add("sevenPairs", 2);
    else if (
      hand.filter((n) => n % 3 === 2).length === 1 &&
      hand.every((n) => n % 3 !== 1)
    )
      add("triplets");
    const all = hand.slice();
    for (const m of p.melds) all[m.tile] += m.type === "pon" ? 3 : 4;
    if (new Set(tiles(all).map(suit)).size === 1) add("pure", 2);
    if (!all.some((n, i) => n && terminal(i))) add("simples");
    if (p.melds.every((m) => terminal(m.tile)) && terminalGroups(hand))
      add("terminals");
    if (p.melds.length === 4) add("singleWait");
    for (const n of all) if (n === 4) add("root");
    for (const key of extras) add(key);
    return { patterns, fan, amount: Math.min(8, 2 ** fan) };
  }
  function choose({ hand, melds, unseen, options }) {
    if (!options.length) return -1;
    const first = options[0];
    if (first.type === "void")
      return options.reduce((a, b) =>
        suitSize(hand, a.suit) <= suitSize(hand, b.suit) ? a : b,
      ).code;
    if (first.type === "exchange") {
      function cost(group) {
        const s = suit(group[0]);
        return (
          20 * suitSize(hand, s) +
          group.reduce(
            (sum, t) =>
              sum +
              hand[t] * 2 +
              (t % 9 ? hand[t - 1] : 0) +
              (t % 9 < 8 ? hand[t + 1] : 0),
            0,
          )
        );
      }
      return options.reduce((a, b) => (cost(a.group) <= cost(b.group) ? a : b))
        .code;
    }
    const win = options.find((a) => a.type === "hora");
    if (win) return win.code;
    const discards = options.filter((a) => a.type === "dahai");
    // A partly cleared void suit can constrain the normal discard policy.
    if (discards.length && discards.length !== hand.filter(Boolean).length) {
      let best = discards[0],
        value = -Infinity;
      for (const a of discards) {
        hand[a.tile]--;
        const v = shared.value(hand, melds, unseen);
        hand[a.tile]++;
        if (v > value) {
          best = a;
          value = v;
        }
      }
      return best.code;
    }
    return shared.choose({ hand, melds, unseen, options });
  }
  class Table extends shared.Table {
    begin() {
      if (this.round >= 0 && (!this.result || this.ended))
        throw Error("Invalid new hand");
      this.actor = ++this.round;
      this.result = null;
      this.ended = false;
      this.offered = null;
      this.drawn = null;
      this.afterKong = false;
      this.wins = [];
      this.ledger = [];
      this.players = seats(() => ({
        hand: Array(28).fill(0),
        melds: [],
        river: [],
        voidSuit: -1,
        wonOrder: 0,
      }));
      this.wall = Array.from({ length: 108 }, (_, i) => Math.floor(i / 4));
      for (let i = 107; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [this.wall[i], this.wall[j]] = [this.wall[j], this.wall[i]];
      }
      for (let k = 0; k < 52; k++)
        this.players[(this.actor + k) % 4].hand[this.wall.shift()]++;
      this.players[this.actor].hand[this.wall.shift()]++;
      this.direction = 1 + Math.floor(this.random() * 3);
      this.phase = "exchange";
      this.options = this.players.map((p) => exchangeOptions(p.hand));
    }
    active() {
      return [0, 1, 2, 3].filter((s) => !this.players[s].wonOrder);
    }
    following(from) {
      return [1, 2, 3, 4]
        .map((n) => (from + n) % 4)
        .find((s) => !this.players[s].wonOrder);
    }
    transfer(from, to, amount, kind) {
      this.scores[from] -= amount;
      this.scores[to] += amount;
      this.ledger.push({ from, to, amount, kind });
    }
    turn(opening = false) {
      this.phase = "turn";
      this.offered = null;
      const p = this.players[this.actor],
        forced = suitSize(p.hand, p.voidSuit) > 0;
      const canDeclare = opening || this.drawn !== null;
      const list = [];
      if (!forced && canDeclare && !missing(p.hand, p.melds.length))
        list.push(action("hora"));
      for (let tile = 0; tile < 27; tile++) {
        if (!p.hand[tile]) continue;
        if (!forced || suit(tile) === p.voidSuit)
          list.push(action("dahai", tile));
        if (!canDeclare || !this.wall.length || suit(tile) === p.voidSuit)
          continue;
        if (p.hand[tile] === 4) list.push(action("ankan", tile));
        if (p.melds.some((m) => m.type === "pon" && m.tile === tile))
          list.push(action("kakan", tile));
      }
      this.options = seats((s) => (s === this.actor ? list : []));
    }
    draw(seat, tail = false) {
      this.afterKong = tail;
      super.draw(seat, tail);
    }
    pass() {
      if (this.phase === "rob")
        this.kong(this.actor, "kakan", this.offered.tile);
      else this.draw(this.following(this.actor));
    }
    reactions(tile, rob) {
      this.drawn = null;
      this.offered = { seat: this.actor, tile };
      this.phase = rob ? "rob" : "claim";
      this.options = seats((s) => {
        const p = this.players[s],
          list = [];
        if (s === this.actor || p.wonOrder || suit(tile) === p.voidSuit)
          return list;
        const h = p.hand.slice();
        h[tile]++;
        if (!suitSize(h, p.voidSuit) && !missing(h, p.melds.length))
          list.push(action("hora", tile));
        if (!rob && p.hand[tile] >= 2) list.push(action("pon", tile));
        if (!rob && p.hand[tile] === 3 && this.wall.length)
          list.push(action("daiminkan", tile));
        if (list.length) list.push(action("none"));
        return list;
      });
      if (!this.options.some((o) => o.length)) this.pass();
    }
    kong(s, type, tile, from) {
      const p = this.players[s];
      if (type === "kakan") {
        p.hand[tile]--;
        p.melds.find((m) => m.tile === tile && m.type === "pon").type = type;
      } else {
        p.hand[tile] -= type === "ankan" ? 4 : 3;
        p.melds.push({ type, tile });
      }
      for (const payer of this.active())
        if (payer !== s && (type !== "daiminkan" || payer === from))
          this.transfer(payer, s, type === "kakan" ? 1 : 2, type);
      this.draw(s, true);
    }
    winsOn(seatsWon, from, tile, selfDraw) {
      const extras = [];
      if (this.phase === "rob") extras.push("robKong");
      else if (this.afterKong)
        extras.push(selfDraw ? "afterKong" : "kongDiscard");
      if (!this.wall.length) extras.push("lastTile");
      for (const s of seatsWon) {
        const p = this.players[s],
          h = p.hand.slice();
        if (!selfDraw) h[tile]++;
        const score = scoreHand(p, h, extras);
        const amount = Math.min(8, score.amount + Number(selfDraw));
        let points = 0;
        for (const payer of selfDraw ? this.active() : [from])
          if (payer !== s) {
            this.transfer(payer, s, amount, selfDraw ? "selfDraw" : "ron");
            points += amount;
          }
        p.wonOrder = this.wins.length + 1;
        p.revealed = tiles(h).map(name);
        this.wins.push({
          seat: s,
          ...score,
          points,
          kind: selfDraw ? "selfDraw" : "ron",
        });
      }
      if (!selfDraw && this.phase === "rob") this.players[from].hand[tile]--;
      if (this.active().length <= 1) this.finish({ type: "bloodEnd" });
      else
        this.draw(this.following(seatsWon.length === 1 ? seatsWon[0] : from));
    }
    finish({ type }) {
      if (type === "draw") {
        const active = this.active(),
          ready = new Map(),
          pigs = new Set();
        for (const s of active) {
          const p = this.players[s];
          if (suitSize(p.hand, p.voidSuit)) {
            pigs.add(s);
            continue;
          }
          let highest = 0;
          for (let t = 0; t < 27; t++) {
            if (
              suit(t) === p.voidSuit ||
              p.hand[t] +
                p.melds
                  .filter((m) => m.tile === t)
                  .reduce((n, m) => n + (m.type === "pon" ? 3 : 4), 0) >=
                4
            )
              continue;
            p.hand[t]++;
            const score = scoreHand(p, p.hand);
            p.hand[t]--;
            highest = Math.max(highest, score?.amount || 0);
          }
          if (highest) ready.set(s, highest);
        }
        for (const s of pigs)
          for (const to of active)
            if (!pigs.has(to)) this.transfer(s, to, 8, "flowerPig");
        for (const s of active)
          if (!pigs.has(s) && !ready.has(s))
            for (const [to, n] of ready)
              this.transfer(s, to, n, "readyPayment");
        for (const e of this.ledger.slice())
          if (
            ["daiminkan", "kakan", "ankan"].includes(e.kind) &&
            active.includes(e.to) &&
            !ready.has(e.to)
          )
            this.transfer(e.to, e.from, e.amount, "taxRefund");
      }
      this.phase = "done";
      this.offered = null;
      this.options = seats(() => []);
      this.ended = this.round === 3;
      this.result = { type, ledger: this.ledger, wins: this.wins };
    }
    step(codes) {
      if (this.result || !Array.isArray(codes) || codes.length !== 4)
        throw Error("Invalid move");
      const moves = this.options.map((list, s) => {
        const a = list.find((m) => m.code === codes[s]);
        if (!a && (list.length || codes[s] !== -1))
          throw Error("Illegal action");
        return a;
      });
      if (this.phase === "exchange") {
        moves.forEach((a, s) =>
          a.group.forEach((t) => this.players[s].hand[t]--),
        );
        moves.forEach((a, s) =>
          a.group.forEach(
            (t) => this.players[(s + this.direction) % 4].hand[t]++,
          ),
        );
        this.phase = "void";
        this.options = seats(() =>
          [0, 1, 2].map((suit) => ({
            type: "void",
            suit,
            code: 300 + suit,
            event: { type: "void", suit },
          })),
        );
      } else if (this.phase === "void") {
        moves.forEach((a, s) => (this.players[s].voidSuit = a.suit));
        // Dealer already has fourteen tiles, so an opening win or kong is legal.
        this.turn(true);
      } else if (this.phase === "turn") {
        const a = moves[this.actor];
        if (a.type === "hora")
          this.winsOn([this.actor], this.actor, this.drawn, true);
        else if (a.type === "dahai") {
          const p = this.players[this.actor];
          p.hand[a.tile]--;
          p.river.push(a.tile);
          this.reactions(a.tile, false);
        } else if (a.type === "kakan") this.reactions(a.tile, true);
        else this.kong(this.actor, a.type, a.tile);
      } else {
        const from = this.actor,
          tile = this.offered.tile;
        const claimants = [1, 2, 3].map((n) => (from + n) % 4);
        const winners = claimants.filter((s) => moves[s]?.type === "hora");
        if (winners.length) this.winsOn(winners, from, tile, false);
        else {
          const s = claimants.find((s) => moves[s] && moves[s].type !== "none");
          if (s === undefined) {
            this.pass();
            return;
          }
          this.players[from].river.pop();
          if (moves[s].type === "daiminkan")
            this.kong(s, "daiminkan", tile, from);
          else {
            this.players[s].hand[tile] -= 2;
            this.players[s].melds.push({ type: "pon", tile });
            this.actor = s;
            this.afterKong = false;
            this.drawn = null;
            this.turn();
          }
        }
      }
    }
    decision(s) {
      const d = super.decision(s);
      for (const [i, p] of this.players.entries())
        if (i !== s && p.revealed)
          for (let t = 0; t < 27; t++) d.unseen[t] -= p.hand[t];
      d.unseen[27] = 0;
      return d;
    }
    view() {
      const v = super.view();
      v.phase = this.phase;
      if (this.phase !== "exchange") v.direction = this.direction;
      for (const [s, p] of this.players.entries()) {
        Object.assign(v.players[s], {
          voidSuit: p.voidSuit,
          wonOrder: p.wonOrder,
        });
        if (p.revealed) {
          v.players[s].hand = p.revealed;
          v.players[s].count = p.revealed.length;
        }
      }
      return v;
    }
  }
  return {
    Table,
    choose,
    scoreHand,
    listen: () => shared.listen(Table, choose),
  };
};
