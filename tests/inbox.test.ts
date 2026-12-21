import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeInboxCount,
  filterActiveOffers,
  filterActiveOpenRequests,
  generateMailboxSecret,
  mergeDirectOffers,
} from "../apps/platform/src/lib/inbox.ts";

describe("inbox helpers", () => {
  const now = Date.parse("2026-12-21T12:00:00.000Z");
  const future = "2026-12-22T12:00:00.000Z";
  const past = "2026-12-20T12:00:00.000Z";

  it("counts only active offers and open requests", () => {
    const offers = [
      { id: "o1", issuerName: "A", issuerOrigin: "a.example", issuerKind: "COLLEGE" as const, credentialType: "Degree" as const, title: "Degree", provableClaims: [], createdAt: future, expiresAt: future, source: "DIRECT" as const, sampleClaims: {} },
      { id: "o2", issuerName: "A", issuerOrigin: "a.example", issuerKind: "COLLEGE" as const, credentialType: "Degree" as const, title: "Old", provableClaims: [], createdAt: past, expiresAt: past, source: "DIRECT" as const, sampleClaims: {} },
    ];
    const reqs = [
      { requestId: "r1", verifierName: "Cinema", verifierDomain: "c.example", purposeLabel: "Age 18+", policyId: "age-over-18", openedAt: past, expiresAt: future },
      { requestId: "r2", verifierName: "Old", verifierDomain: "o.example", purposeLabel: "Age 18+", policyId: "age-over-18", openedAt: past, expiresAt: past },
    ];

    assert.equal(filterActiveOffers(offers, now).length, 1);
    assert.equal(filterActiveOpenRequests(reqs, now).length, 1);
    assert.equal(computeInboxCount(offers, reqs, now), 2);
    assert.equal(mergeDirectOffers(offers, offers).length, 2);
  });

  it("generates a 32-byte (64 hex char) random mailbox secret", () => {
    const secret = generateMailboxSecret();
    assert.match(secret, /^[0-9a-f]{64}$/);
  });
});
