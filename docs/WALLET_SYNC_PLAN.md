# ProofPass wallet sync: design and build plan

**Goals**
1. The same username and passphrase opens the same wallet on any device, with every document added on any of them. The server can never read it.
2. One browser can hold several accounts, for example `harshad` and `student001@demo.proofpass`. Signing out and logging in with another one never deletes anything.

**Based on:** the code at `55ce2fb` (`main`), read on 26 December. This replaces all earlier versions of this file (version 3). Phase 0 (reading the code) is done; its results are in the next section.
**Decision:** an end-to-end encrypted vault on the existing Postgres database. The browser encrypts the whole wallet as **one** blob. The server stores it, checks a version number and hands it back.

The code in section 8 was tested in Chromium with a Mac-size and a phone-size browser, and with six writers at once. Switching between a username account, two demo accounts and a second person in one browser was tested too. **Not tested: Safari, a real iPhone, or inside this repository.**

## What the current code does

| Login with | What it is today | On a second device |
|---|---|---|
| Username, such as `alex` | A label in this browser only (DV-30). The server never hears of it | "Log in" refuses it. "Sign up" with the same name makes a **new empty wallet** |
| Wallet email, such as `student001@demo.proofpass` | A real server account (DV-52), but only for delivery of offers and requests | Login works and makes a **new empty wallet** with the inbox connected |

Both paths call `createVault()`, which always starts empty. That is the whole bug.

**Good news:** every change already goes through `update()` in `store.ts` and `updateVault()` in `vault.ts`, under a lock shared by all tabs. Sync needs only one hook.

**Problems found while reading**

| # | Finding | Rule in this plan |
|---|---|---|
| 1 | All five demo students share **one password**, which judges receive. A synced demo wallet would show one person's real Aadhaar or marksheet to everyone with that password | **Wallet emails never sync.** Only usernames do |
| 2 | Receipts are stored unencrypted in IndexedDB | Move them into the encrypted vault |
| 3 | `readJson` accepts at most 64 KB | Vault `PUT` and sign-up need their own limit |
| 4 | `VaultRecord` accepts 1 to 10,000,000 rounds | Fine for local data. Never accept it from the server |
| 5 | Every E2E test creates a wallet named `alex` | With sync, the second one gets "taken". Tests need unique names |
| 6 | A missing required variable in `env.ts` stops the whole platform | The new secret must be optional. Without it, sync is off |
| 7 | A browser holds one wallet. Another account needs "Switch account or reset", which deletes the first one (DV-62) | Several accounts per browser, each with its own encrypted record. See Phase 2 |
| 8 | Several texts say that the wallet exists only in this browser | They become false. See Phase 3 and 5 |

---

# Part 1: Design

## 1. Options compared

| | Encrypted cloud vault | QR device pairing | Both |
|---|---|---|---|
| Matches "log in and see my credentials" | **Yes** | No, needs the old device beside you | Yes |
| Works if the Mac is off or lost | **Yes** | No | Yes |
| Later changes sync by themselves | **Yes** | Only while both are online, or through a relay server | Yes |
| What the server holds | Encrypted blob, size, times | Almost nothing | Encrypted blob |
| Main risk | Weak passphrase, if the database is stolen | Fake QR codes, pairing errors | Both |
| Work | Medium | High | Highest |

Pairing can be added later as a way to log in without typing. It would use the same vault, so nothing here blocks it.

A server copy also protects against data loss: Safari can delete a website's stored data after a period without use.

## 2. Keys

```mermaid
flowchart TD
  P[Passphrase + username + salt] -->|PBKDF2-SHA256, 1,000,000 rounds| M[Master key<br/>memory only]
  M -->|HKDF 'auth'| A[Auth key]
  M -->|HKDF 'wrap'| W[Wrap key<br/>never leaves the browser]
  A -->|HTTPS| S[(Server stores<br/>SHA-256 of auth key)]
  R[Random vault key] -->|AES-256-GCM with wrap key| K[(Wrapped vault key<br/>stored on server)]
  R -->|AES-256-GCM| V[(Encrypted vault<br/>stored on server)]
```

| Choice | Reason |
|---|---|
| Separate auth and wrap keys | Knowing one does not reveal the other. The server gets only the auth key |
| Random vault key, wrapped | Changing the passphrase re-encrypts 32 bytes, not the wallet. A recovery key can be added later |
| Server stores SHA-256 of the auth key | The auth key is already 256 random-looking bits from a slow function, so a second slow hash adds nothing. A stolen hash cannot be used to log in |
| PBKDF2 at 1,000,000 rounds | Built into every browser, no WebAssembly, no CSP change. OWASP's minimum is 600,000. Took about 150 ms on a fast computer; phones will be slower |
| Not Argon2id yet | It resists cracking better, but needs WebAssembly, which this page's CSP blocks. It can become suite 2 later, in a worker with its own CSP header |

**Lessons from 2026 research** (ETH Zurich and USI, attacks on Bitwarden, LastPass, Dashlane and 1Password by a malicious server):

| Weakness they found | What this design does |
|---|---|
| Server lowers the key settings | The server sends only a suite **number**. The settings are constants in the client |
| Items encrypted separately, then swapped | One blob for the whole wallet |
| Data not tied to its context | Vault ID and version are authenticated (AAD) in every blob |
| Old, weaker formats still accepted | One format. Anything else is refused |

## 3. Login on a second device

```mermaid
sequenceDiagram
  participant B as Phone
  participant S as Server
  B->>S: POST /params {username}
  S-->>B: suite, salt (a stable fake salt if unknown)
  B->>B: derive auth key and wrap key
  B->>S: POST /login {username, auth key}
  alt wrong passphrase or unknown username
    S-->>B: 401, identical answer
    B->>B: show error, create nothing
  else correct
    S-->>B: session cookie, wrapped key, encrypted vault, version
    B->>B: unwrap key, decrypt, save encrypted copy locally
  end
```

**Holder keys:** each credential has its own P-256 private key, already stored beside it in the vault. Syncing the vault therefore syncs the keys. The phone signs with the same key that is in the credential's `cnf`, so issuers and verifiers need **no change**.

**Does login reveal whether a username exists?** `/params` and `/login` do not. Sign-up must say "taken", so it can be probed. It is limited per IP.

## 4. A privacy trap: the session cookie

The wallet, the vault API and the verification API share one address. The existing session cookie uses `Path=/`. If the wallet did the same, every verification request would carry it, and the server could link a person to every verifier they visit. That breaks D-09.

**Rule:** `__Secure-pp_vault=...; Path=/api/v1/vault; HttpOnly; Secure; SameSite=Strict; Max-Age=3600`

The browser then sends it only to vault routes (tested). `__Host-` cannot be used, because it requires `Path=/`. When `SESSION_COOKIE_SECURE` is false, use the name `pp_vault` without `Secure`. Never read this cookie outside the vault routes. No column may connect `holder_vaults` to `wallet_accounts` or `verification_requests`.

## 5. Sync and conflicts

- Each vault has a `version`. A write says "I changed version 7". The server accepts it only if 7 is still current, in one SQL statement. Otherwise it answers 409.
- On 409 the client downloads, decrypts, merges and tries again (up to 10 times, with a small random delay).

| Data | Merge rule |
|---|---|
| Credentials, scanned cards, receipts, open requests | Keep all, by ID, newest first |
| Removed items | A marker with only the ID always wins, so an offline device cannot bring one back |
| Mailbox secrets | One per origin, chosen the same way on every device |

- **Revocation by an issuer needs no sync.** Every check reads the live status list.
- **Pull:** after unlock, when the tab becomes visible or online, and every 30 seconds while visible and unlocked.
- **Push:** after every change, and at once when the tab becomes hidden.
- **Save locally first, then push.** Offers work only once, so a network error must never lose a credential.

**Size:** 60 credentials gave about 310 KB. Limit: 2 MB of ciphertext. Warn at 1.5 MB. Blobs are padded to 4 KB, so the size does not reveal the exact number of credentials.

**Large files later:** encrypt each with its own key, store it as a separate blob, and keep its ID, key and SHA-256 in the vault. Vercel accepts request bodies only up to about 4.5 MB (DV-45). Do not build this now.

## 6. What the server can and cannot see

| Can see | Cannot see |
|---|---|
| The username while handling a request (the database keeps only a keyed hash) | Passphrase, wrap key, vault key |
| That a vault exists, its rough size, when it changes, the IP address | Names, credentials, claims, private keys, issuers used |

**Say "end-to-end encrypted" in the UI, not "zero-knowledge proof".** Be honest about these limits in `docs/KNOWN-LIMITATIONS.md`:
1. Someone who steals the database can guess weak passphrases offline.
2. A web app trusts its own server for its code. A hacked deployment could steal a passphrase when it is typed. CSP lowers this risk but does not remove it.
3. A server could show an old copy to a brand-new device. Devices that synced before detect this.

---

# Part 2: Build plan for Claude Code

Read `CLAUDE.md` and this file. Where SPEC.md 9.4 or DV-30 differ on wallet storage, this file wins. Record it as the next DV number.

**Rules**
- Work on the branch `wallet-sync`, with a preview deployment and a **separate Neon branch**. Do not push to `main` or change production until I say so.
- The finished UI stays as it is. I approve changes only to the views and texts named in Phase 3, built from existing components.
- Issuers, bridge, contract, extension, partner app and verifier code stay unchanged. Their tests must pass unchanged.
- No new dependency. No CSP change. No subagents. Commit after each phase.
- Never log or store a passphrase, auth key, plain username or session token.

## Phase 1: Database and API

**1. Migration** `0002`, made with `pnpm --filter @proofpass/platform db:generate`. Add to `schema.ts` in the existing style (text columns, base64url without padding):

```sql
CREATE TABLE platform.holder_vaults (
  vault_id      uuid PRIMARY KEY,
  username_hash text NOT NULL UNIQUE,        -- HMAC-SHA256(VAULT_INDEX_SECRET, 'user|' || username), hex
  suite         integer NOT NULL CHECK (suite = 1),
  salt          text NOT NULL CHECK (length(salt) = 22),
  auth_hash     text NOT NULL CHECK (length(auth_hash) = 64),       -- SHA-256 of authKey, hex
  key_epoch     integer NOT NULL DEFAULT 1,
  wrapped_iv    text NOT NULL CHECK (length(wrapped_iv) = 16),
  wrapped_key   text NOT NULL CHECK (length(wrapped_key) = 64),
  version       bigint NOT NULL DEFAULT 1,
  iv            text NOT NULL CHECK (length(iv) = 16),
  ciphertext    text NOT NULL CHECK (length(ciphertext) <= 2796203),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE platform.holder_vault_history (  -- last 5 versions, protects against a client bug
  vault_id uuid NOT NULL REFERENCES platform.holder_vaults ON DELETE CASCADE,
  version bigint NOT NULL, iv text NOT NULL, ciphertext text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (vault_id, version)
);
CREATE TABLE platform.holder_sessions (
  token_hash text PRIMARY KEY,
  vault_id uuid NOT NULL REFERENCES platform.holder_vaults ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
```

**2. Environment:** `VAULT_INDEX_SECRET` as optional `base64Bytes32`, and `NEXT_PUBLIC_WALLET_SYNC_ENABLED` as a flag. If the flag is on without the secret, fail at start. If sync is off, all vault routes answer 404 and the wallet works exactly as today. Update `.env.example`, `test-env.ts`, `test/e2e/env.ts` and `scripts/prod.ts`. **The secret must never change**, or nobody can log in. Tell me the command to create it. Do not print the value.

**3. Routes** under `apps/platform/src/app/api/v1/vault/`, logic in `server/holder-vaults.ts`, schemas in `packages/core/src/api/vault.ts`. Use `route({ origin: "own" })`.

| Route | Body | Result |
|---|---|---|
| `POST /params` | username | Always 200 `{suite, salt}`. Unknown name: first 16 bytes of `HMAC(VAULT_INDEX_SECRET, 'salt' + separator + username)` |
| `POST /signup` | username, suite, salt, authKey, vaultId, keyEpoch 1, wrapped, box | 201 + cookie, or 409 `ALREADY_EXISTS` |
| `POST /login` | username, authKey | 200 + cookie + vault, or 401 `INVALID_CREDENTIALS`. Unknown names do the same hash comparison |
| `GET /` | | 200 vault, or 304 when `If-None-Match` equals the version |
| `PUT /` | baseVersion, box | 200 `{version}`, or 409 `VERSION_CONFLICT` (new error code) |
| `POST /rekey` | current authKey, suite, new salt, authKey, keyEpoch + 1, wrapped | 200. Ends all other sessions |
| `POST /logout` | | 204 |
| `DELETE /` | authKey | 204. Deletes vault, history and sessions |

- `readJson` gets an optional limit. Use 3 MB only for `PUT` and `/signup`. Everything else keeps 64 KB.
- `PUT` is one transaction with `UPDATE ... WHERE vault_id = $1 AND version = $2`. No row changed means 409. Copy the old blob to history and keep five.
- Username rule on **both** sides, from one function in `packages/core`: NFKC, trim, remove a leading `@`, lower case, then `^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$`. The server rejects a name that is not already normal. My first prototype failed here: "Harshad.P" and "harshad.p" became two accounts.
- Use `secretHashHex` for tokens and compare hashes in constant time. Insert with `onConflictDoNothing`, so that no database error text contains a hash.
- Limits, keyed by `username_hash`, never by the plain name: `/params` 30 per minute per IP; `/signup` 30 per hour per IP; `/login` 10 failures per 15 minutes per name **and** IP, and 100 per hour per name. Do not reuse `assertAccountNotLocked`: it would let a stranger lock someone out.
- `housekeeping()` deletes expired `holder_sessions`. `resetDemo()` does not touch the three tables. Write no audit rows for vault calls, because they would record a person's activity.

## Phase 2: Client crypto and sync

1. Add section 8 as `lib/wallet/vault-core.ts`, using the helpers of `@proofpass/core` for encoding and random bytes. Do not change constants, labels or AAD. The `normalUsername` function moves to core.
2. **Vault format v3** in `vault.ts`: adds `removed` and `receipts`. `VaultPlain` keeps reading v1 and v2.
3. **Several accounts in one browser.** Raise the IndexedDB version to 2 and add a store `wallets`. The key is base64url of `SHA-256("proofpass/account/v1|" + normal name)`, for usernames and wallet emails alike. No plain name is stored outside the encrypted data, except for the account that is open or locked now.
   - Username record: `{ v: 2, vaultId, suite, salt, keyEpoch, wrapped, seen, rev, dirty, box }`, where `box` is sealed with place `"local"` and version `seen`.
   - Wallet email record: today's format v1, never synced.
   - One entry `active` says which account the unlock page belongs to. Lock keeps it. **Sign out clears it.**
   - The upgrade moves the present wallet into the new store under its username. Delete the old entry only after the new one was read back and is equal. Without a stored username, keep it and ask for the name at the next unlock.
   - Today's format v1 is accepted from this device only, never from the server.
   - Only one account is open at a time, in all tabs. Opening another one locks the first everywhere.
   - On every switch, clear everything in memory: vault, key, receipts, inbox store, chosen files, pending offer and messages. A sync or inbox answer that arrives late for the old account must be dropped. Compare the key, as `refreshInbox` does.
4. `updateVault()` keeps its lock. For a synced wallet it also raises `rev`, sets `dirty`, and starts a push.
5. `lib/wallet/sync.ts`: push takes a snapshot with its `rev`, sends it, and clears `dirty` **only if `rev` is unchanged**. Otherwise a change made during the upload would be forgotten. One push at a time over all tabs with `navigator.locks`.
6. A lower version than `seen` is refused with an error. Never overwrite local data in that case.
7. These must add a marker to `removed`: `removeCredential`, `removeScan`, `addCredential` with `insteadOf`, `dropOpenRequest`, `removeReceipt`, `clearReceipts`. When a new receipt replaces one for the same request, it gets a new ID and the old one is marked.
8. Move the plain `receipts` store into the vault at the first unlock, then clear it. Until unlock, `receipts` is empty.
9. `apiFetch` also needs `PUT` and `DELETE`, and a way to read 304.
10. A holder key is still used only inside `present` (DV-31). Auto-lock and sign-out stay as they are.

## Phase 3: Screens (only these)

**Setup page, "Sign up":** a username creates the wallet and its synced vault. If the server cannot be reached, create nothing and show the error. **Setup page, "Log in":** accepts a username **or** a wallet email. A failed login never creates a wallet.

| Case | Message or behaviour |
|---|---|
| Sign up, name taken | "This username is taken. If it is yours, log in instead." |
| Log in, wrong passphrase or unknown name | "Username or passphrase is wrong." |
| New device, offline | "Connect to the internet to open your wallet here for the first time." |
| Known device, offline | Opens from the local copy |
| Login works, data cannot be decrypted | "Your wallet data could not be read." Change nothing |
| Local unlock works, server says 401 | "Your passphrase was changed on another device." Lock, keep the local data, ask for the new one |
| Wallet email | Works as today, stays saved in this browser, with the line "This demo wallet stays on this device." |

**One login form for every account.** It accepts a username or a wallet email and looks in this order:
1. this browser has a record for that name: open it locally, then sync if it is a username
2. a username without a record: log in at the server and save the encrypted copy here
3. a wallet email without a record: check the account as today and create its local wallet
4. otherwise: "Username or passphrase is wrong." Nothing is created

If step 1 fails for a username, try step 2 once, because the passphrase may have been changed on another device.

**After "Sign out"** the next wallet page shows this login form with empty fields. **After "Lock"** it shows the unlock page of the same account.

**Unlock page:** replace "Switch account or reset" with two links. "Use another account" signs out and opens the login form. It deletes nothing and needs no confirmation. "Remove this wallet from this browser" keeps a dialog: for a synced wallet without open changes it says "You can log in again at any time"; otherwise it keeps today's warning and `DELETE`.

**"Sign up"** on a browser that already has wallets creates one more beside them.

**Existing wallets:** after unlocking a wallet with a username and no sync, show one existing `Banner`: "Turn on sync to use this wallet on your other devices." It asks for username and passphrase, checks the passphrase against the local wallet, and then:
1. tries sign-up
2. if the name is taken, tries login with the same passphrase. If that works it is the same person: **merge both wallets**. This also repairs an empty wallet on a phone
3. if login fails, asks for another username
4. replaces the local record only after the upload succeeded **and** a fresh download decrypts correctly

**Texts that become false:** setup ("Shown only on this device", "It exists only in the browser where you created it", "or lose this device"), unlock ("This browser holds one wallet, ... are deleted from this device"), settings ("Browser-local encrypted vault..."). New meaning: "ProofPass stores an encrypted copy that it cannot read. Nobody can recover a forgotten passphrase."

**Passphrase:** never trim it. Normalise to NFC for the new keys. Open old local wallets with the text exactly as typed.

## Phase 4: Tests

- **Helpers first:** `createWallet`, `submitPassphrase` and `unlock` in `test/e2e/helpers.ts` use a unique username per browser context instead of `alex`. TE-36 now switches accounts without deleting. TE-57 stays: the form is empty after sign-out. List every changed expectation.
- Run the full existing suite twice: sync off (nothing may change) and sync on.
- Unit: the merge with 5,000 random cases, changed byte, wrong version, local copy sent as a server copy, unknown suite, username forms, NFC and NFD.
- Integration: every route and limit, two writes with the same base (exactly one wins), same answer for unknown name and wrong passphrase, body limits, sync off gives 404.

E2E with two browser contexts, Mac size and iPhone size. Add a **WebKit** project to `playwright.config.ts` for this one file:

| # | Test | Expected |
|---|---|---|
| 1 | Create on Mac, add a marksheet, log in on phone | Marksheet is there |
| 2 | Present it from the phone | VERIFIED |
| 3 | Both add a credential at the same moment | Both keep both |
| 4 | Phone offline adds one, Mac deletes another | Nothing lost, nothing revived |
| 5 | A change during an upload | Also uploaded |
| 6 | Wrong passphrase on the phone | Error, no new row in `holder_vaults` |
| 7 | Same username again | Refused |
| 8 | Issuer revokes | Rejected from both devices |
| 9 | Old wallet turns on sync, also when the phone was blank | Merged |
| 10 | Passphrase changed on Mac | Phone asks for the new one |
| 11 | Network fails right after an offer is accepted | Credential stays, then syncs |
| 12 | Remove from this browser | Nothing of that wallet stays in IndexedDB. Other accounts are untouched |
| 13 | `harshad` with documents, sign out, log in as `student001`, receive a credential, sign out, log in as `harshad` | All documents of `harshad`, none of the student. Then the same the other way round |
| 14 | `student001`, then `student002` | Separate wallets and inboxes |
| 15 | Name of one account with the passphrase of another | Refused |
| 16 | Second tab open while the first switches account | Second tab locks and never shows the new account's data under the old name |
| 17 | Browser with today's wallet gets the update | Same username, passphrase and documents still work |
| 18 | Every request, presentation, inbox and extension call | No vault cookie |
| 19 | Wallet email | No row in `holder_vaults` |
| 20 | Search database and logs for passphrase, username and claim values | Not found |

## Phase 5: Documents and release

- Update SPEC.md D-07, D-09, S-08, 7 and 9.4, `DEVIATIONS.md`, `THREAT-MODEL.md`, `PRIVACY.md` (vault row, receipts row, "never leaves the browser"), `KNOWN-LIMITATIONS.md` (first wallet line, and the three limits of section 6) and `README.md`.
- Deploy a **preview** and give me the link. I test with a real Mac and iPhone. Measure the unlock time on the phone. If it is over 2 seconds, tell me before changing the round count.
- Production only after I say so: back up the database, run the migration, deploy with sync **off**, run the smoke test, then switch it on. Give me the rollback command. Switching the flag off must leave every wallet usable on the devices that already have it.

**Later, not now:** adding a wallet email to a username wallet, recovery key (the vault key wrapped a second time with a random code the user downloads), Argon2id as suite 2, encrypted files, QR pairing.

## 7. Report after each phase (at most 15 lines)
What works, test totals, differences from this plan with reasons, and what you need from me as commands I can paste.

## 8. Tested reference code

```js
// Runs in the browser with native WebCrypto only. No dependencies.
const enc = new TextEncoder(), dec = new TextDecoder("utf-8", { fatal: true });
export const b64 = (u8) => { let s = ""; for (const b of new Uint8Array(u8)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
export const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const random = (n) => crypto.getRandomValues(new Uint8Array(n));

// Fixed parameter sets. The server may name a suite, but can never send its own numbers.
const SUITES = { 1: { iterations: 1_000_000 } };

export function normalUsername(raw) {
  const u = raw.normalize("NFKC").trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9._-]{1,30})[a-z0-9]$/.test(u)) throw new Error("BAD_USERNAME");
  return u;
}

export async function deriveKeys(rawUsername, passphrase, saltB64, suite) {
  const params = Object.hasOwn(SUITES, suite) ? SUITES[suite] : null;
  const salt = unb64(saltB64);
  if (!params || salt.length !== 16) throw new Error("UNSUPPORTED_VAULT");
  const mixed = await crypto.subtle.digest("SHA-256", enc.encode(`proofpass/salt/v1|${normalUsername(rawUsername)}|${saltB64}`));
  const pass = await crypto.subtle.importKey("raw", enc.encode(passphrase.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  const master = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: mixed, iterations: params.iterations }, pass, 256);
  const hk = await crypto.subtle.importKey("raw", master, "HKDF", false, ["deriveBits", "deriveKey"]);
  new Uint8Array(master).fill(0);
  const from = (label) => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc.encode(label) });
  return {
    authKey: b64(await crypto.subtle.deriveBits(from("proofpass/auth/v1"), hk, 256)),                       // sent to the server
    wrapKey: await crypto.subtle.deriveKey(from("proofpass/wrap/v1"), hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]), // never leaves
  };
}

const keyAad = (m) => enc.encode(`proofpass/key/v1|${m.suite}|${m.vaultId}|${m.keyEpoch}`);
// `place` is "server" or "local": a copy from one place is never accepted as the other.
const vaultAad = (m, place) => enc.encode(`proofpass/vault/v1|${place}|${m.vaultId}|${m.version}`);

export async function wrapVaultKey(rawKey, wrapKey, meta) {
  const iv = random(12);
  return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: keyAad(meta) }, wrapKey, rawKey)) };
}
export async function unwrapVaultKey(box, wrapKey, meta) {
  const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv), additionalData: keyAad(meta) }, wrapKey, unb64(box.ct));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  new Uint8Array(raw).fill(0);
  return key;
}

const BLOCK = 4096;   // padding hides the exact number of credentials
export async function seal(plain, vaultKey, meta, place = "server") {
  const body = enc.encode(JSON.stringify(plain));
  const out = new Uint8Array(Math.ceil((body.length + 4) / BLOCK) * BLOCK);
  new DataView(out.buffer).setUint32(0, body.length); out.set(body, 4);
  const iv = random(12);
  return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: vaultAad(meta, place) }, vaultKey, out)) };
}
export async function open(box, vaultKey, meta, place = "server") {
  const out = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv), additionalData: vaultAad(meta, place) }, vaultKey, unb64(box.ct)));
  return JSON.parse(dec.decode(out.subarray(4, 4 + new DataView(out.buffer).getUint32(0))));
}

// Merge two wallet states (VaultPlain v3). Order does not matter, and repeating it changes nothing.
export function merge(a, b) {
  const removed = { ...a.removed, ...b.removed };
  const smaller = (x, y) => (JSON.stringify(x) <= JSON.stringify(y) ? x : y);
  const join = (name, idOf, timeOf) => {
    const m = new Map();
    for (const x of [...a[name], ...b[name]]) {
      const id = idOf(x), old = m.get(id);
      if (!Object.hasOwn(removed, id)) m.set(id, old ? smaller(old, x) : x);
    }
    return [...m.values()].sort((x, y) => (timeOf(x) === timeOf(y) ? (idOf(x) < idOf(y) ? -1 : 1) : timeOf(x) < timeOf(y) ? 1 : -1)); // newest first
  };
  const mailboxes = { ...a.mailboxes };
  for (const [origin, secret] of Object.entries(b.mailboxes))
    if (!Object.hasOwn(mailboxes, origin) || secret < mailboxes[origin]) mailboxes[origin] = secret;
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));
  return {
    v: 3,
    removed: sorted(removed),                                   // id -> true, no other information
    mailboxes: sorted(mailboxes),
    credentials: join("credentials", (c) => c.id, (c) => c.addedAt),
    scans: join("scans", (s) => s.id, (s) => s.addedAt),
    openRequests: join("openRequests", (r) => r.requestId, (r) => r.openedAt),
    receipts: join("receipts", (r) => r.id, (r) => r.createdAt),
  };
}
export const emptyVault = () => ({ v: 3, removed: {}, mailboxes: {}, credentials: [], scans: [], openRequests: [], receipts: [] });

// The present local format (v2) and its separate, unencrypted receipts become v3.
export const upgrade = (v2, receipts) => ({ ...emptyVault(), mailboxes: v2.mailboxes, credentials: v2.credentials, scans: v2.scans ?? [], openRequests: v2.openRequests, receipts });
```
