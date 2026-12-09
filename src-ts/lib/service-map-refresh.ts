import fs from "node:fs";
import path from "node:path";
import { log } from "./logger.js";
import { resolvePaths } from "./paths.js";
import { clearServiceMapCacheForTests, type ServiceMapEntry } from "./service-map.js";
import type { PluginConfig } from "./types.js";

/** Same list as in Home Assistant `waste_collection_schedule` / `AbfallIO` (mampfes/hacs_waste_collection_schedule). */
export const DEFAULT_SERVICE_MAP_SOURCE_URL =
  "https://raw.githubusercontent.com/mampfes/hacs_waste_collection_schedule/master/custom_components/waste_collection_schedule/waste_collection_schedule/service/AbfallIO.py";

/** Home Assistant list of customers on the abfall.io v3 (GraphQL) API — many migrated with a new key. */
export const DEFAULT_V3_SERVICE_MAP_SOURCE_URL =
  "https://raw.githubusercontent.com/mampfes/hacs_waste_collection_schedule/master/custom_components/waste_collection_schedule/waste_collection_schedule/service/AbfallIOGraphQL.py";

/**
 * Merge the legacy and v3 lists: a v3 entry with the same title replaces the legacy entry (its old key no longer
 * works), other v3 entries are appended; duplicate keys are dropped.
 */
export function mergeServiceMaps(legacy: ServiceMapEntry[], v3: ServiceMapEntry[]): ServiceMapEntry[] {
  const norm = (s: string): string => s.trim().toLowerCase();
  const v3Titles = new Set(v3.map((e) => norm(e.title)));
  const out = legacy.filter((e) => !v3Titles.has(norm(e.title)));
  const seen = new Set(out.map((e) => e.service_id));
  for (const e of v3) {
    if (!seen.has(e.service_id)) {
      out.push(e);
      seen.add(e.service_id);
    }
  }
  return out;
}

const FETCH_TIMEOUT_MS = 45_000;

function isHttpsUrl(href: string): boolean {
  try {
    const u = new URL(href);
    return u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Repositories a region list may come from: the Home Assistant source the list is maintained in,
 * and this plugin (original and fork). Any other GitHub repository is refused – everybody can host
 * a file on GitHub, so a host-only check would let a forged request plant its own region list.
 */
const ALLOWED_SERVICE_MAP_REPOS = [
  "mampfes/hacs_waste_collection_schedule",
  "holzmusik/loxberry-api-abfall-io",
  "spid3r/loxberry-api-abfall-io",
];

/** Largest accepted region list (the real one is ~30 KB). */
export const MAX_SERVICE_MAP_BYTES = 2 * 1024 * 1024;

/**
 * Only https, only raw.githubusercontent.com / github.com (…/raw/…) files of the repositories above.
 * Custom `service_map_url` in abfall.json must point into one of them.
 */
export function isAllowedServiceMapUrl(href: string): boolean {
  if (!isHttpsUrl(href)) {
    return false;
  }
  const u = new URL(href);
  if (u.username || u.password || (u.port && u.port !== "443")) {
    return false;
  }
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.some((p) => p === ".." || p === ".")) {
    return false;
  }
  const repo = parts.slice(0, 2).join("/").toLowerCase();
  if (!ALLOWED_SERVICE_MAP_REPOS.includes(repo)) {
    return false;
  }
  if (u.hostname === "raw.githubusercontent.com") {
    return parts.length >= 4;
  }
  if (u.hostname === "github.com") {
    // https://github.com/<owner>/<repo>/raw/<ref>/<path> (redirects to raw.githubusercontent.com)
    return parts.length >= 5 && parts[2] === "raw";
  }
  return false;
}

/** Printable, single-line text of reasonable length (region titles come from a downloaded file). */
function isCleanText(s: string, max: number): boolean {
  return s.length > 0 && s.length <= max && !/[\u0000-\u001f\u007f<>]/.test(s);
}

function isValidEntry(e: ServiceMapEntry): boolean {
  return isCleanText(e.title, 120) && /^https?:\/\//i.test(e.url) && isCleanText(e.url, 300);
}

/**
 * Parse `AbfallIO.py` body (SERVICE_MAP = [ { "title", "url", "service_id" }, ... ]).
 */
export function parseServiceMapFromAbfallIoPy(source: string): ServiceMapEntry[] {
  if (!source.includes("SERVICE_MAP")) {
    return [];
  }
  const out: ServiceMapEntry[] = [];
  const re =
    /"title"\s*:\s*"((?:\\.|[^"\\])*)"\s*,\s*"url"\s*:\s*"((?:\\.|[^"\\])*)"\s*,\s*"service_id"\s*:\s*"([a-fA-F0-9]{32})"/g;
  let m: RegExpExecArray | null = re.exec(source);
  while (m !== null) {
    const title = m[1].replace(/\\"/g, '"');
    const url = m[2].replace(/\\"/g, '"');
    const service_id = m[3].toLowerCase();
    if (service_id.length === 32 && isValidEntry({ title, url, service_id })) {
      out.push({ title, url, service_id });
    }
    m = re.exec(source);
  }
  return out;
}

/** Exported for unit tests. */
export function parseServiceMapText(body: string): ServiceMapEntry[] {
  const t = body.trim();
  if (t.startsWith("[")) {
    const arr = JSON.parse(t) as ServiceMapEntry[];
    if (!Array.isArray(arr)) {
      return [];
    }
    return arr.filter(
      (r) =>
        r &&
        typeof r.title === "string" &&
        typeof r.url === "string" &&
        typeof r.service_id === "string" &&
        /^[a-fA-F0-9]{32}$/.test(r.service_id) &&
        isValidEntry(r),
    );
  }
  return parseServiceMapFromAbfallIoPy(body);
}

export interface RefreshServiceMapResult {
  success: boolean;
  count?: number;
  source_url?: string;
  user_path?: string;
  error?: string;
}

/**
 * Download a region list. Redirects are followed by hand (max. 3) and every target is checked against
 * the allowlist again; the body is capped at {@link MAX_SERVICE_MAP_BYTES}.
 */
export async function fetchServiceMapBody(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<string> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    let current = url;
    for (let hop = 0; hop <= 3; hop += 1) {
      if (!isAllowedServiceMapUrl(current)) {
        throw new Error(`URL not allowed: ${current}`);
      }
      const res = await fetch(current, {
        method: "GET",
        signal: ac.signal,
        redirect: "manual",
        headers: { "User-Agent": "loxberry-api-abfall-io/1.0 (region list refresh)" },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) throw new Error(`HTTP ${res.status} without location`);
        current = new URL(loc, current).toString();
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      return await readCapped(res, MAX_SERVICE_MAP_BYTES);
    }
    throw new Error("Too many redirects");
  } finally {
    clearTimeout(t);
  }
}

async function readCapped(res: Response, max: number): Promise<string> {
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > max) {
    throw new Error(`Region list too large (${declared} bytes)`);
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new Error(`Region list too large (> ${max} bytes)`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

/**
 * Download upstream list, validate, write to `{dataDir}/abfallio-service-map.json` (LoxBerry user data, writable).
 */
export async function refreshServiceMapToUserFile(
  cfg: PluginConfig,
  explicitUrl?: string,
): Promise<RefreshServiceMapResult> {
  const href = (explicitUrl || cfg.service_map_url || DEFAULT_SERVICE_MAP_SOURCE_URL).trim();
  if (!isAllowedServiceMapUrl(href)) {
    return {
      success: false,
      error: `URL not allowed (https file of ${ALLOWED_SERVICE_MAP_REPOS.join(" / ")} on raw.githubusercontent.com or github.com/…/raw/…)`,
    };
  }
  let body: string;
  try {
    body = await fetchServiceMapBody(href);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    log.warn(`Service map download failed: ${msg}`);
    return { success: false, error: msg, source_url: href };
  }
  let entries: ServiceMapEntry[] = [];
  try {
    entries = parseServiceMapText(body);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, error: `Parse failed: ${msg}`, source_url: href };
  }
  if (entries.length < 1) {
    return { success: false, error: "No regions parsed from source", source_url: href };
  }
  // With the default source, also merge the abfall.io v3 (GraphQL) list: customers that migrated got new keys.
  if (href === DEFAULT_SERVICE_MAP_SOURCE_URL) {
    try {
      const v3 = parseServiceMapFromAbfallIoPy(await fetchServiceMapBody(DEFAULT_V3_SERVICE_MAP_SOURCE_URL));
      entries = mergeServiceMaps(entries, v3);
      log.info(`Service map: merged ${v3.length} abfall.io v3 entries`);
    } catch (e) {
      log.warn(`Service map: v3 list not merged (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  const { dataDir } = resolvePaths();
  fs.mkdirSync(dataDir, { recursive: true });
  const userPath = path.join(dataDir, "abfallio-service-map.json");
  fs.writeFileSync(userPath, JSON.stringify(entries, null, 2), "utf-8");
  clearServiceMapCacheForTests();
  log.info(`Service map written: ${userPath} (${entries.length} entries) from ${href}`);
  return { success: true, count: entries.length, source_url: href, user_path: userPath };
}
