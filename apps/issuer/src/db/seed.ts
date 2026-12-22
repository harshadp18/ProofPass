/** Demo seed (SPEC §9.20). Idempotent. All people are fake. Prints no password. */
import { pathToFileURL } from "node:url";
import { demoStudentEmail, deriveMailboxSecret, mailboxHash, type IssuerKind } from "@proofpass/core";
import { and, eq, ne, sql } from "drizzle-orm";
import { env } from "@/env";
import { ATTRIBUTES_BY_KIND } from "@/server/kinds";
import { hashPassword, passwordProblem, verifyPassword } from "@/server/password";
import { ensureStatusList } from "@/server/status-lists";
import { closeDb, db } from "./client";
import { admins, members, semesterResults, sessions, walletLinks } from "./schema";

const ADMIN_EMAIL: Record<IssuerKind, string> = {
  COLLEGE: "college-admin@demo.proofpass",
  EMPLOYER: "hr-admin@demo.proofpass",
  COMMUNITY: "club-admin@demo.proofpass",
  BRIDGE: "bridge-admin@demo.proofpass",
};

interface SeedMember {
  ref: string;
  name: string;
  birthDate: string;
  active: boolean;
  attributes: Record<string, unknown>;
  semester1?: { result: "PASS" | "FAIL"; sgpa: string };
}

const CE = "B.E. Computer Engineering";
const IT = "B.E. Information Technology";
const student = (
  n: number,
  birthDate: string,
  programme: string,
  extra: Partial<SeedMember> & { degree?: { name: string; year: number } } = {},
): SeedMember => {
  const { degree, ...rest } = extra;
  return {
    ref: `DEMO-00${n}`,
    name: `Demo Student 00${n}`,
    birthDate,
    active: true,
    attributes: { programme, academicYear: "2025-26", ...(degree ? { degree } : {}) },
    ...rest,
  };
};
const person = (
  prefix: string,
  noun: string,
  n: number,
  birthDate: string,
  attributes: Record<string, unknown>,
): SeedMember => ({
  ref: `${prefix}-00${n}`,
  name: `Demo ${noun} 00${n}`,
  birthDate,
  active: true,
  attributes,
});

const MEMBERS: Record<IssuerKind, SeedMember[]> = {
  COLLEGE: [
    student(1, "2004-03-14", CE, { semester1: { result: "PASS", sgpa: "8.42" } }),
    student(2, "2007-06-01", CE, { semester1: { result: "PASS", sgpa: "7.95" } }),
    student(3, "2009-02-10", CE, { semester1: { result: "PASS", sgpa: "9.10" } }),
    student(4, "2006-11-20", IT, { semester1: { result: "FAIL", sgpa: "4.80" } }),
    student(5, "2002-08-05", IT, { active: false, degree: { name: CE, year: 2024 } }),
  ],
  EMPLOYER: [
    person("EMP", "Employee", 1, "2001-05-09", {
      role: "Software Engineer",
      department: "Engineering",
      employedSince: "2024-07",
    }),
    person("EMP", "Employee", 2, "1998-10-30", {
      role: "Analyst",
      department: "Finance",
      employedSince: "2025-01",
    }),
    person("EMP", "Employee", 3, "2007-01-15", {
      role: "Intern",
      department: "Engineering",
      employedSince: "2026-06",
    }),
  ],
  COMMUNITY: [
    person("CLUB", "Member", 1, "2003-12-01", { tier: "Core", memberSince: "2023-09" }),
    person("CLUB", "Member", 2, "2008-04-22", { tier: "Member", memberSince: "2025-02" }),
    person("CLUB", "Member", 3, "2005-07-19", { tier: "Member", memberSince: "2026-10" }),
  ],
  BRIDGE: [],
};

async function seedAdmin(email: string, password: string): Promise<void> {
  const problem = passwordProblem(email, password);
  if (problem) throw new Error(`SEED_ISSUER_ADMIN_PASSWORD ${problem}`);
  const [admin] = await db().select().from(admins).where(eq(admins.email, email));
  if (admin && (await verifyPassword(password, admin.passwordHash))) return;
  const passwordHash = await hashPassword(password);
  if (!admin) {
    await db().insert(admins).values({ email, passwordHash });
    return;
  }
  // A changed password ends every session of the account.
  await db().update(admins).set({ passwordHash }).where(eq(admins.id, admin.id));
  await db().delete(sessions).where(eq(sessions.adminId, admin.id));
}

/** Links a student to a wallet account, so that offers arrive without a link (DV-52). */
async function seedWalletLink(memberId: string, ref: string, password: string): Promise<void> {
  const email = demoStudentEmail(ref);
  const problem = passwordProblem(email, password);
  if (problem) throw new Error(`SEED_STUDENT_PASSWORD ${problem}`);
  const secretHash = await mailboxHash(
    await deriveMailboxSecret(password, env().ISSUER_ORIGIN, email),
  );
  await db()
    .delete(walletLinks)
    .where(and(eq(walletLinks.memberId, memberId), ne(walletLinks.secretHash, secretHash)));
  await db().insert(walletLinks).values({ secretHash, memberId }).onConflictDoNothing();
}

async function seedMembers(kind: IssuerKind, studentPassword?: string): Promise<void> {
  const schema = ATTRIBUTES_BY_KIND[kind];
  for (const m of MEMBERS[kind]) {
    const values = {
      displayName: m.name,
      birthDate: m.birthDate,
      active: m.active,
      attributes: schema!.parse(m.attributes) as Record<string, unknown>,
    };
    const [row] = await db()
      .insert(members)
      .values({ memberRef: m.ref, ...values })
      .onConflictDoUpdate({ target: members.memberRef, set: values })
      .returning({ id: members.id });
    if (kind === "COLLEGE" && studentPassword)
      await seedWalletLink(row!.id, m.ref, studentPassword);
    if (m.semester1) {
      await db()
        .insert(semesterResults)
        .values({ memberId: row!.id, semester: 1, academicYear: "2025-26", ...m.semester1 })
        .onConflictDoUpdate({
          target: [semesterResults.memberId, semesterResults.semester],
          set: { result: sql`excluded.result`, sgpa: sql`excluded.sgpa` },
        });
    }
  }
}

/** Without `studentPassword` the students get no wallet account. */
export async function seed(
  adminPassword: string,
  studentPassword?: string,
): Promise<{ email: string; members: number }> {
  const kind = env().ISSUER_KIND;
  const email = ADMIN_EMAIL[kind];
  await seedAdmin(email, adminPassword);
  await seedMembers(kind, studentPassword);
  await ensureStatusList();
  return { email, members: MEMBERS[kind].length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seed(process.env.SEED_ISSUER_ADMIN_PASSWORD ?? "", process.env.SEED_STUDENT_PASSWORD)
    .then((r) =>
      console.log(`Seeded ${env().ISSUER_KIND}: admin ${r.email}, ${r.members} members, status list`),
    )
    .catch((e: unknown) => {
      // The first line only: a database error lists the query parameters on the next ones.
      const code = (e as { code?: string }).code;
      if (code === "NO_CURRENT_KEY") console.error("Run key:generate first, then seed again.");
      else console.error(e instanceof Error ? e.message.split("\n")[0] : "Seed failed");
      process.exitCode = 1;
    })
    .finally(closeDb);
}
