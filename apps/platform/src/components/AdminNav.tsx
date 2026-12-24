"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PortalShell } from "./PortalShell";
import { PortalState } from "./PortalState";
import { Banner } from "./ui";
import { messageOf } from "@/lib/api-client";
import { useSession } from "@/lib/session";

export function AdminNav({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, error, signOut, signOutError } = useSession("ADMIN");

  const links = [
    { href: "/admin", label: "Approvals", active: pathname === "/admin" },
    { href: "/admin/issuers/new", label: "Register issuer", active: pathname.startsWith("/admin/issuers") },
  ];

  return (
    <PortalShell
      wordmark="ProofPass Admin"
      links={links}
      userEmail={user?.email}
      onSignOut={() => void signOut()}
    >
      {signOutError !== null && (
        <Banner tone="bad" className="mb-6">{messageOf(signOutError)}</Banner>
      )}
      {user ? children : <PortalState error={error} />}
    </PortalShell>
  );
}
