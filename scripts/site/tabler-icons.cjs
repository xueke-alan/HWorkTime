"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { games } = require("../lib/game-manifest.cjs");
const catalog = { ...require("../../assets/icons/tabler.json") };
for (const [id, { icon }] of games) {
  if (Object.hasOwn(catalog, id)) throw Error(`${id}: duplicate icon ID`);
  catalog[id] = icon;
}
const controlIconCatalog = Object.fromEntries(
  [
    "caret-down",
    "check",
    "close",
    "error",
    "info",
    "more-horiz",
    "add",
    "progress-activity",
    "warning",
  ].map((id) => [id, catalog[id]]),
);

// Place drawing attributes inside each symbol: parent SVGs include custom
// progress rings and may use a different fill, stroke or coordinate system.
const outlineAttributes =
  'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

function drawingAttributes(glyph) {
  return glyph.startsWith("filled/")
    ? 'fill="currentColor" stroke="none"'
    : outlineAttributes;
}

function iconBody(glyph) {
  const asset = glyph.includes("/") ? glyph : `outline/${glyph}`;
  const svg = fs.readFileSync(
    glyph.startsWith("games/")
      ? path.join(__dirname, "../../assets/icons", glyph + ".svg")
      : require.resolve(`@tabler/icons/${asset}.svg`),
    "utf8",
  );
  const match =
    /^<svg\b[^>]*viewBox="0 0 24 24"[^>]*>([\s\S]+)<\/svg>\s*$/.exec(svg);
  if (!match) throw Error("Unexpected icon SVG for " + glyph);
  return match[1].trim().replace(/\r\n/g, "\n");
}

function symbolBody(glyph) {
  return `<g ${drawingAttributes(glyph)}>${iconBody(glyph)}</g>`;
}

function iconSymbols(entries = catalog) {
  return Object.entries(entries).map(([id, glyph]) => {
    try {
      return ` <symbol id="icon-${id}" viewBox="0 0 24 24">${symbolBody(glyph)}</symbol>`;
    } catch (error) {
      throw Error(`${id}: invalid icon ${glyph}`, { cause: error });
    }
  });
}

function standaloneIcon(glyph) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" ${drawingAttributes(glyph)}>${iconBody(glyph)}</svg>\n`;
}

module.exports = {
  catalog,
  iconBody,
  symbolBody,
  iconSymbols,
  standaloneIcon,
  controlIconCatalog,
};
