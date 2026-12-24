"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthField, AuthFrame, AuthSubmit } from "@/components/AuthFrame";
import { ErrorNotice } from "@/components/PortalState";
import { useSignUp } from "@/lib/session";

export default function IssuerSignupPage() {
  const router = useRouter();
  const signUp = useSignUp();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await signUp({ email, password, accessCode: accessCode.trim() });
      router.replace("/");
    } catch (e) {
      setError(e);
      setLoading(false);
    }
  }

  return (
    <AuthFrame active="/signup" intro="Create an admin account for this issuer. You need its access code.">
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
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          helper="At least 12 characters."
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <AuthField
          label="Access code"
          type="password"
          autoComplete="off"
          helper="From the operator of this portal. An admin can issue credentials, so sign-up is by invitation."
          value={accessCode}
          onChange={(e) => setAccessCode(e.target.value)}
        />
        {error !== null && <ErrorNotice error={error} />}
        <AuthSubmit loading={loading}>{loading ? "Creating account…" : "Create account"}</AuthSubmit>
      </form>
    </AuthFrame>
  );
}
