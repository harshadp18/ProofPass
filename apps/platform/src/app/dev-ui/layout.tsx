import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { isMockMode } from "@/lib/env";

export default function DevUiLayout({ children }: { children: ReactNode }) {
  if (!isMockMode) notFound();
  return children;
}
