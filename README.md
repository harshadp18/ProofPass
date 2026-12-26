# ProofPass

Prove a fact, not your whole document. A college, or a signed document such as an Aadhaar QR code, gives a person a digital credential; the person keeps it in a wallet in the browser and shares only the one fact that is asked for, for example "over 18: yes".
The verifier checks the issuer's signature, the registry on Base Sepolia, the holder's key and the live status, and never sees the document.

Built for ChainShift 2026, problem statement PS-04. All people and organisations in the demo are invented.

## Live demo

| App | Address | Accounts |
|---|---|---|
| Platform: wallet, verifier portal, admin portal | <https://proofpass-platform.vercel.app> | `student001@demo.proofpass` to `student005@demo.proofpass` (wallet), `recruiter@demo.proofpass`, `cinema@demo.proofpass`, `admin@demo.proofpass` |
| Demo College (issuer) | <https://proofpass-college-demo.vercel.app> | `college-admin@demo.proofpass` |
| Document Bridge (issuer) | <https://proofpass-bridge.vercel.app> | `bridge-admin@demo.proofpass` |
| Demo Cinema (partner website) | <https://democinema-proofpass.vercel.app> | none |

Passwords are shared privately. <https://proofpass-platform.vercel.app/login> leads to every login and sign-up; admins need an access code to sign up. A demo student opens the wallet at `/wallet/setup` with the wallet email as "Username" and the password as "Passphrase".

Registry contract: [`0xf9a4941d36F72ead76b6ab007D6379Eb756cD2F3`](https://sepolia.basescan.org/address/0xf9a4941d36F72ead76b6ab007D6379Eb756cD2F3#code) on Base Sepolia, source verified. It holds the issuers and the fingerprints of their keys, and no personal data.

## What it does

1. **Issue.** The college selects a student and a credential type. The offer appears in the student's wallet; the student accepts it, and the credential is bound to a key that only this wallet can use.
2. **Bring a document.** The wallet reads the signed Aadhaar QR code from a photo or the e-Aadhaar PDF, in the browser. The Document Bridge checks the signature of UIDAI, returns a credential and keeps nothing. A signed PDF, such as a marksheet or degree from DigiLocker, is sent to the Bridge as a whole, checked there and not kept. A genuine document from a signer that ProofPass does not know gives a "Signed document" that names the signer and holds no marks.
3. **Ask.** A verifier selects a purpose, such as "student discount". The request appears in the person's wallet, or is passed on as a link or QR code.
4. **Share.** The wallet shows who asks and what will be shared. Only the approved facts leave it.
5. **Check.** The platform verifies issuer, key, holder, validity and live status. A revoked credential fails at once.

The same check runs from another website (Demo Cinema, with an API key) and from a Chrome extension that answers the age gate of one live website.

## Install the Chrome Extension (No Build Required)

1. Download this repository (**Code → Download ZIP**, then unpack it) or clone it.
2. Open `chrome://extensions` and switch on **Developer mode**.
3. Click **Load unpacked** and choose the folder `apps/extension/dist-live`.
4. Open <https://unsobered.com> and choose "Verify with ProofPass (21+)" in its age gate.

The extension works with the live platform; nothing has to run on your computer. More in [`apps/extension/README.md`](apps/extension/README.md).

## Architecture

```mermaid
flowchart LR
  subgraph CH[One Chrome window]
    W[Wallet tab<br/>IndexedDB vault<br/>WebCrypto]
    LS[Live site tab<br/>Yes/No age gate]
    EX[ProofPass extension<br/>worker + content script]
  end
  subgraph PS[Partner site — PARTNER_ORIGIN]
    PW[Demo Cinema fallback<br/>server holds API key]
  end
  subgraph PA[Platform app — PLATFORM_ORIGIN]
    VUI[Verifier portal]
    AUI[Admin portal]
    PAPI[Platform API<br/>/api/v1/*]
  end
  subgraph IA[apps/issuer — College]
    IAPI[Issuer API, metadata,<br/>status lists]
  end
  subgraph BR[apps/issuer — Document Bridge]
    BAPI["/api/v1/attest/*<br/>packages/attest<br/>metadata, status list"]
  end
  DB[(PostgreSQL 16<br/>one database per issuer<br/>schema platform)]
  BC[(Base Sepolia<br/>IssuerRegistry)]
  LS <--> EX
  EX -- request, signed receipt --> PAPI
  EX -- opens tab --> W
  W -- offers, redeem --> IAPI
  W -- QR digits or PDF, one request, nothing kept --> BAPI
  W -- presentations --> PAPI
  PW -- Bearer API key --> PAPI
  VUI --> PAPI
  AUI --> PAPI
  IAPI --> DB
  BAPI -- status row only --> DB
  PAPI --> DB
  PAPI -- safeFetch metadata, status --> IAPI
  PAPI -- safeFetch metadata, status --> BAPI
  PAPI -- read and register --> BC
  IAPI -- keys, anchors --> BC
```

| Folder | Content |
|---|---|
| `apps/platform` | Wallet, verifier portal, admin portal, platform API |
| `apps/issuer` | Issuer app; one deployment each for the college and the Document Bridge |
| `apps/partner` | Demo Cinema |
| `apps/extension` | Chrome extension (Manifest V3) |
| `packages/core` | SD-JWT VC, status lists, policies, API schemas |
| `packages/attest` | Signature checks for Aadhaar QR codes, signed PDFs and signed QR codes; readers of DigiLocker documents |
| `packages/chain`, `packages/contracts` | Registry client and Solidity contract |

## Run it locally

Needs Node 22 or later, pnpm 10 and Docker. Commands are for PowerShell.

```powershell
pnpm install
docker compose up -d
pnpm --filter @proofpass/contracts build
```

1. Copy `.env.example` to `.env` and `.env.bridge.example` to `.env.bridge`, and fill in the values. The comments say how to create each one.
2. Set up the college, the platform and the bridge:

```powershell
pnpm --filter @proofpass/issuer db:migrate ; pnpm --filter @proofpass/issuer key:generate ; pnpm --filter @proofpass/issuer db:seed
pnpm --filter @proofpass/platform db:migrate ; pnpm --filter @proofpass/platform db:seed
pnpm --filter @proofpass/issuer db:migrate:bridge ; pnpm --filter @proofpass/issuer key:generate:bridge ; pnpm --filter @proofpass/issuer db:seed:bridge
```

3. Register both issuers in a registry that you control. This sends one transaction for each from the platform admin key:

```powershell
pnpm --filter @proofpass/platform register:issuer --origin http://localhost:3001 --name "Demo College of Engineering" --kind COLLEGE
pnpm --filter @proofpass/platform register:issuer --origin http://localhost:3005 --name "ProofPass Document Bridge" --kind BRIDGE
```

4. Start the platform (3000), the college (3001) and the cinema (3002) with `pnpm dev`. It also starts the bridge (3005) when `.env.bridge` exists.
5. The extension for your local platform: see "Build" in [`apps/extension/README.md`](apps/extension/README.md).

Test documents for the wallet are in `apps/platform/public/demo`.

## Tests

```powershell
pnpm typecheck ; pnpm lint ; pnpm test:frontend
pnpm --filter @proofpass/core test ; pnpm --filter @proofpass/attest test ; pnpm --filter @proofpass/contracts test ; pnpm --filter @proofpass/extension test
pnpm --filter @proofpass/issuer test:int ; pnpm --filter @proofpass/platform test:int
pnpm --filter @proofpass/platform e2e
```

The integration and browser tests use their own databases and a local chain. Do not run the last two lines at the same time.

## Documents

| File | Content |
|---|---|
| [`docs/SPEC.md`](docs/SPEC.md) | Specification v5.0 |
| [`docs/DEVIATIONS.md`](docs/DEVIATIONS.md) | Every difference from it, with the reason |
| [`docs/THREAT-MODEL.md`](docs/THREAT-MODEL.md), [`docs/PRIVACY.md`](docs/PRIVACY.md) | Threats, trust boundaries, stored data |
| [`docs/SECURITY-CHECKS.md`](docs/SECURITY-CHECKS.md) | Security requirements and their tests |
| [`docs/STATE-MACHINES.md`](docs/STATE-MACHINES.md) | States of requests, offers, credentials and keys |
| [`docs/KNOWN-LIMITATIONS.md`](docs/KNOWN-LIMITATIONS.md) | What it does not do |
| [`docs/TRACEABILITY.md`](docs/TRACEABILITY.md) | Features, tests and status |

## The most important limitations

- A checked document is proven to be authentic, not to belong to the person who uploads it.
- A photo of a marksheet proves nothing. It is verified only by a signed QR code, and school boards publish no key for theirs; today only the demo board works. OCR only helps the user fill an unverified card on the device. It never supports a verification result.
- Two genuine class 12 marksheets from DigiLocker pass. Every other kind of signed PDF was tested with invented files only. A genuine file that cannot be read completely gives a credential without marks, name or age.
- Nobody can recover a forgotten passphrase. A wallet with a username has an end-to-end encrypted copy on the server while wallet sync is switched on (DV-80); a wallet email stays in one browser.
- This is a demonstration on a test network, not a service for real personal data.
