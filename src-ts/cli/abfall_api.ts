#!/usr/bin/env node
import {
  activeProvider,
  clearLog,
  configuredServiceKey,
  fetchData,
  getLog,
  getStatus,
  loadConfig,
  saveConfig,
  searchHnr,
  searchStreet,
} from "../lib/abfall-service.js";
import {
  HAUSMUELL_PROVIDERS,
  isHausmuellAddressComplete,
  isValidSubdomain,
  nextStep,
  sanitizeHausmuellState,
} from "../lib/hausmuell-service.js";
import {
  cascadeLabel,
  isCascadeComplete,
  nextStep as aioNextStep,
  sanitizeCascadeState,
} from "../lib/abfallio-cascade.js";
import {
  AWIDO_CUSTOMERS,
  isAwidoAddressComplete,
  nextStep as awNextStep,
  sanitizeAwidoState,
} from "../lib/awido-service.js";
import {
  isMuellabfuhrAddressComplete,
  listMandators,
  nextStep as mfNextStep,
  sanitizeMuellabfuhrState,
} from "../lib/muellabfuhr-service.js";
import {
  OFFIZIUM_INSTANCES,
  isOffiziumAddressComplete,
  nextStep as ofNextStep,
  sanitizeOffiziumState,
} from "../lib/offizium-service.js";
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
      "Commands: search_street <q>, search_hnr <street_id>, search_service <q>, refresh_service_map [url], " +
        "hm_providers, hm_step <state_json>, hm_save <state_json>, mf_mandators, mf_step <state_json>, " +
        "mf_save <state_json>, aw_customers, aw_step <state_json>, aw_save <state_json>, set_provider <id>, " +
        "fetch, status, log\n",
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

  if (command === "hm_providers") {
    printJson(HAUSMUELL_PROVIDERS);
    return;
  }

  if (command === "hm_step") {
    // hm_step b64:<HausmuellState JSON> → next cascade level with its full list, or done.
    const raw = decodeShellQueryArg(args[0] ?? "");
    const state = sanitizeHausmuellState(raw ? JSON.parse(raw) : {});
    if (!isValidSubdomain(state.subdomain)) {
      printJson({ error: "Invalid subdomain" });
      process.exit(1);
    }
    printJson(await nextStep(state));
    return;
  }

  if (command === "hm_save") {
    // hm_save b64:<HausmuellState JSON> → store address and switch provider to hausmuell.info
    const raw = decodeShellQueryArg(args[0] ?? "");
    const { ort_has_ortsteile: _flag, ...address } = sanitizeHausmuellState(raw ? JSON.parse(raw) : {});
    if (!isHausmuellAddressComplete(address)) {
      printJson({ success: false, error: "Address incomplete" });
      process.exit(1);
    }
    const prev = loadConfig();
    const sameRegion = prev.provider === "hausmuell" && prev.hausmuell?.subdomain === address.subdomain;
    saveConfig({
      ...prev,
      provider: "hausmuell",
      hausmuell: address,
      // Category names differ per portal; a stale filter would hide every category.
      ...(sameRegion ? {} : { categories_filter: [] }),
    });
    printJson({ success: true, filter_cleared: !sameRegion && (prev.categories_filter?.length ?? 0) > 0 });
    return;
  }

  if (command === "mf_mandators") {
    printJson(await listMandators());
    return;
  }

  if (command === "mf_step") {
    // mf_step b64:<MuellabfuhrState JSON> → next level of the location tree, or done.
    const raw = decodeShellQueryArg(args[0] ?? "");
    const state = sanitizeMuellabfuhrState(raw ? JSON.parse(raw) : {});
    if (!state.mandator) {
      printJson({ error: "Invalid district" });
      process.exit(1);
    }
    printJson(await mfNextStep(state));
    return;
  }

  if (command === "mf_save") {
    const raw = decodeShellQueryArg(args[0] ?? "");
    const { mandator, path } = sanitizeMuellabfuhrState(raw ? JSON.parse(raw) : {});
    const address = { mandator, path };
    if (!isMuellabfuhrAddressComplete(address)) {
      printJson({ success: false, error: "Address incomplete" });
      process.exit(1);
    }
    const prev = loadConfig();
    const sameRegion = prev.provider === "muellabfuhr" && prev.muellabfuhr?.mandator?.id === mandator?.id;
    saveConfig({
      ...prev,
      provider: "muellabfuhr",
      muellabfuhr: address,
      ...(sameRegion ? {} : { categories_filter: [] }),
    });
    printJson({ success: true, filter_cleared: !sameRegion && (prev.categories_filter?.length ?? 0) > 0 });
    return;
  }

  if (command === "aio_step") {
    // aio_step b64:<AbfallioCascadeState JSON> → next abfall.io address level (legacy or v3 API), or done.
    const raw = decodeShellQueryArg(args[0] ?? "");
    const state = sanitizeCascadeState(raw ? JSON.parse(raw) : {});
    const key = configuredServiceKey(loadConfig());
    if (!key) {
      printJson({ error: "service_key_required" });
      return;
    }
    printJson(await aioNextStep(key, state));
    return;
  }

  if (command === "aio_save") {
    const raw = decodeShellQueryArg(args[0] ?? "");
    const state = sanitizeCascadeState(raw ? JSON.parse(raw) : {});
    if (!isCascadeComplete(state)) {
      printJson({ success: false, error: "Address incomplete" });
      process.exit(1);
    }
    const prev = loadConfig();
    const label = cascadeLabel(state);
    saveConfig({
      ...prev,
      provider: "abfallio",
      location: {
        ...state,
        // Keep the classic fields filled for displays and tools that read them.
        f_id_kommune: state.kommune?.id ?? "",
        f_id_strasse: state.strasse?.id ?? "",
        f_id_strasse_hnr: state.hnr?.id ?? "",
        street_name: label,
        hnr_name: "",
      },
      ...(prev.provider && prev.provider !== "abfallio" ? { categories_filter: [] } : {}),
    });
    printJson({ success: true });
    return;
  }

  if (command === "aw_customers") {
    printJson(AWIDO_CUSTOMERS);
    return;
  }

  if (command === "aw_step") {
    // aw_step b64:<AwidoState JSON> → next level (place / street / hnr) with its list, or done.
    const raw = decodeShellQueryArg(args[0] ?? "");
    const state = sanitizeAwidoState(raw ? JSON.parse(raw) : {});
    if (!state.customer) {
      printJson({ error: "Invalid AWIDO customer" });
      process.exit(1);
    }
    printJson(await awNextStep(state));
    return;
  }

  if (command === "aw_save") {
    const raw = decodeShellQueryArg(args[0] ?? "");
    const address = sanitizeAwidoState(raw ? JSON.parse(raw) : {});
    if (!isAwidoAddressComplete(address)) {
      printJson({ success: false, error: "Address incomplete" });
      process.exit(1);
    }
    const prev = loadConfig();
    const sameRegion = prev.provider === "awido" && prev.awido?.customer === address.customer;
    saveConfig({
      ...prev,
      provider: "awido",
      awido: address,
      ...(sameRegion ? {} : { categories_filter: [] }),
    });
    printJson({ success: true, filter_cleared: !sameRegion && (prev.categories_filter?.length ?? 0) > 0 });
    return;
  }

  if (command === "of_instances") {
    printJson(OFFIZIUM_INSTANCES.map(({ id, title, url }) => ({ id, title, url })));
    return;
  }

  if (command === "of_step") {
    const raw = decodeShellQueryArg(args[0] ?? "");
    const state = sanitizeOffiziumState(raw ? JSON.parse(raw) : {});
    if (!state.instance) {
      printJson({ error: "Unknown district" });
      process.exit(1);
    }
    printJson(await ofNextStep(state));
    return;
  }

  if (command === "of_save") {
    const raw = decodeShellQueryArg(args[0] ?? "");
    const address = sanitizeOffiziumState(raw ? JSON.parse(raw) : {});
    if (!isOffiziumAddressComplete(address)) {
      printJson({ success: false, error: "Address incomplete" });
      process.exit(1);
    }
    const prev = loadConfig();
    const sameRegion = prev.provider === "offizium" && prev.offizium?.instance === address.instance;
    saveConfig({
      ...prev,
      provider: "offizium",
      offizium: address,
      ...(sameRegion ? {} : { categories_filter: [] }),
    });
    printJson({ success: true, filter_cleared: !sameRegion && (prev.categories_filter?.length ?? 0) > 0 });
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
