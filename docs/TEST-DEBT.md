# Test debt

SPEC tests that belong to built features but are missing. None of these counts as passed.

| ID | Feature | Note |
|---|---|---|
| TA-13 | Genuine documents of DigiLocker | Every layout is tested with invented pages (`digilocker-hsc.test.ts`, `documents.test.ts`, `formats.test.ts`, `layouts.test.ts` in `packages/attest/test`). Open: the project owner confirms them with genuine files, in `private-samples/` with `pnpm --filter @proofpass/attest inspect`, or on the live website |

**Done by hand, not by a test:** V-15 (live website) and TA-05 (real Aadhaar card), both by the project owner; TA-17 (the fixtures are generated twice and compared with git), because the private test keys are not in the repository (DV-41).

**Not needed, the feature is not built (T2 or M5):** TI-08, TI-10 to TI-12, TI-14, TI-17, TI-19, TI-20, TI-22, TP-22, TP-33, TE-09 to TE-11, TE-18, TE-19, TE-27. TE-21 is replaced by TE-33.
