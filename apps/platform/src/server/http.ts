/** Route wrapper: error envelope, Origin rule, body limit, no-store (SPEC §4.2, §4.3). */
import { ChainError } from "@proofpass/chain";
import { ERROR_HTTP_STATUS, ERROR_MESSAGES, type ErrorCode } from "@proofpass/core/api/errors";
import type { z } from "zod";
import { env } from "@/env";
import { errorFields, log } from "./log";

export const MAX_JSON_BYTES = 64 * 1024;

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string = ERROR_MESSAGES[code],
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface RouteContext<P> {
  req: Request;
  url: URL;
  params: P;
}

export interface RouteOptions {
  /**
   * `own`: state-changing requests need `Origin` equal to this app. `none`: no Origin rule.
   * `own-or-key`: as `own`, but a call with an API key comes from a server and has no Origin; the
   * handler must then accept only the key. `extension`: only the ProofPass extension.
   * The platform never sends CORS headers (§4.3 rule 4).
   */
  origin: "own" | "own-or-key" | "extension" | "none";
}

/** The value after `Bearer`, or null when the call uses no key. Never log it. */
export const bearerKey = (req: Request): string | null =>
  /^Bearer (.*)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? null;

function checkOrigin(req: Request, mode: RouteOptions["origin"]): void {
  if (mode === "extension") {
    const id = env().EXTENSION_ID;
    if (id && req.headers.get("origin") === `chrome-extension://${id}`) return;
    throw new ApiError("ORIGIN_NOT_ALLOWED");
  }
  if (mode === "none" || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  if (mode === "own-or-key" && bearerKey(req) !== null) return;
  if (req.headers.get("origin") !== env().PLATFORM_ORIGIN) throw new ApiError("ORIGIN_NOT_ALLOWED");
}

export function errorResponse(e: unknown, req: Request): Response {
  let err: ApiError;
  if (e instanceof ApiError) err = e;
  else if (e instanceof ChainError) err = new ApiError(e.code);
  else {
    log.error("unhandled_error", {
      method: req.method,
      path: new URL(req.url).pathname,
      ...errorFields(e),
    });
    err = new ApiError("INTERNAL");
  }
  const res = Response.json(
    { error: { code: err.code, message: err.message } },
    { status: ERROR_HTTP_STATUS[err.code] },
  );
  if (err.retryAfterSeconds) res.headers.set("Retry-After", String(err.retryAfterSeconds));
  return res;
}

/** Wraps a route handler. Responses are `no-store` unless the handler sets `Cache-Control`. */
export function route<P = Record<string, never>>(
  opts: RouteOptions,
  handler: (ctx: RouteContext<P>) => Promise<Response>,
) {
  return async (req: Request, ctx: { params: Promise<P> }): Promise<Response> => {
    let res: Response;
    try {
      checkOrigin(req, opts.origin);
      res = await handler({ req, url: new URL(req.url), params: await ctx.params });
    } catch (e) {
      res = errorResponse(e, req);
    }
    if (!res.headers.has("Cache-Control")) res.headers.set("Cache-Control", "no-store");
    return res;
  };
}

export const noContent = (headers?: HeadersInit) => new Response(null, { status: 204, headers });

/** Reads at most `limit` bytes and counts the stream; a missing or false content-length does not help. */
export async function readBody(req: Request, limit = MAX_JSON_BYTES): Promise<Uint8Array> {
  if (Number(req.headers.get("content-length") ?? 0) > limit) throw new ApiError("PAYLOAD_TOO_LARGE");
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new ApiError("PAYLOAD_TOO_LARGE");
    }
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

export async function readJson<T extends z.ZodType>(
  req: Request,
  schema: T,
  limit = MAX_JSON_BYTES,
): Promise<z.output<T>> {
  const type = (req.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") throw new ApiError("UNSUPPORTED_MEDIA_TYPE");
  const bytes = await readBody(req, limit);
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new ApiError("VALIDATION_FAILED");
  }
  return parse(schema, value);
}

/** Never echoes the invalid value back. */
export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const r = schema.safeParse(value);
  if (!r.success) {
    const field = r.error.issues[0]?.path.join(".");
    throw new ApiError("VALIDATION_FAILED", field ? `Invalid value: ${field}` : undefined);
  }
  return r.data;
}

export const parseQuery = <T extends z.ZodType>(schema: T, url: URL): z.output<T> =>
  parse(schema, Object.fromEntries(url.searchParams));

/** A malformed id in the path is an unknown id. */
export function pathId(schema: z.ZodType<string>, value: string): string {
  if (!schema.safeParse(value).success) throw new ApiError("NOT_FOUND");
  return value;
}
