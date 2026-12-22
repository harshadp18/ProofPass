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
| TP-08 | Issuer suspended onchain | 3 | security; the state change itself is asserted in TP-01 |
| TP-10 | RETIRED key rules | 3 | security |
| TP-18, TP-46 | Housekeeping on the platform | 3 | expiry on read is tested |
| TP-19 | Body and presentation size limits | 3 | security |
| TP-21 | No secret in the log during a verification | 3 | security |
| TP-24, TP-25 | Busy lock, expired lock | 3 | the lock itself is tested in TP-14 |
| TP-28, TP-29 | Audit rows of verifier actions, demo reset | 3 | |
| TE-01, TE-06, TE-12, TE-15, TE-17 | Wallet lock and unlock, decline, receipts, deleted database, first-time flow | 4 | seen working in a browser on 22 December; TE-02 covers most of TE-17 |
| TX-02 | Untrusted click | 5 | security; asserted inside TE-22 |
| TX-04, TX-07, TX-09 | One finish, site tab moved, wallet tab closed | 5 | the main case of each is asserted in the TX-03 tests |
| TX-08 | Adapter with zero, two or date gates | 5 | the good case is TE-22 |
| TX-12 | Worker stopped during a flow | 5 | state is only in `storage.session` |
| TP-45 | System verifier: no user, no key, `site_origin` cleared after 24 h | 5 | the 403 when suspended is asserted |
| TA-05 | Real Aadhaar QR | 6 | manual and optional; needs the UIDAI certificates |
| TA-06 | Pinned certificate files | 6 | security; a wrong fingerprint stops the startup in code, but no certificate is pinned yet |
| TA-17 | Fixtures byte-identical when generated twice | 6 | checked by hand on 22 December |
| TA-19 | The package writes nothing to console, disk or network | 6 | security; TI-25 covers the console for the bridge |
| TI-29 | Bridge credential: revoke sets the bit, row found by id only | 6 | security; the bridge portal revokes in a browser |
| TI-26 (PDF part) | PDF size and type limits | 7 | comes with the marksheet route |
