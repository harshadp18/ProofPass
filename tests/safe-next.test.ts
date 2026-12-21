import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeNextPath } from "../apps/platform/src/lib/safe-next.ts";

describe("safeNextPath", () => {
  it("allows clean relative wallet routes", () => {
    assert.equal(safeNextPath("/wallet"), "/wallet");
    assert.equal(safeNextPath("/wallet/offer"), "/wallet/offer");
    assert.equal(safeNextPath("/wallet/r/req-1"), "/wallet/r/req-1");
  });

  it("blocks open redirects, external origins, and offer fragments in ?next=", () => {
    assert.equal(safeNextPath("https://evil.example"), "/wallet");
    assert.equal(safeNextPath("//evil.example/wallet"), "/wallet");
    assert.equal(safeNextPath("/wallet/offer#o=secret"), "/wallet");
    assert.equal(safeNextPath("/wallet/offer%23o%3Dsecret"), "/wallet");
    assert.equal(safeNextPath("\\evil"), "/wallet");
    assert.equal(safeNextPath(null), "/wallet");
  });
});
