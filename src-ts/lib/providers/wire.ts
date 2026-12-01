/**
 * Wire format between the admin UI (ajax.php → CLI) and the providers: every value arriving here is
 * untrusted and validated before a provider sees it. Responses carry the contract version.
 */
import type { PluginConfig } from "../types.js";
import { findProvider, listProviders } from "./registry.js";
import type { LocationHint, PickInput, Provider, ProviderInfo, ProviderState, Step } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";
import { asRecord, stripControlChars } from "./util.js";

export interface StepRequest {
  provider: Provider;
  /** Missing → start(). */
  state?: ProviderState;
  pick?: PickInput;
  hint?: LocationHint;
}

const str = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.length > 0 ? stripControlChars(v).slice(0, max) : undefined;

export function parseHint(input: unknown): LocationHint | undefined {
  const o = asRecord(input);
  const h: LocationHint = {};
  const operator = str(o.operator, 64);
  if (operator && /^[A-Za-z0-9._-]+$/.test(operator)) h.operator = operator;
  const place = asRecord(o.place);
  const name = str(place.name, 120);
  if (name) h.place = { name, ...(str(place.municipality, 120) ? { municipality: str(place.municipality, 120)! } : {}) };
  if (typeof o.ags === "string" && /^\d{5}$/.test(o.ags)) h.ags = o.ags;
  const ort = str(o.ort, 120);
  if (ort) h.ort = ort;
  return Object.keys(h).length ? h : undefined;
}

export function parsePick(input: unknown): PickInput | undefined {
  const o = asRecord(input);
  const level = str(o.level, 32);
  if (!level || !/^[a-z0-9_-]+$/i.test(level)) return undefined;
  if (o.option !== undefined) {
    const opt = asRecord(o.option);
    const id = str(opt.id, 200);
    if (!id) return undefined;
    const data: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(asRecord(opt.data)).slice(0, 16)) {
      if (!/^[a-z0-9_]{1,32}$/i.test(k)) continue;
      if (typeof v === "string") data[k] = stripControlChars(v).slice(0, 200);
      else if (typeof v === "number" && Number.isFinite(v)) data[k] = v;
      else if (typeof v === "boolean") data[k] = v;
    }
    return { level, option: { id, name: str(opt.name, 200) ?? "", ...(Object.keys(data).length ? { data } : {}) } };
  }
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries(asRecord(o.values)).slice(0, 16)) {
    if (/^[a-z0-9_]{1,32}$/i.test(k) && typeof v === "string") values[k] = stripControlChars(v).slice(0, 2000);
  }
  return { level, values };
}

export function parseStepRequest(raw: unknown): StepRequest {
  const o = asRecord(raw);
  const provider = typeof o.provider === "string" ? findProvider(o.provider) : undefined;
  if (!provider) throw new ProviderError("INVALID_STATE", "Unknown data source.");
  return {
    provider,
    state: o.state === undefined || o.state === null ? undefined : provider.sanitize(o.state),
    pick: parsePick(o.pick),
    hint: parseHint(o.hint),
  };
}

export type WireStep = Step & { apiVersion: number; provider: string };

/** One step for the UI. Provider errors come back as a Step of kind "error". */
export async function runStep(req: StepRequest): Promise<WireStep> {
  let step: Step;
  try {
    step = req.state === undefined ? await req.provider.start(req.hint) : await req.provider.next(req.state, req.pick, req.hint);
  } catch (err) {
    const e = err instanceof ProviderError ? err : new ProviderError("NETWORK", err instanceof Error ? err.message : String(err));
    step = { kind: "error", code: e.code, message: e.message, retryable: e.retryable, state: req.state ?? {} };
  }
  return { ...step, apiVersion: PROVIDER_API_VERSION, provider: req.provider.info.id };
}

/**
 * Config after saving a complete address of `provider`. Legacy providers write their old fields
 * (downgrade-safe), contract providers `providers.<id>`. A different source clears the category filter
 * (category names differ per operator).
 */
export function configWithSavedState(prev: PluginConfig, provider: Provider, rawState: unknown): PluginConfig {
  const state = provider.sanitize(rawState);
  if (!provider.isComplete(state)) throw new ProviderError("INVALID_STATE", "Address incomplete.");
  const changed = (prev.provider ?? "abfallio") !== provider.info.id;
  const base: PluginConfig = { ...prev, provider: provider.info.id, ...(changed ? { categories_filter: [] } : {}) };
  if (provider.legacy) return provider.legacy.write(base as Record<string, unknown>, state) as PluginConfig;
  return { ...base, providers: { ...(prev.providers ?? {}), [provider.info.id]: state } };
}

/** What is configured right now (Location tab: active radio, saved address, map outline). */
export interface CurrentSelection {
  provider: string;
  complete: boolean;
  label: string;
  operator?: string;
  /** District of the address when known (calendar link: from the map). */
  ags?: string;
  state: ProviderState;
}

export function currentSelection(cfg: PluginConfig, providerId: string): CurrentSelection | null {
  const p = findProvider(providerId);
  if (!p) return null;
  const state = p.sanitize(p.legacy ? p.legacy.read(cfg as Record<string, unknown>) : (cfg.providers?.[p.info.id] ?? {}));
  const ags = typeof state.ags === "string" && /^\d{5}$/.test(state.ags) ? state.ags : undefined;
  return {
    provider: p.info.id,
    complete: p.isComplete(state),
    label: p.label(state),
    operator: p.operatorKey?.(state),
    ...(ags ? { ags } : {}),
    state,
  };
}

/** "Delete saved address": legacy providers clear their old fields, contract providers providers.<id>. */
export function configWithoutState(prev: PluginConfig, provider: Provider): PluginConfig {
  if (provider.legacy) return provider.legacy.write(prev as Record<string, unknown>, {}) as PluginConfig;
  const providers = { ...(prev.providers ?? {}) };
  delete providers[provider.info.id];
  return { ...prev, providers };
}

/** Public info for the UI (title, notes, input kind). */
export function providerInfos(): (ProviderInfo & { legacy: boolean })[] {
  return listProviders().map((p) => ({ ...p.info, legacy: !!p.legacy }));
}
