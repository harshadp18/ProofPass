import { ERROR_MESSAGES, ErrorEnvelopeSchema, type ErrorCode } from "@proofpass/core/api/errors";
import type { z } from "zod";

/** `status` 0 means that no usable answer arrived. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | "NETWORK",
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  /** JSON, or a form with a file. */
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

/** Calls an API of this app (a path) or of an issuer (a URL) and checks the answer (SPEC §10.4). */
export async function apiFetch<S extends z.ZodType>(
  url: string,
  options: ApiOptions & { schema: S; allowNotModified: true },
): Promise<z.output<S> | null>;
export async function apiFetch<S extends z.ZodType>(
  url: string,
  options: ApiOptions & { schema: S },
): Promise<z.output<S>>;
export async function apiFetch(url: string, options?: ApiOptions): Promise<void>;
export async function apiFetch(
  url: string,
  options: ApiOptions & { schema?: z.ZodType; allowNotModified?: true } = {},
) {
  const { method = "GET", body, headers, schema, signal, allowNotModified } = options;
  const isForm = body instanceof FormData;
  let status = 0;
  let json: unknown;
  try {
    const res = await fetch(url, {
      method,
      headers: { ...(body === undefined || isForm ? {} : { "content-type": "application/json" }), ...headers },
      body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal,
    });
    status = res.status;
    // The answer to `If-None-Match`: null for the caller.
    if (status === 304 && allowNotModified) return null;
    if (res.ok && !schema) return undefined;
    json = await res.json();
  } catch {
    if (status < 400)
      throw new ApiError(0, "NETWORK", "Could not reach the server. Check your connection and try again.");
  }
  if (status >= 400) {
    const envelope = ErrorEnvelopeSchema.safeParse(json);
    const { code, message } = envelope.success
      ? envelope.data.error
      : { code: "INTERNAL" as const, message: ERROR_MESSAGES.INTERNAL };
    throw new ApiError(status, code, message);
  }
  const parsed = schema!.safeParse(json);
  if (!parsed.success) throw new ApiError(status, "INTERNAL", ERROR_MESSAGES.INTERNAL);
  return parsed.data;
}

export const messageOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : ERROR_MESSAGES.INTERNAL;
