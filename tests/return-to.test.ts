import assert from "node:assert/strict";
import { test } from "node:test";
import { checkReturnTo } from "../apps/platform/src/lib/wallet/return-to.ts";

const PLATFORM = "https://platform.example";
const site = { channel: "REDIRECT", verifier: { domain: "cinema.example" } } as const;
const extension = { channel: "EXTENSION", verifier: { domain: "extension.proofpass.invalid" } } as const;

test("the wallet returns only to the website named on the consent screen", () => {
  const good = "https://cinema.example/verify/callback?pp_request=a&pp_state=b";
  assert.equal(checkReturnTo(site, good, PLATFORM), good);
  for (const bad of [
    null,
    "",
    "/wallet",
    "http://cinema.example/cb",
    "https://cinema.example.evil.example/cb",
    "https://www.cinema.example/cb",
    "https://cinema.example:444/cb",
    "https://cinema.example@evil.example/cb",
    "https://user@cinema.example/cb",
    "http://localhost:3002/cb",
    "javascript:alert(1)",
    `${PLATFORM}/wallet/ext-done`,
  ])
    assert.equal(checkReturnTo(site, bad, PLATFORM), null, String(bad));
  const local = { channel: "REDIRECT", verifier: { domain: "localhost" } } as const;
  assert.equal(checkReturnTo(local, "http://localhost:3002/cb", PLATFORM), "http://localhost:3002/cb");
});

test("an extension request returns only to the wallet's own end page", () => {
  const good = `${PLATFORM}/wallet/ext-done?rid=a&state=b`;
  assert.equal(checkReturnTo(extension, good, PLATFORM), good);
  for (const bad of [
    `${PLATFORM}/wallet`,
    `${PLATFORM}/wallet/ext-done/x`,
    "https://evil.example/wallet/ext-done",
    "https://unsobered.com/",
    "https://extension.proofpass.invalid/",
  ])
    assert.equal(checkReturnTo(extension, bad, PLATFORM), null, bad);
});
