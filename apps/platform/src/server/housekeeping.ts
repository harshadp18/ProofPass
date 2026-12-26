/** Daily clean-up (SPEC §7.3). Correct behaviour never depends on it. */
import { and, eq, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { holderSessions, rateLimits, sessions, verificationRequests as r } from "@/db/schema";
import { audit } from "./audit";
import { expireRequests } from "./requests";

export async function housekeeping(): Promise<Record<string, number>> {
  const released = await db()
    .update(r)
    .set({ state: "PENDING", verifyingUntil: null })
    .where(and(eq(r.state, "VERIFYING"), lt(r.verifyingUntil, sql`now()`)))
    .returning({ id: r.id });
  const expired = await db().transaction((tx) => expireRequests(tx));
  await db()
    .update(r)
    .set({ nonce: null })
    .where(
      and(inArray(r.state, ["COMPLETED", "DECLINED", "CANCELLED", "EXPIRED"]), isNotNull(r.nonce)),
    );
  const deleted = await db()
    .delete(r)
    .where(lt(r.createdAt, sql`now() - interval '30 days'`))
    .returning({ id: r.id });
  await db()
    .update(r)
    .set({ siteOrigin: null, clientState: null })
    .where(
      and(
        lt(r.createdAt, sql`now() - interval '24 hours'`),
        or(isNotNull(r.siteOrigin), isNotNull(r.clientState)),
      ),
    );
  await db()
    .delete(sessions)
    .where(
      or(
        lt(sessions.expiresAt, sql`now()`),
        lt(sessions.lastSeenAt, sql`now() - interval '30 minutes'`),
      ),
    );
  await db().delete(holderSessions).where(lt(holderSessions.expiresAt, sql`now()`));
  await db().delete(rateLimits).where(lt(rateLimits.windowStart, sql`now() - interval '1 day'`));
  const summary = { released: released.length, expired, deleted: deleted.length };
  await audit({ actorId: null, action: "HOUSEKEEPING", details: summary });
  return summary;
}
