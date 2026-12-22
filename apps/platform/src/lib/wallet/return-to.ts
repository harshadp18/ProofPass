import type { WalletRequestResponse } from "@proofpass/core/api/platform";

/**
 * Where the wallet may go after an answer (SPEC §9.28 rule 3): only its own end page, or the website
 * that the consent screen named. Null means "stay here".
 */
export function checkReturnTo(
  { channel, verifier: { domain } }: Pick<WalletRequestResponse, "channel"> & {
    verifier: { domain: string };
  },
  value: string | null,
  platformOrigin: string,
): string | null {
  let url: URL;
  try {
    url = new URL(value ?? "");
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (channel === "EXTENSION")
    return url.origin === platformOrigin && url.pathname === "/wallet/ext-done" ? url.href : null;
  // The local demo: the platform verifies `localhost` only in development.
  const local = url.protocol === "http:" && url.hostname === "localhost" && domain === "localhost";
  return local || (url.protocol === "https:" && url.host === domain) ? url.href : null;
}
