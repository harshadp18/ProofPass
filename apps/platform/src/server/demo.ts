/** Guarded demo reset (SPEC §9.20). Keeps users, verifiers, issuers, policies, encrypted wallets and the audit log. */
import { db } from "@/db/client";
import { verificationEvents, verificationRequests } from "@/db/schema";
import { audit } from "./audit";

export async function resetDemo(actorId: string): Promise<void> {
  await db().transaction(async (tx) => {
    await tx.delete(verificationEvents);
    await tx.delete(verificationRequests);
    await audit({ actorId, action: "DEMO_RESET" }, tx);
  });
}
