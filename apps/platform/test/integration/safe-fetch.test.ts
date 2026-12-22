import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { resetEnv } from "@/env";
import { isBlockedAddress, safeFetch, type SafeFetchOptions } from "@/server/safe-fetch";

let server: Server;
let origin: string;
let targetHits = 0;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === "/ok") res.setHeader("content-type", "application/json; charset=utf-8").end("{}");
    else if (req.url === "/redirect") res.writeHead(302, { location: "/target" }).end();
    else if (req.url === "/target") {
      targetHits++;
      res.setHeader("content-type", "application/json").end("{}");
    } else if (req.url === "/html") res.setHeader("content-type", "text/html").end("<p>");
    else if (req.url === "/big") {
      // No content-length: the limit must count the stream.
      res.setHeader("content-type", "application/json");
      for (let i = 0; i < 10; i++) res.write("x".repeat(1000));
      res.end();
    }
    // "/slow" never answers.
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
afterEach(() => {
  process.env.ALLOW_INSECURE_LOCALHOST = "true";
  resetEnv();
});

const codeOf = (url: string, opts: Partial<SafeFetchOptions> = {}) =>
  safeFetch(url, { allowedOrigin: new URL(url).origin, accept: "application/json", timeoutMs: 1500, ...opts }).then(
    () => "ok",
    (e: { code?: string }) => e.code,
  );

describe("TP-13 safeFetch", () => {
  it("fetches an allowed local address in development", async () => {
    const r = await safeFetch(`${origin}/ok`, { allowedOrigin: origin, accept: "application/json" });
    expect(r.status).toBe(200);
    expect(r.contentType).toBe("application/json");
  });

  it("refuses another origin, credentials and plain http", async () => {
    expect(await codeOf(`${origin}/ok`, { allowedOrigin: "http://127.0.0.1:1" })).toBe("SAFE_FETCH_BLOCKED");
    expect(await codeOf(`${origin.replace("//", "//u:p@")}/ok`, { allowedOrigin: origin })).toBe("SAFE_FETCH_BLOCKED");
    expect(await codeOf("http://example.com/")).toBe("SAFE_FETCH_BLOCKED");
  });

  it("refuses private addresses, as a literal and after DNS", async () => {
    process.env.ALLOW_INSECURE_LOCALHOST = "false";
    resetEnv();
    expect(await codeOf(`${origin}/ok`)).toBe("SAFE_FETCH_BLOCKED");
    for (const host of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "[::1]", "[::ffff:127.0.0.1]", "0x7f.1"])
      expect(await codeOf(`https://${host}/`)).toBe("SAFE_FETCH_BLOCKED");
    // A name: only the lookup at connect time can see where it points.
    expect(await codeOf("https://localhost/")).toBe("SAFE_FETCH_BLOCKED");
  });

  it("knows every blocked range", () => {
    for (const a of [
      "0.1.2.3", "10.9.8.7", "100.64.0.1", "100.127.255.255", "127.9.9.9", "169.254.1.1", "172.16.0.1",
      "172.31.255.255", "192.0.0.8", "192.168.1.1", "198.18.0.1", "198.19.255.255", "224.0.0.1",
      "255.255.255.255", "::", "::1", "fc00::1", "fdff::1", "fe80::1", "::ffff:10.0.0.1", "not-an-ip",
    ])
      expect(isBlockedAddress(a), a).toBe(true);
    for (const a of ["1.1.1.1", "100.128.0.1", "172.32.0.1", "8.8.8.8", "2606:4700::1111", "::ffff:8.8.8.8"])
      expect(isBlockedAddress(a), a).toBe(false);
  });

  it("does not follow redirects", async () => {
    expect(await codeOf(`${origin}/redirect`)).toBe("SAFE_FETCH_REDIRECT");
    expect(targetHits).toBe(0);
  });

  it("refuses too large bodies, a wrong content type, and hosts that do not answer", async () => {
    expect(await codeOf(`${origin}/big`, { maxBytes: 5000 })).toBe("SAFE_FETCH_TOO_LARGE");
    expect(await codeOf(`${origin}/html`)).toBe("SAFE_FETCH_BAD_TYPE");
    expect(await codeOf(`${origin}/slow`, { timeoutMs: 300 })).toBe("SAFE_FETCH_UNAVAILABLE");
    expect(await codeOf("http://127.0.0.1:1/")).toBe("SAFE_FETCH_UNAVAILABLE");
  });
});
