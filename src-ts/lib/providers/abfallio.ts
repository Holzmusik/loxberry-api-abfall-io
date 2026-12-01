/**
 * Adapter: api.abfall.io (legacy form API + v3 GraphQL, src-ts/lib/abfallio-cascade.ts) behind the
 * provider contract. The operator is the 32-hex service key from the region list. Addresses saved
 * before 1.6 ("street first": f_id_* fields without `api`) stay readable and fetchable.
 */
import { configuredServiceKey, fetchAbfallioIcs } from "../abfall-service.js";
import { cascadeLabel, isCascadeComplete, nextStep, sanitizeCascadeState } from "../abfallio-cascade.js";
import type { AbfallioCascadeState } from "../abfallio-cascade.js";
import { loadServiceMap } from "../service-map.js";
import type { LocationConfig, PluginConfig } from "../types.js";
import type { LegacyConfigBridge, LocationHint, PickInput, Provider, ProviderState, Step } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";
import { asRecord, pickFromPlaceHint, stripControlChars, toPick, toProviderError, without } from "./util.js";

const KEY_RE = /^[0-9a-f]{32}$/;
const OLD_ID_RE = /^[A-Za-z0-9_.-]{1,40}$/;
const LEVEL_LABEL: Record<string, string> = {
  operator: "Region",
  kommune: "Municipality",
  bezirk: "District",
  strasse: "Street",
  hnr: "House number",
};
const BELOW: Record<string, string[]> = {
  operator: ["api", "kommune", "bezirk", "strasse", "hnr", "house_id"],
  kommune: ["bezirk", "strasse", "hnr", "house_id"],
  bezirk: ["strasse", "hnr", "house_id"],
  strasse: ["hnr", "house_id"],
  hnr: ["house_id"],
};
const PLACE_LEVELS = new Set(["kommune", "bezirk"]);

function keyOf(state: ProviderState): string {
  return typeof state.service_key === "string" ? state.service_key : "";
}

/** service_key + cascade (since 1.6) or the old street-first fields. */
function sanitize(input: unknown): ProviderState {
  const o = asRecord(input);
  const out: ProviderState = { ...sanitizeCascadeState(o) };
  const key = typeof o.service_key === "string" ? o.service_key.trim().toLowerCase() : "";
  if (KEY_RE.test(key)) out.service_key = key;
  if (!out.api) {
    for (const k of ["f_id_kommune", "f_id_strasse", "f_id_strasse_hnr"]) {
      if (typeof o[k] === "string" && OLD_ID_RE.test(o[k] as string)) out[k] = o[k];
    }
    for (const k of ["street_name", "hnr_name"]) {
      if (typeof o[k] === "string") out[k] = (o[k] as string).slice(0, 200);
    }
  }
  return stripControlChars(out);
}

function isComplete(state: ProviderState): boolean {
  const s = sanitize(state);
  if (!keyOf(s)) return false;
  return s.api ? isCascadeComplete(s as AbfallioCascadeState) : typeof s.f_id_strasse === "string";
}

function label(state: ProviderState): string {
  const s = sanitize(state);
  if (s.api) return cascadeLabel(s as AbfallioCascadeState);
  return `${String(s.street_name ?? "")} ${String(s.hnr_name ?? "")}`.trim();
}

function operatorStep(): Step {
  return {
    kind: "choose",
    level: "operator",
    label: LEVEL_LABEL.operator,
    searchable: true,
    options: loadServiceMap().map((e) => ({ id: e.service_id.toLowerCase(), name: e.title, hint: e.url })),
    state: {},
  };
}

async function advance(state: ProviderState, hint: LocationHint | undefined): Promise<Step> {
  const key = keyOf(state);
  if (!key) return operatorStep();
  const { service_key: _k, ...cascade } = state;
  let step;
  try {
    step = await nextStep(key, cascade as AbfallioCascadeState);
  } catch (err) {
    const e = toProviderError(err);
    return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state };
  }
  const s: ProviderState = { ...state, api: step.api };
  if (step.done) {
    if (step.house_id) s.house_id = String(step.house_id);
    return step.complete
      ? { kind: "done", summary: label(s), state: sanitize(s) }
      : { kind: "error", code: "NOT_FOUND", message: "abfall.io has no calendar for this selection.", retryable: false, state: sanitize(s) };
  }
  const options = step.items.map((i) => ({ id: i.id, name: i.name, ...(i.house_id ? { data: { house_id: i.house_id } } : {}) }));
  if (PLACE_LEVELS.has(step.level)) {
    const auto = pickFromPlaceHint(options, hint);
    if (auto) return next(s, { level: step.level, option: auto.option }, auto.rest);
  }
  return { kind: "choose", level: step.level, label: LEVEL_LABEL[step.level], searchable: true, options, state: sanitize(s) };
}

async function next(state: ProviderState, pick?: PickInput, hint?: LocationHint): Promise<Step> {
  let s = sanitize(state);
  if (pick && "option" in pick && pick.level in BELOW) {
    s = without(s, BELOW[pick.level]);
    if (pick.level === "operator") {
      s = { service_key: pick.option.id };
    } else {
      // a new pick always belongs to the stepped selection: drop pre-1.6 fields
      s = without(s, ["f_id_kommune", "f_id_strasse", "f_id_strasse_hnr", "street_name", "hnr_name"]);
      s[pick.level] = toPick(pick.option);
      const h = pick.option.data?.house_id;
      if (h) s.house_id = String(h);
    }
    s = sanitize(s);
  }
  return advance(s, hint);
}

/** Same layout the CLI's aio_save writes (classic f_id_* fields kept filled for displays/tools). */
const legacy: LegacyConfigBridge<PluginConfig> = {
  read: (cfg) => sanitize({ ...(cfg.location ?? {}), service_key: configuredServiceKey(cfg) }),
  write: (cfg, state) => {
    const s = sanitize(state);
    const { service_key, ...loc } = s;
    let location: LocationConfig;
    if (loc.api) {
      const c = loc as AbfallioCascadeState;
      location = {
        ...c,
        f_id_kommune: c.kommune?.id ?? "",
        f_id_strasse: c.strasse?.id ?? "",
        f_id_strasse_hnr: c.hnr?.id ?? "",
        street_name: cascadeLabel(c),
        hnr_name: "",
      };
    } else {
      location = loc as LocationConfig;
    }
    return { ...cfg, service_key: typeof service_key === "string" ? service_key : "", location };
  },
};

export const abfallioProvider: Provider = {
  info: {
    apiVersion: PROVIDER_API_VERSION,
    id: "abfallio",
    title: "abfall.io (AbfallPlus)",
    homepage: "https://www.abfallplus.de/",
    input: "cascade",
    features: { nextYear: true },
  },
  async start(hint) {
    const k = (hint?.operator ?? "").toLowerCase();
    if (KEY_RE.test(k)) return advance({ service_key: k }, hint);
    return operatorStep();
  },
  next,
  sanitize,
  isComplete,
  label,
  async fetch(state, ctx) {
    const s = sanitize(state);
    if (!isComplete(s)) throw new ProviderError("INVALID_STATE", "abfall.io: no region or no complete address.");
    const { service_key, ...loc } = s;
    try {
      const { ics } = await fetchAbfallioIcs(String(service_key), loc as LocationConfig, ctx.now);
      return { ics };
    } catch (err) {
      throw toProviderError(err);
    }
  },
  operatorKey: (state) => {
    const v = sanitize(state).service_key;
    return typeof v === "string" && v ? v : undefined;
  },
  legacy: legacy as unknown as LegacyConfigBridge,
};
