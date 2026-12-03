"use strict";
// Extract display text without replacing identifiers, saved names or HTML markup.
const fs = require("node:fs");
const path = require("node:path");
const acorn = require("acorn");
const dir = path.resolve(__dirname, "../../assets/vendor/pocket-companion");
const text = new Set();
function collect(value) {
  for (const part of value.replace(/<[^>]*>/gs, "\n").split("\n")) {
    const line = part.trim().replace(/\s+/g, " ");
    if (
      line.length > 350 ||
      !/[a-z]{2}/i.test(line) ||
      /[{}<>_=\\/#;]|(?:https?:|resources|%px)|[-\w]+\.(js|svg|png|gif|mp3)|\b(?:class|style|function|onclick)\b\s*[:=]|[a-z][A-Z]|^[a-z]+-[a-z-]+$/u.test(
        line,
      )
    )
      continue;
    text.add(line);
  }
}
function visit(node) {
  if (!node || typeof node !== "object") return;
  if (node.type === "Literal" && typeof node.value === "string")
    collect(node.value);
  if (node.type === "TemplateLiteral")
    collect(node.quasis.map((q) => q.value.cooked || "").join("◆"));
  if (node.type === "Property" && node.key.type === "Identifier")
    collect(node.key.name);
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) child.forEach(visit);
    else if (child && typeof child === "object") visit(child);
  }
}
for (const file of JSON.parse(
  fs.readFileSync(path.join(dir, "scripts.json")),
)) {
  if (file.includes("/libs/") || ["language.js", "embedded.js"].includes(file))
    continue;
  const source = fs.readFileSync(path.join(dir, file), "utf8");
  visit(acorn.parse(source, { ecmaVersion: "latest" }));
  if (file.endsWith("StoryGen.js")) {
    const corpus = source.match(/a0:\s*\x60([^\x60]+)/)[1];
    for (const entry of corpus.split("|")) collect(entry.split("=")[0]);
  }
}
collect(fs.readFileSync(path.join(dir, "screen.html"), "utf8"));
process.stdout.write(JSON.stringify([...text].sort(), null, 2));
