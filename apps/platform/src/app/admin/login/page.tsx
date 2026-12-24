"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { AuthTabs } from "@/components/AuthTabs";
import { Banner, Button, Card, Field } from "@/components/ui";
import { BrandMark, UserIcon } from "@/components/ui/icons";
import { messageOf } from "@/lib/api-client";
import { safeNextPath } from "@/lib/safe-next";
import { useSignIn } from "@/lib/session";

function AdminLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const signIn = useSignIn("ADMIN");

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
      router.replace(safeNextPath(searchParams.get("next"), "/admin"));
    } catch (e) {
      setError(messageOf(e));
      setLoading(false);
    }
  }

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
        <Card surface="glass" padded="xl" className="w-full max-w-[440px]">
          <div className="flex items-center gap-2">
            <UserIcon size={15} className="opacity-75" />
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
              ProofPass Admin · Restricted
            </p>
          </div>
          <h1 className="mt-2 font-display text-[32px] font-bold leading-[36px] tracking-[-0.02em] text-ink">
            Admin sign in
          </h1>
          <AuthTabs active="login" login="/admin/login" signup="/admin/signup" />
          <form onSubmit={handleSubmit} autoComplete="off" className="mt-5 flex flex-col gap-4">
            <Field label="Email" type="email" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required />
            <Field label="Password" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} required />
            {error && <Banner tone="bad">{error}</Banner>}
            <Button type="submit" variant="obsidian" size="lg" fullWidth loading={loading}>
              Sign in
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <AdminLoginInner />
    </Suspense>
  );
}
