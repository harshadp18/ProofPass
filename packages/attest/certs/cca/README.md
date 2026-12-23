# CCA India root certificates

Official files, downloaded on 22 December 2026 from https://cca.gov.in/root_certificate.html. Some files of that page are base64 without the `BEGIN CERTIFICATE` line; the lines were added here, the certificate itself is unchanged.

| File | Common name | Valid until |
|---|---|---|
| `CCAIndia2022.cer` | CCA India 2022 | 2 Feb 2042 |
| `CCAIndia2022SPL.cer` | CCA India 2022 SPL | 20 Sep 2042 |
| `CCAIndia2014.cer` | CCA India 2014 | 5 Mar 2024 |
| `CCAIndia2015.cer` | CCA India 2015 SPL | 29 Jan 2025 |

The self-signature of the 2015 root leaves out an optional field (`NULL`), so strict tools such as `openssl verify -check_ss_sig` refuse it. Its hash is correct.

They are pinned by SHA-256 in `src/trust/cca.ts`; the bridge does not start when a file differs. A chain to one of them is not enough: the signer must also be in `src/trust/signers.ts` (D-29), which holds the demo board and the DigiLocker certificate of a genuine file (TA-13). Authorities between a signer and these roots are in `../intermediates`.
