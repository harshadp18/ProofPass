/** Demo seed (SPEC §9.20). Idempotent. Prints no password and no API key. */
import { pathToFileURL } from "node:url";
import { policyHash, randomB64u43, secretHashHex, SEED_POLICIES } from "@proofpass/core";
import { ApiKeyString } from "@proofpass/core/api/platform";
import { eq } from "drizzle-orm";
import { hashPassword, passwordProblem, verifyPassword } from "@/server/password";
import { closeDb, db } from "./client";
import { policies, sessions, users, verifierApiKeys, verifiers } from "./schema";

export const EXTENSION_VERIFIER_DOMAIN = "extension.proofpass.invalid";

export interface SeedInput {
  adminPassword: string;
  verifierPassword: string;
  partnerDomain: string;
  partnerApiKey: string;
}

/** An existing verifier keeps its state: an admin may have suspended it. */
async function seedVerifier(
  v: Pick<typeof verifiers.$inferInsert, "name" | "domain" | "kind" | "state" | "domainVerifiedAt">,
): Promise<string> {
  await db()
    .insert(verifiers)
    .values({ ...v, domainToken: randomB64u43() })
    .onConflictDoNothing({ target: verifiers.domain });
  const [row] = await db()
    .select({ id: verifiers.id })
    .from(verifiers)
    .where(eq(verifiers.domain, v.domain));
  return row!.id;
}

async function seedUser(
  variable: string,
  email: string,
  password: string,
  role: "ADMIN" | "VERIFIER",
  verifierId: string | null,
): Promise<void> {
  const problem = passwordProblem(email, password);
  if (problem) throw new Error(`${variable} ${problem}`);
  const [user] = await db().select().from(users).where(eq(users.email, email));
  if (!user) {
    const passwordHash = await hashPassword(password);
    await db().insert(users).values({ email, passwordHash, role, verifierId });
    return;
  }
  if (user.verifierId !== verifierId)
    await db().update(users).set({ verifierId }).where(eq(users.id, user.id));
  if (await verifyPassword(password, user.passwordHash)) return;
  // A changed password ends every session of the account.
  await db()
    .update(users)
    .set({ passwordHash: await hashPassword(password) })
    .where(eq(users.id, user.id));
  await db().delete(sessions).where(eq(sessions.userId, user.id));
}

export async function seed(input: SeedInput): Promise<{ policies: number }> {
  for (const p of SEED_POLICIES) {
    await db()
      .insert(policies)
      .values({
        ...p,
        vcts: [...p.vcts],
        requiredClaims: [...p.requiredClaims],
        optionalClaims: [...p.optionalClaims],
        forbiddenClaims: [...p.forbiddenClaims],
        policyHash: await policyHash(p),
      })
      .onConflictDoNothing();
  }

  await seedUser("SEED_PLATFORM_ADMIN_PASSWORD", "admin@demo.proofpass", input.adminPassword, "ADMIN", null);

  const active = { kind: "ORGANISATION", state: "ACTIVE", domainVerifiedAt: new Date() } as const;
  const acme = await seedVerifier({ name: "Acme Internships", domain: "acme-careers.example", ...active });
  await seedUser("SEED_VERIFIER_PASSWORD", "recruiter@demo.proofpass", input.verifierPassword, "VERIFIER", acme);

  const cinema = await seedVerifier({ name: "Demo Cinema", domain: input.partnerDomain, ...active });
  await seedUser("SEED_VERIFIER_PASSWORD", "cinema@demo.proofpass", input.verifierPassword, "VERIFIER", cinema);
  if (!ApiKeyString.safeParse(input.partnerApiKey).success)
    throw new Error("SEED_PARTNER_API_KEY must be pp_sk_ and 43 characters");
  await db()
    .insert(verifierApiKeys)
    .values({
      verifierId: cinema,
      label: "Demo Cinema website",
      keyHash: await secretHashHex(input.partnerApiKey),
      prefix: input.partnerApiKey.slice(0, 10),
    })
    .onConflictDoNothing({ target: verifierApiKeys.keyHash });

  await seedVerifier({
    name: "Campus Club",
    domain: "campus-club.example",
    kind: "ORGANISATION",
    state: "PENDING_APPROVAL",
    domainVerifiedAt: new Date(),
  });
  await seedVerifier({
    name: "ProofPass Extension",
    domain: EXTENSION_VERIFIER_DOMAIN,
    kind: "SYSTEM",
    state: "ACTIVE",
    domainVerifiedAt: null,
  });
  return { policies: SEED_POLICIES.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const e = process.env;
  seed({
    adminPassword: e.SEED_PLATFORM_ADMIN_PASSWORD ?? "",
    verifierPassword: e.SEED_VERIFIER_PASSWORD ?? "",
    partnerDomain: e.SEED_PARTNER_DOMAIN || "localhost",
    partnerApiKey: e.SEED_PARTNER_API_KEY ?? "",
  })
    .then((r) =>
      console.log(`Seeded the platform: admin, 4 verifiers, 2 verifier users, ${r.policies} policies`),
    )
    .catch((err: unknown) => {
      // The first line only: a database error lists the query parameters on the next ones.
      console.error(err instanceof Error ? err.message.split("\n")[0] : "Seed failed");
      process.exitCode = 1;
    })
    .finally(closeDb);
}
