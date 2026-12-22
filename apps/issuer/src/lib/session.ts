"use client";

import { MeResponse } from "@proofpass/core/api/issuer";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { apiFetch, ApiError } from "./api-client";
import { ME } from "./portal-query";

/** The signed-in issuer admin; anybody else goes to the login page. */
export function useSession() {
  const router = useRouter();
  const client = useQueryClient();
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

  const signOut = async () => {
    await apiFetch("/api/v1/auth/logout", { method: "POST" }).catch(() => undefined);
    client.clear();
    router.replace("/login");
  };
  return { user: me.data ?? null, error: me.error, signOut };
}

/** Signs in and forgets everything that a former user loaded. */
export function useSignIn() {
  const client = useQueryClient();
  return async (email: string, password: string): Promise<void> => {
    await apiFetch("/api/v1/auth/login", { method: "POST", body: { email, password } });
    client.clear();
  };
}
