/**
 * Provider contract: the only interface between the plugin core and a data source.
 * Specification and rules: docs/provider-contract.md.
 *
 * The core (cron, cache, ICS parsing, category filter, MQTT, Loxone/JSON output, config file, UI)
 * never branches on a provider id. A provider never touches the UI, the cache, MQTT or the config file.
 */

/** Bump only for breaking changes of this file; the UI/CLI wire format carries it. */
export const PROVIDER_API_VERSION = 1;

/**
 * Opaque to the core, JSON-serialisable. A provider keeps ids AND display names in it so it can
 * re-resolve ids that changed upstream (as hausmuell.info does via its names).
 */
export type ProviderState = Record<string, unknown>;

export interface ProviderInfo {
  apiVersion: typeof PROVIDER_API_VERSION;
  /** Stable id, stored in the config ("abfallio", "awido", …). Never rename. */
  id: string;
  /** Display name of the data source. */
  title: string;
  homepage?: string;
  /** Short hint shown with the source (e.g. "unofficial use, no support"). Plain text. */
  notes?: string;
  /** How the address is entered: a chain of lists, or a single form (ICS URL, key …). */
  input: "cascade" | "form";
  features: {
    /** The upstream publishes the next year (the core then fetches more often around new year). */
    nextYear?: boolean;
  };
}

export interface StepOption {
  /** Opaque to the core; passed back in PickInput. */
  id: string;
  name: string;
  /** Secondary line, e.g. the portal domain. */
  hint?: string;
  /**
   * Extra values the provider needs back when this option is picked (e.g. an area id the
   * upstream delivers with the list entry). Opaque to the core and the UI: passed back unchanged.
   */
  data?: Record<string, string | number | boolean>;
}

export interface FormField {
  name: string;
  label: string;
  type: "text" | "url";
  required?: boolean;
  /** Regular expression the UI may use for immediate feedback; the provider validates again. */
  pattern?: string;
  placeholder?: string;
  value?: string;
}

/** What the user did on the step that was shown last. */
export type PickInput =
  | { level: string; option: StepOption }
  | { level: string; values: Record<string, string> };

export type Step =
  | {
      kind: "choose";
      /** Provider-defined level id ("operator", "place", "street", …). */
      level: string;
      /** Already translated label for the list, e.g. "Ort wählen". */
      label: string;
      options: StepOption[];
      /** The UI offers a filter field (long lists). */
      searchable?: boolean;
      state: ProviderState;
    }
  | { kind: "form"; level: string; label: string; fields: FormField[]; state: ProviderState }
  | { kind: "done"; summary: string; state: ProviderState }
  /** Only during the address selection. fetch() throws ProviderError instead. */
  | { kind: "error"; code: ProviderErrorCode; message: string; retryable: boolean; state: ProviderState };

export type ProviderErrorCode =
  /** Upstream reachable, but no upcoming dates (typically before the next year is published). */
  | "NO_DATES"
  /** The saved address / operator does not exist upstream any more. */
  | "NOT_FOUND"
  /** abfall.io-style key rejected or bound to the operator's website. */
  | "KEY_REJECTED"
  /** Response no longer has the expected shape. */
  | "UPSTREAM_CHANGED"
  | "RATE_LIMITED"
  | "NETWORK"
  /** State/input that sanitize() or next() cannot use. */
  | "INVALID_STATE";

export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    message: string,
    readonly retryable = code === "NETWORK" || code === "RATE_LIMITED",
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export function isProviderError(err: unknown): err is ProviderError {
  return err instanceof ProviderError;
}

export interface Logger {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
}

/** HTTP access provided by the core (timeouts, User-Agent, logging). Optional during the adapter phase. */
export type HttpClient = (url: string, init?: RequestInit & { timeoutMs?: number }) => Promise<Response>;

export interface FetchContext {
  now: Date;
  log: Logger;
  signal?: AbortSignal;
  /** Not yet used by the five adapted providers (they call fetch() themselves); new providers should. */
  http?: HttpClient;
}

export interface FetchResult {
  /** iCalendar text; it goes through the shared ICS path of the core. */
  ics: string;
  /** Updated state (re-resolved ids, remembered categories …); the core persists it if it differs. */
  state?: ProviderState;
  meta?: { count?: number; notes?: string[] };
}

/**
 * Suggestion from the core. Everything optional; a provider MAY use it to preselect, never has to.
 * - operator: the map's "take over" button (AWIDO customer, hausmuell subdomain, abfall.io key …)
 * - place: a municipality / village picked in the map search ({ name, municipality } for villages)
 * - address fields / coordinates: e.g. from the Miniserver location (later phase)
 */
export interface LocationHint {
  operator?: string;
  place?: { name: string; municipality?: string };
  plz?: string;
  ort?: string;
  strasse?: string;
  hnr?: string;
  lat?: number;
  lon?: number;
  /** District key (AGS, 5 digits), determined by the core. */
  ags?: string;
}

/** One operator of a provider and the districts it covers (for the region map). */
export interface CoverageOperator {
  /** Same value as LocationHint.operator. */
  key: string;
  title: string;
  areas: { ags: string; part?: string[] }[];
}

/**
 * Bridge to the config layout used before the contract existed. Only the five original providers
 * have one; it keeps configs readable AND keeps writing the old fields, so an older plugin version
 * still understands a config saved by a newer one (downgrade-safe). New providers leave it out and
 * live in `providers.<id>`.
 */
export interface LegacyConfigBridge<C = Record<string, unknown>> {
  read(cfg: C): ProviderState;
  write(cfg: C, state: ProviderState): C;
}

/** Context for the address steps (tests pass the recording time). */
export interface StepContext {
  now: Date;
}

export interface Provider {
  readonly info: ProviderInfo;

  /** First step; with hint.operator (and hint.place) the provider may skip ahead. */
  start(hint?: LocationHint, ctx?: StepContext): Promise<Step>;
  /** One step further. No side effects: everything it needs is in state + pick. */
  next(state: ProviderState, pick?: PickInput, hint?: LocationHint, ctx?: StepContext): Promise<Step>;
  /** Validate untrusted input (UI/CLI/config). Throws ProviderError("INVALID_STATE"). */
  sanitize(input: unknown): ProviderState;
  isComplete(state: ProviderState): boolean;
  /** Human-readable location, e.g. "Meiningen, Hauptstraße 1". Must not contain keys/secrets. */
  label(state: ProviderState): string;

  /** Download the calendar for a complete state. Throws ProviderError (NO_DATES, NETWORK, …). */
  fetch(state: ProviderState, ctx: FetchContext): Promise<FetchResult>;

  /** Operators with their districts, for the region map (optional). */
  coverage?(): CoverageOperator[];
  /**
   * Operator of a (saved) state, as used for LocationHint.operator and the region map
   * (e.g. AWIDO customer, abfall.io key). Undefined for providers without operators (calendar link).
   */
  operatorKey?(state: ProviderState): string | undefined;
  /** Only for the five providers that predate the contract. */
  legacy?: LegacyConfigBridge;
}
