import Link from "next/link";
import type { ReactNode } from "react";
import { Backdrop } from "./Backdrop";
import { BrandMark } from "./ui/icons";

/** Backdrop and brand bar of the log-in pages. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh flex flex-col text-ink">
      <Backdrop variant="ambient" position="fixed" />
      <header className="relative z-20 mx-auto flex h-[76px] w-full max-w-[1440px] items-center justify-between px-5 md:px-10">
        <Link href="/" className="inline-flex min-h-[44px] items-center gap-2 text-[13px] font-bold uppercase tracking-[0.12em] text-ink">
          <BrandMark size={19} />
          <span>ProofPass</span>
        </Link>
        <Link href="/" className="inline-flex min-h-[44px] items-center gap-1 text-[13.5px] font-medium text-ink hover:text-accent">
          <span aria-hidden="true">&lsaquo;</span>
          <span>Back to home</span>
        </Link>
      </header>
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-16 pt-4">
        {children}
      </main>
    </div>
  );
}
