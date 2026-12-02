// Numeric equivalents of the upstream Numba kernels (Numba is unavailable in
// WebAssembly Python). Counts include physically exhausted structural waits.
const decode = (key) => Array.from(key, (c) => c.charCodeAt(0) - 48);
const sum = (a) => a.reduce((n, v) => n + v, 0);
function canForm(c, w, need, pair = true) {
  const i = c.findIndex((v) => v !== 0);
  if (!need) {
    if (i < 0) return w === 0 || w === 2;
    return (
      (c[i] === 2 || (c[i] === 1 && w >= 1)) && !c.slice(i + 1).some(Boolean)
    );
  }
  if (i < 0) return false;
  function use(indices, jokers, groups, allowPair) {
    for (const t of indices) c[t]--;
    const ok = canForm(c, w - jokers, need - groups, allowPair);
    for (const t of indices) c[t]++;
    return ok;
  }
  if (
    pair &&
    ((c[i] >= 2 && use([i, i], 0, 0, false)) || (w && use([i], 1, 0, false)))
  )
    return true;
  if (c[i] >= 3 && use([i, i, i], 0, 1, pair)) return true;
  if (
    i < 27 &&
    i % 9 <= 6 &&
    c[i + 1] &&
    c[i + 2] &&
    use([i, i + 1, i + 2], 0, 1, pair)
  )
    return true;
  if (w && c[i] >= 2 && use([i, i], 1, 1, pair)) return true;
  if (w && i < 27) {
    if (i % 9 <= 7 && c[i + 1] && use([i, i + 1], 1, 1, pair)) return true;
    if (i % 9 <= 6 && c[i + 2] && use([i, i + 2], 1, 1, pair)) return true;
  }
  return w >= 2 && use([i], 2, 1, pair);
}
function blocks(c, w, need, left, target, exact) {
  if (!need || target <= 0) return 0;
  const limit = Math.min(2 * need, Math.floor((2 * left) / 3), target);
  if (!exact && limit < target) return 0;
  const i = c.findIndex((v) => v !== 0);
  if (i < 0) return 0;
  let best = 0;
  function use(indices, jokers, points) {
    for (const t of indices) c[t]--;
    best = Math.max(
      best,
      points +
        blocks(
          c,
          w - jokers,
          need - 1,
          left - indices.length - jokers,
          target - points,
          exact,
        ),
    );
    for (const t of indices) c[t]++;
    return best >= limit;
  }
  if (c[i] >= 3 && use([i, i, i], 0, 2)) return best;
  if (w && c[i] >= 2 && use([i, i], 1, 2)) return best;
  if (w >= 2 && use([i], 2, 2)) return best;
  if (i < 27 && i % 9 <= 6) {
    if (c[i + 1] && c[i + 2] && use([i, i + 1, i + 2], 0, 2)) return best;
    if (w && c[i + 1] && use([i, i + 1], 1, 2)) return best;
  }
  if (c[i] >= 2 && use([i, i], 0, 1)) return best;
  if (w && use([i], 1, 1)) return best;
  if (i < 27 && i % 9 <= 7 && c[i + 1] && use([i, i + 1], 0, 1)) return best;
  if (i < 27 && i % 9 <= 6 && c[i + 2] && use([i, i + 2], 0, 1)) return best;
  const n = c[i];
  c[i] = 0;
  best = Math.max(best, blocks(c, w, need, left - n, target, exact));
  c[i] = n;
  return best;
}
function pairs(c, w) {
  let singles = 0,
    pairs = 0;
  for (const v of c) {
    singles += v % 2;
    pairs += v >> 1;
  }
  const used = Math.min(w, singles);
  return 6 - pairs - used - ((w - used) >> 1);
}
const cache = new Map();
function waits(c, w, need, melds) {
  const key = String.fromCharCode(...c, w, need, melds);
  let data = cache.get(key);
  if (data) return data;
  const normal = [],
    seven = [],
    all = [];
  for (let t = 0; t < 34; t++) {
    if (t < 33) c[t]++;
    const wild = w + Number(t === 33);
    const ordinary = canForm(c, wild, need);
    const paired = !melds && pairs(c, wild) === -1 && sum(c) + wild === 14;
    if (ordinary) normal.push(t);
    if (paired) seven.push(t);
    if (ordinary || paired) all.push(t);
    if (t < 33) c[t]--;
  }
  data = [all, normal, seven];
  if (cache.size >= 65536) cache.clear();
  cache.set(key, data);
  return data;
}
export const kernels = {
  shape(key, melds) {
    const c = decode(key),
      n = sum(c),
      w = c[33];
    c[33] = 0;
    const need = 5 - melds;
    const raw =
      melds === 4
        ? 0
        : Math.max(0, 8 - 2 * melds - blocks(c, w, need, n, 2 * need, true));
    const lists = n % 3 === 1 ? waits(c, w, (n - 1) / 3, melds) : [[], [], []];
    return JSON.stringify([
      raw,
      n % 3 === 1 && !raw && !lists[1].length ? 1 : raw,
      melds ? null : Math.max(0, pairs(c, w)),
      ...lists,
    ]);
  },
  near(key, melds, frozen) {
    const c = decode(key),
      w = c[33],
      need = (sum(c) - 1) / 3;
    c[33] = 0;
    const ready = Array(34).fill(0),
      all = ready.slice();
    for (let t = 0; t < 34; t++) {
      if ((t === 33 ? w : c[t]) >= 4) continue;
      if (t < 33) c[t]++;
      for (let d = 0; d < 34; d++) {
        if (frozen && d !== t) continue;
        const wild = w + Number(t === 33);
        if (!(d === 33 ? wild : c[d])) continue;
        if (d < 33) c[d]--;
        const count = waits(c, wild - Number(d === 33), need, melds)[0].length;
        if (d < 33) c[d]++;
        if (count) ready[t] = 1;
        if (count === 34) {
          all[t] = 1;
          break;
        }
      }
      if (t < 33) c[t]--;
    }
    return JSON.stringify([ready, all]);
  },
};
