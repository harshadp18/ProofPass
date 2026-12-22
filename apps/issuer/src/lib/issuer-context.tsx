"use client";

import type { IssuerKind } from "@proofpass/core/vct";
import { createContext, useContext, type ReactNode } from "react";
import { ISSUER_CONFIGS } from "./issuer-config";
import { PortalProviders } from "./portal-query";

/** Public facts about this issuer. The server reads them from its environment. */
export interface IssuerIdentity {
  kind: IssuerKind;
  displayName: string;
  origin: string;
  platformOrigin: string;
}

const Context = createContext<IssuerIdentity | null>(null);

export function IssuerProviders({
  issuer,
  children,
}: {
  issuer: IssuerIdentity;
  children: ReactNode;
}) {
  return (
    <Context.Provider value={issuer}>
      <PortalProviders>{children}</PortalProviders>
    </Context.Provider>
  );
}

export function useIssuer() {
  const issuer = useContext(Context)!;
  return { ...issuer, config: ISSUER_CONFIGS[issuer.kind] };
}
