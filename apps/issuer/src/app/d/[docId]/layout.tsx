import Link from "next/link";
import type { ReactNode } from "react";
import { Backdrop } from "@/components/IssuerPrimitives";
import { isTier2Enabled } from "@/lib/features";

/** The paper check is tier 2 and has no API yet (SPEC §10.3). */
export default function Tier2Layout({ children }: { children: ReactNode }) {
  if (isTier2Enabled()) return children;
  return (
    <div className="relative min-h-dvh flex items-center justify-center p-6 text-ink">
      <Backdrop />
      <div className="relative z-10 w-full max-w-md rounded-[16px] glass p-8 text-center">
        <p className="text-[15px] text-ink">This feature is not part of the demo yet.</p>
        <Link
          href="/"
          className="mt-4 inline-flex min-h-[44px] items-center font-semibold text-accent underline"
        >
          Back to Credentials
        </Link>
      </div>
    </div>
  );
}
