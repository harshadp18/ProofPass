/** Security headers (SPEC §4.3 rule 6). The same file in every web app. */
export const CSP_HEADER = "Content-Security-Policy";

export function contentSecurityPolicy(nonce: string, otherOrigins: string): string {
  // `next dev` runs its modules with eval; a production build does not.
  const dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self' ${otherOrigins}`.trim(),
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/**
 * A worker follows the policy of its own file. The text recognition (DV-75) compiles WebAssembly and
 * loads its parts from this origin; it can reach nothing else. The policy of the pages stays the same.
 */
export const OCR_POLICY = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'";

export function securityHeaders(production: boolean): Record<string, string> {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(self), microphone=(), geolocation=()",
    ...(production
      ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" }
      : {}),
  };
}
