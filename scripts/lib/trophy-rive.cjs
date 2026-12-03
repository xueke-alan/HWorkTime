"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fields = require("./trophy-rive-fields.json");

// Rive v7 LEB128 property stream; only typed color fields are changed.
function colorFields(data) {
  assert.equal(data.subarray(0, 4).toString(), "RIVE");
  let offset = 4;
  function uint() {
    let value = 0,
      shift = 0,
      byte;
    do {
      assert.ok(offset < data.length && shift < 56);
      byte = data[offset++];
      value += (byte & 127) * 2 ** shift;
      shift += 7;
    } while (byte & 128);
    return value;
  }
  assert.equal(uint(), 7);
  uint();
  uint();
  const types = { ...fields },
    keys = [];
  for (let key; (key = uint());) keys.push(key);
  for (let start = 0; start < keys.length; start += 4) {
    const bits = data.readUInt32LE(offset);
    offset += 4;
    keys.slice(start, start + 4).forEach((key, i) => {
      types[key] = (bits >> (i * 2)) & 3;
    });
  }
  const colors = [];
  while (offset < data.length) {
    uint();
    for (let key; (key = uint());) {
      const type = types[key];
      assert.notEqual(type, undefined, "Unknown Rive field " + key);
      if (type === 0) uint();
      else if (type === 1) {
        const size = uint();
        offset += size;
      } else {
        if (type === 3) colors.push(offset);
        offset += 4;
      }
      assert.ok(offset <= data.length);
    }
  }
  assert.equal(offset, data.length);
  return colors;
}

const palettes = {
  bronze: ["c58a62", "efc8a1", "86553c", "f5d7b6", "39312f"],
  silver: ["a7b8c7", "e3edf5", "64788c", "f1f6fa", "303b47"],
  gold: ["e4b94c", "ffe6a0", "a97b26", "fff0bc", "35413d"],
};

function prepareTrophies(root, { check = false } = {}) {
  require("./trophy-lettering.cjs").prepareLettering(root, { check });
  const directory = path.join(root, "assets/vendor/rive-trophy");
  const original = fs.readFileSync(path.join(directory, "original.riv"));
  assert.equal(
    createHash("sha256").update(original).digest("hex"),
    "9f06e43da3fc643feb4e06559e2f4ea095d31e1626fdda4f96d7c19983108b35",
  );
  const offsets = colorFields(original);
  assert.equal(offsets.length, 58);
  const outputs = {};
  for (const [tier, colors] of Object.entries(palettes)) {
    const result = Buffer.from(original);
    const map = Object.fromEntries(
      ["ffef9a5c", "fff4cd87", "ffa96e3f", "fff5ce88", "ff2c4a4c"].map(
        (source, i) => [source, parseInt("ff" + colors[i], 16)],
      ),
    );
    Object.assign(map, {
      ff313131: 0,
      fff04d23: parseInt("ff" + colors[0], 16),
      ff61aab9: parseInt("ff" + colors[1], 16),
      ff7a54a3: parseInt("ff" + colors[2], 16),
    });
    for (const offset of offsets) {
      const replacement = map[original.readUInt32LE(offset).toString(16)];
      if (replacement !== undefined) result.writeUInt32LE(replacement, offset);
    }
    outputs[tier + ".riv"] = result;
  }
  outputs["rive.wasm"] = fs.readFileSync(
    path.join(path.dirname(require.resolve("@rive-app/canvas")), "rive.wasm"),
  );
  const payload = Object.fromEntries(
    Object.entries(outputs).map(([file, bytes]) => [
      file,
      bytes.toString("base64"),
    ]),
  );
  outputs["file-data.js"] = Buffer.from(
    "WorkTimeApp.data.trophyRive=" + JSON.stringify(payload) + ";\n",
  );
  for (const [name, data] of Object.entries(outputs)) {
    const file = path.join(directory, name);
    if (fs.existsSync(file) && fs.readFileSync(file).equals(data)) continue;
    if (check) throw Error("Stale trophy resource: " + name);
    fs.writeFileSync(file, data);
  }
}
module.exports = { colorFields, palettes, prepareTrophies };
