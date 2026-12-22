import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergeRequests } from "../apps/platform/src/lib/wallet/merge-requests.ts";

const NOW = Date.parse("2026-12-23T10:00:00.000Z");
const request = (requestId: string, minute: number, expires = "2026-12-23T10:05:00.000Z") => ({
  requestId,
  verifierName: "Acme Internships",
  verifierDomain: "acme-careers.example",
  purpose: "Student discount eligibility",
  expiresAt: expires,
  openedAt: `2026-12-23T09:5${minute}:00.000Z`,
});
const ids = (list: { requestId: string }[]) => list.map((r) => r.requestId);

describe("requests in the inbox", () => {
  it("lists an arrived and opened request once, newest first", () => {
    const merged = mergeRequests([request("a", 1), request("b", 3)], [request("a", 2), request("c", 0)], [], NOW);
    assert.deepEqual(ids(merged), ["b", "a", "c"]);
  });
  it("hides expired and answered requests", () => {
    const arrived = [request("a", 1), request("old", 2, "2026-12-23T10:00:00.000Z")];
    assert.deepEqual(ids(mergeRequests(arrived, [request("b", 3)], [{ requestId: "a" }], NOW)), ["b"]);
  });
});
