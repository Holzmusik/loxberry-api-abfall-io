import { expect } from "chai";
import fs from "node:fs";
import path from "node:path";
import { AWIDO_CUSTOMERS } from "../src-ts/lib/awido-service.js";
import { HAUSMUELL_PROVIDERS } from "../src-ts/lib/hausmuell-service.js";
import { OFFIZIUM_INSTANCES } from "../src-ts/lib/offizium-service.js";
import { ABFALLNAVI_SERVICES } from "../src-ts/lib/providers/abfallnavi.js";
import { JUMOMIND_SERVICES } from "../src-ts/lib/providers/jumomind.js";
import { clearServiceMapCacheForTests, loadServiceMap, loadUnavailableServiceKeys, searchServiceRegions } from "../src-ts/lib/service-map.js";

const root = path.resolve(__dirname, "..");
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));

interface Area { ags: string; part?: string[] }
interface Operator { provider: string; key: string; title: string; areas: Area[] }

describe("region map (Location tab)", () => {
  const geo = read("webfrontend/htmlauth/region-map.json") as { width: number; height: number; laender: string; kreise: { ags: string; name: string; d: string }[] };
  const cov = read("webfrontend/htmlauth/region-coverage.json") as { operators: Operator[] };
  const serviceMap = read("data/abfallio-service-map.json") as { service_id: string }[];
  const agsSet = new Set(geo.kreise.map((k) => k.ags));

  it("region-coverage.json is up to date with data/coverage/<provider>.json (npm run build:coverage)", async () => {
    const { buildCoverage } = (await import("../scripts/region-map/build-coverage.mjs")) as { buildCoverage: () => unknown };
    expect(JSON.parse(JSON.stringify(buildCoverage()))).to.deep.equal(cov);
  });

  it("has every German district with path data", () => {
    expect(geo.kreise.length).to.be.at.least(395);
    expect(agsSet.size).to.equal(geo.kreise.length);
    for (const k of geo.kreise) {
      expect(k.ags).to.match(/^\d{5}$/);
      expect(k.name).to.be.a("string").and.not.empty;
      expect(k.d).to.match(/^M[\d.]/);
    }
    expect(geo.laender).to.match(/^M/);
  });

  it("only points to districts that exist on the map", () => {
    for (const op of cov.operators) {
      expect(op.areas, op.title).to.not.be.empty;
      for (const a of op.areas) {
        expect(agsSet.has(a.ags), `${op.title} -> ${a.ags}`).to.equal(true);
        if (a.part) expect(a.part, op.title).to.not.be.empty;
      }
    }
  });

  it("has a place search index for (almost) every district", () => {
    const places = read("webfrontend/htmlauth/region-places.json") as Record<string, string[]>;
    const keys = Object.keys(places);
    expect(keys.length).to.be.at.least(395);
    for (const a of keys) expect(agsSet.has(a), a).to.equal(true);
    expect(places["16066"]).to.include("Ellingshausen");
    expect(places["16066"]).to.include("Wolfmannshausen|Grabfeld");
  });

  it("only offers keys the data-source dropdowns actually contain", () => {
    const known: Record<string, Set<string>> = {
      abfallio: new Set(serviceMap.map((e) => e.service_id.toLowerCase())),
      hausmuell: new Set(HAUSMUELL_PROVIDERS.map((p) => p.subdomain)),
      awido: new Set(AWIDO_CUSTOMERS.map((c) => c.customer)),
      offizium: new Set(OFFIZIUM_INSTANCES.map((i) => i.id)),
      jumomind: new Set(JUMOMIND_SERVICES.map((j) => j.service)),
      abfallnavi: new Set(ABFALLNAVI_SERVICES.map((a) => a.service)),
      lobbe: new Set(["1", "2"]), // federal-state ids of lobbe.app (Hessen, Nordrhein-Westfalen)
    };
    for (const op of cov.operators) {
      if (op.provider === "muellabfuhr") {
        // Mandator ids come live from the portal; only the format can be checked offline.
        expect(op.key, op.title).to.match(/^\d+$/);
        continue;
      }
      expect(known[op.provider], `unknown provider ${op.provider}`).to.exist;
      expect(known[op.provider].has(String(op.key).toLowerCase()), `${op.provider}:${op.key} (${op.title})`).to.equal(true);
    }
  });

  it("never puts a known-unavailable abfall.io key on the map or in the region search", () => {
    const blocked = loadUnavailableServiceKeys(path.join(root, "data", "abfallio-unavailable.json"));
    expect(blocked.size).to.be.at.least(10);
    for (const op of cov.operators) {
      if (op.provider === "abfallio") expect(blocked.has(op.key.toLowerCase()), op.title).to.equal(false);
    }
    clearServiceMapCacheForTests();
    const ids = loadServiceMap().map((e) => e.service_id.toLowerCase());
    for (const k of blocked) expect(ids, k).to.not.include(k);
    // the replacement keys found on the operators' calendar pages are offered instead
    expect(searchServiceRegions("Traunstein").map((r) => r.id)).to.include("4f015b3440c907b8ed7d46fc0f09c02a");
    expect(searchServiceRegions("Rhein-Neckar").map((r) => r.id)).to.deep.equal(["d844c959fa3b5e77aaefe2fd14686546"]);
  });
});
