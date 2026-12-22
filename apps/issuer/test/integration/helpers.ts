import { randomB64u43 } from "@proofpass/core";
import { closeDb, db } from "@/db/client";
import { rateLimits } from "@/db/schema";
import { seed } from "@/db/seed";
import { createInitialKey } from "@/server/keys";

export const ISSUER = "http://localhost:3001";
export const PLATFORM = "http://localhost:3000";
export const ADMIN_EMAIL = "college-admin@demo.proofpass";
export const adminPassword = () => process.env.TEST_ADMIN_PASSWORD!;

/** Of the wallet accounts of the demo students. */
export const STUDENT_PASSWORD = randomB64u43();

export async function prepare(): Promise<void> {
  // Another file may have locked the account.
  await db().delete(rateLimits);
  await createInitialKey();
  await seed(adminPassword(), STUDENT_PASSWORD);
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
  const { method = opts.body === undefined ? "GET" : "POST", origin = ISSUER } = opts;
  const headers = new Headers(opts.headers);
  if (origin !== null) headers.set("origin", origin);
  if (opts.cookie) headers.set("cookie", opts.cookie);
  // `fetch` sets the content type of a form, with its boundary.
  const isForm = opts.body instanceof FormData;
  if (opts.body !== undefined && !isForm && !headers.has("content-type"))
    headers.set("content-type", "application/json");
  const req = new Request(new URL(path, ISSUER), {
    method,
    headers,
    body: isForm
      ? (opts.body as FormData)
      : opts.body === undefined
        ? undefined
        : JSON.stringify(opts.body),
  });
  return handler(req, { params: Promise.resolve(opts.params ?? ({} as P)) });
}

export const errorCode = async (res: Response): Promise<string | undefined> =>
  ((await res.json()) as { error?: { code?: string } }).error?.code;

export const cookieFrom = (res: Response): string => res.headers.get("set-cookie")!.split(";")[0]!;
