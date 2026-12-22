# UIDAI certificates

This folder is empty on purpose until the official files are added. Never add a self-made file.

1. Download the certificates from https://uidai.gov.in/en/data-and-download (the list is in SPEC §5.14.5).
2. Print the fingerprint of each file: `openssl x509 -in <file> -noout -fingerprint -sha256` (add `-inform der` if the file is binary).
3. Add `{ file, sha256 }` for each file to `UIDAI_CERTIFICATES` in `src/trust/uidai.ts`.

The bridge does not start when a file differs from its fingerprint.
