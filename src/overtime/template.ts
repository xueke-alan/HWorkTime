import JSZip from "jszip";
import { templateFields, type templateValues } from "./model";

const S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const P = "http://schemas.openxmlformats.org/package/2006/relationships";
const C = "http://schemas.openxmlformats.org/package/2006/content-types";
const X = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const EMU_PER_PIXEL = 9525;
const placeholders = [...templateFields, "department"] as const;
export type TemplateValues = ReturnType<typeof templateValues>;
export interface Screenshot {
  bytes: Uint8Array;
  width: number;
  height: number;
}
export class TemplateError extends Error {
  constructor(
    public code: string,
    public detail = "",
    public location = "",
  ) {
    super(code);
  }
}

const elements = (node: Document | Element, ns: string, name: string) =>
  Array.from(node.getElementsByTagNameNS(ns, name));
function parse(xml: string, part = "") {
  if (xml.length > 10 * 1024 * 1024 || /<!DOCTYPE/i.test(xml))
    throw new TemplateError("invalidTemplate", "", part);
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (
    document.getElementsByTagName("parsererror").length ||
    !document.documentElement
  )
    throw new TemplateError("invalidTemplate", "", part);
  return document;
}
const serialize = (document: Document) =>
  new XMLSerializer().serializeToString(document);
function relativePath(source: string, target: string) {
  const parts = target.startsWith("/") ? [] : source.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") {
      if (!parts.length) throw new TemplateError("invalidTemplate");
      parts.pop();
    } else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}
const relsPath = (path: string) => path.replace(/([^/]+)$/, "_rels/$1.rels");
function relationshipDocument() {
  return parse(`<Relationships xmlns="${P}"/>`);
}
function nextId(document: Document) {
  const ids = new Set(
    elements(document, P, "Relationship").map((r) => r.getAttribute("Id")),
  );
  let index = 1;
  while (ids.has("rId" + index)) index++;
  return "rId" + index;
}
function addRelationship(document: Document, type: string, target: string) {
  const id = nextId(document);
  const relation = document.createElementNS(P, "Relationship");
  relation.setAttribute("Id", id);
  relation.setAttribute("Type", R + "/" + type);
  relation.setAttribute("Target", target);
  document.documentElement.appendChild(relation);
  return id;
}
async function readXml(zip: JSZip, path: string) {
  const file = zip.file(path);
  if (!file) throw new TemplateError("invalidTemplate", "", path);
  return parse(await file.async("string"), path);
}
function textNodes(node: Element) {
  return elements(node, S, "t").filter((text) =>
    ["r", "si", "is"].includes((text.parentNode as Element).localName),
  );
}
function cellSource(cell: Element, strings: Element[]) {
  if (cell.getAttribute("t") !== "s") return elements(cell, S, "is")[0];
  const index = elements(cell, S, "v")[0]?.textContent;
  if (!index || !/^\d+$/.test(index) || !strings[Number(index)])
    throw new TemplateError("invalidTemplate");
  return strings[Number(index)];
}
function cellText(cell: Element, strings: Element[]) {
  if (elements(cell, S, "f").length) return "";
  const source = cellSource(cell, strings);
  return source
    ? textNodes(source)
        .map((t) => t.textContent || "")
        .join("")
    : "";
}
function setCellText(
  cell: Element,
  value: string,
  rich?: Element,
  values?: TemplateValues,
) {
  const document = cell.ownerDocument;
  const inline = document.createElementNS(S, "is");
  if (rich && values) {
    // Keep run formatting, including when Excel splits a token across runs.
    for (const child of Array.from(rich.childNodes))
      if (["r", "t"].includes((child as Element).localName))
        inline.appendChild(document.importNode(child, true));
    let offset = 0;
    const segments = textNodes(inline).map((node) => {
      const start = offset;
      offset += node.textContent?.length || 0;
      return { node, start, end: offset };
    });
    for (const match of [...value.matchAll(/{{\s*([^{}]+?)\s*}}/g)].reverse()) {
      const start = match.index!,
        end = start + match[0].length;
      for (const segment of segments) {
        if (segment.end <= start || segment.start >= end) continue;
        const text = segment.node.textContent || "";
        segment.node.textContent =
          text.slice(0, Math.max(0, start - segment.start)) +
          (start >= segment.start
            ? values[match[1] as keyof TemplateValues]
            : "") +
          text.slice(Math.min(segment.end, end) - segment.start);
      }
    }
  } else {
    const text = document.createElementNS(S, "t");
    text.textContent = value;
    inline.appendChild(text);
  }
  for (const text of textNodes(inline))
    text.setAttributeNS(
      "http://www.w3.org/XML/1998/namespace",
      "xml:space",
      "preserve",
    );
  for (const child of Array.from(cell.childNodes))
    if (["v", "is"].includes((child as Element).localName))
      cell.removeChild(child);
  cell.setAttribute("t", "inlineStr");
  cell.insertBefore(inline, elements(cell, S, "extLst")[0] || null);
}
function coordinate(reference: string) {
  const match = /^([A-Z]+)([1-9]\d*)$/.exec(reference);
  if (!match) throw new TemplateError("invalidTemplate");
  let column = 0;
  for (const character of match[1])
    column = column * 26 + character.charCodeAt(0) - 64;
  const row = Number(match[2]);
  if (column > 16384 || row > 1048576)
    throw new TemplateError("invalidTemplate");
  return { column: column - 1, row: row - 1 };
}

async function load(bytes: ArrayBuffer) {
  // Legacy Excel files and password-encrypted XLSX files both use this header.
  const compoundFileHeader = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  const header = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 8));
  if (compoundFileHeader.every((byte, index) => byte === header[index]))
    throw new TemplateError("templateEncryptedOrLegacy");
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  } catch {
    throw new TemplateError("templateArchive");
  }
  const contentTypes = await readXml(zip, "[Content_Types].xml");
  const workbookPath = "xl/workbook.xml";
  const workbook = await readXml(zip, workbookPath);
  if (
    workbook.documentElement.namespaceURI !== S ||
    workbook.documentElement.localName !== "workbook"
  )
    throw new TemplateError("invalidTemplate", "", workbookPath);
  const relations = await readXml(zip, "xl/_rels/workbook.xml.rels");
  const strings = zip.file("xl/sharedStrings.xml")
    ? elements(await readXml(zip, "xl/sharedStrings.xml"), S, "si")
    : [];
  const sheets: {
    path: string;
    document: Document;
    cells: { cell: Element; text: string; rich?: Element }[];
  }[] = [];
  let screenshots = 0;
  for (const sheet of elements(workbook, S, "sheet")) {
    const sheetName = sheet.getAttribute("name");
    const relation = elements(relations, P, "Relationship").find(
      (r) => r.getAttribute("Id") === sheet.getAttributeNS(R, "id"),
    );
    if (!relation || relation.getAttribute("TargetMode") === "External")
      throw new TemplateError("invalidTemplate", "", sheetName || workbookPath);
    // Chart sheets have no form cells and are retained byte-for-byte.
    if (relation.getAttribute("Type") !== R + "/worksheet") continue;
    const path = relativePath(
      workbookPath,
      relation.getAttribute("Target") || "",
    );
    const document = await readXml(zip, path);
    if (document.documentElement.namespaceURI !== S)
      throw new TemplateError("invalidTemplate", "", sheetName || path);
    const cells = [];
    for (const cell of elements(document, S, "c")) {
      const text = cellText(cell, strings);
      const matches = [...text.matchAll(/{{\s*([^{}]+?)\s*}}/g)];
      if (!matches.length) continue;
      const location = `${sheetName || path}!${cell.getAttribute("r") || "?"}`;
      for (const match of matches) {
        if (!placeholders.includes(match[1] as (typeof placeholders)[number]))
          throw new TemplateError("unknownPlaceholder", match[1], location);
        if (match[1] === "requirementScreenshot") {
          if (text.trim() !== match[0])
            throw new TemplateError("screenshotCell", "", location);
          coordinate(cell.getAttribute("r") || "");
          screenshots++;
        }
      }
      cells.push({ cell, text, rich: cellSource(cell, strings) });
    }
    sheets.push({ path, document, cells });
  }
  if (!screenshots) throw new TemplateError("missingScreenshot");
  return { zip, sheets, contentTypes };
}

export async function inspectTemplate(bytes: ArrayBuffer) {
  await load(bytes);
}

function imageBox(document: Document, reference: string) {
  const start = coordinate(reference);
  let end = start;
  for (const merge of elements(document, S, "mergeCell")) {
    const [first, last] = (merge.getAttribute("ref") || "").split(":");
    const from = coordinate(first),
      to = coordinate(last || first);
    if (
      start.column >= from.column &&
      start.column <= to.column &&
      start.row >= from.row &&
      start.row <= to.row
    ) {
      Object.assign(start, from);
      end = to;
      break;
    }
  }
  const format = elements(document, S, "sheetFormatPr")[0];
  const defaultWidth = Number(format?.getAttribute("defaultColWidth") || 8.43);
  const defaultHeight = Number(format?.getAttribute("defaultRowHeight") || 15);
  const columns = elements(document, S, "col");
  const rows = elements(document, S, "row");
  let width = 0,
    height = 0;
  const columnWidths: number[] = [],
    rowHeights: number[] = [];
  for (let c = start.column; c <= end.column; c++) {
    const column = columns.find(
      (col) =>
        Number(col.getAttribute("min")) <= c + 1 &&
        Number(col.getAttribute("max")) >= c + 1,
    );
    const chars = Number(column?.getAttribute("width") || defaultWidth);
    const pixels =
      column?.getAttribute("hidden") === "1"
        ? 0
        : Math.floor(chars < 1 ? chars * 12 : chars * 7 + 5);
    width += pixels;
    columnWidths.push(pixels);
  }
  for (let r = start.row; r <= end.row; r++) {
    const row = rows.find((row) => Number(row.getAttribute("r")) === r + 1);
    const pixels =
      row?.getAttribute("hidden") === "1"
        ? 0
        : (Number(row?.getAttribute("ht") || defaultHeight) * 96) / 72;
    height += pixels;
    rowHeights.push(pixels);
  }
  if (width <= 0 || height <= 0) throw new TemplateError("screenshotCell");
  return { ...start, width, height, columnWidths, rowHeights };
}

function anchorOffset(offset: number, dimensions: number[]) {
  let index = 0;
  while (
    index < dimensions.length - 1 &&
    offset >= Math.round(dimensions[index] * EMU_PER_PIXEL)
  ) {
    offset -= Math.round(dimensions[index] * EMU_PER_PIXEL);
    index++;
  }
  return { index, offset };
}

async function embed(
  zip: JSZip,
  sheetPath: string,
  sheet: Document,
  cell: Element,
  image: Screenshot,
  mediaPath: string,
  contentTypes: Document,
) {
  const sheetRelsPath = relsPath(sheetPath);
  const sheetRels = zip.file(sheetRelsPath)
    ? await readXml(zip, sheetRelsPath)
    : relationshipDocument();
  let drawing = elements(sheet, S, "drawing")[0];
  let drawingPath: string, drawingDocument: Document;
  if (drawing) {
    const relation = elements(sheetRels, P, "Relationship").find(
      (r) => r.getAttribute("Id") === drawing.getAttributeNS(R, "id"),
    );
    if (!relation || relation.getAttribute("TargetMode") === "External")
      throw new TemplateError("invalidTemplate");
    drawingPath = relativePath(
      sheetPath,
      relation.getAttribute("Target") || "",
    );
    drawingDocument = await readXml(zip, drawingPath);
  } else {
    let index = 1;
    while (zip.file(`xl/drawings/overtime${index}.xml`)) index++;
    drawingPath = `xl/drawings/overtime${index}.xml`;
    drawingDocument = parse(`<xdr:wsDr xmlns:xdr="${X}" xmlns:a="${A}"/>`);
    drawing = sheet.createElementNS(S, "drawing");
    drawing.setAttributeNS(
      R,
      "r:id",
      addRelationship(sheetRels, "drawing", "/" + drawingPath),
    );
    const following = Array.from(sheet.documentElement.childNodes).find(
      (child) =>
        [
          "legacyDrawing",
          "legacyDrawingHF",
          "picture",
          "oleObjects",
          "controls",
          "webPublishItems",
          "tableParts",
          "extLst",
        ].includes((child as Element).localName),
    );
    sheet.documentElement.insertBefore(drawing, following || null);
    const override = contentTypes.createElementNS(C, "Override");
    override.setAttribute("PartName", "/" + drawingPath);
    override.setAttribute(
      "ContentType",
      "application/vnd.openxmlformats-officedocument.drawing+xml",
    );
    contentTypes.documentElement.appendChild(override);
  }
  const drawingRelsPath = relsPath(drawingPath);
  const drawingRels = zip.file(drawingRelsPath)
    ? await readXml(zip, drawingRelsPath)
    : relationshipDocument();
  const imageId = addRelationship(drawingRels, "image", "/" + mediaPath);
  const ids = elements(drawingDocument, X, "cNvPr").map(
    (element) => Number(element.getAttribute("id")) || 0,
  );
  const pictureId = Math.max(0, ...ids) + 1;
  const box = imageBox(sheet, cell.getAttribute("r") || "");
  // Leave room for the top and bottom borders, with smaller gaps in short rows.
  const boxHeight = Math.round(box.height * EMU_PER_PIXEL);
  const rowInset = Math.min(2 * EMU_PER_PIXEL, Math.floor(boxHeight / 10));
  const height = Math.max(1, boxHeight - 2 * rowInset);
  const width = Math.max(1, Math.round((image.width / image.height) * height));
  const col = anchorOffset(
    Math.max(0, Math.round((box.width * EMU_PER_PIXEL - width) / 2)),
    box.columnWidths,
  );
  const row = anchorOffset(rowInset, box.rowHeights);
  const anchor = parse(
    `<xdr:oneCellAnchor xmlns:xdr="${X}" xmlns:a="${A}" xmlns:r="${R}"><xdr:from><xdr:col>${box.column + col.index}</xdr:col><xdr:colOff>${col.offset}</xdr:colOff><xdr:row>${box.row + row.index}</xdr:row><xdr:rowOff>${row.offset}</xdr:rowOff></xdr:from><xdr:ext cx="${width}" cy="${height}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${pictureId}" name="Overtime screenshot ${pictureId}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${imageId}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`,
  );
  drawingDocument.documentElement.appendChild(
    drawingDocument.importNode(anchor.documentElement, true),
  );
  zip.file(sheetRelsPath, serialize(sheetRels));
  zip.file(drawingPath, serialize(drawingDocument));
  zip.file(drawingRelsPath, serialize(drawingRels));
}

export async function fillTemplate(
  bytes: ArrayBuffer,
  values: TemplateValues,
  screenshot: Screenshot,
) {
  if (
    !Number.isFinite(screenshot.width) ||
    !Number.isFinite(screenshot.height) ||
    screenshot.width <= 0 ||
    screenshot.height <= 0
  )
    throw new TemplateError("invalidImage");
  const { zip, sheets, contentTypes } = await load(bytes);
  let index = 1;
  while (zip.file(`xl/media/overtime${index}.png`)) index++;
  const mediaPath = `xl/media/overtime${index}.png`;
  zip.file(mediaPath, screenshot.bytes);
  if (
    !elements(contentTypes, C, "Default").some(
      (entry) => entry.getAttribute("Extension")?.toLowerCase() === "png",
    )
  ) {
    const png = contentTypes.createElementNS(C, "Default");
    png.setAttribute("Extension", "png");
    png.setAttribute("ContentType", "image/png");
    contentTypes.documentElement.appendChild(png);
  }
  for (const { path, document, cells } of sheets) {
    for (const { cell, text, rich } of cells) {
      if (/{{\s*requirementScreenshot\s*}}/.test(text)) {
        await embed(
          zip,
          path,
          document,
          cell,
          screenshot,
          mediaPath,
          contentTypes,
        );
        setCellText(cell, "");
      } else {
        setCellText(cell, text, rich, values);
      }
    }
    if (cells.length) zip.file(path, serialize(document));
  }
  zip.file("[Content_Types].xml", serialize(contentTypes));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
