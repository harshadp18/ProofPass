"use client";

import {
  MeResponse,
  VerifierSignupResponse,
  type OperatorSignupRequest,
  type VerifierSignupRequest,
} from "@proofpass/core/api/platform";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "./api-client";
import { ME } from "./portal-query";

type Role = MeResponse["role"];
const LOGIN: Record<Role, string> = { ADMIN: "/admin/login", VERIFIER: "/verify/login" };

/** The signed-in user of this portal; anybody else goes to its login page. */
export function useSession(role: Role) {
  const router = useRouter();
  const pathname = usePathname();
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
  const user = me.data?.role === role ? me.data : null;
  const signedOut = me.isSuccess && !user;
  useEffect(() => {
    if (signedOut) router.replace(`${LOGIN[role]}?next=${encodeURIComponent(pathname)}`);
  }, [signedOut, role, pathname, router]);

  // While the server has not ended the session the person is still signed in, and must know it.
  const [signOutError, setSignOutError] = useState<unknown>(null);
  const signOut = async () => {
    setSignOutError(null);
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
      client.clear();
      router.replace(LOGIN[role]);
    } catch (e) {
      setSignOutError(e);
    }
  };
  return { user, error: me.error, signOut, signOutError };
}

/** Signs in and forgets everything that a former user loaded. */
export function useSignIn(role: Role) {
  const client = useQueryClient();
  return async (email: string, password: string): Promise<void> => {
    await apiFetch("/api/v1/auth/login", { method: "POST", body: { email, password } });
    client.clear();
    const me = await apiFetch("/api/v1/auth/me", { schema: MeResponse });
    if (me.role !== role) {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
      throw new ApiError(403, "FORBIDDEN", "This account belongs to another portal.");
    }
    client.setQueryData(ME, me);
  };
}

/** A new platform admin, signed in at once. */
export function useAdminSignUp() {
  const client = useQueryClient();
  return async (body: OperatorSignupRequest): Promise<void> => {
    await apiFetch("/api/v1/auth/signup", { method: "POST", body });
    client.clear();
  };
}

/** A new organisation, signed in at once. */
export function useVerifierSignUp() {
  const client = useQueryClient();
  return async (body: VerifierSignupRequest): Promise<void> => {
    await apiFetch("/api/v1/verifiers/signup", {
      method: "POST",
      body,
      schema: VerifierSignupResponse,
    });
    client.clear();
  };
}
