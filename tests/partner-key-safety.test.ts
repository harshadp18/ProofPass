import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const SRC = path.resolve("apps/partner/src");
const files = fs
  .readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.tsx?$/.test(f))
  .map((f) => ({ name: f.replaceAll("\\", "/"), source: fs.readFileSync(path.join(SRC, f), "utf8") }));

describe("partner API key safety", () => {
  it("never leaks PARTNER_API_KEY or pp_sk_ into client page source", () => {
    const page = files.filter((f) => f.name === "app/page.tsx" || /^["']use client/.test(f.source));
    assert.equal(page.length, 2);
    for (const { source } of page) {
      assert.equal(source.includes("PARTNER_API_KEY"), false);
      assert.equal(source.includes("pp_sk_"), false);
      // Only the type of the server module may be imported here.
      assert.equal(/import (?!type)[^;]*(@\/env|lib\/proofpass)/.test(source), false);
    }
  });

  it("reads the key in one server module and sends it only to the platform", () => {
    const users = files.filter((f) => f.source.includes("PARTNER_API_KEY")).map((f) => f.name);
    assert.deepEqual(users.sort(), ["env.ts", "lib/proofpass.ts"]);
    for (const { source } of files) assert.equal(/NEXT_PUBLIC_|console\./.test(source), false);
  });
});
