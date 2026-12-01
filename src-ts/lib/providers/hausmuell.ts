/**
 * Adapter: hausmuell.info / ATURIS (src-ts/lib/hausmuell-service.ts) behind the provider contract.
 * The service itself is unchanged; this file only translates between the two shapes and mirrors
 * what the admin UI does on a pick (take over egebiet / Ortsteil flag from the list entry).
 */
import {
  HAUSMUELL_PROVIDERS,
  fetchHausmuellIcs,
  hausmuellLocationLabel,
  isHausmuellAddressComplete,
  isValidSubdomain,
  nextStep,
  sameHausmuellIds,
  sanitizeHausmuellState,
} from "../hausmuell-service.js";
import type { HausmuellConfig, PluginConfig } from "../types.js";
import type { LegacyConfigBridge, LocationHint, PickInput, Provider, ProviderState, Step } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";
import { asRecord, pickFromPlaceHint, stripControlChars, toPick, toProviderError, without } from "./util.js";

const LEVEL_LABEL: Record<string, string> = {
  operator: "Portal",
  ort: "Place",
  ortsteil: "Village / district",
  strasse: "Street",
  hnr: "House number",
};
/** Picking a level invalidates everything below it, including the derived ids. */
const BELOW: Record<string, string[]> = {
  operator: ["ort", "ortsteil", "strasse", "hnr", "egebiet", "ort_has_ortsteile", "zusatz_id"],
  ort: ["ortsteil", "strasse", "hnr", "egebiet", "ort_has_ortsteile", "zusatz_id"],
  ortsteil: ["strasse", "hnr", "egebiet", "zusatz_id"],
  strasse: ["hnr", "egebiet", "zusatz_id"],
  hnr: ["zusatz_id"],
};
const PLACE_LEVELS = new Set(["ort", "ortsteil"]);

/** Service whitelist plus the cached zusatz id (saves a request per fetch; the service re-resolves it when empty). */
function sanitize(input: unknown): ProviderState {
  const out = sanitizeHausmuellState(input) as ProviderState;
  const z = asRecord(input).zusatz_id;
  if (typeof z === "string" && /^\d{1,12}$/.test(z)) out.zusatz_id = z;
  return stripControlChars(out);
}

function operatorStep(): Step {
  return {
    kind: "choose",
    level: "operator",
    label: LEVEL_LABEL.operator,
    options: HAUSMUELL_PROVIDERS.map((p) => ({ id: p.subdomain, name: p.title, hint: `${p.subdomain}.hausmuell.info` })),
    state: {},
  };
}

async function advance(state: ProviderState, hint: LocationHint | undefined): Promise<Step> {
  if (!isValidSubdomain(state.subdomain as string | undefined)) return operatorStep();
  let step;
  try {
    step = await nextStep(state as HausmuellConfig);
  } catch (err) {
    const e = toProviderError(err);
    return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state };
  }
  if (step.done) {
    return step.complete
      ? { kind: "done", summary: hausmuellLocationLabel(state as HausmuellConfig), state }
      : { kind: "error", code: "NOT_FOUND", message: "The portal lists no street for this selection.", retryable: false, state };
  }
  const options = step.items.map((i) => ({
    id: i.id,
    name: i.name,
    data: {
      ...(i.egebiet ? { egebiet: i.egebiet } : {}),
      ...(typeof i.has_ortsteile === "boolean" ? { has_ortsteile: i.has_ortsteile } : {}),
    },
  }));
  if (PLACE_LEVELS.has(step.level)) {
    const auto = pickFromPlaceHint(options, hint);
    if (auto) return next(state, { level: step.level, option: auto.option }, auto.rest);
  }
  return { kind: "choose", level: step.level, label: LEVEL_LABEL[step.level], searchable: true, options, state };
}

async function next(state: ProviderState, pick?: PickInput, hint?: LocationHint): Promise<Step> {
  let s = sanitize(state);
  if (pick && "option" in pick && pick.level in BELOW) {
    s = without(s, BELOW[pick.level]);
    if (pick.level === "operator") {
      s = { subdomain: pick.option.id };
    } else {
      s[pick.level] = toPick(pick.option);
      const d = pick.option.data ?? {};
      if (d.egebiet) s.egebiet = String(d.egebiet);
      if (pick.level === "ort" && typeof d.has_ortsteile === "boolean") s.ort_has_ortsteile = d.has_ortsteile;
    }
    s = sanitize(s);
  }
  return advance(s, hint);
}

const legacy: LegacyConfigBridge<PluginConfig> = {
  read: (cfg) => sanitize(cfg.hausmuell ?? {}),
  write: (cfg, state) => ({ ...cfg, hausmuell: sanitize(state) as HausmuellConfig }),
};

export const hausmuellProvider: Provider = {
  info: {
    apiVersion: PROVIDER_API_VERSION,
    id: "hausmuell",
    title: "hausmuell.info (ATURIS)",
    homepage: "https://www.aturis.de/",
    input: "cascade",
    features: { nextYear: true },
  },
  async start(hint) {
    if (hint?.operator && HAUSMUELL_PROVIDERS.some((p) => p.subdomain === hint.operator)) {
      return advance({ subdomain: hint.operator }, hint);
    }
    return operatorStep();
  },
  next,
  sanitize,
  isComplete: (state) => isHausmuellAddressComplete(sanitize(state) as HausmuellConfig),
  label: (state) => hausmuellLocationLabel(sanitize(state) as HausmuellConfig),
  async fetch(state, ctx) {
    const s = sanitize(state) as HausmuellConfig;
    if (!isHausmuellAddressComplete(s)) throw new ProviderError("INVALID_STATE", "hausmuell.info: no complete address.");
    try {
      const { ics, config } = await fetchHausmuellIcs(s, ctx.now);
      // Ids re-resolved by name (portal re-import) or zusatz id learned: hand back for saving.
      const changed = !sameHausmuellIds(config, s) || (config.zusatz_id ?? "") !== (s.zusatz_id ?? "");
      return changed ? { ics, state: sanitize(config) } : { ics };
    } catch (err) {
      throw toProviderError(err);
    }
  },
  operatorKey: (state) => {
    const v = sanitize(state).subdomain;
    return typeof v === "string" && v ? v : undefined;
  },
  legacy: legacy as unknown as LegacyConfigBridge,
};
