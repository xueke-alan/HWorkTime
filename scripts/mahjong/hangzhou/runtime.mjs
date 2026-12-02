import { kernels } from "./shapes.mjs";
const directory = "hangzhou/";
const types = { float32: Float32Array, int64: BigInt64Array, bool: Uint8Array };
const indexURL = "https://hangzhou.invalid/runtime/";

// All runtime reads go through the same hash-checked bytes as the ONNX shards.
// The virtual directory also supports games opened with file://.
async function interpreter(files) {
  const blobModule = async (name) => {
    const url = URL.createObjectURL(
      new Blob([files[directory + name]], { type: "text/javascript" }),
    );
    try {
      return await import(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  await blobModule("pyodide.asm.js");
  const { loadPyodide } = await blobModule("pyodide.mjs");
  const original = globalThis.fetch;
  globalThis.fetch = (url, options) => {
    const href = String(url.url ?? url);
    if (!href.startsWith(indexURL)) return original(url, options);
    const name = href.slice(indexURL.length);
    const bytes = files[directory + name];
    if (!bytes) throw Error("Missing Hangzhou resource: " + name);
    return Promise.resolve(
      new Response(bytes, {
        headers: {
          "Content-Type": name.endsWith(".wasm")
            ? "application/wasm"
            : "application/octet-stream",
        },
      }),
    );
  };
  try {
    const py = await loadPyodide({ indexURL });
    await py.loadPackage("numpy");
    return py;
  } finally {
    globalThis.fetch = original;
  }
}
export function joinModel(files) {
  const shards = Object.keys(files)
    .filter((k) => k.startsWith(directory + "r2600.onnx."))
    .sort();
  if (!shards.length) throw Error("Missing r2600 weights");
  const bytes = new Uint8Array(
    shards.reduce((n, key) => n + files[key].byteLength, 0),
  );
  let offset = 0;
  for (const key of shards) {
    bytes.set(new Uint8Array(files[key]), offset);
    offset += files[key].byteLength;
    delete files[key];
  }
  return bytes;
}
export class HangzhouTable {
  static async open(ort, files, seed, salt, py) {
    py ??= await interpreter(files);
    py.registerJsModule("hzfast", kernels);
    py.unpackArchive(new Uint8Array(files[directory + "table.zip"]), "zip", {
      extractDir: "/hangzhou",
    });
    py.runPython(
      "import sys\nsys.path.insert(0, '/hangzhou')\nfrom hangzhou import Table",
    );
    const table = py.runPython(
      "Table(" + Number(seed) + "," + Number(salt) + ")",
    );
    const session = await ort.InferenceSession.create(joinModel(files), {
      executionProviders: ["wasm"],
    });
    return new HangzhouTable(ort, session, table);
  }
  constructor(ort, session, table) {
    this.ort = ort;
    this.session = session;
    this.table = table;
    this.refresh();
  }
  refresh() {
    const { view, legal } = JSON.parse(this.table.packet());
    this.state = view;
    this.result = view.result;
    this.ended = view.ended;
    this.options = [0, 1, 2, 3].map((i) => (view.turnSeat === i ? legal : []));
  }
  begin() {
    this.table.begin();
    this.refresh();
  }
  step(codes) {
    const seat = this.state.turnSeat;
    this.table.apply(seat, codes[seat]);
    this.refresh();
  }
  view() {
    return this.state;
  }
  async logits(variant) {
    const mem = this.table.feeds(
      JSON.stringify(this.session.inputNames),
      variant,
    );
    const buffer = mem.getBuffer("u8");
    try {
      const feeds = {};
      const dataBlock =
        buffer.data.byteOffset % 8 ? buffer.data.slice() : buffer.data;
      for (const [name, dims, type, offset, size] of JSON.parse(
        this.table.metadata,
      )) {
        const data = new types[type](
          dataBlock.buffer,
          dataBlock.byteOffset + offset,
          size,
        );
        feeds[name] = new this.ort.Tensor(type, data, dims);
      }
      return (await this.session.run(feeds)).logits.data;
    } finally {
      buffer.release();
      mem.destroy();
    }
  }
  async choice(seat) {
    const legal = this.options[seat];
    if (legal.length < 2) return legal[0]?.code ?? -1;
    const kind = this.table.inputs();
    if (kind === 4) {
      const gang = legal.find((a) => a.event.type === "daiminkan").code;
      const g = await this.logits(4),
        p = await this.logits(5);
      const accept = (a, b) => 1 / (1 + Math.exp(b - a));
      const pg = accept(g[gang], g[141]),
        pp = accept(p[136], p[141]);
      const probs = [
        [gang, pg],
        [136, (1 - pg) * pp],
        [141, (1 - pg) * (1 - pp)],
      ];
      return probs.reduce((best, v) => (v[1] > best[1] ? v : best))[0];
    }
    const scores = await this.logits(0);
    let best = 0;
    for (let i = 1; i < scores.length; i++)
      if (scores[i] > scores[best]) best = i;
    const code = this.table.raw_code(best);
    if (!legal.some((a) => a.code === code))
      throw Error("Invalid r2600 action");
    return code;
  }
}
