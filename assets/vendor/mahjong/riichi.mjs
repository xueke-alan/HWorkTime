import { Shoupai, Util } from "./yaku.mjs";

const seats = [0, 1, 2, 3],
  honors = "ESWNPFC",
  dirs = ["", "+", "=", "-"];
const tileId = (t) =>
  honors.includes(t)
    ? "z" + (honors.indexOf(t) + 1)
    : t[1] + (t.endsWith("r") ? "0" : t[0]);
function remove(hand, t) {
  const at = hand.indexOf(t);
  if (at < 0) throw Error("Inconsistent riichi event");
  hand.splice(at, 1);
}
function meldId(e) {
  const direction = dirs[(e.target - e.actor + 4) % 4];
  const pieces = e.consumed.map(tileId);
  if (e.type === "ankan")
    return (
      pieces[0][0] +
      pieces
        .map((t) => t[1])
        .sort()
        .join("")
    );
  const called = tileId(e.pai);
  if (e.type === "chi") {
    const digits = [...pieces.map((t) => t[1]), called[1] + direction].sort(
      (a, b) => (+a[0] || 5) - (+b[0] || 5),
    );
    return called[0] + digits.join("");
  }
  return (
    called[0] +
    pieces
      .map((t) => t[1])
      .sort()
      .join("") +
    called[1] +
    direction
  );
}
export async function instantiate(bytes) {
  let w;
  const imports = {
    random_get(ptr, len) {
      crypto.getRandomValues(new Uint8Array(w.memory.buffer, ptr, len));
      return 0;
    },
    environ_get() {
      return 0;
    },
    environ_sizes_get(a, b) {
      const view = new DataView(w.memory.buffer);
      view.setUint32(a, 0, true);
      view.setUint32(b, 0, true);
      return 0;
    },
    fd_write() {
      return 8;
    },
    proc_exit(code) {
      throw Error("Riichi engine stopped (" + code + ")");
    },
  };
  w = (
    await WebAssembly.instantiate(bytes, { wasi_snapshot_preview1: imports })
  ).instance.exports;
  w._initialize?.();
  return w;
}
export class RiichiTable {
  constructor(wasm, seed, salt) {
    this.wasm = wasm;
    this.seed = seed;
    this.salt = salt;
    this.round = 0;
    this.honba = 0;
    this.sticks = 0;
    this.scores = seats.map(() => 25000);
    this.begin();
  }
  begin() {
    this.result = null;
    this.ended = false;
    this.options = null;
    this.wasm.start(
      this.seed,
      this.salt,
      this.round,
      this.honba,
      this.sticks,
      ...this.scores,
    );
    this.step([-1, -1, -1, -1]);
  }
  labels(e) {
    const seat = e.actor,
      p = this.players[seat],
      self = seat === e.target;
    const hand = Shoupai.fromString(
      p.hand.map(tileId).join("") + p.melds.map((m) => "," + m.id).join(""),
    );
    const ron = self
      ? null
      : tileId(this.lastTile) + dirs[(e.target - seat + 4) % 4];
    const param = Util.hule_param({
      zhuangfeng: Math.floor(this.round / 4),
      menfeng: (seat - (this.round % 4) + 4) % 4,
      lizhi: p.riichi,
      yifa: p.ippatsu,
      qianggang: !self && this.rob,
      lingshang: self && this.rinshan,
      haidi: !this.remaining && !this.rinshan ? (self ? 1 : 2) : 0,
      tianhu:
        self && !this.called && !p.discards
          ? seat === this.round % 4
            ? 1
            : 2
          : 0,
      baopai: this.dora.map(tileId),
      fubaopai: p.riichi ? (e.ura_markers || []).map(tileId) : null,
    });
    const result = Util.hule(hand, ron, param);
    return (result?.hupai || []).map((y) => y.name + " " + y.fanshu);
  }
  record(e) {
    if (e.type === "start_kyoku") {
      this.players = e.tehais.map((hand, i) => ({
        hand,
        river: [],
        discardLog: [],
        waitShape: hand.map(tileId).join(""),
        declaration: -1,
        lastDraw: null,
        passedRon: false,
        melds: [],
        score: e.scores[i],
        riichi: 0,
        discards: 0,
        ippatsu: false,
      }));
      this.tableSticks = e.kyotaku || 0;
      this.remaining = 70;
      this.dora = [e.dora_marker];
      this.called = false;
      this.rinshan = false;
      this.rob = false;
      this.afterKan = false;
      this.winners = [];
      return;
    }
    const p = this.players[e.actor];
    switch (e.type) {
      case "tsumo":
        this.drawn = e.actor === 0 ? e.pai : null;
        this.offered = null;
        p.lastDraw = e.pai;
        if (!p.riichi) p.passedRon = false;
        p.hand.push(e.pai);
        this.remaining--;
        this.rinshan = this.afterKan;
        this.afterKan = false;
        this.rob = false;
        break;
      case "dahai":
        this.drawn = null;
        this.offered = { seat: e.actor, tile: e.pai };
        remove(p.hand, e.pai);
        p.lastDraw = null;
        p.discardLog.push({ tile: e.pai, tsumogiri: !!e.tsumogiri });
        p.river.push(e.pai);
        p.discards++;
        if (p.riichi) p.ippatsu = false;
        this.lastTile = e.pai;
        this.rob = false;
        this.rinshan = false;
        break;
      case "reach":
        p.declaration = p.discardLog.length;
        p.double = !this.called && !p.discards;
        break;
      case "reach_accepted":
        p.riichi = p.double ? 2 : 1;
        p.ippatsu = true;
        p.score -= 1000;
        this.tableSticks++;
        break;
      case "dora":
        this.dora.push(e.dora_marker);
        break;
      case "hora":
        this.winners.push({
          seat: e.actor,
          labels: this.labels(e),
          points: e.deltas[e.actor],
        });
        break;
      case "chi":
      case "pon":
      case "daiminkan":
      case "ankan":
      case "kakan": {
        this.drawn = null;
        this.offered =
          e.type === "kakan" ? { seat: e.actor, tile: e.pai } : null;
        p.lastDraw = null;
        this.called = true;
        this.players.forEach((x) => (x.ippatsu = false));
        this.afterKan = ["daiminkan", "ankan", "kakan"].includes(e.type);
        if (e.type === "kakan") {
          remove(p.hand, e.pai);
          const m = p.melds.find(
            (m) =>
              m.type === "pon" &&
              tileId(m.tiles[0]).replace("0", "5") ===
                tileId(e.pai).replace("0", "5"),
          );
          m.type = "kakan";
          m.tiles.push(e.pai);
          m.id += tileId(e.pai)[1];
          this.rob = true;
          this.lastTile = e.pai;
        } else {
          for (const t of e.consumed) remove(p.hand, t);
          if (e.type !== "ankan") this.players[e.target].river.pop();
          p.melds.push({
            type: e.type,
            id: meldId(e),
            tiles: e.type === "ankan" ? e.consumed : [...e.consumed, e.pai],
          });
        }
        break;
      }
    }
    if (
      p &&
      ["dahai", "chi", "pon", "ankan", "kakan", "daiminkan"].includes(e.type) &&
      p.hand.length % 3 === 1
    )
      p.waitShape =
        p.hand.map(tileId).join("") + p.melds.map((m) => "," + m.id).join("");
  }
  step(codes) {
    for (const [i, code] of codes.entries()) {
      if (
        this.options?.[i]?.some(
          (a) => a.event.type === "hora" && a.event.target !== i,
        ) &&
        code === 45
      )
        this.players[i].passedRon = true;
    }
    const w = this.wasm,
      ptr = w.step(...codes);
    const info = JSON.parse(
      new TextDecoder().decode(
        new Uint8Array(w.memory.buffer, ptr, w.output_len()),
      ),
    );
    if (info.error) throw Error(info.error);
    info.events.forEach((e) => this.record(e));
    this.options = info.options;
    this.guards = info.guards;
    if (!info.end) return;
    this.scores = info.scores;
    this.sticks = info.sticks;
    const top = this.scores.indexOf(Math.max(...this.scores)),
      dealer = this.round % 4;
    this.result = this.winners.length
      ? { type: "hora", winners: this.winners }
      : { type: "draw", labels: [] };
    this.displayRound = this.round;
    this.displayHonba = this.honba;
    this.ended =
      this.scores.some((n) => n < 0) ||
      (!info.abortive &&
        info.renchan &&
        this.round >= 7 &&
        top === dealer &&
        this.scores[top] >= 30000);
    this.honba = info.won && !info.renchan ? 0 : this.honba + 1;
    if (!info.renchan) this.round++;
    if (
      this.round >= 12 ||
      (this.round >= 8 && !info.renchan && this.scores[top] >= 30000)
    )
      this.ended = true;
    if (this.ended) this.scores[top] += 1000 * this.sticks;
    this.players.forEach((p, i) => (p.score = this.scores[i]));
  }
  features(seat, kan = false) {
    const w = this.wasm,
      p = w.features(seat, kan);
    return {
      obs: new Float32Array(w.memory.buffer, p, 934 * 34).slice(),
      mask: new Uint8Array(w.memory.buffer, w.mask_ptr(), 46).slice(),
    };
  }
  view() {
    return {
      round: this.result ? this.displayRound : this.round,
      honba: this.result ? this.displayHonba : this.honba,
      result: this.result,
      ended: this.ended,
      remaining: this.remaining,
      drawn: this.drawn,
      offered: this.offered,
      dora: this.dora,
      players: this.players.map((p, i) => ({
        hand: i === 0 ? p.hand : [],
        count: p.hand.length,
        score: p.score,
        river: p.river,
        riichi: p.riichi,
        melds: p.melds.map((m) => m.tiles),
      })),
    };
  }
}
