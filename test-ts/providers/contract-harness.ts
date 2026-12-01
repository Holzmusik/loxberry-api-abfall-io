import { expect } from "chai";
import type { FetchContext, LocationHint, PickInput, Provider, ProviderState, Step } from "../../src-ts/lib/providers/types.js";
import { isProviderError } from "../../src-ts/lib/providers/types.js";

/** One recorded upstream response. The first route whose `match` fits the URL answers. */
export interface FixtureRoute {
  match: RegExp;
  method?: string;
  /** Exact request body (POST to one endpoint with different queries, e.g. GraphQL). */
  requestBody?: string;
  status?: number;
  contentType?: string;
  body: string | object;
}

/** How the harness answers a "choose" step: by option name (exact) or by index. */
export type Choice = { name: string } | { index: number };

export interface ContractFixture {
  /** Test title, e.g. "AWIDO awhas, Haßfurt". */
  title: string;
  routes: FixtureRoute[];
  hint?: LocationHint;
  /** One entry per "choose" step, in order. Form steps take `form` values. */
  choices: Choice[];
  form?: Record<string, string>;
  /** fetch() must return at least this many VEVENTs. */
  minEvents?: number;
  now?: Date;
}

const silentLog = { info() {}, warn() {}, error() {} };

/** Request body as text (string, URLSearchParams); other kinds are not used by the providers. */
export function requestBodyText(body: unknown): string {
  if (body == null) return "";
  if (typeof body === "string") return body;
  if (body instanceof URLSearchParams) return body.toString();
  return String(body);
}

/** Replace global fetch by the recorded routes; unknown URLs fail the test (no live network). */
export function withFixtures<T>(routes: FixtureRoute[], run: (calls: string[]) => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const body = requestBodyText(init?.body);
    calls.push(`${method} ${url}`);
    const r = routes.find(
      (x) =>
        x.match.test(url) &&
        (!x.method || x.method.toUpperCase() === method) &&
        (x.requestBody === undefined || x.requestBody === body),
    );
    if (!r) throw new Error(`contract fixture: no recorded response for ${method} ${url} ${body.slice(0, 120)}`);
    const text = typeof r.body === "string" ? r.body : JSON.stringify(r.body);
    return new Response(text, {
      status: r.status ?? 200,
      headers: { "Content-Type": r.contentType ?? (typeof r.body === "string" ? "text/plain; charset=utf-8" : "application/json") },
    });
  }) as typeof fetch;
  return run(calls).finally(() => {
    globalThis.fetch = real;
  });
}

/** Walk start() → next() … → "done" with the fixture's choices. Returns the final step and all steps. */
export async function walkCascade(p: Provider, fx: ContractFixture): Promise<{ last: Step; steps: Step[] }> {
  const steps: Step[] = [];
  const sctx = { now: fx.now ?? new Date() };
  let step = await p.start(fx.hint, sctx);
  steps.push(step);
  let ci = 0;
  for (let guard = 0; guard < 12 && (step.kind === "choose" || step.kind === "form"); guard++) {
    let pick: PickInput;
    if (step.kind === "choose") {
      const c = fx.choices[ci++];
      if (!c) throw new Error(`fixture "${fx.title}": no choice left for level "${step.level}"`);
      const opt = "name" in c ? step.options.find((o) => o.name === c.name) : step.options[c.index];
      if (!opt) throw new Error(`fixture "${fx.title}": option ${JSON.stringify(c)} not in level "${step.level}"`);
      pick = { level: step.level, option: opt };
    } else {
      pick = { level: step.level, values: fx.form ?? {} };
    }
    step = await p.next(step.state, pick, fx.hint, sctx);
    steps.push(step);
  }
  return { last: step, steps };
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const SECRET_LIKE = /\b[0-9a-f]{32}\b/i;

/**
 * The contract every provider must fulfil. Call inside a mocha `describe` once per provider,
 * with at least one fixture that walks to a complete address.
 */
export function describeProviderContract(getProvider: () => Provider, fixtures: ContractFixture[]): void {
  it("declares a valid info block", () => {
    const { info } = getProvider();
    expect(info.id).to.match(/^[a-z][a-z0-9_-]{1,31}$/);
    expect(info.title).to.be.a("string").and.not.empty;
    expect(["cascade", "form"]).to.include(info.input);
  });

  it("sanitize() drops unknown fields, control characters and non-objects", () => {
    const p = getProvider();
    for (const junk of [null, 42, "x", ["a"]]) {
      let out: ProviderState | undefined;
      try {
        out = p.sanitize(junk);
      } catch (e) {
        expect(isProviderError(e) && e.code === "INVALID_STATE", `threw ${String(e)}`).to.equal(true);
        continue;
      }
      expect(p.isComplete(out), `sanitize(${JSON.stringify(junk)}) must not be complete`).to.equal(false);
    }
    let cleaned: ProviderState = {};
    try {
      cleaned = p.sanitize({ __proto_evil: "x", unexpected: { nested: "../../etc/passwd" }, name: "a\u0000b" });
    } catch (e) {
      expect(isProviderError(e) && e.code === "INVALID_STATE").to.equal(true);
    }
    const json = JSON.stringify(cleaned);
    expect(json).to.not.include("__proto_evil");
    expect(json).to.not.include("etc/passwd");
    expect(CONTROL.test(json), "control characters survived sanitize()").to.equal(false);
  });

  for (const fx of fixtures) {
    describe(fx.title, () => {
      it("walks start() → next() to a complete address, without side effects on re-run", async () => {
        const p = getProvider();
        await withFixtures(fx.routes, async () => {
          const a = await walkCascade(p, fx);
          expect(a.last.kind, `ended with ${JSON.stringify(a.last).slice(0, 200)}`).to.equal("done");
          // Optional refinements (e.g. a house number) may follow a state that is already complete,
          // but a first step that still asks for something never is. (Map + place hint may resolve
          // everything at once: then the very first step is "done".)
          if (a.steps[0].kind !== "done") {
            expect(p.isComplete(a.steps[0].state), "first step already complete").to.equal(false);
          }
          expect(p.isComplete(a.last.state)).to.equal(true);
          // state must survive a JSON round trip and sanitize() (it is stored in the config file)
          const stored = p.sanitize(JSON.parse(JSON.stringify(a.last.state)));
          expect(p.isComplete(stored), "complete state lost by sanitize()").to.equal(true);
          // deterministic: the same picks give the same state
          const b = await walkCascade(p, fx);
          expect(JSON.stringify(b.last.state)).to.equal(JSON.stringify(a.last.state));
        });
      });

      it("label() names the place and leaks no key", async () => {
        const p = getProvider();
        await withFixtures(fx.routes, async () => {
          const { last } = await walkCascade(p, fx);
          const label = p.label(last.state);
          // operatorKey() must name the operator the walk was started with (map "take over")
          if (p.operatorKey && fx.hint?.operator) expect(p.operatorKey(last.state)).to.equal(fx.hint.operator);
          expect(label).to.be.a("string").and.not.empty;
          expect(SECRET_LIKE.test(label), `label "${label}" looks like it contains a key`).to.equal(false);
        });
      });

      it("fetch() returns ICS with events", async () => {
        const p = getProvider();
        await withFixtures(fx.routes, async () => {
          const { last } = await walkCascade(p, fx);
          const ctx: FetchContext = { now: fx.now ?? new Date("2026-06-01T08:00:00"), log: silentLog };
          const res = await p.fetch(p.sanitize(last.state), ctx);
          expect(res.ics).to.include("BEGIN:VCALENDAR");
          const n = (res.ics.match(/BEGIN:VEVENT/g) ?? []).length;
          expect(n).to.be.at.least(fx.minEvents ?? 1);
          if (res.state) expect(p.isComplete(p.sanitize(res.state))).to.equal(true);
        });
      });
    });
  }

  it("fetch() refuses an incomplete state with a ProviderError", async () => {
    const p = getProvider();
    await withFixtures([], async () => {
      try {
        await p.fetch(p.sanitize({}), { now: new Date(), log: silentLog });
        expect.fail("fetch() accepted an empty state");
      } catch (e) {
        expect(isProviderError(e), `expected ProviderError, got ${String(e)}`).to.equal(true);
      }
    });
  });
}
