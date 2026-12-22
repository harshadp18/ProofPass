import type { Metadata, Viewport } from "next";
import { preload } from "react-dom";
import "./fonts.css";
import "./globals.css";

/** Latin subsets, needed on every page. */
const FONTS = [
  "instrument-serif-e6099e249fd938cc.woff2",
  "instrument-serif-italic-9cc5b37ab1350db7.woff2",
  "inter-586e57b3d60ee73a.woff2",
  "inter-tight-103fc5fac08dcb15.woff2",
  "jetbrains-mono-558ca1a6aa3cb55e.woff2",
];

export const metadata: Metadata = {
  title: "ProofPass — Prove a fact, not your whole document",
  description:
    "Colleges, employers and communities sign your credentials. Share only the one fact that's asked for, anchored on Base.",
};

export const viewport: Viewport = {
  themeColor: "#f6f6f4",
  width: "device-width",
  initialScale: 1,
};

// The CSP nonce is per request, so no page is prerendered.
export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  for (const file of FONTS)
    preload(`/fonts/${file}`, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <html lang="en">
      <body className="min-h-dvh bg-bg text-ink font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
