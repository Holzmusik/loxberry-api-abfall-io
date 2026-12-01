/**
 * AbfallNavi (regio iT): public REST API per operator,
 * https://<service>-abfallapp.regioit.de/abfall-app-<service>/rest  (some only on the shared host
 * https://abfallapp.regioit.de/abfall-app-<service>/rest)
 *   orte                         → [{ id, name }]
 *   orte/<id>/strassen           → [{ id, name }]
 *   strassen/<id>                → { hausNrList: [{ id, nr }] }
 *   fraktionen                   → [{ id, name }]
 *   strassen|hausnummern/<id>/termine?fraktion=…  → [{ datum, bezirk: { fraktionId } }]
 * Service list after mampfes/hacs_waste_collection_schedule (MIT), checked live 2026-12-01.
 */
import { pickupsToIcs, type MuellabfuhrPickup } from "../muellabfuhr-service.js";
import type { LocationHint, PickInput, Provider, ProviderState, Step, StepOption } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";
import { asRecord, pickFromPlaceHint, stripControlChars, toProviderError } from "./util.js";

export interface AbfallnaviService {
  service: string;
  title: string;
  url: string;
  /** Only reachable on the shared host. */
  shared?: boolean;
}

/** Operators (whitelisted; never a service name coming from outside). */
export const ABFALLNAVI_SERVICES: AbfallnaviService[] = [
  { service: "zew2", title: "Städteregion Aachen und Kreis Düren (ZEW / AWA)", url: "https://zew-entsorgung.de/" },
  { service: "aachen", title: "Stadt Aachen", url: "https://www.aachen.de" },
  { service: "bav", title: "Bergischer Abfallwirtschaftsverband (BAV)", url: "https://www.bavweb.de/" },
  { service: "aw-bgl2", title: "Bergisch Gladbach", url: "https://www.bergischgladbach.de/" },
  { service: "coe", title: "Kreis Coesfeld", url: "https://wbc-coesfeld.de/" },
  { service: "cottbus", title: "Stadt Cottbus", url: "https://www.cottbus.de/" },
  { service: "cux", title: "Stadt Cuxhaven", url: "https://www.cuxhaven.de/" },
  { service: "din", title: "Dinslaken", url: "https://www.dinslaken.de/" },
  { service: "dorsten", title: "Stadt Dorsten", url: "https://www.ebd-dorsten.de/" },
  { service: "frankenthal", title: "Stadt Frankenthal (Pfalz)", url: "https://www.frankenthal.de/", shared: true },
  { service: "hlv", title: "Halver", url: "https://www.halver.de/" },
  { service: "krhs", title: "Kreis Heinsberg", url: "https://www.kreis-heinsberg.de/" },
  { service: "kranenburg", title: "Gemeinde Kranenburg", url: "https://www.kranenburg.de/", shared: true },
  { service: "kronberg", title: "Kronberg im Taunus", url: "https://www.kronberg.de/" },
  { service: "awvlippe", title: "Abfallwirtschaftsverband Lippe", url: "https://www.abfall-lippe.de/", shared: true },
  { service: "stl", title: "Lüdenscheid (STL)", url: "https://www.stl-luedenscheid.de/" },
  { service: "muelheim", title: "Mülheim an der Ruhr (MHEG)", url: "https://www.mheg.de/" },
  { service: "nds", title: "Stadt Norderstedt", url: "https://www.betriebsamt-norderstedt.de/" },
  { service: "nuernberg", title: "Stadt Nürnberg", url: "https://www.nuernberg.de/" },
  { service: "oberhausen", title: "Oberhausen (WBO)", url: "https://www.wbo-online.de/" },
  { service: "pi", title: "Kreis Pinneberg", url: "https://www.kreis-pinneberg.de/" },
  { service: "portawestfalica", title: "Stadt Porta Westfalica", url: "https://www.portawestfalica.de/" },
  { service: "solingen", title: "Stadt Solingen", url: "https://www.solingen.de/" },
  { service: "unna", title: "Kreis Unna (GWA)", url: "https://www.gwa-online.de/", shared: true },
  { service: "viersen", title: "Kreis Viersen", url: "https://www.kreis-viersen.de/" },
  { service: "krwaf", title: "Kreise Warendorf und Gütersloh (AWG / GEG)", url: "https://www.awg-waf.de/" },
  { service: "wml2", title: "Westmünsterland (EGW)", url: "https://www.egw.de/" },
];

const ID_RE = /^\d{1,12}$/;
const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0";
const LEVEL_LABEL: Record<string, string> = { operator: "Operator", city: "Place", street: "Street", hnr: "House number" };

function findService(id: unknown): AbfallnaviService | undefined {
  return typeof id === "string" ? ABFALLNAVI_SERVICES.find((s) => s.service === id) : undefined;
}

function bases(s: AbfallnaviService): string[] {
  const own = `https://${s.service}-abfallapp.regioit.de/abfall-app-${s.service}/rest`;
  const shared = `https://abfallapp.regioit.de/abfall-app-${s.service}/rest`;
  return s.shared ? [shared, own] : [own, shared];
}

async function getJson<T>(s: AbfallnaviService, path: string): Promise<T> {
  let lastErr: unknown;
  for (const base of bases(s)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await fetch(`${base}/${path}`, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: controller.signal });
      if (res.status === 404) throw new ProviderError("NOT_FOUND", `AbfallNavi ${s.service}: ${path} not found.`);
      if (res.status !== 200) throw new ProviderError("NETWORK", `AbfallNavi ${s.service} answers ${res.status}.`);
      const text = await res.text();
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new ProviderError("UPSTREAM_CHANGED", `AbfallNavi ${s.service}: unexpected answer.`);
      }
    } catch (err) {
      lastErr = err;
      // Only a dead host is worth the second address (as the app does); real answers are final.
      if (err instanceof ProviderError) throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw toProviderError(lastErr);
}

const asId = (v: unknown): string => (typeof v === "number" ? String(v) : typeof v === "string" ? v : "");
const asName = (v: unknown): string => (typeof v === "string" ? v.trim().slice(0, 200) : typeof v === "number" ? String(v) : "");

async function list(s: AbfallnaviService, path: string, nameKey = "name"): Promise<StepOption[]> {
  const raw = await getJson<Record<string, unknown>[]>(s, path);
  if (!Array.isArray(raw)) throw new ProviderError("UPSTREAM_CHANGED", "AbfallNavi: no list.");
  return raw
    .map((r) => ({ id: asId(r.id), name: asName(r[nameKey]) }))
    .filter((o) => ID_RE.test(o.id) && o.name !== "")
    .sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));
}

async function houseNumbers(s: AbfallnaviService, streetId: string): Promise<StepOption[]> {
  const raw = asRecord(await getJson<unknown>(s, `strassen/${streetId}`));
  const hn = Array.isArray(raw.hausNrList) ? (raw.hausNrList as Record<string, unknown>[]) : [];
  return hn
    .map((h) => ({ id: asId(h.id), name: asName(h.nr) }))
    .filter((o) => ID_RE.test(o.id) && o.name !== "")
    .sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));
}

type Pick = { id: string; name: string };

function sanitizePick(v: unknown): Pick | undefined {
  const o = asRecord(v);
  const id = typeof o.id === "string" ? o.id : "";
  return ID_RE.test(id) ? { id, name: asName(o.name) } : undefined;
}

function sanitize(input: unknown): ProviderState {
  const o = asRecord(input);
  const out: ProviderState = {};
  if (!findService(o.service)) return out;
  out.service = o.service;
  const city = sanitizePick(o.city);
  if (city) {
    out.city = city;
    const street = sanitizePick(o.street);
    if (street) {
      out.street = street;
      const hnr = sanitizePick(o.hnr);
      if (hnr) out.hnr = hnr;
      if (o.hnr_needed === true) out.hnr_needed = true;
    }
  }
  return stripControlChars(out);
}

/** A street is enough unless the street has several house numbers (then one must be picked). */
function isComplete(state: ProviderState): boolean {
  const s = sanitize(state);
  return !!s.street && (s.hnr_needed !== true || !!s.hnr);
}

function label(state: ProviderState): string {
  const s = sanitize(state);
  const city = (s.city as Pick | undefined)?.name ?? "";
  const street = [(s.street as Pick | undefined)?.name, (s.hnr as Pick | undefined)?.name].filter(Boolean).join(" ");
  return [city, street].filter((x, i, a) => x && a.indexOf(x) === i).join(", ");
}

function operatorStep(): Step {
  return {
    kind: "choose",
    level: "operator",
    label: LEVEL_LABEL.operator,
    searchable: true,
    options: ABFALLNAVI_SERVICES.map((s) => ({ id: s.service, name: s.title, hint: s.url.replace(/^https?:\/\//, "").replace(/\/$/, "") })),
    state: {},
  };
}

async function advance(s: ProviderState, hint: LocationHint | undefined): Promise<Step> {
  const service = findService(s.service);
  if (!service) return operatorStep();
  try {
    if (!s.city) {
      const options = await list(service, "orte");
      if (options.length === 1) return next(s, { level: "city", option: options[0] }, hint);
      const auto = pickFromPlaceHint(options, hint);
      if (auto) return next(s, { level: "city", option: auto.option }, auto.rest);
      return { kind: "choose", level: "city", label: LEVEL_LABEL.city, searchable: true, options, state: s };
    }
    if (!s.street) {
      const options = await list(service, `orte/${(s.city as Pick).id}/strassen`);
      if (options.length === 0) return { kind: "error", code: "NOT_FOUND", message: "No streets listed for this place.", retryable: false, state: s };
      if (options.length === 1) return next(s, { level: "street", option: options[0] }, hint);
      return { kind: "choose", level: "street", label: LEVEL_LABEL.street, searchable: true, options, state: s };
    }
    if (!s.hnr && s.hnr_needed === undefined) {
      const options = await houseNumbers(service, (s.street as Pick).id);
      if (options.length > 1) {
        return { kind: "choose", level: "hnr", label: LEVEL_LABEL.hnr, searchable: true, options, state: { ...s, hnr_needed: true } };
      }
      if (options.length === 1) return next({ ...s, hnr_needed: true }, { level: "hnr", option: options[0] }, hint);
    }
  } catch (err) {
    const e = toProviderError(err);
    return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state: s };
  }
  return isComplete(s)
    ? { kind: "done", summary: label(s), state: s }
    : { kind: "error", code: "NOT_FOUND", message: "Incomplete selection.", retryable: false, state: s };
}

async function next(state: ProviderState, pick?: PickInput, hint?: LocationHint): Promise<Step> {
  let s = sanitize(state);
  if (pick && "option" in pick) {
    const o = { id: pick.option.id, name: pick.option.name };
    if (pick.level === "operator") s = { service: pick.option.id };
    else if (pick.level === "city") s = { service: s.service, city: o };
    else if (pick.level === "street" && s.city) s = { service: s.service, city: s.city, street: o };
    else if (pick.level === "hnr" && s.street) s = { ...s, hnr: o, hnr_needed: true };
    s = sanitize(s);
  }
  return advance(s, hint);
}

export const abfallnaviProvider: Provider = {
  info: {
    apiVersion: PROVIDER_API_VERSION,
    id: "abfallnavi",
    title: "AbfallNavi (regio iT)",
    homepage: "https://www.regioit.de/",
    input: "cascade",
    features: { nextYear: true },
  },
  async start(hint) {
    if (findService(hint?.operator)) return advance({ service: hint!.operator }, hint);
    return operatorStep();
  },
  next,
  sanitize,
  isComplete,
  label,
  operatorKey: (state) => {
    const v = sanitize(state).service;
    return typeof v === "string" && v ? v : undefined;
  },
  async fetch(state) {
    const s = sanitize(state);
    if (!isComplete(s)) throw new ProviderError("INVALID_STATE", "AbfallNavi: no complete address.");
    const service = findService(s.service)!;
    const fr = await getJson<Record<string, unknown>[]>(service, "fraktionen");
    const names = new Map<string, string>();
    for (const f of Array.isArray(fr) ? fr : []) if (asId(f.id) && asName(f.name)) names.set(asId(f.id), asName(f.name));
    if (names.size === 0) throw new ProviderError("UPSTREAM_CHANGED", "AbfallNavi: no waste types.");
    const qs = [...names.keys()].map((id) => `fraktion=${encodeURIComponent(id)}`).join("&");
    const target = s.hnr ? `hausnummern/${(s.hnr as Pick).id}` : `strassen/${(s.street as Pick).id}`;
    const raw = await getJson<Record<string, unknown>[]>(service, `${target}/termine?${qs}`);
    const pickups: MuellabfuhrPickup[] = [];
    for (const r of Array.isArray(raw) ? raw : []) {
      const day = asName(r.datum);
      const fid = asId(asRecord(r.bezirk).fraktionId);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && names.has(fid)) pickups.push({ date: day, fraction: { id: fid, name: names.get(fid)! } });
    }
    if (pickups.length === 0) throw new ProviderError("NO_DATES", "AbfallNavi has no upcoming dates for this address.");
    return { ics: pickupsToIcs(pickups), meta: { count: pickups.length } };
  },
};
