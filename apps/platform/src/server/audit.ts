import type { PlatformAuditAction } from "@proofpass/core/api/audit";
import { db, type Tx } from "@/db/client";
import { auditLog } from "@/db/schema";

/** `details` never holds a secret, code, claim value or document content. */
export async function audit(
  entry: {
    actorId: string | null;
    action: PlatformAuditAction;
    target?: string;
    details?: Record<string, unknown>;
  },
  tx?: Tx,
): Promise<void> {
  await (tx ?? db()).insert(auditLog).values(entry);
}
