/**
 * Strictly validates ?next= redirect targets to prevent open redirects and ensure
 * sensitive fragments (#o=...) are never passed through query strings.
 */
export function safeNextPath(raw: string | null | undefined, fallback = "/wallet"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//")) return fallback;
  if (trimmed.includes("://")) return fallback;
  if (trimmed.includes("#o=") || trimmed.includes("%23o%3D")) return fallback;
  if (trimmed.includes("\\")) return fallback;

  // Strip any stray fragment so secrets cannot ride in redirects
  const hashIndex = trimmed.indexOf("#");
  const clean = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
  if (!clean.startsWith("/")) return fallback;
  return clean;
}
