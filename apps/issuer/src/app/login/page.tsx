"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Backdrop, BrandMark, UserIcon } from "@/components/IssuerPrimitives";
import { ErrorNotice } from "@/components/PortalState";
import { isTier2Enabled } from "@/lib/features";
import { useIssuer } from "@/lib/issuer-context";
import { useSignIn } from "@/lib/session";

export default function IssuerLoginPage() {
  const router = useRouter();
  const { kind, displayName, origin, platformOrigin } = useIssuer();
  const signIn = useSignIn();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await signIn(email, password);
      router.replace("/");
    } catch (e) {
      setError(e);
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-dvh flex flex-col text-ink">
      <Backdrop />

      <header className="relative z-20 mx-auto flex h-[76px] w-full max-w-[1440px] items-center justify-between px-5 md:px-10">
        {/* Signed out, "/" only leads back here, so the brand opens the main platform. */}
        <a href={platformOrigin} className="inline-flex min-h-[44px] items-center gap-2 text-[13px] font-bold uppercase tracking-[0.12em] text-ink">
          <BrandMark size={19} />
          <span>ProofPass Issuer</span>
        </a>
        {isTier2Enabled() && (
          <Link href="/d/doc-dce-deg-2026" className="inline-flex min-h-[44px] items-center text-[13.5px] font-medium text-ink hover:text-accent">
            Public paper check →
          </Link>
        )}
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-16 pt-4">
        <div className="w-full max-w-[440px] rounded-[16px] glass p-6 md:p-7">
          <div className="flex items-center gap-2">
            <UserIcon size={15} />
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
              {kind} · {new URL(origin).host}
            </p>
          </div>
          <h1 className="mt-2 font-display text-[28px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
            {displayName}
          </h1>
          <p className="mt-1 text-[14px] text-muted">
            Sign in to issue, monitor, suspend, or revoke credentials anchored on Base Sepolia.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
              Email
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="min-h-[44px] rounded-[8px] border border-line/20 bg-card px-3.5 text-[15px] text-ink"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="min-h-[44px] rounded-[8px] border border-line/20 bg-card px-3.5 text-[15px] text-ink"
              />
            </label>
            {error !== null && <ErrorNotice error={error} />}
            <button
              type="submit"
              disabled={loading}
              className="mt-1 disabled:cursor-not-allowed disabled:opacity-45 min-h-[48px] w-full cursor-pointer rounded-[8px] bg-ink text-[15px] font-semibold text-white transition-all hover:bg-ink/88 active:scale-[0.98]"
            >
              {loading ? "Signing in…" : "Sign in"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
