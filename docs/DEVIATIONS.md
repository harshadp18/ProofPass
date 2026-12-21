# Deviations from docs/SPEC.md

| # | Date | Area | Deviation | Reason |
|---|---|---|---|---|
| DV-01 | 2026-12-22 | Frontend stack | Imported frontend apps use `next ^15.3.3` and `zod ^3.25`; SPEC §2.4.2 says Next 16 and Zod 4. `packages/core` uses Zod 4. | The UI was built before the version policy was applied. Bump Next and align Zod when apps first import `@proofpass/core` (Phase 6); until then apps do not import core schemas. |
| DV-02 | 2026-12-22 | Spec patches | SPEC v4.2 patched in place with P-1..P-7 (CORS for `GET /docs/:docId`, per-credential `anchor_tx`, conditional LOCKED, `ageOver18:false` is VERIFIED, `challenge` in `auth/me`, `audit_log` CHECKs + key-rotate response, encodings/passphrase 12–128). | Internal spec conflicts found on review. |
| DV-03 | 2026-12-22 | Frontend tests | The frontend's `node:test` files live in root `tests/` and run with `pnpm test:frontend`. | They import `../apps/...` by relative path. |
