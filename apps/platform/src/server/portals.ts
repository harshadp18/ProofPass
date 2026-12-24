/** Addresses of the other apps. They come from the environment only (DV-63). */
import type { IssuerKind } from "@proofpass/core/vct";
import { env } from "@/env";
import { isTier2Enabled } from "@/lib/features";

export interface IssuerPortal {
  kind: IssuerKind;
  name: string;
  description: string;
  origin: string;
}

type Portal = Omit<IssuerPortal, "origin">;
const BRIDGE: Portal = {
  kind: "BRIDGE",
  name: "ProofPass Document Bridge",
  description: "Aadhaar, marksheets and other DigiLocker documents",
};
/** In the order of `ISSUER_ORIGINS`, without the bridge. */
const ORGANISATIONS: readonly Portal[] = [
  {
    kind: "COLLEGE",
    name: "Demo College of Engineering",
    description: "Students · Roll number · Enrolment, Degree, Semester result",
  },
  {
    kind: "EMPLOYER",
    name: "Demo Corp Technologies",
    description: "Employees · Employee ID · Employment",
  },
  {
    kind: "COMMUNITY",
    name: "Demo Builders Club",
    description: "Members · Membership number · Membership",
  },
];

/** The issuer portals of this deployment: the college first, the bridge last. */
export function issuerPortals(): IssuerPortal[] {
  const { ISSUER_ORIGINS, NEXT_PUBLIC_BRIDGE_ORIGIN: bridge } = env();
  const origins = ISSUER_ORIGINS.filter((o) => o !== bridge);
  const shown = ORGANISATIONS.slice(0, isTier2Enabled() ? undefined : 1);
  return [
    ...shown.flatMap((p, i) => (origins[i] ? [{ ...p, origin: origins[i] }] : [])),
    ...(bridge ? [{ ...BRIDGE, origin: bridge }] : []),
  ];
}

export const partnerOrigin = (): string | null => env().PARTNER_ORIGIN ?? null;
