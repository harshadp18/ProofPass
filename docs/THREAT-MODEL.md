# Threat model

From SPEC §11.3 and §11.4, as built.

## Threats

| Threat | Mitigation | Residual risk |
|---|---|---|
| Fake issuer | Platform-admin registration, onchain registry, key thumbprint checks (steps 5–9) | A malicious platform admin could register a fake issuer (see admin row) |
| Fake verifier / phishing QR | Admin-approved verifiers, verified domain shown, wallet origin rules, policy check before consent (F-13, §9.8) | A holder who ignores warnings can still approve; lookalike domains are flagged only for punycode |
| Stolen or copied wallet storage | AES-256-GCM vault, PBKDF2 600k (1,000k for a synced wallet), holder binding prevents use without the key | Offline guessing of weak passphrases; passphrase policy reduces but does not remove this |
| Somebody copies the browser profile, or uses the computer, while a wallet is open or was not locked (DV-81) | The wallet key on disk is encrypted with a secret of this tab, which only its `sessionStorage` holds. Both go at a lock, after 5 idle minutes and at the sign-out; a new or copied tab starts locked | A browser may write `sessionStorage` to the disk to restore tabs. Until the wallet is locked, and after a crash or a closed browser until the next visit to the wallet, a full copy of the profile can contain both halves and then opens the wallet **without the passphrase**. The 5 minutes are checked by ProofPass, not by the encryption. Lock the wallet on a shared computer |
| Malicious QR request (tampered fields) | Request data fetched from the platform by ID, policy hash checked, `responseUri` computed by the wallet | — |
| Replayed presentation | Nonce, audience, KB-JWT freshness, `VERIFYING` lock, single finalisation | — |
| Compromised issuer signing key | `markKeyCompromised`, issuer suspension (§6.6) | Credentials signed before detection are accepted until the key is marked |
| Malicious issuer endpoint (SSRF, huge or slow responses) | safeFetch: registered origin only, IP range checks at connect time, no redirects, size and time limits | — |
| Database compromise (runtime credential) | Separate runtime roles without DDL, minimal stored data, no holder identifiers, hashed codes | Verification results of the last 30 days are exposed |
| Somebody gets the encrypted wallets from the server, also the operator (DV-80) | The content is encrypted in the browser; the server never gets the passphrase or a key that opens it. Usernames are stored as a keyed hash | Offline guessing of weak passphrases, one million PBKDF2 rounds for each guess. Whoever has the database **and** `VAULT_INDEX_SECRET` can also test whether a username exists |
| The platform sends a changed script to the wallet | Nonce CSP, public source code | As for every web app, the page that encrypts comes from the platform. A malicious platform could read the passphrase at the next login. End-to-end encryption protects against a stolen database, not against that |
| Somebody guesses the passphrase of a synced wallet online | 10 wrong tries in 15 minutes for a name from one address, 100 an hour for a name, 50 in 15 minutes for an address; the same answer for an unknown name | A weak passphrase; somebody can block a name on purpose for an hour (`KNOWN-LIMITATIONS.md`) |
| The server returns an old, changed or foreign copy of a wallet | Id, version and place are authenticated with the content; a version older than the last one is refused; `x-vault-id` prevents a write into another wallet | On a new device there is nothing to compare with: it accepts the newest copy that the server shows. A device that never comes online again does not learn of a new passphrase |
| A stolen session cookie of a vault | `HttpOnly`, `SameSite=Strict`, only for `/api/v1/vault`, 1 hour, at most 12; ends with a new passphrase | The thief can read the encrypted copy and overwrite it, not open it. The last five versions are kept |
| XSS in the wallet | Nonce CSP, no inline scripts, React escaping, no `dangerouslySetInnerHTML`, dependency audit (`pnpm audit --prod` in Phase 8) | While unlocked, also after a reload, injected script could sign presentations and read both halves of the key (DV-81) |
| Malicious or careless administrator | Least-privilege roles, audit log, delayed two-step admin transfer on the contract | Admins remain trusted; no two-person control |
| Compromised platform app | Cannot forge credentials or issuer signatures; cannot read the stored wallets | Can show a false result to a verifier, register fake issuers, or approve fake verifiers |
| Compromised issuer app | Limited to its own credentials; platform still checks onchain key authorisation | Can issue false credentials for that issuer until suspended |
| Compromised holder device | — | Outside ProofPass's protection; a compromised device undermines the wallet |
| Chain RPC unavailable or lying | Two providers with fallback; fail closed as UNABLE_TO_VERIFY | A single malicious RPC could return wrong data; mitigated only by provider choice |
| Stolen verifier API key | Hashed storage, revocation, rate limits, key works only for that verifier's requests, holder consent still required | A thief can create requests in the verifier's name until the key is revoked |
| Someone asks for the inbox of another person | The inbox needs the secret derived from the password; 120 requests a minute; the server stores only a hash | A weak password can be guessed. The inbox shows only which checks and offers are open; a credential still goes to whoever redeems the offer first |
| Somebody sends unwanted requests to a wallet email | Only approved verifiers can create requests; the consent screen shows the verified name and domain; nothing is shared without approval | Unwanted entries in the Inbox until they expire |
| Someone uploads another person's Aadhaar QR or marksheet | Clear label (D-28); assurance level visible to verifiers; consent text; rate limits | **Not prevented.** Needs face match or OTP (roadmap). The main limitation of F-26 and F-27 |
| Forged marksheet signed with a personal certificate from a licensed CA | Marks and degrees come only from a listed organisation with a document signer certificate (D-29, DV-68). A certificate of a person is refused; one of another organisation gives a "Signed document" without marks | A mistake in the list; an authority that issues a certificate with the name of a listed organisation to somebody else |
| Forged DigiLocker file | The signer must be a document signer certificate of the organisation of DigiLocker with a complete chain to a pinned CCA India root (DV-68); signature, digest and whole-file coverage are checked | If that key is stolen, files are accepted until the certificate expires or the entry is removed |
| Two documents with the same SHA-1 digest, in the two older PDF formats | SHA-1 is accepted there for the document digest only, never in a certificate (DV-68) | Somebody who chooses the content before the signer signs it could prepare such a pair |
| Picture of a marksheet with a copied or invented QR code | Only a signature with a known key is accepted; a link in a code is never opened (DV-66) | — |
| Somebody signs up as an admin | An access code of the deployment, compared in constant time; 5 attempts an hour for each address; closed without a code | Whoever learns the code can create an admin |
| Somebody signs up as a well-known organisation | One account for each domain, proof by DNS or a file, approval by an admin | An admin who approves without care; a similar name on another domain |
| Altered QR or PDF | Signature check before parsing; whole-file rule | — |
| Signer certificate revoked, or a stolen signer key | — | Not detected: no CRL/OCSP check in this build |
| Decompression bomb, hostile PDF | 16 KB output cap; size, page and text limits; on the bridge, server-only parsing (pdf.js 6.5 contains no `eval`, DV-47). In the wallet the Aadhaar PDF is read in a worker without access to the vault | A parser bug in `pdfjs-dist`, `zxing-wasm` or `pkijs`; the bridge holds no documents and its database has no personal data |
| Test key misused | Loaded only in demo mode; `TEST` evidence signed in and rejected elsewhere | Anyone with the repo can mint clearly marked test credentials on the demo deployment |
| Hostile web page attacks the extension | Trusted-click check, origin from the browser, no page messaging, shadow DOM, strict finish check | A page can imitate the button's look; the wallet's consent screen still shows the true requester |
| Fake "ext-done" page or stolen `state` | Tab id, origin, path and `rid` must match; the result needs the secret `nonce` | — |
| Script calls the extension endpoints directly | Fixed site list, rate limits, holder approval still required | Wasted requests |
| User removes or bypasses the extension | "Yes" on the website is disabled while the extension runs (DV-55) | A user can remove or switch off the extension. It is a demonstration, not an access control for the site |
| Photocopied or photographed paper certificate | Claim is first-come and one-time; check page shows no personal data; details need the claim code | Whoever holds a copy with the code first can claim it (§11.5) |

## Trust boundaries and authority

| Item | Authoritative source | Can change it |
|---|---|---|
| Issuer identity and trust | Onchain `IssuerRegistry` (mirrored in `platform.issuers`) | Platform admin (register, suspend), issuer controller (own keys) |
| Issuer signing keys | Issuer metadata endpoint, authorised by onchain thumbprints | Issuer app + controller wallet |
| Credential status | Issuer status list (optionally anchored onchain, F-22) | Issuer app |
| Verifier identity | `platform.verifiers` | Platform admin, verifier (domain proof) |
| Verification request state and results | `platform.verification_requests` | Platform app only |
| Policies | `platform.policies` (seeded) | Seed/migration only |
| Credentials and holder keys | Holder's wallet; the copy on the server is only a store (DV-80) | Holder |
| Contract calls | Platform app (`registerIssuer`, `setIssuerActive`, `setIssuerController`, admin-side `markKeyCompromised`); issuer app (`addKey`, `retireKey`, `markKeyCompromised`, `setStatusAnchor`) | — |
| Database schemas | `pp_issuer` → `issuer` only; `pp_platform` → `platform` only; `pp_migrator` → both, migrations and seed only | — |
