# ProofPass — Implementation Specification and Build Blueprint (v4.2)

**Audience:** Claude Code and the two engineers building ProofPass.
**Status:** Authoritative. Supersedes spec v4.1 FINAL, v4.0 and the PRD v3 for every implementation detail. Where any earlier document disagrees with this spec, this spec wins. Change history: §0.5 (v4.2) and §0.6 (v4.1).
**Problem statement (ChainShift 2026, PS-04 Identity, privacy and credentials):** "Students and workers share full documents just to prove one fact. Build a credential system where colleges, employers or communities issue verifiable credentials, and users prove facts (age, degree, membership) without revealing everything."
**Product in one line:** ProofPass lets colleges, employers and communities issue signed credentials that anyone can verify against an onchain issuer registry on Base, while the holder shares only the one fact that is asked for (for example "over 18", "has a degree", "is a member").
**Build window:** 20–25 December 2026. Code freeze 25 December 18:00 IST.
**Network:** Base Sepolia (chain ID `84532`).

---

# 0. How to use this document

## 0.1 Rules for Claude Code

1. Implement exactly what is written. The words **MUST**, **MUST NOT**, **SHOULD** and **MAY** have their RFC 2119 meaning.
2. Decisions in §0.3 are final. Do not substitute libraries, algorithms, routes or schemas. If something is impossible as written, stop, write the problem in `docs/DEVIATIONS.md` with the reason, and implement the smallest change that keeps every security rule in §11.
3. Build phase by phase (§13). Do not start a phase until every verification check of the previous phase passes.
4. Never log, print, persist outside the specified tables, or return in an API response: private keys, passphrases, nonces of completed requests, offer codes, claim codes, session tokens, full credentials, or presentations.
5. All code is TypeScript in strict mode, except the smart contract (Solidity).
6. Every API input is validated with the Zod schema named in §8 before any other logic runs.
7. Every new function in `packages/core` gets a unit test in the same phase.

## 0.2 Glossary

| Term | Meaning |
|---|---|
| Issuer | An organisation that issues credentials: a college, an employer or a community (its **issuer kind**, D-19). Each issuer runs its own deployment of the **issuer app** on its own `ISSUER_ORIGIN` and signs credentials. |
| Issuer kind | `COLLEGE`, `EMPLOYER` or `COMMUNITY` (env `ISSUER_KIND`). Decides which credential types an issuer may issue (§5.2) and the portal wording. |
| Holder | The person who receives credentials: a student, an employee or a community member. Uses the **wallet** (part of the platform app) in a phone or laptop browser. No server account. |
| Member | An issuer's record of a person it can issue to (table `issuer.members`): a student of a college, an employee of an employer or a member of a community. |
| Verifier | An organisation that checks a claim. Uses the **verifier portal** (part of the platform app) or calls the platform from its own website with an **API key** (F-25). |
| Partner site | A third-party website that asks for a proof through the verifier API (demo: "Demo Cinema", `apps/partner`, F-25). |
| Platform admin | Operates ProofPass. Approves issuers and verifiers; owns the registry contract admin role. |
| Platform app | Next.js app on `PLATFORM_ORIGIN`: wallet, verifier portal, admin portal, platform API. |
| Issuer app | Next.js app on `ISSUER_ORIGIN`: issuer portal, issuer API, issuer metadata, status lists, paper check page, wallet mailbox. One deployment per issuer. |
| Credential | An SD-JWT VC (§5) signed by the issuer and bound to a holder key. |
| Presentation | SD-JWT + chosen disclosures + Key Binding JWT, created by the wallet for one request. |
| Request | A one-time verification request created by a verifier from a policy. |
| Policy | A predefined rule set mapping a purpose to required, optional and forbidden claims (Purpose-to-Proof). |
| Offer | A one-time issuance offer that a holder redeems to receive a credential. Channels: `DIGITAL` (invite link), `DIRECT` (delivered to a linked wallet's mailbox, F-24), `PAPER` (printed certificate, F-16). |
| Mailbox | A random secret that a wallet registers with one issuer after its first credential from that issuer, so that later offers can be delivered directly (F-24, D-09a). |
| Paper document | A printed certificate carrying a QR code and a claim code that point to an offer with channel `PAPER`. |

## 0.3 Final decisions (decision records)

| ID | Decision | Reason |
|---|---|---|
| D-01 | Product is a responsive website with an installable PWA wallet. No native app. | Wallet uses WebCrypto and IndexedDB in the browser; no app-store work. |
| D-02 | Two Next.js apps: `apps/platform` and `apps/issuer`, deployed as two Vercel projects on two origins. | Issuer keys and metadata must sit behind a different origin than the verifier, or issuer resolution proves nothing. |
| D-03 | Credential format: SD-JWT VC, header `typ: dc+sd-jwt` **only** (constant `SD_JWT_VC_TYP` in `packages/core/src/vct.ts`, used by both issuer and verifier; `vc+sd-jwt` and every other value is rejected), algorithm ES256 only. Core SD-JWT mechanics follow RFC 9901. SD-JWT VC profile pinned to `draft-ietf-oauth-sd-jwt-vc-28`. | One profile, enforced identically on both sides. |
| D-04 | **Library first, behind a gate.** In the first 2 hours of Phase 1, run gate tests G-01 to G-08 (§5.13) against the maintained `@sd-jwt` TypeScript packages (SD-JWT VC package plus its Node and browser hashing/signing helpers, names as given in the library's own documentation at install time). If every gate test passes, `packages/core/src/sdjwt/*` wraps the library. If any fails, implement §5.4–§5.6 directly on `jose` + WebCrypto, and keep the library as an interoperability cross-check. Either way, the behaviour in §5.4–§5.6 is mandatory and tested by the same vectors; ProofPass-specific logic (verification order, registry, status, policy, consent, receipts) is always our own code. Record the gate result in `docs/DEVIATIONS.md`. | Avoid re-implementing protocol machinery when a maintained implementation meets the profile; keep a specified fallback. |
| D-05 | Status mechanism: IETF Token Status List (`draft-ietf-oauth-status-list`), revision pinned in Phase 0 to the latest published revision and recorded in `docs/VERSIONS.md`. 2 bits per entry, 16,384 entries per list. Phase 1 task S-PIN (§5.7.0) checks every detail of §5.7 against the pinned revision before coding. | Native status mechanism for SD-JWT VC; supports revoked and suspended. |
| D-06 | Onchain: one contract `IssuerRegistry` on Base Sepolia storing issuers, key thumbprints and status-list anchors. No personal data onchain. | Public, tamper-evident issuer trust. |
| D-07 | Holder key protection: exportable ECDSA P-256 keys stored only inside an AES-256-GCM encrypted vault whose key is derived from the passphrase with PBKDF2-SHA-256 (600,000 iterations, parameters stored with the vault). Private keys are imported into WebCrypto only for the duration of one signing operation and the `CryptoKey` reference is dropped afterwards. This is **not** hardware-backed and **not** XSS-proof: script running in the wallet origin while the vault is unlocked can use the keys. Losing the passphrase or the browser storage permanently loses the credentials (re-issue required). | A non-exportable key cannot be wrapped by the passphrase, so the lock would be cosmetic; with this design nothing can sign while locked. |
| D-08 | Fresh holder key per credential. | Reduces cross-credential linkability. |
| D-09 | Holder activity and receipts are stored only in the wallet (IndexedDB). The server stores verifier-side events with no holder identifier. | Prevents the platform from linking holders to verifiers. |
| D-09a | An **issuer** MAY store a pseudonymous mailbox hash linked to a member it has already issued a credential to (`issuer.wallet_links`, F-24). The **platform** never sees mailbox secrets or hashes. | The issuer already knows the member and the holder key it issued to; direct delivery adds no new linkage on the platform. |
| D-10 | No AI or ML anywhere. Policy evaluation is deterministic code. Decoding a QR code from a photo (F-16) is deterministic image decoding by `qr-scanner`, not OCR. | Predictable, auditable checks. |
| D-11 | Authentication for issuer admins, verifiers and platform admins: email + password (scrypt), opaque session cookie. No third-party auth. | No external dependency. |
| D-12 | Database: PostgreSQL 16. Database `proofpass` holds schemas `platform` and `issuer` (the College issuer). Every further issuer deployment (D-19) uses its own database (`proofpass_corp`, `proofpass_club`) containing only schema `issuer`. Drizzle ORM. | Logical separation; each issuer's data stays in its own database. |
| D-13 | Verification is synchronous inside the presentation POST. Requests have a lifecycle `state` separate from the verification `outcome` (§7.4). A request is acquired atomically (`PENDING → VERIFYING`) only after the holder proof for its nonce has verified, finalised (`COMPLETED`) only after every check has run, and returned to `PENDING` when a dependency is unavailable. Verifier UI polls every 1,500 ms. | Retry after outages, one success per request, no double verification. |
| D-14 | Security invariants (signature, holder binding, issuer trust, expiry, status, one-time use) are hard-coded and MUST NOT be configurable by policy. | One bad policy cannot disable security. |
| D-15 | Content Security Policy uses a per-request nonce for scripts (`'nonce-…' 'strict-dynamic'`, no `'unsafe-inline'` for scripts) on both apps, enforced from Phase 7a; report-only before that (§4.3). | XSS protection matters most in a wallet that signs. |
| D-16 | Rate-limit subjects that contain an IP address store only `HMAC-SHA256(RATE_LIMIT_SECRET, ip)` (hex, first 32 chars). Raw IPs are never stored. | Avoid storing network identifiers. |
| D-17 | Database access uses three roles: `pp_migrator` (owns both schemas, used only by migration and seed commands), `pp_issuer` and `pp_platform` (runtime, data manipulation only on their own schema). | Limits damage if a runtime credential leaks. |
| D-18 | Admin actions in both apps are written to an append-only `audit_log` table. | Accountability for privileged actions. |
| D-19 | **Multi-issuer.** One issuer codebase (`apps/issuer`) is deployed once per organisation. `ISSUER_KIND` (`COLLEGE`, `EMPLOYER`, `COMMUNITY`) selects the allowed credential types and portal wording. Demo issuers: Demo College of Engineering (P0), Demo Corp Technologies (employer, P1), Demo Builders Club (community, P1). Each has its own origin, signing key, database and onchain registration. | Matches PS-04 ("colleges, employers or communities") with no second code base. |
| D-20 | **Credential types and age facts.** Five types: student enrolment, semester result, degree, employment, membership (§5.2). Enrolment, employment and membership carry `ageOver18` and `ageOver21` booleans computed by the issuer at issuance from the member's birth date. The birth date itself is never put in a credential. | "Prove age without revealing everything" with standard SD-JWT selective disclosure (SD-JWT has no range proofs, so the issuer precomputes the yes/no facts). |
| D-21 | **Policies accept a set of credential types** (`vcts`). A request is satisfied by any one credential whose `vct` is in the set (for example "age 18+" from an enrolment, employment or membership credential). | One age check works for every kind of holder. |
| D-22 | **Delivery channels.** First issuance to a person uses an invite link (`DIGITAL`, shown as a copyable link, never a QR in the issuer portal). After that, offers go straight to the wallet's issuer mailbox (`DIRECT`, F-24). Printed certificates keep their QR (`PAPER`, F-16). Offer lifetimes: `DIGITAL` 7 days, `DIRECT` 30 days, `PAPER` 180 days. | Realistic issuance (an HR team or registrar clicks "Issue & send"); no ticking timer. |
| D-23 | **Verifier API keys** for server-to-server use by partner websites (F-25): `Authorization: Bearer` on the three verifier request endpoints only; keys hashed at rest. | Lets a real website (the demo partner site) ask for a proof. |
| D-24 | **No contract change in v4.2.** Issuer kind is platform data (`platform.issuers.kind`), not onchain. | The contract is deployed and verified in Phase 2; v4.2 must not reopen it. |
| D-25 | **Standards alignment, not full OpenID4VP.** Credentials are SD-JWT VC (`dc+sd-jwt`) with key binding and Token Status List, the formats used by the OpenID4VC family; the issuance proof uses `openid4vci-proof+jwt`. The request and response flow is ProofPass's own and mirrors OpenID4VP's cross-device `direct_post` flow (§2.3.1). Full OpenID4VP and OpenID4VCI compliance is roadmap. | Full compliance needs signed request objects, DCQL and `openid4vp://` wallet invocation, which do not fit the build window. |

## 0.4 Out of scope (do not build)

| Item | Reason |
|---|---|
| Reading or verifying arbitrary paper documents (OCR, unsigned certificates, third-party IDs) | A scan carries no issuer signature; OCR would require ML (D-10). Only ProofPass certificates whose QR points to a registered issuer's `/d/<docId>` page are supported, by camera or by photo (F-16). |
| Aadhaar Secure QR verification | Handles full demographic data and requires following UIDAI rules; roadmap only. |
| DigiLocker or national academic depository integration | Roadmap only. |
| Registrar attestation of old paper ("attested" assurance level) | Roadmap only. Only the label "Issued by institution" is built (F-17). |
| Zero-knowledge proofs, batch issuance, wallet backup/recovery, push notifications, offline verification, external wallet interoperability, full OpenID4VP/OpenID4VCI protocol compliance | Not needed for the build window (D-25). |
| Holder accounts (email and password login for wallet users) | The wallet is the account; an account would need email verification and recovery infrastructure. Roadmap: optional encrypted sync. |
| Credentials as tokens onchain (NFTs, soulbound tokens) | Onchain credentials are public forever and contradict "without revealing everything". Trust is onchain (issuer registry, key authorisation, status anchors); personal data is not. |
| Verifiers pushing requests to a person | The platform has no holder address (D-09). Requests reach a holder only through a link or QR the holder opens. |
| Bulk CSV issuance | Roadmap only. |
| Two-factor authentication for admin accounts | Not built; listed in `docs/KNOWN-LIMITATIONS.md`. |
| Changing an issuer's origin | `iss` equals the origin, so a new origin is a new issuer registration; no metadata-URI update function exists. |

## 0.5 Changes in v4.2 (from v4.1)

| Area | Change |
|---|---|
| Positioning | From "student credentials" to "credentials for anyone, issued by colleges, employers or communities" (PS-04). The demo lead is verifiability (onchain issuer trust and anchored revocation) and minimal disclosure (§1.1, §1.2). |
| Issuers | Multi-issuer: issuer kinds and one deployment per issuer (D-19, F-23); `issuer.students` becomes `issuer.members` with kind-specific attributes and a birth date (§7.1). |
| Credentials | New types degree, employment, membership; age facts `ageOver18`, `ageOver21` (D-20, §5.2). |
| Policies | `vct` becomes `vcts` (a set); new policies `age-over-18`, `age-over-21`, `degree-check`, `employment-check`, `member-access` (D-21, §9.8). |
| Issuance | Invite link instead of issuer QR; no countdown; longer offer lifetimes; direct delivery to the wallet mailbox (D-22, F-24). |
| Paper | F-16 promoted to P1; the wallet reads the certificate QR from the camera **or a photo**; no new dependency (§9.16.6). |
| Wallet | Activity becomes Inbox (offers from issuers, requests opened but not finished) and History (F-14); vault format v2 (§9.4). |
| Verifiers | API keys and a demo partner website that runs a live "18+" check (D-23, F-25). |
| Onchain | F-22 status anchoring promoted to P1 (revocations anchored on Base Sepolia with a visible tx link). No contract change (D-24). |
| Standards | OpenID4VP mapping documented (D-25, §2.3.1). |
| Portals | Issuer, verifier and admin portals use a top navigation bar instead of a sidebar (§10.3). |
| Priorities | F-18 PWA demoted to P2. P1 order and cut line in §13.2. |
| Tests | TC-26, TC-27, TI-17 to TI-22, TP-34 to TP-36, TE-18 to TE-21 added; TC-03 disclosure counts updated (§12). |

## 0.6 Changes in v4.1 (from v4.0, history)

| Area | Change |
|---|---|
| Credential profile | Only `dc+sd-jwt` accepted (D-03). |
| SD-JWT implementation | Library-first with gate tests; own implementation is the specified fallback (D-04, §5.13). |
| Verification lifecycle | Request `state` separated from `outcome`; `VERIFYING` lock; retry after `UNABLE_TO_VERIFY`; finalise only after all checks (D-13, §5.6, §7.4, §9.11). |
| Status list | Revision pinned and checked before coding; stale-list rule; extra tamper tests (D-05, §5.7). |
| Contract | Zero-value checks; compromised keys can never be re-added; documented recovery procedures; new tests (§6). |
| Security | Nonce CSP (D-15); hashed IPs in rate limits (D-16); three DB roles (D-17); audit log (D-18); session idle timeout and account lockout (§8.1.1); hardened demo reset (§9.20). |
| Privacy and threats | Data inventory, retention, threat model, trust boundaries and limitations (§11). |
| Scope | Priorities revised; minimum complete demonstration defined (§1.1); P2 items are stretch only (§13). |
| UX | Consent summary line; issuer shown during first-time wallet setup; paper copies labelled as printed copies (§9). |
| Docs | `THREAT-MODEL.md`, `PRIVACY.md`, `STATE-MACHINES.md`, `KNOWN-LIMITATIONS.md`, `TRACEABILITY.md` added. |

---

# 1. Feature inventory

| ID | Feature | Priority | Section |
|---|---|---|---|
| F-01 | Platform admin: login, approve issuers (onchain registration), approve verifiers | P0 | §9.1 |
| F-02 | Issuer setup: signing key generation, metadata endpoint, controller wallet | P0 | §9.2 |
| F-03 | Credential issuance via one-time offer (invite link) with holder proof-of-possession | P0 | §9.3 |
| F-04 | Wallet vault: create, unlock, auto-lock, reset | P0 | §9.4 |
| F-05 | Wallet: receive credential from an offer link | P0 | §9.5 |
| F-06 | Wallet: credential list, detail, remove | P0 | §9.6 |
| F-07 | Verifier self-signup with domain verification (DNS/HTTP challenge) | P1 | §9.7 |
| F-08 | Purpose-to-Proof policies (templates with required, optional, forbidden claims) | P0 | §9.8 |
| F-09 | Verification request creation, QR and link | P0 | §9.9 |
| F-10 | Holder consent screen and presentation submission | P0 | §9.10 |
| F-11 | Presentation verification, result, live status on verifier screen | P0 | §9.11 |
| F-12 | Revocation, suspension and reinstatement via Token Status List (basic: no anchoring) | P0 | §9.12 |
| F-13 | Trusted Verifier Protection (wallet-side checks and display) | P0 | §9.13 |
| F-14 | Activity: Inbox (issuer offers, opened requests) and History (local proof receipts) | P1 | §9.14 |
| F-15 | Verifier history | P2 | §9.15 |
| F-16 | Paper channel: printable certificate with QR, public check page, claim from paper by camera **or photo** | P1 | §9.16 |
| F-17 | Assurance label on verifier result | P1 | §9.17 |
| F-18 | PWA: manifest, icons, service worker, offline page, install guidance, persistent storage | P2 | §9.18 |
| F-19 | Issuer key rotation and compromised-key handling | P2 | §9.19 |
| F-20 | Demo seed (including a pre-approved verifier with verified domain) and guarded reset | P0 | §9.20 |
| F-21 | Second credential type: Semester Result | P2 | §9.21 |
| F-22 | Onchain status-list anchor | P1 | §9.22 |
| F-23 | Multi-issuer: issuer kinds; employer and community demo issuers; degree, employment and membership credentials; age facts | P1 (age facts on enrolment: P0) | §9.23 |
| F-24 | Direct issuance to the wallet mailbox ("Issue & send") | P1 | §9.24 |
| F-25 | Verifier API keys and the demo partner website (live "18+" check) | P1 | §9.25 |

P0 features MUST work end to end before any P1 work starts. P1 features are built in the order of §13.2. P2 features start only after Phase 8 passes for P0 and P1 (§13).

## 1.1 Minimum complete demonstration (MCD)

The build is successful when this scenario works on the deployed origins on a real phone. Every P0 feature exists to make it work; nothing else may delay it.

1. The college issues a Student Enrolment credential (including `ageOver18`) bound to the holder's wallet key (F-02, F-03).
2. The holder receives it into the encrypted wallet (F-04, F-05).
3. The retailer (seeded verifier) creates a `student-discount` request (F-08, F-09, F-20).
4. The wallet shows the verified verifier, the purpose and exactly what will be shared (F-10, F-13).
5. The holder approves; the wallet sends a selective-disclosure presentation with holder key binding (F-10).
6. The platform verifies issuer signature, issuer registry, key authorisation, holder binding, nonce, audience, validity and status, and the retailer sees VERIFIED with the checks list (F-11).
7. Replaying the same presentation is rejected (F-11).
8. The college revokes the credential; a new request is rejected as revoked (F-12).

Automated as E2E tests TE-02, TE-03, TE-04 and TE-05 (§12).

## 1.2 Extended demonstration (P1, the pitch)

Built after the MCD, in the order of §13.2. Each step is independent; a missing step is skipped in the pitch.

1. **One wallet, three issuers:** the same wallet holds a Student Enrolment (Demo College), an Employment credential (Demo Corp, received by "Issue & send" into the Inbox) and a Membership (Demo Builders Club) (F-23, F-24).
2. **Live 18+ check on a real website:** on the Demo Cinema partner site (laptop), "Verify age with ProofPass" shows a QR; the phone wallet shows "Demo Cinema (verified domain) asks: Over 18"; the holder shares only `ageOver18` from the employment credential; the site shows "Age verified" (F-25, D-21).
3. **Printed certificate:** the holder uploads a photo of a printed ProofPass certificate; the wallet reads the QR, the issuer page shows "VERIFIED DOCUMENT", and the holder adds the credential with the printed claim code (F-16).
4. **Onchain trust:** the issuer revokes a credential; the revocation is anchored on Base Sepolia (tx link shown); the next check is rejected as revoked (F-22, F-12).

---

# 2. Architecture

## 2.1 Components

```mermaid
flowchart LR
  subgraph Phone[Holder browser: phone or laptop]
    W[Wallet<br/>IndexedDB vault<br/>WebCrypto]
  end
  subgraph PS[Partner site — PARTNER_ORIGIN]
    PW[Demo Cinema<br/>server routes hold API key]
  end
  subgraph PA[Platform app — PLATFORM_ORIGIN]
    VUI[Verifier portal]
    AUI[Admin portal]
    PAPI[Platform API<br/>/api/v1/*]
  end
  subgraph IA[Issuer app — one deployment per issuer: College, Corp, Club]
    IUI[Issuer portal]
    IAPI[Issuer API<br/>/api/v1/*]
    MD["/.well-known/jwt-vc-issuer"]
    SL["/status/:listId"]
    DOC["/d/:docId paper check"]
    MB["/api/v1/inbox mailbox"]
  end
  DB[(PostgreSQL 16<br/>schema issuer<br/>schema platform)]
  CH[(Base Sepolia<br/>IssuerRegistry)]
  W -- offers, redeem, inbox --> IAPI
  PW -- Bearer API key: create request, poll --> PAPI
  W -- requests, presentations --> PAPI
  VUI --> PAPI
  AUI --> PAPI
  IUI --> IAPI
  IAPI --> DB
  PAPI --> DB
  PAPI -- safeFetch --> MD
  PAPI -- safeFetch --> SL
  PAPI -- read --> CH
  PAPI -- registerIssuer, setIssuerActive --> CH
  IAPI -- addKey, retireKey, setStatusAnchor --> CH
```

## 2.2 Origins and trust boundaries

| Origin | Serves | Trusted by |
|---|---|---|
| `PLATFORM_ORIGIN` (e.g. `https://proofpass-platform.vercel.app`) | Wallet, verifier portal, admin portal, platform API | Wallet accepts verification requests only from this origin. |
| `ISSUER_ORIGIN` of each issuer deployment (`https://proofpass-college-demo.vercel.app`, `https://proofpass-corp-demo.vercel.app`, `https://proofpass-club-demo.vercel.app`) | Issuer portal, issuer API, issuer metadata, status lists, paper check page, mailbox | Platform fetches only `metadataUri` and status-list URIs whose origin equals a registered issuer origin. The wallet calls only issuer origins that resolve `ACTIVE`. |
| `PARTNER_ORIGIN` (e.g. `https://democinema-proofpass.vercel.app`) | Demo partner website (F-25) | Outside the ProofPass trust boundary. Trusted by nobody; it is an ordinary verifier that holds an API key. Its host is the verifier's verified domain. |

The issuer identifier `iss` in every credential is exactly that deployment's `ISSUER_ORIGIN` (scheme + host, no path, no trailing slash, lower case). The platform lists every issuer origin the wallet may call in `ISSUER_ORIGINS` (§14), which feeds the CSP `connect-src` (§4.3).

## 2.3 Data flows

**Issuance**

```mermaid
sequenceDiagram
  participant A as Issuer admin (issuer app)
  participant I as Issuer API
  participant W as Wallet
  participant P as Platform API
  A->>I: POST /api/v1/offers {memberId, vct, channel: DIGITAL}
  I-->>A: offerUrl (code in URL fragment), shown as a copyable invite link
  A-->>W: holder opens the invite link (email, chat)
  W->>P: GET /api/v1/issuers/resolve?origin=ISSUER_ORIGIN
  P-->>W: {status:"ACTIVE", name}
  W->>I: POST /api/v1/offers/{offerId}/nonce (X-Offer-Code)
  I-->>W: {cNonce}
  W->>W: generate holder key, sign proof JWT
  W->>I: POST /api/v1/offers/{offerId}/redeem {proof}
  I-->>W: {credential}
  W->>W: store in encrypted vault
  W->>I: POST /api/v1/inbox/link {proof signed by the new holder key} (F-24)
```

Later offers from the same issuer use `channel: DIRECT`: the wallet finds them with `GET /api/v1/inbox` and redeems them with the mailbox secret instead of an offer code (§9.24).

**Presentation and verification**

```mermaid
sequenceDiagram
  participant V as Verifier portal
  participant P as Platform API
  participant W as Wallet
  participant I as Issuer origin
  participant C as IssuerRegistry
  V->>P: POST /api/v1/verifier/requests {policyId, optionalClaims}
  P-->>V: {requestId, walletUrl}
  W->>P: GET /api/v1/requests/{id}
  P-->>W: verifier, purpose, claims, nonce, audience
  W->>W: consent, select disclosures, sign KB-JWT
  W->>P: POST /api/v1/requests/{id}/presentation
  P->>I: GET metadata + status list (safeFetch)
  P->>C: getIssuer, getKey, getStatusAnchor
  P->>P: verify (§5.6): acquire, check, finalise
  P-->>W: {outcome}
  V->>P: GET /api/v1/verifier/requests/{id} (poll 1.5 s)
  P-->>V: outcome + disclosed claims
```

### 2.3.1 Standards alignment (OpenID4VC family)

ProofPass uses the standard credential formats and its own request protocol (D-25). This table is the answer to "is it OpenID4VP?" and the plan for full compliance after the hackathon.

| Concern | ProofPass v4.2 | OpenID4VP 1.0 / OpenID4VCI | Status |
|---|---|---|---|
| Credential format | SD-JWT VC, `typ: dc+sd-jwt`, ES256 | SD-JWT VC (`dc+sd-jwt`) | Same |
| Selective disclosure | SD-JWT disclosures | same | Same |
| Holder binding | `cnf.jwk` + KB-JWT (`aud`, `nonce`, `iat`, `sd_hash`) | same | Same |
| Revocation | IETF Token Status List | same family | Same |
| Issuance proof | JWT `typ: openid4vci-proof+jwt` with `c_nonce` | OpenID4VCI proof JWT | Same shape; offer and redeem endpoints are our own |
| Request transport | QR or link to `PLATFORM_ORIGIN/wallet/r/<id>`; wallet fetches JSON by id | `openid4vp://` (or https) authorization request, usually a signed request object via `request_uri` | Different envelope |
| Query language | Policy (`vcts`, required / optional / forbidden claims) | DCQL | Different; policies map to simple DCQL queries |
| Response | POST to computed `responseUri` | `direct_post` of `vp_token` + `state` to `response_uri` | Same pattern (cross-device direct_post) |
| Verifier identity | Admin-approved verifier + verified domain + policy hash check | client identifier schemes (for example `x509_san_dns`), signed requests | Different mechanism |

Roadmap to compliance: (1) rename request fields to OpenID4VP names (`client_id`, `response_uri`, `nonce`, `state`); (2) express policies as DCQL; (3) signed request objects; (4) a wallet that registers for `openid4vp://` (requires an installed or native wallet).

## 2.4 Technology stack

### 2.4.1 Version policy

1. Versions marked **exact** are installed with that exact version.
2. Versions marked **major** are installed as `pnpm add <pkg>@<major>` during Phase 0. The resolved exact version MUST have been published at least 14 days before installation (check with `npm view <pkg> time --json`; if the newest is younger, install the newest version older than 14 days). After install, the exact resolved version is written into `package.json` (no `^` or `~`) and into `docs/VERSIONS.md`.
3. `pnpm-lock.yaml` is committed. No dependency is added that is not listed below.
4. Compatibility check in Phase 0: confirm with each tool's documentation that the resolved Next.js and React majors work together on the resolved Node version, and that the resolved Hardhat 3 version, its viem toolbox plugin and OpenZeppelin Contracts compile `IssuerRegistry.sol` with solc 0.8.28. Pin the versions actually tested, not versions assumed to be compatible.

### 2.4.2 Stack table

| Layer | Package / tool | Version | Use |
|---|---|---|---|
| Runtime | Node.js | major 22 (LTS), ≥ 22.13.0 | All Node code; Hardhat 3 needs ≥ 22.13 |
| Package manager | pnpm | major 10 | Workspaces |
| Language | typescript | major 5 | Strict mode |
| Web framework | next | major 16 | Both apps, App Router, route handlers, `proxy.ts` |
| UI | react, react-dom | major 19 | |
| Styling | tailwindcss, @tailwindcss/postcss | major 4 | CSS-first config (`@theme`) |
| Client state | zustand | major 5 | Wallet session store |
| Server state (client) | @tanstack/react-query | major 5 | Polling, mutations |
| Validation | zod | major 4 | All API schemas, shared in `packages/core` |
| JOSE | jose | major 6 | JWS sign/verify, JWK import/export, `calculateJwkThumbprint` |
| ORM | drizzle-orm | major as resolved by policy | Database access |
| Migrations | drizzle-kit | matching drizzle-orm | `drizzle-kit generate`, `drizzle-kit migrate` |
| Postgres driver | postgres | major 3 | Node driver (postgres.js) |
| HTTP client (server) | undici | major 7 | `safeFetch` with custom DNS lookup |
| Wallet storage | idb | major 8 | IndexedDB wrapper |
| QR generate | qrcode | exact 1.5.4 | Request, offer and paper QR codes |
| QR scan | qr-scanner | exact 1.4.2 | Camera scanning in wallet |
| PDF | pdf-lib | exact 1.17.1 | Printable certificate |
| Chain client | viem | major 2 | Reads and writes to Base Sepolia |
| Contracts toolchain | hardhat | major 3 | Compile, test, deploy, verify |
| Hardhat plugins | @nomicfoundation/hardhat-toolbox-viem | major compatible with Hardhat 3 | viem, ignition, verify |
| Contract library | @openzeppelin/contracts | major 5 | `AccessControlDefaultAdminRules` |
| Solidity | solc | exact 0.8.28 | Compiler, optimizer on, 200 runs, evmVersion `cancun` |
| Unit/integration tests | vitest | major 3 | All TS packages |
| E2E tests | @playwright/test | major 1 | Browser flows |
| SD-JWT library | `@sd-jwt` TypeScript packages (SD-JWT VC package and its Node/browser crypto helpers) | latest major per policy, exact names recorded in `docs/VERSIONS.md` | Runtime dependency of `packages/core` if the D-04 gate passes; otherwise dev dependency for interoperability tests only |
| Lint/format | eslint (major 9), prettier (major 3) | | |
| Script runner | tsx | major 4 | Seed, key generation, smoke and helper scripts |
| Accessibility audit | lighthouse | major 12 | `lh` script in Phase 6 |
| Local DB | Docker image `postgres:16-alpine` | exact tag `16-alpine` | Local development |
| AI / ML | none | — | D-10 |

The partner app (`apps/partner`, F-25) uses only packages already in this table (`next`, `react`, `react-dom`, `tailwindcss`, `zod`, `qrcode`, `typescript`). Photo QR decoding uses `qr-scanner`'s `scanImage` (no new package).

### 2.4.3 External services

| Service | Use | Account/config |
|---|---|---|
| Vercel | Hosting | Projects: `proofpass-platform` (root `apps/platform`); `proofpass-issuer` (College), `proofpass-corp` (Employer) and `proofpass-club` (Community), all with root `apps/issuer` and different env; `proofpass-partner` (root `apps/partner`) |
| Neon (PostgreSQL 16) | Production database | One project; databases `proofpass` (schemas `platform`, `issuer` for the College), `proofpass_corp` and `proofpass_club` (schema `issuer` each); roles `pp_migrator`, `pp_issuer`, `pp_platform` (roles are shared across databases of the project) |
| RPC provider (two) | Base Sepolia JSON-RPC | `RPC_URL_PRIMARY` from a provider dashboard (e.g. Alchemy or Infura), `RPC_URL_SECONDARY` = `https://sepolia.base.org` |
| Base Sepolia faucet | Test ETH for admin and issuer controller wallets | Fund each wallet with ≥ 0.05 test ETH before Phase 2 deploy. The three demo issuers MAY share one testnet controller key (recorded in DEVIATIONS; production issuers each have their own). |
| Etherscan API v2 key | Contract verification on the Base Sepolia explorer | `ETHERSCAN_API_KEY` |

---

# 3. Repository structure

Create exactly this tree. Files marked `(gen)` are generated by tools. Entries marked `(v4.2)` are new in v4.2; if the repository was bootstrapped from v4.1, add them in the phase that first uses them.

```
proofpass/
├── CLAUDE.md
├── README.md
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml                      # (gen) committed
├── tsconfig.base.json
├── eslint.config.mjs
├── .prettierrc.json
├── .gitignore
├── .env.example
├── docker-compose.yml
├── .env.corp.example                   # (v4.2) env for the Employer issuer instance (local)
├── .env.club.example                   # (v4.2) env for the Community issuer instance (local)
├── docs/
│   ├── SPEC.md                         # this document
│   ├── VERSIONS.md
│   ├── DEVIATIONS.md
│   ├── CREDENTIAL-PROFILE.md
│   ├── SECURITY-CHECKS.md
│   ├── THREAT-MODEL.md                 # §11.3
│   ├── PRIVACY.md                      # §11.2
│   ├── STATE-MACHINES.md               # §7.4
│   ├── KNOWN-LIMITATIONS.md            # §11.5
│   ├── TRACEABILITY.md                 # §12.3
│   ├── DEPLOYMENT.md
│   ├── FRONTEND_PLAN.md                # frontend plan (Dev A)
│   ├── ASSETS.md                       # (v4.2) image assets, generator and licence
│   └── design/                         # (v4.2) mockups + MAP.md
├── packages/
│   ├── core/
│   │   ├── package.json                # name @proofpass/core
│   │   ├── tsconfig.json
│   │   ├── vitest.config.ts
│   │   ├── src/
│   │   │   ├── index.ts
│   │   │   ├── encoding.ts             # base64url, utf8, random
│   │   │   ├── hash.ts                 # sha256 via WebCrypto
│   │   │   ├── keys.ts                 # P-256 keygen, JWK import/export, thumbprint
│   │   │   ├── vct.ts                  # credential types and claim schemas
│   │   │   ├── sdjwt/
│   │   │   │   ├── disclosure.ts
│   │   │   │   ├── issue.ts
│   │   │   │   ├── present.ts
│   │   │   │   ├── parse.ts
│   │   │   │   ├── verify.ts
│   │   │   │   └── errors.ts
│   │   │   ├── status/
│   │   │   │   ├── bits.ts             # get/set 2-bit entries
│   │   │   │   ├── token.ts            # build/verify status list token
│   │   │   │   └── constants.ts
│   │   │   ├── policy/
│   │   │   │   ├── types.ts
│   │   │   │   ├── validate.ts
│   │   │   │   ├── canonical.ts        # canonical JSON + policy hash
│   │   │   │   └── seeds.ts
│   │   │   ├── proof/
│   │   │   │   └── pop.ts              # issuance proof-of-possession JWT
│   │   │   ├── chain/
│   │   │   │   ├── ids.ts              # issuerIdHash, listIdHash, thumbprint bytes32
│   │   │   │   └── abi.ts              # (gen) IssuerRegistry ABI export
│   │   │   ├── api/
│   │   │   │   ├── errors.ts           # error codes catalogue
│   │   │   │   ├── issuer.ts           # zod schemas for issuer API
│   │   │   │   ├── platform.ts         # zod schemas for platform API
│   │   │   │   └── common-passwords.ts # §8.1.1
│   │   │   └── outcome.ts              # verification outcomes and codes
│   │   └── test/
│   │       ├── api.schemas.test.ts
│   │       ├── encoding.test.ts
│   │       ├── keys.test.ts
│   │       ├── sdjwt.issue.test.ts
│   │       ├── sdjwt.present.test.ts
│   │       ├── sdjwt.verify.test.ts
│   │       ├── sdjwt.gate.test.ts      # G-01..G-08 (§5.13)
│   │       ├── sdjwt.interop.test.ts
│   │       ├── status.test.ts
│   │       ├── policy.test.ts
│   │       ├── pop.test.ts
│   │       └── vectors/
│   │           ├── README.md
│   │           └── vectors.json        # (gen) by scripts/gen-vectors.ts
│   ├── contracts/
│   │   ├── package.json                # name @proofpass/contracts
│   │   ├── hardhat.config.ts
│   │   ├── tsconfig.json
│   │   ├── contracts/
│   │   │   └── IssuerRegistry.sol
│   │   ├── ignition/modules/
│   │   │   └── IssuerRegistry.ts
│   │   ├── test/
│   │   │   └── IssuerRegistry.ts
│   │   ├── scripts/
│   │   │   ├── export-abi.ts           # writes packages/core/src/chain/abi.ts
│   │   │   └── verify.ts               # reads deployments.json, runs hardhat verify
│   │   └── deployments.json            # address, chainId, block, tx hash, verified URL
│   └── chain/
│       ├── package.json                # name @proofpass/chain
│       ├── tsconfig.json
│       ├── scripts/
│       │   └── read-check.ts
│       └── src/
│           ├── index.ts
│           ├── clients.ts              # viem public client with fallback, wallet clients
│           ├── registry-read.ts        # cached reads
│           └── registry-write.ts       # writes with receipt wait
├── apps/
│   ├── platform/
│   │   ├── package.json                # name @proofpass/platform
│   │   ├── next.config.ts
│   │   ├── postcss.config.mjs
│   │   ├── tsconfig.json
│   │   ├── drizzle.config.ts
│   │   ├── playwright.config.ts
│   │   ├── vercel.json
│   │   ├── scripts/
│   │   │   ├── register-demo-issuer.ts
│   │   │   ├── mark-key-compromised.ts
│   │   │   ├── set-issuer-controller.ts
│   │   │   └── lighthouse.ts
│   │   ├── test/integration/           # TP-xx tests
│   │   ├── public/
│   │   │   ├── sw.js
│   │   │   ├── icons/icon-192.png
│   │   │   ├── icons/icon-512.png
│   │   │   └── icons/icon-maskable-512.png
│   │   ├── src/
│   │   │   ├── proxy.ts                # security headers, CSRF origin check
│   │   │   ├── env.ts                  # zod-validated env
│   │   │   ├── db/
│   │   │   │   ├── client.ts
│   │   │   │   ├── schema.ts
│   │   │   │   ├── migrations/         # (gen)
│   │   │   │   └── seed.ts
│   │   │   ├── server/
│   │   │   │   ├── auth.ts             # scrypt, sessions, requireRole
│   │   │   │   ├── audit.ts            # append-only audit log
│   │   │   │   ├── csp.ts              # nonce + header builder used by proxy.ts
│   │   │   │   ├── rate-limit.ts
│   │   │   │   ├── safe-fetch.ts
│   │   │   │   ├── http.ts             # json(), error(), parseBody()
│   │   │   │   ├── log.ts              # redacting logger
│   │   │   │   ├── issuers.ts          # resolve + onchain register
│   │   │   │   ├── verifiers.ts        # onboarding + domain checks
│   │   │   │   ├── policies.ts
│   │   │   │   ├── requests.ts
│   │   │   │   ├── verify-presentation.ts
│   │   │   │   ├── api-keys.ts         # (v4.2) verifier API keys, Bearer auth (F-25)
│   │   │   │   └── demo.ts
│   │   │   ├── app/
│   │   │   │   ├── layout.tsx
│   │   │   │   ├── page.tsx            # landing: role picker
│   │   │   │   ├── globals.css
│   │   │   │   ├── manifest.ts
│   │   │   │   ├── offline/page.tsx
│   │   │   │   ├── qa-csp/page.tsx     # route /qa-csp; renders only when NEXT_PUBLIC_E2E_HOOKS === 'true' (TE-16, §4.3 rule 7), otherwise notFound()
│   │   │   │   ├── wallet/
│   │   │   │   │   ├── layout.tsx      # vault gate, SW registration, tab bar
│   │   │   │   │   ├── page.tsx        # home
│   │   │   │   │   ├── setup/page.tsx
│   │   │   │   │   ├── unlock/page.tsx
│   │   │   │   │   ├── offer/page.tsx
│   │   │   │   │   ├── scan/page.tsx
│   │   │   │   │   ├── paper/page.tsx
│   │   │   │   │   ├── r/[requestId]/page.tsx
│   │   │   │   │   ├── credentials/[id]/page.tsx
│   │   │   │   │   ├── activity/page.tsx
│   │   │   │   │   └── settings/page.tsx
│   │   │   │   ├── verify/
│   │   │   │   │   ├── login/page.tsx
│   │   │   │   │   ├── signup/page.tsx
│   │   │   │   │   ├── domain/page.tsx
│   │   │   │   │   ├── page.tsx        # new request
│   │   │   │   │   ├── requests/[id]/page.tsx
│   │   │   │   │   ├── history/page.tsx
│   │   │   │   │   └── api-keys/page.tsx   # (v4.2) F-25
│   │   │   │   ├── admin/
│   │   │   │   │   ├── login/page.tsx
│   │   │   │   │   ├── page.tsx        # approvals
│   │   │   │   │   └── issuers/new/page.tsx
│   │   │   │   └── api/v1/             # route handlers, see §8.2
│   │   │   ├── components/
│   │   │   │   ├── ui/                 # Button, Card, Field, Pill, Toggle, Banner, Tabs, Spinner, QrCode
│   │   │   │   ├── wallet/             # CredentialCard.tsx, ConsentScreen.tsx, VerifierBadge.tsx, ReceiptRow.tsx, Scanner.tsx, InstallGuide.tsx, OfferAlertCard.tsx, RequestAlertCard.tsx (v4.2)
│   │   │   │   └── verifier/           # PolicyPicker, RequestQr, ResultPanel, ChecksList, HistoryTable
│   │   │   └── lib/
│   │   │       ├── wallet/
│   │   │       │   ├── vault.ts        # PBKDF2, AES-GCM, IndexedDB
│   │   │       │   ├── store.ts        # zustand session store
│   │   │       │   ├── offers.ts       # redeem flow
│   │   │       │   ├── present.ts      # presentation flow
│   │   │       │   ├── links.ts        # link parsing + origin rules
│   │   │       │   ├── inbox.ts        # (v4.2) mailbox link, inbox poll, opened requests (F-14, F-24)
│   │   │       │   └── receipts.ts
│   │   │       ├── api-client.ts
│   │   │       └── mocks/              # fixtures for NEXT_PUBLIC_API_MOCK (§10.5)
│   │   └── e2e/
│   │       ├── issuance.spec.ts
│   │       ├── verification.spec.ts
│   │       ├── negative.spec.ts
│   │       ├── paper.spec.ts
│   │       ├── direct.spec.ts      # (v4.2) TE-18, TE-21
│   │       └── partner.spec.ts     # (v4.2) TE-20
│   ├── issuer/
│   │   ├── package.json                # name @proofpass/issuer
│   │   ├── next.config.ts
│   │   ├── postcss.config.mjs
│   │   ├── tsconfig.json
│   │   ├── drizzle.config.ts
│   │   ├── vercel.json
│   │   ├── scripts/
│   │   │   └── generate-key.ts         # creates first signing key
│   │   ├── test/integration/           # TI-xx tests
│   │   └── src/
│   │       ├── proxy.ts
│   │       ├── env.ts
│   │       ├── db/
│   │       │   ├── client.ts
│   │       │   ├── schema.ts
│   │       │   ├── migrations/         # (gen)
│   │       │   └── seed.ts
│   │       ├── server/
│   │       │   ├── auth.ts
│   │       │   ├── audit.ts
│   │       │   ├── csp.ts
│   │       │   ├── rate-limit.ts
│   │       │   ├── http.ts
│   │       │   ├── log.ts
│   │       │   ├── keys.ts             # encrypted key storage, active key
│   │       │   ├── kinds.ts            # (v4.2) ISSUER_KIND → allowed vcts, labels, attribute schema
│   │       │   ├── members.ts          # (v4.2) member search, claim building, age facts
│   │       │   ├── inbox.ts            # (v4.2) wallet links and mailbox (F-24)
│   │       │   ├── offers.ts
│   │       │   ├── issue.ts
│   │       │   ├── status-lists.ts
│   │       │   ├── docs.ts             # paper channel
│   │       │   ├── pdf.ts
│   │       │   └── demo.ts
│   │       └── app/
│   │           ├── layout.tsx
│   │           ├── globals.css
│   │           ├── login/page.tsx
│   │           ├── page.tsx            # credentials dashboard
│   │           ├── issue/page.tsx
│   │           ├── credentials/[id]/page.tsx
│   │           ├── keys/page.tsx
│   │           ├── d/[docId]/page.tsx  # public paper check page
│   │           ├── .well-known/jwt-vc-issuer/route.ts
│   │           ├── status/[listId]/route.ts
│   │           └── api/v1/             # route handlers, see §8.1
│   └── partner/                        # (v4.2) demo partner website, F-25 (Dev A)
│       ├── package.json                # name @proofpass/partner
│       ├── next.config.ts              # security headers (§9.25)
│       ├── postcss.config.mjs
│       ├── tsconfig.json
│       └── src/
│           ├── env.ts                  # PLATFORM_ORIGIN, PARTNER_API_KEY (server only), PARTNER_POLICY_ID
│           ├── server/platform.ts      # Bearer calls to the platform verifier API
│           └── app/
│               ├── layout.tsx
│               ├── globals.css
│               ├── page.tsx            # Demo Cinema: film, "Verify age with ProofPass"
│               ├── .well-known/proofpass-verification.txt/route.ts
│               └── api/age-check/
│                   ├── route.ts        # POST: create request
│                   └── [requestId]/route.ts  # GET: state + outcome only
└── scripts/
    ├── db-init.sql
    ├── db-init-issuers.sql             # (v4.2) databases proofpass_corp, proofpass_club
    ├── gen-vectors.ts
    └── smoke.ts                        # end-to-end smoke against deployed origins
```

---

# 4. Shared conventions

## 4.1 Identifiers and encodings

| Item | Format |
|---|---|
| Database primary keys | `uuid` v4 generated by Postgres `gen_random_uuid()` |
| Public random identifiers (`requestId`, `offerId`, `docId`) | 16 random bytes, base64url without padding (22 characters) |
| Nonces (`nonce`, `cNonce`) | 32 random bytes, base64url without padding (43 characters) |
| Digital offer code | 32 random bytes, base64url without padding |
| Mailbox secret (F-24) | 32 random bytes, base64url without padding (43 characters); generated in the wallet; stored only in the vault; the issuer stores `sha256` base64url of it (`mbx`) |
| Verifier API key (F-25) | `pp_sk_` + 32 random bytes base64url (49 characters); shown once; stored as `sha256(key)` hex plus a display prefix (first 10 characters) |
| Paper claim code | 8 characters from Crockford Base32 alphabet `0123456789ABCDEFGHJKMNPQRSTVWXYZ`, displayed as `XXXX-XXXX`; compared after removing `-` and upper-casing |
| Hashes stored for secrets | `sha256(secret)` hex (`code_hash`, `token_hash`, `key_hash`), compared with constant-time comparison. **Single exception (P-7):** the mailbox hash `wallet_links.secret_hash` / `mbx` is `base64url(sha256(secret))` (43 characters), the same value on the wire, in the link proof and in the database. |
| base64url | RFC 4648 §5, no padding |
| Times in API JSON | ISO 8601 UTC strings (`2026-12-21T10:00:00.000Z`) |
| Times in JWTs | NumericDate (seconds since epoch) |
| Randomness | `crypto.getRandomValues` (browser) or `crypto.randomBytes` (Node). `Math.random` MUST NOT be used for anything security-related. |

## 4.2 Error envelope and HTTP status codes

Every non-2xx JSON response has this body:

```json
{ "error": { "code": "REQUEST_EXPIRED", "message": "The verification request has expired." } }
```

| Status | Use |
|---|---|
| 200 | Success with body |
| 201 | Resource created |
| 204 | Success, no body |
| 400 | `VALIDATION_FAILED` (Zod failure) or malformed input |
| 401 | `UNAUTHENTICATED` |
| 403 | `FORBIDDEN`, `ORIGIN_NOT_ALLOWED` |
| 404 | `NOT_FOUND` |
| 409 | State conflict (`ALREADY_REDEEMED`, `REQUEST_ALREADY_USED`, `ALREADY_EXISTS`) |
| 410 | `REQUEST_EXPIRED`, `OFFER_EXPIRED` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 423 | `LOCKED` (paper document or offer locked after failed attempts) |
| 429 | `RATE_LIMITED` (with `Retry-After` header in seconds) |
| 500 | `INTERNAL` (message is generic, details only in server log without secrets) |
| 502 | `UPSTREAM_UNAVAILABLE` (chain RPC or issuer origin unreachable) |

The verification outcome of a presentation is NOT expressed through HTTP status: a well-formed presentation POST always returns 200 with an `outcome` object (§8.2.5), except for 404, 409, 410, 413 and 429 cases listed there.

## 4.3 Request handling rules (both apps)

1. Body size limit: 64 KB for all JSON endpoints, enforced by reading `content-length` and the stream; above limit → 413.
2. `content-type` for JSON bodies MUST be `application/json`; otherwise 415 with code `UNSUPPORTED_MEDIA_TYPE`.
3. State-changing requests (POST, PUT, PATCH, DELETE) from browser sessions require the `Origin` header to equal the app's own origin. Exceptions (cross-origin by design): issuer endpoints called by the wallet (`/api/v1/offers/*/nonce`, `/api/v1/offers/*/redeem`, `/api/v1/offers/*/preview`, `/api/v1/docs/*/claim`, `/api/v1/docs/*/details`, `/api/v1/inbox/link`) accept `Origin` equal to `PLATFORM_ORIGIN` or `ISSUER_ORIGIN`. Platform verifier endpoints called with `Authorization: Bearer pp_sk_…` (F-25) carry no cookie and are exempt from the Origin check; a request that carries both a session cookie and a Bearer key is rejected with 400 `VALIDATION_FAILED`.
4. CORS: the issuer app sets `Access-Control-Allow-Origin: PLATFORM_ORIGIN` (exact, never `*`), `Access-Control-Allow-Methods: GET, POST, OPTIONS`, `Access-Control-Allow-Headers: content-type, x-offer-code, x-mailbox-secret`, `Access-Control-Max-Age: 600` on the wallet-facing endpoints in rule 3, on `GET /api/v1/inbox` and on `GET /api/v1/docs/:docId` (v4.2 patch P-1: `/wallet/paper` reads the document state cross-origin; the response contains no personal data and no cookies are sent). The platform sends no CORS headers on Bearer endpoints (they are called server-to-server). No credentials (cookies) on cross-origin calls.
5. Sensitive responses (anything returning a credential, nonce, presentation outcome, session data, offer details) set `Cache-Control: no-store`.
6. Security headers set in `proxy.ts` for every response:
   - `Content-Security-Policy: default-src 'self'; script-src 'self' 'nonce-<NONCE>' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' <OTHER_APP_ORIGIN>; media-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` (`<OTHER_APP_ORIGIN>` is the space-separated list `ISSUER_ORIGINS` in the platform app, because the wallet calls every issuer it holds credentials from, and `PLATFORM_ORIGIN` in the issuer app). Adding an issuer origin therefore requires updating `ISSUER_ORIGINS` and redeploying the platform (§11.5).
   - Nonce mechanics: `proxy.ts` generates 16 random bytes base64 per request, sets the header above on the response, and also sets it on the forwarded request headers together with `x-nonce: <NONCE>`, which is how Next.js attaches the nonce to its own scripts. Pages that render scripts read `headers().get('x-nonce')`; such pages are dynamically rendered. No inline `<script>` without the nonce exists anywhere.
   - Rollout: Phases 3–6 send the policy as `Content-Security-Policy-Report-Only`; Phase 7a switches to the enforcing header after TE-16 passes. If the enforcing header breaks a framework feature that cannot be fixed, keep report-only and record it in `docs/DEVIATIONS.md` and `docs/KNOWN-LIMITATIONS.md`.
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains` (production only)
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: no-referrer`
   - `Permissions-Policy: camera=(self), microphone=(), geolocation=()`
7. Test hooks (`/qa-csp`, wallet test hooks) render only when `NEXT_PUBLIC_E2E_HOOKS === "true"`. E2E runs production builds (`next build && next start`) with that flag, because dev mode needs `'unsafe-eval'`. `env.ts` refuses to start when the flag is set and `VERCEL_ENV` is set.

## 4.4 Logging

`server/log.ts` exports `log.info|warn|error(event: string, fields: Record<string, unknown>)` writing one JSON line to stdout. Before writing, it removes any field whose key matches `/(key|secret|passphrase|password|nonce|code|token|credential|presentation|jwt|cookie|authorization)/i` and replaces it with `"[redacted]"`. Request IDs and outcome codes are allowed.

## 4.5 Rate limiting

Table `platform.rate_limits` / `issuer.rate_limits` (§7). Algorithm: fixed window. Key = `<route-id>:<subject>`. `INSERT ... ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1 RETURNING count`; reject with 429 when `count > limit`.

**Client IP source.** In production on Vercel, the client IP is the first entry of the `x-forwarded-for` header, which Vercel's edge sets. In Phase 3 the implementer MUST confirm in Vercel's documentation that client-supplied values of this header are overwritten at the edge, and record the documentation link in `docs/DEVIATIONS.md`; if they are not overwritten, use the Vercel-specific client-IP header the documentation names instead. In development the IP is `127.0.0.1`. Any subject containing an IP is stored as `ipHash = HMAC-SHA256(RATE_LIMIT_SECRET, ip)` hex, first 32 characters (D-16).

| Route ID | Subject | Limit | Window |
|---|---|---|---|
| `login-ip` | ipHash | 20 | 15 min |
| `login-account` | lower-cased email | 10 failed attempts | 15 min; on exceed the account is locked for 15 min (429 `RATE_LIMITED`) |
| `signup` | ipHash | 5 | 60 min |
| `request-get` | ipHash | 60 | 1 min |
| `presentation` | ipHash | 10 | 1 min |
| `presentation-per-request` | requestId | 6 | 10 min |
| `presentation-global` | constant `all` | 600 | 1 min |
| `offer-nonce` | ipHash | 20 | 1 min |
| `offer-redeem` | ipHash | 10 | 1 min |
| `offer-per-offer` | offerId | 20 | 10 min (plus lifetime limit of 5 failed codes or mailbox secrets, §9.3) |
| `doc-get` | ipHash | 60 | 1 min |
| `doc-attempt` | ipHash | 10 | 1 min (plus per-document lifetime limit of 5 failed codes, §9.16) |
| `create-request` | verifierId | 30 | 1 min (session and API key calls share it) |
| `api-key-fail` | ipHash | 20 | 1 min (failed Bearer authentications) |
| `inbox-link` | ipHash | 10 | 1 min |
| `inbox-get` | ipHash | 60 | 1 min |
| `demo-reset` | user id | 3 | 60 min |

## 4.6 safeFetch (platform app, `server/safe-fetch.ts`)

Used for every outbound HTTP request to an issuer origin and for domain verification over HTTP. Signature: `safeFetch(url: string, opts: { allowedOrigin: string; accept: string; maxBytes: number; timeoutMs: number }): Promise<{ status: number; contentType: string; body: Uint8Array }>`.

Algorithm:
1. Parse `url` with `new URL`. Reject (`SAFE_FETCH_BLOCKED`) unless `url.origin === opts.allowedOrigin`.
2. Reject unless protocol is `https:`. Exception: when `NODE_ENV !== "production"` and `ALLOW_INSECURE_LOCALHOST === "true"`, `http:` with hostname `localhost` or `127.0.0.1` is allowed.
3. Reject if the URL contains username or password.
4. Perform the request with an `undici.Agent` whose `connect.lookup` wraps `dns.lookup` and rejects the connection if any resolved address is in: `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `224.0.0.0/4`, `240.0.0.0/4`, `::/128`, `::1/128`, `fc00::/7`, `fe80::/10`, `::ffff:0:0/96` mapped to any of the IPv4 ranges above (the localhost exception in step 2 bypasses this check only in non-production). Because the check runs at connect time, DNS rebinding between check and connect is not possible.
5. `redirect: "manual"`. Any 3xx → reject (`SAFE_FETCH_REDIRECT`).
6. Timeout via `AbortSignal.timeout(opts.timeoutMs)` (default 5,000 ms).
7. Stream the body; abort and reject (`SAFE_FETCH_TOO_LARGE`) once more than `opts.maxBytes` are read (default 262,144).
8. Reject (`SAFE_FETCH_BAD_TYPE`) if `content-type` (before `;`) does not match `opts.accept`.
9. Network errors and timeouts → `SAFE_FETCH_UNAVAILABLE`.

All `SAFE_FETCH_*` failures during verification map to outcome `UNABLE_TO_VERIFY` except `SAFE_FETCH_BLOCKED`, which maps to `REJECTED` with code `ISSUER_URL_NOT_REGISTERED`.

---

# 5. Cryptographic specification (`packages/core`)

All functions in this section are pure TypeScript that run unchanged in modern browsers and Node 22 (they use `globalThis.crypto.subtle` and `jose`).

## 5.1 Keys and algorithms

| Item | Value |
|---|---|
| Signature algorithm | ES256 (ECDSA P-256 with SHA-256) only. Any other `alg`, including `none` and `HS*`, MUST be rejected. |
| Hash for disclosures and `sd_hash` | SHA-256 (`_sd_alg: "sha-256"`) |
| Key generation | `crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])` |
| JWK thumbprint | RFC 7638 SHA-256 thumbprint via `jose.calculateJwkThumbprint(publicJwk, "sha256")` (base64url string) |
| Issuer `kid` | Equal to the issuer public key's RFC 7638 thumbprint |
| Holder keys | One fresh key pair per credential (D-08) |

`keys.ts` exports:
- `generateP256(): Promise<{ privateJwk: JWK; publicJwk: JWK }>` — exports both as JWK; `publicJwk` contains only `kty`, `crv`, `x`, `y`.
- `publicJwkFrom(privateJwk): JWK` — drops `d` and every member other than `kty`, `crv`, `x`, `y`.
- `thumbprint(publicJwk): Promise<string>`.
- `thumbprintBytes32(publicJwk): Promise<\`0x${string}\`>` — base64url-decodes the thumbprint (32 bytes) and returns it hex-encoded with `0x`.
- `assertP256PublicJwk(jwk)` — throws unless `kty === "EC"`, `crv === "P-256"`, `x` and `y` are base64url of exactly 32 bytes, and no `d` member is present.

## 5.2 Credential types (`vct.ts`)

```ts
export const VCT = {
  STUDENT_ENROLMENT: "urn:proofpass:vct:student-enrolment:v1",
  SEMESTER_RESULT: "urn:proofpass:vct:semester-result:v1",
  DEGREE: "urn:proofpass:vct:degree:v1",                 // v4.2
  EMPLOYMENT: "urn:proofpass:vct:employment:v1",         // v4.2
  MEMBERSHIP: "urn:proofpass:vct:membership:v1",         // v4.2
} as const;

export const ISSUER_KINDS = ["COLLEGE", "EMPLOYER", "COMMUNITY"] as const;   // v4.2
export const VCTS_BY_KIND = {
  COLLEGE: [VCT.STUDENT_ENROLMENT, VCT.SEMESTER_RESULT, VCT.DEGREE],
  EMPLOYER: [VCT.EMPLOYMENT],
  COMMUNITY: [VCT.MEMBERSHIP],
} as const;
```

Claims are listed in issuance order (§5.4 step 3).

| vct | Disclosable claim | Type | Constraint |
|---|---|---|---|
| student-enrolment | `currentStudent` | boolean | Always `true` at issuance |
| | `institutionName` | string | 1–120 chars |
| | `programme` | string | 1–120 chars |
| | `academicYear` | string | Regex `^\d{4}-\d{2}$` (e.g. `2025-26`) |
| | `ageOver18` | boolean | Computed at issuance (rule below) |
| | `ageOver21` | boolean | Computed at issuance |
| semester-result | `result` | string | `"PASS"` or `"FAIL"` |
| | `sgpa` | number | 0.00–10.00, two decimals |
| | `semester` | integer | 1–8 |
| | `programme` | string | 1–120 chars |
| | `academicYear` | string | as above |
| degree | `degreeAwarded` | boolean | Always `true` at issuance |
| | `degreeName` | string | 1–120 chars |
| | `institutionName` | string | 1–120 chars |
| | `graduationYear` | integer | 1950–2100 |
| employment | `currentEmployee` | boolean | Always `true` at issuance |
| | `employerName` | string | 1–120 chars |
| | `role` | string | 1–80 chars |
| | `department` | string | 1–80 chars |
| | `employedSince` | string | Regex `^\d{4}-(0[1-9]\|1[0-2])$` (e.g. `2024-07`) |
| | `ageOver18` | boolean | Computed at issuance |
| | `ageOver21` | boolean | Computed at issuance |
| membership | `activeMember` | boolean | Always `true` at issuance |
| | `communityName` | string | 1–120 chars |
| | `membershipTier` | string | 1–40 chars |
| | `memberSince` | string | Regex as `employedSince` |
| | `ageOver18` | boolean | Computed at issuance |
| | `ageOver21` | boolean | Computed at issuance |

Display names (UI): `"Student enrolment"`, `"Semester result"`, `"Degree"`, `"Employment"`, `"Membership"`. Claim labels: `currentStudent` → "Current student", `institutionName` → "Institution name", `programme` → "Programme", `academicYear` → "Academic year", `result` → "Result", `sgpa` → "SGPA", `semester` → "Semester", `degreeAwarded` → "Degree awarded", `degreeName` → "Degree", `graduationYear` → "Graduation year", `currentEmployee` → "Current employee", `employerName` → "Employer", `role` → "Role", `department` → "Department", `employedSince` → "Employed since", `activeMember` → "Active member", `communityName` → "Community", `membershipTier` → "Membership tier", `memberSince` → "Member since", `ageOver18` → "Over 18", `ageOver21` → "Over 21".

**Age facts (D-20).** At issuance the issuer computes, from `issuer.members.birth_date` and the issuance date `d` (UTC): `ageOverN = birth_date <= d − N years` (calendar years; a person born on 29 February turns N on 1 March in non-leap years). The birth date is never a claim. The facts are fixed for the credential's lifetime; a person who turns 18 after issuance needs a new credential (§11.5).

Validity: student-enrolment `exp = iat + 180 days`; semester-result `exp = iat + 365 days`; employment and membership `exp = iat + 365 days`; degree `exp = iat + 3650 days`.

Reserved claim names that MUST NOT appear as disclosure claim names: `_sd`, `_sd_alg`, `...`, `iss`, `iat`, `nbf`, `exp`, `vct`, `cnf`, `status`, `sub`, `aud`, `jti`.

## 5.3 Credential structure

Issuer-signed JWT header (`typ` is the constant `SD_JWT_VC_TYP = "dc+sd-jwt"`, D-03):

```json
{ "alg": "ES256", "typ": "dc+sd-jwt", "kid": "<issuer key thumbprint>" }
```

Issuer-signed JWT payload (all members below are always visible):

```json
{
  "iss": "https://proofpass-college-demo.vercel.app",
  "iat": 1766300000,
  "nbf": 1766300000,
  "exp": 1781852000,
  "vct": "urn:proofpass:vct:student-enrolment:v1",
  "cnf": { "jwk": { "kty": "EC", "crv": "P-256", "x": "...", "y": "..." } },
  "status": { "status_list": { "idx": 4821, "uri": "https://proofpass-college-demo.vercel.app/status/0b6c0d1e-7d8e-4f1a-9a6b-2f3c4d5e6f70" } },
  "_sd": ["<digest>", "<digest>", "<digest>", "<digest>", "<digest>", "<digest>", "<decoy>", "<decoy>"],
  "_sd_alg": "sha-256"
}
```

`iat`, `nbf` are truncated to the start of the UTC day (`Math.floor(now / 86400) * 86400`) to reduce timing correlation. `exp = nbf + validity`.

## 5.4 Issuance algorithm (`sdjwt/issue.ts`)

§5.4–§5.6 define required behaviour. If the D-04 gate passes, `sdjwt/*.ts` wraps the library and MUST still produce and accept exactly this structure (header, payload members, disclosure format, `~` serialisation, KB-JWT members, `sd_hash`). Two library-dependent details are allowed to differ and are therefore not asserted byte-for-byte: the number of decoy digests and the order of `_sd`. Every other property is asserted by the vectors (§5.12).

`issueSdJwtVc(input: { issuer: string; vct: VctId; claims: Record<string, ClaimValue>; holderPublicJwk: JWK; statusIdx: number; statusUri: string; issuerPrivateJwk: JWK; issuerKid: string; now: number }): Promise<string>`

1. Validate `claims` against §5.2 for `vct`; reject unknown or missing claims.
2. `assertP256PublicJwk(holderPublicJwk)`.
3. For each claim, in the order of the table in §5.2:
   1. `salt = base64url(16 random bytes)`.
   2. `disclosureJson = JSON.stringify([salt, claimName, claimValue])`.
   3. `disclosure = base64url(utf8(disclosureJson))`.
   4. `digest = base64url(sha256(ascii(disclosure)))`.
4. Add exactly 2 decoy digests: `base64url(sha256(16 random bytes))` each.
5. `_sd` = all digests sorted in ascending lexicographic (code-unit) order.
6. Build the payload of §5.3 with `iat`/`nbf`/`exp` per §5.3.
7. Sign with `new jose.CompactSign(utf8(JSON.stringify(payload))).setProtectedHeader({ alg: "ES256", typ: "dc+sd-jwt", kid }).sign(issuerPrivateKey)`.
8. Return `issuerJwt + "~" + disclosures.join("~") + "~"` (one `~` after each disclosure; the string ends with `~`).

## 5.5 Presentation algorithm (`sdjwt/present.ts`)

`createPresentation(input: { credential: string; disclose: string[]; holderPrivateJwk: JWK; audience: string; nonce: string; now: number }): Promise<string>`

1. Split `credential` on `~`. Element 0 is the issuer JWT; the last element MUST be empty (credential ends with `~`); the elements in between are disclosures.
2. Decode each disclosure (as in §5.6 step 12). Keep only disclosures whose claim name is in `disclose`. If a name in `disclose` has no disclosure, throw `DISCLOSURE_NOT_AVAILABLE`.
3. `presentedSdJwt = issuerJwt + "~" + selected.join("~") + "~"`. If `selected` is empty, `presentedSdJwt = issuerJwt + "~"`.
4. `sd_hash = base64url(sha256(ascii(presentedSdJwt)))`.
5. KB-JWT header `{ "alg": "ES256", "typ": "kb+jwt" }`; payload `{ "iat": now, "aud": audience, "nonce": nonce, "sd_hash": sd_hash }`; sign with the holder private key.
6. Return `presentedSdJwt + kbJwt`.

## 5.6 Verification algorithm (`sdjwt/verify.ts` + platform `server/verify-presentation.ts`)

`packages/core` exposes `verifySdJwtPresentation(input, deps)`, where `deps` provides `resolveIssuerKey(iss, kid)` and `resolveStatus(uri, idx)`. The platform wires `deps` to the registry and safeFetch and adds the request-state steps (18 and 23). The steps run in this exact order; the first failure stops verification. Clock skew tolerance `SKEW = 60` seconds. All codes are in `outcome.ts`. "UNABLE" means outcome `UNABLE_TO_VERIFY`, which is never final (§7.4).

| # | Step | Failure outcome / code |
|---|---|---|
| 1 | Total length ≤ 32,768 characters | REJECTED / `PRESENTATION_TOO_LARGE` |
| 2 | Split on `~`: ≥ 2 parts (`jwt~kb` is a presentation with zero disclosures, §5.5 step 3; DV-06); first part is the issuer JWT; last part is the KB-JWT (non-empty); middle parts are disclosures (may be zero); no empty middle part | REJECTED / `MALFORMED_PRESENTATION` |
| 3 | Issuer JWT protected header: `alg === "ES256"`, `typ === SD_JWT_VC_TYP` (`"dc+sd-jwt"`), `kid` is a non-empty string, no `jku`, `x5u`, `jwk` or `crit` members | REJECTED / `BAD_ISSUER_HEADER` |
| 4 | Payload JSON (unverified at this point): `iss` (string), `iat`, `exp` (numbers), `vct` (string), `cnf.jwk` (valid P-256 public JWK), `status.status_list.idx` (integer 0–16383), `status.status_list.uri` (string), `_sd` (array of strings), `_sd_alg === "sha-256"` | REJECTED / `BAD_CREDENTIAL_PAYLOAD` |
| 5 | `iss` equals the `origin` of an issuer row in `platform.issuers` with `state = 'ACTIVE'` | REJECTED / `ISSUER_NOT_REGISTERED` |
| 6 | Onchain `getIssuer(issuerIdHash(iss))`: `exists && active`; onchain `metadataUri` equals the DB `metadata_uri` | REJECTED / `ISSUER_INACTIVE_ONCHAIN`; RPC failure → UNABLE / `CHAIN_UNAVAILABLE` |
| 7 | Fetch issuer metadata from `metadataUri` via safeFetch (`allowedOrigin = iss`, `accept = application/json`). Parse `{ issuer, jwks: { keys } }`; `issuer === iss`; find the key whose `kid === header.kid`; `thumbprint(key) === kid` | Fetch failure → UNABLE / `ISSUER_METADATA_UNAVAILABLE`; key missing or mismatch → REJECTED / `UNKNOWN_SIGNING_KEY` |
| 8 | Onchain `getKey(issuerIdHash, thumbprintBytes32)`: state `ACTIVE`, or state `RETIRED` and `payload.iat < retiredAt`. `NONE` or `COMPROMISED` fail. | REJECTED / `SIGNING_KEY_NOT_AUTHORISED`; RPC failure → UNABLE / `CHAIN_UNAVAILABLE` |
| 9 | Verify the issuer JWT signature with that key (`algorithms: ["ES256"]`) | REJECTED / `BAD_ISSUER_SIGNATURE` |
| 10 | Time: `nbf` (if present) ≤ now + SKEW and `exp` > now − SKEW | REJECTED / `CREDENTIAL_NOT_YET_VALID` or `CREDENTIAL_EXPIRED` |
| 11 | `request.vcts` contains `vct` (D-21) | REJECTED / `WRONG_CREDENTIAL_TYPE` |
| 12 | Each disclosure: base64url-decodes to a UTF-8 JSON array of length 3 `[salt: string, name: string, value]`; `name` not reserved (§5.2) and allowed for this `vct`; its digest (§5.4 step 3.4) is in `_sd`; no digest twice; no claim name twice | REJECTED / `BAD_DISCLOSURE` |
| 13 | KB-JWT header `alg === "ES256"`, `typ === "kb+jwt"`; signature verifies with `cnf.jwk` | REJECTED / `BAD_HOLDER_PROOF` |
| 14 | KB-JWT `aud === request.audience` | REJECTED / `AUDIENCE_MISMATCH` |
| 15 | KB-JWT `nonce === request.nonce` (constant-time compare) | REJECTED / `NONCE_MISMATCH` |
| 16 | KB-JWT `iat` within ±120 s of now | REJECTED / `HOLDER_PROOF_STALE` |
| 17 | `sd_hash === base64url(sha256(ascii(everything before the KB-JWT, including the final ~)))` | REJECTED / `SD_HASH_MISMATCH` |
| 18 | **Acquire** the request (§9.11 step 4): conditional update `PENDING → VERIFYING`. Not acquired → see §9.11 step 4 for the exact response. | — |
| 19 | Status: `status.status_list.uri` origin MUST equal `iss`; fetch and verify the status list token (§5.7.4); read entry `idx` | Origin mismatch → REJECTED / `STATUS_URI_NOT_ALLOWED`; fetch failure → UNABLE / `STATUS_UNAVAILABLE`; stale list → UNABLE / `STATUS_STALE`; invalid token → REJECTED / `BAD_STATUS_LIST`; anchor mismatch (F-22 enabled) → UNABLE / `STATUS_ANCHOR_MISMATCH` |
| 20 | Status value `0` passes; `1` → REJECTED / `CREDENTIAL_REVOKED`; `2` → REJECTED / `CREDENTIAL_SUSPENDED`; `3` → REJECTED / `BAD_STATUS_LIST` | |
| 21 | Disclosed claim names ⊆ `request.requiredClaims ∪ request.optionalClaims` | REJECTED / `UNREQUESTED_DISCLOSURE` |
| 22 | Every name in `request.requiredClaims` is disclosed | INCOMPLETE / `REQUIRED_CLAIM_MISSING` |
| 23 | **Finalise** (§9.11 step 6): VERIFIED / `OK` if all passed; otherwise the outcome from steps 19–22. UNABLE from step 19 **releases** the request back to `PENDING` instead of finalising. | — |

Why acquisition happens at step 18: only a presentation whose holder proof verifies for this exact nonce and audience can acquire the request, so junk cannot lock or burn it. Steps 1–17 make no database writes. A dependency outage before step 18 leaves the request untouched; an outage in step 19 releases it. The request is finalised only after every check has run, so exactly one final result exists per request.

## 5.7 Token Status List (`status/*`)

### 5.7.0 Pinning task S-PIN (first task of Phase 1 status work)

Open the revision of `draft-ietf-oauth-status-list` pinned in `docs/VERSIONS.md` and check, item by item, every value in §5.7.1–§5.7.4: allowed `bits` values, bit order within a byte, status value meanings (0, 1, 2), the status list token `typ`, required claims (`sub`, `iat`, `exp`, `ttl`, `status_list`), the referenced-token `status` claim shape (`status_list.idx`, `status_list.uri`), the compression format, and the media type of the status list endpoint. Where the draft differs from this spec, follow the draft, update this spec section in `docs/SPEC.md`, and record the change in `docs/DEVIATIONS.md`. Then write TC-17, TC-18 and TC-23 against the draft's own examples if it contains any.

### 5.7.1 Constants

`BITS = 2`; `LIST_SIZE = 16384` entries (4,096 bytes uncompressed); values `0 = VALID`, `1 = INVALID` (revoked, permanent), `2 = SUSPENDED`, `3` unused.

### 5.7.2 Bit layout (`bits.ts`)

Entry `i` lives in byte `Math.floor(i * BITS / 8)` at bit offset `(i * BITS) % 8`, counted from the least significant bit.
- `getStatus(bytes, i) = (bytes[byte] >> offset) & 0b11`
- `setStatus(bytes, i, v)`: `bytes[byte] = (bytes[byte] & ~(0b11 << offset)) | ((v & 0b11) << offset)`

Unit test: with `i = 0` set to `1` and `i = 3` set to `2`, byte 0 equals `0b10000001` (`0x81`).

### 5.7.3 Status list token (`token.ts`)

Header `{ "alg": "ES256", "typ": "statuslist+jwt", "kid": "<issuer kid>" }`. Payload:

```json
{
  "sub": "https://proofpass-college-demo.vercel.app/status/<listId>",
  "iat": 1766300000,
  "exp": 1766386400,
  "ttl": 300,
  "status_list": { "bits": 2, "lst": "<base64url(zlib-deflate(bytes))>" }
}
```

Compression: DEFLATE with the ZLIB container (RFC 1950), level 9 (`zlib.deflateSync(bytes, { level: 9 })` in Node). `exp = iat + 86400`.

### 5.7.4 Verifying a status list token (platform)

1. If a cached decoded list for `uri` exists and is younger than `min(ttl, STATUS_CACHE_SECONDS)` seconds, use it and skip to step 7.
2. safeFetch `uri` with `allowedOrigin = iss`, `accept = application/statuslist+jwt`, `maxBytes = 65536`. Failure → UNABLE / `STATUS_UNAVAILABLE`.
3. Header `alg === "ES256"`, `typ === "statuslist+jwt"`; `kid` resolves through steps 7–8 of §5.6 for the same issuer; signature verifies. Failure → REJECTED / `BAD_STATUS_LIST`.
4. `sub === uri` (a list served under the wrong identifier is rejected) and `status_list.bits === 2`. Failure → REJECTED / `BAD_STATUS_LIST`.
5. Freshness: `exp > now − SKEW`. An expired list is treated as stale, never as valid: UNABLE / `STATUS_STALE`.
6. `bytes = zlib.inflateSync(base64urlDecode(lst))`; `bytes.length === 4096`, else REJECTED / `BAD_STATUS_LIST`. If F-22 is enabled (`STATUS_ANCHOR_REQUIRED=true`): read `getStatusAnchor(issuerIdHash, listIdHash(uri))` (never cached) and require `sha256Hex(bytes) === anchor.digest`, else UNABLE / `STATUS_ANCHOR_MISMATCH`. Store the decoded bytes in the cache.
7. Read entry `idx` with `getStatus`.

The status mechanism therefore fails closed: no path through this procedure produces VERIFIED without a fresh, correctly signed list.

## 5.8 Issuer metadata (`GET /.well-known/jwt-vc-issuer`)

```json
{
  "issuer": "https://proofpass-college-demo.vercel.app",
  "jwks": { "keys": [ { "kty": "EC", "crv": "P-256", "x": "...", "y": "...", "kid": "<thumbprint>", "use": "sig", "alg": "ES256" } ] }
}
```

Contains keys in state `ACTIVE` and `RETIRED`; never `COMPROMISED`. `Content-Type: application/json`, `Cache-Control: public, max-age=60`.

## 5.9 Issuance proof of possession (`proof/pop.ts`)

Wallet creates a JWT: header `{ "alg": "ES256", "typ": "openid4vci-proof+jwt", "jwk": <holder public JWK> }`, payload `{ "aud": ISSUER_ORIGIN, "nonce": cNonce, "iat": now }`.

Issuer verifies: header `alg`, `typ` exact; `assertP256PublicJwk(header.jwk)`; signature verifies with `header.jwk`; `aud === ISSUER_ORIGIN`; `nonce` matches the offer's current unexpired, unused `c_nonce`; `iat` within ±120 s. The verified `header.jwk` becomes `cnf.jwk`.

## 5.10 Onchain identifiers (`chain/ids.ts`)

- `issuerIdHash(origin) = keccak256(toBytes(origin))` where `origin` is the exact `iss` string.
- `listIdHash(uri) = keccak256(toBytes(uri))`.
- `thumbprintBytes32(jwk)` per §5.1.

## 5.11 Policy canonical hash (`policy/canonical.ts`)

`canonicalJson(value)`: JSON with object keys sorted ascending at every level, arrays kept in order, no whitespace. `policyHash = sha256Hex(utf8(canonicalJson(policy)))`.

## 5.12 Test vectors

`scripts/gen-vectors.ts` generates, with fixed keys stored in the file, `packages/core/test/vectors/vectors.json` containing: one issued credential per vct; one valid presentation per seeded policy; and one invalid presentation per REJECTED code in §5.6 that can be produced offline (steps 2, 3, 4, 9, 10, 12, 13, 14, 15, 16, 17, 21) plus one INCOMPLETE. `sdjwt.verify.test.ts` asserts the exact outcome and code for every vector.

## 5.13 SD-JWT library gate (`sdjwt.gate.test.ts`) and interoperability

Run in the first 2 hours of Phase 1, before any other `sdjwt` code is written. Each test uses the library only, with keys generated by `keys.ts`.

| ID | Gate test |
|---|---|
| G-01 | Issue an SD-JWT VC with ES256, header `typ: "dc+sd-jwt"`, `kid`, `vct`, `cnf.jwk`, `status` and four selectively disclosable claims |
| G-02 | Create a presentation disclosing a chosen subset, with a Key Binding JWT containing `aud`, `nonce`, `iat` and `sd_hash` |
| G-03 | Verify that presentation with key binding required, using the issuer public key and the holder key from `cnf.jwk` |
| G-04 | Verification fails for: tampered disclosure, wrong KB-JWT key, wrong `sd_hash` |
| G-05 | `alg: none` and HS256 issuer JWTs are rejected |
| G-06 | The same issue/present/verify code runs in Node 22 and in Chromium and WebKit (run through a Playwright page that imports the bundled module) |
| G-07 | The library lets the caller supply verification keys (no automatic fetching of `jku`/`x5u` or issuer URLs) |
| G-08 | The library's maintained repository shows a release within the last 6 months, and its documentation names the SD-JWT VC draft revision it targets |

**Decision rule:** all eight pass → library path. Any fails → own implementation per §5.4–§5.6. Record the result, library version and failing test IDs in `docs/DEVIATIONS.md`.

**Interoperability (`sdjwt.interop.test.ts`), own-implementation path only:**
1. A credential issued by §5.4 is parsed by the library, and the decoded claims equal the input claims.
2. A presentation created by §5.5 is verified by the library with key binding required.
3. A failure caused only by the library's draft revision (for example a different expected `typ`) is recorded in `docs/DEVIATIONS.md` and the test is marked `it.fails` naming the reason. Any other failure is a bug in `packages/core` and MUST be fixed.

---

# 6. Smart contract (`packages/contracts`)

**v4.2: no change to this section (D-24).** Every issuer kind uses the same `IssuerRegistry` functions; anchoring (F-22) uses the existing `setStatusAnchor`.

## 6.1 `IssuerRegistry.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControlDefaultAdminRules} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";

contract IssuerRegistry is AccessControlDefaultAdminRules {
    enum KeyState { NONE, ACTIVE, RETIRED, COMPROMISED }

    struct Issuer {
        address controller;
        string metadataUri;
        bool active;
        bool exists;
        uint64 registeredAt;
    }

    struct KeyRecord {
        KeyState state;
        uint64 addedAt;
        uint64 retiredAt;
    }

    struct StatusAnchor {
        bytes32 digest;
        uint64 version;
        uint64 updatedAt;
    }

    mapping(bytes32 => Issuer) private _issuers;
    mapping(bytes32 => mapping(bytes32 => KeyRecord)) private _keys;
    mapping(bytes32 => mapping(bytes32 => StatusAnchor)) private _anchors;

    event IssuerRegistered(bytes32 indexed issuerIdHash, address indexed controller, string metadataUri, bytes32 initialKey);
    event IssuerActiveChanged(bytes32 indexed issuerIdHash, bool active);
    event IssuerControllerChanged(bytes32 indexed issuerIdHash, address indexed controller);
    event KeyAdded(bytes32 indexed issuerIdHash, bytes32 indexed thumbprint);
    event KeyRetired(bytes32 indexed issuerIdHash, bytes32 indexed thumbprint, uint64 retiredAt);
    event KeyCompromised(bytes32 indexed issuerIdHash, bytes32 indexed thumbprint);
    event StatusAnchorUpdated(bytes32 indexed issuerIdHash, bytes32 indexed listIdHash, bytes32 digest, uint64 version);

    error IssuerAlreadyExists();
    error IssuerNotFound();
    error NotIssuerControllerOrAdmin();
    error NotIssuerController();
    error InvalidAddress();
    error EmptyMetadataUri();
    error KeyAlreadyExists();
    error KeyNotActive();
    error KeyNotFound();
    error VersionNotIncreasing();
    error IssuerInactive();
    error ZeroValue();
    error KeyAlreadyCompromised();

    constructor(uint48 initialDelay, address initialAdmin)
        AccessControlDefaultAdminRules(initialDelay, initialAdmin) {}

    modifier issuerExists(bytes32 id) {
        if (!_issuers[id].exists) revert IssuerNotFound();
        _;
    }

    modifier onlyControllerOrAdmin(bytes32 id) {
        if (msg.sender != _issuers[id].controller && !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) {
            revert NotIssuerControllerOrAdmin();
        }
        _;
    }

    function registerIssuer(bytes32 id, address controller, string calldata metadataUri, bytes32 initialKey)
        external onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (id == bytes32(0) || initialKey == bytes32(0)) revert ZeroValue();
        if (_issuers[id].exists) revert IssuerAlreadyExists();
        if (controller == address(0)) revert InvalidAddress();
        if (bytes(metadataUri).length == 0) revert EmptyMetadataUri();
        _issuers[id] = Issuer(controller, metadataUri, true, true, uint64(block.timestamp));
        _keys[id][initialKey] = KeyRecord(KeyState.ACTIVE, uint64(block.timestamp), 0);
        emit IssuerRegistered(id, controller, metadataUri, initialKey);
        emit KeyAdded(id, initialKey);
    }

    function setIssuerActive(bytes32 id, bool active) external onlyRole(DEFAULT_ADMIN_ROLE) issuerExists(id) {
        _issuers[id].active = active;
        emit IssuerActiveChanged(id, active);
    }

    function setIssuerController(bytes32 id, address controller) external onlyRole(DEFAULT_ADMIN_ROLE) issuerExists(id) {
        if (controller == address(0)) revert InvalidAddress();
        _issuers[id].controller = controller;
        emit IssuerControllerChanged(id, controller);
    }

    function addKey(bytes32 id, bytes32 thumbprint) external issuerExists(id) onlyControllerOrAdmin(id) {
        if (thumbprint == bytes32(0)) revert ZeroValue();
        if (!_issuers[id].active) revert IssuerInactive();
        if (_keys[id][thumbprint].state != KeyState.NONE) revert KeyAlreadyExists();
        _keys[id][thumbprint] = KeyRecord(KeyState.ACTIVE, uint64(block.timestamp), 0);
        emit KeyAdded(id, thumbprint);
    }

    function retireKey(bytes32 id, bytes32 thumbprint) external issuerExists(id) onlyControllerOrAdmin(id) {
        KeyRecord storage k = _keys[id][thumbprint];
        if (k.state != KeyState.ACTIVE) revert KeyNotActive();
        k.state = KeyState.RETIRED;
        k.retiredAt = uint64(block.timestamp);
        emit KeyRetired(id, thumbprint, k.retiredAt);
    }

    function markKeyCompromised(bytes32 id, bytes32 thumbprint) external issuerExists(id) onlyControllerOrAdmin(id) {
        KeyRecord storage k = _keys[id][thumbprint];
        if (k.state == KeyState.NONE) revert KeyNotFound();
        if (k.state == KeyState.COMPROMISED) revert KeyAlreadyCompromised();
        k.state = KeyState.COMPROMISED;
        emit KeyCompromised(id, thumbprint);
    }

    function setStatusAnchor(bytes32 id, bytes32 listIdHash, bytes32 digest, uint64 version) external issuerExists(id) {
        if (msg.sender != _issuers[id].controller) revert NotIssuerController();
        if (listIdHash == bytes32(0) || digest == bytes32(0)) revert ZeroValue();
        if (!_issuers[id].active) revert IssuerInactive();
        StatusAnchor storage a = _anchors[id][listIdHash];
        if (version <= a.version) revert VersionNotIncreasing();
        a.digest = digest;
        a.version = version;
        a.updatedAt = uint64(block.timestamp);
        emit StatusAnchorUpdated(id, listIdHash, digest, version);
    }

    function getIssuer(bytes32 id) external view returns (Issuer memory) { return _issuers[id]; }
    function getKey(bytes32 id, bytes32 thumbprint) external view returns (KeyRecord memory) { return _keys[id][thumbprint]; }
    function getStatusAnchor(bytes32 id, bytes32 listIdHash) external view returns (StatusAnchor memory) { return _anchors[id][listIdHash]; }
}
```

`initialDelay` for deployment: `86400` (1 day) on Base Sepolia, `0` in local tests.

**Key-state rules (normative):** `NONE → ACTIVE` (register or `addKey`), `ACTIVE → RETIRED` (`retireKey`), `ACTIVE → COMPROMISED` and `RETIRED → COMPROMISED` (`markKeyCompromised`). No other transition exists. A `COMPROMISED` or `RETIRED` key can never become `ACTIVE` again, because `addKey` reverts for any state other than `NONE`.

## 6.2 Hardhat configuration (`hardhat.config.ts`)

- Solidity `0.8.28`, optimizer enabled, `runs: 200`, `evmVersion: "cancun"`.
- Networks: `hardhatMainnet` (simulated, type `edr-simulated`) for tests; `baseSepolia` type `http`, `chainId: 84532`, `url: configVariable("RPC_URL_PRIMARY")`, `accounts: [configVariable("DEPLOYER_PRIVATE_KEY")]`.
- Verification: `verify.etherscan.apiKey: configVariable("ETHERSCAN_API_KEY")`.
- Secrets are supplied through Hardhat's `configVariable` (environment or Hardhat keystore). They MUST NOT appear in the config file.

## 6.3 Contract tests (`test/IssuerRegistry.ts`, `node:test` + viem via `network.connect()`)

| ID | Test |
|---|---|
| C-01 | Admin registers issuer; `getIssuer` returns controller, metadataUri, active, exists; initial key ACTIVE; both events emitted |
| C-02 | Non-admin `registerIssuer` reverts with `AccessControlUnauthorizedAccount` |
| C-03 | Duplicate registration reverts `IssuerAlreadyExists` |
| C-04 | Zero controller reverts `InvalidAddress`; empty URI reverts `EmptyMetadataUri` |
| C-05 | Controller adds key; second add of same key reverts `KeyAlreadyExists` |
| C-06 | Stranger adds key → `NotIssuerControllerOrAdmin` |
| C-07 | Retire sets `RETIRED` and `retiredAt = block.timestamp`; retiring a non-active key reverts `KeyNotActive` |
| C-08 | Mark compromised from ACTIVE and from RETIRED; unknown key reverts `KeyNotFound` |
| C-09 | `setStatusAnchor` by controller succeeds; by admin reverts `NotIssuerController`; same or lower version reverts `VersionNotIncreasing` |
| C-10 | Inactive issuer: `addKey` and `setStatusAnchor` revert `IssuerInactive` |
| C-11 | Admin transfer is two-step with delay (`beginDefaultAdminTransfer`, cannot accept before delay) |
| C-12 | Unknown issuer: every mutating call reverts `IssuerNotFound` |
| C-13 | Zero `id` or zero `initialKey` in `registerIssuer`, zero thumbprint in `addKey`, zero `listIdHash` or `digest` in `setStatusAnchor` revert `ZeroValue` |
| C-14 | A RETIRED or COMPROMISED key cannot be re-added (`KeyAlreadyExists`); marking a COMPROMISED key again reverts `KeyAlreadyCompromised` |
| C-15 | `setIssuerController` by admin emits `IssuerControllerChanged`; the new controller can add keys and the old one cannot |
| C-16 | Every state-changing function emits its event with the exact arguments (one assertion per event) |

## 6.4 Deployment

Ignition module `ignition/modules/IssuerRegistry.ts` deploys `IssuerRegistry(86400, PLATFORM_ADMIN_ADDRESS)`. After deployment:
1. `hardhat verify --network baseSepolia <address> 86400 <PLATFORM_ADMIN_ADDRESS>`.
2. Write `deployments.json`: `{ "chainId": 84532, "address": "0x...", "deployTx": "0x...", "deployBlock": 0, "verifiedUrl": "https://sepolia.basescan.org/address/0x...#code" }`.
3. Run `pnpm --filter @proofpass/contracts export-abi` to regenerate `packages/core/src/chain/abi.ts`.

## 6.5 Chain client (`packages/chain`)

- Chain selection: `CHAIN_ID=84532` → viem `baseSepolia`; `CHAIN_ID=31337` → viem `hardhat` (integration tests, single transport `http://127.0.0.1:8545`). Any other value fails env validation.
- `publicClient = createPublicClient({ chain: baseSepolia, transport: fallback([http(RPC_URL_PRIMARY, { timeout: 4000 }), http(RPC_URL_SECONDARY, { timeout: 4000 })]) })`.
- Reads use `blockTag: "latest"`. `registry-read.ts` caches `getIssuer` and `getKey` results in an in-memory map for 30 s (`CHAIN_CACHE_SECONDS`), keyed by function + args. `getStatusAnchor` is never cached.
- Writes (`registry-write.ts`): `walletClient.writeContract` then `publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 60000 })`; a reverted receipt throws `CHAIN_TX_REVERTED`. Returns `{ txHash, blockNumber }`.
- Platform writes use `PLATFORM_ADMIN_PRIVATE_KEY`; issuer writes use `ISSUER_CONTROLLER_PRIVATE_KEY`. Both are testnet-only keys.

## 6.6 Operational procedures

| Situation | Procedure | Who |
|---|---|---|
| Emergency issuer suspension | `POST /api/v1/admin/issuers/:id/state {active:false}` → `setIssuerActive(false)`; all verifications fail at step 6 within `CHAIN_CACHE_SECONDS` | Platform admin |
| Issuer signing key compromised | Issuer: `POST /api/v1/keys/:kid/compromised` (F-19, P2). If F-19 is not built, platform admin calls `markKeyCompromised` with `apps/platform/scripts/mark-key-compromised.ts <origin> <kid>` | Issuer controller or platform admin |
| Issuer controller wallet lost or compromised | Platform admin calls `setIssuerController` with `apps/platform/scripts/set-issuer-controller.ts <origin> <newAddress>`; update `ISSUER_CONTROLLER_PRIVATE_KEY` | Platform admin |
| Platform admin key lost | Not recoverable on this contract; deploy a new registry and re-register issuers (documented limitation) | — |
| Platform admin handover | `beginDefaultAdminTransfer(newAdmin)`, wait 1 day, `acceptDefaultAdminTransfer()` from the new admin | Platform admin |

Every procedure writes an `audit_log` row in the app that performs it.

---

# 7. Database

PostgreSQL 16. Database `proofpass` holds schemas `platform` and `issuer` (College issuer); databases `proofpass_corp` and `proofpass_club` hold schema `issuer` for the Employer and Community issuers (D-12, D-19). Extension `pgcrypto` (for `gen_random_uuid()`) in every database. Roles (D-17), shared by all databases:
- `pp_migrator`: owns schemas `issuer` and `platform`; used only by `db:migrate` and `db:seed` through `DATABASE_URL_MIGRATOR`.
- `pp_issuer` (runtime, issuer app): `USAGE` on schema `issuer`; `SELECT, INSERT, UPDATE, DELETE` on its tables via `ALTER DEFAULT PRIVILEGES FOR ROLE pp_migrator IN SCHEMA issuer GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pp_issuer`. No `CREATE`.
- `pp_platform` (runtime, platform app): the same on schema `platform` only.
No runtime role has any privilege on the other schema or on `public`. `scripts/db-init-issuers.sql` creates `proofpass_corp` and `proofpass_club`, the extension, schema `issuer` owned by `pp_migrator`, and the same `pp_issuer` grants; the issuer migrations run against each issuer database with that deployment's `DATABASE_URL_MIGRATOR`. `audit_log` tables additionally get `REVOKE UPDATE, DELETE ... FROM pp_issuer / pp_platform` (append-only). Drizzle schemas MUST mirror the DDL below exactly (names, types, constraints, indexes). Migrations are generated with `drizzle-kit generate` and applied with `drizzle-kit migrate` per app, both using `DATABASE_URL_MIGRATOR`.

## 7.1 Schema `issuer`

```sql
CREATE SCHEMA IF NOT EXISTS issuer;

CREATE TABLE issuer.admins (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,             -- scrypt$N$r$p$saltB64$hashB64
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE issuer.sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id     uuid NOT NULL REFERENCES issuer.admins(id) ON DELETE CASCADE,
  token_hash   text NOT NULL UNIQUE,       -- sha256 hex of cookie token
  expires_at   timestamptz NOT NULL,       -- absolute limit: created_at + 12 h
  last_seen_at timestamptz NOT NULL DEFAULT now(),  -- idle limit: 30 min
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_expires_idx ON issuer.sessions (expires_at);

CREATE TABLE issuer.audit_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    uuid,                         -- issuer.admins.id, NULL for scripts
  action      text NOT NULL CHECK (action IN ('OFFER_CREATED','OFFER_CANCELLED','CERTIFICATE_GENERATED','CREDENTIAL_REVOKED','CREDENTIAL_SUSPENDED','CREDENTIAL_REINSTATED','KEY_GENERATED','KEY_ROTATED','KEY_RETIRED','KEY_MARKED_COMPROMISED','DEMO_RESET','HOUSEKEEPING')),  -- P-6
  target      text,                         -- credential id, kid or offer id
  details     jsonb NOT NULL DEFAULT '{}',  -- never secrets or claim values
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issuer_audit_created_idx ON issuer.audit_log (created_at DESC);

CREATE TABLE issuer.signing_keys (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kid                   text NOT NULL UNIQUE,            -- RFC 7638 thumbprint
  public_jwk            jsonb NOT NULL,
  private_jwk_encrypted text NOT NULL,                   -- base64(iv(12) || ciphertext+tag), AES-256-GCM with ISSUER_KEY_ENCRYPTION_KEY
  state                 text NOT NULL CHECK (state IN ('PENDING','ACTIVE','RETIRED','COMPROMISED')),
  is_current            boolean NOT NULL DEFAULT false,  -- the key used to sign new credentials
  onchain_add_tx        text,
  onchain_retire_tx     text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  retired_at            timestamptz
);
CREATE UNIQUE INDEX signing_keys_one_current ON issuer.signing_keys (is_current) WHERE is_current;

CREATE TABLE issuer.members (                 -- v4.2: replaces issuer.students
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_ref        text NOT NULL UNIQUE,      -- roll number, employee ID or membership number (fake demo values only)
  display_name      text NOT NULL,             -- fake demo names only, e.g. "Demo Student 001"
  birth_date        date NOT NULL,             -- used only to compute ageOver18/ageOver21 at issuance (D-20)
  active            boolean NOT NULL,          -- enrolled / employed / active member
  attributes        jsonb NOT NULL,            -- kind-specific, validated by server/kinds.ts (§9.23)
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE issuer.semester_results (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id      uuid NOT NULL REFERENCES issuer.members(id) ON DELETE CASCADE,
  semester       integer NOT NULL CHECK (semester BETWEEN 1 AND 8),
  result         text NOT NULL CHECK (result IN ('PASS','FAIL')),
  sgpa           numeric(4,2) NOT NULL CHECK (sgpa BETWEEN 0 AND 10),
  academic_year  text NOT NULL CHECK (academic_year ~ '^\d{4}-\d{2}$'),
  UNIQUE (member_id, semester)
);

CREATE TABLE issuer.status_lists (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),   -- listId used in URI
  uri           text NOT NULL UNIQUE,                          -- ISSUER_ORIGIN/status/<id>
  bits          integer NOT NULL DEFAULT 2 CHECK (bits = 2),
  size          integer NOT NULL DEFAULT 16384 CHECK (size = 16384),
  bytes         bytea NOT NULL,                                -- 4096 bytes, uncompressed
  version       bigint NOT NULL DEFAULT 1,
  token         text NOT NULL,                                 -- current signed status list token
  token_exp     timestamptz NOT NULL,
  anchor_tx     text,
  anchored_version bigint,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE issuer.credentials (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id        uuid NOT NULL REFERENCES issuer.members(id) ON DELETE RESTRICT,
  vct              text NOT NULL CHECK (vct IN ('urn:proofpass:vct:student-enrolment:v1','urn:proofpass:vct:semester-result:v1','urn:proofpass:vct:degree:v1','urn:proofpass:vct:employment:v1','urn:proofpass:vct:membership:v1')),
  claims           jsonb NOT NULL,                       -- snapshot of disclosable claims at offer time
  semester         integer,                              -- for semester-result only
  status_list_id   uuid NOT NULL REFERENCES issuer.status_lists(id),
  status_idx       integer NOT NULL CHECK (status_idx BETWEEN 0 AND 16383),
  state            text NOT NULL CHECK (state IN ('OFFERED','ISSUED','REVOKED','SUSPENDED','OFFER_EXPIRED','LOCKED')),
  channel          text NOT NULL CHECK (channel IN ('DIGITAL','DIRECT','PAPER')),
  holder_thumbprint text,                                -- thumbprint of cnf.jwk after issuance
  issued_at        timestamptz,
  expires_at       timestamptz,
  revoked_at       timestamptz,
  revocation_reason text CHECK (revocation_reason IN ('LEFT_ORGANISATION','ISSUED_IN_ERROR','REPLACED','OTHER')),
  anchor_tx        text,                                 -- v4.2 patch P-2: tx of the anchor sent by this credential's last status change; NULL otherwise
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (status_list_id, status_idx)
);
CREATE INDEX credentials_member_idx ON issuer.credentials (member_id);
CREATE INDEX credentials_holder_idx ON issuer.credentials (holder_thumbprint);
CREATE INDEX credentials_state_idx ON issuer.credentials (state);

CREATE TABLE issuer.offers (
  id                text PRIMARY KEY,                   -- 22-char base64url offerId
  credential_id     uuid NOT NULL UNIQUE REFERENCES issuer.credentials(id) ON DELETE CASCADE,
  channel           text NOT NULL CHECK (channel IN ('DIGITAL','DIRECT','PAPER')),
  code_hash         text,                               -- sha256 hex of offer code / normalised claim code; NULL for DIRECT
  doc_id            text UNIQUE,                        -- 22-char base64url, PAPER only
  state             text NOT NULL CHECK (state IN ('OPEN','REDEEMED','EXPIRED','LOCKED','CANCELLED')),
  failed_attempts   integer NOT NULL DEFAULT 0,
  c_nonce           text,
  c_nonce_expires_at timestamptz,
  expires_at        timestamptz NOT NULL,
  redeemed_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK ((channel = 'PAPER') = (doc_id IS NOT NULL)),
  CHECK ((channel = 'DIRECT') = (code_hash IS NULL))
);
CREATE INDEX offers_state_expires_idx ON issuer.offers (state, expires_at);

CREATE TABLE issuer.wallet_links (                    -- v4.2, F-24, D-09a
  secret_hash   text PRIMARY KEY,                     -- base64url sha256 of the mailbox secret (the 'mbx' value)
  member_id     uuid NOT NULL REFERENCES issuer.members(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz
);
CREATE INDEX wallet_links_member_idx ON issuer.wallet_links (member_id);

CREATE TABLE issuer.rate_limits (
  key          text NOT NULL,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL,
  PRIMARY KEY (key, window_start)
);
```

## 7.2 Schema `platform`

```sql
CREATE SCHEMA IF NOT EXISTS platform;

CREATE TABLE platform.users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('ADMIN','VERIFIER')),
  verifier_id   uuid,                                -- set when role = 'VERIFIER'
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE platform.sessions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES platform.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_sessions_expires_idx ON platform.sessions (expires_at);

CREATE TABLE platform.audit_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    uuid,                         -- platform.users.id, NULL for scripts
  action      text NOT NULL CHECK (action IN ('ISSUER_REGISTERED','ISSUER_SUSPENDED','ISSUER_REACTIVATED','VERIFIER_APPROVED','VERIFIER_SUSPENDED','VERIFIER_DOMAIN_VERIFIED','CONTROLLER_CHANGED','KEY_MARKED_COMPROMISED','API_KEY_CREATED','API_KEY_REVOKED','DEMO_RESET')),  -- P-6
  target      text,
  details     jsonb NOT NULL DEFAULT '{}',  -- tx hashes allowed; never secrets
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_audit_created_idx ON platform.audit_log (created_at DESC);

CREATE TABLE platform.issuers (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name               text NOT NULL,
  origin             text NOT NULL UNIQUE,              -- equals iss
  metadata_uri       text NOT NULL,                     -- origin + '/.well-known/jwt-vc-issuer'
  issuer_id_hash     text NOT NULL UNIQUE,              -- 0x-prefixed keccak256(origin)
  controller_address text NOT NULL,
  initial_kid        text NOT NULL,
  kind               text NOT NULL CHECK (kind IN ('COLLEGE','EMPLOYER','COMMUNITY')),  -- v4.2 (D-19, D-24)
  state              text NOT NULL CHECK (state IN ('PENDING','ACTIVE','SUSPENDED')),
  register_tx        text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE platform.verifiers (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                text NOT NULL,
  domain              text NOT NULL UNIQUE,            -- lower-case ASCII (punycode) host
  domain_token        text NOT NULL,                   -- 32-char random challenge
  domain_method       text CHECK (domain_method IN ('DNS','HTTP')),
  domain_verified_at  timestamptz,
  state               text NOT NULL CHECK (state IN ('PENDING_DOMAIN','PENDING_APPROVAL','ACTIVE','SUSPENDED')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE platform.users ADD CONSTRAINT users_verifier_fk FOREIGN KEY (verifier_id) REFERENCES platform.verifiers(id);

CREATE TABLE platform.policies (
  id               text NOT NULL,                       -- e.g. 'student-discount'
  version          integer NOT NULL,
  purpose          text NOT NULL,
  description      text NOT NULL,
  vcts             text[] NOT NULL CHECK (cardinality(vcts) >= 1),  -- v4.2 (D-21)
  required_claims  text[] NOT NULL,
  optional_claims  text[] NOT NULL,
  forbidden_claims text[] NOT NULL,
  policy_hash      text NOT NULL,                       -- §5.11
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, version)
);

CREATE TABLE platform.verification_requests (
  id                text PRIMARY KEY,                   -- 22-char base64url requestId
  verifier_id       uuid NOT NULL REFERENCES platform.verifiers(id),
  policy_id         text NOT NULL,
  policy_version    integer NOT NULL,
  policy_hash       text NOT NULL,
  purpose           text NOT NULL,
  vcts              text[] NOT NULL,                    -- copied from the policy (D-21)
  required_claims   text[] NOT NULL,
  optional_claims   text[] NOT NULL,                    -- subset of policy optional chosen by verifier
  nonce             text,                               -- nulled when COMPLETED, DECLINED, CANCELLED or EXPIRED
  audience          text NOT NULL,                      -- PLATFORM_ORIGIN + '/verifiers/' + verifier_id
  state             text NOT NULL CHECK (state IN ('PENDING','VERIFYING','COMPLETED','DECLINED','CANCELLED','EXPIRED')),
  verifying_until   timestamptz,                        -- lock expiry while state = 'VERIFYING'
  attempts          integer NOT NULL DEFAULT 0,         -- successful acquisitions; max 3
  last_error_code   text,                               -- code of the last non-final attempt (UNABLE_TO_VERIFY, or REJECTED before acquisition), for the verifier UI
  outcome           text CHECK (outcome IN ('VERIFIED','INCOMPLETE','REJECTED')),  -- set only when COMPLETED or DECLINED
  outcome_code      text,
  disclosed_claims  jsonb,                              -- {name: value} only for claims disclosed and requested
  issuer_name       text,
  checks            jsonb,                              -- array of {id, passed}
  expires_at        timestamptz NOT NULL,
  completed_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (policy_id, policy_version) REFERENCES platform.policies(id, version)
);
CREATE INDEX vr_verifier_created_idx ON platform.verification_requests (verifier_id, created_at DESC);
CREATE INDEX vr_state_expires_idx ON platform.verification_requests (state, expires_at);

CREATE TABLE platform.verification_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id    text NOT NULL REFERENCES platform.verification_requests(id) ON DELETE CASCADE,
  verifier_id   uuid NOT NULL REFERENCES platform.verifiers(id),
  kind          text NOT NULL CHECK (kind IN ('CREATED','OPENED','SUBMITTED','UNABLE','REJECTED_ATTEMPT','DECLINED','CANCELLED','EXPIRED','COMPLETED')),
  outcome       text,
  outcome_code  text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ve_request_idx ON platform.verification_events (request_id);

CREATE TABLE platform.verifier_api_keys (           -- v4.2, F-25, D-23
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  verifier_id   uuid NOT NULL REFERENCES platform.verifiers(id) ON DELETE CASCADE,
  label         text NOT NULL,                       -- 1–60 chars, e.g. "Demo Cinema website"
  key_hash      text NOT NULL UNIQUE,                -- sha256 hex of the full key
  prefix        text NOT NULL,                       -- first 10 chars, for display only
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz
);
CREATE INDEX vak_verifier_idx ON platform.verifier_api_keys (verifier_id);

CREATE TABLE platform.rate_limits (
  key          text NOT NULL,               -- '<route-id>:<subject>'; IP subjects are HMAC hashes (D-16)
  window_start timestamptz NOT NULL,
  count        integer NOT NULL,
  PRIMARY KEY (key, window_start)
);
```

Audit actions (complete lists). Issuer: `OFFER_CREATED` (details include `channel`), `OFFER_CANCELLED`, `CREDENTIAL_REVOKED`, `CREDENTIAL_SUSPENDED`, `CREDENTIAL_REINSTATED`, `KEY_GENERATED`, `KEY_ROTATED`, `KEY_RETIRED`, `KEY_MARKED_COMPROMISED`, `DEMO_RESET`, `LOGIN`. Platform: `ISSUER_REGISTERED`, `ISSUER_SUSPENDED`, `ISSUER_REACTIVATED`, `VERIFIER_APPROVED`, `VERIFIER_SUSPENDED`, `CONTROLLER_CHANGED`, `KEY_MARKED_COMPROMISED`, `API_KEY_CREATED`, `API_KEY_REVOKED`, `DEMO_RESET`, `LOGIN`. The `action` column has a `CHECK` constraint listing exactly these values.

No platform table stores a holder identifier, holder key, mailbox value, credential or presentation (D-09, D-09a). Network metadata is limited to hashed IPs in `rate_limits`, deleted after 1 day; see §11.2 for what remains observable.

## 7.3 Housekeeping

A route `POST /api/v1/internal/housekeeping` in each app, protected by header `x-cron-secret: CRON_SECRET` (also accepted: Vercel Cron's `Authorization: Bearer <CRON_SECRET>` header), runs every 5 minutes (Vercel Cron):

Platform:
1. `UPDATE verification_requests SET state='PENDING', verifying_until=NULL WHERE state='VERIFYING' AND verifying_until < now()` (crashed verifications release their lock).
2. `UPDATE verification_requests SET state='EXPIRED', nonce=NULL WHERE state='PENDING' AND expires_at < now()` and insert `EXPIRED` events.
3. `UPDATE verification_requests SET nonce=NULL WHERE state IN ('COMPLETED','DECLINED','CANCELLED','EXPIRED') AND nonce IS NOT NULL`.
4. Retention: `DELETE FROM verification_requests WHERE created_at < now() - interval '30 days'` (events cascade).
5. Delete sessions where `expires_at < now()` or `last_seen_at < now() - interval '30 minutes'`; delete `rate_limits` rows older than 1 day.

Issuer:
1. `UPDATE offers SET state='EXPIRED', c_nonce=NULL WHERE state='OPEN' AND expires_at < now()` and set the linked credential `state='OFFER_EXPIRED'`.
2. Delete expired or idle sessions and old `rate_limits` rows (same rules). Delete `wallet_links` rows whose `last_seen_at` (or `created_at` when null) is older than 180 days.
3. Regenerate any status list token whose `token_exp < now() + interval '6 hours'` (same bytes and version).

Every read path also applies these rules itself (an expired request is expired even if the cron has not run; a `VERIFYING` row with a past `verifying_until` is acquirable), so correctness does not depend on the cron.

## 7.4 State machines (copy to `docs/STATE-MACHINES.md`)

**Verification request (platform)**

| From | Event | To | Effect |
|---|---|---|---|
| — | verifier creates | `PENDING` | nonce generated, `CREATED` event |
| `PENDING` | presentation passes steps 1–17, acquired | `VERIFYING` | `verifying_until = now() + 30 s`, `attempts + 1`, `SUBMITTED` event |
| `VERIFYING` | steps 19–22 produce VERIFIED, REJECTED or INCOMPLETE | `COMPLETED` | outcome stored, nonce nulled, `COMPLETED` event |
| `VERIFYING` | step 19 UNABLE_TO_VERIFY | `PENDING` | `last_error_code` set, lock cleared, `UNABLE` event |
| `VERIFYING` | lock expires (crash) | `PENDING` | lock cleared |
| `PENDING` | holder declines | `DECLINED` | outcome INCOMPLETE / `HOLDER_DECLINED`, nonce nulled |
| `PENDING` | verifier cancels, or verifier suspended | `CANCELLED` | nonce nulled |
| `PENDING` | `expires_at` passes | `EXPIRED` | nonce nulled |
| `PENDING` | presentation rejected at steps 1–17 | stays `PENDING` | `last_error_code` set, `REJECTED_ATTEMPT` event |
| `PENDING` | 4th acquisition attempt | stays `PENDING` | response `REQUEST_ATTEMPTS_EXHAUSTED`; the request can only expire or be cancelled |

`COMPLETED`, `DECLINED`, `CANCELLED`, `EXPIRED` are terminal.

**Offer (issuer)**: `OPEN → REDEEMED` (successful redeem), `OPEN → EXPIRED` (time), `OPEN → CANCELLED` (admin), `OPEN → LOCKED` (5 failed codes). Terminal: all except `OPEN`.

**Credential (issuer)**: `OFFERED → ISSUED` (redeem), `OFFERED → OFFER_EXPIRED` (offer expired or cancelled), `OFFERED → LOCKED` (offer locked), `ISSUED → SUSPENDED`, `SUSPENDED → ISSUED` (reinstate), `ISSUED → REVOKED`, `SUSPENDED → REVOKED`. `REVOKED` is permanent. Status list value: `ISSUED = 0`, `REVOKED = 1`, `SUSPENDED = 2`; `OFFERED`, `OFFER_EXPIRED` and `LOCKED` credentials keep value 0 but were never issued, so no presentation can reference them.

**Signing key (issuer DB, mirrors §6.1)**: `PENDING → ACTIVE` (onchain add confirmed), `PENDING → deleted` (onchain add failed), `ACTIVE → RETIRED`, `ACTIVE → COMPROMISED`, `RETIRED → COMPROMISED`. Never back to `ACTIVE`.

**Verifier (platform)**: `PENDING_DOMAIN → PENDING_APPROVAL` (domain verified), `PENDING_APPROVAL → ACTIVE` (admin), `ACTIVE → SUSPENDED` (admin), `SUSPENDED → ACTIVE` (admin approve again). Seeded demo verifier starts `ACTIVE`.

**Issuer (platform)**: `PENDING → ACTIVE` (onchain registration confirmed; row deleted if it fails), `ACTIVE ↔ SUSPENDED` (admin, onchain `setIssuerActive` confirmed first).

---

# 8. API specification

All schemas below are Zod schemas exported from `packages/core/src/api/*.ts` and used both by route handlers (input validation) and by the frontends (typed clients and mocks). Field types: `Id22` = string regex `^[A-Za-z0-9_-]{22}$`; `B64u43` = `^[A-Za-z0-9_-]{43}$`; `Iso` = ISO 8601 UTC string.

## 8.1 Issuer app (`ISSUER_ORIGIN`)

### 8.1.1 Auth

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| POST | `/api/v1/auth/login` | none | `{ email: string (email), password: string (12–128) }` | 204 + `Set-Cookie: pp_issuer_session=<token>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200`. 401 `INVALID_CREDENTIALS` (same message for unknown email and wrong password). 429. |
| POST | `/api/v1/auth/logout` | session | — | 204, cookie cleared, session row deleted |
| GET | `/api/v1/auth/me` | session | — | `{ email }` or 401 |

Password rules (all account types): 12–128 characters; rejected if it equals the email's local part or appears in the common-password list committed as `packages/core/src/api/common-passwords.ts` (the first 1,000 lines of SecLists `Passwords/Common-Credentials/10k-most-common.txt`, downloaded once from github.com in Phase 3 and committed with its MIT licence notice). Hashing: `crypto.scrypt(password, salt16, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })`, stored as `scrypt$32768$8$1$<saltB64>$<hashB64>`, verified with `timingSafeEqual`; for unknown emails a dummy hash is still computed so timing does not reveal account existence.

Sessions: token = 32 random bytes base64url (256 bits); DB stores its `sha256` hex. A new session row and token are created at every successful login (no session fixation); logout deletes the row. Absolute lifetime 12 h; idle timeout 30 min (`last_seen_at` updated at most once per minute; an idle or expired session returns 401 and is deleted). Cookie attributes: `HttpOnly; Secure; SameSite=Lax; Path=/`. Account lockout per §4.5 `login-account`. There is no password-change or reset feature in this build; demo passwords are set by seed only (§9.20).

### 8.1.2 Members and credentials (session required)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/v1/members` | query `q?: string` (matches `member_ref` or `display_name`, case-insensitive, max 50 rows) | `{ kind: IssuerKind, members: [{ id, memberRef, displayName, active, attributes, walletLinked: boolean, semesters: number[] }] }` (`semesters` is empty except for COLLEGE; `walletLinked` is true when the member has at least one `wallet_links` row). |
| GET | `/api/v1/credentials` | query `state?`, `cursor?` (created_at ISO), page size 50 | `{ items: [{ id, member: { memberRef, displayName }, vct, state, channel, issuedAt, expiresAt }], nextCursor: Iso \| null }` |
| GET | `/api/v1/credentials/:id` | — | `{ id, member, vct, claims, state, channel, statusIdx, issuedAt, expiresAt, revokedAt, revocationReason, anchorTx: string \| null, offer: { id, state, expiresAt, docId } }` |
| POST | `/api/v1/offers` | `{ memberId: uuid, vct: VctId, semester?: 1..8 (required iff vct = semester-result), channel: 'DIGITAL' \| 'DIRECT' \| 'PAPER' }` | 201 `{ offerId, credentialId, channel, expiresAt, offerUrl?: string (DIGITAL), docId?: string (PAPER), claimCode?: string (PAPER, shown once) }`; DIRECT returns neither URL nor code. 404 member or semester not found. 409 `VCT_NOT_ALLOWED` when `vct` is not in `VCTS_BY_KIND[ISSUER_KIND]`. 409 `MEMBER_NOT_ACTIVE` for enrolment, employment or membership when `active = false`; 409 `NO_DEGREE` for degree when `attributes.degree` is absent. 409 `WALLET_NOT_LINKED` for DIRECT when the member has no `wallet_links` row. 409 `NO_CURRENT_KEY`. |
| POST | `/api/v1/offers/:offerId/cancel` | — | 204; offer `CANCELLED`, credential state stays `OFFERED` → set to `OFFER_EXPIRED`. 409 if not `OPEN`. |
| POST | `/api/v1/credentials/:id/status` | `{ action: 'REVOKE' \| 'SUSPEND' \| 'REINSTATE', reason?: 'LEFT_ORGANISATION' \| 'ISSUED_IN_ERROR' \| 'REPLACED' \| 'OTHER' (required for REVOKE) }` | 200 `{ state, statusListVersion, anchorTx: string \| null }`. 409 `INVALID_TRANSITION` (allowed: ISSUED→REVOKED, ISSUED→SUSPENDED, SUSPENDED→ISSUED, SUSPENDED→REVOKED). 502 `CHAIN_UNAVAILABLE` when anchoring is required and the tx fails (no DB change is committed). |
| POST | `/api/v1/credentials/:id/certificate` | `{ claimCode: string }` | 200 `application/pdf` (§9.16.3), `Cache-Control: no-store`. The claim code is never stored in plain text, so the issuer UI sends the code it received once from `POST /api/v1/offers`; the server checks it against `code_hash`. 401 `BAD_CLAIM_CODE` (does not count toward the lock, because the caller is an authenticated admin). 409 `INVALID_TRANSITION` if the credential is not PAPER or the offer is not `OPEN`. |

Offer URL format (DIGITAL, the "invite link"): `${PLATFORM_ORIGIN}/wallet/offer#o=${base64url(JSON.stringify({ iss: ISSUER_ORIGIN, offerId }))}&c=${offerCode}`. The code is in the URL fragment so it never reaches any server log. The issuer portal shows it as a copyable link, never as a QR (D-22).

### 8.1.3 Keys (session required, F-19)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/v1/keys` | — | `{ keys: [{ kid, state, isCurrent, createdAt, retiredAt, onchainAddTx, onchainRetireTx }] }` |
| POST | `/api/v1/keys/rotate` | `{}` | 201 `{ newKid: string, addTx: string, retireTx: string \| null, retirePending?: boolean }` — `retireTx` is `null` and `retirePending` is `true` when step 4 of §9.19 failed (P-6) |
| POST | `/api/v1/keys/:kid/retire` | `{}` | 200 `{ kid, tx }`; 409 `INVALID_TRANSITION` unless the key is `ACTIVE` and not current. Used to retry step 4 of §9.19. |
| POST | `/api/v1/keys/:kid/compromised` | `{ confirm: "COMPROMISED" }` | 200 `{ kid, tx }` |

### 8.1.4 Wallet-facing offer endpoints (no session; CORS per §4.3)

**Offer authorisation (v4.2).** `DIGITAL` and `PAPER` offers are authorised by header `x-offer-code` (as before). `DIRECT` offers are authorised by header `x-mailbox-secret`: `base64url(sha256(secret))` must equal the `secret_hash` of a `wallet_links` row whose `member_id` equals the credential's `member_id`. A missing or wrong value counts as a failed attempt exactly like a wrong code (401 `BAD_OFFER_CODE`, lock at 5). Sending the other header for a channel is a failed attempt.

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/v1/offers/:offerId/preview` | header `x-offer-code` or `x-mailbox-secret` | 200 `{ issuer: { name, origin }, vct, vctDisplayName, claimNames: string[], expiresAt }`. 404 unknown. 401 `BAD_OFFER_CODE` (increments `failed_attempts`). 410 `OFFER_EXPIRED`. 409 `ALREADY_REDEEMED`. 423 `LOCKED`. |
| POST | `/api/v1/offers/:offerId/nonce` | header `x-offer-code` or `x-mailbox-secret` | 200 `{ cNonce: B64u43, expiresAt }` (nonce lifetime 300 s; a new call replaces the previous nonce). Same errors as preview. |
| POST | `/api/v1/offers/:offerId/redeem` | header `x-offer-code` or `x-mailbox-secret`; body `{ proof: string (JWT, max 4096 chars) }` | 200 `{ credential: string, vct, expiresAt }` with `Cache-Control: no-store`. 400 `BAD_PROOF` (any §5.9 failure), 401, 409, 410, 423 as above. |

`failed_attempts` ≥ 5 → every endpoint returns 423 until the issuer creates a new offer. **P-3:** the transition is conditional: offer `OPEN → LOCKED` and credential `OFFERED → LOCKED` happen only from those states (one conditional `UPDATE … WHERE state = …`). A credential in `ISSUED`, `REVOKED` or `SUSPENDED` (offer `REDEEMED`) never changes state because of failed attempts; its endpoints just return 423 once `failed_attempts ≥ 5`.

### 8.1.5 Paper channel public endpoints (no session; CORS per §4.3)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/v1/docs/:docId` | — | 200 `{ docId, issuer: { name, origin }, vctDisplayName, issuedOn: 'YYYY-MM-DD' (offer creation date), state: 'UNCLAIMED' \| 'CLAIMED' \| 'REVOKED' \| 'SUSPENDED' \| 'EXPIRED' \| 'LOCKED' }`. No personal data. 404 `NOT_FOUND` (also for malformed docId). |
| POST | `/api/v1/docs/:docId/details` | `{ claimCode: string }` | 200 `{ claims: Record<string, ClaimValue>, memberDisplayName, memberRef, state }`. 401 `BAD_CLAIM_CODE` (counts toward lock), 423 `LOCKED`. |
| POST | `/api/v1/docs/:docId/claim` | `{ claimCode: string }` | 200 `{ offerId, iss }` — the wallet then calls `/offers/:offerId/nonce` and `/redeem` with `x-offer-code: <claimCode normalised>`. 409 `ALREADY_REDEEMED`, 401, 410, 423. |

Doc state derivation: offer `OPEN` → `UNCLAIMED`; offer `REDEEMED` → credential state mapping `ISSUED → CLAIMED`, `REVOKED → REVOKED`, `SUSPENDED → SUSPENDED`; offer `EXPIRED`/`CANCELLED` → `EXPIRED`; offer `LOCKED` → `LOCKED`.

### 8.1.6 Public metadata and status

| Method | Path | Response |
|---|---|---|
| GET | `/.well-known/jwt-vc-issuer` | §5.8 |
| GET | `/status/:listId` | `200`, `Content-Type: application/statuslist+jwt`, body = current token, `Cache-Control: public, max-age=60`. 404 unknown list. If `token_exp < now() + 1 h`, regenerate (same bytes, same version, new iat/exp) before responding. |

### 8.1.7 Internal

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/v1/internal/housekeeping` | `x-cron-secret` | §7.3 |
| POST | `/api/v1/internal/demo/reset` | issuer admin session + `DEMO_MODE=true` (otherwise 404) | §9.20 |

### 8.1.8 Wallet mailbox (no session; CORS per §4.3; F-24)

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/v1/inbox/link` | `{ proof: string (JWT, max 4096 chars) }` | 204. The proof is an ES256 JWT with header `{ alg: "ES256", typ: "pp-inbox-link+jwt", jwk: <holder public JWK> }` and payload `{ aud: ISSUER_ORIGIN, iat, mbx: B64u43 }` where `mbx = base64url(sha256(mailboxSecret))`. Checks: header exact; `assertP256PublicJwk`; signature with `header.jwk`; `aud`; `iat` within ±60 s; `thumbprint(header.jwk)` equals `holder_thumbprint` of a credential in state `ISSUED` or `SUSPENDED`. Then `INSERT … ON CONFLICT (secret_hash) DO NOTHING` with that credential's `member_id`; if the member then has more than 5 links, delete the oldest by `coalesce(last_seen_at, created_at)`. Any failure → 401 `BAD_PROOF` (one message, so unknown keys cannot be told apart). Rate limit `inbox-link`. |
| GET | `/api/v1/inbox` | header `x-mailbox-secret` | 200 `{ issuer: { name, origin }, items: [{ offerId, vct, vctDisplayName, claimNames: string[], createdAt, expiresAt }] }` with `Cache-Control: no-store`: the `OPEN`, unexpired `DIRECT` offers of the linked member, newest first, max 20. Updates `last_seen_at` (at most once per minute). 401 `BAD_MAILBOX` for an unknown secret. Rate limit `inbox-get`. |

## 8.2 Platform app (`PLATFORM_ORIGIN`)

### 8.2.1 Auth

Same as §8.1.1 with paths `/api/v1/auth/login|logout|me`, cookie `pp_platform_session`, table `platform.users`. `me` returns `{ email, role, verifier?: { id, name, domain, state }, challenge?: { dnsName, dnsValue, httpUrl, httpBody } }`. **P-5:** `challenge` is present exactly when `verifier.state === 'PENDING_DOMAIN'` (derived from the stored token, same values as at signup), so `/verify/domain` keeps the tokens after a reload.

### 8.2.2 Issuer resolution (public, used by the wallet)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/v1/issuers/resolve` | query `origin` (URL) | 200 `{ origin, name, kind: 'COLLEGE' \| 'EMPLOYER' \| 'COMMUNITY', state: 'ACTIVE' \| 'SUSPENDED' }`; 404 if not registered or `PENDING` |

### 8.2.3 Admin (role ADMIN)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/v1/admin/issuers` | — | `{ items: [{ id, name, origin, kind, state, controllerAddress, initialKid, registerTx }] }` |
| POST | `/api/v1/admin/issuers/preview` | `{ origin: string (https URL, origin only) }` | 200 `{ origin, metadataUri, issuerName: string \| null, keys: [{ kid, thumbprintBytes32 }] }` — fetched via safeFetch from `origin + '/.well-known/jwt-vc-issuer'`. 502 `ISSUER_METADATA_UNAVAILABLE`. 400 `BAD_METADATA` (issuer mismatch, no keys, invalid JWK). |
| POST | `/api/v1/admin/issuers` | `{ name: 1–120, origin, kind: 'COLLEGE' \| 'EMPLOYER' \| 'COMMUNITY', controllerAddress: 0x40hex, initialKid: string }` | 201 `{ id, state: 'ACTIVE', registerTx }`. Steps: re-fetch metadata; `initialKid` must be present; insert row `PENDING`; call `registerIssuer`; on success set `ACTIVE`, store tx; on chain failure delete the row and return 502 `CHAIN_UNAVAILABLE`. 409 `ALREADY_EXISTS`. |
| POST | `/api/v1/admin/issuers/:id/state` | `{ active: boolean }` | 200 `{ state, tx }` via `setIssuerActive`; DB updated only after receipt. |
| GET | `/api/v1/admin/verifiers` | query `state?` | `{ items: [{ id, name, domain, state, domainMethod, domainVerifiedAt, createdAt }] }` |
| POST | `/api/v1/admin/verifiers/:id/approve` | — | 200 `{ state: 'ACTIVE' }`; 409 unless `PENDING_APPROVAL` |
| POST | `/api/v1/admin/verifiers/:id/suspend` | — | 200 `{ state: 'SUSPENDED' }`; all `PENDING` requests of that verifier become `CANCELLED` |
| POST | `/api/v1/admin/demo/reset` | requires `DEMO_MODE=true` (otherwise 404) | §9.20 |

### 8.2.4 Verifier onboarding and requests

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| POST | `/api/v1/verifiers/signup` (F-07, P1) | none | `{ orgName: 2–120, domain: hostname, email, password: 12–128 }` | 201 `{ verifierId, state: 'PENDING_DOMAIN', challenge: { dnsName: '_proofpass-challenge.<domain>', dnsValue: 'proofpass-verify=<token>', httpUrl: 'https://<domain>/.well-known/proofpass-verification.txt', httpBody: 'proofpass-verify=<token>' } }` + session cookie. 409 `ALREADY_EXISTS` for domain or email. Domain normalisation: `new URL('https://' + input).hostname` (yields punycode), lower-case; reject IP addresses, `localhost`, single-label names, and hosts longer than 253 chars. |
| POST | `/api/v1/verifiers/verify-domain` (F-07, P1) | VERIFIER | `{ method: 'DNS' \| 'HTTP' }` | 200 `{ state: 'PENDING_APPROVAL', domainVerifiedAt }`. 422 `DOMAIN_CHALLENGE_NOT_FOUND`. DNS: `dns.promises.resolveTxt('_proofpass-challenge.' + domain)`, flatten each record's chunks with `join('')`, require an exact match. HTTP: safeFetch with `allowedOrigin = 'https://' + domain`, `accept = text/plain`, `maxBytes = 1024`; trimmed body must equal `httpBody`. |
| GET | `/api/v1/policies` | VERIFIER (ACTIVE) | — | `{ items: [{ id, version, purpose, description, vcts: string[], vctDisplayNames: string[], requiredClaims, optionalClaims, forbiddenClaims, policyHash }] }` (active only, latest version per id) |
| GET | `/api/v1/policies/:id` | none | query `version` | single policy as above (used by the wallet) |
| POST | `/api/v1/policies/validate` | VERIFIER | `{ policyId, requestedClaims: string[] }` | 200 `{ ok: boolean, required: string[], allowedOptional: string[], forbiddenRequested: string[], unknownRequested: string[], missingRequired: string[] }` |
| POST | `/api/v1/verifier/requests` | VERIFIER (ACTIVE) session **or** API key (F-25) | `{ policyId: string, optionalClaims: string[] }` | 201 `{ requestId, walletUrl: PLATFORM_ORIGIN + '/wallet/r/' + requestId, expiresAt, vcts, requiredClaims, optionalClaims, purpose }`. 400 `POLICY_VIOLATION` if `optionalClaims` ⊄ policy optional (forbidden or unknown names). 403 `VERIFIER_NOT_ACTIVE`. 404 `POLICY_NOT_FOUND`. Lifetime 300 s. |
| GET | `/api/v1/verifier/requests/:id` | VERIFIER (owner) session **or** owner's API key | — | `{ id, state: 'PENDING' \| 'VERIFYING' \| 'COMPLETED' \| 'DECLINED' \| 'CANCELLED' \| 'EXPIRED', outcome: 'VERIFIED' \| 'INCOMPLETE' \| 'REJECTED' \| null, outcomeCode, lastErrorCode: string \| null, attempts, disclosedClaims, issuerName, assurance: 'ISSUED_BY_INSTITUTION' \| null, checks: [{ id, label, passed }], purpose, requiredClaims, optionalClaims, expiresAt, completedAt }`. 403 if another verifier. Polling target. |
| POST | `/api/v1/verifier/requests/:id/cancel` | VERIFIER (owner) session **or** owner's API key | — | 204; 409 unless `PENDING` |
| GET | `/api/v1/verifier/history` | VERIFIER | query `cursor?` | `{ items: [{ id, createdAt, purpose, state, outcome, outcomeCode, disclosedClaimNames }], nextCursor }` |
| GET | `/api/v1/verifier/api-keys` (F-25) | VERIFIER (ACTIVE) session | — | `{ items: [{ id, label, prefix, createdAt, lastUsedAt, revokedAt }] }` |
| POST | `/api/v1/verifier/api-keys` (F-25) | VERIFIER (ACTIVE) session | `{ label: 1–60 }` | 201 `{ id, label, prefix, key }` — `key` is returned only here, once, with `Cache-Control: no-store`. 409 `API_KEY_LIMIT` when 5 unrevoked keys exist. Audit `API_KEY_CREATED`. |
| POST | `/api/v1/verifier/api-keys/:id/revoke` (F-25) | VERIFIER (owner) session | — | 204; sets `revoked_at`. Audit `API_KEY_REVOKED`. |

**API key authentication (F-25, D-23).** `Authorization: Bearer <key>` is accepted only on the three `/api/v1/verifier/requests…` endpoints above. The server looks up `sha256(key)` (constant-time compare on the row found), requires `revoked_at IS NULL` and the verifier `ACTIVE`, updates `last_used_at` at most once per minute, and acts as that verifier. Unknown or revoked key → 401 `UNAUTHENTICATED` and counts toward `api-key-fail`; verifier not active → 403 `VERIFIER_NOT_ACTIVE`. The key never appears in logs (the logger redacts `authorization`).

### 8.2.5 Wallet-facing request endpoints (no session)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/v1/requests/:id` | — | 200 `{ requestId, state: 'PENDING' \| 'VERIFYING', verifier: { id, name, domain, domainVerified: boolean, state }, purpose, policy: { id, version, policyHash }, vcts, requiredClaims, optionalClaims, nonce, audience, responseUri, expiresAt }` with `Cache-Control: no-store`; first call records an `OPENED` event. 404 unknown. 410 `REQUEST_EXPIRED`. 409 `REQUEST_ALREADY_USED` for `COMPLETED`/`DECLINED`/`CANCELLED`. |
| POST | `/api/v1/requests/:id/presentation` | `{ presentation: string (max 32768 chars) }` | 200 `{ outcome: 'VERIFIED' \| 'INCOMPLETE' \| 'REJECTED' \| 'UNABLE_TO_VERIFY', code: string, retryAllowed: boolean, verifierName, disclosedClaimNames: string[] }`. `retryAllowed` is true only for UNABLE_TO_VERIFY while the request is `PENDING` and `attempts < 3`. HTTP errors: 404; 409 `REQUEST_ALREADY_USED` (terminal state), 409 `REQUEST_BUSY` (another submission holds the `VERIFYING` lock), 409 `REQUEST_ATTEMPTS_EXHAUSTED`; 410; 413; 429. |
| POST | `/api/v1/requests/:id/decline` | `{}` | 204; state `DECLINED`, outcome `INCOMPLETE`, code `HOLDER_DECLINED`; 409 unless `PENDING`. |

`responseUri` is always `PLATFORM_ORIGIN + '/api/v1/requests/' + id + '/presentation'`; the wallet MUST post only to this computed URL, never to a URL supplied elsewhere.

## 8.3 Error code catalogue (`packages/core/src/api/errors.ts`)

`VALIDATION_FAILED, UNAUTHENTICATED, INVALID_CREDENTIALS, FORBIDDEN, ORIGIN_NOT_ALLOWED, NOT_FOUND, ALREADY_EXISTS, ALREADY_REDEEMED, REQUEST_ALREADY_USED, REQUEST_BUSY, REQUEST_ATTEMPTS_EXHAUSTED, REQUEST_EXPIRED, OFFER_EXPIRED, PAYLOAD_TOO_LARGE, UNSUPPORTED_MEDIA_TYPE, LOCKED, RATE_LIMITED, INTERNAL, UPSTREAM_UNAVAILABLE, CHAIN_UNAVAILABLE, CHAIN_TX_REVERTED, BAD_OFFER_CODE, BAD_CLAIM_CODE, BAD_PROOF, BAD_MAILBOX, NO_CURRENT_KEY, MEMBER_NOT_ACTIVE, NO_DEGREE, VCT_NOT_ALLOWED, WALLET_NOT_LINKED, API_KEY_LIMIT, INVALID_TRANSITION, ISSUER_METADATA_UNAVAILABLE, BAD_METADATA, DOMAIN_CHALLENGE_NOT_FOUND, POLICY_NOT_FOUND, POLICY_VIOLATION, VERIFIER_NOT_ACTIVE`.

Wallet-local error codes (`packages/core/src/api/errors.ts`, never sent over the network): `WRONG_PASSPHRASE, VAULT_LOCKED, DISCLOSURE_NOT_AVAILABLE, IDB_UNAVAILABLE, LINK_NOT_ALLOWED, NO_QR_IN_IMAGE, IMAGE_TOO_LARGE`. Server-internal safeFetch codes (§4.6) are mapped before leaving the server: `SAFE_FETCH_BLOCKED, SAFE_FETCH_REDIRECT, SAFE_FETCH_TOO_LARGE, SAFE_FETCH_BAD_TYPE, SAFE_FETCH_UNAVAILABLE`.

Verification codes (`outcome.ts`): `OK, PRESENTATION_TOO_LARGE, MALFORMED_PRESENTATION, BAD_ISSUER_HEADER, BAD_CREDENTIAL_PAYLOAD, ISSUER_NOT_REGISTERED, ISSUER_INACTIVE_ONCHAIN, CHAIN_UNAVAILABLE, ISSUER_METADATA_UNAVAILABLE, ISSUER_URL_NOT_REGISTERED, UNKNOWN_SIGNING_KEY, SIGNING_KEY_NOT_AUTHORISED, BAD_ISSUER_SIGNATURE, CREDENTIAL_NOT_YET_VALID, CREDENTIAL_EXPIRED, WRONG_CREDENTIAL_TYPE, BAD_DISCLOSURE, BAD_HOLDER_PROOF, AUDIENCE_MISMATCH, NONCE_MISMATCH, HOLDER_PROOF_STALE, SD_HASH_MISMATCH, REQUEST_ALREADY_USED, STATUS_URI_NOT_ALLOWED, STATUS_UNAVAILABLE, STATUS_STALE, BAD_STATUS_LIST, STATUS_ANCHOR_MISMATCH, CREDENTIAL_REVOKED, CREDENTIAL_SUSPENDED, UNREQUESTED_DISCLOSURE, REQUIRED_CLAIM_MISSING, HOLDER_DECLINED`.

User-facing messages for verification codes (verifier result screen):

| Code group | Message |
|---|---|
| `OK` | "Proof verified." |
| `REQUIRED_CLAIM_MISSING`, `HOLDER_DECLINED` | "The person did not share the required information." (amber) |
| `CREDENTIAL_REVOKED` | "The issuer has revoked this credential." |
| `CREDENTIAL_SUSPENDED` | "The issuer has suspended this credential." |
| `CREDENTIAL_EXPIRED` | "The credential has expired. Ask the person to get a new one from their issuer." (labelled EXPIRED, amber) |
| `WRONG_CREDENTIAL_TYPE` | "This credential type is not accepted for this request." |
| `REQUEST_ALREADY_USED`, `NONCE_MISMATCH`, `AUDIENCE_MISMATCH`, `HOLDER_PROOF_STALE` | "This proof was not created for this request." |
| `ISSUER_NOT_REGISTERED`, `ISSUER_INACTIVE_ONCHAIN`, `SIGNING_KEY_NOT_AUTHORISED`, `UNKNOWN_SIGNING_KEY`, `ISSUER_URL_NOT_REGISTERED` | "The issuer is not trusted." |
| `CHAIN_UNAVAILABLE`, `ISSUER_METADATA_UNAVAILABLE`, `STATUS_UNAVAILABLE`, `STATUS_STALE`, `STATUS_ANCHOR_MISMATCH` | "Could not complete the checks right now. Nothing was accepted. Try again." (grey, never red) |
| every other REJECTED code | "The proof is invalid." |

---

# 9. Feature specifications

Each feature lists: flow, frontend (routes, components, state), backend (endpoints from §8), data, and edge cases. "Toast" means a non-blocking message component `Banner` with role `status`.

## 9.1 F-01 Platform admin

**Flow**
1. Admin opens `/admin/login`, signs in (seeded account, §9.20).
2. `/admin` shows two tables: Issuers and Verifiers (pending first).
3. Register issuer: `/admin/issuers/new` → enter origin → **Fetch metadata** (`POST /admin/issuers/preview`) → page shows issuer name field, list of keys (kid + bytes32) → admin selects initial key, enters controller address and name, and picks the issuer kind (College, Employer, Community) → **Register on Base Sepolia** (`POST /admin/issuers`) → spinner with text "Waiting for confirmation" → success shows tx link `https://sepolia.basescan.org/tx/<hash>`.
4. Suspend/reactivate issuer: row action → confirm dialog (in-page, not `window.confirm`) → `POST /admin/issuers/:id/state`.
5. Approve verifier: row action on `PENDING_APPROVAL` → `POST /admin/verifiers/:id/approve`. Suspend: `POST /admin/verifiers/:id/suspend`.

**Frontend**: components `IssuerTable`, `VerifierTable`, `ConfirmDialog`, `TxLink`. Data via React Query (`useQuery(['admin','issuers'])`), mutations invalidate the list.

**Audit**: every register, suspend, reactivate, approve and suspend action writes `platform.audit_log` (`ISSUER_REGISTERED`, `ISSUER_SUSPENDED`, `ISSUER_REACTIVATED`, `VERIFIER_APPROVED`, `VERIFIER_SUSPENDED`) with the tx hash where one exists.

**Edge cases**
- Metadata unreachable → error banner "Could not reach the issuer's metadata", Register disabled.
- Chain tx reverts or times out → 502, row not created, banner shows error; admin can retry.
- Admin session expired → any 401 redirects to `/admin/login?next=<path>`.
- Registering an origin with a path, query or trailing slash → 400 (origin must equal `new URL(input).origin`).

## 9.2 F-02 Issuer setup

**Flow (one-time, CLI)**
1. `pnpm --filter @proofpass/issuer key:generate` runs `scripts/generate-key.ts`: generates a P-256 key, encrypts the private JWK with AES-256-GCM using `ISSUER_KEY_ENCRYPTION_KEY` (32 bytes, base64), inserts `signing_keys` with `state='ACTIVE'`, `is_current=true`, prints `kid` and `thumbprintBytes32`. Refuses to run if a current key exists unless `--force-new` (which is equivalent to rotation and is not used in normal setup).
2. Issuer app serves metadata (§5.8).
3. Platform admin registers the issuer (F-01) with `controllerAddress = address of ISSUER_CONTROLLER_PRIVATE_KEY` and the printed kid.
4. Seed creates the first status list (§9.12).

**Key storage**: `server/keys.ts` exports `getCurrentSigningKey(): Promise<{ kid, privateKey: CryptoKey, publicJwk }>` (decrypts once per process and caches in memory), `listPublicKeys(states)`. The encryption key is never logged; decrypted private keys never leave the module.

**Edge cases**: no current key → offers endpoint returns 409 `NO_CURRENT_KEY`; metadata with zero keys is invalid and MUST NOT be served (return 503 with `INTERNAL`).

## 9.3 F-03 Credential issuance (digital offer)

**Flow (issuer admin, issuer app)**
1. `/issue`: search members (`GET /members?q=`), select one, choose a credential type allowed for `ISSUER_KIND` (COLLEGE: Student enrolment, Semester result + semester, Degree; EMPLOYER: Employment; COMMUNITY: Membership), and a channel: **"Send to wallet"** (default when `walletLinked`, channel `DIRECT`, F-24), **"Invite link"** (default when not linked, channel `DIGITAL`) or **"Printable certificate"** (`PAPER`, F-16).
2. **Issue & send** (DIRECT) or **Create invite link** (DIGITAL) → `POST /api/v1/offers`.
3. Result, with **no QR and no countdown** (D-22):
   - DIRECT: tick, "Credential offer sent directly to {displayName}", muted status "Waiting to be claimed" that becomes "Added to wallet" when polling `GET /credentials/:id` (every 3 s) sees `ISSUED`. Buttons "Issue another", "View credential".
   - DIGITAL: "Invite link for {displayName}", the link in a read-only field with "Copy invite link", the note "Send this link to {displayName}. It works once and expires on {date}.", and the same status line.
   - DIRECT refused with 409 `WALLET_NOT_LINKED`: info banner "{displayName} hasn't linked a wallet yet. Send an invite link instead." with button "Create invite link" (repeats step 2 with `DIGITAL`).

**Server logic for `POST /offers`** (single DB transaction):
1. Load the member; require `vct ∈ VCTS_BY_KIND[ISSUER_KIND]` (else 409 `VCT_NOT_ALLOWED`); for semester-result load the `semester_results` row; for DIRECT require a `wallet_links` row (else 409 `WALLET_NOT_LINKED`).
2. Build claims (`server/members.ts`; `a` = `attributes`, `age(n)` per §5.2): enrolment → `{ currentStudent: true, institutionName: ISSUER_DISPLAY_NAME, programme: a.programme, academicYear: a.academicYear, ageOver18: age(18), ageOver21: age(21) }`; semester → `{ result, sgpa: Number(sgpa), semester, programme: a.programme, academicYear: a.academicYear }`; degree → `{ degreeAwarded: true, degreeName: a.degree.name, institutionName: ISSUER_DISPLAY_NAME, graduationYear: a.degree.year }`; employment → `{ currentEmployee: true, employerName: ISSUER_DISPLAY_NAME, role: a.role, department: a.department, employedSince: a.employedSince, ageOver18: age(18), ageOver21: age(21) }`; membership → `{ activeMember: true, communityName: ISSUER_DISPLAY_NAME, membershipTier: a.tier, memberSince: a.memberSince, ageOver18: age(18), ageOver21: age(21) }`. Enrolment, employment and membership require `member.active` (else 409 `MEMBER_NOT_ACTIVE`).
3. Allocate status index: pick the status list with fewest used entries (only one list in this build); loop up to 50 times: `idx = randomInt(0, 16384)`; try insert credential with that idx; on unique violation retry. After 50 failures → 500 `INTERNAL` and log `status_list_full`.
4. Insert credential `state='OFFERED'`, `channel`.
5. Generate offer: `offerId` (Id22), code (DIGITAL: 32-byte base64url; PAPER: 8-char Crockford; DIRECT: none), `code_hash = sha256hex(normalised code)` (NULL for DIRECT), `expires_at = now + 7 days` (DIGITAL), `now + 30 days` (DIRECT) or `now + 180 days` (PAPER) (D-22), `doc_id` for PAPER.
6. Return per §8.1.2.

**Flow (holder, wallet)**: see F-05 (invite link) and F-24 (direct).

**Server logic for `/redeem`** (single transaction with `SELECT ... FOR UPDATE` on the offer row):
1. Offer exists; state `OPEN`; `expires_at > now()`; `failed_attempts < 5`.
2. Authorise per §8.1.4: DIGITAL/PAPER — `sha256hex(normalise(x-offer-code))` equals `code_hash` (constant-time); DIRECT — `x-mailbox-secret` matches a `wallet_links` row of the credential's member. On mismatch increment `failed_attempts`, set `LOCKED` at 5, commit, return 401/423.
3. Verify proof (§5.9) against `c_nonce` (`c_nonce_expires_at > now()`).
4. Load current signing key; issue credential (§5.4) with `cnf.jwk = proof header jwk`, status idx/uri from the credential row.
5. Update offer `REDEEMED`, `redeemed_at`, `c_nonce = NULL`; credential `ISSUED`, `issued_at`, `expires_at`, `holder_thumbprint`.
6. Commit, then return the credential. If commit fails, return 500 and do not return a credential.

**Edge cases**
- Holder opens the link twice: second redeem → 409 `ALREADY_REDEEMED`; wallet shows "This offer was already used. Ask the issuer for a new one."
- Expired offer → 410; wallet message "This offer has expired."
- Wrong code (tampered link) → 401; after 5 → 423 "This offer is locked. Ask the issuer for a new one."
- Revoking an `OFFERED` credential is not allowed (409); cancel the offer instead.

## 9.4 F-04 Wallet vault

**Storage** (`lib/wallet/vault.ts`), IndexedDB database `proofpass-wallet`, version 1, object stores:
- `meta` (key `"vault"`): `{ v: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: base64url(16 bytes) }, iv: base64url(12 bytes), ciphertext: base64url, createdAt: Iso }`.
- `receipts` (keyPath `id`): receipt records (F-14), stored in plain form; they contain no claim values and no credential.

Vault plaintext (JSON, encrypted as a whole with AES-256-GCM, 12-byte random IV regenerated on every save):

```ts
type VaultPlain = {
  v: 2;                         // v4.2; a v1 vault is upgraded in memory on unlock (mailboxes = {}, openRequests = []) and saved as v2 on the next save
  mailboxes: Record<string, string>;   // issuer origin → mailbox secret (F-24); never sent anywhere except as x-mailbox-secret to that origin
  openRequests: Array<{         // F-14 Inbox: requests opened but not finished; max 20, oldest dropped
    requestId: string; verifierName: string; verifierDomain: string; purpose: string; expiresAt: string; openedAt: string;
  }>;
  credentials: Array<{
    id: string;                 // uuid generated in the wallet
    iss: string;
    issuerName: string;
    vct: string;
    sdJwt: string;              // full credential as issued (ends with ~)
    holderPrivateJwk: JWK;      // the key bound to this credential
    claims: Record<string, ClaimValue>; // decoded disclosures, for display
    expiresAt: string;          // ISO from exp
    addedAt: string;
    source: "DIGITAL_OFFER" | "DIRECT_OFFER" | "PAPER";
  }>;
};
```

**Operations**
- Passphrase policy: 12–128 characters (P-7; matches the setup UI), and either at least 16 characters or at least three of: lower-case, upper-case, digit, symbol; must not be in the common-password list (§8.1.1). The setup screen explains: "This passphrase is the only key to your wallet. Nobody can recover it."
- `createVault(passphrase)`: derive the vault key (`PBKDF2`, iterations and salt from the vault `kdf` record, SHA-256, 256-bit AES-GCM, non-extractable); save empty vault; call `navigator.storage.persist()` and store the boolean result in the session store. The `kdf` record makes later parameter upgrades possible: on unlock, if `iterations < 600000`, re-encrypt with the current parameters.
- `unlock(passphrase)`: derive, decrypt; GCM failure → `WRONG_PASSPHRASE` with message "Wrong passphrase, or the wallet data has been changed." (AES-GCM cannot tell these apart, which also means tampered data is never accepted). After 5 consecutive failures, the Unlock button is disabled for 30 s (this slows casual guessing only; an attacker with a copy of the browser storage can guess offline, which `docs/KNOWN-LIMITATIONS.md` states). Keep the derived `CryptoKey` and the decrypted `VaultPlain` only in the Zustand store (memory).
- `signWithHolderKey(credentialId, data)`: throws `VAULT_LOCKED` if the store is not `UNLOCKED`; otherwise imports that credential's private JWK with `crypto.subtle.importKey(..., false, ["sign"])` (non-extractable copy), signs, and drops the reference. It is the only function that touches private keys.
- `save(vault)`: re-encrypt with a fresh IV and write.
- `lock()`: clear the store (set `vault = null`, `key = null`).
- Auto-lock: after 5 minutes without pointer or key events, and on `visibilitychange` to hidden for longer than 60 s.
- `resetWallet()`: delete the IndexedDB database after the user types `DELETE` in a confirmation field.

**Zustand store** (`lib/wallet/store.ts`): `{ status: 'NO_VAULT' | 'LOCKED' | 'UNLOCKED', vault: VaultPlain | null, key: CryptoKey | null, persisted: boolean | null, lastActivity: number }` with actions `init()`, `create()`, `unlock()`, `lock()`, `addCredential()`, `removeCredential()`, and (v4.2) `setMailbox(origin, secret)`, `addOpenRequest()`, `removeOpenRequest(requestId)`.

**Routing gate** (`wallet/layout.tsx`): `NO_VAULT` → redirect `/wallet/setup`; `LOCKED` → redirect `/wallet/unlock?next=<path without hash>`; an offer fragment (`#o=…&c=…`) is never put in `?next=`: it is saved in `sessionStorage` key `pp_pending_offer` first (P-7); routes `setup` and `unlock` are exempt.

**UI**: `/wallet/setup` — passphrase + repeat, strength hint (length ≥ 12 recommended), dashed warning card "No recovery. If you forget this passphrase or lose this device, ask your issuers to issue your credentials again." Button "Create wallet". `/wallet/unlock` — passphrase field, "Unlock" button, link "Reset wallet" (to settings reset flow).

**Edge cases**: wrong passphrase → inline error, no lockout (the data never leaves the device); IndexedDB unavailable (private mode in some browsers, `IDB_UNAVAILABLE`) → full-page message "This browser blocks wallet storage. Use a normal browser window."; `persist()` false → settings shows "Your browser may clear wallet data. Install the app to keep it."

## 9.5 F-05 Receive credential (wallet)

**Entry points**: invite link (`offerUrl`) opened directly or pasted/scanned in `/wallet/scan` (routing by URL shape, §9.13); a `DIRECT` offer from the Inbox (F-24), which opens `/wallet/offer?iss=<origin>&direct=<offerId>` (no secret in the URL; the mailbox secret is read from the vault).

**Flow** (`/wallet/offer`, logic in `lib/wallet/offers.ts`):
1. Parse fragment: `o` → `{ iss, offerId }`, `c` → code. Immediately `history.replaceState` to remove the fragment from the address bar.
2. `GET PLATFORM/api/v1/issuers/resolve?origin=iss`. Not 200 or `state !== 'ACTIVE'` → stop with "This issuer is not registered with ProofPass."
3. `POST iss/api/v1/offers/:offerId/preview` with `x-offer-code`.
4. Show screen S4: issuer name + "Verified issuer" pill, credential type, claim names, expiry; buttons "Add to my wallet", "Cancel".
5. On Add: `generateP256()`; `POST /nonce`; build proof (§5.9); `POST /redeem`.
6. Verify the returned credential locally before storing: parse; `iss` equals the resolved issuer; `cnf.jwk` thumbprint equals the generated key's thumbprint; `vct` equals the preview `vct`; every disclosure digest is in `_sd`. Failure → discard and show "The credential received was invalid."
7. Decode claims, add to vault, save, navigate to `/wallet` with toast "Credential added".
8. (F-24) If the vault has no mailbox for `iss`: generate a mailbox secret, `POST iss/api/v1/inbox/link` with a proof signed by the new credential's holder key (§8.1.8), and on 204 store it with `setMailbox`. Failure is silent and retried after the next unlock (once per unlock).

**Direct offers (F-24)**: step 1 is skipped (there is no fragment); `iss` and `offerId` come from the query; steps 3 and 5 send `x-mailbox-secret` (from `vault.mailboxes[iss]`) instead of `x-offer-code`; the new credential's `source` is `DIRECT_OFFER`.

**First-time holders**: when the gate redirects because the status is `NO_VAULT` or `LOCKED`, the offer fragment is saved in `sessionStorage` key `pp_pending_offer` first (and the fragment is never placed in a query string). The setup and unlock pages check for it; if present they resolve `iss` and show a card "You're adding a credential from <issuer name>. First, create your wallet." (or "…unlock your wallet."). After success they return to `/wallet/offer`, which reads and clears the saved value. The first-time journey is therefore: open link → see the institution → create wallet and passphrase → review the credential → add it → see it in My Credentials.

**Edge cases**: network failure at step 5 → retry button (a new nonce is requested on retry); the saved offer is cleared on success, on cancel, and when the tab closes (sessionStorage).

## 9.6 F-06 Credential list, detail, remove

- `/wallet` (Home, S3): credential cards (`CredentialCard`: type, issuer name, local state pill, "Valid until"). Local state pill: `Expired` if `expiresAt < now`, else `Stored` (the wallet never claims "valid" offline; status is only known to verifiers). Primary buttons: "Scan a request" and "Paste request link". Empty state: "No credentials yet. Open the invite link from your college, employer or community."
- `/wallet/credentials/[id]` (S5): rows Issuer, Type, Valid until, Source (Digital / Sent to wallet / Paper); card "Information it can prove" listing claim labels (values hidden behind a "Show values" toggle); "Always shared when you use it: issuer, credential type, validity dates, a technical key and status reference." Button "Remove from this device" with confirm; note "Removing it here does not cancel it with the issuer."
- Remove: delete from vault, save; receipts that reference it keep `credentialId` but show "(removed)".

## 9.7 F-07 Verifier onboarding

**Flow**
1. `/verify/signup`: organisation name, domain, email, password → `POST /verifiers/signup` → redirect `/verify/domain`.
2. `/verify/domain`: shows both challenges (DNS TXT name/value, HTTP file URL/body) with copy buttons; buttons "Check DNS" and "Check file" → `POST /verifiers/verify-domain`.
3. Success → state `PENDING_APPROVAL`, page shows "Waiting for ProofPass approval".
4. After admin approval, `/verify` becomes available (state `ACTIVE`).

**Priority note**: F-07 is P1. The P0 path uses the seeded, already-approved verifier from F-20 (`domain_verified_at` set), so the wallet's verified-domain display (F-13) works in the MCD without the signup and challenge flow.

**Gate**: verifier pages require role VERIFIER; `PENDING_DOMAIN` → `/verify/domain`; `PENDING_APPROVAL` → `/verify/domain` (waiting view); `SUSPENDED` → message "Your organisation is suspended."

**Edge cases**: DNS propagation delay → 422 with message "Record not found yet. DNS changes can take a few minutes."; HTTP check redirect → treated as not found; domain already registered → 409.

## 9.8 F-08 Purpose-to-Proof policies

**Seeded policies** (`policy/seeds.ts`, inserted by seed with `version = 1`, `policy_hash` per §5.11 over `{ id, version, purpose, vcts, requiredClaims, optionalClaims, forbiddenClaims }`, with `vcts` sorted ascending before hashing):

| id | purpose | vcts | required | optional | forbidden |
|---|---|---|---|---|---|
| `student-discount` | Student discount eligibility | student-enrolment | `currentStudent` | `institutionName` | `programme`, `academicYear`, `ageOver18`, `ageOver21` |
| `internship-eligibility` | Internship eligibility | student-enrolment | `currentStudent` | `institutionName`, `programme` | `academicYear`, `ageOver18`, `ageOver21` |
| `college-event` | College event entry | student-enrolment | `currentStudent` | `academicYear` | `institutionName`, `programme`, `ageOver18`, `ageOver21` |
| `exam-pass-check` | Proof of passing a semester | semester-result | `result` | `semester`, `programme` | `sgpa`, `academicYear` |
| `age-over-18` (v4.2) | Age check (18+) | student-enrolment, employment, membership | `ageOver18` | — | every other claim of the three types |
| `age-over-21` (v4.2) | Age check (21+) | student-enrolment, employment, membership | `ageOver21` | — | every other claim of the three types |
| `degree-check` (v4.2) | Degree verification | degree | `degreeAwarded` | `degreeName`, `institutionName`, `graduationYear` | — |
| `employment-check` (v4.2) | Employment verification | employment | `currentEmployee` | `employerName`, `role` | `department`, `employedSince`, `ageOver18`, `ageOver21` |
| `member-access` (v4.2) | Members-only access | membership | `activeMember` | `communityName`, `membershipTier` | `memberSince`, `ageOver18`, `ageOver21` |

Note: in v4.1 `college-event` left `institutionName` unclassified; v4.2 forbids it so that rule 3 holds.

**Validation rules** (`policy/validate.ts`, run on seed and on every request creation):
1. `requiredClaims` non-empty.
2. `required`, `optional`, `forbidden` are pairwise disjoint.
3. For every `vct` in `vcts`: `required ∪ optional` ⊆ claims of that `vct`, and claims of that `vct` ⊆ `required ∪ optional ∪ forbidden` (every claim is classified). `forbidden` may name claims that exist only in another listed type.
4. Request creation: `optionalClaims` chosen by the verifier ⊆ policy `optionalClaims`; anything forbidden → `POLICY_VIOLATION` with `forbiddenRequested`; anything unknown → `POLICY_VIOLATION` with `unknownRequested`.
5. Policies never contain security switches (D-14).

**Verifier UI** (`/verify`, `PolicyPicker`): radio cards per policy showing purpose, "Accepts: {type display names}", "Will ask for" (required, locked chips), "May ask for" (optional, toggle chips, default off), "Never asked" (forbidden, struck-through grey chips). Button "Create request and QR".

**Wallet-side check** (`present.ts`): after `GET /requests/:id`, fetch `GET /policies/:id?version=`; compute `policyHash` locally; require equality with the request's `policyHash`; require `requiredClaims ⊆ policy.required`, `optionalClaims ⊆ policy.optional`, no forbidden claim requested. Any failure → consent screen replaced by red card "This request asks for more than its stated purpose allows. Do not share." and the Approve button is not rendered.

## 9.9 F-09 Verification request, QR and link

**Flow (verifier)**
1. `/verify`: choose policy and optional claims → `POST /verifier/requests`.
2. Navigate to `/verify/requests/[id]`: `RequestQr` renders a QR of `walletUrl` (error correction level M, 280 px), the link with "Copy link" and "Share" (Web Share API when available), countdown from `expiresAt`, status text "Waiting for a response…", button "Cancel request".
3. Poll `GET /verifier/requests/:id` every 1,500 ms while `state` is `PENDING` or `VERIFYING`; show "Waiting for a response…" for `PENDING`, "Checking the proof…" for `VERIFYING`, and, when `lastErrorCode` is set while `PENDING`, a note: grey "The last attempt could not be checked (<mapped message>). Waiting for the student to retry." for unavailable-type codes, or red "The last attempt was rejected (<mapped message>). Waiting for another attempt." for REJECTED codes. Stop polling on any terminal state or when the countdown reaches zero (then show "Expired" and "New request").

**Edge cases**: tab hidden → keep polling at 5,000 ms; network errors → show "Reconnecting…" and back off to 5,000 ms, never show a result from a failed poll.

## 9.10 F-10 Holder consent and presentation

**Flow (wallet, `/wallet/r/[requestId]`, S7)**
1. Origin rule (F-13) passed (the route is on `PLATFORM_ORIGIN` by construction).
2. `GET /api/v1/requests/:id` → handle 404/409/410 with full-screen messages ("Request not found", "This request was already used", "This request has expired. Ask for a new QR."). If `state === 'VERIFYING'`, show "This request is being checked…" and poll the same endpoint every 2 s.
3. Policy check (§9.8).
4. Record the request in `openRequests` (F-14 Inbox) unless already there. Credential matching: credentials in the vault with `vct ∈ request.vcts`, `iss` resolvable as ACTIVE (`/issuers/resolve`), not locally expired, and containing every required claim. None → screen "You don't have a credential this request needs." with the accepted type names. More than one → radio list "Prove it with" showing type and issuer name for each (default: latest `addedAt`).
5. Consent screen shows, in this order: a heading "Verification request"; `VerifierBadge` (F-13) with name and verified domain; the purpose; a summary line "You will share N item(s): <labels>" that updates as optional toggles change (N counts required plus selected optional claims); then "Required" rows (locked on), "Optional" rows (toggles, default **off**), "Always shared" note (issuer, credential type, validity dates, a technical key, a status reference), "Never shared" list (every claim of the credential that is neither required nor selected), expiry countdown, dashed note "Once shared, information cannot be taken back." Buttons "Approve and share" and "Decline".
6. Approve: `createPresentation` (§5.5) with `disclose = required ∪ selectedOptional`, `audience`, `nonce` from the request; POST to the computed `responseUri`.
7. Show result screen S8 for `VERIFIED` ("Sent to <verifier>", list of shared items), `INCOMPLETE`, `REJECTED` ("The verifier could not accept this proof", with mapped message), or `UNABLE_TO_VERIFY` ("The checks could not be completed. Nothing was accepted."). For UNABLE_TO_VERIFY with `retryAllowed: true`, show "Try again", which creates a fresh presentation (new KB-JWT `iat`) and posts again; with `retryAllowed: false`, show "Ask the verifier for a new request." A 409 `REQUEST_BUSY` response shows "Already being checked…" and polls `GET /requests/:id` every 2 s until it is no longer `VERIFYING`.
8. Decline: `POST /decline`, screen "Declined. Nothing was shared."
9. Write a receipt (F-14) and remove the request from `openRequests` in every terminal case.

**Edge cases**: request expires while the consent screen is open → Approve disabled at zero and message shown; double tap on Approve → button disabled after first tap; vault locked during consent → after unlock return to the same request URL.

## 9.11 F-11 Verification, result and live status

**Server (`POST /requests/:id/presentation`)**
1. Rate limits (§4.5).
2. Load request; 404 if missing. Terminal state (`COMPLETED`, `DECLINED`, `CANCELLED`, `EXPIRED`) → 409 `REQUEST_ALREADY_USED` (or 410 `REQUEST_EXPIRED` for `EXPIRED`). `expires_at <= now()` → set `EXPIRED`, 410.
3. Run §5.6 steps 1–17 with no database writes. If they end in UNABLE_TO_VERIFY, insert an `UNABLE` event, set `last_error_code`, and respond `{ outcome: 'UNABLE_TO_VERIFY', code, retryAllowed: attempts < 3 }`. If they end in REJECTED, set `last_error_code`, insert a `REJECTED_ATTEMPT` event with the code, and respond with that outcome and `retryAllowed: false` **without changing state** (the request stays `PENDING`: an invalid presentation must not burn the verifier's request).
4. Acquire (step 18):
   ```sql
   UPDATE platform.verification_requests
      SET state = 'VERIFYING', verifying_until = now() + interval '30 seconds', attempts = attempts + 1
    WHERE id = $1
      AND expires_at > now()
      AND attempts < 3
      AND (state = 'PENDING' OR (state = 'VERIFYING' AND verifying_until < now()))
   RETURNING attempts;
   ```
   Zero rows → re-read the row: `VERIFYING` with a future lock → 409 `REQUEST_BUSY`; terminal → 409 `REQUEST_ALREADY_USED`; `attempts >= 3` → 409 `REQUEST_ATTEMPTS_EXHAUSTED`; expired → 410.
5. Run steps 19–22.
6. Finalise (step 23), guarded so only the lock holder writes:
   - UNABLE_TO_VERIFY → `UPDATE ... SET state='PENDING', verifying_until=NULL, last_error_code=$code WHERE id=$1 AND state='VERIFYING'`; insert `UNABLE` event; respond with `retryAllowed: attempts < 3`.
   - Otherwise → `UPDATE ... SET state='COMPLETED', outcome=$o, outcome_code=$c, nonce=NULL, verifying_until=NULL, completed_at=now(), issuer_name=$n, checks=$k, disclosed_claims=$d WHERE id=$1 AND state='VERIFYING' RETURNING id`. Zero rows (lock expired and taken by another submission) → respond 409 `REQUEST_BUSY` and discard this result. `disclosed_claims` holds only names in `required ∪ optional` and only for VERIFIED or INCOMPLETE. Insert `COMPLETED` event.
7. Respond per §8.2.5.

**Replay**: after `COMPLETED`, any presentation (including a byte-identical replay) gets `REQUEST_ALREADY_USED`. A presentation built for another request fails step 15 (`NONCE_MISMATCH`) or 14. While `PENDING`, resubmitting the same valid presentation is allowed (it is still bound to this request) and can succeed only once, because finalisation requires the `VERIFYING` lock.

**Timing**: the 30-second lock exceeds the worst case of steps 19–22 (status fetch 5 s timeout + one chain read with 4 s per transport, two transports).

**Checks list** stored and shown to the verifier (id → label): `signature` "Issuer signature", `issuer` "Issuer registered on Base Sepolia", `key` "Signing key authorised", `holder` "Holder key proof", `request` "One-time request, correct verifier", `validity` "Within validity dates", `status` "Not revoked or suspended", `policy` "Only requested information". Each `passed: true|false|null` (null = not reached).

**Verifier result UI** (`ResultPanel`, V3): large outcome word (VERIFIED green `#1a6b3a`; INCOMPLETE amber `#8a5300`; REJECTED red `#b3261e`, except code `CREDENTIAL_EXPIRED`, shown as the word EXPIRED in amber; the grey `#444444` "UNABLE TO VERIFY" appears only as the in-progress note of §9.9, because UNABLE_TO_VERIFY is never a final outcome), mapped message (§8.3), disclosed claims table (label → value; "Not shared" for optional not shared), issuer name, assurance label (F-17), `ChecksList` pills, "New request" button.

## 9.12 F-12 Revocation and suspension

P0 scope is the basic version: status list without onchain anchoring (F-22 is P1, built after the MCD).

**Setup**: seed creates one status list: id = uuid, `uri = ISSUER_ORIGIN + '/status/' + id`, `bytes = 4096 zero bytes`, version 1, token built and signed (§5.7.3).

**Flow (issuer admin)**: `/credentials/[id]` shows state and actions: ISSUED → "Suspend", "Revoke"; SUSPENDED → "Reinstate", "Revoke"; REVOKED → none. Revoke requires a reason select and typing `REVOKE` in a confirm field. Calls `POST /credentials/:id/status`.

**Server algorithm** (serialised per status list with `SELECT ... FOR UPDATE` on the list row):
1. Validate transition.
2. Copy bytes; `setStatus(bytes, idx, 1 | 2 | 0)`; `newVersion = version + 1`.
3. If `STATUS_ANCHOR_REQUIRED=true` (F-22): `setStatusAnchor(issuerIdHash, listIdHash(uri), sha256Hex(bytes) as bytes32, newVersion)` and wait for the receipt **before** committing. Failure → rollback, 502.
4. Build and sign the new token; update list (`bytes`, `version`, `token`, `token_exp`, `anchor_tx`, `anchored_version`) and credential (`state`, `revoked_at`, `revocation_reason`).
5. Commit.

Every status change writes `issuer.audit_log` (`CREDENTIAL_REVOKED`, `CREDENTIAL_SUSPENDED`, `CREDENTIAL_REINSTATED`).

**Effect**: verifiers fetching the list see the new value within the list cache time (max 300 s in platform memory; the platform MUST bypass its cache when `STATUS_CACHE_SECONDS=0`, which is the setting used for demos).

**Edge cases**: revoking twice → 409; reinstating a revoked credential → 409 (`REVOKED` is permanent); chain down with anchoring required → 502, nothing changes; status list endpoint regenerates expiring tokens (§8.1.6) without changing version.

## 9.13 F-13 Trusted Verifier Protection (wallet side)

**Link rules** (`lib/wallet/links.ts`, used by scanner, paste box and deep links):

| URL shape | Accept when | Route to |
|---|---|---|
| `PLATFORM_ORIGIN/wallet/r/<Id22>` | origin equals `NEXT_PUBLIC_PLATFORM_ORIGIN` exactly | `/wallet/r/<id>` |
| `PLATFORM_ORIGIN/wallet/offer#o=…&c=…` | origin equals platform origin; `iss` inside `o` resolves ACTIVE | `/wallet/offer` |
| `<issuer origin>/d/<Id22>` | origin resolves ACTIVE via `/issuers/resolve` | `/wallet/paper?iss=<origin>&doc=<id>` |
| anything else | never (`LINK_NOT_ALLOWED`) | Error card "This QR code is not a ProofPass link. Do not enter any information." |

Comparison uses `new URL(input).origin === expected` (never `startsWith` or substring checks).

**Display** (`VerifierBadge`): verifier name; domain displayed as ASCII from the API (punycode); pill "Verified domain" when `domainVerified && state === 'ACTIVE'`; if the domain starts with `xn--` or contains `xn--`, an extra amber line "This domain uses special characters. Check it carefully." If `state !== 'ACTIVE'` or `domainVerified === false`, a red card "Unverified organisation" is shown and the Approve button is disabled (cannot occur via the API in normal operation; defensive).

No logo is shown (logos are easy to copy).

## 9.14 F-14 Local proof receipts

**Record** (IndexedDB store `receipts`):

```ts
type Receipt = {
  id: string;                  // uuid
  requestId: string;
  verifierName: string;
  verifierDomain: string;
  purpose: string;
  disclosedClaimNames: string[]; // empty when declined
  outcome: "VERIFIED" | "INCOMPLETE" | "REJECTED" | "UNABLE_TO_VERIFY" | "DECLINED" | "EXPIRED";
  code: string;
  credentialId: string | null;
  createdAt: string;           // ISO
};
```

Written once per terminal interaction (including decline and expiry seen by the wallet). A duplicate `requestId` updates the existing record instead of adding a second one.

**UI** (`/wallet/activity`, S9, v4.2): segmented control **Inbox | History**, Inbox selected when it has items; a count badge (Inbox items) on the Activity tab and nav link.
- **Inbox → "Offers for you"** (F-24): for each issuer in `vault.mailboxes`, `GET iss/api/v1/inbox` with `x-mailbox-secret` (on page open, then every 60 s while the page is visible; once after each unlock for the badge). `OfferAlertCard` per item: issuer name + "Verified issuer" pill, type display name, "It can prove:" claim labels, "Offer expires {date}", primary "Add to my wallet" → `/wallet/offer?iss=<origin>&direct=<offerId>`.
- **Inbox → "Requests you opened"**: `openRequests` that are not expired. `RequestAlertCard`: verifier name, verified domain, purpose, muted "Expires in {mm:ss}", primary "Review" → `/wallet/r/<id>`. Expired items are removed on render.
- Empty Inbox: "Nothing waiting for you." and the line "Offers from your issuers appear here."
- **History**: reverse-chronological list (`ReceiptRow`: verifier, purpose, shared claim labels or "Nothing shared", outcome pill, date). Footer note: "Stored only on this device. ProofPass servers do not keep a list of what you shared. Deleting a record here does not delete what a verifier already received." Actions: delete one, delete all (confirm).

Receipts never contain claim values, credentials or presentations.

## 9.15 F-15 Verifier history

`/verify/history`: table (`HistoryTable`) with time, purpose, outcome pill, claims received (names only), link to the request page. Data: `GET /verifier/history` with cursor pagination ("Load more"). Footnote: "No names or IDs of people are stored. Only outcomes and claim names."

## 9.16 F-16 Paper channel

P1 (v4.2; was P2). Build in the order of §13.2. Wording rule everywhere: the printed paper is a **printed copy linked to an issuance offer**, never "a digital credential". The check page, the PDF footer and the wallet claim screen each carry the line "Printed copy. The digital credential is issued by the institution when you add it to your wallet." The wallet shows claimed credentials with source "Claimed from printed copy" and the same verification behaviour as any other credential.

### 9.16.1 Issuer flow
1. `/issue` with channel "Printable certificate" → `POST /offers` (`channel: 'PAPER'`) → response includes `claimCode` (shown once) and `docId`.
2. The page immediately calls `POST /credentials/:id/certificate` with the code and offers the PDF download ("Download certificate PDF"), plus a warning "The claim code is shown only now. Print or save the PDF before leaving this page."
3. `/credentials/[id]` shows doc state; "Revoke and reissue" = revoke (if issued) or cancel offer (if open), then create a new PAPER offer.

### 9.16.2 Public check page (`ISSUER_ORIGIN/d/[docId]`, P1 wireframe)
1. Server-rendered from `GET /api/v1/docs/:docId` data: heading "Document check"; for `UNCLAIMED`/`CLAIMED`: green "VERIFIED DOCUMENT — Issued by <issuer>"; `REVOKED`: red "REVOKED"; `SUSPENDED`: amber "SUSPENDED"; `EXPIRED`/`LOCKED`: grey with explanation; plus type and issued date.
2. Field "Code printed on the paper" → "View signed details" → `POST /docs/:docId/details` → shows the member's display name, reference number and claims in large type, with the instruction "Compare these details with the printed text. If anything differs, do not trust the paper."
3. Button "Add to my ProofPass wallet" links to `PLATFORM_ORIGIN/wallet/paper?iss=<ISSUER_ORIGIN>&doc=<docId>`.

### 9.16.3 PDF layout (`server/pdf.ts`, pdf-lib, A4 portrait 595×842 pt, StandardFonts Helvetica and Helvetica-Bold)
- Top centre: issuer display name (Helvetica-Bold 20 pt), document title by type ("Student Enrolment Certificate", "Semester Result — Semester N", "Degree Certificate", "Employment Letter", "Membership Certificate", 16 pt).
- Body (12 pt, left margin 64 pt): Name, reference number (label by kind: "Roll number", "Employee ID", "Membership number"), the claim lines of the type except age facts, Issued on date. The birth date and age facts are never printed.
- Bottom-left: QR (PNG from `qrcode.toBuffer(url, { errorCorrectionLevel: 'M', margin: 2, width: 360 })`, drawn at 150×150 pt) encoding `ISSUER_ORIGIN/d/<docId>`.
- Bottom-right: "Claim code" label and the code `XXXX-XXXX` (Helvetica-Bold 18 pt), and the line "Scan to check this document or add it to ProofPass. Keep the claim code private."
- Footer 9 pt: "Verify at ISSUER_ORIGIN/d/<docId>".

### 9.16.4 Wallet claim (`/wallet/paper`, S11)
1. Resolve `iss` (must be ACTIVE). `GET iss/api/v1/docs/:docId`; state must be `UNCLAIMED`, otherwise show the state message.
2. Field "Code printed on the paper" (accepts with or without dash, case-insensitive).
3. "Add to my wallet" → `POST /docs/:docId/claim` → `{ offerId }` → continue F-05 steps 5–7 with `x-offer-code = normalised code`, `source: "PAPER"`.

### 9.16.5 Rules
- Failed code attempts across `/details` and `/claim` share `failed_attempts`; at 5 → `LOCKED` for an `OPEN` offer of an `OFFERED` credential only (P-3). For an already redeemed document the check page returns 423 and the document state shown by `GET /docs/:docId` stays `CLAIMED`/`REVOKED`/`SUSPENDED`.
- The first successful redeem wins; later claims → 409 "Already added to a wallet".
- The QR alone reveals only issuer, type, date and state.
- A photocopy carries the same QR and claim code: the check page proves the document was issued by the issuer, not that a sheet is the original. Only the first claim succeeds (§11.5).

### 9.16.6 Reading the QR from a photo (v4.2)
- `/wallet/scan` offers three modes: **Camera**, **Upload photo**, **Paste link** (`Scanner`, §10.7).
- Upload: `<input type="file" accept="image/*">` plus drag-and-drop on `md`+; file ≤ 10 MB (else `IMAGE_TOO_LARGE`: "This photo is too large. Use a photo under 10 MB."). Decode with `QrScanner.scanImage(file, { returnDetailedScanResult: true })`; on rejection → `NO_QR_IN_IMAGE`: "We couldn't find a QR code in that photo. Try a flatter, brighter photo or use the camera."
- The decoded text goes through the same link rules (§9.13); only a registered, ACTIVE issuer's `/d/<Id22>` URL (or another allowed ProofPass link) is accepted.
- The image is processed in memory only: it is never uploaded, stored or logged; any object URL is revoked after decoding.

## 9.17 F-17 Assurance label

Verifier result shows a row "Assurance: Issued by the organisation from its own records" for every VERIFIED or INCOMPLETE result (`assurance: 'ISSUED_BY_INSTITUTION'`). No other levels exist in this build (§0.4).

## 9.18 F-18 PWA

P2 in v4.2 (was P1). Built only after Phase 8 passes.

**Manifest** (`app/manifest.ts`): `name: "ProofPass Wallet"`, `short_name: "ProofPass"`, `start_url: "/wallet"`, `scope: "/wallet"`, `display: "standalone"`, `background_color: "#f6f6f4"`, `theme_color: "#2f5bea"`, icons 192, 512 and maskable 512 (`purpose: "maskable"`).

**Service worker** (`public/sw.js`, registered from `wallet/layout.tsx` with `navigator.serviceWorker.register('/sw.js', { scope: '/wallet' })`; the file is served with header `Service-Worker-Allowed: /wallet`):

```js
const CACHE = "pp-static-v1";
const PRECACHE = ["/offline", "/icons/icon-192.png", "/icons/icon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // never cache API
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => {
      const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res;
    })));
    return;
  }
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => caches.match("/offline")));
  }
});
```

Note the scope: `/offline` and `/_next/static` lie outside `/wallet`; the worker still intercepts requests made by pages in its scope, which is what is needed. If registration with `Service-Worker-Allowed` fails in a target browser, register at scope `/` instead and record it in `DEVIATIONS.md`.

**Offline page** (`/offline`): "You're offline. Your credentials are safe on this device. Sharing a proof needs an internet connection."

**Install guidance** (`InstallGuide` in settings): Android Chrome: capture `beforeinstallprompt`, show "Install app" button that calls `prompt()`. iOS Safari: text steps "Tap Share, then Add to Home Screen" (no prompt API). Already installed (`matchMedia('(display-mode: standalone)')`) → "Installed".

**Rules**: credentials, presentations and API responses are never cached by the worker; online status checks are never shown as valid while offline.

## 9.19 F-19 Issuer key rotation

**`POST /api/v1/keys/rotate`** algorithm:
1. Generate new key; insert `state='PENDING'`, `is_current=false`.
2. `addKey(issuerIdHash, newThumbprint)` with the controller wallet; wait for receipt; set new key `ACTIVE`, store tx.
3. In one DB transaction: old current key `is_current=false`; new key `is_current=true`.
4. `retireKey(issuerIdHash, oldThumbprint)`; wait; set old key `RETIRED`, `retired_at`, store tx.
5. If step 2 fails → delete the pending key, 502. If step 4 fails → leave old key `ACTIVE` (not current) and return 200 with `retireTx: null` and a warning field `retirePending: true`; the keys page shows "Retire old key" retry button (calls the same retire step through `POST /keys/:kid/retire`, which is added with request `{}` and response `{ kid, tx }`).

**Compromised**: `POST /keys/:kid/compromised` → `markKeyCompromised`; set state `COMPROMISED`; if it was current and no other ACTIVE key exists, offers return 409 `NO_CURRENT_KEY` until rotation. Metadata stops listing it immediately.

**Verifier behaviour**: §5.6 step 8 (RETIRED accepted only for `iat < retiredAt`; COMPROMISED always rejected).

## 9.20 F-20 Demo seed and reset

**Seed** (`pnpm db:seed` in each app, idempotent):
- Issuer, per `ISSUER_KIND` (seed reads the kind and seeds only its own block; birth dates are fake and chosen so ages are stable through 2027):
  - **COLLEGE** (`Demo College of Engineering`): admin `college-admin@demo.proofpass`; members `Demo Student 001`–`005`, refs `DEMO-001`–`DEMO-005`; attributes `programme` "B.E. Computer Engineering" (001–003) and "B.E. Information Technology" (004–005), `academicYear` `2025-26`; `active` true except 005; birth dates 001 `2004-03-14` (over 21), 002 `2007-06-01` (over 18, not 21), 003 `2009-02-10` (under 18), 004 `2006-11-20`, 005 `2002-08-05`; 005 has `degree: { name: "B.E. Computer Engineering", year: 2024 }`; semester results for 001–004 semester 1 (001–003 PASS with SGPA 8.42, 7.95, 9.10; 004 FAIL with 4.80).
  - **EMPLOYER** (`Demo Corp Technologies`): admin `hr-admin@demo.proofpass`; members `Demo Employee 001`–`003`, refs `EMP-001`–`EMP-003`; roles "Software Engineer", "Analyst", "Intern"; departments "Engineering", "Finance", "Engineering"; `employedSince` `2024-07`, `2025-01`, `2026-06`; all active; birth dates `2001-05-09`, `1998-10-30`, `2007-01-15`.
  - **COMMUNITY** (`Demo Builders Club`): admin `club-admin@demo.proofpass`; members `Demo Member 001`–`003`, refs `CLUB-001`–`CLUB-003`; tiers "Core", "Member", "Member"; `memberSince` `2023-09`, `2025-02`, `2026-10`; all active; birth dates `2003-12-01`, `2008-04-22`, `2005-07-19`.
  - Admin password from `SEED_ISSUER_ADMIN_PASSWORD` (each deployment sets its own value); one status list per issuer.
- Platform: admin `admin@demo.proofpass` (password `SEED_PLATFORM_ADMIN_PASSWORD`); verifier `Acme Internships`, domain `acme-careers.example`, state `ACTIVE`, `domain_verified_at = now()`, user `recruiter@demo.proofpass` (password `SEED_VERIFIER_PASSWORD`); second verifier `Campus Club`, domain `campus-club.example`, state `PENDING_APPROVAL`; (v4.2) verifier `Demo Cinema`, domain `SEED_PARTNER_DOMAIN` (the partner site's host), state `ACTIVE`, `domain_verified_at = now()`, user `cinema@demo.proofpass` (password `SEED_VERIFIER_PASSWORD`), and one API key row whose `key_hash = sha256(SEED_PARTNER_API_KEY)`, label "Demo Cinema website" (the same value is set as `PARTNER_API_KEY` in the partner app; the seed never prints it); the nine policies; the demo issuer rows (origin, name, kind, state `ACTIVE`) only after each issuer's onchain registration has been done once, through F-01 or `apps/platform/scripts/register-demo-issuer.ts --origin <o> --name <n> --kind <k>` (which registers onchain and inserts the row).

**Reset** (guarded):
- Available only when `DEMO_MODE=true`; otherwise both reset routes return 404 and are not listed anywhere in the UI.
- Platform `POST /api/v1/admin/demo/reset`: role ADMIN session required; rate limit `demo-reset` (3 per hour per user); request body must be `{ "confirm": "RESET DEMO" }`; writes `platform.audit_log` `DEMO_RESET`. Deletes all `verification_events` and `verification_requests`; keeps users, verifiers, issuers, policies and audit log.
- Issuer `POST /api/v1/internal/demo/reset`: issuer admin session required; same rate limit, confirm body and audit entry in `issuer.audit_log`. Deletes offers, credentials and wallet links; resets the status list bytes to zero with `version + 1` (and anchors if F-22 is enabled); keeps keys, members and audit log.
- Neither reset is reachable from the cron secret, from unauthenticated requests, or from any GET.
- Demo passwords (`SEED_*`) are unique to the demo, never reused elsewhere, and rotated (re-seed with new values) after the event; `DEMO_MODE` is set to `false` after the event.
- Wallet reset: settings → "Reset wallet" (F-04).

## 9.21 F-21 Semester result credential

Uses the same flows as F-03, F-05, F-10 with `vct = semester-result`, claims from `semester_results`, and policy `exam-pass-check`. Demo line: the holder proves `result: PASS` while `sgpa` stays hidden (forbidden by policy and never disclosed).

## 9.22 F-22 Onchain status anchor

Enabled by `STATUS_ANCHOR_REQUIRED=true` in both apps. Issuer anchors on every status change (§9.12 step 3) and on seed/reset. Platform requires anchor match (§5.7.4 step 6). When disabled, the issuer still MAY anchor, but the platform does not check. P1 in v4.2 (was P2). Default: disabled; set to `true` for the demo once TI-08 and TP-22 pass. The issuer credential page shows "Revocation anchored on Base Sepolia" with the tx link (`anchorTx`) after each status change. **P-2:** `POST /credentials/:id/status` writes the anchor tx hash to `issuer.credentials.anchor_tx` of that credential (and to `status_lists.anchor_tx` / `anchored_version` of the list) in the same DB transaction; `GET /credentials/:id` returns `credentials.anchor_tx`, never the list's value, so an unrelated `ISSUED` credential on the same list shows `null`.


## 9.23 F-23 Multi-issuer, new credential types and age facts (v4.2)

**Scope:** P1 for the employer and community deployments and the degree, employment and membership types; **P0** for `ageOver18`/`ageOver21` on student enrolment (it changes the P0 credential, so it lands with Phase 1).

**Issuer kinds** (`server/kinds.ts`, issuer app):

| `ISSUER_KIND` | Allowed vcts | Portal wordmark | Member noun / ref label | `attributes` schema (Zod) |
|---|---|---|---|---|
| `COLLEGE` | student-enrolment, semester-result, degree | "ProofPass Issuer" + display name | Student / "Roll number" | `{ programme: 1–120, academicYear: ^\d{4}-\d{2}$, degree?: { name: 1–120, year: 1950–2100 } }` |
| `EMPLOYER` | employment | same | Employee / "Employee ID" | `{ role: 1–80, department: 1–80, employedSince: YYYY-MM }` |
| `COMMUNITY` | membership | same | Member / "Membership number" | `{ tier: 1–40, memberSince: YYYY-MM }` |

`env.ts` validates `ISSUER_KIND`; seed and `POST /offers` refuse anything outside the table. The platform stores the kind it was told at registration (`platform.issuers.kind`) and returns it from `/issuers/resolve`; the wallet uses it only for wording ("from your college / employer / community").

**Deployments (D-19):** same build, three Vercel projects (§15), three databases (§7), three signing keys, three onchain registrations. Local development runs the College on `:3001`, Corp on `:3003`, Club on `:3004` with env files `.env.corp` and `.env.club` (`node --env-file=… ./node_modules/next/dist/bin/next dev -p 3003`; Node 22 supports `--env-file`). `ISSUER_ORIGINS` on the platform lists all three.

**Edge cases:** an employer issuing a degree → 409 `VCT_NOT_ALLOWED`; a member under 18 receives `ageOver18: false` (the credential is still issued; an age check that discloses `ageOver18: false` ends `VERIFIED` with `disclosedClaims: { ageOver18: false }`, exactly as §5.6 step 22 and §9.25 say; the verifier or partner reads the boolean and denies access; v4.2 patch P-4); `ageOver*` facts are not recomputed later.

## 9.24 F-24 Direct issuance and the wallet mailbox (v4.2)

**Why:** an HR team or registrar clicks "Issue & send"; nobody scans anything. **How:** the issuer holds a mailbox hash for members whose wallet has already received one credential from it (D-09a); the platform is not involved.

```mermaid
sequenceDiagram
  participant A as Issuer admin
  participant I as Issuer API
  participant W as Wallet
  Note over W,I: once, after the first credential from this issuer (F-05 step 8)
  W->>W: mailboxSecret = random 32 bytes (vault)
  W->>I: POST /api/v1/inbox/link {proof: ES256 JWT by holder key, mbx = sha256(secret)}
  I->>I: thumbprint(jwk) = holder_thumbprint of an ISSUED credential → member; store mbx
  A->>I: POST /api/v1/offers {memberId, vct, channel: DIRECT}
  W->>I: GET /api/v1/inbox (x-mailbox-secret)
  I-->>W: OPEN DIRECT offers of that member
  W->>I: preview / nonce / redeem (x-mailbox-secret, PoP proof as in F-03)
  I-->>W: credential bound to a fresh holder key (D-08)
```

**Wallet:** `lib/wallet/inbox.ts` exports `linkMailbox(iss, credentialId)`, `fetchInbox(): Promise<InboxItem[]>` (all issuers, in parallel, errors per issuer ignored and shown as "Couldn't check {issuer} right now"), `openRequestsActive()`. The link proof is signed with `signWithHolderKey` (vault must be unlocked). Inbox polling never runs while locked or hidden.

**Issuer:** `server/inbox.ts` (link, list), offer authorisation per §8.1.4, `/issue` UI per §9.3.

**Edge cases:** the holder resets the wallet → the old mailbox is orphaned and expires after 180 days unused (§7.3); the issuer then gets `WALLET_NOT_LINKED` only if no other link exists, and uses an invite link. A DIRECT offer cancelled or expired disappears from the Inbox. A wallet linked to an issuer that is later suspended: `fetchInbox` skips issuers that do not resolve `ACTIVE`.

**Cut line (§13.2):** if F-24 is not done by the cut time, the issuer portal offers only "Invite link" and "Printable certificate"; the Inbox shows only "Requests you opened". Nothing else depends on F-24.

## 9.25 F-25 Verifier API keys and the demo partner website (v4.2)

**Goal:** a real website asks for "18+" and receives only `ageOver18`.

**Platform (Dev B):** `server/api-keys.ts` (§8.2.4: create, list, revoke, Bearer authentication); `/verify/api-keys` page (Dev A; P1, the seed key is enough for the demo): table (label, prefix `pp_sk_ab12…`, created, last used, revoke), button "Create API key", one-time display "Copy this key now. You won't see it again." with Copy button.

**Partner app (`apps/partner`, Dev A, port 3002):** a single-page fictional cinema site, "Demo Cinema", deployed on its own Vercel project; its host is the seeded verifier's verified domain.

1. `/`: film card "Midnight Signal" with an "A (18+)" badge and the line "This film is rated 18+. Verify your age to book." Button **"Verify age with ProofPass"**.
2. Click → `POST /api/age-check` (partner server route) → platform `POST /api/v1/verifier/requests` with `Authorization: Bearer PARTNER_API_KEY`, body `{ policyId: PARTNER_POLICY_ID ('age-over-18'), optionalClaims: [] }` → returns `{ requestId, walletUrl, expiresAt }` to the browser.
3. The page shows the QR of `walletUrl` (`qrcode` to canvas), "Scan with your ProofPass wallet", a link "Open ProofPass on this device" (same `walletUrl`, new tab), and a countdown.
4. The page polls `GET /api/age-check/<requestId>` every 1.5 s; the partner route calls platform `GET /api/v1/verifier/requests/:id` with the key and returns only `{ state, outcome, outcomeCode, ageOver18: boolean | null }`.
5. VERIFIED with `ageOver18 === true` → "Age verified. Booking unlocked." and the note "Demo Cinema received only: Over 18 — Yes. Your name, birth date and documents were not shared." plus "Book seats" (non-functional demo button). `ageOver18 === false` → "You must be 18 or older to book this film." REJECTED/INCOMPLETE/EXPIRED → mapped message (§8.3) and "Try again".

**Partner rules:** the API key is read only in server code (`src/env.ts`, no `NEXT_PUBLIC_` prefix) and never sent to the browser or logged; the partner keeps no database; `requestId` values are not secret. Security headers via `next.config.ts`: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'` (the partner is a demo site outside the trust boundary; it is not held to D-15). Optional (if F-07 is built): `GET /.well-known/proofpass-verification.txt` returns `proofpass-verify=<PARTNER_DOMAIN_TOKEN>` so the real HTTP domain check can be shown.

**Wallet side:** unchanged flow (F-10); the consent screen shows "Demo Cinema", its verified domain, purpose "Age check (18+)", "You will share 1 item: Over 18", and, if the holder has several matching credentials, the "Prove it with" choice.

---

# 10. Frontend specification

## 10.1 Design tokens (`globals.css`, Tailwind `@theme`)

| Token | Light | Dark (`prefers-color-scheme: dark`) |
|---|---|---|
| `--color-bg` | `#f6f6f4` | `#141414` |
| `--color-card` | `#ffffff` | `#1f1f1f` |
| `--color-ink` | `#1a1a1a` | `#f1f1ee` |
| `--color-muted` | `#555555` | `#b5b5b0` |
| `--color-line` | `#1a1a1a` | `#d8d8d4` |
| `--color-accent` | `#2f5bea` | `#8aa6ff` |
| `--color-ok` | `#1a6b3a` | `#6fd49a` |
| `--color-warn` | `#8a5300` | `#f0b35c` |
| `--color-bad` | `#b3261e` | `#ff8a80` |

Font stack: `Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`. Radius 8 px (cards). Touch targets ≥ 44 px. Body 15 px / line-height 1.4.

**v4.2:** the visual system (light mode only, so the Dark column is unused; backdrop images; glass surfaces; fonts; layout shells) is defined in `docs/FRONTEND_PLAN.md` §3 and recorded in `docs/DEVIATIONS.md`. The light tokens above are unchanged.

## 10.2 Shared UI components (`components/ui`)

`Button` (variants primary, secondary, danger; `loading` prop disables and shows spinner), `Card`, `Field` (label + input + error, `aria-describedby`), `Pill` (tone ok/warn/bad/neutral), `Toggle` (real `<input type="checkbox">` with label), `Banner` (tone + `role="status"` or `role="alert"`), `Tabs` (wallet bottom bar on phones: Wallet, Activity with Inbox badge, Settings + centre "Scan" button; a top navigation replaces it from 768 px), `Spinner`, `QrCode` (canvas via `qrcode.toCanvas`), `ConfirmDialog` (`<dialog>` element), `Countdown`.

## 10.3 Route map

Platform: `/` (role picker: "My wallet" → `/wallet`, "Verify a proof" → `/verify`, "Admin" → `/admin`; exact copy in `docs/FRONTEND_PLAN.md`), wallet routes §9.4–9.16 and §9.24, verifier routes §9.7–9.15 and `/verify/api-keys` (§9.25), admin routes §9.1, `/offline`.

Issuer (each deployment): `/login`, `/` (credentials dashboard with filters by state and "Issue new"), `/issue`, `/credentials/[id]`, `/keys`, `/d/[docId]`.

Partner (`apps/partner`): `/` only (§9.25).

**Portal navigation (v4.2):** the issuer, verifier and admin portals use a single top navigation bar (wordmark left, links centre, signed-in email and "Sign out" right; links collapse into a "Menu" below 768 px). There is no sidebar.

## 10.4 State management

- Wallet: Zustand store (§9.4) + React local state per screen; no vault data in React Query caches.
- Verifier, admin, issuer portals: React Query for server state (`staleTime: 0` for request polling, `10_000` for lists); forms with controlled inputs validated by the shared Zod schemas before submission.
- API client (`lib/api-client.ts`): `apiFetch<T>(path, { method, body, schema })` parses JSON, throws `ApiError { status, code, message }` from the envelope, validates success bodies with the response schema.

## 10.5 Mock mode for parallel frontend work

`NEXT_PUBLIC_API_MOCK=true` makes `apiFetch` return fixtures from `lib/mocks/*.ts` built from the same Zod schemas (one fixture per endpoint, plus one per error code used by the UI). Mock mode MUST be impossible in production builds: `env.ts` throws at startup if `NODE_ENV === 'production'` and mock mode is on.

## 10.6 Accessibility

Real `<button>`, `<a href>`, `<input>` + `<label>`; visible focus rings; text contrast ≥ 4.5:1 (tokens above satisfy this); outcome colours are always paired with the outcome word; QR images have `alt` text containing the link; camera scanner has a "Paste link instead" alternative.

## 10.7 QR scanner (`components/wallet/Scanner.tsx`)

Three modes (v4.2): **Camera** — `qr-scanner` with `preferredCamera: 'environment'`, `maxScansPerSecond: 5`, `highlightScanRegion: true`; on result → stop scanner → pass to `links.ts`; permission denied → message "Camera blocked. Upload a photo or paste the link instead."; requires HTTPS (or localhost in development). **Upload photo** — §9.16.6. **Paste link** — text field, then `links.ts`. Phone default: Camera; from 768 px: Upload photo, and the camera never starts without a click.

---

# 11. Security, privacy and threat model

## 11.1 Security requirements checklist

Each item maps to tests in §12 (traceability in §12.3).

| ID | Requirement |
|---|---|
| S-01 | Only ES256 accepted for every JWT (credential, KB-JWT, PoP, status list); only `typ: dc+sd-jwt` for credentials. |
| S-02 | Issuer resolution only through registry + DB origin; outbound fetches only via safeFetch to registered origins. |
| S-03 | Onchain issuer active and key authorised on every verification. |
| S-04 | Holder binding: KB-JWT verified with `cnf.jwk`; `sd_hash` checked. |
| S-05 | Nonce and audience bound; one final result per request via the `VERIFYING` lock and guarded finalisation. |
| S-06 | Status checked on every verification; stale or unavailable status never yields VERIFIED. |
| S-07 | Policy checked server-side at request creation and wallet-side before consent; security checks not configurable. |
| S-08 | No personal data onchain; no holder identifiers or mailbox values on the platform; IPs stored only as HMAC hashes; birth dates never leave the issuer (only `ageOver*` facts are issued). |
| S-09 | Secrets never logged; redacting logger. |
| S-10 | Offer and claim codes hashed; attempt limits and locks. |
| S-11 | Wallet vault encrypted; private keys usable only while unlocked; auto-lock; tampered vault data rejected. |
| S-12 | Service worker never caches API responses or credentials. |
| S-13 | CSRF: Origin checks; SameSite=Lax cookies; CORS exact origins only. |
| S-14 | Rate limits per §4.5; body size limits; account lockout. |
| S-15 | Wallet accepts links only per §9.13 origin rules. |
| S-16 | Testnet-only private keys; separate secrets for deployer, platform admin, issuer controller, issuer key encryption, rate-limit HMAC, cron. |
| S-17 | Mock mode impossible in production. |
| S-18 | Nonce-based CSP enforced (D-15). |
| S-19 | Runtime database roles cannot run DDL or touch the other schema (D-17). |
| S-20 | Admin and demo actions audited; demo reset guarded (§9.20). |
| S-21 | Sessions: new token per login, 30-min idle and 12-h absolute expiry. |
| S-22 | Verifier API keys: hashed at rest, shown once, Bearer accepted only on the three request endpoints, revocable, never logged; Bearer + cookie together rejected. |
| S-23 | Mailbox: secret only in the vault; issuer stores its hash; linking requires a proof from a holder key the issuer issued to; DIRECT offers redeemable only with the member's mailbox secret and holder PoP. |
| S-24 | Photo QR decoding is local only; images are never uploaded or stored. |

## 11.2 Privacy: data inventory and retention (copy to `docs/PRIVACY.md`)

| Data | Where | Who can see it | Retention |
|---|---|---|---|
| Member records (fake demo names, reference numbers, birth dates, kind attributes, results) | `issuer.members`, `issuer.semester_results` | That issuer's admins | Demo data only; deleted with the demo database |
| Wallet mailbox hashes | `issuer.wallet_links` | That issuer (server only) | Deleted after 180 days unused, on demo reset, or when the member is deleted |
| Verifier API key hashes | `platform.verifier_api_keys` | Platform (server only) | Until the verifier is deleted |
| Issued credential snapshot and status index | `issuer.credentials` | Issuer admins | While the issuer keeps the record; this build has no deletion UI (demo database is discarded after the event) |
| Credential, holder keys, mailbox secrets, opened requests | Holder's browser (encrypted vault) | Holder only | Until the holder removes them or clears storage |
| Disclosed claims and outcome | `platform.verification_requests` | The requesting verifier | 30 days, then deleted (§7.3) |
| Verifier and admin account data | `platform.users`, `platform.verifiers`, `issuer.admins` | Platform or issuer admins | Demo duration |
| Hashed IP rate-limit keys | `*.rate_limits` | Nobody through the app | 1 day |
| Server logs | Vercel logs | Operators | Vercel's default retention; contain no secrets, codes, nonces or credentials (§4.4) |
| Proof receipts | Holder's browser | Holder only | Until deleted by the holder |
| Issuer registry entries | Base Sepolia | Public | Permanent; contain no personal data |

What remains observable despite these rules: the platform sees request timing and network metadata at the moment a wallet fetches a request or submits a presentation; the verifier learns the always-visible credential members (issuer, type, validity dates, holder public key, status index), which are identical across presentations of the same credential, so two verifiers can link them (no unlinkability claim is made). Holders report a wrong credential to their issuer, which can revoke and re-issue; each issuer sees when a linked wallet checks its mailbox (timing and network metadata), which is why the wallet polls only while the Activity page is open; consent is per request and cannot be withdrawn for information already received by a verifier. Before handling real student data in India, review the requirements of the Digital Personal Data Protection Act, 2023 and its rules; this build uses fake data only.

## 11.3 Threat model (copy to `docs/THREAT-MODEL.md`)

| Threat | Mitigation | Residual risk |
|---|---|---|
| Fake issuer | Platform-admin registration, onchain registry, key thumbprint checks (steps 5–9) | A malicious platform admin could register a fake issuer (see admin row) |
| Fake verifier / phishing QR | Admin-approved verifiers, verified domain shown, wallet origin rules, policy check before consent (F-13, §9.8) | A holder who ignores warnings can still approve; lookalike domains are flagged only for punycode |
| Stolen or copied wallet storage | AES-256-GCM vault, PBKDF2 600k, holder binding prevents use without the key | Offline guessing of weak passphrases; passphrase policy reduces but does not remove this |
| Malicious QR request (tampered fields) | Request data fetched from the platform by ID, policy hash checked, `responseUri` computed by the wallet | — |
| Replayed presentation | Nonce, audience, KB-JWT freshness, `VERIFYING` lock, single finalisation | — |
| Compromised issuer signing key | `markKeyCompromised`, issuer suspension (§6.6) | Credentials signed before detection are accepted until the key is marked |
| Malicious issuer endpoint (SSRF, huge or slow responses) | safeFetch: registered origin only, IP range checks at connect time, no redirects, size and time limits | — |
| Database compromise (runtime credential) | Separate runtime roles without DDL, minimal stored data, no holder identifiers, hashed codes | Verification results of the last 30 days are exposed |
| XSS in the wallet | Nonce CSP, no inline scripts, React escaping, no `dangerouslySetInnerHTML`, dependency audit (`pnpm audit --prod` in Phase 8) | While unlocked, injected script could sign presentations |
| Malicious or careless administrator | Least-privilege roles, audit log, delayed two-step admin transfer on the contract | Admins remain trusted; no two-person control |
| Compromised platform app | Cannot forge credentials or issuer signatures; cannot read wallets | Can show a false result to a verifier, register fake issuers, or approve fake verifiers |
| Compromised issuer app | Limited to its own credentials; platform still checks onchain key authorisation | Can issue false credentials for that issuer until suspended |
| Compromised holder device | — | Outside ProofPass's protection; a compromised device undermines the wallet |
| Chain RPC unavailable or lying | Two providers with fallback; fail closed as UNABLE_TO_VERIFY | A single malicious RPC could return wrong data; mitigated only by provider choice |
| Stolen verifier API key | Hashed storage, revocation, rate limits, key works only for that verifier's requests, holder consent still required | A thief can create requests in the verifier's name until the key is revoked |
| Someone links a mailbox to another person | Linking needs a signature from a holder key the issuer issued to | A stolen unlocked wallet can link and receive future offers (same as stealing the wallet) |
| Photocopied or photographed paper certificate | Claim is first-come and one-time; check page shows no personal data; details need the claim code | Whoever holds a copy with the code first can claim it (§11.5) |

## 11.4 Trust boundaries and authority

| Item | Authoritative source | Can change it |
|---|---|---|
| Issuer identity and trust | Onchain `IssuerRegistry` (mirrored in `platform.issuers`) | Platform admin (register, suspend), issuer controller (own keys) |
| Issuer signing keys | Issuer metadata endpoint, authorised by onchain thumbprints | Issuer app + controller wallet |
| Credential status | Issuer status list (optionally anchored onchain, F-22) | Issuer app |
| Verifier identity | `platform.verifiers` | Platform admin, verifier (domain proof) |
| Verification request state and results | `platform.verification_requests` | Platform app only |
| Policies | `platform.policies` (seeded) | Seed/migration only |
| Credentials and holder keys | Holder's wallet | Holder |
| Contract calls | Platform app (`registerIssuer`, `setIssuerActive`, `setIssuerController`, admin-side `markKeyCompromised`); issuer app (`addKey`, `retireKey`, `markKeyCompromised`, `setStatusAnchor`) | — |
| Database schemas | `pp_issuer` → `issuer` only; `pp_platform` → `platform` only; `pp_migrator` → both, migrations and seed only | — |

## 11.5 Known limitations (copy to `docs/KNOWN-LIMITATIONS.md`)

Not hardware-backed; not XSS-proof while unlocked; no wallet recovery; offline passphrase guessing possible with stolen storage; always-visible members make presentations linkable; no admin two-factor login; no password change or reset; platform admin key not recoverable; DigiLocker, Aadhaar, OCR and attestation levels not built; age facts are fixed at issuance (a person who turns 18 later needs a new credential); a photocopy of a paper certificate checks as issued and whoever claims it first gets the credential; verifiers cannot send requests to a person (by design); adding an issuer origin requires a platform redeploy (CSP `connect-src`); the request protocol is not OpenID4VP (§2.3.1); demo data only; P2 features listed in §1 may be absent; any entry in `docs/DEVIATIONS.md`.

---

# 12. Test specification

## 12.1 Layers

| Layer | Tool | Location | Command |
|---|---|---|---|
| Core unit | vitest | `packages/core/test` | `pnpm --filter @proofpass/core test` |
| Contract | Hardhat 3 (`node:test` + viem) | `packages/contracts/test` | `pnpm --filter @proofpass/contracts test` |
| API integration | vitest against local Postgres and a local Hardhat node | `apps/*/test/integration` (create these folders in Phase 4/5) | `pnpm --filter @proofpass/issuer test:int`, `pnpm --filter @proofpass/platform test:int` |
| E2E | Playwright (Chromium, WebKit, mobile viewport `iPhone 13` and `Pixel 7`) | `apps/platform/e2e` | `pnpm --filter @proofpass/platform e2e` |

Integration tests run both apps against `docker compose` Postgres and `npx hardhat node` (local chain, contract deployed by a setup script, `ALLOW_INSECURE_LOCALHOST=true`).

## 12.2 Test catalogue (every row MUST exist as a named test)

**Core (`packages/core`)**

| ID | Test |
|---|---|
| TC-01 | base64url round-trip incl. empty and binary data |
| TC-02 | `thumbprint` equals RFC 7638 example value for the RFC's sample key |
| TC-03 | Issued credential ends with `~`, has 6 (enrolment), 5 (result), 4 (degree), 7 (employment) or 6 (membership) disclosures, `_sd` length = disclosures + 2, sorted |
| TC-04 | Each disclosure digest present in `_sd` |
| TC-05 | Presentation with zero optional claims verifies VERIFIED |
| TC-06 | Every vector in `vectors.json` yields its expected outcome and code (§5.12) |
| TC-07 | Tampered disclosure value → `BAD_DISCLOSURE` |
| TC-08 | Disclosure added that is not in `_sd` → `BAD_DISCLOSURE` |
| TC-09 | Duplicate disclosure → `BAD_DISCLOSURE` |
| TC-10 | `alg: none`, `HS256`, `ES384` on issuer JWT → `BAD_ISSUER_HEADER` |
| TC-11 | `typ` other than `dc+sd-jwt`, including `vc+sd-jwt` → `BAD_ISSUER_HEADER`; issuer output always uses `SD_JWT_VC_TYP` |
| TC-12 | Header contains `jwk` → `BAD_ISSUER_HEADER` |
| TC-13 | KB-JWT signed by a different key → `BAD_HOLDER_PROOF` |
| TC-14 | Wrong `aud` / wrong `nonce` / stale `iat` → respective codes |
| TC-15 | `sd_hash` computed over different disclosures → `SD_HASH_MISMATCH` |
| TC-16 | Expired credential → `CREDENTIAL_EXPIRED` |
| TC-17 | Status bits get/set incl. byte 0 = `0x81` example; boundary idx 0 and 16383 |
| TC-18 | Status token round-trip: build, verify, inflate, read |
| TC-19 | Policy validation: disjointness, full classification, non-empty required; each seeded policy valid |
| TC-20 | Policy hash stable across key orders |
| TC-21 | PoP JWT verification: wrong aud, nonce, typ, alg, iat → rejects |
| TC-22 | Gate tests G-01 to G-08, or interoperability tests on the own-implementation path (§5.13) |
| TC-23 | Status list matches the pinned draft's examples (bit order, values, `typ`, claims), per S-PIN (§5.7.0) |
| TC-24 | Status token tampered (bad signature) → `BAD_STATUS_LIST`; expired `exp` → `STATUS_STALE`; `sub` ≠ requested uri → `BAD_STATUS_LIST`; decompressed length ≠ 4096 → `BAD_STATUS_LIST` |
| TC-25 | Passphrase policy accepts and rejects the documented cases; common-password list hit rejected |
| TC-26 | Claim validation for degree, employment and membership (regexes, ranges, required booleans `true`); `VCTS_BY_KIND` matches §9.23 |
| TC-27 | Multi-type policy validation (rule 3): every seeded policy valid; a policy whose required claim is missing from one listed `vct` is rejected; policy hash identical for any order of `vcts` |

**Contract**: C-01 to C-16 (§6.3).

**Issuer integration**

| ID | Test |
|---|---|
| TI-01 | Login wrong password → 401 same message as unknown email; 11th attempt → 429 |
| TI-02 | Create DIGITAL offer → preview → nonce → redeem → credential verifies with core; credential row `ISSUED` |
| TI-03 | Redeem twice → 409 |
| TI-04 | Wrong code 5 times → 423 and credential `LOCKED` |
| TI-05 | Expired offer → 410 |
| TI-06 | Proof with wrong nonce / aud → 400 `BAD_PROOF` |
| TI-07 | Revoke sets status bit 1, version +1, token verifies; suspend sets 2; reinstate sets 0; invalid transitions 409 |
| TI-08 | Anchoring enabled: status change writes anchor with increasing version; chain down → 502 and no DB change |
| TI-09 | Metadata lists ACTIVE and RETIRED keys, not COMPROMISED |
| TI-10 | Key rotation sequence; retire failure path returns `retirePending` |
| TI-11 | Paper offer: doc GET reveals no personal data; details with right code; claim → redeem; second claim 409 |
| TI-12 | Paper: 5 failed codes across details/claim → 423 |
| TI-13 | CORS: wallet endpoints allow only `PLATFORM_ORIGIN`; preflight returns exact headers |
| TI-14 | Certificate PDF: 401 on wrong code; PDF bytes start with `%PDF-` |
| TI-15 | Revoke, suspend, reinstate and demo reset each write one `issuer.audit_log` row with no claim values |
| TI-16 | Connected as `pp_issuer`: `CREATE TABLE` fails; `SELECT` on any `platform` table fails; `UPDATE` on `issuer.audit_log` fails |
| TI-17 | `ISSUER_KIND=EMPLOYER`: offer for student-enrolment or degree → 409 `VCT_NOT_ALLOWED`; employment offer for an inactive member → 409 `MEMBER_NOT_ACTIVE` |
| TI-18 | Age facts: issuance on the 18th birthday → `ageOver18: true`; one day before → `false`; 29 February birth date in a non-leap year; birth date never present in the credential or any API response |
| TI-19 | Inbox link: valid proof → 204 and one `wallet_links` row; wrong `aud`, stale `iat`, bad signature, unknown key, key of a `REVOKED` credential → 401 `BAD_PROOF`; sixth link removes the oldest |
| TI-20 | DIRECT: offer without link → 409 `WALLET_NOT_LINKED`; with link → `GET /inbox` lists it; preview, nonce, redeem with `x-mailbox-secret` → credential; another member's secret → 401 and counts toward the lock; `x-offer-code` on a DIRECT offer → 401 |
| TI-21 | Offer lifetimes: DIGITAL `expires_at` = now + 7 days, DIRECT + 30 days, PAPER + 180 days (±1 min) |
| TI-22 | CORS: `/api/v1/inbox` and `/api/v1/inbox/link` allow only `PLATFORM_ORIGIN` and the `x-mailbox-secret` header |

**Platform integration**

| ID | Test |
|---|---|
| TP-01 | Admin preview + register issuer writes chain and DB; chain failure leaves no row |
| TP-02 | Verifier signup → HTTP domain check (local test server) → admin approve → ACTIVE |
| TP-03 | Create request with forbidden optional claim → 400 `POLICY_VIOLATION` |
| TP-04 | Full verify: VERIFIED with only requested claims stored |
| TP-05 | Replay same presentation → `REQUEST_ALREADY_USED` |
| TP-06 | Presentation for request A sent to request B → `NONCE_MISMATCH` |
| TP-07 | Revoked credential → `CREDENTIAL_REVOKED`; suspended → `CREDENTIAL_SUSPENDED` |
| TP-08 | Issuer suspended onchain → `ISSUER_INACTIVE_ONCHAIN` |
| TP-09 | Credential signed by an unregistered key → `SIGNING_KEY_NOT_AUTHORISED` |
| TP-10 | RETIRED key: credential with `iat` before retirement verifies; after → rejected |
| TP-11 | Issuer origin unreachable → `UNABLE_TO_VERIFY`, `retryAllowed: true`, request still `PENDING`, attempts unchanged |
| TP-12 | `iss` pointing to an unregistered origin → `ISSUER_NOT_REGISTERED` with zero outbound requests (assert via fetch spy) |
| TP-13 | safeFetch blocks private IPs, redirects, oversize, wrong content type |
| TP-14 | 20 concurrent valid submissions of the same presentation → exactly one VERIFIED |
| TP-15 | Required claim withheld → INCOMPLETE; decline → `HOLDER_DECLINED` |
| TP-16 | Unrequested optional claim disclosed → `UNREQUESTED_DISCLOSURE` |
| TP-17 | Another verifier polling or cancelling → 403 |
| TP-18 | Request GET after expiry → 410; housekeeping nulls nonce |
| TP-19 | Body > 64 KB → 413; presentation > 32,768 chars → `PRESENTATION_TOO_LARGE` |
| TP-20 | No table in schema `platform` contains holder thumbprints or credentials (schema assertion test) |
| TP-21 | Log output during TP-04 contains no nonce, presentation or credential substrings |
| TP-22 | Anchor mismatch (F-22) → `UNABLE_TO_VERIFY` / `STATUS_ANCHOR_MISMATCH` |
| TP-23 | Status endpoint down during step 19 → `UNABLE_TO_VERIFY`, request back to `PENDING`, `last_error_code` set; after the endpoint recovers, resubmission → VERIFIED |
| TP-24 | While one submission holds the lock, a second → 409 `REQUEST_BUSY` |
| TP-25 | A `VERIFYING` row with an expired lock is acquirable again; the housekeeping route releases it |
| TP-26 | `rate_limits.key` never contains an IPv4 or IPv6 literal |
| TP-27 | Connected as `pp_platform`: `CREATE TABLE` fails; `SELECT` on any `issuer` table fails; `UPDATE` on `platform.audit_log` fails |
| TP-28 | Register issuer, approve verifier, suspend verifier each write one `platform.audit_log` row |
| TP-29 | Demo reset returns 404 when `DEMO_MODE=false`; with `DEMO_MODE=true` requires ADMIN session and the confirm body; 4th call within an hour → 429 |
| TP-30 | Login creates a new session token each time; a session idle for 31 minutes → 401; 11 failed logins for one account → 429 for that account |
| TP-31 | A presentation that fails at steps 1–17 (for example a bad signature) leaves the request `PENDING` with `attempts` unchanged |
| TP-32 | Three acquisitions ending in UNABLE_TO_VERIFY, then a fourth submission → 409 `REQUEST_ATTEMPTS_EXHAUSTED` |
| TP-33 | Verifier history returns only the caller's requests, claim names without values, newest first, cursor pagination |
| TP-34 | API keys: created key returned once and stored hashed; Bearer create, poll and cancel work; revoked key → 401; suspended verifier → 403; Bearer + cookie → 400; Bearer on `/verifier/history` → 401; logs contain no key; 21 failed keys in a minute → 429 |
| TP-35 | `age-over-18` request: VERIFIED with an employment credential and with an enrolment credential (only `ageOver18` disclosed and stored); degree credential → `WRONG_CREDENTIAL_TYPE`; disclosing `employerName` → `UNREQUESTED_DISCLOSURE` |
| TP-36 | Register issuer with `kind`; `/issuers/resolve` returns it; invalid kind → 400 |

**E2E (Playwright)**

| ID | Test |
|---|---|
| TE-01 | Create wallet, lock, unlock, wrong passphrase message |
| TE-02 | College issues a digital offer (invite link); the holder adds the credential via the link |
| TE-03 | Verifier creates `student-discount` request; the holder approves with optional off; verifier sees VERIFIED and "Institution name: Not shared" |
| TE-04 | Replay button path: second submission rejected (via API call in test) |
| TE-05 | Issuer revokes; new request → REJECTED revoked |
| TE-06 | Holder declines → verifier sees INCOMPLETE; wallet receipt "Declined" |
| TE-07 | Link from a foreign origin pasted in wallet → error card, no navigation |
| TE-08 | Tampered request (policy hash mismatch injected via route interception) → red card, no Approve button |
| TE-09 | Paper: issuer creates PAPER offer, PDF downloads; check page shows no personal data before code; wallet claims with code |
| TE-10 | Semester result: `exam-pass-check` verified with `result` only |
| TE-11 | Offline: service worker serves `/offline` on navigation with network disabled; `/api` requests are not served from cache |
| TE-12 | Activity shows receipts for TE-03, TE-05, TE-06 without claim values |
| TE-13 | Vault ciphertext modified in IndexedDB → unlock fails with the wrong-passphrase message; nothing is decrypted |
| TE-14 | Calling the presentation flow while locked → `VAULT_LOCKED`, no network request is sent |
| TE-15 | IndexedDB deleted → wallet routes to setup; old credentials are gone (documented behaviour) |
| TE-16 | With the enforcing CSP, the test-only route `/qa-csp` (which renders an inline `<script>` without the nonce) does not execute it and a CSP violation is reported |
| TE-17 | First-time flow: opening an offer link with no wallet shows the institution card on setup, then returns to the offer and adds the credential |
| TE-18 | Direct issuance: after TE-02 the wallet is linked; the issuer uses "Issue & send"; the Inbox shows the offer with a badge; "Add to my wallet" adds it; the issuer page shows "Added to wallet" |
| TE-19 | Photo upload: a PNG fixture containing the QR of a `/d/<docId>` URL routes to `/wallet/paper`; a PNG without a QR shows the `NO_QR_IN_IMAGE` message; no network request carries the image |
| TE-20 | Partner site: Demo Cinema creates an `age-over-18` request with its API key; the wallet approves using the employment credential; the partner page shows "Age verified. Booking unlocked."; the stored disclosed claims are only `ageOver18` |
| TE-21 | Inbox requests: opening a request and leaving it shows it under "Requests you opened" with "Review"; after approval it disappears and a History receipt exists |

## 12.3 Traceability matrix (maintain as `docs/TRACEABILITY.md`)

Claude Code MUST keep this table current, adding a **Status** column (`not started`, `in progress`, `done`, `deferred`) and a **Limitation** column. A feature is `done` only when every listed test passes; a screen without its backend logic and tests is `in progress`.

| Feature | Spec | Main files | Endpoints | Tests |
|---|---|---|---|---|
| F-01 | §9.1 | `platform/src/server/issuers.ts`, `verifiers.ts`, `app/admin/*` | §8.2.3 | TP-01, TP-28, C-01, C-02 |
| F-02 | §9.2 | `issuer/scripts/generate-key.ts`, `issuer/src/server/keys.ts` | §8.1.6 | TI-09, TC-02 |
| F-03 | §9.3 | `issuer/src/server/offers.ts`, `issue.ts`, `core/src/sdjwt/issue.ts`, `core/src/proof/pop.ts` | §8.1.2, §8.1.4 | TI-02 to TI-06, TC-03, TC-04, TC-21 |
| F-04 | §9.4 | `platform/src/lib/wallet/vault.ts`, `store.ts` | — | TE-01, TE-13, TE-14, TE-15, TC-25 |
| F-05 | §9.5 | `platform/src/lib/wallet/offers.ts`, `app/wallet/offer` | §8.1.4, §8.2.2 | TE-02, TE-17 |
| F-06 | §9.6 | `app/wallet/page.tsx`, `app/wallet/credentials/[id]` | — | TE-02 |
| F-07 | §9.7 | `platform/src/server/verifiers.ts`, `app/verify/signup`, `app/verify/domain` | §8.2.4 | TP-02 |
| F-08 | §9.8 | `core/src/policy/*`, `platform/src/server/policies.ts`, `PolicyPicker` | §8.2.4 | TC-19, TC-20, TP-03, TE-08 |
| F-09 | §9.9 | `platform/src/server/requests.ts`, `app/verify/page.tsx`, `app/verify/requests/[id]` | §8.2.4 | TE-03, TP-17, TP-18 |
| F-10 | §9.10 | `platform/src/lib/wallet/present.ts`, `app/wallet/r/[requestId]` | §8.2.5 | TE-03, TE-06 |
| F-11 | §9.11 | `platform/src/server/verify-presentation.ts`, `core/src/sdjwt/verify.ts`, `ResultPanel` | §8.2.4, §8.2.5 | TC-05 to TC-16, TP-04 to TP-16, TP-19, TP-23 to TP-25, TP-31, TP-32, TE-04 |
| F-12 | §9.12 | `issuer/src/server/status-lists.ts`, `core/src/status/*` | §8.1.2, §8.1.6 | TC-17, TC-18, TC-23, TC-24, TI-07, TP-07, TE-05 |
| F-13 | §9.13 | `platform/src/lib/wallet/links.ts`, `VerifierBadge` | §8.2.2 | TE-07 |
| F-14 | §9.14 | `platform/src/lib/wallet/receipts.ts`, `inbox.ts`, `app/wallet/activity` | — | TE-12, TE-21 |
| F-15 | §9.15 | `app/verify/history`, `HistoryTable` | §8.2.4 | TP-33 |
| F-16 | §9.16 | `issuer/src/server/docs.ts`, `pdf.ts`, `issuer/src/app/d/[docId]`, `app/wallet/paper`, `Scanner` | §8.1.5 | TI-11, TI-12, TI-14, TE-09, TE-19 |
| F-17 | §9.17 | `ResultPanel` | §8.2.4 | TE-03 |
| F-18 | §9.18 | `app/manifest.ts`, `public/sw.js`, `InstallGuide` | — | TE-11 |
| F-19 | §9.19 | `issuer/src/server/keys.ts`, `issuer/src/app/keys` | §8.1.3 | TI-10, TP-10, C-05 to C-08, C-14 |
| F-20 | §9.20 | `*/src/db/seed.ts`, `*/src/server/demo.ts` | §8.1.7, §8.2.3 | TI-15, TP-29 |
| F-21 | §9.21 | `core/src/vct.ts`, `issuer/src/server/offers.ts` | §8.1.2 | TE-10 |
| F-22 | §9.22 | `issuer/src/server/status-lists.ts`, `packages/chain/src/registry-write.ts` | — | TI-08, TP-22, C-09 |
| F-23 | §9.23 | `core/src/vct.ts`, `core/src/policy/seeds.ts`, `issuer/src/server/kinds.ts`, `members.ts`, seeds | §8.1.2, §8.2.2, §8.2.3 | TC-03, TC-26, TC-27, TI-17, TI-18, TP-35, TP-36 |
| F-24 | §9.24 | `issuer/src/server/inbox.ts`, `offers.ts`, `platform/src/lib/wallet/inbox.ts`, `app/wallet/activity`, issuer `app/issue` | §8.1.4, §8.1.8 | TI-19 to TI-22, TE-18 |
| F-25 | §9.25 | `platform/src/server/api-keys.ts`, `app/verify/api-keys`, `apps/partner/*` | §8.2.4 | TP-34, TE-20 |
| Security S-01 to S-21 | §11.1 | as listed per item | — | `docs/SECURITY-CHECKS.md` maps each S-ID to its tests |

---

# 13. Build plan for Claude Code

Each phase lists owner, goals, files, environment variables and exit checks. A phase is complete only when every exit check passes. Commit after each phase with message `phase-N: <summary>` and update `docs/TRACEABILITY.md`.

## 13.1 Team split and integration gates

| Owner | Phases | Folders owned (nobody else edits them without telling the owner) |
|---|---|---|
| **Dev A** (frontend lead) | 2, 3 (issuer side), 4, 6, 7a UI | `packages/contracts`, `packages/chain`, `apps/issuer`, `apps/partner` (v4.2), and in `apps/platform`: `src/app` (pages only, not `src/app/api`), `src/components`, `src/lib` |
| **Dev B** (backend lead) | 0, 0b, schemas (+ v4.2 delta), 1, 3 (platform side), 5, 7a backend | root config (including `scripts/db-init-issuers.sql`, `docker-compose.yml`, `.env*.example`), `packages/core`, and in `apps/platform`: `src/server`, `src/db`, `src/app/api`, `src/proxy.ts`, `src/env.ts` |
| Both | 8, 9 | — |

Git: private GitHub repo created by Dev B; branch protection on `main` (pull request + 1 approval); branches `dev-frontend` (Dev A) and `dev-backend` (Dev B); merges into `main` at 14:00 and 21:00 IST daily after `pnpm typecheck && pnpm lint && pnpm test` pass.

| Gate | When | Condition | Unblocks |
|---|---|---|---|
| IG-1 | 20 Dec, ~2 h after start | Phase 0 pushed and tagged `phase-0-done`; fresh clone installs and passes exit checks | Dev A moves scratch work into the repo |
| IG-2 | 20 Dec evening | `packages/core/src/vct.ts` and `src/api/*` (all Zod schemas of §8, `errors.ts`, `outcome.ts`) merged, tagged `schemas-done` | Frontend mock mode on real types; backend route handlers |
| IG-2b (v4.2) | 22 Dec 12:00 | v4.2 schema delta (§13.3 B-1) merged, tagged `schemas-v42` | Issuer and platform backends on v4.2 types; frontend mocks for inbox, kinds and API keys |
| IG-3 | 21 Dec evening | Phase 1 merged (gate decided, core tests green) | Issuer backend (Phase 4), platform verification (Phase 5) |
| IG-4 | 23 Dec 14:00 | Phases 4 and 5 merged; `scripts/smoke.ts --local` prints VERIFIED and REQUEST_ALREADY_USED | Frontend switches mocks off |
| IG-5 | 24 Dec 12:00 | MCD E2E tests TE-02 to TE-05 pass | Phase 7a P1 features in the order of §13.2 |

If IG-1 is not met within 2 hours, Dev A performs Phase 0 and Dev B writes the schemas.

## 13.2 Schedule (revised for v4.2 on 21 Dec)

| Date | Dev A | Dev B |
|---|---|---|
| 20–21 Dec (done or in progress) | Scratch frontend (Stage 0); Phase 2 contract | Phase 0, schemas, Phase 1 |
| 21 Dec evening | Read v4.2; Phase 2 finish (deploy, verify) | Read v4.2; B-1 schema delta started |
| 22 Dec | Phase 3 issuer side with `members`, kinds, age facts; Phase 4 issuer backend (incl. A-2 DIRECT/inbox if time) | B-1 → IG-2b by 12:00; Phase 0b; Phase 3 platform side; Phase 5 (incl. B-2 policies `vcts`, B-3 kind) |
| 23 Dec | Finish Phase 4; Phase 6 integration after IG-4; second issuer deployment (Corp) locally | Finish Phase 5 → IG-4 by 14:00; B-4 API keys; integration tests |
| 24 Dec | IG-5 by 12:00; then P1 in this order: **(1)** F-23 Corp + Club deployments and age policies, **(2)** F-25 partner site, **(3)** F-16 paper + photo upload, **(4)** F-22 anchoring, **(5)** F-24 direct issuance + Inbox offers, **(6)** F-14 Inbox requests + History, **(7)** F-17, F-07. **Cut line 20:00 IST**: unfinished P1 items are hidden from the UI and listed in `docs/KNOWN-LIMITATIONS.md`. | Phase 7a backend for the same order (anchoring, API keys, DIRECT endpoints); Phase 8 |
| 25 Dec | Phase 9 with Dev B; code freeze 18:00 IST | Phase 9 |

Phase 7b (P2) starts only if Phase 8 has fully passed; otherwise P2 features are listed as not built in `docs/KNOWN-LIMITATIONS.md`.

## 13.3 v4.2 delta task list

Dev B:
- **B-1 Schema delta (→ IG-2b):** `vct.ts` (§5.2: three new types, claims, labels, `ISSUER_KINDS`, `VCTS_BY_KIND`, age claims on enrolment); `api/issuer.ts` (members instead of students, `channel` incl. `DIRECT`, inbox endpoints §8.1.8, `x-mailbox-secret`, `anchorTx`, `LEFT_ORGANISATION`); `api/platform.ts` (`kind` on issuers, `vcts` on policies and requests, API-key endpoints); `errors.ts` (new codes §8.3); `policy/seeds.ts` (nine policies, §9.8). Update `api.schemas.test.ts` and TC-03; add TC-26, TC-27.
- **B-0b (Phase 0b, ≤ 1 h):** `scripts/db-init-issuers.sql` (§7), mount it in `docker-compose.yml` as `02-issuers.sql`, `.env.corp.example`, `.env.club.example`, `apps/partner` skeleton created with the framework generator and trimmed to §3, `pnpm-workspace.yaml` already covers `apps/*`.
- **B-2 Policies with `vcts`** in DB, `server/policies.ts`, request creation, verification step 11 (§5.6), wallet-facing request JSON.
- **B-3 Issuer kind** on `platform.issuers`, admin register and resolve; `ISSUER_ORIGINS` in `env.ts` and the CSP builder (§4.3).
- **B-4 API keys** (`server/api-keys.ts`, Bearer auth, endpoints, audit, rate limit; §8.2.4); seed Demo Cinema verifier and key (§9.20).

Dev A:
- **A-1 Issuer `members` and kinds** (§7.1, §9.23): schema, `kinds.ts`, `members.ts` (claims, age facts), seed per kind, `/members` endpoint, offer lifetimes (D-22).
- **A-2 Direct issuance** (§9.24, §8.1.4, §8.1.8): `wallet_links`, inbox endpoints, DIRECT authorisation; issuer `/issue` result screens (§9.3).
- **A-3 Wallet:** vault v2, `inbox.ts`, Activity Inbox/History, scanner photo mode, "Prove it with" chooser, wording changes.
- **A-4 Partner app** (§9.25) and `/verify/api-keys` page.
- **A-5 Deployments** of Corp, Club and partner (§15).

## Phase 0 — Repository bootstrap (Dev B, 20 Dec, ≤ 2 h)

**Files**: root `package.json`, `pnpm-workspace.yaml` (`packages/*`, `apps/*`), `tsconfig.base.json` (`strict: true`, `noUncheckedIndexedAccess: true`, `target: ES2022`, `module: ESNext`, `moduleResolution: Bundler`), `eslint.config.mjs`, `.prettierrc.json`, `.gitignore` (node_modules, .next, .env*, !.env.example, artifacts, cache, coverage), `.env.example` (all variables of §14, empty values), `docker-compose.yml`, `scripts/db-init.sql`, `CLAUDE.md` (Appendix A), `docs/SPEC.md` (this file), `docs/VERSIONS.md`, `docs/DEVIATIONS.md`, `docs/TRACEABILITY.md` (§12.3 with Status column), the two Next.js apps created with the framework's own app generator (TypeScript, App Router, `src/` directory, Tailwind) and then trimmed to §3, empty package skeletons with `.gitkeep` in every empty folder.

`docker-compose.yml`:

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: proofpass
    ports: ["5432:5432"]
    volumes: ["./scripts/db-init.sql:/docker-entrypoint-initdb.d/01-init.sql:ro"]
```

`scripts/db-init.sql`: create extension `pgcrypto`; create roles `pp_migrator` (password `pp_migrator_dev`), `pp_issuer` (`pp_issuer_dev`), `pp_platform` (`pp_platform_dev`), all `LOGIN`; create schemas `issuer` and `platform` owned by `pp_migrator`; `GRANT USAGE ON SCHEMA issuer TO pp_issuer`; `GRANT USAGE ON SCHEMA platform TO pp_platform`; `ALTER DEFAULT PRIVILEGES FOR ROLE pp_migrator IN SCHEMA issuer GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pp_issuer` and the same for `platform`/`pp_platform`; `REVOKE ALL ON SCHEMA public FROM PUBLIC`. The audit-log `REVOKE UPDATE, DELETE` statements run in the migrations that create those tables.

Root scripts: `"typecheck": "pnpm -r typecheck"`, `"lint": "pnpm -r lint"`, `"test": "pnpm -r test"`, `"dev": "pnpm -r --parallel dev"`.

**Exit checks**
- `node -v` ≥ 22.13; `pnpm -v` major 10.
- Version policy and compatibility check of §2.4.1 done; `docs/VERSIONS.md` lists every exact version and the pinned Token Status List draft revision.
- From a fresh clone: `pnpm install --frozen-lockfile` succeeds.
- `docker compose up -d && docker compose exec db psql -U postgres -d proofpass -c "\dn"` lists `issuer` and `platform` owned by `pp_migrator`.
- `pnpm typecheck && pnpm lint` pass. Tag `phase-0-done`.

**Phase 0b (v4.2, Dev B, 22 Dec, ≤ 1 h):** task B-0b of §13.3. Exit: `docker compose down -v && docker compose up -d` creates `proofpass`, `proofpass_corp`, `proofpass_club`; `psql -d proofpass_corp -c "\dn"` lists `issuer` owned by `pp_migrator`; `pnpm --filter @proofpass/partner build` passes.

## Schemas (Dev B, 20 Dec, ≤ 3 h) → IG-2

**Files**: `packages/core/src/vct.ts` (§5.2, including `SD_JWT_VC_TYP`), `packages/core/src/api/issuer.ts`, `platform.ts` (one request and one response schema per endpoint in §8, exported with `z.infer` types), `errors.ts` (§8.3), `outcome.ts` (§8.3 codes + messages table as data).

**Exit checks**: `pnpm --filter @proofpass/core typecheck`; a test `api.schemas.test.ts` parses one valid example per schema (taken from §8) and rejects one invalid example per schema. Tag `schemas-done`. The v4.2 delta (B-1) has the same exit checks and is tagged `schemas-v42`.

## Phase 1 — Core package (Dev B, 20–21 Dec)

**Order**: gate tests G-01 to G-08 (decide library or own implementation, record in DEVIATIONS) → encoding → hash → keys → sdjwt (disclosure, issue, parse, present, verify with injected deps) → S-PIN (§5.7.0) → status → policy → proof → chain/ids → vectors → interop (own-implementation path only).

**Files**: everything under `packages/core/src` and `packages/core/test` (§3), `scripts/gen-vectors.ts`, `docs/CREDENTIAL-PROFILE.md` (§5.2–5.3 with one decoded example).

**Exit checks**
- `pnpm --filter @proofpass/core test` → TC-01 to TC-27 pass.
- `pnpm --filter @proofpass/core build` produces ESM with types.
- `docs/DEVIATIONS.md` records the gate decision and the S-PIN result.

## Phase 2 — Smart contract (Dev A, 21 Dec)

**Files**: `packages/contracts/*` (§6), `packages/chain/*`.

**Env**: `DEPLOYER_PRIVATE_KEY`, `PLATFORM_ADMIN_ADDRESS`, `RPC_URL_PRIMARY`, `RPC_URL_SECONDARY`, `ETHERSCAN_API_KEY`.

**Exit checks**
- `pnpm --filter @proofpass/contracts test` → C-01 to C-16 pass.
- `pnpm --filter @proofpass/contracts deploy:baseSepolia` succeeds; `deployments.json` written.
- `pnpm --filter @proofpass/contracts verify:baseSepolia` succeeds; `verifiedUrl` shows the source.
- `pnpm --filter @proofpass/contracts export-abi` updates `packages/core/src/chain/abi.ts`; `pnpm typecheck` passes.
- `pnpm --filter @proofpass/chain exec tsx scripts/read-check.ts` prints `exists: false` for the zero issuer ID read through `getIssuer` (a view call, which does not revert).

## Phase 3 — Databases, auth, shared server utilities (Dev A issuer side, Dev B platform side, 22 Dec)

**Files**: each app's `src/env.ts`, `db/schema.ts` (v4.2 DDL of §7), `drizzle.config.ts` (uses `DATABASE_URL_MIGRATOR`), migrations, `db/seed.ts` (v4.2 seeds of §9.20, per `ISSUER_KIND`), `server/http.ts`, `server/log.ts`, `server/auth.ts`, `server/audit.ts`, `server/rate-limit.ts`, `server/csp.ts`, `proxy.ts` (report-only CSP), auth routes; platform `server/safe-fetch.ts`; `packages/core/src/api/common-passwords.ts`.

**Env**: `DATABASE_URL_MIGRATOR`, `DATABASE_URL_ISSUER`, `DATABASE_URL_PLATFORM`, `RATE_LIMIT_SECRET`, seed passwords, `SESSION_COOKIE_SECURE`.

**Exit checks**
- `db:migrate` and `db:seed` for each app succeed twice in a row (idempotent); for the issuer also against `proofpass_corp` with `.env.corp` and `proofpass_club` with `.env.club`.
- TI-01, TI-16, TP-13, TP-26, TP-27, TP-30 and the logger redaction unit test pass.
- The Vercel client-IP header check of §4.5 is recorded in `docs/DEVIATIONS.md`.

## Phase 4 — Issuer backend (Dev A, 22–23 Dec)

**Files**: issuer `server/keys.ts`, `kinds.ts`, `members.ts`, `offers.ts`, `issue.ts`, `inbox.ts`, `status-lists.ts`, `docs.ts`, `pdf.ts`, `demo.ts`, `scripts/generate-key.ts`, all issuer routes in §8.1, `.well-known` and `status` routes, housekeeping.

**Env**: `ISSUER_ORIGIN`, `PLATFORM_ORIGIN`, `ISSUER_KIND`, `ISSUER_DISPLAY_NAME`, `ISSUER_KEY_ENCRYPTION_KEY`, `ISSUER_CONTROLLER_PRIVATE_KEY`, `REGISTRY_ADDRESS`, `CHAIN_ID`, `RPC_URL_*`, `STATUS_ANCHOR_REQUIRED=false`, `CRON_SECRET`, `DEMO_MODE`.

**Exit checks**
- `pnpm --filter @proofpass/issuer key:generate` prints kid and bytes32.
- `curl -s localhost:3001/.well-known/jwt-vc-issuer | jq .jwks.keys[0].kid` equals that kid.
- `curl -sI localhost:3001/status/<id>` → `content-type: application/statuslist+jwt`.
- TI-02 to TI-07, TI-09, TI-13, TI-15, TI-17, TI-18, TI-21 pass (TI-08, TI-11, TI-12, TI-14, TI-19, TI-20, TI-22 belong to P1 features and run in Phase 7a).

## Phase 5 — Platform backend (Dev B, 22–23 Dec) → IG-4

**Files**: platform `server/issuers.ts`, `verifiers.ts`, `policies.ts`, `requests.ts`, `verify-presentation.ts`, `api-keys.ts`, `demo.ts`, all routes in §8.2, `packages/chain` wiring, `scripts/register-demo-issuer.ts`, `scripts/mark-key-compromised.ts`, `scripts/set-issuer-controller.ts`, root `scripts/smoke.ts`.

**Env**: `PLATFORM_ORIGIN`, `ISSUER_ORIGINS`, `PLATFORM_ADMIN_PRIVATE_KEY`, `REGISTRY_ADDRESS`, `CHAIN_ID`, `RPC_URL_*`, `CHAIN_CACHE_SECONDS=30`, `STATUS_CACHE_SECONDS=0`, `ALLOW_INSECURE_LOCALHOST=true` (dev only).

**Exit checks**
- `pnpm --filter @proofpass/platform exec tsx scripts/register-demo-issuer.ts` registers the local issuer and prints the tx.
- TP-01 to TP-21, TP-23 to TP-32, TP-35 and TP-36 pass (TP-02 may be deferred with F-07; TP-22 and TP-34 belong to Phase 7a; TP-33 to Phase 7b).
- `pnpm exec tsx scripts/smoke.ts --local` performs issue → present → verify over HTTP only and prints `VERIFIED`, then replays and prints `REQUEST_ALREADY_USED`.

## Phase 6 — Frontends (Dev A: mock mode from IG-2; integration after IG-4)

**Order**: shared UI → wallet setup/unlock/home → offer receive (with first-time flow) → scan + links → consent + presentation → verifier new request + request page + result → admin pages → college dashboard, issue, credential detail → activity.

**Files**: all `app/**/page.tsx` and components in §3, `lib/wallet/*`, `lib/api-client.ts`, `lib/mocks/*`.

**Exit checks**
- `NEXT_PUBLIC_API_MOCK=true pnpm dev`: every route renders without console errors.
- With mocks off against local backends: TE-01 to TE-08, TE-12 to TE-15 and TE-17 pass. TE-02 to TE-05 together are the MCD → IG-5.
- Lighthouse accessibility score ≥ 90 for `/wallet`, `/wallet/r/[id]`, `/verify/requests/[id]` (`pnpm --filter @proofpass/platform lh`).

## Phase 7a — P1 features and hardening (both, 24 Dec)

**Scope**, in the order of §13.2: F-23 (Corp and Club issuers, age policies), F-25 (API keys, partner site), F-16 (paper + photo upload), F-22 (anchoring), F-24 (direct issuance + Inbox offers), F-14 (Inbox requests + History), F-17 assurance label, F-07 verifier signup if time remains, enforcing CSP (D-15).

**Exit checks**
- For each P1 feature built: its tests in §12.3 pass (TE-12, TE-18 to TE-21, TE-09, TI-08, TI-11, TI-12, TI-14, TI-19, TI-20, TI-22, TP-22, TP-34). TE-16 passes. TP-02 passes if F-07 was built.
- Real-device check over HTTPS on one Android phone (Chrome) and one iPhone (Safari): scan a QR from a laptop screen, approve a request, see the receipt; upload a photo of a printed certificate. Record results in `docs/TRACEABILITY.md`.

## Phase 7b — P2 stretch (only after Phase 8 passes)

**Scope, in this order**: F-15 verifier history, F-21 semester result, F-18 PWA, F-19 key rotation. Each feature is merged only with its tests from §12.3 passing (TP-33, TE-10, TE-11, TI-10, TP-10).

## Phase 8 — Full verification (both, 24 Dec)

- `pnpm typecheck && pnpm lint && pnpm test`.
- `pnpm --filter @proofpass/issuer test:int && pnpm --filter @proofpass/platform test:int`.
- `pnpm --filter @proofpass/platform e2e` (Chromium + WebKit).
- `pnpm audit --prod` shows no high or critical advisories without a recorded justification in `docs/DEVIATIONS.md`.
- `git grep -nE "(PRIVATE_KEY|ENCRYPTION_KEY|RATE_LIMIT_SECRET|CRON_SECRET)=\S" -- ':!*.example'` returns nothing.
- Every S-xx in §11.1 has at least one passing test in `docs/SECURITY-CHECKS.md`; `docs/TRACEABILITY.md` shows every P0 and P1 feature `done` or explains why not.
- `docs/THREAT-MODEL.md`, `PRIVACY.md`, `STATE-MACHINES.md`, `KNOWN-LIMITATIONS.md` exist and match §11 and §7.4.

## Phase 9 — Deploy and freeze (both, 25 Dec)

Steps in §15. **Exit checks**: `pnpm exec tsx scripts/smoke.ts --platform $PLATFORM_ORIGIN --issuer $ISSUER_ORIGIN` prints `VERIFIED`, `REQUEST_ALREADY_USED`, `CREDENTIAL_REVOKED` against production; each deployed issuer's metadata URL returns its key; the partner site completes one age check; contract verified link opens; enforcing CSP header present (`curl -sI $PLATFORM_ORIGIN/wallet | grep -i content-security-policy`); code freeze at 18:00 IST; tag `v1.0.0`.

---

# 14. Environment variables

Validated at startup with Zod in each app's `src/env.ts`; missing or invalid → the app refuses to start.

| Variable | App | Example / format | Notes |
|---|---|---|---|
| `NODE_ENV` | both | `development` / `production` | |
| `PLATFORM_ORIGIN` | both | `https://proofpass-platform.vercel.app` | no trailing slash |
| `ISSUER_ORIGIN` | issuer (each deployment); platform (scripts and tests) | `https://proofpass-college-demo.vercel.app` | no trailing slash; the deployment's own origin |
| `ISSUER_ORIGINS` (v4.2) | platform | `https://proofpass-college-demo.vercel.app https://proofpass-corp-demo.vercel.app https://proofpass-club-demo.vercel.app` | space-separated; CSP `connect-src` (§4.3) |
| `ISSUER_KIND` (v4.2) | issuer | `COLLEGE` / `EMPLOYER` / `COMMUNITY` | D-19 |
| `NEXT_PUBLIC_E2E_HOOKS` (v4.2) | platform | `false` | `true` only for E2E production builds; refused when `VERCEL_ENV` is set (§4.3 rule 7) |
| `NEXT_PUBLIC_PLATFORM_ORIGIN` | platform | same as `PLATFORM_ORIGIN` | used by wallet link rules |
| `NEXT_PUBLIC_API_MOCK` | both | `false` | MUST be false in production |
| `DATABASE_URL_MIGRATOR` | both (migrate and seed commands only) | `postgres://pp_migrator:...@host/proofpass?sslmode=require` | never set in the Vercel runtime environment |
| `DATABASE_URL_ISSUER` | issuer | `postgres://pp_issuer:...@host/proofpass?sslmode=require` | runtime |
| `DATABASE_URL_PLATFORM` | platform | `postgres://pp_platform:...@host/proofpass?sslmode=require` | |
| `SESSION_COOKIE_SECURE` | both | `true` | `false` only for http localhost |
| `CRON_SECRET` | both | 32+ random chars | Vercel Cron header |
| `RATE_LIMIT_SECRET` | both | base64 of 32 random bytes | HMAC key for IP subjects (D-16) |
| `DEMO_MODE` | both | `true` / `false` | enables guarded reset endpoints; `false` after the event |
| `ISSUER_DISPLAY_NAME` | issuer | `Demo College of Engineering` / `Demo Corp Technologies` / `Demo Builders Club` | appears in `institutionName`, `employerName` or `communityName` |
| `ISSUER_KEY_ENCRYPTION_KEY` | issuer | base64 of 32 random bytes | AES-256-GCM key for signing keys |
| `ISSUER_CONTROLLER_PRIVATE_KEY` | issuer | `0x` + 64 hex | testnet only |
| `PLATFORM_ADMIN_PRIVATE_KEY` | platform | `0x` + 64 hex | testnet only; its address = `PLATFORM_ADMIN_ADDRESS` |
| `PLATFORM_ADMIN_ADDRESS` | contracts | `0x` + 40 hex | constructor arg |
| `DEPLOYER_PRIVATE_KEY` | contracts | `0x` + 64 hex | testnet only |
| `ETHERSCAN_API_KEY` | contracts | string | Etherscan v2 multichain key |
| `REGISTRY_ADDRESS` | both | `0x` + 40 hex | from `deployments.json` |
| `CHAIN_ID` | both | `84532` (`31337` in integration tests) | for 84532, asserted equal to `deployments.json` |
| `RPC_URL_PRIMARY` | both, contracts | provider HTTPS URL | |
| `RPC_URL_SECONDARY` | both | `https://sepolia.base.org` | |
| `CHAIN_CACHE_SECONDS` | platform | `30` | |
| `STATUS_CACHE_SECONDS` | platform | `0` for demo, `300` max | |
| `STATUS_ANCHOR_REQUIRED` | both | `false` (default); `true` only if F-22 is built and its tests pass | F-22 |
| `ALLOW_INSECURE_LOCALHOST` | platform | `false` | `true` only in local dev and tests |
| `SEED_ISSUER_ADMIN_PASSWORD` | issuer | 12+ chars | |
| `SEED_PLATFORM_ADMIN_PASSWORD` | platform | 12+ chars | |
| `SEED_VERIFIER_PASSWORD` | platform | 12+ chars | |
| `SEED_PARTNER_DOMAIN` (v4.2) | platform | `democinema-proofpass.vercel.app` | Demo Cinema verifier domain = partner host |
| `SEED_PARTNER_API_KEY` (v4.2) | platform (seed only) | `pp_sk_` + 43 chars | seed stores only its hash |
| `PLATFORM_ORIGIN` | partner | as platform | |
| `PARTNER_API_KEY` (v4.2) | partner (server only) | same value as `SEED_PARTNER_API_KEY` | never `NEXT_PUBLIC_` |
| `PARTNER_POLICY_ID` (v4.2) | partner | `age-over-18` | |
| `PARTNER_DOMAIN_TOKEN` (v4.2) | partner (optional) | the verifier's domain token | only if the F-07 HTTP check is shown |

---

# 15. Deployment

1. **Neon**: create project, databases `proofpass`, `proofpass_corp`, `proofpass_club`; run `scripts/db-init.sql` on `proofpass` and `scripts/db-init-issuers.sql` for the other two (roles with strong generated passwords instead of the dev ones); copy the connection strings (migrator and runtime per database) with `sslmode=require`. Only runtime strings go into Vercel.
2. **Contract**: Phase 2 deploy and verify on Base Sepolia (already done); fund the addresses of `ISSUER_CONTROLLER_PRIVATE_KEY` and `PLATFORM_ADMIN_PRIVATE_KEY` with ≥ 0.05 test ETH each.
3. **Vercel project `proofpass-issuer`**: root `apps/issuer`, framework Next.js, install command `pnpm install --frozen-lockfile`, build `pnpm --filter @proofpass/issuer build`; set env vars (§14, runtime only); deploy; run `db:migrate`, `key:generate`, `db:seed` from a local machine with `DATABASE_URL_MIGRATOR` (and `DATABASE_URL_ISSUER` for `key:generate`) pointing to production.
4. **Vercel project `proofpass-platform`**: root `apps/platform`, same settings; env vars (including `ISSUER_ORIGINS` with all three issuer origins); deploy; `db:migrate`, `db:seed`.
4a. **Vercel projects `proofpass-corp` and `proofpass-club`** (P1): root `apps/issuer`, same build; env with `ISSUER_KIND`, `ISSUER_ORIGIN`, `ISSUER_DISPLAY_NAME`, their own `ISSUER_KEY_ENCRYPTION_KEY` and database URLs; then `db:migrate`, `key:generate`, `db:seed` against their databases; register each with `scripts/register-demo-issuer.ts --kind EMPLOYER|COMMUNITY`.
4b. **Vercel project `proofpass-partner`** (P1): root `apps/partner`, build `pnpm --filter @proofpass/partner build`; env `PLATFORM_ORIGIN`, `PARTNER_API_KEY`, `PARTNER_POLICY_ID`; set `SEED_PARTNER_DOMAIN` on the platform to its host and re-run the platform seed.
5. **Register issuer**: admin logs in at `/admin`, registers `ISSUER_ORIGIN` (F-01), or run `scripts/register-demo-issuer.ts` with production env.
6. **Cron**: `vercel.json` in each app: `{ "crons": [{ "path": "/api/v1/internal/housekeeping", "schedule": "*/5 * * * *" }] }`; the handler accepts Vercel's cron header and `x-cron-secret`.
7. **Smoke**: `scripts/smoke.ts` against production (Phase 9).
8. **Demo prep**: `DEMO_MODE=true`; reset all apps; set `STATUS_ANCHOR_REQUIRED=true` if TI-08 and TP-22 passed; create a fresh wallet on the demo phone; print one paper certificate; record a full backup screen recording of the MCD (§1.1). After the event: `DEMO_MODE=false`, re-seed with new passwords.

---

# 16. Definition of done

1. The minimum complete demonstration (§1.1) works on the deployed origins over HTTPS on a real phone, and all P0 features work. Every step of the extended demonstration (§1.2) whose features were built works the same way.
2. All tests in §12 that belong to built features pass in CI-equivalent local runs (Phase 8).
3. Contract verified on the Base Sepolia explorer; address and link in `README.md`.
4. No secret in the repository; `.env.example` complete.
5. `docs/DEVIATIONS.md` lists every deviation from this spec with its reason (including the D-04 gate result, S-PIN result and Vercel IP-header check); `docs/VERSIONS.md` lists every exact version and the pinned draft revisions.
6. `docs/THREAT-MODEL.md`, `PRIVACY.md`, `STATE-MACHINES.md`, `KNOWN-LIMITATIONS.md`, `TRACEABILITY.md` and `SECURITY-CHECKS.md` are complete.
7. `README.md` contains: what ProofPass is (3 lines, from the product line at the top of this spec), architecture diagram (§2.1), how to run locally (Phase 0–5 commands), deployed URLs, contract link, demo accounts (emails only; passwords shared privately), known limitations (from §0.4 and DEVIATIONS).

---

# Appendix A — `CLAUDE.md`

```markdown
# ProofPass — instructions for Claude Code

Authoritative spec: docs/SPEC.md (v4.2). Read the section for the current task before writing code. Frontend detail: docs/FRONTEND_PLAN.md.

## Rules
- Follow docs/SPEC.md exactly. Decisions in §0.3 are final. Record any unavoidable deviation in docs/DEVIATIONS.md.
- Build the minimum complete demonstration (§1.1) first, then P1 in the order of §13.2. P2 features only after Phase 8 passes.
- Keep docs/TRACEABILITY.md current; a feature is done only when its tests pass.
- Only edit folders your developer owns (§13.1) unless told otherwise.
- Work phase by phase (§13). Run the phase's exit checks before moving on. Commit as `phase-N: <summary>`.
- TypeScript strict. Validate every API input with the shared Zod schemas in packages/core/src/api.
- Never log or return secrets, nonces, offer/claim codes, credentials or presentations. Use server/log.ts.
- Never add a dependency not listed in SPEC §2.4.2.
- Security checks (signature, holder binding, issuer trust, validity, status, one-time use) are never configurable.
- Never add inline scripts without the CSP nonce; never use dangerouslySetInnerHTML.
- Every new core function gets a unit test in the same change.

## Commands
- Install: pnpm install
- DB: docker compose up -d
- Core tests: pnpm --filter @proofpass/core test
- Contract tests: pnpm --filter @proofpass/contracts test
- Integration: pnpm --filter @proofpass/issuer test:int ; pnpm --filter @proofpass/platform test:int
- E2E: pnpm --filter @proofpass/platform e2e
- Dev: pnpm dev (platform on :3000, College issuer on :3001, partner on :3002); extra issuers: pnpm --filter @proofpass/issuer dev:corp (:3003), dev:club (:3004)

## Task size
Do one endpoint, one screen or one core module per task, with its tests.
```

# Appendix B — Package scripts

| Package | Scripts |
|---|---|
| `@proofpass/core` | `build: tsc -p tsconfig.json`, `test: vitest run`, `typecheck: tsc --noEmit`, `lint: eslint src test` |
| `@proofpass/contracts` | `build: hardhat build`, `test: hardhat test`, `deploy:baseSepolia: hardhat ignition deploy ignition/modules/IssuerRegistry.ts --network baseSepolia`, `verify:baseSepolia: tsx scripts/verify.ts`, `export-abi: tsx scripts/export-abi.ts` |
| `@proofpass/chain` | `build`, `typecheck`, `lint` |
| `@proofpass/issuer` | `dev: next dev -p 3001`, `dev:corp: node --env-file=../../.env.corp ./node_modules/next/dist/bin/next dev -p 3003`, `dev:club: node --env-file=../../.env.club ./node_modules/next/dist/bin/next dev -p 3004`, (each `db:*`/`key:generate` script has `:corp` and `:club` variants using the same `--env-file` pattern with `tsx`), `build: next build`, `start: next start -p 3001`, `db:generate: drizzle-kit generate`, `db:migrate: drizzle-kit migrate`, `db:seed: tsx src/db/seed.ts`, `key:generate: tsx scripts/generate-key.ts`, `test:int: vitest run test/integration`, `typecheck`, `lint` |
| `@proofpass/platform` | `dev: next dev -p 3000`, `build`, `start`, `db:generate`, `db:migrate`, `db:seed`, `test:int`, `test:unit: vitest run test/unit`, `e2e: playwright test`, `lh: tsx scripts/lighthouse.ts`, `typecheck`, `lint` |
| `@proofpass/partner` (v4.2) | `dev: next dev -p 3002`, `build: next build`, `start: next start -p 3002`, `typecheck`, `lint` |

`tsx` and `lighthouse` are root dev dependencies (§2.4.2).

# Appendix C — Local ports and origins

| Service | URL |
|---|---|
| Platform app | `http://localhost:3000` (`PLATFORM_ORIGIN`) |
| Issuer app, College | `http://localhost:3001` (`ISSUER_ORIGIN`) |
| Partner site | `http://localhost:3002` (`PARTNER_ORIGIN`) |
| Issuer app, Corp (Employer) | `http://localhost:3003` |
| Issuer app, Club (Community) | `http://localhost:3004` |
| Postgres | `localhost:5432` |
| Hardhat node (tests) | `http://127.0.0.1:8545`, chain ID 31337 |

For phone testing during development, expose both apps over HTTPS with a tunnel of your choice and set the origins to the tunnel URLs; camera access requires HTTPS.
