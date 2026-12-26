# ProofPass

**Prove a fact, not your whole document.**

You buy a movie ticket, ask for a student discount or prove your age, and the website wants your whole ID. ProofPass shares only the one answer it needs, such as "Over 18: yes".

[**Live demo**](https://proofpass-platform.vercel.app) · [**Demo video**](https://youtu.be/-8PKcGf0PeI) · [**Contract on Base Sepolia**](https://sepolia.basescan.org/address/0xf9a4941d36F72ead76b6ab007D6379Eb756cD2F3#code) · [**Chrome extension**](#chrome-extension)

Built by Team HASTA for **ChainShift 2026**, problem statement **PS-04: Identity, Privacy and Credentials**.

> This is a demo on a public test network. All people and organisations in it are invented.

## How it works

| Step | Who | What happens |
|---|---|---|
| 1. Issue | College | Signs a digital credential for a student, who accepts it in their wallet |
| 2. Ask | Verifier | Picks a purpose, such as "Student discount", and sends a request, link or QR code |
| 3. Share | Student | Sees who is asking and for what, then approves only that fact |
| 4. Check | ProofPass | Checks the signature, the issuer on the blockchain, the holder and whether the credential was revoked |

People can also bring documents they already have, such as an Aadhaar QR code or a signed DigiLocker PDF. ProofPass checks the digital signature and turns the document into a credential.

If a college revokes a credential, the next check fails at once.

## Try it in 3 minutes

1. Open the [wallet](https://proofpass-platform.vercel.app/wallet/setup) and sign up with any new username and a passphrase of at least 12 characters.
2. Download the [test QR image](https://proofpass-platform.vercel.app/demo/aadhaar-holder-one.png). It imitates an Aadhaar QR code for an invented person.
3. In the wallet, choose **Add a document**, select Aadhaar and upload the image.
4. Open [Demo Cinema](https://democinema-proofpass.vercel.app) in the same browser and choose **Verify age with ProofPass**.
5. Approve the request in your wallet. The cinema learns only that you are over 18.

**To see it fail safely:** upload the [tampered image](https://proofpass-platform.vercel.app/demo/aadhaar-tampered.png). Nothing is issued.

### Live apps

| App | What it is |
|---|---|
| [ProofPass platform](https://proofpass-platform.vercel.app) | Wallet, verifier portal and admin portal |
| [Demo College](https://proofpass-college-demo.vercel.app) | Issues student credentials |
| [Document Bridge](https://proofpass-bridge.vercel.app) | Checks signed documents and issues credentials from them |
| [Demo Cinema](https://democinema-proofpass.vercel.app) | An example website that uses ProofPass |

<details>
<summary><b>Demo accounts</b></summary>

Judges receive the passwords with the submission.

| Role | Account | Where to log in |
|---|---|---|
| Student | `student001@demo.proofpass` to `student005@demo.proofpass` | [Wallet](https://proofpass-platform.vercel.app/wallet/setup): the email is the username, the password is the passphrase |
| Verifier | `recruiter@demo.proofpass`, `cinema@demo.proofpass` | [Login page](https://proofpass-platform.vercel.app/login) |

</details>

## Why blockchain?

A verifier needs to know that a credential came from a real, approved issuer, without having to trust our server for the answer. The `IssuerRegistry` contract is that public record.

| | |
|---|---|
| **Network** | Base Sepolia (public testnet), chain ID 84532 |
| **Contract** | [`0xf9a4941d36F72ead76b6ab007D6379Eb756cD2F3`](https://sepolia.basescan.org/address/0xf9a4941d36F72ead76b6ab007D6379Eb756cD2F3#code), source verified |
| **Stored on the blockchain** | Approved issuers, fingerprints of their keys, whether a key is retired or compromised, and fingerprints of revocation lists |
| **Never stored on the blockchain** | Names, documents, credentials or any other personal data |

## Privacy

- **You approve every share.** The wallet shows who is asking and exactly what they will get.
- **We can't read your wallet.** It is encrypted in your browser. A wallet with a username also keeps an encrypted copy on our server, so you can open it on your phone and your laptop.
- **Documents aren't kept.** The Document Bridge checks the Aadhaar QR data or the PDF once, then discards it.
- **Verifiers can't ask for everything.** Each purpose has a fixed list of facts that it may request.

## Architecture

```mermaid
flowchart LR
  College[Demo College] -->|signed credential| Wallet
  Bridge[Document Bridge] -->|signed credential| Wallet
  Wallet[Wallet in the browser] -->|one approved fact| Platform[ProofPass platform]
  Verifier[Verifier portal] <-->|request and result| Platform
  Cinema[Demo Cinema] <-->|request and result| Platform
  Extension[Chrome extension] <-->|request and result| Platform
  Platform -->|checks issuer and key| Registry[(IssuerRegistry on Base Sepolia)]
  Platform -->|checks revocation| College
  Platform -->|checks revocation| Bridge
```

| Folder | Content |
|---|---|
| `apps/platform` | Wallet, verifier portal, admin portal and API |
| `apps/issuer` | Issuer app, used by Demo College and the Document Bridge |
| `apps/partner` | Demo Cinema |
| `apps/extension` | Chrome extension |
| `packages/core` | Credentials, revocation lists and verification rules |
| `packages/attest` | Signature checks for Aadhaar QR codes and signed PDFs |
| `packages/contracts`, `packages/chain` | Solidity contract and the code that talks to it |

**Built with:** Next.js, React, TypeScript, PostgreSQL, Drizzle, Solidity, Hardhat, OpenZeppelin and viem. Credentials use the SD-JWT VC format, which lets a person reveal single facts.

## Chrome extension

The extension answers the age check of a real website, <https://unsobered.com>, with a ProofPass proof. Nothing has to be built.

1. Choose **Code → Download ZIP** on this page and unpack it.
2. Open `chrome://extensions` and switch on **Developer mode**.
3. Click **Load unpacked** and choose the folder `apps/extension/dist-live`.
4. Open <https://unsobered.com> and choose **Verify with ProofPass (21+)**.

You need a credential that proves "Over 21". The test QR image above gives you one. More in the [extension README](apps/extension/README.md).

## Run it locally

You need Node 22 or later, pnpm 10 and Docker. The commands are for PowerShell.

<details>
<summary><b>Show the setup steps</b></summary>

**1. Install and start the database**

```powershell
pnpm install
docker compose up -d
pnpm --filter @proofpass/contracts build
```

**2. Add your settings**

Copy `.env.example` to `.env` and `.env.bridge.example` to `.env.bridge`, then fill in the values. The comments in each file explain how.

**3. Set up the college, the platform and the bridge**

```powershell
pnpm --filter @proofpass/issuer db:migrate ; pnpm --filter @proofpass/issuer key:generate ; pnpm --filter @proofpass/issuer db:seed
pnpm --filter @proofpass/platform db:migrate ; pnpm --filter @proofpass/platform db:seed
pnpm --filter @proofpass/issuer db:migrate:bridge ; pnpm --filter @proofpass/issuer key:generate:bridge ; pnpm --filter @proofpass/issuer db:seed:bridge
```

**4. Register both issuers**

Use a registry contract that you control. Each command sends one transaction from the platform admin key.

```powershell
pnpm --filter @proofpass/platform register:issuer --origin http://localhost:3001 --name "Demo College of Engineering" --kind COLLEGE
pnpm --filter @proofpass/platform register:issuer --origin http://localhost:3005 --name "ProofPass Document Bridge" --kind BRIDGE
```

**5. Start everything**

```powershell
pnpm dev
```

| App | Address |
|---|---|
| Platform | <http://localhost:3000> |
| Demo College | <http://localhost:3001> |
| Demo Cinema | <http://localhost:3002> |
| Document Bridge | <http://localhost:3005> |

If the Document Bridge isn't running, start it with `pnpm --filter @proofpass/issuer dev:bridge`.

Test documents are in `apps/platform/public/demo`.

</details>

<details>
<summary><b>Show the test commands</b></summary>

```powershell
pnpm typecheck ; pnpm lint ; pnpm test:frontend
pnpm --filter @proofpass/core test ; pnpm --filter @proofpass/attest test ; pnpm --filter @proofpass/contracts test ; pnpm --filter @proofpass/extension test
pnpm --filter @proofpass/issuer test:int ; pnpm --filter @proofpass/platform test:int
pnpm --filter @proofpass/platform e2e
```

Don't run the last two lines at the same time.

</details>

## What it doesn't do yet

- **It doesn't prove that a document is yours.** ProofPass proves that an uploaded document is genuine, not that it belongs to the person uploading it.
- **A plain photo of a marksheet isn't proof.** It needs a digital signature or a signed QR code.
- **Few real documents have been tested.** Two genuine Class 12 marksheets from DigiLocker pass. Other types of signed PDF were tested only with invented files.
- **A forgotten passphrase can't be recovered,** because we can't read your wallet.
- **College wallet emails stay in one browser.** Only wallets with a username open on several devices.
- **It isn't ready for real personal data.** This is a demo on a test network.

## Team HASTA

[@harshadp18](https://github.com/harshadp18) · [@Taswi03](https://github.com/Taswi03)
