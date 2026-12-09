import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect } from "chai";
import {
  type ConnectArgs,
  isLocalHost,
  isSameBroker,
  publishWasteData,
  readCaFile,
} from "../src-ts/lib/mqtt-publisher.js";
import { isAllowedServiceMapUrl, parseServiceMapText } from "../src-ts/lib/service-map-refresh.js";
import type { WasteData } from "../src-ts/lib/types.js";

const data: WasteData = {
  timestamp: "2026-12-08 06:00:00",
  standort: "X",
  location: "X",
  termine: { Papier: { tage: 2, datum: "10.12.2026", wochentag: "Donnerstag", wochentag_num: 4 } },
};

/** Fake LoxBerry with broker credentials in config/system/general.json. */
function fakeLoxberry(brokerHost: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "abfallio-sec-"));
  fs.mkdirSync(path.join(root, "config", "system"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "config", "system", "general.json"),
    JSON.stringify({ Mqtt: { Brokerhost: brokerHost, Brokerport: "1883", Brokeruser: "lbuser", Brokerpass: "lbsecret" } }),
  );
  return root;
}

async function connectArgsFor(
  mqtt: Parameters<typeof publishWasteData>[0]["config"],
  lbhomedir: string,
): Promise<ConnectArgs> {
  let seen: ConnectArgs | undefined;
  await publishWasteData({
    config: { enabled: true, ...mqtt },
    data,
    lbhomedir,
    connect: async (args) => {
      seen = args;
      return { publish: async () => undefined, end: async () => undefined };
    },
  });
  return seen!;
}

describe("MQTT: LoxBerry broker credentials only for the LoxBerry broker", () => {
  let lb = "";
  beforeEach(() => {
    lb = fakeLoxberry("localhost");
  });
  afterEach(() => fs.rmSync(lb, { recursive: true, force: true }));

  it("empty host: uses the LoxBerry broker with its credentials (unchanged behaviour)", async () => {
    const a = await connectArgsFor({ use_loxberry_broker: true }, lb);
    expect(a).to.include({ host: "localhost", user: "lbuser", password: "lbsecret" });
  });

  it("host naming this machine (own IP / hostname) still gets the credentials", async () => {
    const ownIp = Object.values(os.networkInterfaces())
      .flat()
      .find((i) => i && i.family === "IPv4" && !i.internal)?.address;
    const a = await connectArgsFor({ use_loxberry_broker: true, host: os.hostname() }, lb);
    expect(a.password).to.equal("lbsecret");
    if (ownIp) {
      const b = await connectArgsFor({ use_loxberry_broker: true, host: ownIp }, lb);
      expect(b.password).to.equal("lbsecret");
    }
  });

  it("foreign host: LoxBerry credentials are NOT sent", async () => {
    const a = await connectArgsFor({ use_loxberry_broker: true, host: "evil.example.com" }, lb);
    expect(a.host).to.equal("evil.example.com");
    expect(a.user).to.equal("");
    expect(a.password).to.equal("");
  });

  it("foreign host with its own credentials keeps them", async () => {
    const a = await connectArgsFor({ use_loxberry_broker: true, host: "broker.lan", user: "u", password: "p" }, lb);
    expect(a).to.include({ host: "broker.lan", user: "u", password: "p" });
  });

  it("isSameBroker / isLocalHost", () => {
    expect(isSameBroker("", "10.0.0.5")).to.equal(true);
    expect(isSameBroker("10.0.0.5", "10.0.0.5")).to.equal(true);
    expect(isSameBroker("127.0.0.1", "localhost")).to.equal(true);
    expect(isSameBroker("10.0.0.6", "10.0.0.5")).to.equal(false);
    expect(isLocalHost("localhost")).to.equal(true);
    expect(isLocalHost("[::1]")).to.equal(true);
    expect(isLocalHost("example.com")).to.equal(false);
  });
});

describe("MQTT: TLS is selectable", () => {
  let lb = "";
  beforeEach(() => {
    lb = fakeLoxberry("localhost");
  });
  afterEach(() => fs.rmSync(lb, { recursive: true, force: true }));

  it("plain text stays the default (mqtt://, no TLS options)", async () => {
    const a = await connectArgsFor({ host: "broker.lan", port: 1883, use_loxberry_broker: false }, lb);
    expect(a.tls).to.equal(false);
    expect(a.ca).to.equal(undefined);
  });

  it("TLS on: tls flag, CA file content and certificate name are passed; broker url is mqtts://", async () => {
    const caDir = path.join(lb, "config", "plugins", "abfallio");
    fs.mkdirSync(caDir, { recursive: true });
    const caFile = path.join(caDir, "ca.crt");
    fs.writeFileSync(caFile, "-----BEGIN CERTIFICATE-----\nX\n-----END CERTIFICATE-----\n");
    let status;
    let seen: ConnectArgs | undefined;
    status = await publishWasteData({
      config: { enabled: true, host: "localhost", port: 8883, tls: true, tls_ca_file: caFile, tls_servername: "loxberry.local" },
      data,
      lbhomedir: lb,
      connect: async (args) => {
        seen = args;
        return { publish: async () => undefined, end: async () => undefined };
      },
    });
    expect(status.ok).to.equal(true);
    expect(status.broker).to.equal("mqtts://localhost:8883");
    expect(seen!.tls).to.equal(true);
    expect(seen!.servername).to.equal("loxberry.local");
    expect(seen!.ca!.toString()).to.contain("BEGIN CERTIFICATE");
  });

  it("TLS without port defaults to 8883", async () => {
    const a = await connectArgsFor({ host: "broker.lan", port: 0, tls: true, use_loxberry_broker: false }, lb);
    expect(a.port).to.equal(8883);
  });

  it("CA file outside the allowed folders is refused (publish fails, nothing read)", async () => {
    const outside = path.join(os.tmpdir(), `abfallio-ca-${Date.now()}.crt`);
    fs.writeFileSync(outside, "x");
    try {
      expect(() => readCaFile(outside, lb)).to.throw(/must be below/);
      const status = await publishWasteData({
        config: { enabled: true, host: "broker.lan", port: 8883, tls: true, tls_ca_file: outside, use_loxberry_broker: false },
        data,
        lbhomedir: lb,
        connect: async () => ({ publish: async () => undefined, end: async () => undefined }),
      });
      expect(status.ok).to.equal(false);
      expect(status.message).to.match(/must be below/);
    } finally {
      fs.rmSync(outside, { force: true });
    }
  });
});

describe("service map: only known repositories", () => {
  it("accepts the Home Assistant source and this plugin, refuses any other repository", () => {
    expect(
      isAllowedServiceMapUrl(
        "https://raw.githubusercontent.com/mampfes/hacs_waste_collection_schedule/master/custom_components/x/AbfallIO.py",
      ),
    ).to.equal(true);
    expect(
      isAllowedServiceMapUrl("https://github.com/mampfes/hacs_waste_collection_schedule/raw/master/x/AbfallIO.py"),
    ).to.equal(true);
    expect(
      isAllowedServiceMapUrl("https://raw.githubusercontent.com/Holzmusik/loxberry-api-abfall-io/fork/data/map.json"),
    ).to.equal(true);
    expect(isAllowedServiceMapUrl("https://raw.githubusercontent.com/evil/repo/main/AbfallIO.py")).to.equal(false);
    expect(isAllowedServiceMapUrl("https://github.com/evil/repo/raw/main/AbfallIO.py")).to.equal(false);
    expect(isAllowedServiceMapUrl("https://gist.githubusercontent.com/mampfes/hacs_waste_collection_schedule/x/y")).to.equal(false);
    expect(
      isAllowedServiceMapUrl("https://raw.githubusercontent.com/mampfes/hacs_waste_collection_schedule/../../evil/x"),
    ).to.equal(false);
  });

  it("drops entries with markup, control characters or non-http links", () => {
    const rows = [
      { title: "Gut", url: "https://a.de/", service_id: "a".repeat(32) },
      { title: "<img src=x onerror=alert(1)>", url: "https://a.de/", service_id: "b".repeat(32) },
      { title: "Link", url: "javascript:alert(1)", service_id: "c".repeat(32) },
      { title: "Alt", url: "http://b.de/", service_id: "d".repeat(32) },
    ];
    expect(parseServiceMapText(JSON.stringify(rows)).map((r) => r.title)).to.deep.equal(["Gut", "Alt"]);
  });
});
