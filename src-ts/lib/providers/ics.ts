/**
 * Generic calendar link (ICS / iCal / webcal) - the first provider written against the contract.
 * Covers every operator that offers a calendar subscription. `{YEAR}` in the link is replaced by the
 * current year, and the next year is fetched as well (yearly links keep working across new year).
 */
import type { FetchContext, LocationHint, PickInput, Provider, ProviderState, Step, StepContext } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";
import { asRecord, stripControlChars, toProviderError } from "./util.js";

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0";
export const YEAR_PLACEHOLDER = "{YEAR}";

/** IP literals of the local network / the device itself (no reason for an operator's calendar to live there). */
function isNonPublicIp(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80");
}

/** webcal:// → https://, trims; null when not an acceptable https link to a public host. */
export function normalizeCalendarUrl(input: string): string | null {
  let s = input.trim();
  if (s.length === 0 || s.length > 2000) return null;
  s = s.replace(/^webcals?:\/\//i, "https://");
  let u: URL;
  try {
    u = new URL(s.replace(/\{YEAR\}/g, "2000"));
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  if (!u.hostname.includes(".") && !u.hostname.includes(":")) return null; // localhost, LAN names
  if (isNonPublicIp(u.hostname)) return null;
  return s;
}

/** Link with {YEAR} replaced. */
export function urlForYear(url: string, year: number): string {
  return url.replace(/\{YEAR\}/g, String(year));
}

async function download(url: string, ctx: Pick<FetchContext, "http" | "signal">): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  ctx.signal?.addEventListener("abort", () => controller.abort());
  try {
    const init = { headers: { "User-Agent": UA, Accept: "text/calendar, */*" }, signal: controller.signal };
    const res = ctx.http ? await ctx.http(url, init) : await fetch(url, init);
    if (res.status === 404 || res.status === 410) throw new ProviderError("NOT_FOUND", `Calendar link answers ${res.status}.`);
    if (res.status === 401 || res.status === 403) throw new ProviderError("KEY_REJECTED", `Calendar link answers ${res.status}.`);
    if (res.status !== 200) throw new ProviderError("NETWORK", `Calendar link answers ${res.status}.`);
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new ProviderError("UPSTREAM_CHANGED", "Calendar is larger than 5 MB.");
    return text;
  } catch (err) {
    throw toProviderError(err);
  } finally {
    clearTimeout(timer);
  }
}

function countEvents(ics: string): number {
  return (ics.match(/BEGIN:VEVENT/g) ?? []).length;
}

/** Number of events from `today` (YYYYMMDD) on; enough for the plausibility check. */
export function countUpcoming(ics: string, now: Date): number {
  const today = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  let n = 0;
  for (const m of ics.matchAll(/^DTSTART[^:\r\n]*:(\d{8})/gm)) if (m[1] >= today) n++;
  return n;
}

/** Current year, plus next year when the link contains {YEAR} (a missing next year is normal). */
async function fetchCalendar(url: string, ctx: Pick<FetchContext, "http" | "signal" | "now">): Promise<string> {
  const year = ctx.now.getFullYear();
  if (!url.includes(YEAR_PLACEHOLDER)) return download(url, ctx);
  const parts = [await download(urlForYear(url, year), ctx)];
  try {
    const nextYear = await download(urlForYear(url, year + 1), ctx);
    if (nextYear.includes("BEGIN:VCALENDAR")) parts.push(nextYear);
  } catch {
    /* next year not published yet */
  }
  return parts.join("\n");
}

function sanitize(input: unknown): ProviderState {
  const o = asRecord(input);
  const out: ProviderState = {};
  const url = typeof o.url === "string" ? normalizeCalendarUrl(o.url) : null;
  if (url) out.url = url;
  if (typeof o.ags === "string" && /^\d{5}$/.test(o.ags)) out.ags = o.ags;
  if (typeof o.title === "string" && o.title.trim()) out.title = o.title.trim().slice(0, 120);
  return stripControlChars(out);
}

function isComplete(state: ProviderState): boolean {
  return typeof sanitize(state).url === "string";
}

/** District name (from the map) or the server name - never the link itself (it may carry personal ids). */
function label(state: ProviderState): string {
  const s = sanitize(state);
  if (typeof s.title === "string") return s.title;
  if (typeof s.url !== "string") return "";
  try {
    return new URL(urlForYear(s.url, 2000)).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function formStep(state: ProviderState, value = ""): Step {
  return {
    kind: "form",
    level: "url",
    label: "Calendar link (ICS / iCal / webcal)",
    fields: [
      {
        name: "url",
        label: "Calendar link",
        type: "url",
        required: true,
        pattern: "^(https|webcals?)://.+",
        placeholder: "https://example.org/abfuhr/kalender-{YEAR}.ics",
        value,
      },
    ],
    state,
  };
}

function hintState(hint: LocationHint | undefined): ProviderState {
  return sanitize({ ags: hint?.ags, title: hint?.ort });
}

async function next(state: ProviderState, pick?: PickInput, hint?: LocationHint, ctx?: StepContext): Promise<Step> {
  const base = { ...hintState(hint), ...sanitize(state) };
  if (!pick || !("values" in pick)) return formStep(base, typeof base.url === "string" ? base.url : "");
  const raw = String(pick.values.url ?? "");
  const url = normalizeCalendarUrl(raw);
  const s: ProviderState = { ...without(base, "url"), ...(url ? { url } : {}) };
  if (!url) {
    return { kind: "error", code: "INVALID_STATE", message: "Please enter an https:// or webcal:// calendar link.", retryable: false, state: s };
  }
  const now = ctx?.now ?? new Date();
  let ics: string;
  try {
    ics = await fetchCalendar(url, { now });
  } catch (err) {
    const e = toProviderError(err);
    return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state: s };
  }
  if (!ics.includes("BEGIN:VCALENDAR")) {
    return { kind: "error", code: "UPSTREAM_CHANGED", message: "The link does not return a calendar (ICS).", retryable: false, state: s };
  }
  if (countEvents(ics) === 0 || countUpcoming(ics, now) === 0) {
    return {
      kind: "error",
      code: "NO_DATES",
      message: url.includes(YEAR_PLACEHOLDER)
        ? "The calendar contains no upcoming dates."
        : "The calendar contains no upcoming dates. If the link is for one year, replace the year with {YEAR}.",
      retryable: false,
      state: s,
    };
  }
  return { kind: "done", summary: label(s), state: s };
}

function without(state: ProviderState, key: string): ProviderState {
  const out = { ...state };
  delete out[key];
  return out;
}

export const icsProvider: Provider = {
  info: {
    apiVersion: PROVIDER_API_VERSION,
    id: "ics",
    title: "Calendar link (ICS)",
    notes: "Use the subscription link your waste operator offers (ICS, iCal or webcal).",
    input: "form",
    features: { nextYear: true },
  },
  async start(hint) {
    return formStep(hintState(hint));
  },
  next,
  sanitize,
  isComplete,
  label,
  async fetch(state, ctx) {
    const s = sanitize(state);
    if (typeof s.url !== "string") throw new ProviderError("INVALID_STATE", "No calendar link saved.");
    const ics = await fetchCalendar(s.url, ctx);
    if (!ics.includes("BEGIN:VCALENDAR")) throw new ProviderError("UPSTREAM_CHANGED", "The link does not return a calendar (ICS).");
    if (countEvents(ics) === 0) throw new ProviderError("NO_DATES", "The calendar contains no dates.");
    return { ics, meta: { count: countEvents(ics) } };
  },
};
