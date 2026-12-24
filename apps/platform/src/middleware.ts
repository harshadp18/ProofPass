import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy, CSP_HEADER, OCR_POLICY, securityHeaders } from "@/server/csp";

// `proxy.ts` of the spec: Next 15 calls it middleware (DV-01). It never reads the request body.
export function middleware(request: NextRequest) {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const csp = contentSecurityPolicy(nonce, process.env.ISSUER_ORIGINS ?? "");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set(CSP_HEADER, csp);
  const response = NextResponse.next({ request: { headers } });
  const isOcr = request.nextUrl.pathname.startsWith("/ocr/");
  response.headers.set(CSP_HEADER, isOcr ? OCR_POLICY : csp);
  for (const [k, v] of Object.entries(securityHeaders(process.env.NODE_ENV === "production"))) {
    response.headers.set(k, v);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
