"use strict";
// Exercise the real form handlers and XLSX package writer without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const acorn = require("acorn");
const JSZip = require("jszip");
const { DOMParser, XMLSerializer } = require(
  require.resolve("@xmldom/xmldom", {
    paths: [require.resolve("epubjs")],
  }),
);
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
function loader(mocks = {}, globals = {}) {
  const loaded = new Map();
  function load(file) {
    if (loaded.has(file)) return loaded.get(file).exports;
    const module = { exports: {} };
    loaded.set(file, module);
    const source = ts.transpileModule(read(file), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText;
    vm.runInNewContext(
      source,
      {
        module,
        exports: module.exports,
        DOMParser,
        XMLSerializer,
        Uint8Array,
        ArrayBuffer,
        Blob,
        Date,
        console,
        setTimeout,
        clearTimeout,
        ...globals,
        require(name) {
          if (Object.hasOwn(mocks, name)) return mocks[name];
          if (!name.startsWith(".")) return require(name);
          const base = path.posix.normalize(
            path.posix.join(path.posix.dirname(file), name),
          );
          return load(
            [base + ".ts", base + ".tsx", base].find((candidate) =>
              fs.existsSync(path.join(root, candidate)),
            ),
          );
        },
      },
      { filename: file },
    );
    return module.exports;
  }
  return load;
}
const S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const P = "http://schemas.openxmlformats.org/package/2006/relationships";
const C = "http://schemas.openxmlformats.org/package/2006/content-types";
const X = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const parse = (xml) => new DOMParser().parseFromString(xml, "application/xml");
const elements = (document, ns, name) =>
  Array.from(document.getElementsByTagNameNS(ns, name));
const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRz8AAAAASUVORK5CYII=",
    "base64",
  ),
);
async function fixture() {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<Types xmlns="${C}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>${[1, 2, 3].map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  zip.file(
    "xl/workbook.xml",
    `<workbook xmlns="${S}" xmlns:r="${R}"><sheets>${[1, 2, 3].map((i) => `<sheet name="Sheet${i}" sheetId="${i}" r:id="rId${i}"/>`).join("")}</sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<Relationships xmlns="${P}">${[1, 2, 3].map((i) => `<Relationship Id="rId${i}" Type="${R}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join("")}<Relationship Id="rId4" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId5" Type="${R}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
  );
  zip.file(
    "xl/styles.xml",
    `<styleSheet xmlns="${S}"><fonts count="1"><font><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1"/></xf></cellXfs></styleSheet>`,
  );
  zip.file(
    "xl/sharedStrings.xml",
    `<sst xmlns="${S}" count="2" uniqueCount="2"><si><r><rPr><b/></rPr><t>{{na</t></r><r><t>me}}</t></r></si><si><t>unmodified</t></si></sst>`,
  );
  const inline = (ref, text) =>
    `<c r="${ref}" s="1" t="inlineStr"><is><t>${text}</t></is></c>`;
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<worksheet xmlns="${S}" xmlns:r="${R}"><sheetFormatPr defaultRowHeight="18"/><cols><col min="1" max="3" width="24" customWidth="1"/></cols><sheetData><row r="1"><c r="A1" s="1" t="s"><v>0</v></c>${inline("B1", "Department: {{department}}")}${inline("C1", "{{officeLocation}}")}</row><row r="2">${inline("A2", "{{overtimePeriod}}")}${inline("B2", "{{averageHours}}")}${inline("C2", "{{overtimeContent}}")}</row><row r="4" ht="60" customHeight="1">${inline("A4", "{{requirementScreenshot}}")}</row><row r="8"><c r="A8"><f>SUM(1,2)</f><v>3</v></c><c r="B8" t="s"><v>1</v></c></row></sheetData><mergeCells count="1"><mergeCell ref="A4:C6"/></mergeCells><pageMargins left="0.5" right="0.5" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><drawing r:id="rId1"/></worksheet>`,
  );
  zip.file(
    "xl/worksheets/_rels/sheet1.xml.rels",
    `<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`,
  );
  zip.file(
    "xl/drawings/drawing1.xml",
    `<xdr:wsDr xmlns:xdr="${X}" xmlns:a="${A}" xmlns:r="${R}"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>9</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="9525" cy="9525"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Existing"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`,
  );
  zip.file(
    "xl/drawings/_rels/drawing1.xml.rels",
    `<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/image" Target="../media/existing.png"/></Relationships>`,
  );
  zip.file("xl/media/existing.png", png);
  zip.file(
    "xl/worksheets/sheet2.xml",
    `<worksheet xmlns="${S}"><sheetData><row r="1">${inline("A1", "{{ name }}")}</row><row r="2">${inline("A2", "{{requirementScreenshot}}")}</row></sheetData><extLst/></worksheet>`,
  );
  zip.file(
    "xl/worksheets/sheet3.xml",
    `<worksheet xmlns="${S}"><sheetData><row r="1">${inline("A1", "Unchanged sheet")}</row></sheetData></worksheet>`,
  );
  return zip;
}
async function excelTests(published) {
  const load = loader();
  const model = load("src/overtime/model.ts");
  const excel = published || load("src/overtime/template.ts");
  const context = {
    date: "2026-11-29",
    workStart: "08:00",
    workEnd: "17:30",
    averageMinutes: 123,
  };
  const fresh = model.initialFields(context, null);
  assert.equal(fresh.averageHours, "2.05");
  assert.equal(fresh.start, "2026-11-29T08:00");
  assert.equal(
    model.initialFields({ ...context, averageMinutes: null }, null)
      .averageHours,
    "",
  );
  assert.equal(
    model.initialFields(
      { ...context, workStart: "22:00", workEnd: "06:00" },
      null,
    ).end,
    "2026-11-30T06:00",
  );
  const fields = {
    ...fresh,
    name: "张三 & <主管>",
    department: "研发",
    officeLocation: "上海",
    overtimeContent: "=SUM(1,2)\n需求截图不可缓存",
  };
  const cached = model.cacheFields(fields);
  assert.equal(Object.keys(cached).length, 6);
  assert(!JSON.stringify(cached).includes("需求截图不可缓存"));
  assert.equal(
    model.initialFields(
      { ...context, date: "2026-12-06" },
      { ...cached, overtimeContent: "leaked", screenshot: "leaked" },
    ).start,
    fields.start,
  );
  assert.equal(
    model.initialFields(context, { ...cached, overtimeContent: "leaked" })
      .overtimeContent,
    "",
  );
  assert.equal(model.validateFields(fields, true), null);
  assert.equal(model.validateFields(fields, false), "required");
  assert.equal(
    model.validateFields({ ...fields, name: " " }, true),
    "required",
  );
  assert.equal(
    model.validateFields({ ...fields, end: fields.start }, true),
    "invalidPeriod",
  );
  assert.equal(
    model.validateFields({ ...fields, start: "2026-02-30T08:00" }, true),
    "invalidPeriod",
  );
  assert.equal(
    model.validateFields({ ...fields, averageHours: "Infinity" }, true),
    "invalidHours",
  );
  assert(!/[<>:"/\\|?*]/.test(model.downloadName(fields)));
  const original = await fixture();
  const bytes = await original.generateAsync({ type: "arraybuffer" });
  await excel.inspectTemplate(bytes);
  const values = model.templateValues(fields);
  const image = { bytes: png, width: 400, height: 200 };
  const output = await excel.fillTemplate(bytes, values, image);
  const result = await JSZip.loadAsync(output, { checkCRC32: true });
  const sheet1 = parse(
    await result.file("xl/worksheets/sheet1.xml").async("string"),
  );
  const cells = elements(sheet1, S, "c");
  const cell = (reference) =>
    cells.find((cell) => cell.getAttribute("r") === reference);
  assert.equal(cell("A1").textContent, fields.name);
  assert.equal(cell("A1").getAttribute("s"), "1");
  assert.equal(
    elements(cell("A1"), S, "b").length,
    1,
    "rich run formatting survives replacement",
  );
  assert.equal(cell("B1").textContent, "Department: 研发");
  assert.equal(cell("C2").textContent, fields.overtimeContent);
  assert.equal(cell("C2").getAttribute("t"), "inlineStr");
  assert.equal(elements(cell("C2"), S, "f").length, 0);
  assert.equal(elements(cell("A8"), S, "f")[0].textContent, "SUM(1,2)");
  assert.equal(cell("B8").getAttribute("t"), "s");
  assert.equal(elements(cell("B8"), S, "v")[0].textContent, "1");
  assert.equal(cell("A4").textContent, "");
  assert.equal(
    elements(sheet1, S, "mergeCell")[0].getAttribute("ref"),
    "A4:C6",
  );
  for (const file of [
    "xl/styles.xml",
    "xl/sharedStrings.xml",
    "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels",
    "xl/worksheets/sheet3.xml",
    "xl/media/existing.png",
  ])
    assert.deepEqual(
      await result.file(file).async("uint8array"),
      await original.file(file).async("uint8array"),
      file + " stays unchanged",
    );
  const drawing = parse(
    await result.file("xl/drawings/drawing1.xml").async("string"),
  );
  assert.deepEqual(
    elements(drawing, X, "cNvPr").map((element) => element.getAttribute("id")),
    ["1", "2"],
  );
  const extent = elements(drawing, X, "ext")[1];
  assert.equal(
    Number(extent.getAttribute("cx")) / Number(extent.getAttribute("cy")),
    2,
  );
  assert(Number(extent.getAttribute("cx")) <= 3 * 173 * 9525);
  const drawingRels = parse(
    await result.file("xl/drawings/_rels/drawing1.xml.rels").async("string"),
  );
  assert.equal(elements(drawingRels, P, "Relationship").length, 2);
  const sheet2 = parse(
    await result.file("xl/worksheets/sheet2.xml").async("string"),
  );
  assert.equal(elements(sheet2, S, "c")[0].textContent, fields.name);
  assert.equal(elements(sheet2, S, "drawing").length, 1);
  assert.equal(
    sheet2.documentElement.lastChild.localName,
    "extLst",
    "new drawing precedes extension list",
  );
  assert(result.file("xl/drawings/overtime1.xml"));
  assert.equal(
    Object.keys(result.files).filter((file) =>
      /^xl\/media\/overtime\d+\.png$/.test(file),
    ).length,
    1,
  );
  const repeated = await JSZip.loadAsync(
    await excel.fillTemplate(bytes, values, image),
  );
  const portrait = await JSZip.loadAsync(
    await excel.fillTemplate(bytes, values, {
      ...image,
      width: 1,
      height: 1000,
    }),
  );
  const portraitDrawing = parse(
    await portrait.file("xl/drawings/drawing1.xml").async("string"),
  );
  const portraitFrom = elements(portraitDrawing, X, "from")[1];
  assert.equal(
    elements(portraitFrom, X, "col")[0].textContent,
    "1",
    "centering a portrait crosses into the next merged column",
  );
  assert(
    Number(elements(portraitFrom, X, "colOff")[0].textContent) < 173 * 9525,
  );
  assert.equal(
    elements(
      parse(await repeated.file("xl/drawings/drawing1.xml").async("string")),
      X,
      "pic",
    ).length,
    2,
    "second download starts with the original template",
  );
  const unsupported = await fixture();
  unsupported.file(
    "xl/worksheets/sheet2.xml",
    (
      await unsupported.file("xl/worksheets/sheet2.xml").async("string")
    ).replace("{{ name }}", "{{unknown}}"),
  );
  await assert.rejects(
    excel.inspectTemplate(
      await unsupported.generateAsync({ type: "arraybuffer" }),
    ),
    (error) => error.code === "unknownPlaceholder",
  );
  const missing = await fixture();
  for (const path of ["xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"])
    missing.file(
      path,
      (await missing.file(path).async("string")).replaceAll(
        "{{requirementScreenshot}}",
        "no screenshot",
      ),
    );
  await assert.rejects(
    excel.inspectTemplate(await missing.generateAsync({ type: "arraybuffer" })),
    (error) => error.code === "missingScreenshot",
  );
  const mixed = await fixture();
  mixed.file(
    "xl/worksheets/sheet2.xml",
    (await mixed.file("xl/worksheets/sheet2.xml").async("string")).replace(
      "{{requirementScreenshot}}",
      "Image: {{requirementScreenshot}}",
    ),
  );
  await assert.rejects(
    excel.inspectTemplate(await mixed.generateAsync({ type: "arraybuffer" })),
    (error) => error.code === "screenshotCell",
  );
  await assert.rejects(
    excel.inspectTemplate(new ArrayBuffer(3)),
    (error) => error.code === "invalidTemplate",
  );
  await assert.rejects(
    excel.fillTemplate(bytes, values, { ...image, width: 0 }),
    (error) => error.code === "invalidImage",
  );
  // Verify every generated relationship resolves to an existing package part.
  for (const file of Object.keys(result.files).filter((name) =>
    name.endsWith(".rels"),
  )) {
    const source = file.replace(/_rels\//, "").replace(/\.rels$/, "");
    const relations = parse(await result.file(file).async("string"));
    for (const relation of elements(relations, P, "Relationship")) {
      const target = relation.getAttribute("Target");
      const resolved = target.startsWith("/")
        ? target.slice(1)
        : path.posix.normalize(
            path.posix.join(path.posix.dirname(source), target),
          );
      assert(result.file(resolved), file + " resolves " + target);
    }
  }
}

function calendarApplicationVisibilityTests() {
  const source = read("assets/js/ui/calendar.js");
  const expressions = new Map();
  let uses = 0;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "VariableDeclarator" &&
      ["showPlannedHours", "showOvertimeApplication"].includes(node.id.name)
    )
      expressions.set(
        node.id.name,
        source.slice(node.init.start, node.init.end),
      );
    if (
      node.type === "ConditionalExpression" &&
      node.test.name === "showOvertimeApplication"
    )
      uses++;
    for (const value of Object.values(node))
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
  }
  visit(acorn.parse(source, { ecmaVersion: "latest" }));
  assert.equal(expressions.size, 2);
  assert.equal(
    uses,
    2,
    "Button and weather class share the visibility condition",
  );
  const app = {
    domain: { calendar: { calendarInfo: () => ({ work: false }) } },
  };
  for (const file of ["time", "records"])
    vm.runInNewContext(read(`assets/js/domain/${file}.js`), {
      WorkTimeApp: app,
    });
  const settings = { configured: true, standardMinutes: 480, breaks: [] };
  const visible = (day, overrides = {}) => {
    const r = app.domain.records.effectiveRecord(day, true);
    const calc = app.domain.records.calculate(
      "2026-11-29",
      day,
      settings,
      true,
    );
    return vm.runInNewContext(
      `const showPlannedHours = ${expressions.get("showPlannedHours")}; ${expressions.get("showOvertimeApplication")}`,
      {
        planned: true,
        info: { work: false },
        r,
        calc,
        batchMode: false,
        ...overrides,
      },
    );
  };
  assert.equal(visible({}), true, "Empty planned overtime retains its button");
  assert.equal(
    visible({ oa: { status: "pending", start: "", end: "" } }),
    true,
  );
  for (const type of ["oa", "actual", "estimate", "draft"]) {
    for (const record of [
      { start: "08:00", end: "" },
      { start: "", end: "17:30" },
      { start: "08:00", end: "17:30" },
      { start: "08:00", end: "08:00" },
    ])
      assert.equal(
        visible({ [type]: record }),
        false,
        `${type}: ${JSON.stringify(record)}`,
      );
  }
  assert.equal(visible({ actual: { effectiveMinutes: 0 } }), false);
  assert.equal(visible({ actual: { effectiveMinutes: 120 } }), false);
  assert.equal(visible({}, { batchMode: true }), false);
  assert.equal(visible({}, { planned: false }), false);
  assert.equal(visible({}, { info: { work: true } }), false);
  console.log(
    "Application button hides for partial, complete and duration-only records.",
  );
}

function navigationTests() {
  const source = read("assets/js/controllers/navigation.js");
  const ast = acorn.parse(source, { ecmaVersion: "latest" });
  let handler;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "CallExpression" &&
      node.callee.property?.name === "handler" &&
      node.arguments[0]?.arguments?.[0]?.value === "calendar" &&
      node.arguments[1]?.value === "onclick"
    )
      handler = node.arguments[2];
    for (const value of Object.values(node))
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
  }
  visit(ast);
  assert(handler);
  const calls = [];
  const model = {
    today: "2026-11-28",
    selected: "2026-11-28",
    state: { days: { "2026-11-29": { plannedOvertime: true } } },
    batchMode: false,
  };
  const click = vm.runInNewContext(
    "(" + source.slice(handler.start, handler.end) + ")",
    {
      resettingBatch: false,
      changeSidebar: (_, commit) => commit(),
      model,
      C: {
        calendarInfo: () => ({ work: false }),
        scheduleForDate: () => ({ workStart: "08:00", workEnd: "17:30" }),
      },
      actions: {
        requestSettingsExit(continuation) {
          continuation();
        },
        renderCalendar() {
          calls.push("calendar");
        },
        renderEditor() {
          calls.push("editor");
        },
      },
      WorkTimeApp: {
        ui: {
          overtimeApplication: {
            open: (context) => calls.push(JSON.parse(JSON.stringify(context))),
          },
        },
      },
    },
  );
  const button = {
    dataset: { overtimeApplication: "2026-11-29", averageMinutes: "120" },
  };
  const event = {
    target: {
      closest: (selector) =>
        selector === "[data-overtime-application]"
          ? button
          : assert.fail("Application clicks must not fall through"),
    },
    preventDefault() {},
  };
  return click(event).then(async () => {
    assert.equal(model.selected, "2026-11-29");
    assert.deepEqual(calls, [
      "calendar",
      "editor",
      {
        date: "2026-11-29",
        workStart: "08:00",
        workEnd: "17:30",
        averageMinutes: 120,
      },
    ]);
    calls.length = 0;
    model.batchMode = true;
    await click(event);
    assert.equal(calls.length, 0);
    model.batchMode = false;
    model.state.days["2026-11-29"].plannedOvertime = false;
    await click(event);
    assert.equal(calls.length, 0);
  });
}

async function formTests() {
  // A hook harness invokes the shipped React form's handlers. Layout is not simulated.
  let hooks = [],
    cursor = 0,
    tree = null,
    pending = [],
    alive = true;
  const local = new Map(),
    savedTemplates = [],
    downloads = [],
    exports = [],
    revoked = [];
  let failStorage = false,
    failExport = false,
    storedTemplate = null;
  let deferredExport = false,
    finishExport;
  let context = {
    date: "2026-11-29",
    workStart: "08:00",
    workEnd: "17:30",
    averageMinutes: 120,
    session: 1,
  };
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!hooks[index])
        hooks[index] = {
          value: typeof initial === "function" ? initial() : initial,
        };
      const hook = hooks[index];
      return [
        hook.value,
        (value) => {
          hook.value = typeof value === "function" ? value(hook.value) : value;
        },
      ];
    },
    useRef(value) {
      const index = cursor++;
      return (hooks[index] ||= { current: value });
    },
    useEffect(effect, dependencies) {
      const index = cursor++;
      const hook = hooks[index];
      if (
        !hook ||
        dependencies.some((value, i) => !Object.is(value, hook.dependencies[i]))
      ) {
        const next = { dependencies, cleanup: null };
        hooks[index] = next;
        pending.push(() => {
          hook?.cleanup?.();
          next.cleanup = effect();
        });
      }
    },
  };
  const Input = () => {};
  Input.TextArea = "textarea";
  const screenshot = { bytes: png, width: 1, height: 1 };
  const load = loader(
    {
      react,
      "antd/es/button": "button",
      "antd/es/input": Input,
      "../ApplicationTheme": { useLanguage() {} },
      "../workspace/SidebarLayout": { SidebarHeader: "header" },
      "./state": {
        useApplication: () => ({ context }),
        overtimeApplication: {
          close() {
            context = null;
          },
        },
      },
      "./storage": {
        async templateStorage(value) {
          if (failStorage) throw Error("storage");
          if (value) {
            savedTemplates.push(value);
            storedTemplate = value;
          }
          return storedTemplate;
        },
      },
      "./template": {
        async inspectTemplate(bytes) {
          if (bytes.byteLength < 2) throw Error("invalidTemplate");
        },
        async fillTemplate(bytes, values, image) {
          if (failExport) throw Error("failed");
          exports.push({ bytes, values, image });
          if (deferredExport)
            return new Promise((resolve) => {
              finishExport = () => resolve(png);
            });
          return png;
        },
      },
      "./image": {
        pastedImage: (data) => data.file,
        async readScreenshot(file) {
          if (file.invalid) throw Error("invalidImage");
          return screenshot;
        },
      },
    },
    {
      WorkTimeApp: { i18n: { t: (key) => key } },
      localStorage: {
        getItem: (key) => local.get(key) || null,
        setItem(key, value) {
          if (failStorage) throw Error("storage");
          local.set(key, value);
        },
      },
      URL: {
        createObjectURL: () => "blob:result",
        revokeObjectURL: (url) => revoked.push(url),
      },
      document: {
        body: { append() {} },
        createElement: () => ({
          click() {
            downloads.push(this.download);
          },
          remove() {},
        }),
        querySelector: () => null,
      },
    },
  );
  const Component = load("src/overtime/Application.tsx").default;
  function render() {
    cursor = 0;
    const child = Component();
    tree = child ? child.type(child.props) : null;
    const effects = pending;
    pending = [];
    effects.forEach((effect) => effect());
  }
  async function settle() {
    await new Promise(setImmediate);
    render();
    await new Promise(setImmediate);
    render();
  }
  function unmount() {
    for (const hook of hooks) hook?.cleanup?.();
    hooks = [];
    pending = [];
    tree = null;
    alive = false;
  }
  function nodes() {
    const found = [];
    function visit(element) {
      if (!element || typeof element !== "object") return;
      if (Array.isArray(element)) return element.forEach(visit);
      if (!element.props) return;
      found.push(element);
      visit(element.props.children);
    }
    visit(tree);
    return found;
  }
  const node = (id) => nodes().find((element) => element.props.id === id);
  const byClass = (name) =>
    nodes().find((element) => element.props.className === name);
  const change = (id, value) => {
    node("overtime-" + id).props.onChange({ target: { value } });
    render();
  };
  const submit = () =>
    nodes()
      .find((element) => element.type === "form")
      .props.onSubmit({ preventDefault() {} });
  const fileChange = (accept, file) =>
    nodes()
      .find((element) => element.props.accept === accept)
      .props.onChange({ target: { files: [file], value: "selected" } });
  const templateFile = {
    name: "申请模板.xlsx",
    size: 10,
    async arrayBuffer() {
      return new ArrayBuffer(2);
    },
  };
  render();
  await settle();
  assert.deepEqual(
    nodes()
      .filter(
        (element) =>
          element.props.id?.startsWith("overtime-") && "value" in element.props,
      )
      .map((element) => element.props.id),
    [
      "overtime-name",
      "overtime-department",
      "overtime-officeLocation",
      "overtime-start",
      "overtime-end",
      "overtime-overtimeContent",
      "overtime-averageHours",
    ],
  );
  assert(
    nodes()
      .filter((element) => "value" in element.props)
      .every((element) => element.props.required),
  );
  assert.equal(node("overtime-start").props.value, "2026-11-29T08:00");
  change("name", "张三");
  change("department", "研发");
  change("officeLocation", "上海");
  change("overtimeContent", "private requirement");
  assert(![...local.values()].join("").includes("private requirement"));
  await submit();
  render();
  assert.equal(
    nodes().find((element) => element.props.role === "alert").props.children,
    "overtime.required",
  );
  let prevented = false;
  byClass("overtime-screenshot").props.onPaste({
    clipboardData: { file: {} },
    preventDefault() {
      prevented = true;
    },
  });
  await settle();
  assert(prevented);
  assert(nodes().some((element) => element.type === "img"));
  await submit();
  render();
  assert.equal(
    nodes().find((element) => element.props.role === "alert").props.children,
    "overtime.templateRequired",
  );
  fileChange(".xlsx", templateFile);
  await settle();
  assert.equal(
    byClass("overtime-template-name").props.children,
    templateFile.name,
  );
  assert.deepEqual(Object.keys(savedTemplates[0]).sort(), ["bytes", "name"]);
  fileChange(".xlsx", {
    ...templateFile,
    name: "broken.xlsx",
    async arrayBuffer() {
      return new ArrayBuffer(1);
    },
  });
  await settle();
  assert.equal(
    byClass("overtime-template-name").props.children,
    templateFile.name,
    "invalid template keeps prior bytes",
  );
  change("end", "2026-11-28T17:30");
  await submit();
  render();
  assert.equal(
    nodes().find((element) => element.props.role === "alert").props.children,
    "overtime.invalidPeriod",
  );
  change("end", "2026-11-30T01:00");
  failExport = true;
  await submit();
  render();
  assert.equal(
    nodes().find((element) => element.props.role === "alert").props.children,
    "overtime.exportFailed",
  );
  assert.equal(
    node("overtime-overtimeContent").props.value,
    "private requirement",
  );
  failExport = false;
  await submit();
  render();
  assert.equal(downloads.length, 1);
  assert.equal(
    exports[0].values.overtimePeriod,
    "2026-11-29 08:00 – 2026-11-30 01:00",
  );
  assert.equal(exports[0].image, screenshot);
  const remove = byClass("overtime-image-actions").props.children[1];
  remove.props.onClick();
  render();
  assert(!nodes().some((element) => element.type === "img"));
  assert(revoked.includes("blob:result"), "removing an image releases its URL");
  fileChange("image/png,image/jpeg,image/webp", {});
  await settle();
  const returning = nodes().find(
    (element) => element.props.className === "overtime-back",
  );
  returning.props.onClick();
  unmount();
  context = {
    date: "2026-12-06",
    workStart: "09:00",
    workEnd: "18:00",
    averageMinutes: 180,
    session: 2,
  };
  alive = true;
  render();
  await settle();
  assert.equal(
    node("overtime-start").props.value,
    "2026-11-29T08:00",
    "cache wins over the newly selected date",
  );
  assert.equal(node("overtime-overtimeContent").props.value, "");
  assert(!nodes().some((element) => element.type === "img"));
  assert.equal(
    byClass("overtime-template-name").props.children,
    templateFile.name,
  );
  failStorage = true;
  change("department", "财务");
  assert(
    nodes().some(
      (element) => element.props.children === "overtime.storageWarning",
    ),
  );
  assert.equal(
    node("overtime-department").props.value,
    "财务",
    "storage errors do not block typing",
  );
  // A template read finishing after exit must not create a new page or download.
  fileChange(".xlsx", templateFile);
  unmount();
  await new Promise(setImmediate);
  assert.equal(downloads.length, 1);
  assert.equal(alive, false);
  failStorage = false;
  alive = true;
  context = { ...context, session: 3 };
  render();
  await settle();
  change("overtimeContent", "new private request");
  fileChange("image/png,image/jpeg,image/webp", {});
  await settle();
  deferredExport = true;
  const exporting = submit();
  await new Promise(setImmediate);
  assert.equal(typeof finishExport, "function");
  unmount();
  finishExport();
  await exporting;
  assert.equal(
    downloads.length,
    1,
    "an export completing after exit never starts a download",
  );
}

async function storageTests() {
  let stored = null,
    mode = "normal",
    closes = 0;
  const writes = [];
  const storage = loader(
    {},
    {
      indexedDB: {
        open(name, version) {
          assert.equal(name, "worktime-overtime-template");
          assert.equal(version, 1);
          const request = {};
          const db = {
            createObjectStore(name) {
              assert.equal(name, "template");
            },
            close() {
              closes++;
            },
            transaction(name, access) {
              assert.equal(name, "template");
              if (mode === "throw") throw Error("transaction failed");
              const transaction = {
                error: Error("aborted"),
                objectStore() {
                  return {
                    get(key) {
                      assert.equal(key, "current");
                      assert.equal(access, "readonly");
                      return { result: stored };
                    },
                    put(value, key) {
                      assert.equal(key, "current");
                      assert.equal(access, "readwrite");
                      writes.push(value);
                      stored = value;
                      return {};
                    },
                  };
                },
              };
              setImmediate(() => {
                if (mode === "abort") transaction.onabort();
                else transaction.oncomplete();
              });
              return transaction;
            },
          };
          setImmediate(() => {
            request.result = db;
            if (mode === "blocked") request.onblocked();
            request.onupgradeneeded();
            request.onsuccess();
          });
          return request;
        },
      },
    },
  )("src/overtime/storage.ts");
  assert.equal(await storage.templateStorage(), null);
  const template = { name: "template.xlsx", bytes: new ArrayBuffer(5) };
  await storage.templateStorage(template);
  assert.equal(await storage.templateStorage(), template);
  assert.deepEqual(Object.keys(writes[0]).sort(), ["bytes", "name"]);
  mode = "abort";
  await assert.rejects(storage.templateStorage());
  mode = "throw";
  await assert.rejects(storage.templateStorage());
  mode = "blocked";
  await assert.rejects(storage.templateStorage());
  assert.equal(
    closes,
    6,
    "connections close on success, failure and a blocked late open",
  );
}

async function imageAndStateTests() {
  const classes = new Set();
  const state = loader(
    {},
    {
      WorkTimeApp: { ui: {} },
      document: {
        querySelector: () => ({
          classList: {
            add: (name) => classes.add(name),
            remove: (name) => classes.delete(name),
          },
        }),
      },
    },
  )("src/overtime/state.ts").overtimeApplication;
  state.open({ date: "2026-11-29" });
  assert(classes.has("is-overtime-application-open"));
  state.reconcile("2026-11-29");
  assert(classes.has("is-overtime-application-open"));
  state.reconcile("2026-12-06");
  assert(!classes.has("is-overtime-application-open"));
  state.open({ date: "2026-11-29" });
  state.close();
  assert(!classes.has("is-overtime-application-open"));
  const revoked = [];
  const image = loader(
    {},
    {
      URL: {
        createObjectURL: () => "blob:source",
        revokeObjectURL: (url) => revoked.push(url),
      },
      Image: class {
        naturalWidth = 100;
        naturalHeight = 50;
        async decode() {}
      },
      document: {
        createElement: () => ({
          getContext: () => ({ drawImage() {} }),
          toBlob(callback, type) {
            assert.equal(type, "image/png");
            callback(new Blob([png], { type }));
          },
        }),
      },
    },
  )("src/overtime/image.ts");
  const file = { type: "image/webp", size: 10 };
  assert.equal(
    image.pastedImage({
      items: [
        { kind: "string", type: "text/plain" },
        { kind: "file", type: "image/webp", getAsFile: () => file },
      ],
    }),
    file,
  );
  assert.equal(
    image.pastedImage({ items: [{ kind: "string", type: "text/plain" }] }),
    null,
  );
  const screenshot = await image.readScreenshot(file);
  assert.equal(screenshot.width, 100);
  assert.deepEqual(screenshot.bytes, png);
  assert.deepEqual(revoked, ["blob:source"]);
  await assert.rejects(
    image.readScreenshot({ type: "image/svg+xml", size: 10 }),
  );
  await assert.rejects(
    image.readScreenshot({ type: "image/png", size: 21 * 1024 * 1024 }),
  );
}

async function publishedTests() {
  const site = path.join(root, "_site");
  const manifest = JSON.parse(
    fs.readFileSync(path.join(site, "workspace/.vite/manifest.json"), "utf8"),
  );
  const chunk = manifest["src/overtime/template.ts"];
  assert(chunk?.isDynamicEntry, "Excel support remains a deferred module");
  assert(fs.existsSync(path.join(site, "workspace", chunk.file)));
  const html = fs.readFileSync(path.join(site, "index.html"), "utf8");
  assert(
    html.includes('id="icon-edit"'),
    "published page includes the edit sprite",
  );
  const code = Object.values(manifest)
    .filter((entry) => entry.file.endsWith(".js"))
    .map((entry) =>
      fs.readFileSync(path.join(site, "workspace", entry.file), "utf8"),
    )
    .join("\n");
  assert(code.includes("overtimeApplicationTitle"));
  assert(code.includes("worktime.overtimeApplication.v1"));
  const shell = { self: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(site, "offline-shell.js"), "utf8"),
    shell,
  );
  assert(
    shell.self.WORKTIME_SHELL.assets.includes("workspace/" + chunk.file),
    "offline cache includes the export module",
  );
  assert(
    shell.self.WORKTIME_SHELL.cache.includes(
      require(path.join(root, "package.json")).version,
    ),
  );
  const records = new Map();
  const context = vm.createContext({
    WorkTimeApp: {
      ui: {
        fileChunks: {
          define(id, dependencies, factory) {
            records.set(id, { dependencies, factory });
          },
        },
      },
    },
    DOMParser,
    XMLSerializer,
    ArrayBuffer,
    Uint8Array,
    Blob,
    TextDecoder,
    TextEncoder,
    setTimeout,
    clearTimeout,
    console,
  });
  vm.runInContext("self = globalThis", context);
  const directory = path.join(site, "assets/js/ui/file-chunks");
  for (const file of fs
    .readdirSync(directory)
    .filter((name) => name.endsWith(".js")))
    vm.runInContext(
      fs.readFileSync(path.join(directory, file), "utf8"),
      context,
      { filename: file },
    );
  function execute(id) {
    const record = records.get(id);
    assert(record, "published dependency " + id);
    if (!record.exports) {
      const module = { exports: {} };
      record.exports = module.exports;
      record.factory(
        (name) => execute(record.dependencies[name]),
        module,
        module.exports,
      );
      record.exports = module.exports;
    }
    return record.exports;
  }
  const id = require("node:crypto")
    .createHash("sha256")
    .update("src/overtime/template.ts")
    .digest("hex")
    .slice(0, 16);
  const excel = execute(id);
  assert.equal(typeof excel.fillTemplate, "function");
  await excelTests(excel);
  console.log(
    "Published form, edit sprite, lazy/offline Excel module and generated file-compatible export verified.",
  );
}

function calendarButtonFeedbackTests() {
  const waves = [],
    insetWaves = [];
  class Element {
    constructor(kind, disabled = false) {
      this.kind = kind;
      this.disabled = disabled;
    }
    closest(selector) {
      if (this.disabled) return null;
      return selector.includes(this.kind) ? this : null;
    }
  }
  const grid = loader(
    {
      react: { createElement() {} },
      "react-dom": { flushSync: (callback) => callback() },
      "../controller-state": {
        controllerState: (state) => ({ useSnapshot: () => state }),
      },
      "../inset-wave": {
        playInsetWave: (...args) => insetWaves.push(args),
      },
      "antd/es/_util/wave/WaveEffect": (...args) => waves.push(args),
      "antd/es/_util/wave/style": () => "wave-style",
      "antd/es/theme/useToken": () => [
        null,
        {},
        "theme",
        {},
        { key: "calendar-theme" },
      ],
    },
    { Element },
  )("src/workspace/CalendarGrid.tsx").default();
  const application = new Element("overtime-application-trigger");
  assert(grid.props.className.split(" ").includes("calendar-theme"));
  const click = {
    target: application,
    detail: 1,
    nativeEvent: { type: "click" },
  };
  grid.props.onClickCapture(click);
  assert.equal(waves.length, 1, "Pointer click triggers one default wave");
  assert.equal(waves[0][0], application);
  assert.equal(waves[0][1].event, click.nativeEvent);
  assert.equal(waves[0][1].colorSource, "color");
  grid.props.onClickCapture({ ...click, detail: 0 });
  assert.equal(waves.length, 2, "Keyboard activation has feedback");
  grid.props.onClickCapture({
    ...click,
    target: new Element("overtime-application-trigger", true),
  });
  assert.equal(waves.length, 2, "Disabled buttons do not trigger waves");
  grid.props.onClickCapture({
    target: new Element("day-select"),
    detail: 1,
    nativeEvent: {},
  });
  assert.equal(insetWaves.length, 1, "Date selection retains its inset wave");
}

function calendarWaveThemeTests() {
  // Use real Ant v6 hooks and generated CSS: a callback-only mock cannot detect
  // missing CSS-variable inheritance, which makes the wave fade instantly.
  const React = require("react");
  const { renderToString } = require("react-dom/server");
  const ConfigProvider = require("antd/lib/config-provider").default;
  const { createCache, extractStyle, StyleProvider } = require(
    require.resolve("@ant-design/cssinjs", {
      paths: [require.resolve("antd")],
    }),
  );
  const CalendarGrid = loader({
    "../controller-state": {
      controllerState: (state) => ({ useSnapshot: () => state }),
    },
    "antd/es/_util/wave/WaveEffect": require("antd/lib/_util/wave/WaveEffect"),
    "antd/es/_util/wave/style": require("antd/lib/_util/wave/style"),
    "antd/es/theme/useToken": require("antd/lib/theme/useToken"),
  })("src/workspace/CalendarGrid.tsx").default;
  for (const dark of [false, true]) {
    const cache = createCache();
    const theme = require("antd/lib/theme").default;
    const scope = dark ? "calendar-wave-dark" : "calendar-wave-light";
    const html = renderToString(
      React.createElement(
        StyleProvider,
        { cache },
        React.createElement(
          ConfigProvider,
          {
            theme: {
              algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
              cssVar: { key: scope },
            },
          },
          React.createElement(CalendarGrid),
        ),
      ),
    );
    const classes = /class="([^"]+)"/.exec(html)[1].split(" ");
    assert(
      classes.includes(scope),
      "Calendar must inherit the theme variables",
    );
    const css = require("postcss").parse(extractStyle(cache, { plain: true }));
    let easing, transition, initialOpacity, activeOpacity;
    css.walkRules((rule) => {
      rule.walkDecls((decl) => {
        if (
          rule.selector === "." + scope &&
          decl.prop === "--ant-motion-ease-out-circ"
        )
          easing = decl.value;
        if (
          rule.selector.endsWith(".ant-wave.wave-motion-appear") &&
          decl.prop === "transition"
        )
          transition = decl.value;
        if (rule.selector.endsWith(".ant-wave") && decl.prop === "opacity")
          initialOpacity = decl.value;
        if (
          rule.selector.endsWith(".ant-wave.wave-motion-appear-active") &&
          decl.prop === "opacity"
        )
          activeOpacity = decl.value;
      });
    });
    assert(easing, "Theme scope provides the actual wave easing variable");
    assert(transition.includes("var(--ant-motion-ease-out-circ)"));
    assert(transition.includes("box-shadow 0.4s"));
    assert(transition.includes("opacity 2s"));
    assert.equal(initialOpacity, "0.2");
    assert.equal(activeOpacity, "0");
  }
  console.log(
    "Default wave theme scope and real transition CSS verified in light/dark themes.",
  );
}

(async () => {
  if (process.argv.includes("--published")) return publishedTests();
  calendarApplicationVisibilityTests();
  calendarButtonFeedbackTests();
  calendarWaveThemeTests();
  await excelTests();
  await navigationTests();
  await formTests();
  await storageTests();
  await imageAndStateTests();
  console.log(
    "Overtime fields, privacy, navigation, clipboard images and XLSX template preservation verified without a browser.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
