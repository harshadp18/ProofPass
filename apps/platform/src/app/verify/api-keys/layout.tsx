import type { ReactNode } from "react";
import { NotInDemo } from "@/components/NotInDemo";
import { isApiKeysEnabled } from "@/lib/features";

export default function ApiKeysLayout({ children }: { children: ReactNode }) {
  return isApiKeysEnabled() ? children : <NotInDemo />;
}
