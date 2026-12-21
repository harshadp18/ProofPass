"use client";

import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { PortalShell } from "./PortalShell";
import { usePortalStore } from "@/lib/portal-store";

export function AdminNav({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const adminEmail = usePortalStore((s) => s.adminEmail);
  const signOutAdmin = usePortalStore((s) => s.signOutAdmin);

  const links = [
    { href: "/admin", label: "Approvals", active: pathname === "/admin" },
    { href: "/admin/issuers/new", label: "Register issuer", active: pathname.startsWith("/admin/issuers") },
  ];

  return (
    <PortalShell
      wordmark="ProofPass Admin"
      wordmarkHref="/admin"
      links={links}
      userEmail={adminEmail}
      onSignOut={() => {
        signOutAdmin();
        router.push("/admin/login");
      }}
    >
      {children}
    </PortalShell>
  );
}
