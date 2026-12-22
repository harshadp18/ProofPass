import type { ReactNode } from "react";
import { NotInDemo } from "@/components/NotInDemo";
import { isTier2Enabled } from "@/lib/features";

export default function Tier2Layout({ children }: { children: ReactNode }) {
  return isTier2Enabled() ? children : <NotInDemo />;
}
