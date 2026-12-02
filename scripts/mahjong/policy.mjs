export function ensembleChoice(scores, options) {
  const totals = new Float64Array(options.length);
  for (const logits of scores) {
    const max = Math.max(...options.map((a) => logits[a.code]));
    const exp = options.map((a) => Math.exp(logits[a.code] - max));
    const sum = exp.reduce((a, b) => a + b, 0);
    exp.forEach((v, i) => (totals[i] += v / sum));
  }
  return options.reduce(
    (best, a, i) =>
      totals[i] > totals[best] ||
      (totals[i] === totals[best] && a.code < options[best].code)
        ? i
        : best,
    0,
  );
}
export async function modelChoice(ort, sessions, table, seat, variant) {
  const options = table.options[seat];
  if (options.length < 2) return options[0]?.code ?? -1;
  if (variant === "mcr") {
    const obs = new ort.Tensor("float32", table.embedding[seat], [1, 38, 4, 9]);
    const scores = [];
    for (const session of sessions) {
      const output = await session.run({ obs });
      scores.push(output[session.outputNames[0]].data);
    }
    return options[ensembleChoice(scores, options)].code;
  }
  async function pick(kan) {
    const { obs, mask } = table.features(seat, kan);
    const { q } = await sessions[0].run({
      obs: new ort.Tensor("float32", obs, [1, 934, 34]),
      mask: new ort.Tensor("bool", mask, [1, 46]),
    });
    let best = -1;
    for (let i = 0; i < 46; i++) {
      if (!mask[i] || (!kan && i === 43 && !table.guards[seat])) continue;
      if (best < 0 || q.data[i] > q.data[best]) best = i;
    }
    return best;
  }
  const choice = await pick(false);
  if (choice === 42 && options.some((a) => a.code >= 64))
    return 42 + 64 * (1 + (await pick(true)));
  return choice;
}
