/** Member search and claim building (SPEC §9.3 step 2, §9.23). The birth date stays in this module. */
import { computeAgeFacts, VCT, type ClaimValue, type VctId } from "@proofpass/core";
import type { MembersResponse } from "@proofpass/core/api/issuer";
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { db, type Tx } from "@/db/client";
import { members, semesterResults, walletLinks } from "@/db/schema";
import { env } from "@/env";
import { ApiError } from "./http";
import { CollegeAttributes, CommunityAttributes, EmployerAttributes } from "./kinds";

export async function searchMembers(q: string | undefined): Promise<MembersResponse> {
  const pattern = `%${(q ?? "").trim().replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await db()
    .select({
      id: members.id,
      memberRef: members.memberRef,
      displayName: members.displayName,
      active: members.active,
      attributes: members.attributes,
      walletLinked: sql<boolean>`EXISTS (SELECT 1 FROM ${walletLinks} WHERE ${walletLinks.memberId} = ${members.id})`,
      semesters: sql<number[]>`ARRAY(SELECT ${semesterResults.semester} FROM ${semesterResults} WHERE ${semesterResults.memberId} = ${members.id} ORDER BY 1)`,
    })
    .from(members)
    .where(or(ilike(members.memberRef, pattern), ilike(members.displayName, pattern)))
    .orderBy(asc(members.memberRef))
    .limit(50);
  return { kind: env().ISSUER_KIND, members: rows };
}

const attributes = <T extends z.ZodType>(schema: T, value: unknown): z.output<T> => {
  const r = schema.safeParse(value);
  if (!r.success) throw new Error("member attributes do not match the issuer kind");
  return r.data;
};

/** Claims of a credential for a member; checks activity, degree and semester. */
export async function buildClaims(
  tx: Tx,
  member: typeof members.$inferSelect,
  vct: VctId,
  semester: number | undefined,
  issuedOn: string,
): Promise<Record<string, ClaimValue>> {
  const issuerName = env().ISSUER_DISPLAY_NAME;
  const ages = () => computeAgeFacts(member.birthDate, issuedOn);
  const mustBeActive = () => {
    if (!member.active) throw new ApiError("MEMBER_NOT_ACTIVE");
  };
  switch (vct) {
    case VCT.STUDENT_ENROLMENT: {
      mustBeActive();
      const a = attributes(CollegeAttributes, member.attributes);
      return {
        currentStudent: true,
        institutionName: issuerName,
        programme: a.programme,
        academicYear: a.academicYear,
        ...ages(),
      };
    }
    case VCT.SEMESTER_RESULT: {
      const a = attributes(CollegeAttributes, member.attributes);
      const [row] = await tx
        .select()
        .from(semesterResults)
        .where(
          and(eq(semesterResults.memberId, member.id), eq(semesterResults.semester, semester ?? 0)),
        );
      if (!row) throw new ApiError("NOT_FOUND", "No result is on record for this semester.");
      return {
        result: row.result,
        sgpa: Number(row.sgpa),
        semester: row.semester,
        programme: a.programme,
        academicYear: a.academicYear,
      };
    }
    case VCT.DEGREE: {
      const { degree } = attributes(CollegeAttributes, member.attributes);
      if (!degree) throw new ApiError("NO_DEGREE");
      return {
        degreeAwarded: true,
        degreeName: degree.name,
        institutionName: issuerName,
        graduationYear: degree.year,
      };
    }
    case VCT.EMPLOYMENT: {
      mustBeActive();
      const a = attributes(EmployerAttributes, member.attributes);
      return {
        currentEmployee: true,
        employerName: issuerName,
        role: a.role,
        department: a.department,
        employedSince: a.employedSince,
        ...ages(),
      };
    }
    case VCT.MEMBERSHIP: {
      mustBeActive();
      const a = attributes(CommunityAttributes, member.attributes);
      return {
        activeMember: true,
        communityName: issuerName,
        membershipTier: a.tier,
        memberSince: a.memberSince,
        ...ages(),
      };
    }
    default:
      throw new ApiError("VCT_NOT_ALLOWED");
  }
}
