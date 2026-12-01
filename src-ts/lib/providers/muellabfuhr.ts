/**
 * Adapter: portal.muellabfuhr-deutschland.de (src-ts/lib/muellabfuhr-service.ts) behind the provider contract.
 * The service itself is unchanged. The location tree has no fixed levels (Ort, Ortsteil, Straße …
 * depending on the district), so levels are named by depth: "loc0", "loc1", …
 */
import {
  fetchMuellabfuhr,
  isMuellabfuhrAddressComplete,
  isValidMandatorId,
  listMandators,
  muellabfuhrLocationLabel,
  nextStep,
  sanitizeMuellabfuhrState,
} from "../muellabfuhr-service.js";
import type { MuellabfuhrConfig, MuellabfuhrPick, PluginConfig } from "../types.js";
import type { LegacyConfigBridge, LocationHint, PickInput, Provider, ProviderState, Step } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";
import { asRecord, pickFromPlaceHint, stripControlChars, toPick, toProviderError } from "./util.js";

const FRACTION_RE = /^\d{1,9}$/;
const LEVEL_LABEL = ["Place", "Village / street", "Street"];

/** Service whitelist plus the remembered fraction ids (needed for next year's export in December). */
function sanitize(input: unknown): ProviderState {
  const out = sanitizeMuellabfuhrState(input) as ProviderState;
  const f = asRecord(input).fraction_ids;
  if (Array.isArray(f)) {
    const ids = f.filter((x): x is string => typeof x === "string" && FRACTION_RE.test(x)).slice(0, 50);
    if (ids.length > 0) out.fraction_ids = ids;
  }
  return stripControlChars(out);
}

function depthOf(level: string): number {
  const m = /^loc(\d)$/.exec(level);
  return m ? Number(m[1]) : -1;
}

async function operatorStep(): Promise<Step> {
  try {
    const list = await listMandators();
    return { kind: "choose", level: "operator", label: "District", options: list.map((m) => ({ id: m.id, name: m.name })), state: {} };
  } catch (err) {
    const e = toProviderError(err);
    return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state: {} };
  }
}

async function advance(state: ProviderState, hint: LocationHint | undefined): Promise<Step> {
  if (!isValidMandatorId((state.mandator as MuellabfuhrPick | undefined)?.id)) return operatorStep();
  let step;
  try {
    step = await nextStep(state);
  } catch (err) {
    const e = toProviderError(err);
    return { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state };
  }
  if (step.done) {
    return step.complete
      ? { kind: "done", summary: muellabfuhrLocationLabel(state as MuellabfuhrConfig), state }
      : { kind: "error", code: "NOT_FOUND", message: "The portal lists no places for this district.", retryable: false, state };
  }
  const level = `loc${step.depth}`;
  const options = step.items.map((i) => ({ id: i.id, name: i.name, data: { isFinal: i.isFinal } }));
  if (step.depth <= 1) {
    const auto = pickFromPlaceHint(options, hint);
    if (auto) return next(state, { level, option: auto.option }, auto.rest);
  }
  return {
    kind: "choose",
    level,
    label: LEVEL_LABEL[Math.min(step.depth, LEVEL_LABEL.length - 1)],
    searchable: true,
    options,
    state,
  };
}

async function next(state: ProviderState, pick?: PickInput, hint?: LocationHint): Promise<Step> {
  let s = sanitize(state);
  if (pick && "option" in pick) {
    if (pick.level === "operator") {
      s = { mandator: toPick(pick.option) };
    } else {
      const d = depthOf(pick.level);
      if (d >= 0) {
        const path = ((s.path as MuellabfuhrPick[] | undefined) ?? []).slice(0, d);
        path.push(toPick(pick.option));
        s = { ...s, path, final: pick.option.data?.isFinal === true };
        delete s.fraction_ids; // other location: other fractions
      }
    }
    s = sanitize(s);
  }
  return advance(s, hint);
}

const legacy: LegacyConfigBridge<PluginConfig> = {
  read: (cfg) => sanitize(cfg.muellabfuhr ?? {}),
  write: (cfg, state) => ({ ...cfg, muellabfuhr: sanitize(state) as MuellabfuhrConfig }),
};

export const muellabfuhrProvider: Provider = {
  info: {
    apiVersion: PROVIDER_API_VERSION,
    id: "muellabfuhr",
    title: "Müllabfuhr Deutschland",
    homepage: "https://portal.muellabfuhr-deutschland.de/",
    input: "cascade",
    features: { nextYear: true },
  },
  async start(hint) {
    if (hint?.operator && isValidMandatorId(hint.operator)) {
      const op = await operatorStep();
      const m = op.kind === "choose" ? op.options.find((o) => o.id === hint.operator) : undefined;
      if (m) return advance({ mandator: toPick(m) }, hint);
      return op;
    }
    return operatorStep();
  },
  next,
  sanitize,
  isComplete: (state) => isMuellabfuhrAddressComplete(sanitize(state) as MuellabfuhrConfig),
  label: (state) => muellabfuhrLocationLabel(sanitize(state) as MuellabfuhrConfig),
  async fetch(state, ctx) {
    const s = sanitize(state) as MuellabfuhrConfig;
    if (!isMuellabfuhrAddressComplete(s)) throw new ProviderError("INVALID_STATE", "Müllabfuhr Deutschland: no complete address.");
    try {
      const { ics, config, count } = await fetchMuellabfuhr(s, ctx.now);
      const changed = (config.fraction_ids ?? []).join(",") !== (s.fraction_ids ?? []).join(",");
      return changed ? { ics, state: sanitize(config), meta: { count } } : { ics, meta: { count } };
    } catch (err) {
      throw toProviderError(err);
    }
  },
  operatorKey: (state) => (sanitize(state).mandator as { id?: string } | undefined)?.id,
  legacy: legacy as unknown as LegacyConfigBridge,
};
