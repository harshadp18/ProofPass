"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthField, AuthFrame, AuthSubmit } from "@/components/AuthFrame";
import { ErrorNotice } from "@/components/PortalState";
import { useSignIn, useSignOut } from "@/lib/session";

export function LoginForm({ signedInAs }: { signedInAs: string | null }) {
  const router = useRouter();
  const signIn = useSignIn();
  const signOut = useSignOut();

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

  async function handleSignOut() {
    setError(null);
    try {
      await signOut();
      router.refresh();
    } catch (e) {
      setError(e);
    }
  }

  return (
    <AuthFrame
      active="/login"
      intro="Sign in to issue, monitor, suspend, or revoke credentials anchored on Base Sepolia."
    >
      {/* An open session is never used without a click. */}
      {signedInAs && (
        <div className="mt-5 rounded-[8px] border border-line/15 bg-card p-3.5 text-[13.5px] text-ink">
          <p>
            You are signed in as <strong className="font-semibold">{signedInAs}</strong>.
          </p>
          <div className="mt-1 flex items-center gap-4">
            <Link href="/" className="inline-flex min-h-[44px] items-center font-semibold text-accent hover:underline">
              Continue
            </Link>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex min-h-[44px] cursor-pointer items-center font-medium text-ink hover:text-accent"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
      <form onSubmit={handleSubmit} autoComplete="off" className="mt-5 flex flex-col gap-4">
        <AuthField
          label="Email"
          type="email"
autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <AuthField
          label="Password"
          type="password"
          autoComplete="off"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error !== null && <ErrorNotice error={error} />}
        <AuthSubmit loading={loading}>{loading ? "Signing in…" : "Sign in"}</AuthSubmit>
      </form>
    </AuthFrame>
  );
}
