/**
 * MQTT over TLS for normal users: certificate upload (checked and stored by the plugin, no terminal),
 * a readable summary of the certificate, and a connection test with understandable error kinds.
 */
import { X509Certificate } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { log } from "./logger.js";
import { type ConnectArgs, type MqttClientLike, resolveBroker, tlsOptions } from "./mqtt-publisher.js";
import type { MqttConfig } from "./types.js";

/** File name of the uploaded broker CA inside the plugin config folder. */
export const CA_FILE_NAME = "mqtt-ca.pem";
const MAX_CERT_BYTES = 64 * 1024;

export interface CertificateInfo {
  /** Common name of the (first) certificate, e.g. "loxberry2". */
  subject: string;
  issuer: string;
  /** Issued by itself (no separate CA). */
  self_signed: boolean;
  /** Marked as certificate authority. */
  is_ca: boolean;
  /** Names and IP addresses the certificate is valid for. */
  names: string[];
  valid_from: string;
  valid_to: string;
  expired: boolean;
  /** Certificates in the file (a chain has several). */
  count: number;
  fingerprint: string;
}

/** PEM blocks, or one DER certificate; throws when the file holds no certificate. */
export function parseCertificates(buf: Buffer): X509Certificate[] {
  const text = buf.toString("latin1");
  const blocks = text.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
  if (blocks && blocks.length > 0) {
    return blocks.map((b) => new X509Certificate(b));
  }
  try {
    return [new X509Certificate(buf)];
  } catch {
    throw new Error("not_a_certificate");
  }
}

function cn(dn: string): string {
  const m = /(?:^|\n)CN=([^\n]+)/.exec(dn);
  return m ? m[1].trim() : dn.replace(/\n/g, ", ");
}

/** DNS names and IPs from subjectAltName, plus the CN when there is no SAN. */
export function certificateNames(cert: X509Certificate): string[] {
  const san = cert.subjectAltName ?? "";
  const names = san
    .split(/,\s*/)
    .map((e) => e.replace(/^(DNS|IP Address):/i, "").trim())
    .filter(Boolean);
  if (names.length === 0) {
    const c = cn(cert.subject);
    if (c) names.push(c);
  }
  return [...new Set(names)];
}

export function describeCertificates(certs: X509Certificate[], now = new Date()): CertificateInfo {
  const c = certs[0];
  return {
    subject: cn(c.subject),
    issuer: cn(c.issuer),
    self_signed: c.subject === c.issuer && c.checkIssued(c),
    is_ca: c.ca,
    names: certificateNames(c),
    valid_from: new Date(c.validFrom).toISOString().slice(0, 10),
    valid_to: new Date(c.validTo).toISOString().slice(0, 10),
    expired: new Date(c.validTo).getTime() < now.getTime(),
    count: certs.length,
    fingerprint: c.fingerprint256,
  };
}

/** Does `host` match one of the certificate names (exact, or a `*.domain` wildcard)? */
export function hostMatchesCertificate(host: string, names: string[]): boolean {
  const h = host.trim().toLowerCase();
  return names.some((n) => {
    const name = n.toLowerCase();
    if (name === h) return true;
    if (name.startsWith("*.") && !net.isIP(h)) {
      const rest = h.slice(h.indexOf(".") + 1);
      return rest === name.slice(2);
    }
    return false;
  });
}

/**
 * Certificate name to verify against when the broker host does not appear in the (broker) certificate:
 * its first DNS name. Empty when the host matches (nothing to set). Never use the names of a CA
 * certificate here – they name the authority, not the broker.
 */
export function suggestServername(host: string, names: string[]): string {
  if (!host || hostMatchesCertificate(host, names)) return "";
  return names.find((n) => !net.isIP(n) && !n.startsWith("*.") && !/\s/.test(n)) ?? "";
}

/** Names of the certificate the broker presented, from a Node hostname-mismatch error. */
export function presentedCertificateNames(err: unknown): string[] {
  const e = err as { cert?: { subjectaltname?: string; subject?: { CN?: string } }; message?: string };
  const san = e?.cert?.subjectaltname ?? /altnames:\s*(.+)$/i.exec(String(e?.message ?? ""))?.[1] ?? "";
  const names = san
    .split(/,\s*/)
    .map((x) => x.replace(/^(DNS|IP Address):/i, "").trim())
    .filter(Boolean);
  if (names.length === 0 && e?.cert?.subject?.CN) names.push(e.cert.subject.CN);
  return names;
}

/**
 * Store an uploaded certificate file (PEM or DER) as `<configDir>/mqtt-ca.pem` (PEM). Returns the
 * stored path and a summary. Throws `not_a_certificate` / `too_large` for unusable files.
 */
export function importCaFile(srcPath: string, configDir: string): { path: string; info: CertificateInfo } {
  const st = fs.statSync(srcPath);
  if (st.size > MAX_CERT_BYTES) throw new Error("too_large");
  const certs = parseCertificates(fs.readFileSync(srcPath));
  fs.mkdirSync(configDir, { recursive: true });
  const dest = path.join(configDir, CA_FILE_NAME);
  fs.writeFileSync(dest, `${certs.map((c) => c.toString().trim()).join("\n")}\n`, "utf-8");
  log.info(`MQTT TLS: stored broker certificate ${cn(certs[0].subject)} (${certs.length} cert(s)) as ${dest}`);
  return { path: dest, info: describeCertificates(certs) };
}

export function caFileInfo(file: string): CertificateInfo | null {
  try {
    return describeCertificates(parseCertificates(fs.readFileSync(file)));
  } catch {
    return null;
  }
}

/** What went wrong in a connection test, as a kind the admin page translates. */
export type ConnectionErrorKind =
  | "tls_untrusted"
  | "tls_name"
  | "tls_expired"
  | "tls_on_plain_port"
  | "plain_on_tls_port"
  | "auth"
  | "refused"
  | "unreachable"
  | "timeout"
  | "ca_file"
  | "other";

export function classifyConnectionError(err: unknown, tls: boolean): ConnectionErrorKind {
  const e = err as { code?: string | number; message?: string };
  const code = String(e?.code ?? "");
  const msg = String(e?.message ?? err ?? "");
  if (/TLS CA file/i.test(msg)) return "ca_file";
  if (code === "ERR_TLS_CERT_ALTNAME_INVALID" || /altnames|does not match certificate/i.test(msg)) return "tls_name";
  if (code === "CERT_HAS_EXPIRED" || code === "CERT_NOT_YET_VALID") return "tls_expired";
  if (
    [
      "DEPTH_ZERO_SELF_SIGNED_CERT",
      "SELF_SIGNED_CERT_IN_CHAIN",
      "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
      "UNABLE_TO_GET_ISSUER_CERT",
      "CERT_UNTRUSTED",
    ].includes(code)
  ) {
    return "tls_untrusted";
  }
  if (code === "ERR_SSL_WRONG_VERSION_NUMBER" || /wrong version number|EPROTO|packet length too long/i.test(code + msg)) {
    return "tls_on_plain_port";
  }
  if (code === "4" || code === "5" || code === "134" || code === "135" || /bad user ?name or password|not authori[sz]ed/i.test(msg)) {
    return "auth";
  }
  if (code === "ECONNREFUSED") return "refused";
  if (["ENOTFOUND", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN"].includes(code)) return "unreachable";
  if (code === "ETIMEDOUT" || /timeout/i.test(msg)) return "timeout";
  if (/Couldn't connect to server|ECONNRESET|socket hang up/i.test(code + msg)) {
    return tls ? "other" : "plain_on_tls_port";
  }
  return "other";
}

export interface ConnectionTestResult {
  ok: boolean;
  broker: string;
  tls: boolean;
  kind?: ConnectionErrorKind;
  message?: string;
  /** Certificate name to enter, if the broker certificate is issued for another name than the host. */
  suggested_servername?: string;
}

/** Connect once with the saved settings and disconnect again (nothing is published). */
export async function testMqttConnection(
  config: MqttConfig,
  lbhome: string,
  connect: (args: ConnectArgs) => Promise<MqttClientLike>,
): Promise<ConnectionTestResult> {
  const r = resolveBroker(config, lbhome);
  let client: MqttClientLike | null = null;
  try {
    const { ca, servername } = tlsOptions(config, lbhome);
    client = await connect({
      host: r.host,
      port: r.port,
      user: r.user,
      password: r.password,
      clientId: `abfallio_test_${Math.random().toString(16).slice(2, 8)}`,
      tls: r.tls,
      ca,
      servername,
    });
    log.info(`MQTT connection test OK: ${r.broker}`);
    return { ok: true, broker: r.broker, tls: r.tls };
  } catch (err) {
    const kind = classifyConnectionError(err, r.tls);
    const message = err instanceof Error ? err.message : String(err);
    log.warn(`MQTT connection test failed (${r.broker}): ${kind}: ${message}`);
    const result: ConnectionTestResult = { ok: false, broker: r.broker, tls: r.tls, kind, message: message.slice(0, 300) };
    if (kind === "tls_name") {
      // The broker's own certificate (not the uploaded CA) tells which name to verify against.
      const s = suggestServername(r.host, presentedCertificateNames(err));
      if (s) result.suggested_servername = s;
    }
    return result;
  } finally {
    if (client) {
      try {
        await client.end();
      } catch {
        // ignore
      }
    }
  }
}
