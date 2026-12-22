"use client";

import { MeResponse } from "@proofpass/core/api/platform";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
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

  const signOut = async () => {
    await apiFetch("/api/v1/auth/logout", { method: "POST" }).catch(() => undefined);
    client.clear();
    router.replace(LOGIN[role]);
  };
  return { user, signedOut, error: me.error, signOut };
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
