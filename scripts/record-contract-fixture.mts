/**
 * Records one contract-test fixture by walking a provider LIVE (a handful of requests).
 *
 *   npx tsx scripts/record-contract-fixture.mts <provider> <name> "<title>" [--operator KEY] [--place NAME[|MUNICIPALITY]] CHOICE...
 *
 * CHOICE = "#<index>" or an exact option name, one per list step. The chosen option NAMES are
 * written to the fixture, so it stays readable. Output: test-ts/providers/fixtures/<provider>.<name>.json
 * Use public example addresses only (operator offices, town halls, main streets).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getProvider } from "../src-ts/lib/providers/registry.js";
import type { LocationHint, PickInput, Step } from "../src-ts/lib/providers/types.js";
import { requestBodyText } from "../test-ts/providers/contract-harness.js";

const args = process.argv.slice(2);
const [providerId, name, title] = args;
if (!providerId || !name || !title) {
  console.error('usage: record-contract-fixture.mts <provider> <name> "<title>" [--operator KEY] [--place NAME[|MUNICIPALITY]] CHOICE...');
  process.exit(1);
}
const hint: LocationHint = {};
const choices: string[] = [];
const formValues: Record<string, string> = {};
for (let i = 3; i < args.length; i++) {
  if (args[i] === "--operator") hint.operator = args[++i];
  else if (args[i] === "--form") {
    const [k, ...v] = args[++i].split("=");
    formValues[k] = v.join("=");
  } else if (args[i] === "--ags") hint.ags = args[++i];
  else if (args[i] === "--ort") hint.ort = args[++i];
  else if (args[i] === "--place") {
    const [n, m] = args[++i].split("|");
    hint.place = m ? { name: n, municipality: m } : { name: n };
  } else choices.push(args[i]);
}

interface Route { url: string; method: string; requestBody?: string; status: number; contentType: string; body: string }
const routes: Route[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? "GET").toUpperCase();
  const requestBody = method === "GET" ? undefined : requestBodyText(init?.body);
  const res = await realFetch(input, init);
  const body = await res.clone().text();
  if (!routes.some((r) => r.url === url && r.method === method && r.requestBody === requestBody)) {
    routes.push({ url, method, ...(requestBody !== undefined ? { requestBody } : {}), status: res.status, contentType: res.headers.get("content-type") ?? "", body });
  }
  return res;
}) as typeof fetch;

const p = getProvider(providerId);
const now = new Date();
const picked: { name: string }[] = [];
const sctx = { now };
let step: Step = await p.start(hint.operator || hint.place || hint.ags ? hint : undefined, sctx);
let ci = 0;
while (step.kind === "choose" || step.kind === "form") {
  if (step.kind === "form") {
    step = await p.next(step.state, { level: step.level, values: formValues }, hint.operator || hint.place || hint.ags ? hint : undefined, sctx);
    continue;
  }
  const c = choices[ci++];
  if (c === undefined) throw new Error(`no choice given for level "${step.level}" (${step.options.length} options, e.g. ${step.options.slice(0, 5).map((o) => o.name).join(", ")})`);
  const opt = c.startsWith("#") ? step.options[Number(c.slice(1))] : step.options.find((o) => o.name === c);
  if (!opt) throw new Error(`option "${c}" not in level "${step.level}"`);
  picked.push({ name: opt.name });
  console.log(`${step.level}: ${opt.name}`);
  const pick: PickInput = { level: step.level, option: opt };
  step = await p.next(step.state, pick, hint.operator || hint.place || hint.ags ? hint : undefined, sctx);
}
if (step.kind !== "done") throw new Error(`cascade ended with ${JSON.stringify(step).slice(0, 300)}`);
const res = await p.fetch(p.sanitize(step.state), { now, log: console });
const events = (res.ics.match(/BEGIN:VEVENT/g) ?? []).length;
console.log(`done: ${p.label(step.state)} - ${events} events, ${routes.length} requests`);

/**
 * Some upstreams answer every step with one huge document (offizium: ~3 MB per district).
 * Keep only what the recorded walk needs, so fixtures stay small.
 */
const TRIMMERS: Record<string, (state: Record<string, unknown>, body: string) => string> = {
  offizium(state, body) {
    const city = (state.city as { id: string }).id;
    const area = (state.area as { id: string }).id;
    const d = JSON.parse(body);
    const cfg = d.mdiv?.config ?? {};
    return JSON.stringify({
      mdiv: {
        config: {
          cities: cfg.cities,
          areas: (cfg.areas ?? []).filter((a: { city_id?: unknown }) => String(a.city_id) === city),
          abfall_types: cfg.abfall_types,
        },
      },
      abfall_dates: (d.abfall_dates ?? []).filter(
        (e: { abfall_city_id?: unknown; abfall_area_id?: unknown }) =>
          String(e.abfall_city_id) === city && String(e.abfall_area_id) === area,
      ),
    });
  },
};
/** Long street lists: keep the chosen street and the first five (enough for the recorded walk). */
TRIMMERS.abfallnavi = (state, body) => {
  const street = (state.street as { id?: string } | undefined)?.id;
  const list = JSON.parse(body);
  if (!Array.isArray(list)) return body;
  return JSON.stringify(list.filter((e: { id?: unknown }, i: number) => i < 5 || String(e.id) === street));
};
const trim = TRIMMERS[providerId];
if (trim) {
  for (const r of routes) {
    if (r.contentType.includes("json") && r.body.length > 200_000) {
      const before = r.body.length;
      r.body = trim(step.state, r.body);
      console.log(`trimmed ${r.url.slice(0, 80)}: ${before} -> ${r.body.length} bytes`);
    }
  }
}

const out = {
  provider: providerId,
  title,
  now: now.toISOString(),
  ...(hint.operator || hint.place || hint.ags ? { hint } : {}),
  ...(Object.keys(formValues).length ? { form: formValues } : {}),
  choices: picked,
  minEvents: Math.max(1, Math.floor(events / 2)),
  routes,
};
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../test-ts/providers/fixtures");
const file = path.join(dir, `${providerId}.${name}.json`);
fs.writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
console.log(`${file} (${fs.statSync(file).size} bytes)`);
