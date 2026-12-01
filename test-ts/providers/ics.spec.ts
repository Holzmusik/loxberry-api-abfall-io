import { expect } from "chai";
import { countUpcoming, icsProvider, normalizeCalendarUrl, urlForYear } from "../../src-ts/lib/providers/ics.js";
import type { Step } from "../../src-ts/lib/providers/types.js";
import { isProviderError } from "../../src-ts/lib/providers/types.js";
import { withFixtures } from "./contract-harness.js";

const cal = (...days: string[]) =>
  `BEGIN:VCALENDAR\r\n${days.map((d) => `BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:${d}\r\nSUMMARY:Restmüll\r\nEND:VEVENT\r\n`).join("")}END:VCALENDAR\r\n`;
const now = new Date(2026, 11, 1, 10);
const ctx = { now };
const log = { info() {}, warn() {}, error() {} };

async function submit(url: string, routes: { match: RegExp; body: string; status?: number }[]): Promise<Step> {
  return withFixtures(routes, async () => {
    const form = await icsProvider.start({ ags: "16066", ort: "Landkreis Schmalkalden-Meiningen" }, ctx);
    return icsProvider.next(form.state, { level: "url", values: { url } }, undefined, ctx);
  });
}

describe("ICS provider (calendar link)", () => {
  it("accepts https and webcal links only, without credentials", () => {
    expect(normalizeCalendarUrl("webcal://example.org/a.ics")).to.equal("https://example.org/a.ics");
    expect(normalizeCalendarUrl(" https://example.org/k-{YEAR}.ics ")).to.equal("https://example.org/k-{YEAR}.ics");
    expect(normalizeCalendarUrl("http://example.org/a.ics")).to.equal(null);
    expect(normalizeCalendarUrl("https://user:pw@example.org/a.ics")).to.equal(null);
    expect(normalizeCalendarUrl("file:///etc/passwd")).to.equal(null);
    expect(normalizeCalendarUrl("https://localhost/a.ics")).to.equal(null);
    for (const h of ["192.168.1.10", "10.0.0.5", "172.20.1.1", "127.0.0.1", "169.254.1.1", "[::1]", "[fd00::1]"]) {
      expect(normalizeCalendarUrl(`https://${h}/a.ics`), h).to.equal(null);
    }
    expect(normalizeCalendarUrl("https://172.32.1.1/a.ics")).to.equal("https://172.32.1.1/a.ics");
    expect(normalizeCalendarUrl("")).to.equal(null);
  });

  it("replaces {YEAR}", () => {
    expect(urlForYear("https://x.de/{YEAR}/a-{YEAR}.ics", 2027)).to.equal("https://x.de/2027/a-2027.ics");
  });

  it("counts only upcoming events", () => {
    expect(countUpcoming(cal("20261130", "20261201", "20270105"), now)).to.equal(2);
  });

  it("starts with a form and keeps the district from the map", async () => {
    const s = await icsProvider.start({ ags: "16066", ort: "Landkreis Schmalkalden-Meiningen" }, ctx);
    expect(s.kind).to.equal("form");
    expect(s.state).to.deep.equal({ ags: "16066", title: "Landkreis Schmalkalden-Meiningen" });
  });

  it("checks the link once and finishes with a label that does not show the link", async () => {
    const url = "https://stadt.example.org/abfall/0123456789abcdef0123456789abcdef.ics";
    const step = await submit(url, [{ match: /0123456789abcdef/, body: cal("20261210") }]);
    expect(step.kind).to.equal("done");
    expect(icsProvider.isComplete(step.state)).to.equal(true);
    expect(icsProvider.label(step.state)).to.equal("Landkreis Schmalkalden-Meiningen");
    expect(icsProvider.label({ url })).to.equal("stadt.example.org");
  });

  it("explains a calendar without upcoming dates (and suggests {YEAR})", async () => {
    const step = await submit("https://x.example.org/abfall-2026.ics", [{ match: /abfall-2026/, body: cal("20260110") }]);
    expect(step.kind).to.equal("error");
    if (step.kind === "error") {
      expect(step.code).to.equal("NO_DATES");
      expect(step.message).to.include("{YEAR}");
    }
  });

  it("rejects a link that is not a calendar, and a 404", async () => {
    const html = await submit("https://x.example.org/page", [{ match: /page/, body: "<html>login</html>" }]);
    expect(html.kind === "error" && html.code).to.equal("UPSTREAM_CHANGED");
    const gone = await submit("https://x.example.org/gone.ics", [{ match: /gone/, body: "", status: 404 }]);
    expect(gone.kind === "error" && gone.code).to.equal("NOT_FOUND");
    const bad = await submit("http://x.example.org/a.ics", []);
    expect(bad.kind === "error" && bad.code).to.equal("INVALID_STATE");
  });

  it("fetch(): current year plus next year with {YEAR}; a missing next year is fine", async () => {
    const url = "https://x.example.org/k-{YEAR}.ics";
    const both = await withFixtures(
      [
        { match: /k-2026\.ics$/, body: cal("20261210") },
        { match: /k-2027\.ics$/, body: cal("20270107", "20270121") },
      ],
      () => icsProvider.fetch({ url }, { now, log }),
    );
    expect(both.meta?.count).to.equal(3);
    const only = await withFixtures(
      [
        { match: /k-2026\.ics$/, body: cal("20261210") },
        { match: /k-2027\.ics$/, body: "", status: 404 },
      ],
      () => icsProvider.fetch({ url }, { now, log }),
    );
    expect(only.meta?.count).to.equal(1);
  });

  it("fetch() reports an empty calendar as NO_DATES (core: no error, just no dates)", async () => {
    try {
      await withFixtures([{ match: /empty/, body: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n" }], () =>
        icsProvider.fetch({ url: "https://x.example.org/empty.ics" }, { now, log }),
      );
      expect.fail("no error");
    } catch (e) {
      expect(isProviderError(e) && e.code).to.equal("NO_DATES");
    }
  });
});
