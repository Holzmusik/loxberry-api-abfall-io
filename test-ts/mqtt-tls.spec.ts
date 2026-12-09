import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import tls from "node:tls";
import { fileURLToPath } from "node:url";
import { expect } from "chai";
import { defaultConnect } from "../src-ts/lib/mqtt-publisher.js";
import {
  CA_FILE_NAME,
  classifyConnectionError,
  describeCertificates,
  hostMatchesCertificate,
  importCaFile,
  parseCertificates,
  suggestServername,
  testMqttConnection,
} from "../src-ts/lib/mqtt-tls.js";

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
/** Self-signed test certificate: CN=loxberry2, SAN DNS:loxberry2, DNS:loxberry2.local, IP:127.0.0.1. */
const CERT = path.join(fixtures, "tls-test.crt");
const CERT_DER = path.join(fixtures, "tls-test.der");
const KEY = path.join(fixtures, "tls-test.key");

describe("MQTT TLS certificate upload", () => {
  let dir = "";
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "abfallio-tls-"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("reads PEM and DER and summarises the certificate", () => {
    for (const f of [CERT, CERT_DER]) {
      const info = describeCertificates(parseCertificates(fs.readFileSync(f)));
      expect(info.subject).to.equal("loxberry2");
      expect(info.self_signed).to.equal(true);
      expect(info.expired).to.equal(false);
      expect(info.names).to.include.members(["loxberry2", "loxberry2.local", "127.0.0.1"]);
    }
  });

  it("stores an uploaded DER file as PEM in the config folder", () => {
    const { path: stored, info } = importCaFile(CERT_DER, dir);
    expect(stored).to.equal(path.join(dir, CA_FILE_NAME));
    expect(fs.readFileSync(stored, "utf-8")).to.match(/^-----BEGIN CERTIFICATE-----/);
    expect(info.subject).to.equal("loxberry2");
  });

  it("refuses files without a certificate (e.g. the private key or a random file)", () => {
    const junk = path.join(dir, "junk.txt");
    fs.writeFileSync(junk, "hello");
    expect(() => importCaFile(junk, dir)).to.throw("not_a_certificate");
    expect(() => importCaFile(KEY, dir)).to.throw("not_a_certificate");
  });

  it("suggests the certificate name when the host (an IP) is not in the certificate", () => {
    const names = ["loxberry2", "loxberry2.local", "127.0.0.1"];
    expect(suggestServername("192.168.1.50", names)).to.equal("loxberry2");
    expect(suggestServername("127.0.0.1", names)).to.equal("");
    expect(suggestServername("LOXBERRY2.local", names)).to.equal("");
    expect(hostMatchesCertificate("a.example.org", ["*.example.org"])).to.equal(true);
    expect(hostMatchesCertificate("example.org", ["*.example.org"])).to.equal(false);
  });
});

/** Real Node TLS errors against local servers, classified for the admin page. */
describe("MQTT connection test: error kinds from real TLS handshakes", function () {
  this.timeout(20_000);
  let tlsServer: tls.Server;
  let plainServer: net.Server;
  let tlsPort = 0;
  let plainPort = 0;

  before(async () => {
    tlsServer = tls.createServer({ key: fs.readFileSync(KEY), cert: fs.readFileSync(CERT) }, (s) => s.end());
    tlsServer.on("tlsClientError", () => undefined);
    plainServer = net.createServer((s) => {
      s.on("error", () => undefined);
      s.on("data", () => s.end("HTTP/1.1 400 Bad Request\r\n\r\n"));
    });
    await new Promise<void>((r) => tlsServer.listen(0, "127.0.0.1", () => r()));
    await new Promise<void>((r) => plainServer.listen(0, "127.0.0.1", () => r()));
    tlsPort = (tlsServer.address() as net.AddressInfo).port;
    plainPort = (plainServer.address() as net.AddressInfo).port;
  });
  after(() => {
    tlsServer.close();
    plainServer.close();
  });

  const lbhome = fixtures; // no general.json there: manual settings only
  const caInFixtures = (): string => {
    // readCaFile only accepts files below <lbhome>/config or /data: put a copy there
    const d = path.join(fixtures, "config");
    fs.mkdirSync(d, { recursive: true });
    const f = path.join(d, "ca.pem");
    fs.copyFileSync(CERT, f);
    return f;
  };
  after(() => fs.rmSync(path.join(fixtures, "config"), { recursive: true, force: true }));

  it("no certificate uploaded → tls_untrusted", async () => {
    const r = await testMqttConnection(
      { host: "127.0.0.1", port: tlsPort, tls: true, use_loxberry_broker: false },
      lbhome,
      defaultConnect,
    );
    expect(r.ok).to.equal(false);
    expect(r.kind).to.equal("tls_untrusted");
  });

  it("certificate for another name → tls_name, with the name to enter", async () => {
    const r = await testMqttConnection(
      { host: "localhost", port: tlsPort, tls: true, tls_ca_file: caInFixtures(), use_loxberry_broker: false },
      lbhome,
      defaultConnect,
    );
    expect(r.kind).to.equal("tls_name");
    expect(r.suggested_servername).to.equal("loxberry2");
  });

  it("matching certificate name → handshake passes (no TLS error kind)", async () => {
    const r = await testMqttConnection(
      {
        host: "localhost",
        port: tlsPort,
        tls: true,
        tls_ca_file: caInFixtures(),
        tls_servername: "loxberry2",
        use_loxberry_broker: false,
      },
      lbhome,
      defaultConnect,
    );
    // the test server is no MQTT broker: the connection ends after a successful handshake
    expect(r.ok).to.equal(false);
    expect(r.kind).to.not.match(/^tls_/);
  });

  it("TLS on, but the port speaks plain text → tls_on_plain_port", async () => {
    const r = await testMqttConnection(
      { host: "127.0.0.1", port: plainPort, tls: true, tls_ca_file: caInFixtures(), use_loxberry_broker: false },
      lbhome,
      defaultConnect,
    );
    expect(r.kind).to.equal("tls_on_plain_port");
  });

  it("TLS off, but the port expects TLS → plain_on_tls_port (and returns instead of hanging)", async () => {
    const r = await testMqttConnection(
      { host: "127.0.0.1", port: tlsPort, tls: false, use_loxberry_broker: false },
      lbhome,
      defaultConnect,
    );
    expect(r.ok).to.equal(false);
    expect(r.kind).to.equal("plain_on_tls_port");
  });

  it("nothing listening → refused", async () => {
    const r = await testMqttConnection({ host: "127.0.0.1", port: 1, use_loxberry_broker: false }, lbhome, defaultConnect);
    expect(r.kind).to.equal("refused");
  });

  it("LoxBerry setup: CA uploaded, broker certificate signed by it, connection via IP", async () => {
    // Server presents a leaf for "loxberry2" signed by "LoxBerry MQTT CA"; the user uploaded only the CA.
    const leafServer = tls.createServer(
      { key: fs.readFileSync(path.join(fixtures, "tls-leaf.key")), cert: fs.readFileSync(path.join(fixtures, "tls-leaf.crt")) },
      (s) => s.end(),
    );
    leafServer.on("tlsClientError", () => undefined);
    await new Promise<void>((r) => leafServer.listen(0, "127.0.0.1", () => r()));
    const port = (leafServer.address() as net.AddressInfo).port;
    try {
      const d = path.join(fixtures, "config");
      fs.mkdirSync(d, { recursive: true });
      const { path: ca, info } = importCaFile(path.join(fixtures, "tls-ca.crt"), d);
      expect(info.is_ca).to.equal(true);
      expect(info.subject).to.equal("LoxBerry MQTT CA");
      // CA names are never offered as certificate name
      expect(suggestServername("127.0.0.1", [info.subject])).to.equal("");

      const base = { host: "127.0.0.1", port, tls: true, tls_ca_file: ca, use_loxberry_broker: false };
      const first = await testMqttConnection(base, lbhome, defaultConnect);
      expect(first.kind).to.equal("tls_name");
      expect(first.suggested_servername).to.equal("loxberry2"); // from the broker's own certificate

      const second = await testMqttConnection({ ...base, tls_servername: first.suggested_servername }, lbhome, defaultConnect);
      expect(second.kind).to.not.match(/^tls_/); // trusted via the CA, name matches
    } finally {
      leafServer.close();
    }
  });

  it("broker rejects the login → auth", () => {
    expect(classifyConnectionError(Object.assign(new Error("Connection refused: Bad username or password"), { code: 4 }), false)).to.equal("auth");
    expect(classifyConnectionError(Object.assign(new Error("Connection refused: Not authorized"), { code: 5 }), true)).to.equal("auth");
  });
});
