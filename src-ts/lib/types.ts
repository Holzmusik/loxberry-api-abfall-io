export interface LocationConfig {
  f_id_kommune?: string;
  f_id_strasse?: string;
  f_id_strasse_hnr?: string;
  street_name?: string;
  hnr_name?: string;
  /**
   * Set by the click-through address selection (since 1.6): which abfall.io API generation the key uses.
   * Configs without it use the original street-first flow unchanged.
   */
  api?: "legacy" | "v3";
  kommune?: { id: string; name: string };
  bezirk?: { id: string; name: string };
  strasse?: { id: string; name: string };
  hnr?: { id: string; name: string };
  /** v3: idHouseNumber. */
  house_id?: string;
}

export interface MqttConfig {
  enabled?: boolean;
  use_loxberry_broker?: boolean;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  topic_prefix?: string;
  retain?: boolean;
  /** Connect with TLS (`mqtts://`, usually port 8883) instead of plain text. */
  tls?: boolean;
  /**
   * PEM file with the CA that signed the broker certificate (self-signed / own CA).
   * Empty = the system CA store (publicly signed certificates).
   */
  tls_ca_file?: string;
  /**
   * Name the broker certificate is issued for, when it differs from the host the plugin connects to
   * (e.g. connecting to `localhost`, certificate for `loxberry.local`).
   */
  tls_servername?: string;
}

export interface MqttPublishStatus {
  ok: boolean;
  last: string;
  message?: string;
  topics_published?: number;
  broker?: string;
  /**
   * Category topic slugs present on the broker after this publish. Used to clear the retained
   * topics of categories that disappear later (expired, filter changed, end of year).
   */
  category_slugs?: string[];
}

/** One chosen entry of the hausmuell.info address cascade. */
export interface HausmuellPick {
  id: string;
  name: string;
}

/** Address on an ATURIS hausmuell.info portal (`https://<subdomain>.hausmuell.info/`). */
export interface HausmuellConfig {
  subdomain?: string;
  ort?: HausmuellPick;
  ortsteil?: HausmuellPick;
  strasse?: HausmuellPick;
  hnr?: HausmuellPick;
  /** Entsorgungsgebiet id – the value that actually selects the calendar. */
  egebiet?: string;
  /** Cached `check_zusatz` result (front/back house); re-resolved when empty. */
  zusatz_id?: string;
}

/** One node chosen on portal.muellabfuhr-deutschland.de (district or location UUID). */
export interface MuellabfuhrPick {
  id: string;
  name: string;
}

/** Address on portal.muellabfuhr-deutschland.de. */
export interface MuellabfuhrConfig {
  /** District ("mandator"), e.g. { id: "7", name: "Landkreis Hildburghausen" }. */
  mandator?: MuellabfuhrPick;
  /** Chosen location nodes from the root down (Ort, Ortsteil, Straße); the last one is used. */
  path?: MuellabfuhrPick[];
  /** Fraction ids seen so far (needed for the next-year ICS export). */
  fraction_ids?: string[];
}

/** One chosen AWIDO node (place / street / house number, all UUIDs). */
export interface AwidoPick {
  id: string;
  name: string;
}

/** Address on an AWIDO (cubefour) customer. */
export interface AwidoConfig {
  /** Customer key, e.g. "awhas" (Landkreis Haßberge). */
  customer?: string;
  place?: AwidoPick;
  street?: AwidoPick;
  hnr?: AwidoPick;
}

/** One chosen offizium node (Gemeinde / Ortsteil, numeric ids). */
export interface OffiziumPick {
  id: string;
  name: string;
}

/** Address on an offizium "Abfuhr-Wecker" district (e.g. Landkreis Rhön-Grabfeld). */
export interface OffiziumConfig {
  instance?: string;
  city?: OffiziumPick;
  area?: OffiziumPick;
}

/** The five upstreams from before the provider contract (own config blocks). */
export type LegacyProviderId = "abfallio" | "hausmuell" | "muellabfuhr" | "awido" | "offizium";
export const LEGACY_PROVIDER_IDS: readonly LegacyProviderId[] = ["abfallio", "hausmuell", "muellabfuhr", "awido", "offizium"];

/**
 * Which upstream delivers the schedule. Missing = `abfallio` (configs from before 1.6).
 * Besides the legacy ids: the id of any contract provider in providers/registry.ts (e.g. "ics").
 */
export type ProviderId = LegacyProviderId | (string & {});

export interface PluginConfig {
  provider?: ProviderId;
  /** State of contract providers without a legacy block, by provider id (see docs/provider-contract.md). */
  providers?: Record<string, Record<string, unknown>>;
  hausmuell?: HausmuellConfig;
  muellabfuhr?: MuellabfuhrConfig;
  awido?: AwidoConfig;
  offizium?: OffiziumConfig;
  service_key?: string;
  /**
   * Optional https URL: JSON array of { title, url, service_id } or the upstream
   * `AbfallIO.py` from mampfes/hacs_waste_collection_schedule (default if unset).
   * Host must be on the GitHub allowlist.
   */
  service_map_url?: string;
  language?: string;
  location?: LocationConfig;
  fetch_interval_hours?: number;
  fetch_fuzz_minutes?: number;
  categories_filter?: string[];
  mqtt?: MqttConfig;
}

export interface WasteEntry {
  tage: number;
  datum: string;
  /** Localized weekday (UI / MQTT string). */
  wochentag: string;
  /**
   * ISO weekday number 1 = Monday … 7 = Sunday (Loxone-friendly; optional on old caches).
   */
  wochentag_num?: number;
}

/**
 * Outcome of the last fetch attempt:
 * `ok` = dates received; `no_future_dates` = upstream reachable but no upcoming dates
 * (typical between the last collection of a year and the next year's publication);
 * `error` = fetch failed (network, portal, address) – cached dates are still served.
 */
export type FetchStatus = "ok" | "no_future_dates" | "error";

export interface WasteData {
  /** Last successful fetch (local time). Not touched by the hourly recompute or by failures. */
  timestamp: string;
  standort: string;
  location: string;
  termine: Record<string, WasteEntry>;
  next_fetch_due?: string;
  next_fetch_offset_minutes?: number;
  mqtt?: MqttPublishStatus;
  /**
   * All upcoming dates per (filtered) category as local `YYYY-MM-DD`, ascending. Lets the
   * hourly run recompute `termine` after midnight without contacting the upstream.
   */
  upcoming?: Record<string, string[]>;
  /** Missing on caches written before this field existed = `ok`. */
  status?: FetchStatus;
  /** Unix seconds of the last successful fetch (same instant as `timestamp`). */
  last_success_unix?: number;
  /** Last fetch attempt, successful or not (local time). */
  last_attempt?: string;
  /** Consecutive failed fetch attempts (0 after a success); drives the retry backoff. */
  failed_attempts?: number;
  /** Error message of the last failed attempt (only while `status` is `error`). */
  error?: string;
  /** Local time `termine` was last recomputed from `upcoming`. */
  recomputed_at?: string;
}

export interface ApiStatus {
  cookie_status: string;
  cookie_created: string;
  cookie_expires: string;
  client_id: string;
  last_fetch: string;
  next_fetch_due: string;
  location: string;
  /** True if a 32-hex service key is stored. */
  has_region: boolean;
  /** Human name from service map, or short key hint if unknown. */
  region_title: string;
  /** True if a street (f_id_strasse) is stored. */
  has_street: boolean;
  location_api: string;
  termine_count: number;
  cached_data: Partial<WasteData> | Record<string, never>;
  api_mode: string;
  mqtt: MqttPublishStatus;
  /**
   * LoxBerry merged cron at `system/cron/cron.d/<FOLDER>` (see plugin `FOLDER` in `plugin.cfg`).
   * Omitted in dev or when $LBHOMEDIR / plugin id cannot be inferred.
   */
  install_cron?: {
    merged_cron_path: string;
    file_exists: boolean;
    /** True = unexpanded `REPLACELB*` in file (node would log MODULE_NOT_FOUND). */
    replacelb_placeholder_found: boolean;
    /** Cron invokes `run_fetch.sh` (runtime Node resolution) instead of a hard-coded binary. */
    uses_fetch_wrapper: boolean;
    /** Cron calls `fetch.cjs` via an absolute `…/node …/fetch.cjs` path. */
    hardcoded_node_invocation: boolean;
    /** Legacy cron likely broken when Node is not at the hard-coded path (see issue #12). */
    node_path_likely_broken: boolean;
  } | null;
  /** Which region list file is in use (bundled in plugin vs downloaded to user data). */
  service_map?: {
    source: "user" | "bundled" | "none";
    count: number;
  };
  /** False until the user has saved a 32-hex abfall.io service key in Settings. */
  service_key_configured?: boolean;
  /** Active upstream (`abfallio` default). */
  provider?: ProviderId;
  /** How far the known dates reach (early warning; same as MQTT calendar_*). Missing without cache. */
  calendar?: {
    /** DD.MM.YYYY, "" when no upcoming date is known. */
    end: string;
    /** -1 when no upcoming date is known. */
    days_left: number;
    expiring: boolean;
  };
}

export interface SearchItem {
  id: string;
  name: string;
}
