/** Verification Receipts (SPEC §5.15): the platform's verdict, signed for the site that asked. */
import { signReceipt } from "@proofpass/core/receipt";
import { env } from "@/env";
import type { RequestRow } from "./requests";

/** Null until the holder has answered. Every call signs a fresh receipt with the same content. */
export async function receiptFor(row: RequestRow, verifierDomain: string): Promise<string | null> {
  if (row.state !== "COMPLETED" && row.state !== "DECLINED") return null;
  return signReceipt(
    {
      iss: env().PLATFORM_ORIGIN,
      aud: row.channel === "EXTENSION" ? row.siteOrigin! : `https://${verifierDomain}`,
      jti: row.id,
      channel: row.channel,
      policy: { id: row.policyId, version: row.policyVersion, policyHash: row.policyHash },
      outcome: row.outcome!,
      code: row.outcomeCode!,
      disclosedClaims: row.disclosedClaims ?? {},
      assurance: row.assurance,
      evidence: row.evidence,
      nonceHash: row.nonceHash,
    },
    { privateJwk: env().PLATFORM_RECEIPT_PRIVATE_JWK, now: Math.floor(Date.now() / 1000) },
  );
}
