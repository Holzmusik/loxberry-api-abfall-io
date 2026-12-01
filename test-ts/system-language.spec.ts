import { expect } from "chai";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildTermine } from "../src-ts/lib/abfall-service.js";
import { clearSystemLanguageCacheForTests, effectiveLanguage, loxberrySystemLanguage } from "../src-ts/lib/system-language.js";

describe("language for weekday names", () => {
  let home = "";
  const env = process.env.LBHOMEDIR;
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "abfallio-lang-"));
    fs.mkdirSync(path.join(home, "config", "system"), { recursive: true });
    clearSystemLanguageCacheForTests();
  });
  afterEach(() => {
    if (env === undefined) delete process.env.LBHOMEDIR;
    else process.env.LBHOMEDIR = env;
    fs.rmSync(home, { recursive: true, force: true });
    clearSystemLanguageCacheForTests();
  });

  it("reads LoxBerry 3 general.json (Base.Lang)", () => {
    fs.writeFileSync(path.join(home, "config", "system", "general.json"), JSON.stringify({ Base: { Lang: "de" } }));
    expect(loxberrySystemLanguage(home)).to.equal("de");
  });

  it("falls back to general.cfg [BASE] LANG", () => {
    fs.writeFileSync(path.join(home, "config", "system", "general.cfg"), "[BASE]\nVERSION=2.2.0\nLANG=de\n");
    expect(loxberrySystemLanguage(home)).to.equal("de");
  });

  it("is empty without LoxBerry files", () => {
    expect(loxberrySystemLanguage(home)).to.equal("");
    expect(loxberrySystemLanguage("")).to.equal("");
  });

  it("prefers the plugin setting, then LoxBerry, then English", () => {
    fs.writeFileSync(path.join(home, "config", "system", "general.json"), JSON.stringify({ Base: { Lang: "de" } }));
    process.env.LBHOMEDIR = home;
    expect(effectiveLanguage({ language: "en" })).to.equal("en");
    expect(effectiveLanguage({})).to.equal("de");
    clearSystemLanguageCacheForTests();
    fs.rmSync(path.join(home, "config", "system", "general.json"));
    expect(effectiveLanguage({})).to.equal("en");
  });

  it("German weekday names for de", () => {
    const { termine } = buildTermine({ Rest: ["2026-12-07"] }, new Date(2026, 11, 1), "de");
    expect(termine.Rest.wochentag).to.equal("Montag");
  });
});
