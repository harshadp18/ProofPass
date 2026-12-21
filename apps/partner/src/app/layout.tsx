import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Demo Cinema — Midnight Signal",
  description: "Fictional third-party cinema booking website proving live 18+ verification with ProofPass.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-white text-zinc-900 antialiased">
        {children}
      </body>
    </html>
  );
}
