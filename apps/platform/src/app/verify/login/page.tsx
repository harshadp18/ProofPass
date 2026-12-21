"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { Button, Card, Field } from "@/components/ui";
import { BrandMark, UserIcon } from "@/components/ui/icons";
import { usePortalStore } from "@/lib/portal-store";

export default function VerifierLoginPage() {
  const router = useRouter();
  const signInVerifier = usePortalStore((s) => s.signInVerifier);

  const [email, setEmail] = useState("ops@acme-careers.example");
  const [password, setPassword] = useState("demo-password");
  const [loading, setLoading] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    signInVerifier(email);
    router.push("/verify");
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
            Sign in to create verification requests, check proofs, and manage API keys.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
            <Field
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Field
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Button type="submit" variant="obsidian" size="lg" fullWidth loading={loading}>
              Sign in
            </Button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-4 text-[13px]">
            <span className="text-muted">New organisation?</span>
            <Link href="/verify/signup" className="inline-flex min-h-[44px] items-center font-semibold text-accent hover:underline">
              Create account
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-muted">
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
