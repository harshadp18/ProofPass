# Certificates between a signer and a CCA India root

A signed PDF often holds only the certificate of its signer. The authorities above it come from two places. None of them is trusted by itself: every chain must end at a root in `../cca`, and the signer must pass `src/trust/signers.ts`.

## The store: `src/trust/cca-store.generated.ts`

76 authorities, written by `pnpm --filter @proofpass/attest cca-store` on 24 December 2026. The script keeps a file only when it is the certificate of an authority (`CA:TRUE`, `keyCertSign`) and its signature leads, link by link, to a pinned root. The address of a download proves nothing. The store is code and not a folder, so a deployment cannot leave it out.

| Authority | Below CCA India | For organisations and document signers |
|---|---|---|
| Capricorn | 2014, 2022 | Document Signer, Organisation, Individual, eSign 2022 |
| Care4Sign | 2022 | DSC Sub CA 2022 |
| IDSign | 2014, 2022 | sub CA for Consumers 2014, 2022 |
| (n)Code | 2014, 2022 | Sub-CA for DSC 2022, eSign 2024 |
| ProDigiSign | 2022 | Sub CA DSC 2022 (signs for DigiLocker) |
| SignX | 2022 | Document Signer, Class 3 Organization, Individual, Authorized Signatory 2022 |
| Verasys / VSign | 2014, 2022 | Sub CA 2022, CA 2022-1, eSign 2022 |
| XtraTrust | 2014, 2022 | Sub CA 2014, 2022, CA 2022-1 |
| SafeScrypt (Sify) | 2014, 2022 | 2014 only |
| C-DAC | 2014, 2022 | eKYC 2022 only |
| CDSL Ventures, CSC, e-Mudhra, IDRBT, IGCAR, JPSL, PantaSign, Protean (NSDL), RajComp, Speed Sign, NIC and TCS (2014 only) | yes | none found |

### Not found

| Missing | Why it matters | Tried |
|---|---|---|
| **SafeScrypt sub-CA for Document Signer 2022** | reported to sign for the Maharashtra State Board | the link of its own repository (`SafeScryptCA2022.zip`) gives 404; not in the web archive |
| Other SafeScrypt sub-CAs 2022 | | same |
| e-Mudhra sub-CAs 2014 and 2022 | a very common authority | its repository answers with a web page instead of the files |
| Sub-CAs 2022 of PantaSign, RajComp, CSC, CDSL Ventures, Protean, Speed Sign, C-DAC (document signer) | | no public file found |

A file that holds these certificates itself still passes. Otherwise the answer is `CHAIN_NOT_TRUSTED` with the name of the missing authority. To add one, put a sample file into `private-samples/` (its embedded authorities and its "CA Issuers" address are read) or give the script a folder with certificates, and run it again.

## The two files here

Official files of the issuing authority, downloaded on 23 December 2026, for the signer of DigiLocker. They are pinned by SHA-256 in `src/trust/cca.ts`; the bridge does not start when a file differs, and it never downloads one.

| File | Common name | Issued by | Valid until | Source |
|---|---|---|---|---|
| `prodigisign_ca_2022.cer` | ProDigiSign CA 2022 | CCA India 2022 | 22 Aug 2032 | https://prodigisign.com/repository/prodigisign_ca_2022.cer |
| `prodigisign_ca_dsc_2022.cer` | ProDigiSign Sub CA DSC 2022 | ProDigiSign CA 2022 | 22 Aug 2032 | https://prodigisign.com/repository/prodigisign_ca_dsc_2022.cer |
