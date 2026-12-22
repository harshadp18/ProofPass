/** Requests of the browser extension (SPEC §8.2.6, F-29). No session and no API key. */
import { secretHashHex, timingSafeEqualStr } from "@proofpass/core";
import type {
  ExtCreateRequest,
  ExtCreateResponse,
  ExtResultResponse,
} from "@proofpass/core/api/extension";
import { findExtSite } from "@proofpass/core/ext/sites";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { auditLog, verificationRequests, verifiers } from "@/db/schema";
import { audit } from "./audit";
import { ApiError } from "./http";
import { receiptFor } from "./receipts";
import { insertRequest, loadRequest, visibleState } from "./requests";

/** A receipt can be fetched for this long after the answer. */
const RESULT_SECONDS = 120;

export async function createExtRequest(body: ExtCreateRequest): Promise<ExtCreateResponse> {
  const site = findExtSite(body.adapterId, body.siteOrigin);
  if (!site) throw new ApiError("EXT_SITE_NOT_ALLOWED");
  const [verifier] = await db()
    .select({ id: verifiers.id, state: verifiers.state })
    .from(verifiers)
    .where(eq(verifiers.kind, "SYSTEM"));
  if (verifier?.state !== "ACTIVE") throw new ApiError("VERIFIER_NOT_ACTIVE");
  const { requestId, walletUrl, expiresAt } = await insertRequest(
    verifier.id,
    site.policyId,
    [],
    {
      channel: "EXTENSION",
      siteOrigin: site.origin,
      clientState: body.state,
      nonceHash: body.nonceHash,
    },
    (tx, id) =>
      audit(
        {
          actorId: null,
          action: "EXTENSION_REQUEST_CREATED",
          target: id,
          details: { adapterId: site.adapterId },
        },
        tx,
      ),
  );
  return { requestId, walletUrl, expiresAt };
}

/** The nonce proves that the caller is the one who started the flow. */
export async function extResult(id: string, nonce: string): Promise<ExtResultResponse> {
  const row = await loadRequest(id);
  const nonceHash = await secretHashHex(nonce);
  if (row.channel !== "EXTENSION" || !timingSafeEqualStr(nonceHash, row.nonceHash!))
    throw new ApiError("NOT_FOUND");
  if (row.completedAt && Date.now() > row.completedAt.getTime() + RESULT_SECONDS * 1000)
    throw new ApiError("REQUEST_EXPIRED");
  const receipt = await receiptFor(row, "");
  if (receipt) await auditFirstReceipt(id);
  return { state: visibleState(row), receipt };
}

const auditFirstReceipt = (id: string) =>
  db().transaction(async (tx) => {
    // The row lock keeps two calls at the same moment from writing two rows.
    await tx
      .select({ id: verificationRequests.id })
      .from(verificationRequests)
      .where(eq(verificationRequests.id, id))
      .for("update");
    const action = "EXTENSION_RECEIPT_ISSUED";
    const written = await tx
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(and(eq(auditLog.action, action), eq(auditLog.target, id)))
      .limit(1);
    if (written.length === 0) await audit({ actorId: null, action, target: id }, tx);
  });
