"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthFrame } from "@/components/AuthFrame";
import { AuthTabs } from "@/components/AuthTabs";
import { Banner, Button, Card, Field } from "@/components/ui";
import { UserIcon } from "@/components/ui/icons";
import { messageOf } from "@/lib/api-client";
import { useAdminSignUp } from "@/lib/session";

export default function AdminSignupPage() {
  const router = useRouter();
  const signUp = useAdminSignUp();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await signUp({ email, password, accessCode: accessCode.trim() });
      router.replace("/admin");
    } catch (e) {
      setError(messageOf(e));
      setLoading(false);
    }
  }

  return (
    <AuthFrame>
      <Card surface="glass" padded="xl" className="w-full max-w-[440px]">
        <div className="flex items-center gap-2">
          <UserIcon size={15} className="opacity-75" />
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
            ProofPass Admin · Restricted
          </p>
        </div>
        <h1 className="mt-2 font-display text-[32px] font-bold leading-[36px] tracking-[-0.02em] text-ink">
          Admin sign up
        </h1>
        <AuthTabs active="signup" login="/admin/login" signup="/admin/signup" />
        <form onSubmit={handleSubmit} autoComplete="off" className="mt-5 flex flex-col gap-4">
          <Field label="Email" type="email" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required />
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
          <Field
            label="Access code"
            type="password"
            autoComplete="off"
            helper="From the operator of ProofPass. An admin approves organisations, so sign-up is by invitation."
            value={accessCode}
            onChange={(e) => setAccessCode(e.target.value)}
            required
          />
          {error && <Banner tone="bad">{error}</Banner>}
          <Button type="submit" variant="obsidian" size="lg" fullWidth loading={loading}>
            Create account
          </Button>
        </form>
      </Card>
    </AuthFrame>
  );
}
