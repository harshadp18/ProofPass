import { AttestationsResponse } from "@proofpass/core/api/bridge";
import type { CredentialsResponse } from "@proofpass/core/api/issuer";
import { ApiError, apiFetch } from "./api-client";

type Attestation = AttestationsResponse["items"][number];
type Credential = CredentialsResponse["items"][number];
/** A row of the credentials table; the bridge has no channel. */
export type CredentialRow = Omit<Credential, "channel"> & {
  channel: Credential["channel"] | null;
};

export const attestationPage = (cursor: string): Promise<AttestationsResponse> =>
  apiFetch(`/api/v1/attestations${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, {
    schema: AttestationsResponse,
  });

/** The bridge knows no person: the id takes the place of the member (SPEC §10.2). */
export const attestationRow = (a: Attestation): CredentialRow => ({
  id: a.credentialId,
  member: { displayName: `Document ${a.credentialId.slice(0, 8)}`, memberRef: a.credentialId },
  vct: a.vct,
  state: a.state,
  channel: null,
  issuedAt: a.createdAt,
  expiresAt: a.expiresAt,
});

/** One attestation. The API has only the list (SPEC §8.1.9). */
export async function findAttestation(id: string) {
  for (let cursor: string | null = ""; cursor !== null; ) {
    const page: AttestationsResponse = await attestationPage(cursor);
    const found = page.items.find((a) => a.credentialId === id);
    if (found)
      return {
        ...attestationRow(found),
        claims: {} as Record<string, never>,
        statusIdx: found.statusIndex,
        anchorTx: found.anchorTx,
        offer: null,
      };
    cursor = page.nextCursor;
  }
  throw new ApiError(404, "NOT_FOUND", "Not found");
}
