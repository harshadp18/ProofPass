# UIDAI certificates

Official files, downloaded on 22 December 2026 from https://uidai.gov.in/en/data-and-download (served by `backend.uidai.gov.in`). The names, dates and the start of the current fingerprint match SPEC §5.14.5. Never add a self-made file.

| File | Common name | Valid until |
|---|---|---|
| `uidai_offline_publickey_2026.cer` | DS Unique Identification Authority of India 06 | Feb  3 17:28:36 2029 GMT |
| `uidai_offline_publickey_17022026.cer` | DS Unique Identification Authority of India 05 | Feb 16 22:27:40 2026 GMT |
| `uidai_offline_publickey_26022021.cer` | DS UNIQUE IDENTIFICATION AUTHORITY OF INDIA 05 | Feb 27 00:27:11 2024 GMT |
| `uidai_auth_sign_Prod_2026.cer` | UIDAI | Apr 28 09:40:46 2026 GMT |
| `uidai_auth_sign_prod_2023.cer` | DS UIDAI 01 | May 27 05:03:05 2023 GMT |
| `uidai_12_06_18_cer.cer` | DS UNIQUE IDENTIFICATION AUTHORITY OF INDIA 7 | Jun  7 13:59:01 2021 GMT |
| `uidai_prod_cdup.cer` | DS UNIQUE IDENTIFICATION AUTHORITY OF INDIA 4 | Jun  7 10:46:26 2020 GMT |

Expired certificates stay in the list: cards printed in their time are still in use.

To add a new one:

1. Put the file here and identify it by the dates inside it, not by the link text of the page.
2. Print its fingerprint: `openssl x509 -in <file> -noout -fingerprint -sha256` (add `-inform der` if the file is binary).
3. Add `{ file, sha256 }` to `UIDAI_CERTIFICATES` in `src/trust/uidai.ts`.

The bridge does not start when a file differs from its fingerprint.
