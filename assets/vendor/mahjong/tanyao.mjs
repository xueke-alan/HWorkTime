// TanyaoDojo v2 public observation and 87-action policy adapter.
// See licenses/mahjong/NOTICE.txt for checkpoint, reference and license.
import { Shoupai, Util } from "./yaku.mjs";

const honors = "ESWNPFC";
const tile = (id) =>
  id.length === 1
    ? 27 + honors.indexOf(id)
    : 9 * "mps".indexOf(id[1]) + Number(id[0]) - 1;
const exact = (id) => (id.endsWith("r") ? 34 + "mps".indexOf(id[1]) : tile(id));
const majiang = (id) =>
  id.length === 1
    ? "z" + (honors.indexOf(id) + 1)
    : id[1] + (id.endsWith("r") ? "0" : id[0]);
const nextDora = (v) =>
  v < 27
    ? v - (v % 9) + (((v % 9) + 1) % 9)
    : v < 31
      ? 27 + ((v - 26) % 4)
      : 31 + ((v - 30) % 3);

export function observation(table, seat) {
  const me = table.players[seat],
    planes = new Float32Array(34 * 36),
    scalars = new Float32Array(32);
  const index = (t, channel) => 36 * t + channel;
  const seenRed = new Set(),
    counts = new Uint8Array(34);
  const publicRed = (id) => {
    if (id.endsWith("r")) seenRed.add(id);
  };
  for (const id of me.hand) {
    const t = tile(id);
    planes[index(t, counts[t]++)] = 1;
    if (id.endsWith("r")) planes[index(t, 4)] = 1;
    planes[index(t, 18)] += 0.25;
  }
  if (me.lastDraw) planes[index(tile(me.lastDraw), 5)] = 1;
  let discards = 0;
  for (let r = 0; r < 4; r++) {
    const p = table.players[(seat + r) % 4],
      history = p.discardLog;
    scalars[r] = Number(!!p.riichi);
    scalars[4 + r] = p.score / 50000;
    for (const [n, entry] of history.entries()) {
      const id = entry.tile,
        t = tile(id);
      publicRed(id);
      planes[index(t, 6 + r)] += 0.25;
      planes[index(t, 18)] += 0.25;
      planes[index(t, 20 + r)] = (n + 1) / 24;
      if (!entry.tsumogiri) planes[index(t, 24 + r)] += 0.25;
      if (n === p.declaration) planes[index(t, 28 + r)] = 1;
      if (n === history.length - 1) planes[index(t, 10 + r)] = 1;
      if (r) planes[index(t, 31 + r)] = 1;
    }
    if (r && p.declaration >= 0 && p.declaration < history.length)
      scalars[25 + r] = (p.declaration + 1) / 18;
    discards += history.length;
    for (const m of p.melds) {
      for (const id of m.tiles) {
        publicRed(id);
        const t = tile(id);
        planes[index(t, 14 + r)] += 0.25;
        planes[index(t, 18)] += 0.25;
      }
      if (m.type !== "ankan")
        planes[
          index(tile(m.tiles[m.type === "kakan" ? 2 : m.tiles.length - 1]), 18)
        ] -= 0.25;
    }
  }
  for (const id of table.dora) {
    publicRed(id);
    const t = tile(id);
    planes[index(t, 18)] += 0.25;
    planes[index(t, 19)] += 0.25;
    planes[index(nextDora(t), 35)] += 0.25;
  }
  const melds = me.melds.map((m) => "," + m.id).join("");
  const shape = (hand) =>
    Shoupai.fromString(hand.map(majiang).join("") + melds);
  scalars[8] = Util.xiangting(shape(me.hand)) / 6;
  const waiting = Shoupai.fromString(me.waitShape);
  const waits =
    me.discardLog.length && Util.xiangting(waiting) === 0
      ? Util.tingpai(waiting) || []
      : [];
  scalars[9] = Number(
    me.passedRon ||
      me.discardLog.some((e) =>
        waits.includes(majiang(e.tile).replace("0", "5")),
      ),
  );
  scalars[10] = table.round / 12;
  scalars[11] = table.honba / 10;
  scalars[12] = table.tableSticks / 10;
  scalars[13 + Math.floor(table.round / 4)] = 1;
  scalars[17 + ((seat - (table.round % 4) + 4) % 4)] = 1;
  scalars[21] = (table.dora.length - 1) / 4;
  scalars[22] = seenRed.size / 3;
  scalars[23] = me.melds.length / 4;
  scalars[24] = Number(table.remaining <= 0);
  scalars[25] = table.remaining / 70;
  scalars[29] = me.discardLog.length / 18;
  scalars[30] = discards / 70;
  scalars[31] =
    me.discardLog.filter((e) => !e.tsumogiri).length /
    (me.discardLog.length || 1);
  return { planes, scalars };
}
export function policySlots(e, seat) {
  const red = e.consumed?.some((id) => id.endsWith("r")) ? 1 : 0;
  switch (e.type) {
    case "dahai":
      return [e.tsumogiri ? 71 : exact(e.pai)];
    case "ankan":
      return [37 + tile(e.consumed[0])];
    case "kakan":
      return [37 + tile(e.pai)];
    case "reach":
      return [72];
    case "hora":
      return [seat === e.target ? 73 : 74];
    case "pon":
      return [75 + red];
    case "daiminkan":
      return [77];
    case "chi":
      return [
        78 + 2 * e.consumed.filter((id) => tile(id) < tile(e.pai)).length + red,
      ];
    case "none":
      return [84];
    case "ryukyoku":
      return [85];
    default:
      throw Error("Unsupported riichi action " + e.type);
  }
}
export async function tanyaoChoice(ort, session, table, seat) {
  const legal = table.options[seat];
  if (legal.length < 2) return legal[0]?.code ?? -1;
  const { planes, scalars } = observation(table, seat);
  const { logits } = await session.run({
    planes: new ort.Tensor("float32", planes, [1, 34, 36]),
    scalars: new ort.Tensor("float32", scalars, [1, 32]),
  });
  let bestScore = -Infinity,
    bestSlot = Infinity,
    code;
  for (const a of legal) {
    if (a.event.type === "hora" && !table.guards[seat]) continue;
    for (const slot of policySlots(a.event, seat)) {
      const score = logits.data[slot];
      if (score > bestScore || (score === bestScore && slot < bestSlot)) {
        code = a.code;
        bestScore = score;
        bestSlot = slot;
      }
    }
  }
  if (code === undefined) throw Error("No legal TanyaoDojo action");
  return code;
}
