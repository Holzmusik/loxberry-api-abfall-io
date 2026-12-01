import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, "..");

const TEMPLATE_PATH = path.join(root, "docs", "templates", "wiki.dokuwiki.tpl");
const CHANGELOG_PATH = path.join(root, "CHANGELOG.md");
const SERVICE_MAP_PATH = path.join(root, "data", "abfallio-service-map.json");
const UNAVAILABLE_PATH = path.join(root, "data", "abfallio-unavailable.json");
const COVERAGE_DIR = path.join(root, "data", "coverage");
const REGION_MAP_PATH = path.join(root, "webfrontend", "htmlauth", "region-map.json");
const OUTPUT_PATH = path.join(root, "docs", "WIKI_DOKUWIKI_START.txt");
const SCREENSHOT_BASE =
  "https://raw.githubusercontent.com/Holzmusik/loxberry-api-abfall-io/fork/docs/wiki-assets";

/** Data sources in the order of the Location tab (abfall.io is listed from the service map, with keys). */
export const SOURCES = [
  { id: "abfallio", name: "api.abfall.io" },
  { id: "hausmuell", name: "hausmuell.info (ATURIS)" },
  { id: "muellabfuhr", name: "Müllabfuhr Deutschland" },
  { id: "awido", name: "AWIDO / cubefour" },
  { id: "offizium", name: "Abfuhr-Wecker / offizium" },
  { id: "jumomind", name: "Jumomind / MyMüll" },
  { id: "abfallnavi", name: "AbfallNavi / regio iT" },
  { id: "lobbe", name: "Lobbe App" },
];

export function parseVersionsFromChangelog(changelog, maxVersions = 5) {
  const lines = changelog.split(/\r?\n/);
  const sections = [];
  let current = null;
  for (const line of lines) {
    const m = line.match(/^##?\s+\[?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)\]?\s*/);
    if (m) {
      if (current) sections.push(current);
      current = { version: m[1], bullets: [] };
      continue;
    }
    if (!current) continue;
    const b = line.match(/^\*\s+(.+)/);
    if (b) {
      const text = b[1]
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
        .replace(/`/g, "''")
        .trim();
      if (text) current.bullets.push(text);
    }
  }
  if (current) sections.push(current);
  return sections.slice(0, maxVersions);
}

export function renderVersionHistory(changelogText) {
  const versions = parseVersionsFromChangelog(changelogText);
  if (versions.length === 0) {
    return "**Version History nicht verfügbar**\n\n  * Bitte CHANGELOG.md prüfen.";
  }
  const out = [];
  for (const v of versions) {
    out.push(`**Version ${v.version}**`);
    out.push("");
    if (v.bullets.length === 0) {
      out.push("  * Details siehe CHANGELOG.md");
    } else {
      for (const b of v.bullets.slice(0, 8)) {
        out.push(`  * ${b}`);
      }
    }
    out.push("");
  }
  return out.join("\n").trimEnd();
}

function normalizeEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const title = typeof entry.title === "string" ? entry.title.trim() : "";
  const url = typeof entry.url === "string" ? entry.url.trim() : "";
  const serviceId = typeof entry.service_id === "string" ? entry.service_id.trim().toLowerCase() : "";
  if (!title || !url || !/^[a-f0-9]{32}$/.test(serviceId)) return null;
  return { title, url, service_id: serviceId };
}

export function parseAndSortRegions(jsonText, unavailableText = "") {
  const rows = JSON.parse(jsonText);
  if (!Array.isArray(rows)) throw new Error("Service map is not an array.");
  // keys that do not work (rejected / bound to the operator's website) are not offered in the plugin either
  const dead = new Set();
  if (unavailableText) {
    for (const k of JSON.parse(unavailableText).keys ?? []) {
      if (k && typeof k.service_id === "string") dead.add(k.service_id.toLowerCase());
    }
  }
  const byId = new Map();
  for (const row of rows) {
    const normalized = normalizeEntry(row);
    if (!normalized || dead.has(normalized.service_id)) continue;
    byId.set(normalized.service_id, normalized);
  }
  return [...byId.values()].sort((a, b) => a.title.localeCompare(b.title, "de"));
}

export function renderRegionList(entries) {
  if (entries.length === 0) {
    return "  * Keine Regionen verfügbar.";
  }
  return entries
    .map((entry) => `  * [[${entry.url}|${entry.title}]] (Service-ID: ''${entry.service_id}'')`)
    .join("\n");
}

/** Operators of one contract data source with their districts (from data/coverage/<id>.json, as on the map). */
export function renderCoverageList(coverage, districtNames) {
  const ops = [...(coverage?.operators ?? [])].sort((a, b) => String(a.title).localeCompare(String(b.title), "de"));
  return ops
    .map((op) => {
      const areas = (op.areas ?? [])
        .map((a) => {
          const n = districtNames[a.ags];
          if (!n) return "";
          // a single municipality named like its district (city of the same name) adds nothing
          const part = Array.isArray(a.part) && !(a.part.length === 1 && a.part[0] === n) ? a.part : [];
          return part.length ? `${n} (${part.join(", ")})` : n;
        })
        .filter(Boolean);
      const title = String(op.title).trim();
      // skip the district list when the title already names the only district
      const same = areas.length === 1 && !areas[0].includes("(") && title.includes(areas[0]);
      return `  * ${title}${areas.length && !same ? ` — ${areas.join("; ")}` : ""}`;
    })
    .join("\n");
}

export function renderSourcesList({ regions, coverages, districtNames }) {
  const out = [];
  for (const src of SOURCES) {
    if (src.id === "abfallio") {
      out.push(`==== ${src.name} (${regions.length}) ====`, "", renderRegionList(regions), "");
      continue;
    }
    const cov = coverages[src.id];
    if (!cov || !(cov.operators ?? []).length) continue;
    out.push(`==== ${src.name} (${cov.operators.length}) ====`, "", renderCoverageList(cov, districtNames), "");
  }
  out.push(
    "==== Eigener Kalender-Link (ICS/iCal) ====",
    "",
    "  * Jeder Entsorger, der auf seiner Webseite einen Kalender zum Abonnieren anbietet (Stichworte „Abonnieren“, „iCal“, „ICS“, „In Kalender übernehmen“).",
  );
  return out.join("\n").trimEnd();
}

export function countOperators({ regions, coverages }) {
  return SOURCES.reduce(
    (n, src) => n + (src.id === "abfallio" ? regions.length : (coverages[src.id]?.operators ?? []).length),
    0,
  );
}

export function generateWikiDoc({ templateText, changelogText, serviceMapText, unavailableText = "", coverages = {}, districtNames = {} }) {
  const versions = renderVersionHistory(changelogText);
  const regions = parseAndSortRegions(serviceMapText, unavailableText);
  const regionsList = renderRegionList(regions);
  const sourcesList = renderSourcesList({ regions, coverages, districtNames });
  const operatorCount = countOperators({ regions, coverages });

  const screenshotGallery = [
    "  * Übersicht / Status:",
    `{{${SCREENSHOT_BASE}/abfallio-status-de.jpg?900|Plugin Status (Deutsch)}}`,
    "",
    "  * Standort / Karte und Adresse:",
    `{{${SCREENSHOT_BASE}/abfallio-location-de.jpg?900|Plugin Standort (Deutsch)}}`,
    "",
    "  * Einstellungen (inkl. MQTT):",
    `{{${SCREENSHOT_BASE}/abfallio-settings-de.jpg?900|Plugin Einstellungen (Deutsch)}}`,
  ].join("\n");

  return templateText
    .replaceAll("{{VERSION_HISTORY}}", versions)
    .replaceAll("{{SUPPORTED_REGION_COUNT}}", String(regions.length))
    .replaceAll("{{SUPPORTED_REGIONS_LIST}}", regionsList)
    .replaceAll("{{SUPPORTED_OPERATOR_COUNT}}", String(operatorCount))
    .replaceAll("{{SUPPORTED_SOURCES_LIST}}", sourcesList)
    .replaceAll("{{SCREENSHOT_GALLERY}}", screenshotGallery);
}

export function run() {
  const templateText = fs.readFileSync(TEMPLATE_PATH, "utf-8");
  const changelogText = fs.readFileSync(CHANGELOG_PATH, "utf-8");
  const serviceMapText = fs.readFileSync(SERVICE_MAP_PATH, "utf-8");
  const unavailableText = fs.existsSync(UNAVAILABLE_PATH) ? fs.readFileSync(UNAVAILABLE_PATH, "utf-8") : "";
  const coverages = {};
  for (const src of SOURCES) {
    const f = path.join(COVERAGE_DIR, `${src.id}.json`);
    if (fs.existsSync(f)) coverages[src.id] = JSON.parse(fs.readFileSync(f, "utf-8"));
  }
  const districtNames = {};
  for (const k of JSON.parse(fs.readFileSync(REGION_MAP_PATH, "utf-8")).kreise ?? []) districtNames[k.ags] = k.name;
  const out = generateWikiDoc({ templateText, changelogText, serviceMapText, unavailableText, coverages, districtNames });
  fs.writeFileSync(OUTPUT_PATH, `${out.trimEnd()}\n`, "utf-8");
  const regions = parseAndSortRegions(serviceMapText, unavailableText);
  console.log(
    `Generated ${path.relative(root, OUTPUT_PATH)}: ${countOperators({ regions, coverages })} operators, ${regions.length} abfall.io regions.`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  run();
}
