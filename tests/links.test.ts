import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractOfferFromHash, parseProofPassLink } from "../apps/platform/src/lib/links.ts";

describe("ProofPass link parsing", () => {
  it("accepts valid verifier request links", () => {
    const res = parseProofPassLink("https://proofpass-platform.example/wallet/r/req-cinema-18");
    assert.equal(res.kind, "request");
    if (res.kind === "request") {
      assert.equal(res.requestId, "req-cinema-18");
      assert.equal(res.path, "/wallet/r/req-cinema-18");
    }
  });

  it("parses digital invite offers from #o= fragments", () => {
    const res = parseProofPassLink(
      "https://proofpass-platform.example/wallet/offer?iss=demo-college.example#o=off-123&c=xyz",
    );
    assert.equal(res.kind, "offer");
    if (res.kind === "offer") {
      assert.equal(res.offerId, "off-123");
      assert.equal(res.code, "xyz");
    }
    const extracted = extractOfferFromHash("#o=off-999&c=abc");
    assert.deepEqual(extracted, { offerId: "off-999", code: "abc", issuerOrigin: undefined });
  });

  it("parses direct offers and paper check URLs", () => {
    const direct = parseProofPassLink(
      "https://proofpass-platform.example/wallet/offer?iss=demo-corp.example&direct=dir-1",
    );
    assert.equal(direct.kind, "direct-offer");

    const paper = parseProofPassLink("http://localhost:3001/d/doc-dce-deg-2026");
    assert.equal(paper.kind, "paper");
  });

  it("rejects foreign non-ProofPass URLs", () => {
    assert.equal(parseProofPassLink("https://evil-phishing.example/wallet/r/abc").kind, "foreign");
    assert.equal(parseProofPassLink("javascript:alert(1)").kind, "foreign");
    assert.equal(parseProofPassLink("not a url").kind, "foreign");
  });
});
