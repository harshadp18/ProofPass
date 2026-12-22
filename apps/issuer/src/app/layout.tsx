import type { Metadata } from "next";
import { Inter, Inter_Tight, JetBrains_Mono } from "next/font/google";
import { env } from "@/env";
import { IssuerProviders } from "@/lib/issuer-context";
import "./globals.css";

// One build serves every issuer kind, and the CSP nonce needs a fresh render.
export const dynamic = "force-dynamic";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});
const interTight = Inter_Tight({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-inter-tight",
  display: "swap",
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ProofPass Issuer Portal",
  description: "Issue, manage, and verify credentials across colleges, employers, and communities.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const { ISSUER_KIND, ISSUER_DISPLAY_NAME, ISSUER_ORIGIN } = env();
  return (
    <html
      lang="en"
      className={`${inter.variable} ${interTight.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-dvh bg-bg text-ink font-sans antialiased">
        <IssuerProviders
          issuer={{ kind: ISSUER_KIND, displayName: ISSUER_DISPLAY_NAME, origin: ISSUER_ORIGIN }}
        >
          {children}
        </IssuerProviders>
      </body>
    </html>
  );
}
