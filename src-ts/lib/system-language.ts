import fs from "node:fs";
import path from "node:path";
import { getLoxBerryHomeAndPlugin } from "./paths.js";
import type { PluginConfig } from "./types.js";

let cached: { home: string; lang: string } | null = null;

/**
 * LoxBerry system language (two letters, lower case) or "" when unknown:
 * config/system/general.json (LoxBerry 3: Base.Lang), else general.cfg [BASE] LANG.
 */
export function loxberrySystemLanguage(lbhomedir = getLoxBerryHomeAndPlugin().lbhomedir): string {
  if (!lbhomedir) return "";
  if (cached && cached.home === lbhomedir) return cached.lang;
  let lang = "";
  try {
    const j = JSON.parse(fs.readFileSync(path.join(lbhomedir, "config", "system", "general.json"), "utf-8")) as Record<string, unknown>;
    const base = (j.Base ?? j.base ?? j.BASE) as Record<string, unknown> | undefined;
    const v = base?.Lang ?? base?.lang ?? base?.LANG;
    if (typeof v === "string") lang = v;
  } catch {
    /* LoxBerry 2 or not on an appliance */
  }
  if (!lang) {
    for (const p of [path.join(lbhomedir, "config", "system", "general.cfg"), path.join(lbhomedir, "system", "general.cfg")]) {
      try {
        const m = /^\s*LANG\s*=\s*"?([A-Za-z]{2})/m.exec(fs.readFileSync(p, "utf-8"));
        if (m) {
          lang = m[1];
          break;
        }
      } catch {
        /* next */
      }
    }
  }
  lang = /^[a-z]{2}/i.test(lang) ? lang.slice(0, 2).toLowerCase() : "";
  cached = { home: lbhomedir, lang };
  return lang;
}

/** Language for texts the plugin writes itself (weekday names): plugin setting, else LoxBerry, else English. */
export function effectiveLanguage(cfg: Pick<PluginConfig, "language">): string {
  return (cfg.language || loxberrySystemLanguage() || "en").toLowerCase();
}

/** Tests only. */
export function clearSystemLanguageCacheForTests(): void {
  cached = null;
}
