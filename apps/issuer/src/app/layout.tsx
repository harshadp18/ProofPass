import type { Metadata } from "next";
import { preload } from "react-dom";
import { env } from "@/env";
import { IssuerProviders } from "@/lib/issuer-context";
import "./fonts.css";
import "./globals.css";

// One build serves every issuer kind, and the CSP nonce needs a fresh render.
export const dynamic = "force-dynamic";

/** Latin subsets, needed on every page. */
const FONTS = [
  "inter-586e57b3d60ee73a.woff2",
  "inter-tight-103fc5fac08dcb15.woff2",
  "jetbrains-mono-558ca1a6aa3cb55e.woff2",
];

export const metadata: Metadata = {
  title: "ProofPass Issuer Portal",
  description: "Issue, manage, and verify credentials across colleges, employers, and communities.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const { ISSUER_KIND, ISSUER_DISPLAY_NAME, ISSUER_ORIGIN, PLATFORM_ORIGIN } = env();
  for (const file of FONTS)
    preload(`/fonts/${file}`, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <html lang="en">
      <body className="min-h-dvh bg-bg text-ink font-sans antialiased">
        <IssuerProviders
          issuer={{
            kind: ISSUER_KIND,
            displayName: ISSUER_DISPLAY_NAME,
            origin: ISSUER_ORIGIN,
            platformOrigin: PLATFORM_ORIGIN,
          }}
        >
          {children}
        </IssuerProviders>
      </body>
    </html>
  );
}
