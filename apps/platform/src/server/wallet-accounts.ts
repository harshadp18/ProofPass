/** Wallet accounts and the inbox they poll (DV-52). A request is delivered, never a push message. */
import { mailboxHash } from "@proofpass/core";
import { MailboxSecretHeader } from "@proofpass/core/api/issuer";
import type { WalletInboxResponse } from "@proofpass/core/api/platform";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { verificationRequests as r, verifiers, walletAccounts } from "@/db/schema";
import { ApiError } from "./http";
import { isOpen } from "./requests";

const MAX_ITEMS = 20;

export async function readInbox(secret: string | null): Promise<WalletInboxResponse> {
  const parsed = MailboxSecretHeader.safeParse(secret);
  if (!parsed.success) throw new ApiError("BAD_MAILBOX");
  const [account] = await db()
    .select()
    .from(walletAccounts)
    .where(eq(walletAccounts.secretHash, await mailboxHash(parsed.data)));
  if (!account) throw new ApiError("BAD_MAILBOX");
  const rows = await db()
    .select({
      requestId: r.id,
      verifierName: verifiers.name,
      verifierDomain: verifiers.domain,
      purpose: r.purpose,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
    })
    .from(r)
    .innerJoin(verifiers, eq(verifiers.id, r.verifierId))
    .where(
      and(
        eq(r.walletAccountId, account.id),
        isOpen,
        gt(r.expiresAt, sql`now()`),
        eq(verifiers.state, "ACTIVE"),
      ),
    )
    .orderBy(desc(r.createdAt))
    .limit(MAX_ITEMS);
  return {
    issuerOrigins: [account.issuerOrigin],
    requests: rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    })),
  };
}
