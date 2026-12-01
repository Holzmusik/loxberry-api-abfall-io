import { expect } from "chai";
import { findProvider } from "../../src-ts/lib/providers/registry.js";
import { isProviderError } from "../../src-ts/lib/providers/types.js";
import { configWithSavedState, configWithoutState, currentSelection, parseHint, parsePick, parseStepRequest, providerInfos, runStep } from "../../src-ts/lib/providers/wire.js";
import type { PluginConfig } from "../../src-ts/lib/types.js";

describe("provider wire format (UI → CLI → provider)", () => {
  it("validates hints from the UI", () => {
    expect(parseHint({ operator: "awhas", ags: "09674", ort: "Landkreis Haßberge", place: { name: "Augsfeld", municipality: "Haßfurt" } })).to.deep.equal({
      operator: "awhas",
      ags: "09674",
      ort: "Landkreis Haßberge",
      place: { name: "Augsfeld", municipality: "Haßfurt" },
    });
    expect(parseHint({ operator: "../etc", ags: "123", evil: 1 })).to.equal(undefined);
    expect(parseHint("x")).to.equal(undefined);
  });

  it("validates picks (option with data, or form values)", () => {
    const p = parsePick({ level: "ort", option: { id: "12", name: "Grabfeld\u0000", data: { egebiet: "7", has_ortsteile: true, "bad key": 1, obj: {} } } });
    expect(p).to.deep.equal({ level: "ort", option: { id: "12", name: "Grabfeld", data: { egebiet: "7", has_ortsteile: true } } });
    expect(parsePick({ level: "url", values: { url: "https://x.de/a.ics", n: 5 } })).to.deep.equal({ level: "url", values: { url: "https://x.de/a.ics" } });
    expect(parsePick({ level: "a b", option: { id: "1" } })).to.equal(undefined);
    expect(parsePick({ level: "ort", option: {} })).to.equal(undefined);
  });

  it("rejects unknown providers and sanitizes the state", () => {
    try {
      parseStepRequest({ provider: "nope" });
      expect.fail("accepted");
    } catch (e) {
      expect(isProviderError(e)).to.equal(true);
    }
    const req = parseStepRequest({ provider: "ics", state: { url: "http://insecure.example/a.ics", ags: "16066" } });
    expect(req.state).to.deep.equal({ ags: "16066" });
  });

  it("runStep starts a provider and tags the answer with the contract version", async () => {
    const step = await runStep(parseStepRequest({ provider: "ics", hint: { ags: "16066", ort: "Landkreis Schmalkalden-Meiningen" } }));
    expect(step.kind).to.equal("form");
    expect(step.apiVersion).to.equal(1);
    expect(step.provider).to.equal("ics");
  });

  it("saves contract providers under providers.<id> and clears the filter on a source change", () => {
    const prev: PluginConfig = { provider: "hausmuell", categories_filter: ["Restmüll"], hausmuell: { subdomain: "wesel" } };
    const cfg = configWithSavedState(prev, findProvider("ics")!, { url: "https://x.example.org/k-{YEAR}.ics", ags: "16066" });
    expect(cfg.provider).to.equal("ics");
    expect(cfg.providers?.ics).to.deep.equal({ url: "https://x.example.org/k-{YEAR}.ics", ags: "16066" });
    expect(cfg.categories_filter).to.deep.equal([]);
    expect(cfg.hausmuell).to.deep.equal({ subdomain: "wesel" }); // the old source's address stays for switching back
  });

  it("saves legacy providers into their old fields, keeps the filter for the same source", () => {
    const prev: PluginConfig = { provider: "awido", categories_filter: ["Bio"] };
    const state = { customer: "awhas", place: { id: "11111111-2222-3333-4444-555555555555", name: "Haßfurt" }, street: { id: "11111111-2222-3333-4444-666666666666", name: "Augsfeld" } };
    const cfg = configWithSavedState(prev, findProvider("awido")!, state);
    expect(cfg.awido?.customer).to.equal("awhas");
    expect(cfg.providers).to.equal(undefined);
    expect(cfg.categories_filter).to.deep.equal(["Bio"]);
  });

  it("refuses to save an incomplete address", () => {
    expect(() => configWithSavedState({}, findProvider("ics")!, { ags: "16066" })).to.throw(/incomplete/i);
  });

  it("reports the current selection for legacy and contract providers", () => {
    const aw: PluginConfig = {
      provider: "awido",
      awido: { customer: "awhas", place: { id: "11111111-2222-3333-4444-555555555555", name: "Haßfurt" }, street: { id: "11111111-2222-3333-4444-666666666666", name: "Augsfeld" } },
    };
    const c = currentSelection(aw, "awido")!;
    expect(c).to.include({ provider: "awido", complete: true, label: "Haßfurt, Augsfeld", operator: "awhas" });
    const ics = currentSelection({ provider: "ics", providers: { ics: { url: "https://x.example.org/a.ics", ags: "09674", title: "Haßberge" } } }, "ics")!;
    expect(ics).to.include({ complete: true, label: "Haßberge", ags: "09674" });
    expect(ics.operator).to.equal(undefined);
    expect(currentSelection({}, "nope")).to.equal(null);
  });

  it("deletes a saved address (legacy fields or providers.<id>), nothing else", () => {
    const aw: PluginConfig = { provider: "awido", awido: { customer: "awhas" }, mqtt: { enabled: true } };
    const a = configWithoutState(aw, findProvider("awido")!);
    expect(a.awido).to.deep.equal({});
    expect(a.mqtt).to.deep.equal({ enabled: true });
    const i = configWithoutState({ providers: { ics: { url: "https://x.example.org/a.ics" }, other: { v: 1 } } }, findProvider("ics")!);
    expect(i.providers).to.deep.equal({ other: { v: 1 } });
  });

  it("lists all providers for the UI", () => {
    const ids = providerInfos().map((i) => `${i.id}:${i.legacy}`);
    expect(ids).to.include.members(["ics:false", "awido:true", "abfallio:true"]);
  });
});
