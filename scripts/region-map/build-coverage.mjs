/**
 * Builds webfrontend/htmlauth/region-coverage.json (region map: which operator covers which district)
 * from one file per provider, data/coverage/<provider>.json:
 *   { "provider": "<id>", "operators": [{ "key": "<LocationHint.operator>", "title": "...",
 *     "areas": [{ "ags": "<district AGS>", "part": ["only these municipalities"] }] }] }
 * A new provider adds its own file - no shared list to edit. Run: npm run build:coverage
 * (test-ts/region-map.spec.ts fails when the generated file is out of date).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function buildCoverage() {
  const dir = path.join(root, "data", "coverage");
  const operators = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf-8"));
    if (`${d.provider}.json` !== f) throw new Error(`${f}: "provider" must match the file name`);
    for (const op of d.operators ?? []) operators.push({ provider: d.provider, ...op });
  }
  return {
    _comment:
      "GENERATED from data/coverage/<provider>.json by scripts/region-map/build-coverage.mjs - do not edit. " +
      "Which operator covers which district (AGS, BKG VG2500); 'part' = only these municipalities. " +
      "Derived from the providers' live place lists matched against the official municipality register, hand-checked.",
    operators,
  };
}

export const COVERAGE_FILE = path.join(root, "webfrontend", "htmlauth", "region-coverage.json");

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = buildCoverage();
  fs.writeFileSync(COVERAGE_FILE, JSON.stringify(out, null, 1) + "\n");
  console.log(`${out.operators.length} operators -> ${COVERAGE_FILE}`);
}
