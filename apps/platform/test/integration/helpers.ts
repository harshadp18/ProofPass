import { randomB64u43 } from "@proofpass/core";
import { POST as loginRoute } from "@/app/api/v1/auth/login/route";
import { closeDb, db } from "@/db/client";
import { rateLimits } from "@/db/schema";
import { seed } from "@/db/seed";

export const PLATFORM = "http://localhost:3000";
export const ADMIN_EMAIL = "admin@demo.proofpass";
export const VERIFIER_EMAIL = "recruiter@demo.proofpass";
export const adminPassword = () => process.env.TEST_ADMIN_PASSWORD!;
export const verifierPassword = () => process.env.TEST_VERIFIER_PASSWORD!;
/** Key of the seeded "Demo Cinema", whose domain is `localhost`. */
export const PARTNER_KEY = `pp_sk_${randomB64u43()}`;

/** Of the wallet accounts of the demo students. */
export const STUDENT_PASSWORD = randomB64u43();

export async function prepare(): Promise<void> {
  // Another file may have locked the account.
  await db().delete(rateLimits);
  await seed({
    adminPassword: adminPassword(),
    verifierPassword: verifierPassword(),
    partnerDomain: "localhost",
    partnerApiKey: PARTNER_KEY,
    studentPassword: STUDENT_PASSWORD,
  });
}
export { closeDb };

type Handler<P> = (req: Request, ctx: { params: Promise<P> }) => Promise<Response>;

export interface CallOptions<P> {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  params?: P;
  /** `null` sends no Origin header. */
  origin?: string | null;
  cookie?: string;
}

/** Calls a route handler as an HTTP request would. */
export function call<P>(handler: Handler<P>, path: string, opts: CallOptions<P> = {}) {
  const { method = opts.body === undefined ? "GET" : "POST", origin = PLATFORM } = opts;
  const headers = new Headers(opts.headers);
  if (origin !== null) headers.set("origin", origin);
  if (opts.cookie) headers.set("cookie", opts.cookie);
  if (opts.body !== undefined && !headers.has("content-type"))
    headers.set("content-type", "application/json");
  const req = new Request(new URL(path, PLATFORM), {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return handler(req, { params: Promise.resolve(opts.params ?? ({} as P)) });
}

export const errorCode = async (res: Response): Promise<string | undefined> =>
  ((await res.json()) as { error?: { code?: string } }).error?.code;

export const cookieFrom = (res: Response): string => res.headers.get("set-cookie")!.split(";")[0]!;

export async function signIn(email: string, password: string): Promise<string> {
  const res = await call(loginRoute, "/api/v1/auth/login", { body: { email, password } });
  if (res.status !== 204) throw new Error(`login: ${res.status}`);
  return cookieFrom(res);
}
