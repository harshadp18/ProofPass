import assert from "node:assert/strict";
import { test } from "node:test";
import { VCT } from "../packages/core/src/vct.ts";
import { differsFromWallet, isSameName } from "../apps/platform/src/lib/wallet/names.ts";

const card = (vct: string, claims: Record<string, string>, more: object = {}) =>
  ({ vct, claims, source: "DOCUMENT_BRIDGE", evidence: "TEST", ...more }) as Parameters<
    typeof differsFromWallet
  >[1][number];
const aadhaar = card(VCT.AADHAAR_QR, { name: "Demo Holder One" });

test("the same words are the same name, whatever their case and order", () => {
  assert.ok(isSameName("Demo Holder One", "HOLDER ONE DEMO"));
  assert.ok(isSameName("Demo  Holder-One.", "one demo holder"));
  assert.ok(!isSameName("Demo Holder One", "Demo Holder Two"));
  assert.ok(!isSameName("Demo Holder One", "Demo Holder"));
  assert.ok(!isSameName("Demo Demo Holder", "Demo Holder"));
});

test("a name is compared only with names of checked documents", () => {
  assert.equal(differsFromWallet("Demo Holder Two", []), false);
  assert.equal(differsFromWallet(null, [aadhaar]), false);
  assert.equal(differsFromWallet("holder one DEMO", [aadhaar]), false);
  assert.equal(differsFromWallet("Demo Holder Two", [aadhaar]), true);
  // A credential of a college, one without a name, and one that did not match itself.
  for (const other of [
    card(VCT.AADHAAR_QR, { name: "Demo Holder One" }, { source: "DIGITAL_OFFER" }),
    card(VCT.DIGILOCKER_DOCUMENT, { documentType: "Income certificate" }),
    card(VCT.MARKSHEET, { studentName: "Demo Holder One" }, { nameMatch: "NOT_MATCHED" }),
  ])
    assert.equal(differsFromWallet("Demo Holder Two", [other]), false);
});

test("an Aadhaar decides, and test documents are compared with test documents", () => {
  const sheet = card(VCT.MARKSHEET, { studentName: "Demo Holder Two" });
  const paper = card(VCT.SIGNED_DOCUMENT, { holderName: "Demo Holder Two" });
  assert.equal(differsFromWallet("Demo Holder Two", [sheet, aadhaar]), true);
  assert.equal(differsFromWallet("Demo Holder Two", [paper]), false);
  assert.equal(differsFromWallet("Demo Holder One", [sheet, paper]), true);
  assert.equal(differsFromWallet("Demo Holder Two", [aadhaar], false), false);
  assert.equal(differsFromWallet("Demo Holder Two", [aadhaar], true), true);
});
