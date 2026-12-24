"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { PortalShell } from "./PortalShell";
import { PortalState } from "./PortalState";
import { Banner } from "./ui";
import { isTier2Enabled } from "@/lib/features";
import { messageOf } from "@/lib/api-client";
import { useSession } from "@/lib/session";

export function VerifierNav({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, error, signOut, signOutError } = useSession("VERIFIER");
  const onDomainPage = pathname.startsWith("/verify/domain");
  // A new organisation has only its domain page until an admin approves it.
  const pending = user?.verifier?.state.startsWith("PENDING_") ?? false;
  const elsewhere = pending && !onDomainPage;
  useEffect(() => {
    if (elsewhere) router.replace("/verify/domain");
  }, [elsewhere, router]);

  const domainLink = { href: "/verify/domain", label: "Domain", active: onDomainPage };
  const links = pending
    ? [domainLink]
    : [
        { href: "/verify", label: "New request", active: pathname === "/verify" || pathname.startsWith("/verify/requests") },
        { href: "/verify/api-keys", label: "API keys", active: pathname.startsWith("/verify/api-keys") },
        ...(isTier2Enabled()
          ? [
              domainLink,
              { href: "/verify/history", label: "History", active: pathname.startsWith("/verify/history") },
            ]
          : []),
      ];

  return (
    <PortalShell
      wordmark="ProofPass Verify"
      links={links}
      userEmail={user?.email}
      onSignOut={() => void signOut()}
    >
      {signOutError !== null && (
        <Banner tone="bad" className="mb-6">{messageOf(signOutError)}</Banner>
      )}
      {!user || elsewhere ? (
        <PortalState error={error} />
      ) : user.verifier?.state === "SUSPENDED" ? (
        <Banner tone="bad">Your organisation is suspended.</Banner>
      ) : (
        children
      )}
    </PortalShell>
  );
}
