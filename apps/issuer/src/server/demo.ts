/** Guarded demo reset (SPEC §9.20). Keeps keys, members, their wallet accounts and the audit log. */
import { db } from "@/db/client";
import { attestedCredentials, credentials, offers, statusLists } from "@/db/schema";
import { audit } from "./audit";
import { updateStatusList } from "./status-lists";

export async function resetDemo(adminId: string): Promise<void> {
  await db().transaction(async (tx) => {
    for (const { id } of await tx.select({ id: statusLists.id }).from(statusLists))
      await updateStatusList(tx, id, (bytes) => bytes.fill(0));
    await tx.delete(offers);
    await tx.delete(credentials);
    await tx.delete(attestedCredentials);
    await audit({ actorId: adminId, action: "DEMO_RESET" }, tx);
  });
}
