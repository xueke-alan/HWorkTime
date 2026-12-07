"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { parse } = require("acorn");
const { directory } = require("./assets.cjs");
const { prepareOffline } = require("./prepare-offline.cjs");

const scriptOptions = { ecmaVersion: "latest", sourceType: "script" };

function preserveStrictScript(source, file) {
  const { body } = parse(source, scriptOptions);
  if (!body.some(({ directive }) => directive === "use strict")) return source;

  const properties = [];
  const bindings = [];
  for (const node of body) {
    if (node.type === "FunctionDeclaration") properties.push(node.id.name);
    if (node.type === "ClassDeclaration") bindings.push(["let", node.id.name]);
    if (node.type === "VariableDeclaration") {
      for (const { id } of node.declarations) {
        if (id.type !== "Identifier" || node.kind === "var")
          throw Error(`Unexpected global declaration in ${file}`);
        bindings.push([node.kind, id.name]);
      }
    }
  }
  const kind = bindings[0]?.[0];
  if (bindings.some(([type]) => type !== kind))
    throw Error(`Mixed lexical bindings in ${file}`);
  const names = bindings.map(([, name]) => name).join(", ");
  // A later script's directive must keep its own strict scope in the bundle.
  // Re-export the same global functions and lexical bindings for other scripts.
  return [
    properties.length ? `var ${properties.join(", ")};` : "",
    `${kind ? `${kind} [${names}] = ` : ""}(function () {`,
    source,
    ...properties.map((name) => `globalThis.${name} = ${name};`),
    kind ? `return [${names}];` : "",
    "}).call(globalThis);",
  ].join("\n");
}

function bundlePocketStartup(site) {
  const dir = path.join(site, directory);
  const config = path.join(dir, "scripts.json");
  const files = JSON.parse(fs.readFileSync(config, "utf8"));
  const source = files
    .map((file) => {
      const text = fs
        .readFileSync(path.join(dir, file), "utf8")
        .replace(/\r\n/g, "\n")
        .replace(/^\s*\/\/# sourceMappingURL=.*$/gm, "");
      return `/* ${file} */\n${preserveStrictScript(text, file)}`;
    })
    .join("\n;\n");
  parse(source, scriptOptions);
  const hash = createHash("sha256").update(source).digest("hex").slice(0, 16);
  const bundle = `startup-${hash}.js`;
  fs.writeFileSync(path.join(dir, bundle), source);
  fs.writeFileSync(config, JSON.stringify({ bundle, files }) + "\n");
  prepareOffline(site, (asset, text) =>
    fs.writeFileSync(path.join(site, asset), text),
  );
}

module.exports = { bundlePocketStartup };
