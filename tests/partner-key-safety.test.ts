import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { createReducedCheckResponse, resolveMockPartnerStatus } from "../apps/partner/src/lib/partner-server.ts";

describe("partner API key safety", () => {
  it("never leaks PARTNER_API_KEY or pp_sk_ into client page source or responses", () => {
    const clientPagePath = path.resolve("apps/partner/src/app/page.tsx");
    const source = fs.readFileSync(clientPagePath, "utf8");
    assert.equal(source.includes("PARTNER_API_KEY"), false);
    assert.equal(source.includes("pp_sk_"), false);

    const checkResp = JSON.stringify(createReducedCheckResponse("UNDER_18"));
    assert.equal(checkResp.includes("pp_sk_"), false);
    assert.equal(checkResp.includes("PARTNER_API_KEY"), false);

    const under18 = resolveMockPartnerStatus("req-1", "UNDER_18");
    assert.equal(under18.outcome, "VERIFIED");
    assert.equal(under18.ageOver18, false);
  });
});
