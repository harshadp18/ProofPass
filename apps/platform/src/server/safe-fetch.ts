/** Outbound HTTP to issuer and verifier hosts (SPEC §4.6). The only way to call such an address. */
import { lookup as dnsLookup } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { SafeFetchCode } from "@proofpass/core/api/errors";
import { Agent, request } from "undici";
import { env } from "@/env";

export class SafeFetchError extends Error {
  constructor(readonly code: SafeFetchCode) {
    super(code);
    this.name = "SafeFetchError";
  }
}

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(net, prefix, "ipv4");
blocked.addAddress("::", "ipv6");
blocked.addAddress("::1", "ipv6");
blocked.addSubnet("fc00::", 7, "ipv6");
blocked.addSubnet("fe80::", 10, "ipv6");

/** BlockList also applies the IPv4 rules to IPv4-mapped IPv6 addresses. */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  return family === 0 || blocked.check(address, family === 6 ? "ipv6" : "ipv4");
}

/** The check runs when the socket connects, so DNS rebinding is not possible. */
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    if (addresses.length === 0 || addresses.some((a) => isBlockedAddress(a.address)))
      return callback(new SafeFetchError("SAFE_FETCH_BLOCKED"), "", 0);
    if (options.all) {
      (callback as unknown as (e: null, a: typeof addresses) => void)(null, addresses);
    } else callback(null, addresses[0]!.address, addresses[0]!.family);
  });
};

const guardedAgent = new Agent({ connect: { lookup: guardedLookup } });
const localAgent = new Agent();

export interface SafeFetchOptions {
  allowedOrigin: string;
  accept: string;
  maxBytes?: number;
  timeoutMs?: number;
}

export async function safeFetch(
  input: string,
  opts: SafeFetchOptions,
): Promise<{ status: number; contentType: string; body: Uint8Array }> {
  const { allowedOrigin, accept, maxBytes = 262_144, timeoutMs = 5_000 } = opts;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new SafeFetchError("SAFE_FETCH_BLOCKED");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const local =
    env().NODE_ENV !== "production" &&
    env().ALLOW_INSECURE_LOCALHOST &&
    url.protocol === "http:" &&
    (host === "localhost" || host === "127.0.0.1");
  if (
    url.origin !== allowedOrigin ||
    (url.protocol !== "https:" && !local) ||
    url.username !== "" ||
    url.password !== "" ||
    // An IP literal never reaches the lookup function.
    (!local && isIP(host) !== 0 && isBlockedAddress(host))
  )
    throw new SafeFetchError("SAFE_FETCH_BLOCKED");

  try {
    const res = await request(url, {
      dispatcher: local ? localAgent : guardedAgent,
      headers: { accept },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const fail = async (code: SafeFetchCode): Promise<never> => {
      res.body.on("error", () => {}).destroy();
      throw new SafeFetchError(code);
    };
    // `request` never follows redirects.
    if (res.statusCode >= 300 && res.statusCode < 400) return await fail("SAFE_FETCH_REDIRECT");
    const contentType = String(res.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
    if (contentType !== accept) return await fail("SAFE_FETCH_BAD_TYPE");
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of res.body as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > maxBytes) return await fail("SAFE_FETCH_TOO_LARGE");
      chunks.push(chunk);
    }
    return { status: res.statusCode, contentType, body: new Uint8Array(Buffer.concat(chunks)) };
  } catch (e) {
    for (let c: unknown = e; c instanceof Error; c = c.cause) if (c instanceof SafeFetchError) throw c;
    throw new SafeFetchError("SAFE_FETCH_UNAVAILABLE");
  }
}
