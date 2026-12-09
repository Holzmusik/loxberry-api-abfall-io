#!/usr/bin/env node
import {
  activeProvider,
  clearLog,
  fetchData,
  getLog,
  getStatus,
  loadConfig,
  saveConfig,
  searchHnr,
  searchStreet,
} from "../lib/abfall-service.js";
import fs from "node:fs";
import path from "node:path";
import { defaultConnect } from "../lib/mqtt-publisher.js";
import { CA_FILE_NAME, caFileInfo, importCaFile, suggestServername, testMqttConnection } from "../lib/mqtt-tls.js";
import { resolvePaths } from "../lib/paths.js";
import { refreshServiceMapToUserFile } from "../lib/service-map-refresh.js";
import type { ProviderId } from "../lib/types.js";
import { decodeShellQueryArg } from "../lib/shell-query-arg.js";
import { findProvider } from "../lib/providers/registry.js";
import { isProviderError } from "../lib/providers/types.js";
import { configWithSavedState, configWithoutState, currentSelection, parseStepRequest, providerInfos, runStep } from "../lib/providers/wire.js";
import { searchServiceRegions } from "../lib/service-map.js";

function printJson(data: unknown): void {
  process.stdout.write(`${JSON.stringify(data)}\n`);
}

async function main(): Promise<void> {
  const [, , command, ...args] = process.argv;
  if (!command) {
    process.stdout.write(`Usage: ${process.argv[1]} <command> [args]\n`);
    process.stdout.write(
      "Commands: provider_info, provider_current [id], provider_step <request_json>, provider_save <request_json>, " +
        "provider_reset <id>, set_provider <id>, fetch, status, log, refresh_service_map [url], " +
        "search_service <q>, search_street <q>, search_hnr <street_id> (abfall.io diagnostics)\n",
    );
    process.exit(1);
  }

  if (command === "search_street") {
    const raw = args[0] ?? "";
    const query = decodeShellQueryArg(raw);
    if (!query) {
      printJson({ error: "Missing search query" });
      process.exit(1);
    }
    printJson(await searchStreet(query));
    return;
  }

  if (command === "search_service") {
    const query = decodeShellQueryArg(args[0] ?? "");
    printJson(searchServiceRegions(query));
    return;
  }

  if (command === "refresh_service_map") {
    const url = args[0] ?? "";
    const result = await refreshServiceMapToUserFile(loadConfig(), url || undefined);
    printJson(result);
    if (!result.success) {
      process.exit(1);
    }
    return;
  }

  if (command === "set_provider") {
    const provider = args[0];
    if (!provider || !findProvider(provider)) {
      printJson({ success: false, error: "Unknown provider" });
      process.exit(1);
    }
    const prev = loadConfig();
    const changed = (prev.provider ?? "abfallio") !== provider;
    // Category names differ per operator: a filter from the previous source would hide most categories.
    saveConfig({ ...prev, provider: provider as ProviderId, ...(changed ? { categories_filter: [] } : {}) });
    printJson({ success: true, filter_cleared: changed && (prev.categories_filter?.length ?? 0) > 0 });
    return;
  }

  if (command === "search_hnr") {
    const streetId = args[0];
    if (!streetId) {
      printJson({ error: "Missing street_id" });
      process.exit(1);
    }
    printJson(await searchHnr(streetId));
    return;
  }

  if (command === "register") {
    printJson({
      success: true,
      client: "(not needed - using api.abfall.io)",
      expires: "n/a",
    });
    return;
  }

  if (command === "fetch") {
    printJson(await fetchData());
    return;
  }

  if (command === "status") {
    printJson(getStatus());
    return;
  }

  if (command === "log") {
    const lines = args[0] ? Number.parseInt(args[0], 10) : 100;
    process.stdout.write(getLog(Number.isFinite(lines) ? lines : 100));
    return;
  }

  if (command === "clear_log") {
    clearLog();
    printJson({ success: true });
    return;
  }

  /* ---- MQTT over TLS: certificate upload / info / removal and a connection test (admin UI) ---- */

  if (command === "mqtt_ca_import") {
    // args: <uploaded temp file> [b64 host as typed in the form, for the certificate-name suggestion]
    const src = args[0] ?? "";
    const host = decodeShellQueryArg(args[1] ?? "");
    try {
      const { path: stored, info } = importCaFile(src, resolvePaths().configDir);
      const cfg = loadConfig();
      saveConfig({ ...cfg, mqtt: { ...(cfg.mqtt ?? {}), tls_ca_file: stored } });
      printJson({ success: true, path: stored, info, suggested_servername: info.is_ca ? "" : suggestServername(host, info.names) });
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      printJson({ success: false, code: code === "too_large" ? "too_large" : "not_a_certificate" });
    }
    return;
  }

  if (command === "mqtt_ca_info") {
    const file = (loadConfig().mqtt?.tls_ca_file ?? "").trim();
    printJson({ path: file, info: file ? caFileInfo(file) : null });
    return;
  }

  if (command === "mqtt_ca_remove") {
    const cfg = loadConfig();
    const file = (cfg.mqtt?.tls_ca_file ?? "").trim();
    const own = path.join(resolvePaths().configDir, CA_FILE_NAME);
    if (file && path.resolve(file) === path.resolve(own) && fs.existsSync(own)) {
      fs.rmSync(own);
    }
    saveConfig({ ...cfg, mqtt: { ...(cfg.mqtt ?? {}), tls_ca_file: "" } });
    printJson({ success: true });
    return;
  }

  if (command === "mqtt_test") {
    const cfg = loadConfig();
    const lbhome = process.env.LBHOMEDIR ?? "/opt/loxberry";
    printJson(await testMqttConnection(cfg.mqtt ?? {}, lbhome, defaultConnect));
    return;
  }

  if (command === "save_config") {
    const cfgJson = args[0] ?? "";
    const cfg = cfgJson ? JSON.parse(cfgJson) : JSON.parse(await readStdin());
    const existing = loadConfig();
    saveConfig({ ...existing, ...cfg });
    printJson({ success: true });
    return;
  }

  if (command === "provider_info") {
    printJson(providerInfos());
    return;
  }

  if (command === "provider_current") {
    // provider_current [id] → saved address of that source (default: the active one) for the Location tab.
    const cfg = loadConfig();
    const id = args[0] && findProvider(args[0]) ? args[0] : activeProvider(cfg);
    printJson(currentSelection(cfg, id));
    return;
  }

  if (command === "provider_reset") {
    // provider_reset <id> → forget the saved address of that source (legacy fields or providers.<id>).
    const p = findProvider(args[0] ?? "");
    if (!p) {
      printJson({ success: false, error: "Unknown data source." });
      process.exit(1);
    }
    saveConfig(configWithoutState(loadConfig(), p));
    printJson({ success: true });
    return;
  }

  if (command === "provider_step") {
    // provider_step b64:{ provider, state?, pick?, hint? } → Step (contract), no state saved.
    const raw = decodeShellQueryArg(args[0] ?? "");
    try {
      printJson(await runStep(parseStepRequest(raw ? JSON.parse(raw) : {})));
    } catch (err) {
      printJson({ kind: "error", code: isProviderError(err) ? err.code : "INVALID_STATE", message: String((err as Error).message ?? err), retryable: false, state: {} });
      process.exit(1);
    }
    return;
  }

  if (command === "provider_save") {
    // provider_save b64:{ provider, state } → saves a complete address and makes it the active source.
    const raw = decodeShellQueryArg(args[0] ?? "");
    try {
      const req = raw ? (JSON.parse(raw) as { provider?: unknown; state?: unknown }) : {};
      const p = typeof req.provider === "string" ? findProvider(req.provider) : undefined;
      if (!p) throw new Error("Unknown data source.");
      saveConfig(configWithSavedState(loadConfig(), p, req.state));
      printJson({ success: true });
    } catch (err) {
      printJson({ success: false, error: String((err as Error).message ?? err) });
      process.exit(1);
    }
    return;
  }

  printJson({ error: `Unknown command: ${command}` });
  process.exit(1);
}

function readStdin(): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    process.stdin.setEncoding("utf-8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", reject);
  });
}

main().catch((err) => {
  printJson({ error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
