# Intermediate certificates

Official files of the issuing authority, downloaded on 23 December 2026. A PDF from DigiLocker holds only the certificate of its signer; these two close the gap to the root that is pinned in `../cca`.

| File | Common name | Issued by | Valid until | Source |
|---|---|---|---|---|
| `prodigisign_ca_2022.cer` | ProDigiSign CA 2022 | CCA India 2022 | 22 Aug 2032 | https://prodigisign.com/repository/prodigisign_ca_2022.cer |
| `prodigisign_ca_dsc_2022.cer` | ProDigiSign Sub CA DSC 2022 | ProDigiSign CA 2022 | 22 Aug 2032 | https://prodigisign.com/repository/prodigisign_ca_dsc_2022.cer |

They are pinned by SHA-256 in `src/trust/cca.ts`; the bridge does not start when a file differs, and it never downloads one. They are not trusted by themselves: a chain must still end at a CCA root, and the signer must be in `src/trust/signers.ts`.
