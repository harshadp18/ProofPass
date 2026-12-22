# State machines

From SPEC §7.4, as built.

**Verification request (platform)**

| From | Event | To | Effect |
|---|---|---|---|
| — | verifier creates | `PENDING` | nonce generated, `CREATED` event |
| `PENDING` | presentation passes steps 1–17, acquired | `VERIFYING` | `verifying_until = now() + 30 s`, `attempts + 1`, `SUBMITTED` event |
| `VERIFYING` | steps 19–22 produce VERIFIED, REJECTED or INCOMPLETE | `COMPLETED` | outcome stored, nonce nulled, `COMPLETED` event |
| `VERIFYING` | step 19 UNABLE_TO_VERIFY | `PENDING` | `last_error_code` set, lock cleared, `UNABLE` event |
| `VERIFYING` | lock expires (crash) | `PENDING` | lock cleared |
| `PENDING` | holder leaves the page | stays `PENDING` | none; the request waits in the Inbox of the wallet until `expires_at` |
| `PENDING` | holder declines | `DECLINED` | outcome INCOMPLETE / `HOLDER_DECLINED`, nonce nulled |
| `PENDING` | verifier cancels, or verifier suspended | `CANCELLED` | nonce nulled |
| `PENDING` | `expires_at` passes | `EXPIRED` | nonce nulled |
| `PENDING` | presentation rejected at steps 1–17 | stays `PENDING` | `last_error_code` set, `REJECTED_ATTEMPT` event |
| `PENDING` | 4th acquisition attempt | stays `PENDING` | response `REQUEST_ATTEMPTS_EXHAUSTED`; the request can only expire or be cancelled |

`COMPLETED`, `DECLINED`, `CANCELLED`, `EXPIRED` are terminal.

**Bridge credential (issuer, `attested_credentials`)**: created as `ISSUED`; `ISSUED ↔ SUSPENDED`; `ISSUED → REVOKED`, `SUSPENDED → REVOKED`. Same status values as below. There is no `OFFERED` state, because the credential is returned in the same response.

**Offer (issuer)**: `OPEN → REDEEMED` (successful redeem), `OPEN → EXPIRED` (time), `OPEN → CANCELLED` (admin), `OPEN → LOCKED` (5 failed codes). Terminal: all except `OPEN`.

**Credential (issuer)**: `OFFERED → ISSUED` (redeem), `OFFERED → OFFER_EXPIRED` (offer expired or cancelled), `OFFERED → LOCKED` (offer locked), `ISSUED → SUSPENDED`, `SUSPENDED → ISSUED` (reinstate), `ISSUED → REVOKED`, `SUSPENDED → REVOKED`. `REVOKED` is permanent. Status list value: `ISSUED = 0`, `REVOKED = 1`, `SUSPENDED = 2`; `OFFERED`, `OFFER_EXPIRED` and `LOCKED` credentials keep value 0 but were never issued, so no presentation can reference them.

**Signing key (issuer DB, mirrors §6.1)**: `PENDING → ACTIVE` (onchain add confirmed), `PENDING → deleted` (onchain add failed), `ACTIVE → RETIRED`, `ACTIVE → COMPROMISED`, `RETIRED → COMPROMISED`. Never back to `ACTIVE`.

**Verifier (platform)**: `PENDING_DOMAIN → PENDING_APPROVAL` (domain verified), `PENDING_APPROVAL → ACTIVE` (admin), `ACTIVE → SUSPENDED` (admin), `SUSPENDED → ACTIVE` (admin approve again). Seeded demo verifier starts `ACTIVE`.

**Issuer (platform)**: `PENDING → ACTIVE` (onchain registration confirmed; row deleted if it fails), `ACTIVE ↔ SUSPENDED` (admin, onchain `setIssuerActive` confirmed first).

**Link between a request and a wallet account (`wallet_account_id`, DV-52)**: set only when the verifier enters a wallet email, and only while the request is `PENDING` or `VERIFYING`. Every change to a terminal state sets it to null in the same statement; a database check enforces this.

**Not built (T2)**: verifier self-registration (`PENDING_DOMAIN`), key rotation from the portal, paper certificates.
