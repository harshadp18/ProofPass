"use client";

import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { PortalShell } from "./PortalShell";
import { usePortalStore } from "@/lib/portal-store";

export function VerifierNav({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const verifierEmail = usePortalStore((s) => s.verifierEmail);
  const signOutVerifier = usePortalStore((s) => s.signOutVerifier);

  const links = [
    { href: "/verify", label: "New request", active: pathname === "/verify" || pathname.startsWith("/verify/requests") },
    { href: "/verify/api-keys", label: "API keys", active: pathname.startsWith("/verify/api-keys") },
    { href: "/verify/domain", label: "Domain", active: pathname.startsWith("/verify/domain") },
    { href: "/verify/history", label: "History", active: pathname.startsWith("/verify/history") },
  ];

  return (
    <PortalShell
      wordmark="ProofPass Verify"
      wordmarkHref="/verify"
      links={links}
      userEmail={verifierEmail}
      onSignOut={() => {
        signOutVerifier();
        router.push("/verify/login");
      }}
    >
      {children}
    </PortalShell>
  );
}
