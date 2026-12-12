"use strict";
const path = require("node:path");
const { build: bundle, buildSync, transformSync } = require("esbuild");
const { createHash } = require("node:crypto");
const { minify_sync } = require("terser");
const {
  fileWorkspaceStyles,
  styleSignature,
} = require("./file-workspace-styles.cjs");

function define(id, deps, code) {
  const body = minify_sync(code, {
    ecma: 2022,
    compress: { passes: 2 },
    mangle: true,
    format: { comments: "some" },
  }).code;
  return `WorkTimeApp.ui.fileChunks.define("${id}",${JSON.stringify(deps)},function(require,module,exports){${body}\n});\n`;
}

// Keep just one classic script on the critical path. The first build chose
// shared module boundaries. Rebundle its static imports in memory, exposing
// the same module instances (especially React) to deferred features by ID.
async function bootstrap(entryFile, sources, shared, names) {
  const entry = names.get(entryFile);
  const imports = [`import "./${path.posix.basename(entryFile)}";`];
  const aliases = [];
  for (const file of shared) {
    const key = "m" + aliases.length;
    imports.push(`export * as ${key} from "./${path.posix.basename(file)}";`);
    aliases.push(
      `WorkTimeApp.ui.fileChunks.define("${names.get(file)}",{"0":"${entry}"},function(r,m){m.exports=r(0).${key}});\n`,
    );
  }
  const result = await bundle({
    stdin: { contents: imports.join("\n"), sourcefile: "bootstrap.js" },
    bundle: true,
    format: "cjs",
    charset: "utf8",
    target: "es2022",
    minify: true,
    legalComments: "eof",
    write: false,
    plugins: [
      {
        name: "workspace-static-imports",
        setup(api) {
          api.onResolve({ filter: /^\.\// }, ({ path: file }) => ({
            path: path.posix.basename(file),
            namespace: "initial",
          }));
          api.onLoad(
            { filter: /.*/, namespace: "initial" },
            ({ path: file }) => {
              if (!sources.has(file))
                throw Error("Missing startup module: " + file);
              return { contents: sources.get(file), loader: "js" };
            },
          );
        },
      },
    ],
  });
  return define(entry, {}, result.outputFiles[0].text) + aliases.join("");
}

// file:// blocks ES module fetches. Reuse the classic asset loader.
async function fileWorkspaceBundle(root, write, check) {
  const directory = "assets/js/ui/file-chunks";
  const build = buildSync({
    absWorkingDir: root,
    entryPoints: ["src/file-workspace.ts"],
    outdir: directory,
    bundle: true,
    splitting: true,
    format: "esm",
    charset: "utf8",
    jsx: "automatic",
    target: "es2022",
    minify: true,
    metafile: true,
    legalComments: "eof",
    loader: { ".xlsx": "dataurl" },
    define: {
      "process.env.NODE_ENV": '"production"',
      __WORKTIME_FILE_BUNDLE__: "true",
    },
    write: false,
  });
  const outputs = build.metafile.outputs;
  const names = new Map();
  const identifiers = new Map();
  for (const [file, info] of Object.entries(outputs)) {
    if (!file.endsWith(".js")) continue;
    // Stable resource names; the Pages manifest versions the bytes separately.
    const identity =
      info.entryPoint || Object.keys(info.inputs).sort().join("\n");
    const id = createHash("sha256").update(identity).digest("hex").slice(0, 16);
    if (identifiers.has(id))
      throw Error(
        `Duplicate local module identity ${id}: ${identifiers.get(id)} and ${file}`,
      );
    names.set(file, id);
    identifiers.set(id, file);
  }
  const entryFile = [...names.keys()].find(
    (file) => outputs[file].entryPoint === "src/file-workspace.ts",
  );
  const styles = fileWorkspaceStyles(
    root,
    write,
    build.metafile,
    entryFile,
    directory,
  );
  const entry = names.get(entryFile);
  const initial = new Set(),
    sources = new Map(),
    shared = new Set();
  function visit(file) {
    if (initial.has(file)) return;
    initial.add(file);
    for (const item of outputs[file].imports)
      if (item.kind !== "dynamic-import") visit(item.path);
  }
  visit(entryFile);
  for (const file of build.outputFiles) {
    const relative = path.relative(root, file.path).split(path.sep).join("/");
    if (relative.endsWith(".css")) continue;
    const deps = {},
      info = outputs[relative];
    const rewrittenImports = new Set();
    let source = file.text.replace(
      /\/\*! Bundled license information:[\s\S]*?\*\/\s*$/,
      (license) => license.replace(/[ \t]+$/gm, ""),
    );
    for (const { path: target, kind } of info.imports) {
      const spec = "./" + path.posix.basename(target);
      const id = names.get(target);
      if (!id) throw Error("Missing local module " + target);
      if (kind === "dynamic-import") {
        if (rewrittenImports.has(spec)) continue;
        rewrittenImports.add(spec);
        const token = "import(" + JSON.stringify(spec) + ")";
        if (!source.includes(token))
          throw Error("Unexpected dynamic import in " + relative);
        source = source.replaceAll(
          token,
          "WorkTimeApp.ui.fileChunks.load(" + JSON.stringify(id) + ")",
        );
      } else deps[spec] = id;
      if (!initial.has(relative) && initial.has(target)) shared.add(target);
    }
    if (initial.has(relative)) {
      sources.set(path.posix.basename(relative), source);
      continue;
    }
    const common = transformSync(source, {
      charset: "utf8",
      format: "cjs",
      minify: true,
      target: "es2022",
      legalComments: "eof",
    }).code;
    write(
      directory + "/" + names.get(relative) + ".js",
      define(names.get(relative), deps, common),
    );
  }
  write(
    directory + "/" + entry + ".js",
    await bootstrap(entryFile, sources, shared, names),
  );
  const fs = require("node:fs");
  const outputDirectory = path.join(root, directory);
  const outputId = (file) => (initial.has(file) ? entry : names.get(file));
  const active = new Set(
    [...names.keys()].map((file) => outputId(file) + ".js"),
  );
  for (const file of Object.values(styles.fileStyles).flat())
    active.add(path.posix.basename(file));
  for (const item of fs.readdirSync(outputDirectory, { withFileTypes: true })) {
    const css = item.name.endsWith(".css");
    if (
      !item.isFile() ||
      (!css && !/^[a-f0-9]{16}\.js$/.test(item.name)) ||
      active.has(item.name)
    )
      continue;
    const file = path.join(outputDirectory, item.name);
    const signature = css
      ? styleSignature
      : 'WorkTimeApp.ui.fileChunks.define("' + item.name.slice(0, -3) + '",';
    if (!fs.readFileSync(file, "utf8").startsWith(signature))
      throw Error(
        "Unexpected file in generated module directory: " + item.name,
      );
    if (check) throw Error("Stale generated file module: " + item.name);
    fs.unlinkSync(file);
  }
  write(
    "assets/js/ui/workspace-file.min.js",
    fs
      .readFileSync(
        path.join(root, "assets/js/ui/file-chunk-loader.js"),
        "utf8",
      )
      .replace(/\r\n/g, "\n") +
      "\nWorkTimeApp.ui.fileStyles = " +
      JSON.stringify(styles.fileStyles) +
      ";\n" +
      "WorkTimeApp.ui.loadFileWorkspace = () => WorkTimeApp.ui.fileChunks.load(" +
      JSON.stringify(entry) +
      ");\n",
  );
  return Object.fromEntries(
    [...names].map(([file, id]) => [
      outputs[file].entryPoint || id,
      {
        file: directory + "/" + outputId(file) + ".js",
        css: styles.forEntry(outputs[file].entryPoint),
        imports: outputs[file].imports
          .filter(({ kind }) => kind !== "dynamic-import")
          .map(
            ({ path: dependency }) =>
              outputs[dependency].entryPoint || names.get(dependency),
          ),
      },
    ]),
  );
}
module.exports = { fileWorkspaceBundle };
