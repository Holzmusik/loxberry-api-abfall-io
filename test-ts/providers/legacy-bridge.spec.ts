import { expect } from "chai";
import { activeProvider, isLocationComplete, locationLabel } from "../../src-ts/lib/abfall-service.js";
import { findProvider, listProviders } from "../../src-ts/lib/providers/registry.js";
import type { PluginConfig, ProviderId } from "../../src-ts/lib/types.js";
import { walkCascade, withFixtures } from "./contract-harness.js";
import { CONTRACT_FIXTURES } from "./fixtures/index.js";

/**
 * The five providers that predate the contract keep reading AND writing their old config fields,
 * so existing configs keep working and an older plugin version still understands a config that
 * a newer one saved (downgrade-safe). Checked against the CURRENT core functions.
 */
describe("legacy config bridge (old config fields)", () => {
  const others: Partial<PluginConfig> = {
    mqtt: { enabled: true, host: "broker.local", topic_prefix: "abfallio" },
    categories_filter: ["Restmüll"],
    fetch_interval_hours: 12,
  };

  it("exactly the five providers from before the contract have a legacy bridge", () => {
    const withBridge = listProviders().filter((p) => p.legacy).map((p) => p.info.id).sort();
    expect(withBridge).to.deep.equal(["abfallio", "awido", "hausmuell", "muellabfuhr", "offizium"]);
  });

  for (const p of listProviders().filter((x) => x.legacy)) {
    const fx = (CONTRACT_FIXTURES[p.info.id] ?? [])[0];
    it(`${p.info.id}: write → read keeps the address, and today's core understands the written config`, async () => {
      expect(p.legacy, `${p.info.id} has no legacy bridge`).to.exist;
      expect(fx, `${p.info.id} has no fixture`).to.exist;
      const { last } = await withFixtures(fx.routes, () => walkCascade(p, fx));
      const state = p.sanitize(last.state);

      const cfg = p.legacy!.write({ ...others, provider: p.info.id } as Record<string, unknown>, state) as PluginConfig;
      // other settings untouched
      expect(cfg.mqtt).to.deep.equal(others.mqtt);
      expect(cfg.categories_filter).to.deep.equal(others.categories_filter);
      expect(cfg.fetch_interval_hours).to.equal(12);
      // round trip through the JSON file
      const reread = p.legacy!.read(JSON.parse(JSON.stringify(cfg)));
      expect(JSON.stringify(p.sanitize(reread))).to.equal(JSON.stringify(state));
      expect(p.isComplete(reread)).to.equal(true);
      // the pre-contract core (= an older plugin version) reads the same address
      expect(activeProvider(cfg)).to.equal(p.info.id as ProviderId);
      expect(isLocationComplete(cfg), "core does not see a complete address").to.equal(true);
      expect(locationLabel(cfg)).to.equal(p.label(state));
    });
  }

  it("abfallio: writes the same layout as aio_save (classic f_id_* fields filled)", async () => {
    const p = findProvider("abfallio")!;
    const fx = CONTRACT_FIXTURES.abfallio.find((f) => f.title.includes("Formular"))!;
    const { last } = await withFixtures(fx.routes, () => walkCascade(p, fx));
    const cfg = p.legacy!.write({}, p.sanitize(last.state)) as PluginConfig;
    expect(cfg.service_key).to.match(/^[0-9a-f]{32}$/);
    expect(cfg.location?.api).to.equal("legacy");
    expect(cfg.location?.f_id_kommune).to.equal(cfg.location?.kommune?.id);
    expect(cfg.location?.f_id_strasse).to.equal(cfg.location?.strasse?.id);
    expect(cfg.location?.street_name).to.equal(p.label(last.state));
  });

  it("abfallio: a street-first config from before 1.6 is still read, complete and labelled", () => {
    const p = findProvider("abfallio")!;
    const old: PluginConfig = {
      service_key: "248DEACBB49B06E868D29CB53C8EF034",
      location: { f_id_kommune: "2655", f_id_strasse: "12345", f_id_strasse_hnr: "__not_needed__", street_name: "Hauptstraße", hnr_name: "1" },
    };
    const state = p.legacy!.read(old as Record<string, unknown>);
    expect(state.service_key).to.equal("248deacbb49b06e868d29cb53c8ef034");
    expect(p.isComplete(state)).to.equal(true);
    expect(p.label(state)).to.equal("Hauptstraße 1");
    // writing it back changes nothing the old core relies on
    const again = p.legacy!.write(old as Record<string, unknown>, state) as PluginConfig;
    expect(again.location).to.deep.equal(old.location);
    expect(isLocationComplete(again)).to.equal(true);
  });

  it("every provider with a legacy bridge has a ProviderId the old core knows", () => {
    for (const p of listProviders().filter((x) => x.legacy)) {
      expect(activeProvider({ provider: p.info.id as ProviderId })).to.equal(p.info.id);
    }
  });
});
