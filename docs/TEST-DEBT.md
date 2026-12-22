# Test debt

SPEC tests that belong to built features but are not written yet (BUILD_PLAN §6). None of these counts as passed. Security items are cleared first in Phase 8.

| ID | Feature | Phase that built it | Note |
|---|---|---|---|
| TI-23 | Issuer audit log actions | 1 | |
| TP-37 | Platform audit log actions | 1 | |
| TP-26 | Security headers and CSP | 1 | |
| TP-30 | Session lifetime, idle timeout | 1 | security |
| — | Logger redaction | 1 | security |
| TI-05 | Expired offer on `nonce` and `redeem` | 2 | `preview` is covered by TI-28 |
| TI-09 | Metadata leaves out COMPROMISED keys | 2 | security |
| TI-15 | Audit rows hold no claim values | 2 | one row per action is asserted in TI-07 |
| TI-08, TI-10 to TI-12, TI-14, TI-17, TI-19, TI-20, TI-22 | T2 features | — | not built |
