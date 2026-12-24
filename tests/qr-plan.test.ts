import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { qrKind, scanPlan } from "../apps/platform/src/lib/wallet/qr-plan.ts";

describe("which QR code may go to the bridge", () => {
  it("only the digits of a Secure QR code", () => {
    assert.equal(qrKind("1".repeat(500)), "SECURE");
    for (const text of ["1".repeat(499), "1".repeat(7090), `${"1".repeat(600)}a`, "https://a.example"])
      assert.equal(qrKind(text), "OTHER");
  });
  it("or a compact JWS, which a marksheet with a signed code has", () => {
    const jws = `eyJ${"a".repeat(20)}.${"b".repeat(80)}.${"c-_".repeat(20)}`;
    assert.equal(qrKind(jws), "SIGNED");
    for (const text of [
      jws.slice(1),
      jws.split(".").slice(0, 2).join("."),
      `${jws}.x`,
      `${jws}~x`,
      `https://a.example/${jws}`,
      `eyJa.${"b".repeat(8192)}.c`,
    ])
      assert.equal(qrKind(text), "OTHER");
  });
  it("recognises the old XML codes", () => {
    for (const text of [
      '<?xml version="1.0" encoding="UTF-8"?> <PrintLetterBarcodeData uid="x" yob="2001"/>',
      '\uFEFF<?xml version="1.0"?>',
      '  <PrintLetterBarcodeData name="x"/>',
      '</?xml version="1.0"?><PrintLetterBarcodeData/>',
    ])
      assert.equal(qrKind(text), "LEGACY_XML");
    assert.equal(qrKind("<html>"), "OTHER");
  });
});

describe("the scan plan", () => {
  it("starts with the whole picture and stays inside it", () => {
    for (const [width, height] of [
      [780, 830],
      [2678, 3789],
      [4032, 3024],
      [9000, 12000],
    ] as const) {
      const plan = scanPlan(width, height);
      assert.deepEqual(
        { ...plan[0] },
        { x: 0, y: 0, width, height, target: Math.min(2000, Math.max(width, height)) },
      );
      for (const r of plan) {
        assert.ok(r.x >= 0 && r.y >= 0 && r.width > 0 && r.height > 0);
        assert.ok(r.x + r.width <= width && r.y + r.height <= height);
        assert.ok(r.target <= 4000);
      }
    }
  });
  it("shows a code of a quarter of the page completely in one part, wherever it is", () => {
    const [width, height] = [2678, 3789];
    const size = 660;
    const parts = scanPlan(width, height).filter((r) => r.width < width);
    for (let x = 0; x <= width - size; x += 61)
      for (let y = 0; y <= height - size; y += 61)
        assert.ok(
          parts.some(
            (r) => r.x <= x && r.y <= y && r.x + r.width >= x + size && r.y + r.height >= y + size,
          ),
        );
  });
});
