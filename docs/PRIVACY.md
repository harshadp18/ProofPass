# Privacy

From SPEC §11.2, as built. Nothing personal is written to the blockchain.

| Data | Where | Who can see it | Retention |
|---|---|---|---|
| Member records (fake demo names, reference numbers, birth dates, kind attributes, results) | `issuer.members`, `issuer.semester_results` | That issuer's admins | Demo data only; deleted with the demo database |
| Wallet mailbox hashes | `issuer.wallet_links` | That issuer (server only) | Until the member is deleted. The links of the demo students are created by the seed and survive a demo reset |
| Wallet account of a demo student: email and hash of a secret (DV-52) | `platform.wallet_accounts` | Platform (server only) | Demo duration. Five invented addresses `student001@` to `student005@demo.proofpass` |
| Link between an open request and a wallet account | `platform.verification_requests` | Platform (server only) | Removed when the request is answered, declined, cancelled or expired |
| Verifier API key hashes | `platform.verifier_api_keys` | Platform (server only) | Until the verifier is deleted |
| Aadhaar picture or PDF, and the password of the PDF | Memory of the holder's browser | Holder only | Never sent. Discarded when the page closes |
| Picture of a marksheet | Memory of the holder's browser | Holder only | Never sent and never saved. Only a signed code in it goes to the bridge. Without one, its text is recognised in the browser with files from the platform itself (DV-75) |
| Name on a signed document, compared with the names in the wallet | Memory of the holder's browser; the vault keeps only the mark "Name not matched" (DV-78) | Holder only | The comparison is never sent. The mark is removed with the credential |
| Card from a picture: kind of document and the fields that the holder confirmed | Holder's encrypted vault | Holder only | Until removed. Never sent. Aadhaar and PAN numbers are replaced by dots before the text is shown or saved |
| Name of an organisation that signed a file and is not in our list, and of an authority that is not in our store | Log of the bridge | Operators | As the other logs. No name of a person, no document content |
| Technical detail of a refused PDF (signature format or name of a missing authority) | Answer to the holder's browser | Holder only | Not stored or logged |
| Digits of the Aadhaar QR code, text of a signed marksheet QR code, signed PDF, and everything read from them | Memory of one bridge request | Nobody | Discarded when the response is sent; JavaScript strings are freed by the garbage collector, not actively erased |
| Bridge credential status row (id, type, status index, state, tx, times) | `issuer.attested_credentials` | Bridge admins | Demo duration; contains no personal data |
| Name, gender, state, age facts, marksheet claims, signer and kind of a signed document | Holder's encrypted vault; disclosed values as below | Holder; a verifier only for claims the holder approves | Until removed |
| Extension request: site origin and time | `platform.verification_requests` | Platform (server only) | Site origin nulled after 24 h (at the next daily run, so at most 48 h); row deleted after 30 days |
| Extension flow data (`state`, `nonce`, tab id) | `chrome.storage.session` | The extension | Deleted when the flow ends or Chrome closes |
| Issued credential snapshot and status index | `issuer.credentials` | Issuer admins | While the issuer keeps the record; this build has no deletion UI (demo database is discarded after the event) |
| Credential, holder keys, mailbox secrets, opened requests | Holder's browser (encrypted vault). A synced wallet: also the row below | Holder only | Until the holder removes them or clears storage |
| Synced wallet (DV-80): everything in the vault, encrypted in the browser before it is sent; a keyed hash of the username; salt and a hash of the auth key; size, version and times | `platform.holder_vaults`, with the last five versions in `platform.holder_vault_history` | Nobody can read the content without the passphrase. The platform sees that a wallet exists, how large it is and when it changes, but not whose it is | Until "Delete wallet everywhere". "Remove from this device" keeps it |
| Session of a synced wallet: hash of a token | `platform.holder_sessions` | Nobody through the app | 1 hour after the last use, at most 12 hours. The cookie goes to the vault routes only, never with a request, a proof or the inbox |
| Wallet key for a page reload (DV-81), encrypted | Holder's browser, one half in IndexedDB and one in the tab | Holder only | Until the lock, the sign-out or 5 idle minutes |
| Disclosed claims and outcome | `platform.verification_requests` | The requesting verifier | 30 days, then deleted (§7.3) |
| Verifier and admin account data, also from sign-up (name, email, organisation, domain, password hash) | `platform.users`, `platform.verifiers`, `issuer.admins` | Platform or issuer admins | Demo duration |
| Hashed IP rate-limit keys | `*.rate_limits` | Nobody through the app | 1 day |
| Server logs | Vercel logs | Operators | Vercel's default retention; contain no secrets, codes, nonces or credentials (§4.4) |
| Proof receipts | Holder's encrypted vault; in the encrypted copy of a synced wallet too | Holder only | Until deleted by the holder |
| Issuer registry entries | Base Sepolia | Public | Permanent; contain no personal data |

## What remains observable

The platform sees request timing and network metadata at the moment a wallet fetches a request or submits a presentation; the verifier learns the always-visible credential members (issuer, type, validity dates, holder public key, status index), which are identical across presentations of the same credential, so two verifiers can link them (no unlinkability claim is made). Holders report a wrong credential to their issuer, which can revoke and re-issue; a wallet with a wallet email asks the platform and its issuer for new items every 5 seconds while it is unlocked and visible, so both see when it is in use; consent is per request and cannot be withdrawn for information already received by a verifier. Before handling real student data in India, review the requirements of the Digital Personal Data Protection Act, 2023 and its rules; the demo uses fake data and test documents only. Aadhaar data also falls under the Aadhaar Act and UIDAI's offline verification rules, including its registration scheme for verifying organisations. Get legal advice before accepting any real person's document.

## Wallet email

The wallet email (DV-52) is a delivery address, not an identity. The wallet derives one secret for each server from the password with PBKDF2 (600,000 rounds), and each server stores only a SHA-256 hash of its own secret. The password never leaves the browser. A wallet with a wallet email is never synced, so its vault and credentials stay in this browser too. A verifier that enters an unknown address gets the same answer as for a known one. While a request to a wallet email is open, the platform can see which account it is for; this is a change from the original design, where the platform knew no holder at all. People without a wallet email use the link or the QR code as before; the platform stores nothing about them that it can read. If such a wallet is synced, there is one encrypted copy, and nothing connects it to the requests that the wallet answers.
