/**
 * Lobbe (lobbe.app; Hessen and North Rhine-Westphalia): WordPress ajax endpoint
 * https://lobbe.app/wp-admin/admin-ajax.php
 *   action=state                → [{ id, text }]   (federal states)
 *   action=place&id=<state>     → [{ id, text }]
 *   action=street&id=<place>    → [{ id, text }]
 *   action=create_ical&…        → { url }          (the site writes an ICS file and returns its link)
 * After mampfes/hacs_waste_collection_schedule (MIT), checked live 2026-12-01.
 */
import type { FetchContext, LocationHint, PickInput, Provider, ProviderState, Step, StepOption } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";
import { asRecord, pickFromPlaceHint, stripControlChars, toProviderError } from "./util.js";

const API = "https://lobbe.app/wp-admin/admin-ajax.php";
const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0";
const ID_RE = /^\d{1,9}$/;
const LEVEL_LABEL: Record<string, string> = { operator: "Federal state", city: "Place", street: "Street" };
/** Waste types requested in the calendar (all the site offers). */
const TYPES = ["gelber", "biobfall", "restabfall", "altpapier", "additional_types"];

async function get(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: controller.signal });
    if (res.status !== 200) throw new ProviderError("NETWORK", `Lobbe answers ${res.status}.`);
    return await res.text();
  } catch (err) {
    throw toProviderError(err);
  } finally {
    clearTimeout(timer);
  }
}

async function ajax<T>(params: Record<string, string>): Promise<T> {
  const text = await get(`${API}?${new URLSearchParams(params).toString()}`);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ProviderError("UPSTREAM_CHANGED", "Lobbe: unexpected answer.");
  }
}

async function list(params: Record<string, string>): Promise<StepOption[]> {
  const raw = await ajax<{ id?: unknown; text?: unknown }[]>(params);
  if (!Array.isArray(raw)) throw new ProviderError("UPSTREAM_CHANGED", "Lobbe: no list.");
  return raw
    .map((r) => ({ id: String(r.id ?? ""), name: typeof r.text === "string" ? r.text.trim().slice(0, 200) : "" }))
    .filter((o) => ID_RE.test(o.id) && o.name !== "")
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

type Pick = { id: string; name: string };

function sanitizePick(v: unknown): Pick | undefined {
  const o = asRecord(v);
  const id = typeof o.id === "string" ? o.id : "";
  return ID_RE.test(id) ? { id, name: typeof o.name === "string" ? o.name.slice(0, 200) : "" } : undefined;
}

function sanitize(input: unknown): ProviderState {
  const o = asRecord(input);
  const out: ProviderState = {};
  const state = sanitizePick(o.state);
  if (!state) return out;
  out.state = state;
  const city = sanitizePick(o.city);
  if (city) {
    out.city = city;
    const street = sanitizePick(o.street);
    if (street) out.street = street;
  }
  return stripControlChars(out);
}

function isComplete(state: ProviderState): boolean {
  const s = sanitize(state);
  return !!s.street && !!(s.city as Pick).name && !!(s.street as Pick).name && !!(s.state as Pick).name;
}

function label(state: ProviderState): string {
  const s = sanitize(state);
  return [(s.city as Pick | undefined)?.name, (s.street as Pick | undefined)?.name].filter(Boolean).join(", ");
}

async function advance(s: ProviderState, hint: LocationHint | undefined): Promise<Step> {
  try {
    if (!s.state) {
      return { kind: "choose", level: "operator", label: LEVEL_LABEL.operator, options: await list({ action: "state" }), state: s };
    }
    if (!s.city) {
      const options = await list({ action: "place", id: (s.state as Pick).id });
      const auto = pickFromPlaceHint(options, hint);
      if (auto) return next(s, { level: "city", option: auto.option }, auto.rest);
      return { kind: "choose", level: "city", label: LEVEL_LABEL.city, searchable: true, options, state: s };
    }
    if (!s.street) {
      const options = await list({ action: "street", id: (s.city as Pick).id });
      if (options.length === 0) return { kind: "error", code: "NOT_FOUND", message: "No streets listed for this place.", retryable: false, state: s };
      return { kind: "choose", level: "street", label: LEVEL_LABEL.street, searchable: true, options, state: s };
    }
  } catch (err) {
    const e = toProviderError(err);
    return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state: s };
  }
  return { kind: "done", summary: label(s), state: s };
}

async function next(state: ProviderState, pick?: PickInput, hint?: LocationHint): Promise<Step> {
  let s = sanitize(state);
  if (pick && "option" in pick) {
    const o = { id: pick.option.id, name: pick.option.name };
    if (pick.level === "operator") s = { state: o };
    else if (pick.level === "city" && s.state) s = { state: s.state, city: o };
    else if (pick.level === "street" && s.city) s = { state: s.state, city: s.city, street: o };
    s = sanitize(s);
  }
  return advance(s, hint);
}

/** One year: the site writes the ICS file and answers with its link (only links on lobbe.app are followed). */
async function fetchYear(s: ProviderState, year: number): Promise<string> {
  const st = s.state as Pick;
  const city = s.city as Pick;
  const street = s.street as Pick;
  const params: Record<string, string> = {
    "year[id]": "1",
    "year[text]": String(year),
    "state[id]": st.id,
    "state[text]": st.name,
    "place[id]": city.id,
    "place[text]": city.name,
    "street[id]": street.id,
    "street[text]": street.name,
    hours: "18",
    minutes: "0",
    action: "create_ical",
  };
  for (const t of TYPES) params[t] = "1";
  const res = asRecord(await ajax<unknown>(params));
  const url = typeof res.url === "string" ? res.url : "";
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new ProviderError("UPSTREAM_CHANGED", "Lobbe: no calendar link.");
  }
  if (u.protocol !== "https:" || u.hostname !== "lobbe.app") throw new ProviderError("UPSTREAM_CHANGED", "Lobbe: unexpected calendar link.");
  return get(u.href);
}

export const lobbeProvider: Provider = {
  info: {
    apiVersion: PROVIDER_API_VERSION,
    id: "lobbe",
    title: "Lobbe App",
    homepage: "https://lobbe.app/",
    input: "cascade",
    features: { nextYear: true },
  },
  async start(hint) {
    if (hint?.operator && ID_RE.test(hint.operator)) {
      try {
        const states = await list({ action: "state" });
        const st = states.find((o) => o.id === hint.operator);
        if (st) return advance({ state: { id: st.id, name: st.name } }, hint);
      } catch (err) {
        const e = toProviderError(err);
        return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state: {} };
      }
    }
    return advance({}, hint);
  },
  next,
  sanitize,
  isComplete,
  label,
  operatorKey: (state) => (sanitize(state).state as { id?: string } | undefined)?.id,
  async fetch(state, ctx: FetchContext) {
    const s = sanitize(state);
    if (!isComplete(s)) throw new ProviderError("INVALID_STATE", "Lobbe: no complete address.");
    const year = ctx.now.getFullYear();
    const parts = [await fetchYear(s, year)];
    // The next year is usually published late in the year: only ask then (each request writes a file on the site).
    if (ctx.now.getMonth() >= 10) {
      try {
        const nextYear = await fetchYear(s, year + 1);
        if (nextYear.includes("BEGIN:VEVENT")) parts.push(nextYear);
      } catch {
        /* not published yet */
      }
    }
    const ics = parts.join("\n");
    if (!ics.includes("BEGIN:VCALENDAR")) throw new ProviderError("UPSTREAM_CHANGED", "Lobbe: the link does not return a calendar.");
    const count = (ics.match(/BEGIN:VEVENT/g) ?? []).length;
    if (count === 0) throw new ProviderError("NO_DATES", "Lobbe has no dates for this address.");
    return { ics, meta: { count } };
  },
};
