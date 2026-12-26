import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AUTO_LOCK_HIDDEN_MS,
  AUTO_LOCK_IDLE_MS,
  LOCKOUT_COOLDOWN_MS,
  MAX_FAILED_ATTEMPTS,
  PENDING_OFFER_SESSION_KEY,
} from "../apps/platform/src/lib/store-constants.ts";

describe("wallet store security constants", () => {
  it("keeps strict auto-lock and failed-attempt cooldown policies", () => {
    assert.equal(AUTO_LOCK_IDLE_MS, 5 * 60 * 1000);
    assert.equal(AUTO_LOCK_HIDDEN_MS, 5 * 60 * 1000);
    assert.equal(MAX_FAILED_ATTEMPTS, 5);
    assert.equal(LOCKOUT_COOLDOWN_MS, 30 * 1000);
    assert.equal(PENDING_OFFER_SESSION_KEY, "pp_pending_offer");
  });
});
