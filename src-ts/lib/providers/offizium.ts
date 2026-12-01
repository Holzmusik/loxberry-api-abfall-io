/**
 * Adapter: offizium "Abfuhr-Wecker" (src-ts/lib/offizium-service.ts) behind the provider contract.
 * The service itself is unchanged; this file only translates between the two shapes.
 */
import {
  OFFIZIUM_INSTANCES,
  fetchOffizium,
  findInstance,
  isOffiziumAddressComplete,
  nextStep,
  offiziumLocationLabel,
  sanitizeOffiziumState,
} from "../offizium-service.js";
import type { OffiziumConfig, PluginConfig } from "../types.js";
import type { LegacyConfigBridge, LocationHint, PickInput, Provider, ProviderState, Step } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";
import { pickFromPlaceHint, stripControlChars, toPick, toProviderError, without } from "./util.js";

const LEVEL_LABEL: Record<string, string> = { operator: "District", city: "Municipality", area: "Village / district" };
const BELOW: Record<string, string[]> = { operator: ["city", "area"], city: ["area"], area: [] };

function sanitize(input: unknown): ProviderState {
  return stripControlChars(sanitizeOffiziumState(input)) as ProviderState;
}

function operatorStep(): Step {
  return {
    kind: "choose",
    level: "operator",
    label: LEVEL_LABEL.operator,
    options: OFFIZIUM_INSTANCES.map((i) => ({ id: i.id, name: i.title, hint: i.url })),
    state: {},
  };
}

async function advance(state: ProviderState, hint: LocationHint | undefined): Promise<Step> {
  if (!findInstance(state.instance as string | undefined)) return operatorStep();
  let step;
  try {
    step = await nextStep(state);
  } catch (err) {
    const e = toProviderError(err);
    return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state };
  }
  if (step.done) {
    return step.complete
      ? { kind: "done", summary: offiziumLocationLabel(state as OffiziumConfig), state }
      : { kind: "error", code: "NOT_FOUND", message: "No villages listed for this municipality.", retryable: false, state };
  }
  const options = step.items.map((i) => ({ id: i.id, name: i.name }));
  const auto = pickFromPlaceHint(options, hint);
  if (auto) return next(state, { level: step.level, option: auto.option }, auto.rest);
  return { kind: "choose", level: step.level, label: LEVEL_LABEL[step.level], searchable: true, options, state };
}

async function next(state: ProviderState, pick?: PickInput, hint?: LocationHint): Promise<Step> {
  let s = sanitize(state);
  if (pick && "option" in pick && pick.level in BELOW) {
    s = without(s, BELOW[pick.level]);
    if (pick.level === "operator") s = { instance: pick.option.id };
    else s[pick.level] = toPick(pick.option);
    s = sanitize(s);
  }
  return advance(s, hint);
}

const legacy: LegacyConfigBridge<PluginConfig> = {
  read: (cfg) => sanitize(cfg.offizium ?? {}),
  write: (cfg, state) => ({ ...cfg, offizium: sanitize(state) as OffiziumConfig }),
};

export const offiziumProvider: Provider = {
  info: {
    apiVersion: PROVIDER_API_VERSION,
    id: "offizium",
    title: "Abfuhr-Wecker (offizium)",
    homepage: "https://www.sqronline.de/",
    input: "cascade",
    features: { nextYear: true },
  },
  async start(hint) {
    if (hint?.operator && findInstance(hint.operator)) return advance({ instance: hint.operator }, hint);
    return operatorStep();
  },
  next,
  sanitize,
  isComplete: (state) => isOffiziumAddressComplete(sanitize(state) as OffiziumConfig),
  label: (state) => offiziumLocationLabel(sanitize(state) as OffiziumConfig),
  async fetch(state) {
    const s = sanitize(state) as OffiziumConfig;
    if (!isOffiziumAddressComplete(s)) throw new ProviderError("INVALID_STATE", "Abfuhr-Wecker: no complete address.");
    try {
      const { ics, count } = await fetchOffizium(s);
      return { ics, meta: { count } };
    } catch (err) {
      throw toProviderError(err);
    }
  },
  operatorKey: (state) => {
    const v = sanitize(state).instance;
    return typeof v === "string" && v ? v : undefined;
  },
  legacy: legacy as unknown as LegacyConfigBridge,
};
