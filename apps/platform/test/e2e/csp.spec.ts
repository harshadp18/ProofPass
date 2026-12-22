/** Content security policy (SPEC §4.3 rule 6, S-18). */
import { expect, test } from "@playwright/test";
import { BRIDGE, ISSUER, PARTNER, PLATFORM } from "./env";

test("TE-16 the browser blocks every script without the nonce", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => void (m.type() === "error" && errors.push(m.text())));
  await page.goto("/qa-csp");
  await expect(page.locator("body")).toHaveAttribute("data-allowed", "ran");
  for (const name of ["inline", "wrong", "handler"])
    await expect(page.locator("body")).not.toHaveAttribute(`data-${name}`, /.*/);
  expect(errors.filter((e) => /Content Security Policy/.test(e))).toHaveLength(3);
});

test("every app sends the enforcing policy, with a new nonce for each response", async ({ request }) => {
  for (const [origin, path] of [
    [PLATFORM, "/"],
    [ISSUER, "/login"],
    [BRIDGE, "/login"],
    [PARTNER, "/"],
  ] as const) {
    const policies = [await request.get(origin + path), await request.get(origin + path)].map((r) => {
      const headers = r.headers();
      expect(headers["content-security-policy-report-only"]).toBeUndefined();
      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["referrer-policy"]).toBe("no-referrer");
      return headers["content-security-policy"]!;
    });
    for (const part of ["object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "'strict-dynamic'"])
      expect(policies[0]).toContain(part);
    const nonces = policies.map((p) => /'nonce-([\w+/=]{24})'/.exec(p)?.[1]);
    expect(nonces[0]).toBeTruthy();
    expect(nonces[0]).not.toBe(nonces[1]);
  }
});
