/** Issuer kinds: member attribute schemas (SPEC §9.23). Allowed types are in core `VCTS_BY_KIND`. */
import type { IssuerKind } from "@proofpass/core";
import { z } from "zod";
import { env } from "@/env";
import { ApiError } from "./http";

const text = (max: number) => z.string().min(1).max(max);
const yearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const CollegeAttributes = z.object({
  programme: text(120),
  academicYear: z.string().regex(/^\d{4}-\d{2}$/),
  degree: z
    .object({ name: text(120), year: z.number().int().min(1950).max(2100) })
    .optional(),
});
export const EmployerAttributes = z.object({
  role: text(80),
  department: text(80),
  employedSince: yearMonth,
});
export const CommunityAttributes = z.object({ tier: text(40), memberSince: yearMonth });

export const ATTRIBUTES_BY_KIND = {
  COLLEGE: CollegeAttributes,
  EMPLOYER: EmployerAttributes,
  COMMUNITY: CommunityAttributes,
  BRIDGE: null,
} as const satisfies Record<IssuerKind, z.ZodType | null>;

/** The bridge has no members and no offers: those routes do not exist on it (D-26). */
export function assertNotBridge(): void {
  if (env().ISSUER_KIND === "BRIDGE") throw new ApiError("NOT_FOUND");
}

/** The attestation routes exist only on the bridge (SPEC §8.1.9). */
export function assertBridge(): void {
  if (env().ISSUER_KIND !== "BRIDGE") throw new ApiError("NOT_FOUND");
}
