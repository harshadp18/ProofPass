/** Daily clean-up (SPEC §7.3). Correct behaviour never depends on it. */
import { lt, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { rateLimits, sessions, walletLinks } from "@/db/schema";
import { audit } from "./audit";
import { expireOffers } from "./offers";
import { resignExpiringLists } from "./status-lists";

export async function housekeeping(): Promise<Record<string, number>> {
  const expired = await db().transaction((tx) => expireOffers(tx));
  await db()
    .delete(sessions)
    .where(
      or(
        lt(sessions.expiresAt, sql`now()`),
        lt(sessions.lastSeenAt, sql`now() - interval '30 minutes'`),
      ),
    );
  await db().delete(rateLimits).where(lt(rateLimits.windowStart, sql`now() - interval '1 day'`));
  await db()
    .delete(walletLinks)
    .where(
      lt(
        sql`coalesce(${walletLinks.lastSeenAt}, ${walletLinks.createdAt})`,
        sql`now() - interval '180 days'`,
      ),
    );
  const summary = { offersExpired: expired, listsSigned: await resignExpiringLists() };
  await audit({ actorId: null, action: "HOUSEKEEPING", details: summary });
  return summary;
}
