"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { Button, Card, Field } from "@/components/ui";
import { BrandMark } from "@/components/ui/icons";
import { usePortalStore } from "@/lib/portal-store";

export default function VerifierSignupPage() {
  const router = useRouter();
  const signInVerifier = usePortalStore((s) => s.signInVerifier);

  const [email, setEmail] = useState("ops@acme-careers.example");
  const [orgName, setOrgName] = useState("Acme Internships");
  const [domain, setDomain] = useState("acme-careers.example");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    signInVerifier(email, orgName, domain);
    router.push("/verify/domain");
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

          <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
            <Field
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Field
              label="Organisation name"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              required
            />
            <Field
              label="Domain"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              helper="The domain only, without https://. You will prove you control it next."
              className="font-mono text-[13.5px]"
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
              Sign up
            </Button>
          </form>

          <div className="mt-5 flex items-center justify-between border-t border-ink/10 pt-4 text-[13px]">
            <span className="text-muted">Already registered?</span>
            <Link href="/verify/login" className="inline-flex min-h-[44px] items-center font-semibold text-accent underline underline-offset-2">
              Login
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}
