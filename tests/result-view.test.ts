import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildChecksList,
  countPassedChecks,
  getOutcomeMeta,
} from "../apps/platform/src/lib/result-view.ts";

describe("result-view helpers", () => {
  it("maps outcome tones accurately including VERIFIED", () => {
    assert.equal(getOutcomeMeta("VERIFIED").tone, "ok");
    assert.equal(getOutcomeMeta("INCOMPLETE").tone, "warn");
    assert.equal(getOutcomeMeta("EXPIRED").tone, "warn");
    assert.equal(getOutcomeMeta("REJECTED").tone, "bad");
    assert.equal(getOutcomeMeta("DECLINED").tone, "neutral");
  });

  it("builds 8-row checklists and marks subsequent rows NOT_REACHED on failure", () => {
    const passed = buildChecksList(undefined, undefined, true);
    assert.equal(passed.length, 8);
    assert.equal(countPassedChecks(passed), "08 / 08 PASSED");

    const failed = buildChecksList(6, "Revoked on Base Sepolia", false);
    assert.equal(failed[6]?.status, "FAILED");
    assert.equal(failed[7]?.status, "NOT_REACHED");
    assert.equal(countPassedChecks(failed), "06 / 08 PASSED");
  });
});
