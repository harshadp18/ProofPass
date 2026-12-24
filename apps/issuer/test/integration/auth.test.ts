import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as me } from "@/app/api/v1/auth/me/route";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as signup } from "@/app/api/v1/auth/signup/route";
import { POST as logout } from "@/app/api/v1/auth/logout/route";
import { resetEnv } from "@/env";
import { clearRateLimits } from "./flows";
import { ADMIN_EMAIL, adminPassword, call, closeDb, cookieFrom, errorCode, prepare } from "./helpers";

beforeAll(prepare);
afterAll(closeDb);

const signIn = (email: string, password: string, origin?: string | null) =>
  call(login, "/api/v1/auth/login", { body: { email, password }, origin });

describe("TI-01 login", () => {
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

describe("TI-31 sign-up with the access code (DV-63)", () => {
  const accessCode = () => process.env.ISSUER_SIGNUP_SECRET!;
  const password = "a long and unusual phrase";
  const register = (body: object) =>
    call(signup, "/api/v1/auth/signup", { body: { password, accessCode: accessCode(), ...body } });
  const newEmail = () => `admin-${crypto.randomUUID()}@demo.proofpass`;
  beforeEach(clearRateLimits);

  it("creates an account that is signed in and can sign in again", async () => {
    const email = newEmail();
    const res = await register({ email: email.toUpperCase() });
    expect(res.status).toBe(204);
    const cookie = cookieFrom(res);
    expect(await (await call(me, "/api/v1/auth/me", { cookie })).json()).toEqual({ email });
    expect((await signIn(email, password)).status).toBe(204);
    expect(await errorCode(await register({ email }))).toBe("ALREADY_EXISTS");
  });
  it("a wrong code says nothing about accounts and creates none", async () => {
    const email = newEmail();
    const answers = [];
    for (const e of [email, ADMIN_EMAIL]) {
      const res = await register({ email: e, accessCode: `${accessCode()}x` });
      expect(res.headers.get("set-cookie")).toBeNull();
      answers.push([res.status, await res.text()]);
    }
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0]![0]).toBe(403);
    expect((await signIn(email, password)).status).toBe(401);
  });
  it("refuses a weak password, a foreign origin and the sixth attempt in an hour", async () => {
    expect((await register({ email: newEmail(), password: "short" })).status).toBe(400);
    expect((await register({ email: newEmail(), password: "password1234" })).status).toBe(400);
    const foreign = await call(signup, "/x", { body: {}, origin: "https://evil.example" });
    expect(foreign.status).toBe(403);
    await clearRateLimits();
    for (let i = 0; i < 5; i++)
      expect((await register({ email: newEmail(), accessCode: "wrong" })).status).toBe(403);
    expect((await register({ email: newEmail() })).status).toBe(429);
  });
  it("is closed without a code in the environment", async () => {
    const code = accessCode();
    process.env.ISSUER_SIGNUP_SECRET = "";
    resetEnv();
    try {
      expect((await register({ email: newEmail(), accessCode: "" })).status).toBe(400);
      expect((await register({ email: newEmail(), accessCode: "anything" })).status).toBe(403);
    } finally {
      process.env.ISSUER_SIGNUP_SECRET = code;
      resetEnv();
    }
  });
});

describe("DV-63 origins of a deployment", () => {
  it("does not start on Vercel with a local address", async () => {
    const { env } = await import("@/env");
    process.env.VERCEL_ENV = "production";
    resetEnv();
    try {
      expect(() => env()).toThrow(/PLATFORM_ORIGIN: must be a public https origin/);
    } finally {
      delete process.env.VERCEL_ENV;
      resetEnv();
    }
  });
});
