import { NoCollectionDatesError } from "../errors.js";
import type { LocationHint, ProviderState, StepOption } from "./types.js";
import { ProviderError } from "./types.js";

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** Deep copy without control characters in strings (sanitize() output must be safe to store/log). */
export function stripControlChars<T>(value: T): T {
  if (typeof value === "string") return value.replace(CONTROL, "") as unknown as T;
  if (Array.isArray(value)) return value.map((v) => stripControlChars(v)) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = stripControlChars(v);
    return out as T;
  }
  return value;
}

/** Plain object or {} (sanitize() input may be anything). */
export function asRecord(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

/** Map anything thrown by the pre-contract services to a ProviderError. */
export function toProviderError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;
  if (err instanceof NoCollectionDatesError) return new ProviderError("NO_DATES", err.message);
  const msg = err instanceof Error ? err.message : String(err);
  if (err instanceof SyntaxError) return new ProviderError("UPSTREAM_CHANGED", msg);
  if (/rejects this service key|status 401|status 403/i.test(msg)) return new ProviderError("KEY_REJECTED", msg);
  if (/not found any more|re-select the address|does not resolve/i.test(msg)) return new ProviderError("NOT_FOUND", msg);
  // Network errors, timeouts and unexpected HTTP status: retried by the core with backoff (as before).
  return new ProviderError("NETWORK", msg);
}

/** "Wolfmannshausen (Grabfeld)" -> "wolfmannshausen": for matching place names across systems. */
export function normPlace(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s*\(.*?\)\s*/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Use hint.place on a place-like level: returns the single option matching the municipality or the
 * village name, plus the hint left for the next level (village after municipality). No unique
 * match → undefined (the list is shown normally).
 */
export function pickFromPlaceHint(
  options: StepOption[],
  hint: LocationHint | undefined,
): { option: StepOption; rest: LocationHint | undefined } | undefined {
  const place = hint?.place;
  if (!place) return undefined;
  const wanted = place.municipality ? [place.municipality, place.name] : [place.name];
  for (const w of wanted) {
    const n = normPlace(w);
    if (!n) continue;
    let hits = options.filter((o) => normPlace(o.name) === n);
    if (hits.length === 0) hits = options.filter((o) => ` ${normPlace(o.name)} `.includes(` ${n} `));
    if (hits.length === 1) {
      const left = place.municipality && w === place.municipality ? { name: place.name } : undefined;
      return { option: hits[0], rest: { ...hint, place: left } };
    }
  }
  return undefined;
}

export type Pick = { id: string; name: string };

export function toPick(o: StepOption): Pick {
  return { id: o.id, name: o.name };
}

/** State without the given keys (used when an upper level changes). */
export function without(state: ProviderState, keys: string[]): ProviderState {
  const out = { ...state };
  for (const k of keys) delete out[k];
  return out;
}
