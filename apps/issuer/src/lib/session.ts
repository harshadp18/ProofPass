"use client";

import { MeResponse, type OperatorSignupRequest } from "@proofpass/core/api/issuer";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "./api-client";
import { ME } from "./portal-query";

/** The signed-in issuer admin; anybody else goes to the login page. */
export function useSession() {
  const router = useRouter();
  const me = useQuery({
    queryKey: ME,
    queryFn: () =>
      apiFetch("/api/v1/auth/me", { schema: MeResponse }).catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }),
    staleTime: 60_000,
  });
  const signedOut = me.isSuccess && !me.data;
  useEffect(() => {
    if (signedOut) router.replace("/login");
  }, [signedOut, router]);

  // While the server has not ended the session the person is still signed in, and must know it.
  const [signOutError, setSignOutError] = useState<unknown>(null);
  const end = useSignOut();
  const signOut = async () => {
    setSignOutError(null);
    try {
      await end();
      router.replace("/login");
    } catch (e) {
      setSignOutError(e);
    }
  };
  return { user: me.data ?? null, error: me.error, signOut, signOutError };
}

/** Ends the session on the server and forgets what was loaded; throws when the server did not. */
export function useSignOut() {
  const client = useQueryClient();
  return async (): Promise<void> => {
    await apiFetch("/api/v1/auth/logout", { method: "POST" });
    client.clear();
  };
}

/** Signs in and forgets everything that a former user loaded. */
export function useSignIn() {
  const client = useQueryClient();
  return async (email: string, password: string): Promise<void> => {
    await apiFetch("/api/v1/auth/login", { method: "POST", body: { email, password } });
    client.clear();
  };
}

/** A new admin account, signed in at once. */
export function useSignUp() {
  const client = useQueryClient();
  return async (body: OperatorSignupRequest): Promise<void> => {
    await apiFetch("/api/v1/auth/signup", { method: "POST", body });
    client.clear();
  };
}
