import { expect } from "chai";
import { listProviders } from "../src-ts/lib/providers/registry.js";
import type { PickInput, Provider, ProviderState, Step } from "../src-ts/lib/providers/types.js";
import { PROVIDER_API_VERSION, ProviderError } from "../src-ts/lib/providers/types.js";
import { describeProviderContract, walkCascade, withFixtures } from "./providers/contract-harness.js";
import { CONTRACT_FIXTURES } from "./providers/fixtures/index.js";

describe("provider contract", () => {
  it("every registered provider has contract fixtures", () => {
    for (const p of listProviders()) {
      expect(CONTRACT_FIXTURES[p.info.id] ?? [], `no fixtures for provider "${p.info.id}"`).to.not.be.empty;
    }
  });

  for (const p of listProviders()) {
    describe(`provider "${p.info.id}"`, () => describeProviderContract(() => p, CONTRACT_FIXTURES[p.info.id] ?? []));
  }

  /* ---------------------------------------------------------------- self-test of the harness */

  /** Minimal provider: operator → place → done; fetches one ICS file. */
  const demo: Provider = {
    info: { apiVersion: PROVIDER_API_VERSION, id: "demo", title: "Demo", input: "cascade", features: {} },
    async start(hint) {
      const res = await fetch("https://demo.invalid/operators");
      const ops = (await res.json()) as { id: string; name: string }[];
      if (hint?.operator && ops.some((o) => o.id === hint.operator)) return this.next({ operator: hint.operator });
      return { kind: "choose", level: "operator", label: "Operator", options: ops, state: {} };
    },
    async next(state: ProviderState, pick?: PickInput): Promise<Step> {
      const s = this.sanitize(state);
      if (pick && "option" in pick) s[pick.level] = pick.option.id;
      if (!s.operator) return this.start();
      if (!s.place) {
        const res = await fetch(`https://demo.invalid/${String(s.operator)}/places`);
        return { kind: "choose", level: "place", label: "Place", options: (await res.json()) as { id: string; name: string }[], state: s };
      }
      return { kind: "done", summary: this.label(s), state: s };
    },
    sanitize(input) {
      if (!input || typeof input !== "object" || Array.isArray(input)) return {};
      const o = input as Record<string, unknown>;
      const out: ProviderState = {};
      for (const k of ["operator", "place"]) {
        const v = o[k];
        if (typeof v === "string" && /^[a-z0-9-]{1,40}$/.test(v)) out[k] = v;
      }
      return out;
    },
    isComplete: (s) => typeof s.operator === "string" && typeof s.place === "string",
    label: (s) => `Place ${String(s.place ?? "")}`.trim(),
    async fetch(state) {
      if (!this.isComplete(state)) throw new ProviderError("INVALID_STATE", "incomplete");
      const res = await fetch(`https://demo.invalid/${String(state.operator)}/${String(state.place)}.ics`);
      return { ics: await res.text() };
    },
  };
  const demoRoutes = [
    { match: /\/operators$/, body: [{ id: "op1", name: "Operator One" }] },
    { match: /\/op1\/places$/, body: [{ id: "p1", name: "Ellingshausen" }, { id: "p2", name: "Meiningen" }] },
    {
      match: /\/op1\/p1\.ics$/,
      body: "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20260610\r\nSUMMARY:Restmüll\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
    },
  ];

  describe("harness self-test (demo provider)", () => {
    describeProviderContract(() => demo, [
      { title: "by picking", routes: demoRoutes, choices: [{ name: "Operator One" }, { name: "Ellingshausen" }] },
      { title: "operator from the map hint", routes: demoRoutes, hint: { operator: "op1" }, choices: [{ index: 0 }] },
    ]);

    it("fails on requests without a recorded response (no live network in unit tests)", async () => {
      try {
        await withFixtures([], () => demo.start());
        expect.fail("request without fixture went through");
      } catch (e) {
        expect(String(e)).to.include("no recorded response");
      }
    });

    it("fails when a fixture choice does not exist", async () => {
      try {
        await withFixtures(demoRoutes, () => walkCascade(demo, { title: "x", routes: demoRoutes, choices: [{ name: "Nope" }] }));
        expect.fail("unknown choice accepted");
      } catch (e) {
        expect(String(e)).to.include("not in level");
      }
    });
  });
});
