"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PortalShell } from "./PortalShell";
import { PortalState } from "./PortalState";
import { Banner } from "./ui";
import { isApiKeysEnabled, isTier2Enabled } from "@/lib/features";
import { useSession } from "@/lib/session";

export function VerifierNav({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, error, signOut } = useSession("VERIFIER");

  const links = [
    { href: "/verify", label: "New request", active: pathname === "/verify" || pathname.startsWith("/verify/requests") },
    ...(isApiKeysEnabled()
      ? [{ href: "/verify/api-keys", label: "API keys", active: pathname.startsWith("/verify/api-keys") }]
      : []),
    ...(isTier2Enabled()
      ? [
          { href: "/verify/domain", label: "Domain", active: pathname.startsWith("/verify/domain") },
          { href: "/verify/history", label: "History", active: pathname.startsWith("/verify/history") },
        ]
      : []),
  ];

  return (
    <PortalShell
      wordmark="ProofPass Verify"
      wordmarkHref="/verify"
      links={links}
      userEmail={user?.email}
      onSignOut={() => void signOut()}
    >
      {!user ? (
        <PortalState error={error} />
      ) : user.verifier?.state === "SUSPENDED" ? (
        <Banner tone="bad">Your organisation is suspended.</Banner>
      ) : (
        children
      )}
    </PortalShell>
  );
}
