/**
 * Jumomind (incl. the MyMüll app): one public JSON API per operator at
 * https://<service>.jumomind.com/mmapp/api.php
 *   r=cities_web                       → [{ id, name, area_id, has_streets }]
 *   r=streets&city_id                  → [{ id, name, area_id, houseNumbers?: [[nr, area_id], …] }]
 *   r=trash&city_id&area_id            → [{ name, title }]       (waste types)
 *   r=dates/0&city_id&area_id&ws=3     → [{ trash_name, day }]   (all published upcoming dates)
 * Service list after mampfes/hacs_waste_collection_schedule (MIT), checked live 2026-12-01.
 */
import { pickupsToIcs, type MuellabfuhrPickup } from "../muellabfuhr-service.js";
import type { LocationHint, PickInput, Provider, ProviderState, Step, StepOption } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";
import { asRecord, pickFromPlaceHint, stripControlChars, toProviderError } from "./util.js";

export interface JumomindService {
  service: string;
  title: string;
  url: string;
}

/** Operators (subdomains). Only these are queried - never a subdomain coming from outside. */
export const JUMOMIND_SERVICES: JumomindService[] = [
  { service: "aoe", title: "Landkreis Altötting", url: "https://www.lra-aoe.de" },
  { service: "lka", title: "Landkreis Aurich (MKW)", url: "https://mkw-grossefehn.de" },
  { service: "hom", title: "Bad Homburg v. d. Höhe", url: "https://www.bad-homburg.de" },
  { service: "bdg", title: "Landkreis Barnim (Kreiswerke)", url: "https://www.kreiswerke-barnim.de/" },
  { service: "zac", title: "Landkreis Celle (ZAC)", url: "https://www.zacelle.de/" },
  { service: "zaw", title: "Landkreis Darmstadt-Dieburg (ZAW)", url: "https://www.zaw-online.de" },
  { service: "ben", title: "Landkreis Grafschaft Bentheim", url: "https://awb.grafschaft-bentheim.de/" },
  { service: "enwi", title: "Landkreis Harz (enwi)", url: "https://www.enwi-hz.de/" },
  { service: "hat", title: "Hattersheim am Main", url: "https://www.hattersheim.de" },
  { service: "hox", title: "Kreis Höxter", url: "https://abfallservice.kreis-hoexter.de/" },
  { service: "ingol", title: "Ingolstadt (INKB)", url: "https://www.in-kb.de" },
  { service: "kbl", title: "Langen (Hessen)", url: "https://www.kbl-langen.de/" },
  { service: "lue", title: "Lübbecke", url: "https://www.luebbecke.de" },
  { service: "mkk", title: "Main-Kinzig-Kreis", url: "https://abfall-mkk.de/" },
  { service: "sbm", title: "Minden", url: "https://www.minden.de/" },
  { service: "mymuell", title: "MyMüll-App (viele Kommunen, z. B. Darmstadt, Flensburg, Bad Arolsen)", url: "https://www.mymuell.de/" },
  { service: "esn", title: "Neustadt an der Weinstraße", url: "https://www.neustadt.eu/" },
  { service: "ksr", title: "Recklinghausen (KSR)", url: "https://www.zbh-ksr.de" },
  { service: "rhe", title: "Rhein-Hunsrück-Kreis", url: "https://www.rh-entsorgung.de/" },
  { service: "ros", title: "Rosbach vor der Höhe", url: "https://www.rosbach-hessen.de/" },
  { service: "udg", title: "Landkreis Uckermark (UDG)", url: "https://www.udg-uckermark.de/" },
  { service: "wol", title: "Landkreis Wolfenbüttel (ALW)", url: "https://www.alw-wf.de" },
];

const ID_RE = /^\d{1,9}$/;
const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0";
const LEVEL_LABEL: Record<string, string> = { operator: "Operator", city: "Place", street: "Street", hnr: "House number" };

function findService(id: unknown): JumomindService | undefined {
  return typeof id === "string" ? JUMOMIND_SERVICES.find((s) => s.service === id) : undefined;
}

async function api<T>(service: string, params: Record<string, string>): Promise<T> {
  const url = `https://${service}.jumomind.com/mmapp/api.php?${new URLSearchParams(params).toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Encoding": "identity", Accept: "application/json" }, signal: controller.signal });
    if (res.status !== 200) throw new ProviderError("NETWORK", `Jumomind ${service} answers ${res.status}.`);
    const text = await res.text();
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ProviderError("UPSTREAM_CHANGED", `Jumomind ${service}: unexpected answer.`);
    }
  } catch (err) {
    throw toProviderError(err);
  } finally {
    clearTimeout(timer);
  }
}

interface City { id?: unknown; name?: unknown; area_id?: unknown; has_streets?: unknown }
interface Street { id?: unknown; name?: unknown; area_id?: unknown; houseNumbers?: unknown }

const asId = (v: unknown): string => (typeof v === "number" ? String(v) : typeof v === "string" ? v : "");
const asName = (v: unknown): string => (typeof v === "string" ? v.trim().slice(0, 200) : "");

async function listCities(service: string): Promise<StepOption[]> {
  const raw = await api<City[]>(service, { r: "cities_web" });
  if (!Array.isArray(raw)) throw new ProviderError("UPSTREAM_CHANGED", "Jumomind: no place list.");
  return raw
    .map((c) => ({ id: asId(c.id), name: asName(c.name), data: { area_id: asId(c.area_id), has_streets: c.has_streets === true } }))
    .filter((c) => ID_RE.test(c.id) && c.name !== "")
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

async function listStreets(service: string, cityId: string): Promise<Street[]> {
  const raw = await api<Street[]>(service, { r: "streets", city_id: cityId });
  if (!Array.isArray(raw)) throw new ProviderError("UPSTREAM_CHANGED", "Jumomind: no street list.");
  return raw;
}

/** House numbers of a street that lie in different collection areas ([] = the street is enough). */
function houseNumberOptions(street: Street): StepOption[] {
  const hn = Array.isArray(street.houseNumbers) ? (street.houseNumbers as unknown[]) : [];
  const opts = hn
    .filter((x): x is unknown[] => Array.isArray(x) && x.length >= 2)
    .map((x) => ({ id: asName(String(x[0])), name: asName(String(x[0])), data: { area_id: asId(x[1]) } }))
    .filter((o) => o.name !== "" && ID_RE.test(String(o.data.area_id)));
  return new Set(opts.map((o) => o.data.area_id)).size > 1 ? opts : [];
}

type Pick = { id: string; name: string };

function sanitizePick(v: unknown, idRe: RegExp): Pick | undefined {
  const o = asRecord(v);
  const id = typeof o.id === "string" ? o.id : "";
  if (!idRe.test(id)) return undefined;
  return { id, name: asName(o.name) };
}

function sanitize(input: unknown): ProviderState {
  const o = asRecord(input);
  const out: ProviderState = {};
  if (!findService(o.service)) return out;
  out.service = o.service;
  const city = sanitizePick(o.city, ID_RE);
  if (!city) return stripControlChars(out);
  out.city = city;
  if (typeof o.has_streets === "boolean") out.has_streets = o.has_streets;
  const street = sanitizePick(o.street, ID_RE);
  if (street) {
    out.street = street;
    const hnr = sanitizePick(o.hnr, /^[\w ./-]{1,20}$/);
    if (hnr) out.hnr = hnr;
  }
  if (typeof o.area_id === "string" && ID_RE.test(o.area_id)) out.area_id = o.area_id;
  return stripControlChars(out);
}

function isComplete(state: ProviderState): boolean {
  const s = sanitize(state);
  if (!s.city || typeof s.area_id !== "string" || s.area_id === "0") return false;
  return s.has_streets === true ? !!s.street : true;
}

function label(state: ProviderState): string {
  const s = sanitize(state);
  const city = (s.city as Pick | undefined)?.name ?? "";
  const street = [(s.street as Pick | undefined)?.name, (s.hnr as Pick | undefined)?.name].filter(Boolean).join(" ");
  return [city, street].filter(Boolean).join(", ");
}

function operatorStep(): Step {
  return {
    kind: "choose",
    level: "operator",
    label: LEVEL_LABEL.operator,
    searchable: true,
    options: JUMOMIND_SERVICES.map((s) => ({ id: s.service, name: s.title, hint: s.url.replace(/^https?:\/\//, "").replace(/\/$/, "") })),
    state: {},
  };
}

const errorStep = (err: unknown, state: ProviderState): Step => {
  const e = toProviderError(err);
  return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state };
};

async function advance(s: ProviderState, hint: LocationHint | undefined): Promise<Step> {
  const service = findService(s.service);
  if (!service) return operatorStep();
  try {
    if (!s.city) {
      const options = await listCities(service.service);
      const auto = pickFromPlaceHint(options, hint);
      if (auto) return next(s, { level: "city", option: auto.option }, auto.rest);
      return { kind: "choose", level: "city", label: LEVEL_LABEL.city, searchable: true, options, state: s };
    }
    const city = s.city as Pick;
    if (s.has_streets === true && !s.street) {
      const streets = await listStreets(service.service, city.id);
      const options = streets
        .map((st) => ({ id: asId(st.id), name: asName(st.name), data: { area_id: asId(st.area_id) } }))
        .filter((o) => ID_RE.test(o.id) && o.name !== "")
        .sort((a, b) => a.name.localeCompare(b.name, "de"));
      if (options.length === 0) return { kind: "error", code: "NOT_FOUND", message: "No streets listed for this place.", retryable: false, state: s };
      return { kind: "choose", level: "street", label: LEVEL_LABEL.street, searchable: true, options, state: s };
    }
    if (s.street && !s.hnr) {
      const street = (await listStreets(service.service, city.id)).find((st) => asId(st.id) === (s.street as Pick).id);
      const options = street ? houseNumberOptions(street) : [];
      if (options.length > 0) return { kind: "choose", level: "hnr", label: LEVEL_LABEL.hnr, searchable: true, options, state: s };
    }
  } catch (err) {
    return errorStep(err, s);
  }
  return isComplete(s)
    ? { kind: "done", summary: label(s), state: s }
    : { kind: "error", code: "NOT_FOUND", message: "No collection area for this selection.", retryable: false, state: s };
}

async function next(state: ProviderState, pick?: PickInput, hint?: LocationHint): Promise<Step> {
  let s = sanitize(state);
  if (pick && "option" in pick) {
    const o = pick.option;
    const area = typeof o.data?.area_id === "string" ? o.data.area_id : "";
    if (pick.level === "operator") s = { service: o.id };
    else if (pick.level === "city") s = { service: s.service, city: { id: o.id, name: o.name }, has_streets: o.data?.has_streets === true, area_id: area };
    else if (pick.level === "street" && s.city) s = { ...s, street: { id: o.id, name: o.name }, area_id: area, hnr: undefined };
    else if (pick.level === "hnr" && s.street) s = { ...s, hnr: { id: o.id, name: o.name }, area_id: area };
    s = sanitize(s);
  }
  return advance(s, hint);
}

export const jumomindProvider: Provider = {
  info: {
    apiVersion: PROVIDER_API_VERSION,
    id: "jumomind",
    title: "Jumomind / MyMüll",
    homepage: "https://www.jumomind.de/",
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
    if (!isComplete(s)) throw new ProviderError("INVALID_STATE", "Jumomind: no complete address.");
    const service = String(s.service);
    const params = { city_id: (s.city as Pick).id, area_id: String(s.area_id) };
    const types = await api<{ name?: unknown; _name?: unknown; title?: unknown }[]>(service, { r: "trash", ...params });
    const names = new Map<string, string>();
    for (const t of Array.isArray(types) ? types : []) {
      const title = asName(t.title);
      if (title) {
        if (typeof t.name === "string") names.set(t.name, title);
        if (typeof t._name === "string" && !names.has(t._name)) names.set(t._name, title);
      }
    }
    const dates = await api<{ trash_name?: unknown; day?: unknown }[]>(service, { r: "dates/0", ...params, ws: "3" });
    const pickups: MuellabfuhrPickup[] = [];
    for (const d of Array.isArray(dates) ? dates : []) {
      const code = typeof d.trash_name === "string" ? d.trash_name : "";
      const day = typeof d.day === "string" ? d.day : "";
      if (code && /^\d{4}-\d{2}-\d{2}$/.test(day)) pickups.push({ date: day, fraction: { id: code, name: names.get(code) ?? code } });
    }
    if (pickups.length === 0) throw new ProviderError("NO_DATES", "Jumomind has no upcoming dates for this address.");
    return { ics: pickupsToIcs(pickups), meta: { count: pickups.length } };
  },
};
