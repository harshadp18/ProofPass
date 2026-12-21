export type ParsedProofPassLink =
  | { kind: "request"; requestId: string; path: string }
  | { kind: "offer"; offerId: string; code?: string; issuerOrigin?: string; path: string }
  | { kind: "direct-offer"; issuerOrigin: string; directId: string; path: string }
  | { kind: "paper"; issuerOrigin?: string; docId: string; path: string }
  | { kind: "foreign"; raw: string };

const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function isAllowedProofPassOrigin(url: URL, currentOrigin?: string): boolean {
  const host = url.hostname.toLowerCase();
  if (ALLOWED_LOCAL_HOSTS.has(host)) return true;
  if (host === "proofpass-platform.example" || host === "proofpass-platform.vercel.app") return true;
  if (host.endsWith(".example") || host.endsWith(".proofpass.example")) return true;
  if (currentOrigin) {
    try {
      if (url.origin === new URL(currentOrigin).origin) return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Parses QR / pasted links strictly client-side. Rejects non-ProofPass URLs.
 */
export function parseProofPassLink(rawInput: string, currentOrigin?: string): ParsedProofPassLink {
  const raw = rawInput.trim();
  if (!raw) return { kind: "foreign", raw };

  let url: URL;
  try {
    url = raw.startsWith("/") ? new URL(raw, currentOrigin ?? "http://localhost:3000") : new URL(raw);
  } catch {
    return { kind: "foreign", raw };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { kind: "foreign", raw };
  }

  if (!raw.startsWith("/") && !isAllowedProofPassOrigin(url, currentOrigin)) {
    return { kind: "foreign", raw };
  }

  const pathname = url.pathname;

  // Verifier request: /wallet/r/<id>
  const reqMatch = pathname.match(/^\/wallet\/r\/([A-Za-z0-9_-]{4,80})$/);
  if (reqMatch && reqMatch[1]) {
    const mockParam = url.searchParams.get("mock");
    const suffix = mockParam ? `?mock=${encodeURIComponent(mockParam)}` : "";
    return {
      kind: "request",
      requestId: reqMatch[1],
      path: `/wallet/r/${encodeURIComponent(reqMatch[1])}${suffix}`,
    };
  }

  // Paper public check URL: /d/<docId>
  const paperMatch = pathname.match(/^\/d\/([A-Za-z0-9_-]{3,80})$/);
  if (paperMatch && paperMatch[1]) {
    const docId = paperMatch[1];
    return {
      kind: "paper",
      issuerOrigin: url.origin,
      docId,
      path: `/wallet/paper?iss=${encodeURIComponent(url.origin)}&doc=${encodeURIComponent(docId)}`,
    };
  }

  // Wallet paper claim URL: /wallet/paper?iss=...&doc=...
  if (pathname === "/wallet/paper") {
    const docId = url.searchParams.get("doc");
    const iss = url.searchParams.get("iss") ?? undefined;
    if (docId) {
      const qs = new URLSearchParams({ doc: docId });
      if (iss) qs.set("iss", iss);
      return {
        kind: "paper",
        issuerOrigin: iss,
        docId,
        path: `/wallet/paper?${qs.toString()}`,
      };
    }
  }

  // Wallet offer URL (digital fragment or direct query)
  if (pathname === "/wallet/offer") {
    const direct = url.searchParams.get("direct");
    const iss = url.searchParams.get("iss");
    if (direct && iss) {
      const mockParam = url.searchParams.get("mock");
      const qs = new URLSearchParams({ iss, direct });
      if (mockParam) qs.set("mock", mockParam);
      return {
        kind: "direct-offer",
        issuerOrigin: iss,
        directId: direct,
        path: `/wallet/offer?${qs.toString()}`,
      };
    }

    const hash = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
    const hashParams = new URLSearchParams(hash);
    const offerId = hashParams.get("o") ?? url.searchParams.get("o");
    const code = hashParams.get("c") ?? undefined;
    const mockParam = url.searchParams.get("mock");
    if (offerId) {
      const suffix = mockParam ? `?mock=${encodeURIComponent(mockParam)}` : "";
      const hashPart = `#o=${encodeURIComponent(offerId)}${code ? `&c=${encodeURIComponent(code)}` : ""}`;
      return {
        kind: "offer",
        offerId,
        code,
        issuerOrigin: iss ?? undefined,
        path: `/wallet/offer${suffix}${hashPart}`,
      };
    }
  }

  return { kind: "foreign", raw };
}

export function extractOfferFromHash(hashString: string): {
  offerId: string;
  code?: string;
  issuerOrigin?: string;
} | null {
  const clean = hashString.startsWith("#") ? hashString.slice(1) : hashString;
  if (!clean) return null;
  const params = new URLSearchParams(clean);
  const offerId = params.get("o");
  if (!offerId) return null;
  return {
    offerId,
    code: params.get("c") ?? undefined,
    issuerOrigin: params.get("iss") ?? undefined,
  };
}
