import { abfallioProvider } from "./abfallio.js";
import { abfallnaviProvider } from "./abfallnavi.js";
import { awidoProvider } from "./awido.js";
import { hausmuellProvider } from "./hausmuell.js";
import { icsProvider } from "./ics.js";
import { jumomindProvider } from "./jumomind.js";
import { lobbeProvider } from "./lobbe.js";
import { muellabfuhrProvider } from "./muellabfuhr.js";
import { offiziumProvider } from "./offizium.js";
import type { Provider } from "./types.js";
import { PROVIDER_API_VERSION, ProviderError } from "./types.js";

/**
 * All data sources known to the plugin. The core looks providers up here and never imports one
 * directly. A new provider = one file in this folder + one line in PROVIDERS.
 */
const PROVIDERS: Provider[] = [abfallioProvider, hausmuellProvider, muellabfuhrProvider, awidoProvider, offiziumProvider, jumomindProvider, abfallnaviProvider, lobbeProvider, icsProvider];

const ID_RE = /^[a-z][a-z0-9_-]{1,31}$/;

function check(p: Provider): Provider {
  if (p.info.apiVersion !== PROVIDER_API_VERSION) {
    throw new Error(`Provider ${p.info.id}: apiVersion ${p.info.apiVersion}, core expects ${PROVIDER_API_VERSION}`);
  }
  if (!ID_RE.test(p.info.id)) throw new Error(`Provider id "${p.info.id}" is not allowed`);
  return p;
}

export function listProviders(): readonly Provider[] {
  return PROVIDERS;
}

export function findProvider(id: string | undefined): Provider | undefined {
  return PROVIDERS.find((p) => p.info.id === id);
}

export function getProvider(id: string): Provider {
  const p = findProvider(id);
  if (!p) throw new ProviderError("INVALID_STATE", `Unknown data source "${id}"`);
  return p;
}

/** For tests and the adapter phase; throws on duplicate ids. */
export function registerProvider(p: Provider): void {
  check(p);
  if (findProvider(p.info.id)) throw new Error(`Provider "${p.info.id}" registered twice`);
  PROVIDERS.push(p);
}

/** Tests only. */
export function unregisterProviderForTests(id: string): void {
  const i = PROVIDERS.findIndex((p) => p.info.id === id);
  if (i >= 0) PROVIDERS.splice(i, 1);
}
