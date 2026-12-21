# Traceability (SPEC §12.3)

Status values: `not started`, `in progress`, `done`.

| Item | Spec | Status | Tests |
|---|---|---|---|
| Schemas (IG-2b `schemas-v42`) | §8, §5.2 | done (tag `schemas-v42`) | api.schemas.test.ts |
| Phase 1 core | §5 | done | TC-01..TC-27 (packages/core/test, 118 tests) |
| Phase 2 contract (local) | §6.1–§6.3 | done locally; deploy and verify pending | C-01..C-16 + chain-client (17 tests) |
| Phase 2 chain client | §6.5 | done | packages/chain/test (3), contracts/test/chain-client.ts |
| F-04 passphrase policy (12–128) | §9.4 | core done | TC-25 |

## TC map (packages/core/test)

| TC | File |
|---|---|
| TC-01 | encoding.test.ts |
| TC-02 | keys.test.ts |
| TC-03, TC-04 | sdjwt.issue.test.ts |
| TC-05, TC-07..TC-16 | sdjwt.verify.test.ts |
| TC-06 | sdjwt.verify.test.ts (vectors) |
| TC-17, TC-18, TC-23, TC-24 | status.test.ts |
| TC-19, TC-20, TC-27 | policy.test.ts |
| TC-21 | pop.test.ts |
| TC-22 | sdjwt.interop.test.ts |
| TC-25 | passphrase.test.ts |
| TC-26 | vct.test.ts |
