"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { AuthTabs } from "@/components/AuthTabs";
import { Banner, Button, Card, Field } from "@/components/ui";
import { BrandMark } from "@/components/ui/icons";
import { messageOf } from "@/lib/api-client";
import { useVerifierSignUp } from "@/lib/session";

export default function VerifierSignupPage() {
  const router = useRouter();
  const signUp = useVerifierSignUp();

  const [email, setEmail] = useState("");
  const [orgName, setOrgName] = useState("");
  const [domain, setDomain] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await signUp({ email, orgName, domain, password });
      router.push("/verify/domain");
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
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
            ProofPass Verify · New organisation
          </p>
          <h1 className="mt-1.5 font-display text-[30px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
            Create an organisation account
          </h1>

          <AuthTabs active="signup" login="/verify/login" signup="/verify/signup" />

          <form onSubmit={handleSubmit} autoComplete="off" className="mt-5 flex flex-col gap-4">
            <Field
              label="Email"
              type="email"
autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Field
              label="Organisation name"
              autoComplete="organization"
              placeholder="Acme Internships"
              minLength={2}
              maxLength={120}
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              required
            />
            <Field
              label="Domain"
              placeholder="acme-careers.com"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              helper="The domain only, without https://. You will prove you control it next."
              className="font-mono text-[13.5px]"
              required
            />
            <Field
              label="Password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              helper="At least 12 characters."
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {error && <Banner tone="bad">{error}</Banner>}
            <Button type="submit" variant="obsidian" size="lg" fullWidth loading={loading}>
              Sign up
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
