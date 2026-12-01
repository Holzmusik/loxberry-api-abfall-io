import fs from "node:fs";
import path from "node:path";
import type { ContractFixture, FixtureRoute } from "../contract-harness.js";

/**
 * Recorded upstream answers per provider id, one JSON file per fixture in this folder
 * (`<provider-id>.<name>.json`, written by scripts/record-contract-fixture.mts).
 * Every registered provider MUST have at least one (enforced by provider-contract.spec.ts).
 * Recorded with public example addresses only.
 */
interface StoredRoute {
  url: string;
  method?: string;
  requestBody?: string;
  status?: number;
  contentType?: string;
  body: string;
}
interface StoredFixture extends Omit<ContractFixture, "routes" | "now"> {
  provider: string;
  now: string;
  routes?: StoredRoute[];
  /** Reuse the recorded answers of another fixture file (same upstream data, different path). */
  routesFrom?: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function load(file: string): StoredFixture {
  return JSON.parse(fs.readFileSync(file, "utf-8")) as StoredFixture;
}

export const CONTRACT_FIXTURES: Record<string, ContractFixture[]> = {};
for (const f of fs.readdirSync(__dirname).filter((n) => n.endsWith(".json")).sort()) {
  const s = load(path.join(__dirname, f));
  const stored = s.routesFrom ? (load(path.join(__dirname, s.routesFrom)).routes ?? []) : (s.routes ?? []);
  const routes: FixtureRoute[] = stored.map((r) => ({
    match: new RegExp(`^${escape(r.url)}$`),
    method: r.method,
    requestBody: r.requestBody,
    status: r.status,
    contentType: r.contentType,
    body: r.body,
  }));
  (CONTRACT_FIXTURES[s.provider] ??= []).push({ ...s, routes, now: new Date(s.now) });
}
