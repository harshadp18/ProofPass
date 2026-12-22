"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { Banner, Button, Card, Field } from "@/components/ui";
import { BrandMark, UserIcon } from "@/components/ui/icons";
import { isTier2Enabled } from "@/lib/features";
import { messageOf } from "@/lib/api-client";
import { safeNextPath } from "@/lib/safe-next";
import { cn } from "@/lib/cn";
import { useSignIn } from "@/lib/session";

function VerifierLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const signIn = useSignIn("VERIFIER");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await signIn(email, password);
      router.replace(safeNextPath(searchParams.get("next"), "/verify"));
    } catch (e) {
      setError(messageOf(e));
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-dvh flex flex-col text-ink">
      <Backdrop variant="ambient" position="fixed" />

      <header className="relative z-20 mx-auto flex h-[76px] w-full max-w-[1440px] items-center justify-between px-5 md:px-10">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-2 text-[13px] font-bold uppercase tracking-[0.12em] text-ink"
        >
          <BrandMark size={19} />
          <span>ProofPass</span>
        </Link>
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1 text-[13.5px] font-medium text-ink hover:text-accent"
        >
          <span aria-hidden="true">&lsaquo;</span>
          <span>Back to home</span>
        </Link>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-16 pt-4">
        <Card surface="glass" padded="xl" className="w-full max-w-[440px]">
          <div className="flex items-center gap-2">
            <UserIcon size={15} className="opacity-75" />
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
              ProofPass Verify · Sign in
            </p>
          </div>
          <h1 className="mt-2 font-display text-[32px] font-bold leading-[36px] tracking-[-0.02em] text-ink">
            Verifier login
          </h1>
          <p className="mt-1.5 text-[14px] text-muted">
            Sign in to create verification requests and check proofs.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
            <Field
              label="Email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Field
              label="Password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {error && <Banner tone="bad">{error}</Banner>}
            <Button type="submit" variant="obsidian" size="lg" fullWidth loading={loading}>
              Sign in
            </Button>
          </form>

          {isTier2Enabled() && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-4 text-[13px]">
            <span className="text-muted">New organisation?</span>
            <Link href="/verify/signup" className="inline-flex min-h-[44px] items-center font-semibold text-accent hover:underline">
              Create account
            </Link>
          </div>
          )}

          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-muted",
              !isTier2Enabled() && "mt-5 border-t border-ink/10 pt-4",
            )}
          >
            <span>Other portals:</span>
            <div className="flex items-center gap-3">
              <Link href="/admin/login" className="inline-flex min-h-[44px] items-center font-medium text-ink hover:text-accent">
                Admin
              </Link>
              <Link href="/issuer" className="inline-flex min-h-[44px] items-center font-medium text-ink hover:text-accent">
                Issuer
              </Link>
            </div>
          </div>
        </Card>
      </main>
    </div>
  );
}

export default function VerifierLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <VerifierLoginInner />
    </Suspense>
  );
}
