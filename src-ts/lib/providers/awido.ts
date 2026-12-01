/**
 * Adapter: AWIDO / cubefour (src-ts/lib/awido-service.ts) behind the provider contract.
 * The service itself is unchanged; this file only translates between the two shapes.
 */
import {
  AWIDO_CUSTOMERS,
  awidoLocationLabel,
  fetchAwido,
  isAwidoAddressComplete,
  isValidCustomer,
  nextStep,
  sanitizeAwidoState,
} from "../awido-service.js";
import type { AwidoConfig, PluginConfig } from "../types.js";
import type { LegacyConfigBridge, LocationHint, PickInput, Provider, ProviderState, Step } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";
import { pickFromPlaceHint, stripControlChars, toPick, toProviderError, without } from "./util.js";

const LEVEL_LABEL: Record<string, string> = {
  operator: "Operator",
  place: "Place",
  street: "Street",
  hnr: "House number",
};
/** Picking a level invalidates everything below it. */
const BELOW: Record<string, string[]> = {
  operator: ["place", "street", "hnr"],
  place: ["street", "hnr"],
  street: ["hnr"],
  hnr: [],
};

function sanitize(input: unknown): ProviderState {
  return stripControlChars(sanitizeAwidoState(input)) as ProviderState;
}

function operatorStep(): Step {
  return {
    kind: "choose",
    level: "operator",
    label: LEVEL_LABEL.operator,
    searchable: true,
    options: AWIDO_CUSTOMERS.map((c) => ({ id: c.customer, name: c.title, hint: c.url })),
    state: {},
  };
}

async function advance(state: ProviderState, hint: LocationHint | undefined): Promise<Step> {
  if (!isValidCustomer(state.customer)) return operatorStep();
  let step;
  try {
    step = await nextStep(state);
  } catch (err) {
    const e = toProviderError(err);
    return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state };
  }
  if (step.done) {
    return step.complete
      ? { kind: "done", summary: awidoLocationLabel(state as AwidoConfig), state }
      : { kind: "error", code: "NOT_FOUND", message: "AWIDO lists no streets for this place.", retryable: false, state };
  }
  const options = step.items.map((i) => ({ id: i.id, name: i.name }));
  if (step.level === "place") {
    const auto = pickFromPlaceHint(options, hint);
    if (auto) return next(state, { level: "place", option: auto.option }, auto.rest);
  }
  return { kind: "choose", level: step.level, label: LEVEL_LABEL[step.level], searchable: true, options, state };
}

async function next(state: ProviderState, pick?: PickInput, hint?: LocationHint): Promise<Step> {
  let s = sanitize(state);
  if (pick && "option" in pick && pick.level in BELOW) {
    s = without(s, BELOW[pick.level]);
    if (pick.level === "operator") s = { customer: pick.option.id };
    else s[pick.level] = toPick(pick.option);
    s = sanitize(s);
  }
  return advance(s, hint);
}

const legacy: LegacyConfigBridge<PluginConfig> = {
  read: (cfg) => sanitize(cfg.awido ?? {}),
  write: (cfg, state) => ({ ...cfg, awido: sanitize(state) as AwidoConfig }),
};

export const awidoProvider: Provider = {
  info: {
    apiVersion: PROVIDER_API_VERSION,
    id: "awido",
    title: "AWIDO (cubefour)",
    homepage: "https://awido.cubefour.de/",
    input: "cascade",
    features: { nextYear: true },
  },
  async start(hint) {
    if (hint?.operator && isValidCustomer(hint.operator) && AWIDO_CUSTOMERS.some((c) => c.customer === hint.operator)) {
      return advance({ customer: hint.operator }, hint);
    }
    return operatorStep();
  },
  next,
  sanitize,
  isComplete: (state) => isAwidoAddressComplete(sanitize(state) as AwidoConfig),
  label: (state) => awidoLocationLabel(sanitize(state) as AwidoConfig),
  async fetch(state, ctx) {
    const s = sanitize(state) as AwidoConfig;
    if (!isAwidoAddressComplete(s)) throw new ProviderError("INVALID_STATE", "AWIDO: no complete address.");
    try {
      const { ics, count } = await fetchAwido(s, ctx.now);
      return { ics, meta: { count } };
    } catch (err) {
      throw toProviderError(err);
    }
  },
  operatorKey: (state) => {
    const v = sanitize(state).customer;
    return typeof v === "string" && v ? v : undefined;
  },
  legacy: legacy as unknown as LegacyConfigBridge,
};
