import { Router } from "express";
import crypto from "node:crypto";
import { lookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { request as httpRequest, type IncomingMessage, type RequestOptions } from "node:http";
import { isIP } from "node:net";
import { request as httpsRequest } from "node:https";
import { pool } from "./db.js";

export const warehouseRouter = Router();

function stripIpv6Brackets(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
}

function isPublicIpv4(address: string): boolean {
  const [first, second, third] = address.split(".").map(Number);
  return first !== undefined && second !== undefined && third !== undefined &&
    first !== 0 && first !== 10 && first !== 127 && first < 224 &&
    !(first === 100 && second >= 64 && second <= 127) &&
    !(first === 169 && second === 254) &&
    !(first === 172 && second >= 16 && second <= 31) &&
    !(first === 192 && second === 0 && (third === 0 || third === 2)) &&
    !(first === 192 && second === 88 && third === 99) &&
    !(first === 192 && second === 168) &&
    !(first === 198 && (second === 18 || second === 19)) &&
    !(first === 198 && second === 51 && third === 100) &&
    !(first === 203 && second === 0 && third === 113);
}

function ipv6ToBigInt(address: string): bigint | null {
  let normalized = address.toLowerCase();
  if (normalized.includes(".")) {
    const lastColon = normalized.lastIndexOf(":");
    const ipv4 = normalized.slice(lastColon + 1);
    if (!isPublicIpv4(ipv4)) return null;
    const octets = ipv4.split(".").map(Number);
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon)}:${high}:${low}`;
  }

  const [leftPart, rightPart] = normalized.split("::");
  const left = leftPart ? leftPart.split(":") : [];
  const right = rightPart ? rightPart.split(":") : [];
  const zeroCount = 8 - left.length - right.length;
  if (zeroCount < 0 || (normalized.includes("::") && zeroCount < 1)) return null;
  const groups = [...left, ...Array(zeroCount).fill("0"), ...right];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.reduce((value, group) => (value << 16n) | BigInt(`0x${group}`), 0n);
}

function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return isPublicIpv4(address);
  if (family !== 6) return false;

  const value = ipv6ToBigInt(address);
  if (value === null || (value >> 125n) !== 1n) return false;
  const first = Number((value >> 112n) & 0xffffn);
  const second = Number((value >> 96n) & 0xffffn);
  return !(first === 0x2001 && (second <= 0x01ff || second === 0x0db8)) &&
    first !== 0x2002;
}

function isLoopback(address: string): boolean {
  if (isIP(address) === 4) return address.startsWith("127.");
  return isIP(address) === 6 && ipv6ToBigInt(address) === 1n;
}

function isLocalDevelopmentHttp(url: URL): boolean {
  return process.env.NODE_ENV !== "production" && url.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(stripIpv6Brackets(url.hostname));
}

function validHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return false;
    if (url.protocol === "https:") {
      const hostname = stripIpv6Brackets(url.hostname);
      return isIP(hostname) === 0 || isPublicAddress(hostname);
    }
    return isLocalDevelopmentHttp(url);
  } catch {
    return false;
  }
}

async function resolveWebhookAddress(url: URL): Promise<LookupAddress | null> {
  // Verify every DNS result and pin the request to a vetted address to prevent rebinding.
  const hostname = stripIpv6Brackets(url.hostname);
  const family = isIP(hostname);
  const addresses = family
    ? [{ address: hostname, family }]
    : await lookup(hostname, { all: true, verbatim: true });
  if (addresses.length === 0) return null;

  const localDevelopmentHttp = isLocalDevelopmentHttp(url);
  const allowed = addresses.every(({ address }) =>
    localDevelopmentHttp ? isLoopback(address) : isPublicAddress(address),
  );
  return allowed ? addresses[0] : null;
}

function postWebhook(
  url: URL,
  address: LookupAddress,
  payload: string,
  headers: Record<string, string>,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const hostname = stripIpv6Brackets(url.hostname);
    const options: RequestOptions = {
      hostname: address.address,
      family: address.family,
      port: url.port ? Number(url.port) : undefined,
      path: `${url.pathname}${url.search}`,
      method: "POST",
      headers: {
        ...headers,
        Host: url.host,
        "Content-Length": String(Buffer.byteLength(payload)),
      },
    };
    const onResponse = (response: IncomingMessage) => {
      response.resume();
      response.once("end", () => {
        clearTimeout(timeout);
        resolve(response.statusCode ?? 0);
      });
      response.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
    };
    const request = url.protocol === "https:"
      ? httpsRequest({ ...options, servername: isIP(hostname) === 0 ? hostname : undefined }, onResponse)
      : httpRequest(options, onResponse);
    const timeout = setTimeout(() => request.destroy(new Error("Warehouse webhook request timed out.")), 5000);
    request.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    request.end(payload);
  });
}

export function warehouseSignature(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export async function sendWarehouseEvent(sellerId: number, event: string, data: Record<string, unknown>): Promise<boolean> {
  const result = await pool.query(
    "SELECT endpoint_url AS \"endpointUrl\", signing_secret AS \"signingSecret\" FROM seller_webhooks WHERE seller_id=$1 AND enabled=TRUE",
    [sellerId],
  );
  if (!result.rowCount) return false;

  const payload = JSON.stringify({
    id: crypto.randomUUID(),
    event,
    createdAt: new Date().toISOString(),
    data,
  });
  const secret = result.rows[0].signingSecret;
  try {
    const url = new URL(result.rows[0].endpointUrl);
    const address = await resolveWebhookAddress(url);
    if (!address) {
      console.error("Warehouse webhook destination is not publicly routable.");
      return false;
    }
    const status = await postWebhook(url, address, payload, {
      "Content-Type": "application/json",
      "X-BookHaven-Event": event,
      "X-BookHaven-Signature": `sha256=${warehouseSignature(payload, secret)}`,
    });
    if (status < 200 || status >= 300) {
      console.error(`Warehouse webhook delivery returned HTTP ${status}.`);
      return false;
    }
    return true;
  } catch (error) {
    console.error("Warehouse webhook delivery failed:", error);
    return false;
  }
}

warehouseRouter.get("/config", async (req, res) => {
  const result = await pool.query(
    `SELECT endpoint_url AS "endpointUrl", signing_secret AS "signingSecret", enabled, updated_at AS "updatedAt"
     FROM seller_webhooks WHERE seller_id=$1`,
    [req.user!.id],
  );
  if (!result.rowCount) {
    res.json({ configured: false });
    return;
  }
  res.json({
    configured: true,
    endpointUrl: result.rows[0].endpointUrl,
    enabled: result.rows[0].enabled,
    updatedAt: result.rows[0].updatedAt,
  });
});

warehouseRouter.put("/config", async (req, res) => {
  const endpointUrl = typeof req.body?.endpointUrl === "string" ? req.body.endpointUrl.trim() : "";
  const enabledInput = req.body?.enabled;
  if (endpointUrl.length > 2048 || !validHttpUrl(endpointUrl)) {
    res.status(400).json({ error: "Endpoint must be a valid HTTPS URL (HTTP is allowed only for localhost)." });
    return;
  }
  if (enabledInput !== undefined && typeof enabledInput !== "boolean") {
    res.status(400).json({ error: "enabled must be a boolean." });
    return;
  }
  const secretInput = req.body?.signingSecret;
  if (secretInput !== undefined && typeof secretInput !== "string") {
    res.status(400).json({ error: "Signing secret must be a string." });
    return;
  }
  if (typeof secretInput === "string" && !secretInput.trim()) {
    res.status(400).json({ error: "Signing secret cannot be empty." });
    return;
  }
  const signingSecret = typeof secretInput === "string"
    ? secretInput.trim()
    : crypto.randomBytes(32).toString("hex");
  if (signingSecret.length < 16 || signingSecret.length > 256) {
    res.status(400).json({ error: "Signing secret must contain 16 to 256 characters." });
    return;
  }
  const enabled = enabledInput ?? true;
  const result = await pool.query(
    `INSERT INTO seller_webhooks (seller_id, endpoint_url, signing_secret, enabled)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (seller_id) DO UPDATE SET endpoint_url=EXCLUDED.endpoint_url,
       signing_secret=EXCLUDED.signing_secret, enabled=EXCLUDED.enabled, updated_at=NOW()
     RETURNING endpoint_url AS "endpointUrl", signing_secret AS "signingSecret", enabled, updated_at AS "updatedAt"`,
    [req.user!.id, endpointUrl, signingSecret, enabled],
  );
  res.json({ configured: true, ...result.rows[0] });
});

warehouseRouter.post("/test", async (req, res) => {
  const result = await pool.query(
    "SELECT endpoint_url AS \"endpointUrl\", signing_secret AS \"signingSecret\", enabled FROM seller_webhooks WHERE seller_id=$1",
    [req.user!.id],
  );
  if (!result.rowCount) {
    res.status(404).json({ error: "Configure a warehouse webhook first." });
    return;
  }
  if (!result.rows[0].enabled) {
    res.status(409).json({ error: "Warehouse webhook is disabled." });
    return;
  }
  const sent = await sendWarehouseEvent(req.user!.id, "warehouse.test", {
    sellerId: req.user!.id,
    message: "BookHaven webhook test",
  });
  if (!sent) {
    res.status(502).json({ error: "The warehouse endpoint did not accept the test event." });
    return;
  }
  res.json({ ok: true, message: "Test event sent to the configured warehouse." });
});
