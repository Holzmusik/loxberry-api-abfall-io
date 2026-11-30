/**
 * Builds webfrontend/htmlauth/region-map.json (district outlines for the region map on the
 * Location tab) from the official BKG "VG2500" administrative boundaries.
 *
 *   1. Download + unzip https://daten.gdz.bkg.bund.de/produkte/vg/vg2500/aktuell/vg2500_01-01-<year>.utm32s.shape.zip
 *   2. node scripts/region-map/build-district-map.mjs <path to the unzipped vg2500/ folder>
 *
 * Licence of the source data: Datenlizenz Deutschland – Namensnennung – Version 2.0,
 * "© GeoBasis-DE / BKG (2026)" — the attribution is shown under the map.
 * Uses mapshaper (npx, pinned) for topology-preserving simplification.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = process.argv[2];
if (!src || !fs.existsSync(path.join(src, "VG2500_KRS.shp"))) {
  console.error("usage: node build-district-map.mjs <folder containing VG2500_KRS.shp and VG2500_LAN.shp>");
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "abfallio-map-"));
const svgFile = path.join(tmp, "de.svg");
execFileSync(
  "npx",
  [
    "--yes", "mapshaper@0.6.102",
    "-i", path.join(src, "VG2500_KRS.shp"), path.join(src, "VG2500_LAN.shp"), "combine-files",
    "-filter-fields", "AGS,GEN,BEZ", "target=VG2500_KRS",
    // States consist of land + water (Wadden Sea, Lake Constance) parts: merge them, otherwise
    // the coastline would show up as a state border.
    "-filter", "GF==9", "target=VG2500_LAN",
    "-dissolve", "SN_L", "target=VG2500_LAN",
    "-simplify", "10%", "weighted", "keep-shapes", "target=*",
    "-innerlines", "target=VG2500_LAN", "+", "name=laender",
    "-o", svgFile, "format=svg", "target=VG2500_KRS,laender", "width=1000", "margin=4",
    "id-field=AGS", "svg-data=GEN,BEZ", "precision=0.1",
  ],
  { stdio: "inherit", shell: process.platform === "win32" },
);
const svg = fs.readFileSync(svgFile, "utf8");
const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
const kreise = [];
const pathRx = /<path d="([^"]+)"(?: fill-rule="evenodd")? id="(\d{5})" data-gen="([^"]*)" data-bez="([^"]*)"\/>/g;
for (const m of svg.matchAll(pathRx)) {
  kreise.push({ ags: m[2], name: decode(m[3]), type: decode(m[4]), d: compact(m[1]) });
}
const lanGroup = /<g id="laender"[^>]*>([\s\S]*?)<\/g>/.exec(svg);
const laender = lanGroup ? [...lanGroup[1].matchAll(/d="([^"]+)"/g)].map((m) => compact(m[1])).join(" ") : "";
if (kreise.length < 390) throw new Error(`only ${kreise.length} districts parsed`);
const out = {
  source: "© GeoBasis-DE / BKG (2026), dl-de/by-2-0, VG2500 (vereinfacht)",
  width: Number(vb[1]),
  height: Number(vb[2]),
  laender,
  kreise,
};
const target = path.join(root, "webfrontend/htmlauth/region-map.json");
fs.writeFileSync(target, JSON.stringify(out));
console.log(`${kreise.length} districts -> ${target} (${fs.statSync(target).size} bytes)`);

function decode(s) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}
/** "M 1 2 3 4 Z" -> "M1 2 3 4Z" (smaller, still valid path data). */
function compact(d) {
  return d.replace(/([MLZ]) /g, "$1").replace(/ Z/g, "Z").replace(/\s+/g, " ").trim();
}
