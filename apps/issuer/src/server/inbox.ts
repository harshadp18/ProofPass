/** Mailboxes of linked wallets (SPEC F-24, §8.1.8). */
import { CLAIM_NAMES, mailboxHash, VCT_DISPLAY_NAMES, type VctId } from "@proofpass/core";
import { MailboxSecretHeader, type InboxResponse } from "@proofpass/core/api/issuer";
import { and, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db, type Tx } from "@/db/client";
import { credentials, offers, walletLinks } from "@/db/schema";
import { env } from "@/env";
import { ApiError } from "./http";

const MAX_ITEMS = 20;

/** The member behind a mailbox secret, or null. */
export async function memberOfMailbox(secret: string | null, tx?: Tx): Promise<string | null> {
  const parsed = MailboxSecretHeader.safeParse(secret);
  if (!parsed.success) return null;
  const [link] = await (tx ?? db())
    .select({ memberId: walletLinks.memberId })
    .from(walletLinks)
    .where(eq(walletLinks.secretHash, await mailboxHash(parsed.data)));
  return link?.memberId ?? null;
}

/** Every open offer of the linked member, also one that was made as an invite link (DV-52). */
export async function readInbox(secret: string | null): Promise<InboxResponse> {
  const memberId = await memberOfMailbox(secret);
  if (!memberId) throw new ApiError("BAD_MAILBOX");
  await db()
    .update(walletLinks)
    .set({ lastSeenAt: sql`now()` })
    .where(
      and(
        eq(walletLinks.secretHash, await mailboxHash(secret!)),
        or(isNull(walletLinks.lastSeenAt), lt(walletLinks.lastSeenAt, sql`now() - interval '1 minute'`)),
      ),
    );
  const rows = await db()
    .select({
      offerId: offers.id,
      vct: credentials.vct,
      claims: credentials.claims,
      createdAt: offers.createdAt,
      expiresAt: offers.expiresAt,
    })
    .from(offers)
    .innerJoin(credentials, eq(credentials.id, offers.credentialId))
    .where(
      and(
        eq(credentials.memberId, memberId),
        eq(offers.state, "OPEN"),
        inArray(offers.channel, ["DIGITAL", "DIRECT"]),
        gt(offers.expiresAt, sql`now()`),
      ),
    )
    .orderBy(desc(offers.createdAt))
    .limit(MAX_ITEMS);
  return {
    issuer: { name: env().ISSUER_DISPLAY_NAME, origin: env().ISSUER_ORIGIN },
    items: rows.map(({ claims, vct, ...row }) => ({
      offerId: row.offerId,
      vct: vct as VctId,
      vctDisplayName: VCT_DISPLAY_NAMES[vct as VctId],
      claimNames: CLAIM_NAMES[vct as VctId].filter((name) => name in claims),
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    })),
  };
}
