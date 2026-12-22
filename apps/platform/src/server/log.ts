/** One JSON line per event on stdout (SPEC §4.4). Sensitive fields are removed by key. */
const SENSITIVE =
  /(key|jwk|mail|secret|passphrase|password|nonce|state|code|token|credential|presentation|receipt|jwt|cookie|authorization|qr|pdf|file|body|proof|claim|name|dob|birth|gender|address)/i;

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, SENSITIVE.test(k) ? "[redacted]" : redact(v)]),
  );
}

function write(level: "info" | "warn" | "error", event: string, fields: Record<string, unknown>) {
  const safe = redact(fields) as Record<string, unknown>;
  process.stdout.write(
    `${JSON.stringify({ ...safe, at: new Date().toISOString(), level, event })}\n`,
  );
}

export const log = {
  info: (event: string, fields: Record<string, unknown> = {}) => write("info", event, fields),
  warn: (event: string, fields: Record<string, unknown> = {}) => write("warn", event, fields),
  error: (event: string, fields: Record<string, unknown> = {}) => write("error", event, fields),
};

/** Error details that are safe to log. Messages are left out: a database error message holds the query parameters. */
export function errorFields(e: unknown): Record<string, unknown> {
  if (!(e instanceof Error)) return { type: typeof e };
  const cause = e.cause as { code?: unknown } | undefined;
  const code = (e as { code?: unknown }).code ?? cause?.code;
  return {
    type: e.constructor.name,
    reason: typeof code === "string" ? code : undefined,
    at_: (e.stack ?? "").split("\n").filter((l) => /^\s+at /.test(l)).slice(0, 4).map((l) => l.trim()),
  };
}
