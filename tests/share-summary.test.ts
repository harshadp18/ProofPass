import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildShareSummary,
  formatDisclosedValue,
  isPunycodeDomain,
} from "../apps/platform/src/lib/share-summary.ts";

describe("share summary & domain checks", () => {
  it("formats singular and plural share summaries cleanly", () => {
    assert.equal(buildShareSummary(["ageOver18"], []), "You will share 1 item: Over 18");
    assert.equal(
      buildShareSummary(["currentStudent"], ["institutionName"]),
      "You will share 2 items: Current student, Institution name",
    );
    assert.equal(buildShareSummary(["currentStudent"], ["currentStudent"]), "You will share 1 item: Current student");
  });

  it("formats binary age claims without exposing birthdates", () => {
    assert.equal(formatDisclosedValue("ageOver18", true), "Yes (18 or older)");
    assert.equal(formatDisclosedValue("ageOver18", false), "No (under 18)");
    assert.equal(formatDisclosedValue("ageOver21", true), "Yes (21 or older)");
  });

  it("detects punycode lookalike domains", () => {
    assert.equal(isPunycodeDomain("xn--acm-careers-9kb.example"), true);
    assert.equal(isPunycodeDomain("acme-careers.example"), false);
  });
});
