/** Sign-up of a verifier and the proof that it controls its domain (F-07, SPEC §8.2.4, §9.7). */
import { Resolver } from "node:dns/promises";
import { isIP } from "node:net";
import { randomB64u43 } from "@proofpass/core";
import type {
  VerifierSignupRequest,
  VerifierSignupResponse,
  VerifyDomainRequest,
  VerifyDomainResponse,
} from "@proofpass/core/api/platform";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { users, verifiers } from "@/db/schema";
import { env } from "@/env";
import { audit } from "./audit";
import { createSession, newPasswordHash, type SessionUser, type SessionVerifier } from "./auth";
import { domainChallenge } from "./domain-challenge";
import { ApiError } from "./http";
import { rateLimitIp } from "./rate-limit";
import { safeFetch, SafeFetchError } from "./safe-fetch";

const refuseDomain = (): never => {
  throw new ApiError("VALIDATION_FAILED", "Enter a public domain name, such as acme.com.");
};

/** Host name in lower case and punycode. Only a name that the public DNS can have is accepted. */
export function normaliseDomain(input: string): string {
  const text = input.trim();
  if (!text || /[\s/:@?#\\]/.test(text)) return refuseDomain();
  let host: string;
  try {
    host = new URL(`https://${text}`).hostname;
  } catch {
    return refuseDomain();
  }
  const labels = host.split(".");
  const badLabel = labels.some((l) => l === "" || l.length > 63);
  if (host.length > 253 || labels.length < 2 || badLabel || isIP(host) || labels.at(-1) === "localhost")
    return refuseDomain();
  return host;
}

/** `.example` belongs to nobody (RFC 2606), so its owner cannot be proved: only in the demo (DV-64). */
const isSampleDomain = (domain: string) => env().DEMO_MODE && domain.endsWith(".example");

export async function signupVerifier(
  req: Request,
  body: VerifierSignupRequest,
): Promise<VerifierSignupResponse & { setCookie: string }> {
  await rateLimitIp("signup", req);
  const domain = normaliseDomain(body.domain);
  const email = body.email.toLowerCase();
  const passwordHash = await newPasswordHash(email, body.password);
  const state = isSampleDomain(domain) ? "PENDING_APPROVAL" : "PENDING_DOMAIN";
  const domainToken = randomB64u43();

  const { verifierId, userId } = await db().transaction(async (tx) => {
    const [verifier] = await tx
      .insert(verifiers)
      .values({ name: body.orgName.trim(), domain, domainToken, state })
      .onConflictDoNothing({ target: verifiers.domain })
      .returning({ id: verifiers.id });
    if (!verifier) throw new ApiError("ALREADY_EXISTS", "This domain has an account already.");
    const [user] = await tx
      .insert(users)
      .values({ email, passwordHash, role: "VERIFIER", verifierId: verifier.id })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id });
    if (!user) throw new ApiError("ALREADY_EXISTS", "This email has an account already.");
    await audit(
      { actorId: user.id, action: "LOGIN", target: verifier.id, details: { signup: true } },
      tx,
    );
    return { verifierId: verifier.id, userId: user.id };
  });
  return {
    verifierId,
    state,
    ...(state === "PENDING_DOMAIN" ? { challenge: domainChallenge(domain, domainToken) } : {}),
    setCookie: await createSession(userId),
  };
}

async function hasDnsRecord({ dnsName, dnsValue }: ReturnType<typeof domainChallenge>) {
  const records = await new Resolver({ timeout: 3_000, tries: 2 })
    .resolveTxt(dnsName)
    .catch(() => [] as string[][]);
  return records.some((chunks) => chunks.join("") === dnsValue);
}

async function hasHttpFile({ httpUrl, httpBody }: ReturnType<typeof domainChallenge>) {
  try {
    const { status, body } = await safeFetch(httpUrl, {
      allowedOrigin: new URL(httpUrl).origin,
      accept: "text/plain",
      maxBytes: 1024,
    });
    return status === 200 && new TextDecoder().decode(body).trim() === httpBody;
  } catch (e) {
    if (e instanceof SafeFetchError) return false;
    throw e;
  }
}

/** `PENDING_DOMAIN → PENDING_APPROVAL`. An admin still has to approve the organisation. */
export async function verifyDomain(
  { id: actorId, verifier }: SessionUser & { verifier: SessionVerifier },
  method: VerifyDomainRequest["method"],
): Promise<VerifyDomainResponse> {
  if (verifier.state !== "PENDING_DOMAIN") throw new ApiError("INVALID_TRANSITION");
  const challenge = domainChallenge(verifier.domain, verifier.domainToken);
  const found = await (method === "DNS" ? hasDnsRecord(challenge) : hasHttpFile(challenge));
  if (!found) throw new ApiError("DOMAIN_CHALLENGE_NOT_FOUND");
  const domainVerifiedAt = new Date();
  await db().transaction(async (tx) => {
    const [row] = await tx
      .update(verifiers)
      .set({
        state: "PENDING_APPROVAL",
        domainMethod: method,
        domainVerifiedAt,
        updatedAt: sql`now()`,
      })
      .where(and(eq(verifiers.id, verifier.id), eq(verifiers.state, "PENDING_DOMAIN")))
      .returning({ id: verifiers.id });
    if (!row) throw new ApiError("INVALID_TRANSITION");
    await audit(
      { actorId, action: "VERIFIER_DOMAIN_VERIFIED", target: verifier.id, details: { method } },
      tx,
    );
  });
  return { state: "PENDING_APPROVAL", domainVerifiedAt: domainVerifiedAt.toISOString() };
}
