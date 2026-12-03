"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHash, webcrypto } = require("node:crypto");
const Zip = require("jszip");

const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const site = published ? path.join(root, "_site") : root;
const zipArgument = process.argv.indexOf("--zip");
const directory = "assets/vendor/pocket-companion/";
const notFound = () => new DOMException("Missing entry", "NotFoundError");

class MemoryDirectory {
  entries = new Map();
  async getDirectoryHandle(name, { create } = {}) {
    if (!this.entries.has(name) && create)
      this.entries.set(name, new MemoryDirectory());
    const entry = this.entries.get(name);
    if (!entry) throw notFound();
    assert.ok(entry instanceof MemoryDirectory);
    return entry;
  }
  async getFileHandle(name, { create } = {}) {
    if (!this.entries.has(name) && create) this.entries.set(name, new Blob());
    if (!this.entries.has(name)) throw notFound();
    assert.ok(this.entries.get(name) instanceof Blob);
    return {
      getFile: async () => this.entries.get(name),
      createWritable: async () => {
        let written;
        return {
          write: async (value) => {
            written = new Blob([value]);
          },
          close: async () => {
            this.entries.set(name, written);
          },
          abort: async () => {},
        };
      },
    };
  }
}

async function main() {
  const savedFiles = new MemoryDirectory();
  let available = true;
  const context = vm.createContext({
    ArrayBuffer,
    Blob,
    Uint8Array,
    TextEncoder,
    setImmediate,
    clearImmediate,
    setTimeout,
    clearTimeout,
    crypto: webcrypto,
    URL,
    navigator: {},
    WorkTimeApp: {
      games: {},
      services: {
        assets: {
          async script(name) {
            vm.runInContext(
              fs.readFileSync(path.join(site, name), "utf8"),
              context,
            );
            if (name.endsWith("/offline-data.js") && zipArgument === -1)
              Object.assign(context.WorkTimeApp.games.pocketOfflineData, {
                manifest,
                edition: "test",
              });
          },
        },
        runtimeFolder: {
          initialize: async () => {},
          get state() {
            return { status: available ? "available" : "permission" };
          },
          withLocalFiles: async (action) =>
            available ? action(savedFiles) : null,
        },
      },
    },
  });
  const fileName = "resources/img/sprite.png";
  const bytes = Buffer.from("test sprite bytes");
  const manifest = {
    [fileName]: createHash("sha1")
      .update("blob " + bytes.length + "\0")
      .update(bytes)
      .digest("hex"),
  };
  const archive = (name, value) =>
    new Zip()
      .file(name, value)
      .generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  const fixture = zipArgument === -1;
  const source = fixture
    ? await archive(fileName, bytes)
    : fs.readFileSync(process.argv[zipArgument + 1]);
  const media = () => {
    vm.runInContext(
      fs.readFileSync(
        path.join(site, "assets/js/games/pocket-pet-media.js"),
        "utf8",
      ),
      context,
    );
    return context.WorkTimeApp.games.pocketPetMedia;
  };
  const first = media();
  assert.equal(await first.open(), null);
  if (fixture) {
    await assert.rejects(
      first.importZip(new Blob([await archive(fileName, "wrong hash")])),
      /invalidPack/,
    );
    await assert.rejects(
      first.importZip(new Blob([await archive("../" + fileName, bytes)])),
      /invalidPack/,
    );
    await assert.rejects(
      first.importZip(
        new Blob([await archive(fileName, Buffer.alloc(5 * 1024 * 1024))]),
      ),
      /invalidPack/,
    );
    assert.equal(savedFiles.entries.size, 0);
  }
  await first.importZip(new Blob([source]));
  const installed = await first.open();
  assert.ok(installed);
  const sample = fixture
    ? fileName
    : Object.keys(context.WorkTimeApp.games.pocketOfflineData.manifest).find(
        (name) => name.endsWith(".png"),
      );
  const url = installed.url(sample);
  const response = await fetch(url);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.deepEqual(
    Buffer.from(await response.arrayBuffer()),
    fixture ? bytes : fs.readFileSync(path.join(root, directory, sample)),
  );
  const save = JSON.stringify({
    format: "tamaweb-1.15.3",
    data: { last_time: 100 },
  });
  await installed.writeSave(null, save);
  installed.release();
  await assert.rejects(fetch(url));
  available = false;
  assert.equal(await media().open(), null);
  available = true;
  const reopened = await media().open();
  assert.equal(await reopened.readSave(), save);
  await assert.rejects(reopened.writeSave(null, "stale"), /saveConflict/);
  assert.equal(await reopened.readSave(), save);
  reopened.release();
  if (published) {
    const media = JSON.parse(
      fs.readFileSync(path.join(site, directory, "media.json")),
    );
    for (const name of Object.keys(
      JSON.parse(
        fs.readFileSync(path.join(site, directory, "asset-list.json"), "utf8"),
      ),
    ))
      if (!media.ready && name.startsWith("resources/"))
        assert.equal(
          fs.existsSync(path.join(site, directory, name)),
          false,
          name,
        );
  }
  console.log(
    "Pocket pet ZIP validation, local install, permission recovery and portable save passed.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
