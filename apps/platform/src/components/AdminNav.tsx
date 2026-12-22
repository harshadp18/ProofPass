"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PortalShell } from "./PortalShell";
import { PortalState } from "./PortalState";
import { useSession } from "@/lib/session";

export function AdminNav({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, signedOut, error, signOut } = useSession("ADMIN");

  const links = [
    { href: "/admin", label: "Approvals", active: pathname === "/admin" },
    { href: "/admin/issuers/new", label: "Register issuer", active: pathname.startsWith("/admin/issuers") },
  ];

  return (
    <PortalShell
      wordmark="ProofPass Admin"
      wordmarkHref={signedOut ? "/" : "/admin"}
      links={links}
      userEmail={user?.email}
      onSignOut={() => void signOut()}
    >
      {user ? children : <PortalState error={error} />}
    </PortalShell>
  );
}
