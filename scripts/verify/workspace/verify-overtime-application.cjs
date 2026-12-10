"use strict";
const { readWorkspaceCss } = require("../../lib/vite-entry-css.cjs");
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
const defaultTemplateName = "延长服务工时申请表.xlsx";
const defaultWorkbook = fs.readFileSync(
  path.join(root, "src/overtime", defaultTemplateName),
);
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
    `<worksheet xmlns="${S}" xmlns:r="${R}"><sheetFormatPr defaultRowHeight="18"/><cols><col min="1" max="3" width="24" customWidth="1"/></cols><sheetData><row r="1"><c r="A1" s="1" t="s"><v>0</v></c>${inline("B1", "Department: {{department}}")}${inline("C1", "{{officeLocation}}")}</row><row r="2">${inline("A2", "{{overtimePeriod}}")}${inline("B2", "{{averageHours}}")}${inline("C2", "{{overtimeContent}}")}</row><row r="3">${["projectGroup", "employeeId", "overtimeDate", "expectedHours", "projectName", "overtimeDays"].map((key, index) => inline("ABCDEF"[index] + "3", `{{${key}}}`)).join("")}</row><row r="4" ht="60" customHeight="1">${inline("A4", "{{requirementScreenshot}}")}</row><row r="8"><c r="A8"><f>SUM(1,2)</f><v>3</v></c><c r="B8" t="s"><v>1</v></c></row></sheetData><mergeCells count="1"><mergeCell ref="A4:C6"/></mergeCells><pageMargins left="0.5" right="0.5" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><drawing r:id="rId1"/></worksheet>`,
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
    `<worksheet xmlns="${S}"><sheetData><row r="1">${inline("A1", "{{ name }}")}</row><row r="2" ht="7.5" customHeight="1">${inline("A2", "{{requirementScreenshot}}")}</row></sheetData><extLst/></worksheet>`,
  );
  zip.file(
    "xl/worksheets/sheet3.xml",
    `<worksheet xmlns="${S}"><sheetData><row r="1">${inline("A1", "Unchanged sheet")}</row></sheetData></worksheet>`,
  );
  return zip;
}
function applicationContext(overrides = {}, date = "2026-11-29") {
  const { duration } = applicationDomain();
  const defaults = {
    workStart: "08:00",
    workEnd: "17:30",
    overtimeDays: 3,
    averageMinutes: 123,
    averageSourceDate: "2026-11-26",
    ...overrides,
  };
  return {
    date,
    defaults,
    duration: (_, start, end, nextDay) =>
      duration({ start, end, nextDay }, { breaks: [] }),
  };
}

async function excelTests(published) {
  const load = loader();
  const model = load("src/overtime/model.ts");
  const excel = published || load("src/overtime/template.ts");
  const context = applicationContext();
  const fresh = model.initialFields(context, null);
  assert.equal(fresh.averageHours, "2.05");
  assert.equal(fresh.overtimeDate, context.date);
  assert.equal(fresh.start, "08:00");
  assert.equal(model.expectedHours(context, fresh), "9.50");
  assert.equal(
    model.initialFields(applicationContext({ averageMinutes: null }), null)
      .averageHours,
    "",
  );
  const overnight = model.initialFields(
    applicationContext({ workStart: "22:00", workEnd: "06:00" }),
    null,
  );
  assert(model.endsNextDay(overnight));
  assert.equal(model.expectedHours(context, overnight), "8.00");
  const overnightValues = model.templateValues(overnight, "8.00");
  assert.equal(overnightValues.expectedHours, "8h");
  assert.equal(overnightValues.overtimePeriod, "22:00-06:00");
  const fields = {
    ...fresh,
    name: "张三 & <主管>",
    projectGroup: "研发",
    employeeId: "00712",
    officeLocation: "上海",
    overtimeContent: "=SUM(1,2)\n需求截图不可缓存",
    projectName: "PDU-01",
  };
  const builtInBytes = Uint8Array.from(defaultWorkbook).buffer;
  await excel.inspectTemplate(builtInBytes);
  const builtInResult = await JSZip.loadAsync(
    await excel.fillTemplate(
      builtInBytes,
      model.templateValues(fields, "9.50"),
      {
        bytes: png,
        width: 1,
        height: 1,
      },
    ),
  );
  const builtInSheet = parse(
    await builtInResult.file("xl/worksheets/sheet1.xml").async("string"),
  );
  assert.deepEqual(
    elements(builtInSheet, S, "c")
      .filter((cell) => /^[A-L]2$/.test(cell.getAttribute("r")))
      .map((cell) => cell.textContent),
    [
      "研发",
      fields.name,
      "00712",
      "2026/11/29",
      "上海",
      "08:00-17:30",
      "9.5h",
      fields.overtimeContent,
      "PDU-01",
      "3",
      "2.05",
      "",
    ],
  );
  const builtInDrawing = parse(
    await builtInResult.file("xl/drawings/overtime1.xml").async("string"),
  );
  assert.equal(elements(builtInDrawing, X, "col")[0].textContent, "11");
  assert.equal(elements(builtInDrawing, X, "row")[0].textContent, "1");
  assert.deepEqual(
    await builtInResult.file("xl/media/overtime1.png").async("nodebuffer"),
    Buffer.from(png),
  );
  const cached = model.cacheFields(fields);
  assert.deepEqual(JSON.parse(JSON.stringify(cached)), {
    projectGroup: "研发",
    projectName: "PDU-01",
    name: fields.name,
    employeeId: "00712",
    officeLocation: "上海",
  });
  assert(!JSON.stringify(cached).includes("需求截图不可缓存"));
  const migrated = model.initialFields(
    applicationContext({ averageMinutes: 180 }, "2026-12-06"),
    {
      department: "旧项目组",
      start: "2026-11-29T02:00",
      averageHours: "12",
      overtimeContent: "leaked",
      screenshot: "leaked",
    },
  );
  assert.equal(migrated.projectGroup, "旧项目组");
  assert.equal(migrated.overtimeDate, "2026-12-06");
  assert.equal(migrated.start, "08:00");
  assert.equal(migrated.averageHours, "3.00");
  assert.equal(migrated.overtimeContent, "");
  assert.equal(migrated.projectName, "");
  assert.equal(model.validateFields(fields, true), null);
  assert.equal(
    model.validateFields(fields, false).field,
    "requirementScreenshot",
  );
  assert.equal(
    model.validateFields({ ...fields, name: " " }, true).field,
    "name",
  );
  assert.equal(
    model.validateFields({ ...fields, end: "", name: " " }, false).field,
    "end",
  );
  assert.equal(
    model.validateFields({ ...fields, end: fields.start }, true),
    "invalidPeriod",
  );
  assert.equal(
    model.validateFields({ ...fields, overtimeDate: "2026-02-30" }, true),
    "invalidPeriod",
  );
  assert.equal(
    model.validateFields({ ...fields, averageHours: "Infinity" }, true),
    "invalidHours",
  );
  assert.equal(
    model.downloadName("申请模板.v2.XLSX", fields),
    "申请模板.v2-张三 & _主管_-20261129.xlsx",
  );
  const original = await fixture();
  const bytes = await original.generateAsync({ type: "arraybuffer" });
  await excel.inspectTemplate(bytes);
  const values = model.templateValues(
    fields,
    model.expectedHours(context, fields),
  );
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
  assert.equal(cell("A2").textContent, "08:00-17:30");
  assert.equal(cell("B2").textContent, "2.05");
  assert.deepEqual(
    Array.from("ABCDEF", (column) => cell(column + "3").textContent),
    ["研发", "00712", "2026/11/29", "9.5h", "PDU-01", "3"],
  );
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
  const mergedHeight = (60 + 18 + 18) * 12700;
  const mergedInset = 2 * 9525;
  const screenshotHeight = mergedHeight - 2 * mergedInset;
  assert.equal(elements(drawing, X, "row")[1].textContent, "3");
  assert.equal(
    Number(elements(drawing, X, "rowOff")[1].textContent),
    mergedInset,
  );
  assert.equal(Number(extent.getAttribute("cy")), screenshotHeight);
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
  const shortDrawing = parse(
    await result.file("xl/drawings/overtime1.xml").async("string"),
  );
  const shortInset = Number(elements(shortDrawing, X, "rowOff")[0].textContent);
  const shortExtent = elements(shortDrawing, X, "ext")[0];
  assert.equal(elements(shortDrawing, X, "row")[0].textContent, "1");
  assert.equal(shortInset, 9525);
  assert.equal(
    Number(shortExtent.getAttribute("cy")) + 2 * shortInset,
    7.5 * 12700,
  );
  assert.equal(
    Object.keys(result.files).filter((file) =>
      /^xl\/media\/overtime\d+\.png$/.test(file),
    ).length,
    1,
  );
  const repeated = await JSZip.loadAsync(
    await excel.fillTemplate(bytes, values, { ...image, width: 1000 }),
  );
  const wideDrawing = parse(
    await repeated.file("xl/drawings/drawing1.xml").async("string"),
  );
  const wideExtent = elements(wideDrawing, X, "ext")[1];
  assert.equal(Number(wideExtent.getAttribute("cy")), screenshotHeight);
  assert.equal(Number(wideExtent.getAttribute("cx")), 5 * screenshotHeight);
  assert.equal(elements(wideDrawing, X, "colOff")[1].textContent, "0");
  assert.equal(
    Number(elements(wideDrawing, X, "rowOff")[1].textContent),
    mergedInset,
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
    elements(wideDrawing, X, "pic").length,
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
    (error) =>
      error.code === "unknownPlaceholder" &&
      error.detail === "unknown" &&
      error.location === "Sheet2!A1",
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
    (error) =>
      error.code === "screenshotCell" && error.location === "Sheet2!A2",
  );
  await assert.rejects(
    excel.inspectTemplate(new ArrayBuffer(3)),
    (error) => error.code === "templateArchive",
  );
  const compoundFile = Uint8Array.of(
    0xd0,
    0xcf,
    0x11,
    0xe0,
    0xa1,
    0xb1,
    0x1a,
    0xe1,
  );
  await assert.rejects(
    excel.inspectTemplate(compoundFile.buffer),
    (error) => error.code === "templateEncryptedOrLegacy",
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
      ["showPlannedHours", "showOvertimeApplication", "restOvertime"].includes(
        node.id.name,
      )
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
  assert.equal(expressions.size, 3);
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
        overtimeApplicationEnabled: () => true,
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
  assert.equal(
    visible({}, { overtimeApplicationEnabled: () => false }),
    false,
    "Disabled application setting hides the button",
  );
  assert.equal(visible({}, { batchMode: true }), false);
  assert.equal(visible({}, { planned: false }), false);
  assert.equal(visible({}, { info: { work: true } }), false);
  const earlierRestDay = {
    planned: false,
    info: { work: false },
    r: { start: "08:00", end: "17:30" },
    calc: { minutes: 480 },
  };
  assert.equal(
    vm.runInNewContext(expressions.get("restOvertime"), earlierRestDay),
    true,
  );
  assert.equal(
    vm.runInNewContext(expressions.get("showPlannedHours"), earlierRestDay),
    false,
  );
  console.log(
    "Application button hides for partial, complete and duration-only records.",
  );
}

function applicationDomain() {
  const app = {
    domain: {},
    data: {
      calendars: { schedules: {} },
      struggleDays: [],
      majorFestivals: { fixed: {}, years: {} },
    },
  };
  const context = vm.createContext({ WorkTimeApp: app });
  for (const file of [
    "time",
    "state",
    "calendar",
    "records",
    "schedule",
    "statistics",
  ])
    vm.runInContext(read(`assets/js/domain/${file}.js`), context);
  return Object.assign({}, ...Object.values(app.domain));
}

function applicationDefaultsTests() {
  const core = applicationDomain();
  const state = core.defaultState();
  for (let n = 1; n <= 27; n++) {
    const date = `2026-11-${String(n).padStart(2, "0")}`;
    if (core.calendarInfo(date).work)
      state.days[date] = { actual: { effectiveMinutes: n === 27 ? 720 : 540 } };
  }
  Object.assign(state.days, {
    "2026-10-31": { plannedOvertime: true },
    "2026-11-07": { actual: { effectiveMinutes: 120 }, plannedOvertime: true },
    "2026-11-08": { plannedOvertime: true },
    "2026-11-14": { kind: "work", plannedOvertime: true },
    "2026-11-15": { actual: { effectiveMinutes: 0 } },
    "2026-11-29": { plannedOvertime: true },
    "2026-11-30": { kind: "rest", plannedOvertime: true },
  });
  const defaults = (date) => core.overtimeApplicationDefaults(state, date);
  assert.equal(defaults("2026-11-29").overtimeDays, 3);
  assert.equal(defaults("2026-11-29").averageMinutes, 60);
  assert.equal(defaults("2026-11-29").averageSourceDate, "2026-11-26");
  assert.equal(defaults("2026-11-30").overtimeDays, 4);
  assert.equal(defaults("2026-12-01").overtimeDays, 1);
  assert.equal(defaults("2026-12-01").averageMinutes, 60);
  assert.equal(defaults("2026-12-01").averageSourceDate, "2026-11-26");
  assert.equal(defaults("2026-12-06").averageMinutes, null);
  assert.equal(defaults("2026-12-06").averageSourceDate, null);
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
  const core = applicationDomain();
  const model = {
    today: "2026-11-28",
    selected: "2026-11-28",
    state: core.defaultState(),
    batchMode: false,
  };
  model.state.days["2026-11-29"] = { plannedOvertime: true };
  const preferenceState = { overtimeApplicationEnabled: true };
  const click = vm.runInNewContext(
    "(" + source.slice(handler.start, handler.end) + ")",
    {
      resettingBatch: false,
      model,
      C: core,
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
        services: { preferences: { page: { state: preferenceState } } },
        ui: {
          overtimeApplication: {
            open(context, { selectCalendar, renderEditor, valid }) {
              assert(valid());
              selectCalendar();
              renderEditor();
              calls.push(context);
            },
          },
        },
      },
    },
  );
  const button = {
    dataset: { overtimeApplication: "2026-11-29" },
  };
  const event = {
    currentTarget: { inert: false },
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
    assert.deepEqual(calls.slice(0, 2), ["calendar", "editor"]);
    const context = calls[2];
    assert.equal(context.date, "2026-11-29");
    assert.deepEqual(JSON.parse(JSON.stringify(context.defaults)), {
      workStart: "08:00",
      workEnd: "17:30",
      overtimeDays: 1,
      averageMinutes: null,
      averageSourceDate: null,
    });
    assert.equal(context.duration(context.date, "08:00", "17:30", false), 480);
    assert.equal(context.duration(context.date, "23:00", "13:00", true), 780);
    assert.equal(context.duration(context.date, "09:00", "17:30", false), 420);
    calls.length = 0;
    event.currentTarget.inert = true;
    await click({
      ...event,
      target: {
        closest: () => assert.fail("A locked calendar must not handle clicks"),
      },
    });
    assert.equal(calls.length, 0);
    event.currentTarget.inert = false;
    preferenceState.overtimeApplicationEnabled = false;
    await click(event);
    assert.equal(
      calls.length,
      0,
      "Disabled setting blocks stale application buttons",
    );
    preferenceState.overtimeApplicationEnabled = true;
    model.batchMode = true;
    await click(event);
    assert.equal(calls.length, 0);
    model.batchMode = false;
    model.state.days["2026-11-29"].plannedOvertime = false;
    await click(event);
    assert.equal(calls.length, 0);
  });
}

function ocrLine(text, left, top, width = 180, height = 16) {
  return {
    text,
    poly: [
      [left, top],
      [left + width, top],
      [left + width, top + height],
      [left, top + height],
    ],
  };
}

function chatScreenshotTests() {
  const { filterChatScreenshot } = loader()("src/overtime/chat-screenshot.ts");
  const test = (items, text, filtered = true) =>
    assert.deepEqual(JSON.parse(JSON.stringify(filterChatScreenshot(items))), {
      text,
      filtered,
    });

  const request = "今晚 22:00 前修复 TICKET-123，完成后回群";
  test(
    [
      ocrLine("张三 00712 2026-12-02 18:43:21", 24, 10),
      ocrLine(request, 24, 40),
      ocrLine("收到。", 24, 74, 56),
      ocrLine("（ＯＫ！）", 300, 103, 56),
    ],
    request,
  );

  test(
    [
      ocrLine("张三", 30, 4, 32),
      ocrLine("工号：A00712", 30, 24, 92),
      ocrLine("2026年12月2日 18:43:21", 30, 44),
      ocrLine("修复问题", 30, 64, 62),
      ocrLine("收到，今晚 22:00 前修复 TICKET-123", 30, 98),
      ocrLine("2026-12-02 22:00:00", 100, 137),
      ocrLine("执行完请反馈", 30, 162),
    ],
    "修复问题\n收到，今晚 22:00 前修复 TICKET-123\n执行完请反馈",
  );

  test(
    [
      ocrLine("00712", 72, 6, 46),
      ocrLine("张三", 30, 8, 30),
      ocrLine("2026/12/2 18:43", 128, 9, 130),
      ocrLine("先检查告警，再回复", 24, 36),
      ocrLine("「收到」", 24, 57, 60),
      ocrLine("收到", 24, 90, 32),
      ocrLine("就通知值班同事", 60, 91, 100),
      ocrLine("了解。", 305, 90, 44),
    ],
    "先检查告警，再回复「收到」\n收到就通知值班同事",
  );

  test(
    [
      ocrLine("上线时间", 24, 15),
      ocrLine("2026-12-02 22:00:00", 24, 37),
      ocrLine("王五", 24, 90),
      ocrLine("00712", 210, 125),
      ocrLine("告警状态", 24, 170),
      ocrLine("OK", 24, 191, 32),
    ],
    "上线时间2026-12-02 22:00:00\n王五\n00712\n告警状态OK",
    false,
  );

  test(
    [
      ocrLine("姓名：张三  2026-12-02 18:43:21", 24, 10),
      ocrLine("好。", 24, 46, 34),
      ocrLine("嗯", 24, 82, 20),
      ocrLine("知道了", 24, 118, 48),
    ],
    "",
  );
  test(
    [
      ocrLine("今晚处理", 24, 10),
      ocrLine("线上问题", 24, 32, 80),
      ocrLine("完成后反馈", 24, 76),
      ocrLine("已安排同事", 300, 98, 80),
      ocrLine("跟进", 300, 120, 40),
    ],
    "今晚处理线上问题\n完成后反馈\n已安排同事跟进",
    false,
  );
  test(
    [
      ocrLine("first", 24, 10, 100),
      ocrLine("message", 24, 32, 80),
      ocrLine("张三 00712 2026-12-02 18:43:21", 24, 52),
      ocrLine("second", 24, 72, 100),
    ],
    "first message\nsecond",
  );
  test(
    [
      { text: "没有坐标", poly: [] },
      { text: "保留边界", poly: [] },
    ],
    "没有坐标\n保留边界",
    false,
  );
  test([], "", false);
  test([{ text: "明白", poly: [] }], "明白", false);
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
  let imagePickerClicks = 0;
  let reasonFocusCount = 0;
  const formContext = {
    ...applicationContext({ averageMinutes: 120 }),
    session: 1,
  };
  let context = formContext;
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
  const screenshotFile = new Blob([png], { type: "image/png" });
  const previewSources = new Map();
  let nextPreviewUrl = 0;
  let loadedPreviewUrl;
  const ocrRequests = [];
  let warmOcrCalls = 0;
  let deferOcr = false;
  const windowEvents = new EventTarget();
  const documentEvents = new EventTarget();
  let focused = true;
  let hidden = false;
  let clipboardPermission = "prompt";
  let clipboardReads = 0;
  let clipboardItems = [];
  let pendingClipboard;
  const navigator = {
    clipboard: {
      async read() {
        clipboardReads++;
        return pendingClipboard ?? clipboardItems;
      },
    },
  };
  const { createCanvas, loadImage } = require("@napi-rs/canvas");
  const clipboardImage = loader(
    {},
    {
      navigator,
      File,
      crypto: globalThis.crypto,
      URL,
      Image: class {
        naturalWidth = 1;
        naturalHeight = 1;
        async decode() {}
      },
      WorkTimeApp: {
        services: {
          clipboard: { readPermission: async () => clipboardPermission },
        },
      },
      document: { createElement: () => createCanvas(1, 1) },
      async createImageBitmap(file) {
        const decoded = await loadImage(Buffer.from(await file.arrayBuffer()));
        decoded.close = () => {};
        return decoded;
      },
    },
  )("src/overtime/image.ts");
  const { inspectTemplate: inspectXlsxTemplate } = loader()(
    "src/overtime/template.ts",
  );
  let inspectingTemplate;
  const load = loader(
    {
      react,
      "antd/es/button": "button",
      "antd/es/input": Input,
      "antd/es/modal": "modal",
      "antd/es/tabs": "tabs",
      "../components/NumberInput": "number-input",
      "../components/TimeInput": "time-input",
      "../components/TimeRange": "time-range",
      "../ApplicationTheme": { useLanguage() {} },
      "../workspace/SidebarLayout": { SidebarHeader: "header" },
      [`./${defaultTemplateName}?inline`]: `data:application/octet-stream;base64,${defaultWorkbook.toString("base64")}`,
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
        inspectTemplate(bytes) {
          inspectingTemplate = inspectXlsxTemplate(bytes);
          return inspectingTemplate;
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
        ...clipboardImage,
        pastedImage: (data) => data.file,
        async readScreenshot(file) {
          if (file.invalid) throw Error("invalidImage");
          const image = file.image ?? screenshot;
          return {
            file: file.source ?? screenshotFile,
            width: image.width,
            height: image.height,
            preparePng: file.preparePng ?? (async () => image),
          };
        },
      },
      "./ocr": {
        async warmOcr() {
          warmOcrCalls++;
          throw Error("warm-up failed");
        },
        async recognizeScreenshot(image, signal, onProgress) {
          if (!deferOcr) return { text: "", filtered: false };
          return new Promise((resolve, reject) => {
            ocrRequests.push({ image, signal, onProgress, resolve, reject });
          });
        },
      },
    },
    {
      AbortController,
      atob,
      isSecureContext: true,
      navigator,
      crypto: globalThis.crypto,
      window: windowEvents,
      WorkTimeApp: {
        i18n: {
          t: (key, values) =>
            values ? `${key} ${Object.values(values).join(" ")}` : key,
        },
      },
      localStorage: {
        getItem: (key) => local.get(key) || null,
        setItem(key, value) {
          if (failStorage) throw Error("storage");
          local.set(key, value);
        },
      },
      URL: {
        createObjectURL(source) {
          if (!source.type.startsWith("image/")) return "blob:export";
          const url = `blob:preview-${++nextPreviewUrl}`;
          previewSources.set(url, source);
          return url;
        },
        revokeObjectURL: (url) => revoked.push(url),
      },
      document: {
        get hidden() {
          return hidden;
        },
        hasFocus: () => focused,
        addEventListener: documentEvents.addEventListener.bind(documentEvents),
        removeEventListener:
          documentEvents.removeEventListener.bind(documentEvents),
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
  const { cacheKey } = load("src/overtime/model.ts");
  function render() {
    cursor = 0;
    tree = context ? Component({ context }) : null;
    if (!tree) return;
    for (const className of ["overtime-form-content", "overtime-form-footer"]) {
      const container = nodes().find(
        (element) => element.props.className === className,
      );
      for (const row of container.props.children.flat().filter(Boolean)) {
        assert.equal(
          row.props["data-sidebar-motion-group"],
          "",
          `${className}: every visible section must join sidebar page motion`,
        );
      }
    }
    const imageInput = nodes().find((element) =>
      element.props.accept?.startsWith("image/"),
    );
    imageInput.props.ref.current = { click: () => imagePickerClicks++ };
    node("overtime-overtimeContent").props.ref.current = {
      focus(options) {
        assert.equal(options.preventScroll, true);
        reasonFocusCount++;
      },
    };
    const effects = pending;
    pending = [];
    effects.forEach((effect) => effect());
  }
  async function settle({ loadPreview = true } = {}) {
    await new Promise(setImmediate);
    if (inspectingTemplate) {
      await Promise.allSettled([inspectingTemplate]);
      inspectingTemplate = null;
    }
    render();
    await new Promise(setImmediate);
    render();
    const thumbnail = byClass("overtime-image-thumbnail");
    if (loadPreview && thumbnail && thumbnail.props.src !== loadedPreviewUrl) {
      loadedPreviewUrl = thumbnail.props.src;
      thumbnail.props.onLoad();
      render();
      await new Promise(setImmediate);
      render();
    }
  }
  function unmount() {
    for (const hook of hooks) hook?.cleanup?.();
    hooks = [];
    pending = [];
    tree = null;
    alive = false;
  }
  function nodes(rootElement = tree) {
    const found = [];
    function visit(element) {
      if (!element || typeof element !== "object") return;
      if (Array.isArray(element)) return element.forEach(visit);
      if (!element.props) return;
      found.push(element);
      if (element.type === "time-range") {
        visit(element.props.start);
        visit(element.props.end);
      }
      if (element.type === "tabs") {
        visit(
          element.props.items.find(({ key }) => key === element.props.activeKey)
            .children,
        );
      }
      visit(element.props.children);
    }
    visit(rootElement);
    return found;
  }
  const node = (id) => nodes().find((element) => element.props.id === id);
  const byClass = (name) =>
    nodes().find((element) => element.props.className === name);
  const tabs = () => node("overtime-details").props;
  const selectDetails = (key) => {
    tabs().onChange(key);
    render();
  };
  const form = () => nodes().find((element) => element.type === "form");
  const change = (id, value, status = "valid") => {
    const target = node("overtime-" + id);
    if (target.type === "time-input") target.props.onChange(value, { status });
    else if (target.type === "number-input") target.props.onChange(value);
    else target.props.onChange({ target: { value } });
    render();
  };
  const submit = () => form().props.onSubmit({ preventDefault() {} });
  const alertText = () =>
    nodes().find((element) => element.props.role === "alert")?.props.children;
  const fileChange = (accept, file) =>
    nodes()
      .find((element) => element.props.accept === accept)
      .props.onChange({ target: { files: [file], value: "selected" } });
  const templateBytes = await (
    await fixture()
  ).generateAsync({
    type: "arraybuffer",
  });
  const templateFile = {
    name: "申请模板.xlsx",
    size: templateBytes.byteLength,
    async arrayBuffer() {
      return templateBytes;
    },
  };
  render();
  await settle();
  assert.equal(warmOcrCalls, 1, "opening the empty form starts OCR prewarming");
  assert.equal(ocrRequests.length, 0);
  assert.equal(clipboardReads, 0, "a permission prompt must not be triggered");
  assert.equal(alertText(), undefined, "background OCR failure stays silent");
  const header = nodes().find((element) => element.type === "header");
  assert.equal(header.props.children.type, "h2");
  assert.equal(header.props.children.props.id, "overtimeApplicationTitle");
  assert.equal(form().props.ref, undefined);
  assert.equal(form().props.noValidate, true);
  assert(!nodes().some((element) => element.props.autoFocus));
  assert.equal(tabs().activeKey, "employee");
  assert.equal(tabs().tabBarGutter, 10);
  assert.equal(tabs().classNames.body, "overtime-detail-track");
  assert(tabs().items.every((item) => item.forceRender));
  function assertDetailTrack(offset, inactive) {
    assert.equal(tabs().styles.body.transform, `translateX(${offset}%)`);
    assert.deepEqual(
      Array.from(tabs().items, (item) => item.children.props.inert),
      inactive,
    );
  }
  assertDetailTrack(0, [false, true, true]);
  assert.deepEqual(
    Array.from(tabs().items, ({ label }) => label.props.children[1]),
    [
      "overtime.employeeTab",
      "overtime.projectTab",
      "overtime.officeLocationShort",
    ],
  );
  const tabLabel = (key) => tabs().items.find((item) => item.key === key).label;
  const labelFor = (id) =>
    nodes().find((element) => element.props.htmlFor === id);
  const assertCompletion = (label, complete) => {
    assert.equal(label.props.className, "overtime-caption");
    const [icon] = label.props.children;
    assert.equal(icon.props.className, "overtime-completion-mark");
    assert.equal(icon.props["data-complete"], complete);
    assert.equal(
      icon.props.children.props.href,
      complete ? "#icon-circle-check" : "#icon-circle-asterisk",
    );
  };
  assertCompletion(tabLabel("employee"), false);
  assertCompletion(tabLabel("project"), false);
  assertCompletion(tabLabel("location"), false);
  assertCompletion(labelFor("overtime-averageHours"), true);
  assertCompletion(labelFor("overtime-overtimeContent"), false);
  assertCompletion(node("overtime-screenshot-label"), false);
  assertCompletion(node("overtime-period-label"), true);
  const formRows = byClass("overtime-form-content").props.children;
  const footerActions = () =>
    Array.from(
      nodes(byClass("overtime-form-footer")).filter(
        (element) => element.type === "button",
      ),
      (button) => [
        button.props.children,
        button.props.icon.props.children.props.href,
      ],
    );
  const replaceTemplateAction = [
    "overtime.replaceTemplate",
    "#icon-file-type-xls",
  ];
  assert.deepEqual(footerActions(), [
    replaceTemplateAction,
    ["overtime.download", "#icon-download"],
  ]);
  assert.deepEqual(
    Array.from(formRows, (row) =>
      nodes(row)
        .filter(
          (element) =>
            element.props.id &&
            ("value" in element.props ||
              element.type === "number-input" ||
              element.props.role === "group"),
        )
        .map((element) => element.props.id),
    ),
    [
      ["overtime-averageHours", "overtime-start", "overtime-end"],
      ["overtime-screenshot"],
      ["overtime-overtimeContent"],
      ["overtime-name", "overtime-employeeId"],
    ],
  );
  assert(
    nodes()
      .filter((element) => "value" in element.props)
      .every(
        (element) =>
          element.props.required ||
          element.props["aria-required"] === "true" ||
          element.props.readOnly,
      ),
  );
  assert.equal(node("overtime-start").props.value, "08:00");
  const averageLabel = () =>
    nodes().find((element) => element.props.htmlFor === "overtime-averageHours")
      .props.children[1];
  const periodLabel = () => node("overtime-period-label").props;
  const durationLabel = () =>
    byClass("overtime-estimated-hours").props.children;
  assert.equal(averageLabel(), "overtime.averageHoursLabel");
  assert.equal(
    periodLabel().children[1].props.children[0],
    "overtime.overtimePeriodShort",
  );
  assert.equal(
    periodLabel().children[1].props.children[1].props.className,
    "overtime-estimated-hours",
  );
  assert.equal(periodLabel().title, "overtime.overtimeDateLabel 2026/11/29");
  const average = node("overtime-averageHours");
  assert.equal(average.props.defaultValue, "2.00");
  assert.equal(average.props.precision, 2);
  assert.equal(average.props.unit, "h");
  assert.equal(average.props.align, "center");
  assert.equal(average.props["aria-required"], "true");
  assert.equal(average.props.required, undefined);
  assert.equal(durationLabel(), "overtime.expectedHoursLabel 9.5");
  assert.equal(node("overtime-overtimeContent").props.rows, 3);
  const ocrButton = () => byClass("overtime-ocr-fill").props;
  const reasonValue = () => node("overtime-overtimeContent").props.value;
  assert.equal(byClass("overtime-ocr-fill"), undefined);
  assert.equal(
    byClass("overtime-reason-row").props.children.props.id,
    "overtime-overtimeContent",
  );
  assert(!nodes().some((element) => element.type === "details"));
  change("start", "09:", "incomplete");
  assertCompletion(node("overtime-period-label"), false);
  assert.equal(node("overtime-end").props.value, "17:30");
  assert.equal(durationLabel(), false);
  change("start", "22:00");
  assert.equal(node("overtime-start").props.value, "22:00");
  assert.equal(node("overtime-end").props.value, "17:30");
  assert.equal(node("overtime-end").props["aria-label"], "overtime.endNextDay");
  assert.equal(durationLabel(), "overtime.expectedHoursLabel 19.5");
  change("end", "06:00");
  assert.equal(durationLabel(), "overtime.expectedHoursLabel 8.0");
  change("start", "09:00");
  assert.equal(node("overtime-end").props.value, "06:00");
  assert.equal(durationLabel(), "overtime.expectedHoursLabel 21.0");
  change("start", "08:00");
  change("name", "张三");
  assertCompletion(tabLabel("employee"), false);
  change("employeeId", "00712");
  assertCompletion(tabLabel("employee"), true);
  change("averageHours", "");
  assertCompletion(labelFor("overtime-averageHours"), false);
  change("averageHours", "0");
  assertCompletion(labelFor("overtime-averageHours"), true);
  change("averageHours", "1.2");
  change("overtimeContent", "private requirement");
  assertCompletion(labelFor("overtime-overtimeContent"), true);
  assert(![...local.values()].join("").includes("private requirement"));
  change("averageHours", "");
  change("start", "", "empty");
  change("overtimeContent", " ");
  assert.equal(node("overtime-averageHours").props.status, undefined);
  assert.equal(node("overtime-screenshot").props["aria-invalid"], undefined);
  await submit();
  render();
  assert.equal(node("overtime-averageHours").props.status, "error");
  assert.equal(node("overtime-start").props.status, "error");
  assert.equal(node("overtime-overtimeContent").props.status, "error");
  assert.equal(node("overtime-screenshot").props["aria-invalid"], true);
  assert.equal(tabs().activeKey, "employee");
  assert.equal(
    alertText(),
    "overtime.requiredField overtime.averageHoursLabel",
  );
  assert.equal(byClass("overtime-image-or").props.children, "overtime.imageOr");
  change("averageHours", "1.2");
  await submit();
  render();
  assert.equal(alertText(), "overtime.requiredStart");
  change("start", "08:00");
  await submit();
  render();
  assert.equal(alertText(), "overtime.requiredScreenshot");
  change("overtimeContent", "private requirement");
  assert.equal(node("overtime-averageHours").props.status, undefined);
  assert.equal(node("overtime-start").props.status, undefined);
  assert.equal(node("overtime-overtimeContent").props.status, undefined);
  const screenshotArea = byClass("overtime-screenshot");
  const picker = byClass("overtime-image-picker");
  const paste = byClass("overtime-image-paste");
  assert.equal(picker.props["aria-label"], "overtime.chooseImage");
  assert.equal(picker.props.children, undefined);
  assert.equal(picker.props.icon.props.children.props.href, "#icon-photo-plus");
  assert.equal(paste.type, "kbd");
  assert.equal(paste.props.children, "Ctrl + V");
  assert.equal(paste.props.onClick, undefined);
  assert.equal(screenshotArea.props["aria-describedby"], paste.props.id);
  let focusCalls = 0;
  const clickArea = (target) =>
    screenshotArea.props.onClick({
      target: { closest: () => target },
      currentTarget: { focus: () => focusCalls++ },
    });
  clickArea(null);
  assert.equal(focusCalls, 1);
  assert.equal(imagePickerClicks, 0);
  picker.props.onClick();
  clickArea(picker);
  assert.equal(focusCalls, 1);
  assert.equal(imagePickerClicks, 1);
  deferOcr = true;
  let prevented = false;
  byClass("overtime-screenshot").props.onPaste({
    clipboardData: { file: {} },
    preventDefault() {
      prevented = true;
    },
  });
  await settle();
  assert(prevented);
  assert.equal(ocrRequests.length, 1, "pasting starts OCR automatically");
  assert.equal(ocrRequests[0].image, screenshot);
  assert.equal(ocrButton().disabled, true);
  assert.equal(ocrButton().children, undefined);
  assert.equal(byClass("overtime-image-remove").props.variant, "outlined");
  assert.equal(
    byClass("overtime-ocr-status").props.children,
    "overtime.ocrPreparing",
  );
  ocrRequests[0].onProgress("downloading");
  render();
  assert.equal(
    byClass("overtime-ocr-status").props.children,
    "overtime.ocrDownloading",
  );
  ocrRequests[0].onProgress("loading");
  render();
  assert.equal(
    byClass("overtime-ocr-status").props.children,
    "overtime.ocrLoading",
  );
  ocrRequests[0].onProgress("recognizing");
  render();
  assert.equal(
    byClass("overtime-ocr-status").props.children,
    "overtime.ocrWorking",
  );
  assert.equal(
    ocrButton().icon.props.children.props.href,
    "#icon-text-scan-ai",
  );
  assert(
    nodes(node("overtime-screenshot")).some(
      (element) => element.props.className === "overtime-ocr-fill",
    ),
  );
  assert.equal(ocrButton().loading, true);
  assert.equal(ocrButton().disabled, true);
  const { filterChatScreenshot } = loader()("src/overtime/chat-screenshot.ts");
  ocrRequests[0].resolve(
    filterChatScreenshot([
      ocrLine("张三 00712 2026-12-02 18:43:21", 20, 10),
      ocrLine("工单 A-123", 20, 40),
      ocrLine("处理线上问题", 20, 62),
      ocrLine("收到。", 290, 91, 46),
    ]),
  );
  await settle();
  assert.equal(reasonValue(), "private requirement");
  assert.equal(ocrButton().disabled, false);
  ocrButton().onClick();
  render();
  assert.equal(reasonValue(), "工单 A-123处理线上问题");
  assert.equal(reasonFocusCount, 1);
  assert.equal(ocrButton().disabled, false);
  change("overtimeContent", "手工修改");
  ocrButton().onClick();
  render();
  assert.equal(reasonValue(), "工单 A-123处理线上问题");
  assert.equal(reasonFocusCount, 2);
  assert.equal(ocrButton().disabled, false);
  assert.equal(
    byClass("overtime-ocr-status").props.children,
    "overtime.ocrReady",
  );
  assert(![...local.values()].join("").includes("工单 A-123"));
  change("overtimeContent", "private requirement");
  deferOcr = false;
  assert.equal(node("overtime-screenshot").props["aria-invalid"], undefined);
  assertCompletion(node("overtime-screenshot-label"), true);
  assert(nodes().some((element) => element.type === "img"));
  await submit();
  render();
  assert.equal(tabs().activeKey, "project");
  assert.equal(alertText(), "overtime.requiredField overtime.projectGroup");
  assert.equal(node("overtime-name"), undefined);
  assert(node("overtime-projectGroup"));
  assert.equal(node("overtime-projectName").props.status, "error");
  change("projectGroup", "研发");
  assert.equal(node("overtime-projectGroup").props.status, undefined);
  change("projectName", "PDU-01");
  assert.equal(JSON.parse(local.get(cacheKey)).projectName, "PDU-01");
  await submit();
  render();
  assert.equal(tabs().activeKey, "location");
  assert.equal(node("overtime-officeLocation").props.status, "error");
  change("officeLocation", "上海");
  change("averageHours", "");
  await submit();
  render();
  assert.equal(
    alertText(),
    "overtime.requiredField overtime.averageHoursLabel",
  );
  assert.equal(node("overtime-screenshot").props["aria-invalid"], undefined);
  change("averageHours", "1.2");
  selectDetails("employee");
  assertCompletion(tabLabel("project"), true);
  assertCompletion(tabLabel("location"), true);
  assert.equal(node("overtime-name").props.value, "张三");
  assert.equal(node("overtime-employeeId").props.value, "00712");
  assert.equal(node("overtime-officeLocation"), undefined);
  change("end", "17:00");
  context = null;
  unmount();
  render();
  assert.equal(tree, null);
  assert.equal(downloads.length, 0);
  alive = true;
  context = {
    ...formContext,
    defaults: { ...formContext.defaults, averageMinutes: 150 },
    session: 2,
  };
  render();
  await settle();
  assert.equal(
    node("overtime-overtimeContent").props.value,
    "private requirement",
  );
  assert.equal(node("overtime-end").props.value, "17:00");
  assert.equal(node("overtime-averageHours").props.defaultValue, "2.50");
  assert(nodes().some((element) => element.type === "img"));
  selectDetails("location");
  assertDetailTrack(-200, [true, true, false]);
  assert.equal(node("overtime-officeLocation").props.value, "上海");
  selectDetails("project");
  assertDetailTrack(-100, [true, false, true]);
  assert.equal(node("overtime-projectName").props.value, "PDU-01");
  selectDetails("employee");
  assert.equal(byClass("overtime-image-or"), undefined);
  assert.deepEqual(
    nodes(node("overtime-screenshot"))
      .filter((element) => element.type === "button")
      .map((button) => button.props["aria-label"]),
    ["overtime.removeImage", "overtime.ocrFill"],
  );
  const thumbnail = byClass("overtime-image-thumbnail");
  const previewModal = () =>
    nodes().find((element) => element.type === "modal");
  assert.equal(previewModal().props.open, false);
  assert.equal(byClass("overtime-image-view"), undefined);
  thumbnail.props.onClick({ detail: 1 });
  render();
  assert.equal(previewModal().props.open, true);
  assert.equal(previewModal().props.children.props.src, thumbnail.props.src);
  assert.equal(previewSources.get(thumbnail.props.src), screenshotFile);
  assert.equal(imagePickerClicks, 1);
  previewModal().props.onCancel();
  render();
  assert.equal(previewModal().props.open, false);
  thumbnail.props.onKeyDown({ key: "Enter", preventDefault() {} });
  render();
  assert.equal(previewModal().props.open, true);
  previewModal().props.onCancel();
  render();
  await submit();
  render();
  assert.deepEqual(downloads.splice(0), [
    "延长服务工时申请表-张三-20261129.xlsx",
  ]);
  assert.deepEqual(Buffer.from(exports.shift().bytes), defaultWorkbook);
  assert.equal(
    savedTemplates.length,
    0,
    "the bundled default is not saved as a custom template",
  );
  fileChange(".xlsx", templateFile);
  await settle();
  assert.deepEqual(footerActions()[0], replaceTemplateAction);
  assert.equal(byClass("overtime-template-name"), undefined);
  assert.deepEqual(Object.keys(savedTemplates[0]).sort(), ["bytes", "name"]);
  const unknown = await JSZip.loadAsync(templateBytes);
  const sheetPath = "xl/worksheets/sheet2.xml";
  unknown.file(
    sheetPath,
    (await unknown.file(sheetPath).async("string")).replace(
      "{{ name }}",
      "{{typo}}",
    ),
  );
  const unknownBytes = await unknown.generateAsync({ type: "arraybuffer" });
  for (const [file, reason] of [
    [{ name: "template.xls" }, "overtime.templateExtension"],
    [{ size: 20 * 1024 * 1024 + 1 }, "overtime.templateTooLarge"],
    [
      { arrayBuffer: () => Promise.reject(Error("read")) },
      "overtime.templateReadFailed",
    ],
    [{ arrayBuffer: () => new ArrayBuffer(1) }, "overtime.templateArchive"],
    [
      { arrayBuffer: () => unknownBytes },
      "overtime.unknownPlaceholder {{typo}} · Sheet2!A1",
    ],
  ]) {
    fileChange(".xlsx", { ...templateFile, ...file });
    await settle();
    const alert = byClass("warnings");
    assert.equal(alert.props.children, `overtime.templateParseError ${reason}`);
    assert.equal(alert.props.title, alert.props.children);
    assert.equal(alert.props["data-template-error"], true);
    assert.deepEqual(footerActions()[0], replaceTemplateAction);
  }
  change("end", "08:00");
  await submit();
  render();
  assert.equal(
    nodes().find((element) => element.props.role === "alert").props.children,
    "overtime.invalidPeriod",
  );
  change("end", "01:00");
  assert.equal(node("overtime-end").props["aria-label"], "overtime.endNextDay");
  assert.equal(durationLabel(), "overtime.expectedHoursLabel 17.0");
  change("averageHours", "1.75");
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
  assert.deepEqual(downloads, ["申请模板-张三-20261129.xlsx"]);
  assert.equal(
    exports[0].bytes,
    templateBytes,
    "invalid template keeps prior bytes",
  );
  assert.equal(exports[0].values.overtimeDate, "2026/11/29");
  assert.equal(exports[0].values.overtimePeriod, "08:00-01:00");
  assert.equal(exports[0].values.expectedHours, "17h");
  assert.equal(exports[0].values.averageHours, "1.75");
  assert.equal(exports[0].values.overtimeDays, "3");
  assert.equal(exports[0].values.officeLocation, "上海");
  assert.equal(exports[0].values.projectName, "PDU-01");
  assert.equal(exports[0].image, screenshot);
  const remove = byClass("overtime-image-remove");
  remove.props.onClick();
  render();
  assertCompletion(node("overtime-screenshot-label"), false);
  assert(!nodes().some((element) => element.type === "img"));
  assert.equal(previewModal(), undefined);
  assert(byClass("overtime-image-paste"));
  assert(
    revoked.includes(thumbnail.props.src),
    "removing an image releases its URL",
  );
  fileChange("image/png,image/jpeg,image/webp", {});
  await settle();
  unmount();
  context = {
    ...applicationContext(
      {
        workStart: "09:00",
        workEnd: "18:00",
        overtimeDays: 1,
        averageMinutes: 180,
        averageSourceDate: "2026-12-03",
      },
      "2026-12-06",
    ),
    session: 3,
  };
  alive = true;
  render();
  await settle();
  assert.equal(periodLabel().title, "overtime.overtimeDateLabel 2026/12/06");
  assert.equal(averageLabel(), "overtime.averageHoursLabel");
  assert.equal(node("overtime-averageHours").props.defaultValue, "3.00");
  assert.equal(node("overtime-start").props.value, "09:00");
  assert.equal(node("overtime-employeeId").props.value, "00712");
  selectDetails("project");
  assert.equal(node("overtime-projectName").props.value, "PDU-01");
  assert.equal(node("overtime-overtimeContent").props.value, "");
  assert(!nodes().some((element) => element.type === "img"));
  deferOcr = true;
  fileChange("image/png,image/jpeg,image/webp", {});
  await settle();
  const originalOcr = ocrRequests.at(-1);
  assert.equal(
    ocrButton().loading,
    true,
    "choosing a file starts OCR automatically",
  );
  const replacement = { ...screenshot };
  fileChange("image/png,image/jpeg,image/webp", { image: replacement });
  await settle();
  assert(originalOcr.signal.aborted);
  assert.equal(ocrRequests.at(-1).image, replacement);
  originalOcr.onProgress("recognizing");
  render();
  assert.equal(
    byClass("overtime-ocr-status").props.children,
    "overtime.ocrPreparing",
    "stale progress must not update the replacement image",
  );
  originalOcr.resolve({ text: "过期结果", filtered: false });
  await settle();
  assert.equal(ocrButton().loading, true);
  ocrRequests.at(-1).reject(Error("worker failed"));
  await settle();
  assert.equal(ocrButton()["aria-label"], "overtime.ocrRetry");
  assert.equal(
    byClass("overtime-ocr-status").props.children,
    "overtime.ocrFailed",
  );
  assert.equal(reasonValue(), "");
  ocrButton().onClick();
  await settle();
  assert.equal(ocrButton().loading, true);
  ocrRequests.at(-1).resolve({ text: "修复线上问题", filtered: false });
  await settle();
  ocrButton().onClick();
  render();
  assert.equal(reasonValue(), "修复线上问题");
  change("overtimeContent", "");
  fileChange("image/png,image/jpeg,image/webp", { image: { ...screenshot } });
  await settle();
  ocrRequests.at(-1).resolve({ text: "", filtered: true });
  await settle();
  const ocrStatus = byClass("overtime-ocr-status").props;
  assert.equal(ocrStatus.hidden, false);
  assert(
    nodes(node("overtime-screenshot")).some(
      (element) => element.props === ocrStatus,
    ),
  );
  assert(ocrStatus.children.includes("overtime.ocrFiltered"));
  assert.equal(ocrButton().disabled, false);
  change("overtimeContent", "需要被重置");
  ocrButton().onClick();
  render();
  assert.equal(reasonValue(), "");
  fileChange("image/png,image/jpeg,image/webp", { image: { ...screenshot } });
  await settle();
  const removedOcr = ocrRequests.at(-1);
  byClass("overtime-image-remove").props.onClick();
  render();
  assert(removedOcr.signal.aborted);
  removedOcr.resolve({ text: "已移除截图的结果", filtered: false });
  await settle();
  assert.equal(byClass("overtime-ocr-fill"), undefined);
  assert.equal(byClass("overtime-ocr-status"), undefined);
  assert.equal(reasonValue(), "");
  deferOcr = false;
  assert.deepEqual(footerActions()[0], replaceTemplateAction);
  assert.equal(byClass("overtime-template-name"), undefined);
  failStorage = true;
  change("projectGroup", "财务");
  assert(
    nodes().some(
      (element) => element.props.children === "overtime.storageWarning",
    ),
  );
  assert.equal(
    node("overtime-projectGroup").props.value,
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
  context = {
    ...context,
    defaults: { ...context.defaults, averageMinutes: null },
    session: 4,
  };
  render();
  await settle();
  assert.equal(node("overtime-averageHours").props.defaultValue, "");
  selectDetails("project");
  change("averageHours", "3");
  change("overtimeContent", "new private request");
  change("projectName", "PDU-02");
  const jpeg = new Blob(["jpeg preview"], { type: "image/jpeg" });
  const webp = new Blob(["webp preview"], { type: "image/webp" });
  let jpegPng, webpPng, finishJpeg, finishWebp;
  fileChange("image/png,image/jpeg,image/webp", {
    source: jpeg,
    preparePng: () =>
      (jpegPng ??= new Promise((resolve) => (finishJpeg = resolve))),
  });
  await settle({ loadPreview: false });
  assert.equal(
    previewSources.get(byClass("overtime-image-thumbnail").props.src),
    jpeg,
  );
  assert.equal(
    finishJpeg,
    undefined,
    "conversion waits for the original preview to load",
  );
  await settle();
  assert.equal(typeof finishJpeg, "function");
  assert.equal(
    nodes(form()).find((element) => element.props.htmlType === "submit").props
      .disabled,
    false,
    "the user can request export during conversion",
  );
  const existingExports = exports.length;
  const staleExport = submit();
  fileChange("image/png,image/jpeg,image/webp", {
    source: webp,
    preparePng: () =>
      (webpPng ??= new Promise((resolve) => (finishWebp = resolve))),
  });
  await settle({ loadPreview: false });
  assert.equal(
    previewSources.get(byClass("overtime-image-thumbnail").props.src),
    webp,
  );
  assert.equal(finishWebp, undefined);
  finishJpeg(screenshot);
  await staleExport;
  assert.equal(
    exports.length,
    existingExports,
    "a replaced screenshot cannot finish an export",
  );
  await settle();
  deferredExport = true;
  const exporting = submit();
  await new Promise(setImmediate);
  assert.equal(finishExport, undefined, "Excel waits for the prepared PNG");
  const preparedImage = { ...screenshot };
  finishWebp(preparedImage);
  await new Promise(setImmediate);
  assert.equal(typeof finishExport, "function");
  assert.equal(exports.at(-1).image, preparedImage);
  assert.equal(
    exports.at(-1).bytes,
    templateBytes,
    "a saved custom template takes precedence",
  );
  unmount();
  finishExport();
  await exporting;
  assert.equal(
    downloads.length,
    1,
    "an export completing after exit never starts a download",
  );

  const canvas = createCanvas(1, 1);
  const pixels = canvas.getContext("2d");
  pixels.fillRect(0, 0, 1, 1);
  const copied = new Blob([canvas.toBuffer("image/png")], {
    type: "image/png",
  });
  const reencoded = new Blob([canvas.toBuffer("image/jpeg")], {
    type: "image/jpeg",
  });
  pixels.fillStyle = "white";
  pixels.fillRect(0, 0, 1, 1);
  const different = new Blob([canvas.toBuffer("image/png")], {
    type: "image/png",
  });
  clipboardPermission = "granted";
  clipboardItems = [
    {
      types: ["text/plain", "image/png"],
      async getType(type) {
        assert.equal(type, "image/png", "only the image is requested");
        return copied;
      },
    },
  ];
  deferOcr = true;
  async function awaitForm(predicate) {
    const deadline = Date.now() + 2000;
    do {
      await settle();
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    } while (Date.now() < deadline);
    assert.fail("Timed out waiting for clipboard OCR state");
  }
  const initialOcrCount = ocrRequests.length;
  context = { ...formContext, date: "2026-12-19", session: 5 };
  alive = true;
  render();
  await awaitForm(() => ocrRequests.length > initialOcrCount);
  assert.equal(clipboardReads, 1, "open reads an already granted clipboard");
  assert.equal(ocrRequests.length, initialOcrCount + 1);
  assert.equal(byClass("overtime-image-thumbnail"), undefined);
  function returnToForm() {
    focused = false;
    windowEvents.dispatchEvent(new Event("blur"));
    focused = true;
    windowEvents.dispatchEvent(new Event("focus"));
    documentEvents.dispatchEvent(new Event("visibilitychange"));
  }
  const firstCandidate = ocrRequests.at(-1);
  returnToForm();
  await settle();
  assert.equal(clipboardReads, 2, "focus and visibility share one read");
  assert.equal(
    ocrRequests.at(-1),
    firstCandidate,
    "the same clipboard keeps its task",
  );
  firstCandidate.resolve({ text: "提前读到的内容", filtered: false });
  byClass("overtime-screenshot").props.onPaste({
    clipboardData: { file: { source: copied } },
    preventDefault() {},
  });
  await awaitForm(() => byClass("overtime-ocr-fill")?.props.disabled === false);
  assert.equal(ocrRequests.length, initialOcrCount + 1);
  assert.equal(ocrButton().disabled, false);
  assert.equal(reasonValue(), "");
  ocrButton().onClick();
  render();
  assert.equal(reasonValue(), "提前读到的内容");
  returnToForm();
  await settle();
  assert.equal(clipboardReads, 2, "an occupied screenshot area skips reads");

  byClass("overtime-image-remove").props.onClick();
  render();
  returnToForm();
  await awaitForm(() => ocrRequests.at(-1) !== firstCandidate);
  const pendingCandidate = ocrRequests.at(-1);
  assert.notEqual(pendingCandidate, firstCandidate);
  pendingCandidate.onProgress("loading");
  fileChange("image/png,image/jpeg,image/webp", { source: reencoded });
  await awaitForm(
    () => byClass("overtime-ocr-status")?.props["data-status"] === "ocrLoading",
  );
  assert.equal(
    ocrRequests.at(-1),
    pendingCandidate,
    "equal pixels share pending OCR",
  );
  assert.equal(
    byClass("overtime-ocr-status").props["data-status"],
    "ocrLoading",
  );
  pendingCandidate.onProgress("recognizing");
  render();
  assert.equal(
    byClass("overtime-ocr-status").props["data-status"],
    "ocrWorking",
  );
  pendingCandidate.reject(Error("speculative OCR failed"));
  await awaitForm(() => ocrRequests.at(-1) !== pendingCandidate);
  const retry = ocrRequests.at(-1);
  assert.notEqual(
    retry,
    pendingCandidate,
    "failed speculation falls back to normal OCR",
  );
  retry.resolve({ text: "同一张图", filtered: false });
  await settle();
  assert.equal(ocrButton().disabled, false);
  assert.equal(reasonValue(), "提前读到的内容");

  byClass("overtime-image-remove").props.onClick();
  render();
  returnToForm();
  await awaitForm(() => ocrRequests.at(-1) !== retry);
  const mismatched = ocrRequests.at(-1);
  fileChange("image/png,image/jpeg,image/webp", { source: different });
  await awaitForm(() => ocrRequests.at(-1) !== mismatched);
  assert(mismatched.signal.aborted);
  assert.notEqual(
    ocrRequests.at(-1),
    mismatched,
    "different pixels use normal OCR",
  );
  mismatched.resolve({ text: "过期内容", filtered: false });
  await settle();
  assert.equal(ocrButton().loading, true);
  const selected = ocrRequests.at(-1);
  unmount();
  assert(selected.signal.aborted);
  selected.resolve({ text: "已关闭表单", filtered: false });

  context = { ...formContext, date: "2026-12-20", session: 6 };
  render();
  await awaitForm(() => ocrRequests.at(-1) !== selected);
  const lastCandidate = ocrRequests.at(-1);
  assert.notEqual(lastCandidate, selected);
  unmount();
  assert(
    lastCandidate.signal.aborted,
    "closing the form cancels the candidate",
  );
  lastCandidate.resolve({ text: "已关闭的预识别", filtered: false });
  const readsAfterClose = clipboardReads;
  returnToForm();
  await new Promise(setImmediate);
  assert.equal(clipboardReads, readsAfterClose);

  let finishClipboard;
  pendingClipboard = new Promise((resolve) => (finishClipboard = resolve));
  hidden = true;
  context = { ...formContext, date: "2026-12-21", session: 7 };
  render();
  await settle();
  assert.equal(clipboardReads, readsAfterClose, "a hidden page skips reads");
  hidden = false;
  documentEvents.dispatchEvent(new Event("visibilitychange"));
  await settle();
  assert.equal(clipboardReads, readsAfterClose + 1);
  fileChange("image/png,image/jpeg,image/webp", { source: copied });
  await awaitForm(() => ocrRequests.at(-1) !== lastCandidate);
  const foreground = ocrRequests.at(-1);
  finishClipboard(clipboardItems);
  await settle();
  assert.equal(
    ocrRequests.at(-1),
    foreground,
    "a late clipboard read is ignored",
  );
  foreground.resolve({ text: "正式提交的截图", filtered: false });
  await settle();
  assert.equal(ocrButton().disabled, false);
  assert.equal(reasonValue(), "");
  unmount();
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
  const toolbar = [{ inert: false }, { inert: false }, { inert: false }];
  const classes = new Set();
  const calendarClasses = new Set();
  const ui = {};
  const createCard = () => {
    const attributes = new Set();
    return {
      hasAttribute: (name) => attributes.has(name),
      setAttribute: (name) => attributes.add(name),
      removeAttribute: (name) => attributes.delete(name),
    };
  };
  let sourceCard = createCard();
  const calendar = {
    inert: false,
    classList: {
      toggle: (name, active) =>
        active ? calendarClasses.add(name) : calendarClasses.delete(name),
    },
    querySelector: (selector) => {
      assert.equal(selector, '.day[data-date="2026-11-26"]');
      return sourceCard;
    },
  };
  let resolveFormStyle;
  let styleRequests = 0;
  const state = loader(
    { "./Application": { __esModule: true, default() {} } },
    {
      WorkTimeApp: {
        ui,
        services: {
          assets: {
            style(file) {
              assert.equal(file, "assets/css/overtime-editor.css");
              styleRequests++;
              return new Promise((resolve) => {
                resolveFormStyle = resolve;
              });
            },
          },
        },
      },
      document: {
        getElementById: (id) => (id === "calendar" ? calendar : null),
        querySelectorAll: (selector) => {
          assert.equal(
            selector,
            ".workspace-header :is(.month-controls, .workspace-views, .workspace-context-actions)",
          );
          return toolbar;
        },
        querySelector: () => ({
          classList: {
            add: (name) => classes.add(name),
            remove: (name) => classes.delete(name),
          },
        }),
      },
    },
  )("src/overtime/state.ts").overtimeApplication;
  const marker = "data-overtime-average-source";
  const firstOpen = state.open(applicationContext());
  assert.equal(styleRequests, 1);
  assert.equal(calendar.inert, false);
  state.reconcile("2026-12-06");
  resolveFormStyle();
  assert.equal(
    await firstOpen,
    false,
    "navigation cancels a pending first open",
  );
  assert.equal(calendar.inert, false);
  const nextOpen = state.open(applicationContext());
  assert.equal(styleRequests, 2);
  resolveFormStyle();
  await nextOpen;
  assert(classes.has("is-overtime-application-open"));
  assert(calendarClasses.has("is-overtime-applying"));
  assert.equal(calendar.inert, true);
  assert(toolbar.every((element) => element.inert));
  assert(sourceCard.hasAttribute(marker));
  const previousCard = sourceCard;
  sourceCard = createCard();
  state.refreshCalendar();
  assert(sourceCard.hasAttribute(marker));
  assert(!previousCard.hasAttribute(marker));
  state.reconcile("2026-11-29");
  assert(classes.has("is-overtime-application-open"));
  state.reconcile("2026-12-06");
  assert(!classes.has("is-overtime-application-open"));
  assert(!calendarClasses.has("is-overtime-applying"));
  assert.equal(calendar.inert, false);
  assert(toolbar.every((element) => !element.inert));
  assert(!sourceCard.hasAttribute(marker));
  state.open(
    applicationContext({ averageMinutes: null, averageSourceDate: null }),
  );
  assert(calendarClasses.has("is-overtime-applying"));
  assert(!sourceCard.hasAttribute(marker));
  state.close();
  assert(!classes.has("is-overtime-application-open"));
  assert(!calendarClasses.has("is-overtime-applying"));
  assert.equal(calendar.inert, false);
  let handoff;
  ui.rightSidebarMotion = {
    run(page, commit, { ready, valid }) {
      assert.equal(page, "overtimeApplication");
      assert(valid());
      return new Promise((resolve) => {
        handoff = () => {
          const accepted = valid();
          if (accepted) commit();
          resolve(accepted);
        };
        ready();
      });
    },
  };
  const order = [];
  const open = state.open(applicationContext(), {
    selectCalendar: () => order.push("calendar"),
    renderEditor: () => order.push("editor"),
  });
  assert.deepEqual(order, ["calendar"]);
  assert(calendarClasses.has("is-overtime-applying"));
  assert.equal(calendar.inert, true);
  assert(sourceCard.hasAttribute(marker));
  assert(!classes.has("is-overtime-application-open"));
  const openingCard = sourceCard;
  sourceCard = createCard();
  state.refreshCalendar();
  assert(!openingCard.hasAttribute(marker));
  assert(sourceCard.hasAttribute(marker));
  handoff();
  assert.equal(await open, true);
  assert.deepEqual(order, ["calendar", "editor"]);
  assert(classes.has("is-overtime-application-open"));
  assert(calendarClasses.has("is-overtime-applying"));
  const sidebarMotion = ui.rightSidebarMotion;
  delete ui.rightSidebarMotion;
  state.close();
  ui.rightSidebarMotion = sidebarMotion;
  const cancelledOpen = state.open(applicationContext());
  assert(toolbar.every((element) => element.inert));
  state.close();
  assert(toolbar.every((element) => !element.inert));
  assert.equal(calendar.inert, false);
  assert(!calendarClasses.has("is-overtime-applying"));
  assert(!sourceCard.hasAttribute(marker));
  handoff();
  assert.equal(await cancelledOpen, false);
  assert(toolbar.every((element) => !element.inert));
  assert(!classes.has("is-overtime-application-open"));
  const revoked = [];
  const frames = [];
  let dimensions = [100, 50];
  let failDecode = false;
  let failEncoding = false;
  let encodes = 0;
  const image = loader(
    {},
    {
      URL: {
        createObjectURL: () => "blob:source",
        revokeObjectURL: (url) => revoked.push(url),
      },
      Image: class {
        naturalWidth = dimensions[0];
        naturalHeight = dimensions[1];
        async decode() {
          if (failDecode) throw Error("decode failed");
        }
      },
      requestAnimationFrame: (callback) => frames.push(callback),
      document: {
        createElement: (tag) => ({
          getContext: () => ({ drawImage() {} }),
          toBlob(callback, type) {
            assert.equal(tag, "canvas");
            assert.deepEqual([this.width, this.height], dimensions);
            assert.equal(type, "image/png");
            encodes++;
            callback(failEncoding ? null : new Blob([png], { type }));
          },
        }),
      },
    },
  )("src/overtime/image.ts");
  const file = new Blob(["webp data"], { type: "image/webp" });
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
  const source = await image.readScreenshot(file);
  assert.equal(source.file, file);
  assert.equal(source.width, 100);
  assert.equal(source.height, 50);
  assert.equal(
    frames.length,
    0,
    "reading the source leaves conversion to the caller",
  );
  assert.deepEqual(revoked, ["blob:source"]);
  const conversion = source.preparePng();
  assert.equal(
    source.preparePng(),
    conversion,
    "callers share pending conversion",
  );
  assert.equal(encodes, 0);
  frames.shift()();
  assert.equal(encodes, 0, "canvas work starts after the rendering frame");
  assert.deepEqual((await conversion).bytes, png);
  assert.equal(source.preparePng(), conversion, "prepared bytes are reused");

  const pngFile = new Blob([png], { type: "image/png" });
  const original = await image.readScreenshot(pngFile);
  assert.equal(original.file, pngFile);
  assert.deepEqual((await original.preparePng()).bytes, png);
  assert.equal(frames.length, 0);
  assert.equal(encodes, 1, "validated PNG bypasses the canvas");

  const jpeg = await image.readScreenshot(
    new Blob(["jpeg data"], { type: "image/jpeg" }),
  );
  failEncoding = true;
  const failed = jpeg.preparePng();
  frames.shift()();
  await assert.rejects(failed, /invalidImage/);
  failEncoding = false;
  const retry = jpeg.preparePng();
  frames.shift()();
  assert.deepEqual((await retry).bytes, png);
  await assert.rejects(
    image.readScreenshot(new Blob(["not a PNG"], { type: "image/png" })),
    /invalidImage/,
  );
  failDecode = true;
  await assert.rejects(image.readScreenshot(pngFile), /decode failed/);
  failDecode = false;
  dimensions = [10000, 4001];
  await assert.rejects(image.readScreenshot(pngFile), /invalidImage/);
  await assert.rejects(
    image.readScreenshot({ type: "image/svg+xml", size: 10 }),
  );
  await assert.rejects(
    image.readScreenshot({ type: "image/png", size: 21 * 1024 * 1024 }),
  );
}

async function ocrProgressTests(cachedRecognition, unreadableCache = false) {
  let finishDownload;
  const downloads = [];
  const cacheReads = [];
  let finishLoading;
  let initializations = 0;
  const engine = {
    async predict() {
      return [{ items: [] }];
    },
  };
  const { recognizeScreenshot, warmOcr } = loader(
    {
      "@paddleocr/paddleocr-js": {
        PaddleOCR: {
          create() {
            initializations++;
            return new Promise((resolve) => {
              finishLoading = () => resolve(engine);
            });
          },
        },
      },
      "./chat-screenshot": { filterChatScreenshot: () => ({ text: "" }) },
    },
    {
      URL,
      WorkTimeApp: { services: {} },
      document: { baseURI: "https://example.test/HWorkTime/" },
      fetch(url, options) {
        if (options.cache === "only-if-cached") {
          cacheReads.push(url.pathname);
          assert.equal(options.mode, "same-origin");
          if (unreadableCache && url.pathname.endsWith("_rec.tar")) {
            return Promise.resolve({
              ok: true,
              blob: () => Promise.reject(Error("Cache body could not be read")),
            });
          }
          return Promise.resolve(
            cachedRecognition || url.pathname.endsWith("_det.tar")
              ? new Response("cached model")
              : new Response(null, { status: 504 }),
          );
        }
        assert.equal(options.cache, "reload");
        downloads.push(url.pathname);
        return new Promise((resolve) => {
          finishDownload = () => resolve(new Response("downloaded model"));
        });
      },
    },
  )("src/overtime/ocr.ts");
  const warming = warmOcr();
  assert.equal(warmOcr(), warming, "concurrent warm-ups share the same task");
  await new Promise(setImmediate);
  const phases = [];
  const screenshot = { bytes: png };
  const request = new AbortController();
  const first = recognizeScreenshot(screenshot, request.signal, (phase) =>
    phases.push(phase),
  );
  await new Promise(setImmediate);
  if (cachedRecognition) {
    assert.deepEqual(downloads, []);
    assert.deepEqual(phases, ["loading"]);
  } else {
    assert.deepEqual(downloads, [
      "/HWorkTime/assets/vendor/overtime-ocr/PP-OCRv6_tiny_rec.tar",
    ]);
    assert.deepEqual(phases, ["downloading"]);
    assert.equal(initializations, 0);
    finishDownload();
    await new Promise(setImmediate);
    assert.deepEqual(phases, ["downloading", "loading"]);
  }
  finishLoading();
  await Promise.all([warming, first]);
  assert.deepEqual(
    phases,
    cachedRecognition
      ? ["loading", "recognizing"]
      : ["downloading", "loading", "recognizing"],
  );
  phases.length = 0;
  await recognizeScreenshot(screenshot, request.signal, (phase) =>
    phases.push(phase),
  );
  assert.equal(initializations, 1);
  assert.equal(
    cacheReads.length,
    2,
    "prewarming and recognition share model reads",
  );
  assert.deepEqual(phases, ["recognizing"], "reuse the loaded OCR engine");
  phases.length = 0;
  request.abort();
  await assert.rejects(
    recognizeScreenshot(screenshot, request.signal, (phase) =>
      phases.push(phase),
    ),
  );
  assert.deepEqual(phases, [], "aborted requests must not report progress");
}

async function ocrWarmFailureAndCancellationTests() {
  let initializations = 0;
  let predictions = 0;
  let finishLoading;
  const engine = {
    async predict() {
      predictions++;
      return [{ items: [] }];
    },
  };
  const { recognizeScreenshot, warmOcr } = loader(
    {
      "@paddleocr/paddleocr-js": {
        PaddleOCR: {
          async create() {
            if (++initializations === 1) throw Error("Worker failed to start");
            return new Promise((resolve) => {
              finishLoading = () => resolve(engine);
            });
          },
        },
      },
      "./chat-screenshot": { filterChatScreenshot: () => ({ text: "ready" }) },
    },
    {
      URL,
      document: { baseURI: "https://example.test/HWorkTime/" },
      fetch: async () => new Response("cached model"),
    },
  )("src/overtime/ocr.ts");
  await assert.rejects(warmOcr(), /Worker failed to start/);

  const screenshot = { bytes: png };
  const request = new AbortController();
  const phases = [];
  const canceled = recognizeScreenshot(screenshot, request.signal, (phase) =>
    phases.push(phase),
  );
  await new Promise(setImmediate);
  assert.equal(initializations, 2, "pasting retries a failed warm-up");
  assert.deepEqual(phases, ["loading"]);
  request.abort();
  const cancellation = assert.rejects(canceled, { name: "AbortError" });
  const replacement = recognizeScreenshot(
    { ...screenshot },
    new AbortController().signal,
  );
  finishLoading();
  await cancellation;
  assert.equal((await replacement).text, "ready");
  assert.deepEqual(phases, ["loading"]);
  assert.equal(initializations, 2, "replacement reuses initialization");
  assert.equal(predictions, 1, "the canceled image never reaches the engine");
}

async function ocrModelBytesTests() {
  const directory = path.join(root, "assets/vendor/overtime-ocr");
  const models = ["PP-OCRv6_tiny_det.tar", "PP-OCRv6_tiny_rec.tar"].map(
    (file) => fs.readFileSync(path.join(directory, file)),
  );
  for (const missing of [false, true]) {
    const downloads = [];
    let used = false;
    const { recognizeScreenshot } = loader(
      {
        "@paddleocr/paddleocr-js": {
          PaddleOCR: {
            async create(options) {
              for (const [index, asset] of [
                options.textDetectionModelAsset,
                options.textRecognitionModelAsset,
              ].entries()) {
                const bytes = await (await fetch(asset.url)).arrayBuffer();
                assert.deepEqual(Buffer.from(bytes), models[index]);
              }
              return {
                async predict(image) {
                  used = true;
                  assert.deepEqual(
                    Buffer.from(await image.arrayBuffer()),
                    Buffer.from(png),
                  );
                  return [{ items: [] }];
                },
                async dispose() {},
              };
            },
          },
        },
        "./chat-screenshot": {
          filterChatScreenshot: () => ({ text: "accepted" }),
        },
      },
      {
        URL,
        document: { baseURI: "https://example.test/HWorkTime/" },
        async fetch(url, options) {
          assert.equal(url.search, "");
          const recognition = url.pathname.endsWith("_rec.tar");
          if (options.cache === "reload") downloads.push(url.pathname);
          else {
            assert.equal(options.cache, "only-if-cached");
            if (missing && recognition)
              return new Response(null, { status: 404 });
          }
          return new Response(models[Number(recognition)]);
        },
      },
    )("src/overtime/ocr.ts");
    const task = recognizeScreenshot(
      { bytes: png },
      new AbortController().signal,
    );
    assert.equal((await task).text, "accepted");
    assert.equal(used, true);
    assert.deepEqual(
      downloads,
      missing
        ? ["/HWorkTime/assets/vendor/overtime-ocr/PP-OCRv6_tiny_rec.tar"]
        : [],
    );
  }
}

async function publishedTests() {
  const site = path.join(root, "_site");
  const manifest = JSON.parse(
    fs.readFileSync(path.join(site, "workspace/.vite/manifest.json"), "utf8"),
  );
  const chunk = manifest["src/overtime/template.ts"];
  assert(chunk?.isDynamicEntry, "Excel support remains a deferred module");
  assert(fs.existsSync(path.join(site, "workspace", chunk.file)));
  const form = Object.values(manifest).find(
    (entry) =>
      entry.isDynamicEntry &&
      entry.dynamicImports?.includes("src/overtime/default-template.ts"),
  );
  const template = manifest["src/overtime/default-template.ts"];
  assert(form?.isDynamicEntry, "the overtime form loads on first open");
  assert(template?.isDynamicEntry, "the built-in template loads on demand");
  const html = fs.readFileSync(path.join(site, "index.html"), "utf8");
  assert(
    html.includes('id="icon-edit"'),
    "published page includes the edit sprite",
  );
  assert(
    html.includes('id="icon-circle-asterisk"') &&
      html.includes('id="icon-circle-check"'),
  );
  assert(html.includes('id="icon-photo-plus"'));
  assert(html.includes('id="icon-text-scan-ai"'));
  assert(html.includes('<symbol id="icon-file-type-xls"'));
  const code = Object.values(manifest)
    .filter((entry) => entry.file.endsWith(".js"))
    .map((entry) =>
      fs.readFileSync(path.join(site, "workspace", entry.file), "utf8"),
    )
    .join("\n");
  const encodedWorkbook = defaultWorkbook.toString("base64");
  assert(
    fs
      .readFileSync(path.join(site, "workspace", template.file), "utf8")
      .includes(encodedWorkbook),
    "the dedicated template chunk includes the default workbook",
  );
  assert(code.includes("overtimeApplicationTitle"));
  assert(!code.includes("overtime-template-name"));
  assert(code.includes("#icon-circle-asterisk"));
  assert(code.includes("#icon-circle-check"));
  assert(code.includes("#icon-file-type-xls"));
  assert(!code.includes("overtime-exit"));
  assert(code.includes("noValidate:!0"));
  assert(!code.includes("overtime-back"));
  assert(code.includes("worktime.overtimeApplication.v1"));
  assert(code.includes("overtime-summary-row"));
  assert(code.includes("overtime-period-label"));
  assert(code.includes("overtime-image-picker"));
  assert(code.includes("#icon-text-scan-ai"));
  assert(code.includes("ocrDownloading"));
  assert(code.includes("ocrLoading"));
  const ocrModule = "src/overtime/ocr.ts";
  const ocr = manifest[ocrModule];
  assert(ocr?.isDynamicEntry, "OCR remains a deferred module");
  assert(form.dynamicImports?.includes(ocrModule));
  const formCode = fs.readFileSync(
    path.join(site, "workspace", form.file),
    "utf8",
  );
  assert(
    formCode.includes("warmOcr"),
    "the published form can start OCR prewarming",
  );
  assert(form.dynamicImports?.includes("src/overtime/clipboard-ocr.ts"));
  assert(code.includes("readPermission") && code.includes("SHA-256"));
  const ocrCode = fs.readFileSync(
    path.join(site, "workspace", ocr.file),
    "utf8",
  );
  assert.match(ocrCode, /PP-OCRv6_tiny_det/);
  assert.match(ocrCode, /PP-OCRv6_tiny_rec/);
  assert.match(ocrCode, /only-if-cached/);
  assert(ocrCode.length < 300_000, "OpenCV loads in the OCR worker only");
  const worker = ocrCode.match(/worker-entry-[\w-]+\.js/)?.[0];
  assert(worker && fs.existsSync(path.join(site, "workspace/assets", worker)));
  for (const file of [
    "PP-OCRv6_tiny_det.tar",
    "PP-OCRv6_tiny_rec.tar",
    "ort-wasm-simd-threaded.jsep.mjs",
    "ort-wasm-simd-threaded.jsep.wasm",
  ])
    assert(
      fs.statSync(path.join(site, "assets/vendor/overtime-ocr", file)).size > 0,
    );
  assert(code.includes("overtime-preview-image"));
  assert(code.includes("overtime-detail-tabs"));
  assert(code.includes("data-overtime-average-source"));
  assert(
    code.includes(
      ".workspace-header :is(.month-controls, .workspace-views, .workspace-context-actions)",
    ),
  );
  assert(!code.includes("overtime-expectedHours"));
  assert(!code.includes("overtime-overtimeDate"));
  assert(!code.includes("overtime-template-help"));
  const overtimeStyles = fs.readFileSync(
    path.join(site, "assets/css/overtime-editor.css"),
    "utf8",
  );
  const css =
    readWorkspaceCss(path.join(site, "workspace")) + "\n" + overtimeStyles;
  for (const styles of [
    css,
    fs.readFileSync(
      path.join(site, "assets/js/ui/workspace-file.min.css"),
      "utf8",
    ) +
      "\n" +
      overtimeStyles,
  ]) {
    const toolbarCollapse = styles.match(
      /\.workspace-header-controls :is\(\[data-schedule-toolbar-locked\],\s*\.workspace-context-actions\[inert\]\)\s*\{([^}]*)\}/,
    )?.[1];
    assert.ok(toolbarCollapse);
    assert.match(toolbarCollapse, /opacity:\s*0\b/);
    assert.match(toolbarCollapse, /translate:\s*12px\b/);
    assert.match(toolbarCollapse, /visibility:\s*hidden\b/);
    assert.match(toolbarCollapse, /transition:[^;]*translate /);
    const ocrButtonStyles = styles.match(
      /body \.editor \.overtime-screenshot :is\(\.overtime-image-remove,\s*\.overtime-ocr-fill\)\.ant-btn\s*\{([^}]*)\}/,
    )?.[1];
    const ocrStatusStyles = styles.match(
      /\.overtime-ocr-status\s*\{([^}]*)\}/,
    )?.[1];
    assert.ok(ocrStatusStyles);
    assert.match(ocrStatusStyles, /position:\s*absolute/);
    assert.match(ocrStatusStyles, /inset-inline-start:\s*5px/);
    assert.match(ocrStatusStyles, /inset-block-end:\s*5px/);
    assert.ok(ocrButtonStyles);
    assert.match(ocrButtonStyles, /position:\s*absolute/);
    assert.match(ocrButtonStyles, /inset-inline-end:\s*5px/);
    assert.match(
      styles,
      /body \.editor \.overtime-ocr-fill\.ant-btn\s*\{inset-block-end:\s*5px/,
    );
    assert.match(ocrButtonStyles, /height:\s*calc\(50% - 9px\)/);
    assert.match(ocrButtonStyles, /--icon-size-button:\s*20px/);
    assert.match(ocrButtonStyles, /width:\s*44px/);
    assert.match(ocrButtonStyles, /justify-content:\s*center/);
  }
  assert.match(
    css,
    /\.overtime-summary-row\{grid-template-columns:minmax\(0,\s*6\.75rem\)/,
  );
  assert.match(css, /\.overtime-detail-row:has\(\s*>\s*:only-child\)/);
  assert.match(css, /\.overtime-form-actions\{[^}]*--icon-size-button:\s*16px/);
  assert.match(
    css,
    /\.overtime-detail-tabs\.ant-tabs\s*>\s*\.ant-tabs-nav \.ant-tabs-tab\{[^}]*padding-inline-end:15px/,
  );
  assert.match(
    css,
    /\.overtime-detail-tabs\.ant-tabs \.ant-tabs-ink-bar\{background-color:var\(--ui-badge-success-text\)/,
  );
  assert.match(
    css,
    /\.overtime-detail-tabs\.ant-tabs \.ant-tabs-tab-active:has\(\.overtime-completion-mark\[data-complete=(?:"false"|false)\]\)\s*~\s*\.ant-tabs-ink-bar\{background-color:var\(--ui-danger\)/,
  );
  assert.match(
    css,
    /\.overtime-detail-tabs \.overtime-caption\{[^}]*color:var\(--muted\)/,
  );
  assert.match(
    css,
    /\.overtime-detail-track\{display:flex;transition:transform (?:280ms|0?\.28s) var\(--motion-ease\)/,
  );
  assert(css.includes(".overtime-estimated-hours{"));
  assert(
    css.includes(
      ".overtime-form .ant-input.hw-field{font:400 14px/22px var(--font-ui-medium)",
    ),
  );
  assert.match(
    css,
    /\.overtime-average-hours \.number-input\{[^}]*grid-template:[^;}]*\/\s*0(?:px)? minmax\(0,\s*1fr\) 1em[^}]*font:700 16px\/22px var\(--font-ui\)/,
  );
  assert.match(css, /\.time-input\{[^}]*font-size:16px;font-weight:700/);
  assert.match(
    css,
    /\.overtime-average-hours \.number-input:not\(\[data-status=(?:"error"|error)\]\)\{--number-danger:\s*var\(--number-border\)/,
  );
  assert.match(
    css,
    /\.overtime-period \.time-input\{--time-inline-padding:\s*0px\}/,
  );
  assert.match(
    css,
    /\.overtime-image-remove\.ant-btn\{--icon-size-button:\s*18px;--ant-btn-border-color:\s*var\(--control-border\);inset-block-start:5px;--ant-btn-bg-color-hover:\s*color-mix\(/,
  );
  assert.match(css, /\.overtime-screenshot\{[^}]*block-size:96px/);
  assert.match(
    css,
    /\.overtime-screenshot\[data-has-image=(?:"false"|false)\]\{[^}]*justify-content:center;align-content:center/,
  );
  assert.match(
    css,
    /\.overtime-screenshot\[data-has-image=(?:"false"|false)\] :is\(\.overtime-image-picker,\s*\.overtime-image-paste\)\{[^}]*height:52px;aspect-ratio:1\.414213562\s*\/\s*1/,
  );
  assert.match(
    css,
    /\.overtime-image-picker\.ant-btn:hover:not\(:disabled,\s*\.ant-btn-loading\)\{--control-border:\s*var\(--ui-accent\);--ant-btn-bg-color-hover:\s*var\(--accent-light\)/,
  );
  assert.match(
    css,
    /\.overtime-image-paste\{[^}]*box-shadow:0 2px 0 var\(--control-border\)/,
  );
  assert.match(
    css,
    /\.overtime-image-thumbnail\{[^}]*object-fit:contain;object-position:center/,
  );
  assert(
    css.includes(".overtime-form-content{") &&
      css.includes("overflow:hidden auto"),
  );
  const footerStyle = /\.overtime-form-footer\{([^}]+)\}/.exec(css);
  assert(footerStyle && !footerStyle[1].includes("border-top"));
  assert.match(css, /\.overtime-form-footer \.warnings\{text-align:end/);
  assert.match(
    css,
    /\.overtime-form-footer \.warnings\[data-template-error\]\{white-space:nowrap;overflow:hidden;text-overflow:ellipsis/,
  );
  assert(css.includes(".overtime-form textarea.overtime-reason{resize:none}"));
  assert.match(
    css,
    /\.overtime-screenshot\[aria-invalid=(?:"true"|true)\]\{border-color:var\(--ui-danger\)/,
  );
  assert(
    css.includes(
      ".overtime-completion-mark[data-complete=true]{color:var(--ui-badge-success-text)}",
    ),
  );
  assert(
    css.includes(
      ".overtime-caption{display:inline-flex;align-items:baseline;gap:6px}",
    ),
  );
  assert.match(
    css,
    /\.overtime-completion-mark\{position:relative;inset-block-start:4px;[^}]*width:20px;height:20px/,
  );
  assert(!css.includes(".overtime-back"));
  const calendarCss = fs.readFileSync(
    path.join(site, "assets/css/site.css"),
    "utf8",
  );
  const calendarRules = require("postcss").parse(calendarCss).nodes;
  const trigger = calendarRules.find(
    ({ selector }) =>
      selector === ".calendar .day .overtime-application-trigger",
  );
  assert(
    trigger?.nodes.some(
      ({ prop, value }) => prop === "opacity" && value === "0",
    ),
  );
  assert(
    trigger?.nodes.some(
      ({ prop, value }) => prop === "pointer-events" && value === "none",
    ),
  );
  const selectedTrigger =
    ".calendar.is-overtime-applying .day.selected .overtime-application-trigger";
  const hoverTrigger =
    ".calendar:not(.is-overtime-applying) .day:is(:hover,:focus-within) .overtime-application-trigger";
  const visibleTriggerRules = calendarRules.filter(
    ({ selector, nodes }) =>
      selector?.includes(".overtime-application-trigger") &&
      nodes.some(({ prop, value }) => prop === "opacity" && value === "1"),
  );
  assert.deepEqual(
    visibleTriggerRules.flatMap(({ selectors }) => selectors).sort(),
    [selectedTrigger, hoverTrigger].sort(),
  );
  assert(
    visibleTriggerRules.every(({ nodes }) =>
      nodes.every(({ prop }) => prop !== "pointer-events"),
    ),
  );
  const triggerFocus = calendarRules.find(
    ({ selector }) =>
      selector === ".calendar .day .overtime-application-trigger:focus-visible",
  );
  assert(
    triggerFocus?.nodes.some(
      ({ prop, value }) => prop === "outline" && ["0", "none"].includes(value),
    ),
  );
  const dimmed = calendarRules.find(({ selector }) =>
    selector?.includes(".is-overtime-applying>.day:not(.selected):not("),
  );
  assert(
    dimmed?.selector.includes(
      "[data-overtime-average-source]:has(.day-average-value)",
    ),
  );
  assert(
    dimmed.nodes.some(
      ({ prop, value }) => prop === "opacity" && value === "var(--day-opacity)",
    ),
  );
  const sourceLayers = calendarRules.filter(
    ({ selector }) =>
      selector?.includes(".is-overtime-applying") &&
      selector.includes("[data-overtime-average-source]"),
  );
  assert(
    sourceLayers.some(({ nodes }) =>
      nodes.some(
        ({ prop, value }) => prop === "border-color" && value === "transparent",
      ),
    ),
  );
  const wash = sourceLayers.find(
    ({ selector }) =>
      selector.endsWith(".day-footer:after") ||
      selector.endsWith(".day-footer::after"),
  );
  const number = sourceLayers.find(({ selector }) =>
    selector.endsWith(" .day-average-value"),
  );
  const zIndex = (rule) =>
    Number(rule?.nodes.find(({ prop }) => prop === "z-index")?.value);
  assert(
    zIndex(number) > zIndex(wash),
    "The original average is painted above the dimmed card",
  );
  const catalog = fs.readFileSync(
    path.join(site, "assets/js/locales/runtime/zh-CN.js"),
    "utf8",
  );
  for (const label of ["平均工时", "加班时间段", "项目组"])
    assert(catalog.includes(JSON.stringify(label)), "Published label " + label);
  for (const [key, label] of Object.entries({
    employeeTab: "姓名",
    projectTab: "项目",
    projectNameShort: "项目名称",
    expectedHoursLabel: " - 预计{hours}h",
    templateParseError: "模板解析错误 · {reason}",
    replaceTemplate: "更换模板",
    missingScreenshot: "缺少 {{requirementScreenshot}}",
    officeLocationShort: "地点",
    overtimeContentShort: "延长服务原因",
    requirementScreenshot: "指令性截图",
    close: "关闭申报加班",
    imageOr: "或者",
  })) {
    assert(
      catalog.includes(
        `${JSON.stringify("overtime." + key)}:${JSON.stringify(label)}`,
      ),
    );
  }
  assert(!catalog.includes("模板占位符说明"));
  assert(!catalog.includes("尚未载入模板"));
  const shell = { self: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(site, "offline-shell.js"), "utf8"),
    shell,
  );
  for (const entry of [form, template, chunk])
    assert(
      shell.self.WORKTIME_SHELL.assets.includes("workspace/" + entry.file),
      "offline cache includes " + entry.src,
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
    atob,
    Blob,
    TextDecoder,
    TextEncoder,
    setTimeout,
    clearTimeout,
    console,
  });
  vm.runInContext("self = globalThis", context);
  const directory = path.join(site, "assets/js/ui/file-chunks");
  let bundledDefault = false;
  for (const file of fs
    .readdirSync(directory)
    .filter((name) => name.endsWith(".js"))) {
    const source = fs.readFileSync(path.join(directory, file), "utf8");
    bundledDefault ||= source.includes(encodedWorkbook);
    vm.runInContext(source, context, { filename: file });
  }
  assert(
    bundledDefault,
    "the file-compatible bundle includes the default workbook",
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
  const chunkId = (source) =>
    require("node:crypto")
      .createHash("sha256")
      .update(source)
      .digest("hex")
      .slice(0, 16);
  const bundledTemplate = execute(chunkId("src/overtime/default-template.ts"));
  assert.deepEqual(
    Buffer.from(bundledTemplate.defaultTemplate.bytes),
    defaultWorkbook,
  );
  const id = chunkId("src/overtime/template.ts");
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
  applicationDefaultsTests();
  await navigationTests();
  chatScreenshotTests();
  await ocrProgressTests(false);
  await ocrProgressTests(false, true);
  await ocrProgressTests(true);
  await ocrWarmFailureAndCancellationTests();
  await ocrModelBytesTests();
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
