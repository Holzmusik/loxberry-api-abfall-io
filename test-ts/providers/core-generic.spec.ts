import { expect } from "chai";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { activeProvider, fetchData, getStatus, isLocationComplete, loadConfig, locationLabel, saveConfig } from "../../src-ts/lib/abfall-service.js";
import { registerProvider, unregisterProviderForTests } from "../../src-ts/lib/providers/registry.js";
import type { Provider } from "../../src-ts/lib/providers/types.js";
import { PROVIDER_API_VERSION, ProviderError } from "../../src-ts/lib/providers/types.js";
import type { PluginConfig, WasteData } from "../../src-ts/lib/types.js";
import { withFixtures } from "./contract-harness.js";

/** Contract providers without a legacy block are handled by the core generically (providers.<id>). */
describe("core: generic path for contract providers", () => {
  let tempRoot = "";
  const env: Record<string, string | undefined> = {};
  const iso = (offsetDays: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  };
  const cal = (...days: string[]) =>
    `BEGIN:VCALENDAR\r\n${days.map((d, i) => `BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:${d}\r\nSUMMARY:${i % 2 ? "Bio" : "Restmüll"}\r\nEND:VEVENT\r\n`).join("")}END:VCALENDAR\r\n`;
  const cacheFile = () => path.join(tempRoot, "data", "plugins", "abfallio", "abfall_data.json");

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "abfallio-generic-"));
    for (const d of ["data", "log", "config"]) fs.mkdirSync(path.join(tempRoot, d, "plugins", "abfallio"), { recursive: true });
    env.LBHOMEDIR = process.env.LBHOMEDIR;
    env.LBPPLUGINDIR = process.env.LBPPLUGINDIR;
    process.env.LBHOMEDIR = tempRoot;
    process.env.LBPPLUGINDIR = "abfallio";
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  const icsConfig: PluginConfig = {
    provider: "ics",
    providers: { ics: { url: "https://stadt.example.org/abfall-{YEAR}.ics", title: "Landkreis Beispiel" } },
    fetch_interval_hours: 6,
  };

  it("routes status, label and completeness through the registry", () => {
    expect(activeProvider(icsConfig)).to.equal("ics");
    expect(isLocationComplete(icsConfig)).to.equal(true);
    expect(locationLabel(icsConfig)).to.equal("Landkreis Beispiel");
    expect(isLocationComplete({ provider: "ics" })).to.equal(false);
    expect(activeProvider({ provider: "not-registered" })).to.equal("abfallio");
  });

  it("fetches via the provider into the shared cache", async () => {
    saveConfig(icsConfig);
    const year = new Date().getFullYear();
    const data = await withFixtures(
      [
        { match: new RegExp(`abfall-${year}\\.ics$`), body: cal(iso(2), iso(9)) },
        { match: new RegExp(`abfall-${year + 1}\\.ics$`), body: "", status: 404 },
      ],
      () => fetchData(loadConfig()),
    );
    expect(data.status).to.equal("ok");
    expect(Object.keys(data.termine).sort()).to.deep.equal(["Bio", "Restmüll"]);
    expect(data.location).to.equal("Landkreis Beispiel");
    const cached = JSON.parse(fs.readFileSync(cacheFile(), "utf-8")) as WasteData;
    expect(cached.termine.Restmüll.tage).to.equal(2);
    const st = getStatus();
    expect(st.provider).to.equal("ics");
    expect(st.has_street).to.equal(true);
    expect(st.region_title).to.equal("Landkreis Beispiel");
    expect(st.calendar?.days_left).to.equal(9);
  });

  describe("with a test provider", () => {
    let mode: "state" | "no_dates" = "state";
    const fake: Provider = {
      info: { apiVersion: PROVIDER_API_VERSION, id: "fake-gen", title: "Fake", input: "form", features: {} },
      async start() {
        return { kind: "done", summary: "x", state: {} };
      },
      async next() {
        return { kind: "done", summary: "x", state: {} };
      },
      sanitize: (i) => {
        const o = (i && typeof i === "object" ? i : {}) as Record<string, unknown>;
        return typeof o.v === "string" ? { v: o.v } : {};
      },
      isComplete: (s) => typeof s.v === "string",
      label: (s) => `Fake ${String(s.v)}`,
      async fetch() {
        if (mode === "no_dates") throw new ProviderError("NO_DATES", "nothing published yet");
        return { ics: cal(iso(1)), state: { v: "resolved" } };
      },
    };
    before(() => registerProvider(fake));
    after(() => unregisterProviderForTests("fake-gen"));

    it("persists updated state under providers.<id> and keeps other settings", async () => {
      mode = "state";
      saveConfig({ provider: "fake-gen", providers: { "fake-gen": { v: "old" } }, mqtt: { enabled: false, host: "keep.me" } });
      await fetchData(loadConfig());
      const cfg = loadConfig();
      expect(cfg.providers?.["fake-gen"]).to.deep.equal({ v: "resolved" });
      expect(cfg.mqtt?.host).to.equal("keep.me");
    });

    it("treats NO_DATES as 'no_future_dates', not as an error", async () => {
      mode = "no_dates";
      saveConfig({ provider: "fake-gen", providers: { "fake-gen": { v: "x" } } });
      const data = await fetchData(loadConfig());
      expect(data.status).to.equal("no_future_dates");
    });
  });
});
