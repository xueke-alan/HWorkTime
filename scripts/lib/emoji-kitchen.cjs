"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function edition(root) {
  const data = JSON.parse(
    fs.readFileSync(path.join(root, "assets/emoji-kitchen/edition.json")),
  );
  return { ...data, base: "assets/emoji-kitchen/" + data.revision + "/" };
}

function picture(number, info) {
  return (
    info.base +
    Math.floor((number - 1) / info.perVolume) +
    "/EK-" +
    String(number).padStart(5, "0") +
    ".webp"
  );
}

// The versioned WebPs are canonical. Assemble missing download volumes without
// unpacking the editorial ZIP or rereading all individual images on every build.
function prepareVolumes(root, info) {
  const folder = path.join(root, info.base, "pack");
  fs.mkdirSync(folder, { recursive: true });
  const specs = JSON.parse(
    fs.readFileSync(path.join(root, info.base, "volumes.json")),
  );
  for (const [index, spec] of specs.entries()) {
    const target = path.join(folder, index + ".bin");
    if (
      fs.statSync(target, { throwIfNoEntry: false })?.size === spec.size &&
      crypto
        .createHash("sha256")
        .update(fs.readFileSync(target))
        .digest("hex") === spec.hash
    )
      continue;
    const start = index * info.perVolume + 1;
    const count = Math.min(info.perVolume, info.count - start + 1);
    const header = Buffer.alloc(4 * (count + 1));
    const pieces = [header];
    let offset = header.length;
    for (let i = 0; i < count; i++) {
      header.writeUInt32LE(offset, i * 4);
      const bytes = fs.readFileSync(path.join(root, picture(start + i, info)));
      pieces.push(bytes);
      offset += bytes.length;
    }
    header.writeUInt32LE(offset, count * 4);
    const volume = Buffer.concat(pieces);
    if (crypto.createHash("sha256").update(volume).digest("hex") !== spec.hash)
      throw Error("Emoji Kitchen source mismatch in volume " + index);
    const temporary = target + "." + crypto.randomUUID() + ".tmp";
    fs.writeFileSync(temporary, volume);
    fs.renameSync(temporary, target);
  }
}
module.exports = { edition, picture, prepareVolumes };
