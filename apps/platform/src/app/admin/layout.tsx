import type { ReactNode } from "react";
import { PortalProviders } from "@/lib/portal-query";

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <PortalProviders>{children}</PortalProviders>;
}
