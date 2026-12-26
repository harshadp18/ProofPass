# Known limitations

From SPEC §11.5, as built. Every deviation from the specification is in `DEVIATIONS.md`.

## Wallet

- The keys of a wallet are encrypted in software, not in hardware. A wallet with a username opens on every device while sync is switched on (DV-80). A wallet email, a wallet without sync, and every wallet while the switch is off live in one browser profile: a credential received there is not on another device.
- There is no recovery. If the passphrase is forgotten, the credentials must be issued again, also for a synced wallet: the copy on the server can't be opened without it. A wallet without sync is lost too when the browser storage is cleared. The passphrase of a synced wallet can be changed, not reset.
- A person with a copy of the browser storage can try passwords offline. The key derivation makes each guess slow; a weak password stays weak.
- While the wallet is unlocked, a script that runs on the platform's own pages could use it. The enforced content security policy, and the absence of raw HTML in the code, are the protection against that.
- A page reload keeps the wallet open for up to 5 minutes after the last activity (DV-81). Until it is locked, a full copy of the browser profile may open it without the passphrase. On a shared computer, lock the wallet or sign out.
- With the same wallet open in two tabs, a lock in one of them, also the automatic one, means that the other asks for the passphrase after its next reload.
- Two verifiers can recognise that they saw the same credential: its public key, dates and status index are always visible.

## Wallet sync (DV-80, only while the switch is on)

- Someone who steals the database can guess weak passphrases offline.
- A web app trusts its own server for its code. A hacked deployment could steal a passphrase when it is typed. The content security policy lowers this risk but does not remove it.
- A server could show an old copy to a brand-new device. Devices that synced before detect this.
- After 100 failed logins in an hour a username is blocked at the server for the rest of that hour, wherever they come from. Someone who knows a username and has many addresses can cause this on purpose. A device that already has the wallet still opens it and works, but does not sync until the hour is over; a new device can't log in.
- After 50 failed logins in 15 minutes from one address, nobody behind that address can log in to the server for the rest of the 15 minutes. A college network can be one address.
- A wallet that was opened without the server syncs again only after the next unlock, unless its last session is still valid: the passphrase is not kept. The wallet then says "Sync paused. Lock and unlock to sync again."
- **Offline:** a wallet opens without the internet only in a tab where the wallet page is already loaded. ProofPass does not store its pages for offline use, so after a reload, or in a new tab, the browser needs the internet to load the page. The encrypted wallet itself stays in the browser.
- **To go back, use the switch, not an old deployment.** Set `NEXT_PUBLIC_WALLET_SYNC_ENABLED` to `false` and deploy again. Wallets then stay usable on the devices that have them, and nothing is sent. A deployment from before the sync cannot open the new storage of a browser that has used it: the wallet page says that storage is blocked. The wallet is not lost, and opens again with a newer deployment.
- If the connection drops while the passphrase is being changed, the wallet can't tell which passphrase is right now. It stays open. At the next login one of the two works. Without the internet the old one opens the copy on this device, also when the server has the new one already.
- "Delete wallet everywhere" deletes the copy on the server and the wallet in this browser. A copy on another device can't be reached: it stays there, encrypted, still opens offline, and no longer syncs. That device then says "Your passphrase was changed on another device.", because the server gives the same answer in both cases on purpose. The wallet can be removed there on the unlock page.
- After a change of passphrase, a device that is offline still opens its own copy with the old one, until it reaches the server.
- The passphrase can be changed only for a synced wallet. A wallet email, or a wallet without sync, keeps its passphrase.
- Turning on sync can end between the two steps: the account exists on the server, but this browser did not hear of it. Trying again with the same username and passphrase continues where it stopped.

## Wallet email and Inbox

- Wallet emails exist for the five demo students only (`student001@demo.proofpass` to `student005@demo.proofpass`). There is no public registration, and no mail is sent to these addresses.
- New items appear while the wallet is open and unlocked: every 5 seconds, and at once when the tab gets the focus. There is no push notification.
- The platform knows for which demo account an open request is. This link is removed when the request closes (DV-52).
- An offer can be redeemed once. If the same student account is open in two browsers, the one that accepts first gets the credential.
- A wallet that was created without a wallet email can't get one later. Log in with the wallet email beside it ("Use another account").
- The demo reset sets the status lists back to zero, as §9.20 says. A revoked credential that is still in a wallet is then valid again until it expires. Reset the wallets together with the demo.

## Documents

- A checked document is proven to be authentic. It is **not** proven to belong to the person who uploads it; the app says so on every such credential. A face match or a one-time password would be needed.
- One document can be used to create several credentials.
- **Aadhaar:** the signed Secure QR code is supported, from a photo, a screenshot or the e-Aadhaar PDF. The old XML code on older letters has no signature and is refused. A picture that was compressed by a messenger can be unreadable; the PDF is the reliable way.
- **Pictures of marksheets:** a photo has no signature. Only a signed QR code in it can be verified, and neither DigiLocker nor a school board publishes a key for its codes, so today this works with the code of the demo board only. From every other picture nothing is issued.
- **Unverified cards:** the wallet can read the text of a picture on the device and keep it as a card "Scanned image, not verified" (DV-75). OCR only helps the user fill an unverified card on the device. It never supports a verification result. The card is no credential: it answers no request, and no server knows it. The recognition reads English only and can be wrong, so the holder checks every field. It finds a card only when it knows the heading of the document; a picture below about 1,000 pixels, blurred, or turned is usually refused (`UNSIGNED_IMAGE`). It was measured with two genuine class 12 marksheets, drawn as clean pictures; no phone photo of a genuine paper was tried.
- **Signed PDFs:** two genuine class 12 marksheets of the Maharashtra board from DigiLocker pass (DV-73). Everything else, also class 10, other boards, degrees, licences and the two older signature formats, is tested **with invented files only**; a genuine file can differ. If it is authentic but cannot be read completely, it becomes a "Signed document" credential, which says nothing about marks. `pnpm --filter @proofpass/attest inspect` shows, on your own computer, the signer, the chain and the result for each file in `private-samples/`.
- **Known signers:** DigiLocker (two organisations, confirmed with genuine files) and five public bodies whose names no genuine file has confirmed. A document from any other signer becomes a "Signed document" with the name of the signer, without marks.
- **Who signed:** DigiLocker signs a marksheet, not the school board. ProofPass names the signer.
- **Licences and degrees from DigiLocker:** the layouts are written from public copies and tested with invented files only. The class or division of a degree is not stored. A field that is not clear is left out, and the document becomes a "Signed document".
- **Whose document it is:** anyone who has a PDF can upload it. The wallet asks, and compares the name with the names that it holds already, but the holder can say "yes" to a document of someone else. "Name not matched" is a mark on this device: a verifier does not see it, and sees only that the holder is not confirmed (D-28). A shorter form of a name counts as another name.
- **Pages without text:** a signed PDF that holds only a picture gives a "Signed document" with the signing organisation. ProofPass does not read the picture.
- **Photos:** a page at more than about 16 degrees, a folded page, strong blur or a photo of a screen is read badly or not at all; the holder then fills in the card. The recognition knows English only. The card proves nothing in any case.
- **Authorities:** a file whose sub-CA is neither in the file nor in the offline store is refused with the name of the missing certificate. Known gaps: PantaSign's "Sub CA for DSC 2022" (no file was found), and the entries in `packages/attest/certs/intermediates/README.md`.
- **SHA-1:** the two older PDF formats sign a SHA-1 digest of the document. An attacker who can choose the content of a document *before* it is signed could prepare two files with the same digest. A signed document cannot be changed afterwards. Certificates with SHA-1 are refused.
- **Aadhaar PDFs:** never sent; only a Secure QR code in them is used. The Aadhaar PDF of DigiLocker that was tried has the old QR code without a signature, so it cannot be verified; the e-Aadhaar of UIDAI can.
- Certificate revocation (CRL, OCSP) and time stamps are not checked. The DigiLocker API is not used.
- In production a marksheet can have at most 4.4 MB (DV-45).
- One address can check 10 documents and send 10 proofs per minute. People behind one shared connection share these limits.
- The demo deployment also accepts the project's own test documents. They are marked "Test document" everywhere, and the evidence `TEST` is signed into the credential.

## Extension

- It works on the listed website only, and only while the markup of its age gate stays the same. The website has not approved it and receives no proof.
- The switch in the popup selects the evidence that is accepted. In demo mode, the default, a test credential opens the gate; in strict mode only a document signed by UIDAI does.
- "Yes" is disabled while the extension runs. A person who removes or switches off the extension can use the website as before: it helps a user to answer a gate, it does not protect the website.
- The legal drinking age differs by state and can be higher than 21.

## Issuers, verifiers and administration

- Whoever has the access code can create an admin account. Give it only to people who may administer, and change it afterwards.
- Admin accounts have no second factor. The platform admin key cannot be recovered.
- A retired signing key is accepted for credentials issued before its retirement. The issue time in a credential holds only the day, for privacy, so credentials from the day of the retirement count as earlier. A stolen key must be marked as compromised, not retired.
- A compromised platform could show a false result to a verifier. It cannot create credentials.
- An organisation with a `.example` domain can sign up and be approved in the demo, but its domain cannot be proved, so wallets do not share with it (DV-64).
- Age facts are fixed when a credential is issued. A person who turns 18 later needs a new one.
- A new issuer origin needs a redeployment of the platform, because the content security policy lists the origins.
- Status lists are not anchored on the blockchain in this release (F-22).
- The request protocol is ProofPass's own and not OpenID4VP.

## Not in this release (tier 2)

Paper certificates, linking a wallet to an issuer by the holder, key rotation from the portal, the history page of verifiers, an installable app, and the employer and community issuers. Their finished screens stay in the repository; the links are hidden and the routes are closed.

## Operation

- Everything runs on free plans: the first request after a pause can take some seconds.
- The registry is on Base Sepolia, a test network. The demo data is invented.
- Before real people use such a service in India, the Digital Personal Data Protection Act, 2023, the Aadhaar Act and UIDAI's rules for offline verification need legal advice.
