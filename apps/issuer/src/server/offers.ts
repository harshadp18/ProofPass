/** Digital offers (SPEC §9.3): create, cancel, preview, nonce, redeem. */
import { randomInt } from "node:crypto";
import {
  b64uEncodeString,
  CLAIM_NAMES,
  isVctAllowedForKind,
  issueSdJwtVc,
  randomB64u43,
  randomId22,
  SdJwtError,
  secretHashHex,
  STATUS_LIST_SIZE,
  thumbprint,
  timingSafeEqualStr,
  validateClaims,
  VALIDITY_DAYS,
  VCT_DISPLAY_NAMES,
  verifyPopJwt,
  type VctId,
} from "@proofpass/core";
import type {
  CreateOfferRequest,
  CreateOfferResponse,
  OfferNonceResponse,
  OfferPreviewResponse,
  RedeemResponse,
} from "@proofpass/core/api/issuer";
import { and, asc, count, eq, lte, sql } from "drizzle-orm";
import { db, type Tx } from "@/db/client";
import { credentials, members, offers, statusLists } from "@/db/schema";
import { env } from "@/env";
import { audit } from "./audit";
import { ApiError } from "./http";
import { memberOfMailbox } from "./inbox";
import { getCurrentSigningKey } from "./keys";
import { log } from "./log";
import { buildClaims } from "./members";

const DAY_MS = 86_400_000;
const NONCE_SECONDS = 300;
const MAX_FAILED_ATTEMPTS = 5;
const OFFER_DAYS = 7;

/** UTC calendar day of issuance; the age facts refer to it (D-20). */
const today = () => new Date().toISOString().slice(0, 10);

export async function createOffer(
  adminId: string,
  body: CreateOfferRequest,
): Promise<CreateOfferResponse> {
  // "Send to wallet" (F-24) and "Printable certificate" (F-16) are T2 and not built.
  if (body.channel !== "DIGITAL")
    throw new ApiError("VALIDATION_FAILED", "This way of sending is not available.");
  if (!isVctAllowedForKind(env().ISSUER_KIND, body.vct)) throw new ApiError("VCT_NOT_ALLOWED");
  await getCurrentSigningKey();

  return db().transaction(async (tx) => {
    const [member] = await tx.select().from(members).where(eq(members.id, body.memberId));
    if (!member) throw new ApiError("NOT_FOUND");
    const claims = await buildClaims(tx, member, body.vct, body.semester, today());
    if (!validateClaims(body.vct, claims).success)
      throw new Error("claims do not match the schema of their type");

    const credentialId = await insertCredential(tx, {
      memberId: member.id,
      vct: body.vct,
      claims,
      semester: body.semester ?? null,
      state: "OFFERED",
      channel: body.channel,
    });
    const offerId = randomId22();
    const code = randomB64u43();
    const expiresAt = new Date(Date.now() + OFFER_DAYS * DAY_MS);
    await tx.insert(offers).values({
      id: offerId,
      credentialId,
      channel: body.channel,
      codeHash: await secretHashHex(code),
      state: "OPEN",
      expiresAt,
    });
    await audit(
      { actorId: adminId, action: "OFFER_CREATED", target: offerId, details: { vct: body.vct } },
      tx,
    );
    const pointer = b64uEncodeString(JSON.stringify({ iss: env().ISSUER_ORIGIN, offerId }));
    return {
      offerId,
      credentialId,
      channel: body.channel,
      expiresAt: expiresAt.toISOString(),
      offerUrl: `${env().PLATFORM_ORIGIN}/wallet/offer#o=${pointer}&c=${code}`,
    };
  });
}

/** Random status index; a taken index is retried up to 50 times. */
async function insertCredential(
  tx: Tx,
  values: Omit<typeof credentials.$inferInsert, "statusListId" | "statusIdx">,
): Promise<string> {
  const [list] = await tx
    .select({ id: statusLists.id })
    .from(statusLists)
    .leftJoin(credentials, eq(credentials.statusListId, statusLists.id))
    .groupBy(statusLists.id)
    .orderBy(asc(count(credentials.id)))
    .limit(1);
  if (!list) throw new Error("status list is missing");
  for (let i = 0; i < 50; i++) {
    const [row] = await tx
      .insert(credentials)
      .values({ ...values, statusListId: list.id, statusIdx: randomInt(0, STATUS_LIST_SIZE) })
      .onConflictDoNothing({ target: [credentials.statusListId, credentials.statusIdx] })
      .returning({ id: credentials.id });
    if (row) return row.id;
  }
  log.error("status_list_full");
  throw new ApiError("INTERNAL");
}

export async function cancelOffer(adminId: string, offerId: string): Promise<void> {
  await db().transaction(async (tx) => {
    const [offer] = await tx.select().from(offers).where(eq(offers.id, offerId)).for("update");
    if (!offer) throw new ApiError("NOT_FOUND");
    if (offer.state !== "OPEN" || offer.expiresAt.getTime() <= Date.now())
      throw new ApiError("INVALID_TRANSITION");
    await tx.update(offers).set({ state: "CANCELLED", cNonce: null }).where(eq(offers.id, offerId));
    await closeCredential(tx, offer.credentialId, "OFFER_EXPIRED");
    await audit({ actorId: adminId, action: "OFFER_CANCELLED", target: offerId }, tx);
  });
}

/** Only an `OFFERED` credential changes with its offer (P-3). */
const closeCredential = (tx: Tx, id: string, state: "OFFER_EXPIRED" | "LOCKED") =>
  tx
    .update(credentials)
    .set({ state })
    .where(and(eq(credentials.id, id), eq(credentials.state, "OFFERED")));

/** Expires one offer that is read, or all of them (housekeeping). */
export async function expireOffers(tx: Tx, offerId?: string): Promise<number> {
  const rows = await tx
    .update(offers)
    .set({ state: "EXPIRED", cNonce: null })
    .where(
      and(
        eq(offers.state, "OPEN"),
        lte(offers.expiresAt, sql`now()`),
        offerId === undefined ? undefined : eq(offers.id, offerId),
      ),
    )
    .returning({ credentialId: offers.credentialId });
  for (const { credentialId } of rows) await closeCredential(tx, credentialId, "OFFER_EXPIRED");
  return rows.length;
}

type OpenOffer = {
  offer: typeof offers.$inferSelect;
  credential: typeof credentials.$inferSelect;
};

/** What opens an offer: the code of the invite link, or the mailbox of the member's wallet. */
export interface OfferAuth {
  code: string | null;
  mailbox: string | null;
}

async function mayOpen(
  tx: Tx,
  offer: typeof offers.$inferSelect,
  credential: typeof credentials.$inferSelect,
  { code, mailbox }: OfferAuth,
): Promise<boolean> {
  // `code_hash` is NULL only for DIRECT offers (T2), which no code can open.
  if (code !== null)
    return offer.codeHash !== null && timingSafeEqualStr(await secretHashHex(code), offer.codeHash);
  return mailbox !== null && (await memberOfMailbox(mailbox, tx)) === credential.memberId;
}

/**
 * Locks the offer, applies the expiry rule, checks the state and the `auth`, then runs `action`.
 * A refusal is returned, not thrown, inside the transaction, so the failed-attempt counter and
 * the state change are committed (SPEC §9.3 `/redeem` steps 1 and 2).
 */
async function withOffer<T>(
  offerId: string,
  auth: OfferAuth,
  action: (tx: Tx, open: OpenOffer) => Promise<T>,
): Promise<T> {
  const result = await db().transaction(async (tx): Promise<{ value: T } | ApiError> => {
    await expireOffers(tx, offerId);
    const [offer] = await tx.select().from(offers).where(eq(offers.id, offerId)).for("update");
    if (!offer) return new ApiError("NOT_FOUND");
    if (offer.failedAttempts >= MAX_FAILED_ATTEMPTS || offer.state === "LOCKED")
      return new ApiError("LOCKED");

    const [credential] = await tx
      .select()
      .from(credentials)
      .where(eq(credentials.id, offer.credentialId));
    if (!(await mayOpen(tx, offer, credential!, auth))) {
      const failedAttempts = offer.failedAttempts + 1;
      const lock = failedAttempts >= MAX_FAILED_ATTEMPTS;
      await tx
        .update(offers)
        .set({
          failedAttempts,
          ...(lock && offer.state === "OPEN" ? { state: "LOCKED", cNonce: null } : {}),
        })
        .where(eq(offers.id, offerId));
      if (!lock) return new ApiError("BAD_OFFER_CODE");
      if (offer.state === "OPEN") await closeCredential(tx, offer.credentialId, "LOCKED");
      return new ApiError("LOCKED");
    }

    if (offer.state === "REDEEMED") return new ApiError("ALREADY_REDEEMED");
    if (offer.state !== "OPEN") return new ApiError("OFFER_EXPIRED");
    return { value: await action(tx, { offer, credential: credential! }) };
  });
  if (result instanceof ApiError) throw result;
  return result.value;
}

export const previewOffer = (offerId: string, auth: OfferAuth): Promise<OfferPreviewResponse> =>
  withOffer(offerId, auth, async (_tx, { offer, credential }) => ({
    issuer: { name: env().ISSUER_DISPLAY_NAME, origin: env().ISSUER_ORIGIN },
    vct: credential.vct as VctId,
    vctDisplayName: VCT_DISPLAY_NAMES[credential.vct as VctId],
    // jsonb does not keep the order of the keys.
    claimNames: CLAIM_NAMES[credential.vct as VctId].filter((name) => name in credential.claims),
    expiresAt: offer.expiresAt.toISOString(),
  }));

export const createOfferNonce = (
  offerId: string,
  auth: OfferAuth,
): Promise<OfferNonceResponse> =>
  withOffer(offerId, auth, async (tx) => {
    const cNonce = randomB64u43();
    const expiresAt = new Date(Date.now() + NONCE_SECONDS * 1000);
    await tx
      .update(offers)
      .set({ cNonce, cNonceExpiresAt: expiresAt })
      .where(eq(offers.id, offerId));
    return { cNonce, expiresAt: expiresAt.toISOString() };
  });

/** The credential is returned only after the commit. */
export const redeemOffer = (
  offerId: string,
  auth: OfferAuth,
  proof: string,
): Promise<RedeemResponse> =>
  withOffer(offerId, auth, async (tx, { offer, credential }) => {
    const now = Math.floor(Date.now() / 1000);
    if (!offer.cNonce || !offer.cNonceExpiresAt || offer.cNonceExpiresAt.getTime() <= Date.now())
      throw new ApiError("BAD_PROOF");
    const holder = await verifyPopJwt(proof, {
      audience: env().ISSUER_ORIGIN,
      nonce: offer.cNonce,
      now,
    }).catch((e: unknown) => {
      throw e instanceof SdJwtError ? new ApiError("BAD_PROOF") : e;
    });

    const vct = credential.vct as VctId;
    const { kid, privateJwk } = await getCurrentSigningKey();
    const [list] = await tx
      .select({ uri: statusLists.uri })
      .from(statusLists)
      .where(eq(statusLists.id, credential.statusListId));
    const sdJwt = await issueSdJwtVc({
      issuer: env().ISSUER_ORIGIN,
      vct,
      claims: credential.claims,
      holderPublicJwk: holder,
      statusIdx: credential.statusIdx,
      statusUri: list!.uri,
      issuerPrivateJwk: privateJwk,
      issuerKid: kid,
      now,
    });
    // `exp` of the credential: start of the UTC day plus the validity (§5.3).
    const expiresAt = new Date((Math.floor(now / 86_400) + VALIDITY_DAYS[vct]) * DAY_MS);
    await tx
      .update(offers)
      .set({ state: "REDEEMED", redeemedAt: sql`now()`, cNonce: null })
      .where(eq(offers.id, offerId));
    await tx
      .update(credentials)
      .set({
        state: "ISSUED",
        issuedAt: sql`now()`,
        expiresAt,
        holderThumbprint: await thumbprint(holder),
      })
      .where(eq(credentials.id, credential.id));
    return { credential: sdJwt, vct, expiresAt: expiresAt.toISOString() };
  });
