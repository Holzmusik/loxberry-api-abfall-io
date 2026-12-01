import { expect } from "chai";
import { CALENDAR_EXPIRING_DAYS, calendarHorizon, isoToDatum } from "../src-ts/lib/calendar-horizon.js";
import { buildPublishMessages } from "../src-ts/lib/mqtt-publisher.js";
import type { WasteData } from "../src-ts/lib/types.js";

describe("calendar horizon (early warning: known dates run out)", () => {
  const dec1 = new Date(2026, 11, 1, 10, 0);

  it("takes the last upcoming day over all categories", () => {
    const h = calendarHorizon({ Rest: ["2026-12-03", "2026-12-17"], Bio: ["2026-12-10", "2026-12-31"] }, dec1);
    expect(h.end).to.equal("2026-12-31");
    expect(h.daysLeft).to.equal(30);
    expect(h.expiring).to.equal(false);
  });

  it("counts calendar days across DST and the turn of the year", () => {
    // 2027-03-28 is the DST switch in Germany
    expect(calendarHorizon({ A: ["2027-03-29"] }, new Date(2027, 2, 27, 23, 30)).daysLeft).to.equal(2);
    expect(calendarHorizon({ A: ["2027-01-01"] }, new Date(2026, 11, 31, 23, 59)).daysLeft).to.equal(1);
  });

  it("is expiring below the threshold and when nothing is known", () => {
    expect(calendarHorizon({ A: ["2026-12-21"] }, dec1).expiring).to.equal(true); // 20 days
    expect(calendarHorizon({ A: ["2026-12-22"] }, dec1).daysLeft).to.equal(CALENDAR_EXPIRING_DAYS);
    expect(calendarHorizon({ A: ["2026-12-22"] }, dec1).expiring).to.equal(false);
    expect(calendarHorizon({}, dec1)).to.deep.equal({ end: "", daysLeft: -1, expiring: true });
    expect(calendarHorizon(undefined, dec1).daysLeft).to.equal(-1);
  });

  it("ignores past days and junk", () => {
    const h = calendarHorizon({ A: ["2026-11-30", "garbage", "2026-12-01"] }, dec1);
    expect(h.end).to.equal("2026-12-01");
    expect(h.daysLeft).to.equal(0);
  });

  it("formats DD.MM.YYYY", () => {
    expect(isoToDatum("2027-01-05")).to.equal("05.01.2027");
    expect(isoToDatum("")).to.equal("");
  });

  it("is published via MQTT (calendar_end, _lox, _days_left, _expiring)", () => {
    const data: WasteData = {
      timestamp: "2026-12-01 10:00:00",
      standort: "x",
      location: "x",
      termine: { Rest: { tage: 2, datum: "03.12.2026", wochentag: "Donnerstag" } },
      upcoming: { Rest: ["2026-12-03", "2026-12-17"] },
    };
    const t = Object.fromEntries(buildPublishMessages("p", data, dec1).map((m) => [m.topic, m.payload]));
    expect(t["p/calendar_end"]).to.equal("17.12.2026");
    expect(t["p/calendar_days_left"]).to.equal("16");
    expect(t["p/calendar_expiring"]).to.equal("1");
    expect(Number(t["p/calendar_end_lox"])).to.be.greaterThan(0);
  });

  it("works for caches written before `upcoming` existed, and without any dates", () => {
    const old: WasteData = {
      timestamp: "",
      standort: "",
      location: "",
      termine: { Rest: { tage: 2, datum: "03.12.2026", wochentag: "Donnerstag" } },
    };
    const t = Object.fromEntries(buildPublishMessages("p", old, dec1).map((m) => [m.topic, m.payload]));
    expect(t["p/calendar_end"]).to.equal("03.12.2026");
    const none = Object.fromEntries(buildPublishMessages("p", { ...old, termine: {} }, dec1).map((m) => [m.topic, m.payload]));
    expect(none["p/calendar_end"]).to.equal("-");
    expect(none["p/calendar_days_left"]).to.equal("-1");
    expect(none["p/calendar_expiring"]).to.equal("1");
    expect(none["p/calendar_end_lox"]).to.equal("0");
  });
});
