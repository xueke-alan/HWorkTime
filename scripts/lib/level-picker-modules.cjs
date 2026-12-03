"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const base = path.resolve(__dirname, "../../src/games/level-picker");
/** Compile the production modules in memory; dependencies may be view doubles. */
function pickerModules(context = {}, replacements = {}) {
  const modules = new Map();
  function load(name) {
    if (modules.has(name)) return modules.get(name);
    const file = path.join(
      base,
      name + (name === "mount" || name === "LevelPicker" ? ".tsx" : ".ts"),
    );
    const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      fileName: file,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const module = { exports: {} };
    const requireModule = (id) => {
      if (Object.hasOwn(replacements, id)) return replacements[id];
      if (id.endsWith(".css")) return {};
      if (id.startsWith("./")) return load(id.slice(2));
      return require(id);
    };
    vm.runInNewContext(
      code,
      { ...context, module, exports: module.exports, require: requireModule },
      { filename: file },
    );
    modules.set(name, module.exports);
    return module.exports;
  }
  return load;
}
module.exports = { pickerModules };
