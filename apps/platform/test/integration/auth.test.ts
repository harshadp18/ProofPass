import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as me } from "@/app/api/v1/auth/me/route";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as logout } from "@/app/api/v1/auth/logout/route";
import { ADMIN_EMAIL, adminPassword, call, closeDb, cookieFrom, prepare } from "./helpers";

beforeAll(prepare);
afterAll(closeDb);

const signIn = (email: string, password: string, origin?: string | null) =>
  call(login, "/api/v1/auth/login", { body: { email, password }, origin });

describe("login (same rules as TI-01)", () => {
  it("signs in, reads the session and signs out", async () => {
    const res = await signIn(ADMIN_EMAIL, adminPassword());
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax; Path=\/; Max-Age=43200$/);
    const cookie = cookieFrom(res);
    const body = (await (await call(me, "/api/v1/auth/me", { cookie })).json()) as { email: string };
    expect(body.email).toBe(ADMIN_EMAIL);
    const out = await call(logout, "/api/v1/auth/logout", { method: "POST", cookie });
    expect(out.status).toBe(204);
    expect((await call(me, "/api/v1/auth/me", { cookie })).status).toBe(401);
  });

  it("refuses a missing or foreign Origin", async () => {
    for (const origin of [null, "https://evil.example"])
      expect((await signIn(ADMIN_EMAIL, adminPassword(), origin)).status).toBe(403);
  });

  it("answers the same for a wrong password and an unknown email; the 11th attempt gets 429", async () => {
    const unknown = await signIn("nobody@demo.proofpass", "wrong-password-1");
    const bodies = [await unknown.text()];
    expect(unknown.status).toBe(401);
    for (let i = 0; i < 10; i++) {
      const res = await signIn(ADMIN_EMAIL, "wrong-password-1");
      expect(res.status).toBe(401);
      bodies.push(await res.text());
    }
    expect(new Set(bodies).size).toBe(1);
    const locked = await signIn(ADMIN_EMAIL, adminPassword());
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
