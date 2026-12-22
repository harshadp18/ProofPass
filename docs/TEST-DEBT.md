# Test debt

SPEC tests that belong to built features but are missing. None of these counts as passed.

| ID | Feature | Note |
|---|---|---|
| TA-13 | Real marksheet | A genuine DigiLocker file was checked by the project owner: the signature is valid and the signer is pinned (DV-50). The layout of its text is not supported, so nothing is issued. The next step needs the masked output of `inspect <file.pdf> --layout` |

**Done by hand, not by a test:** V-15 (live website) and TA-05 (real Aadhaar card), both by the project owner; TA-17 (the fixtures are generated twice and compared with git), because the private test keys are not in the repository (DV-41).

**Not needed, the feature is not built (T2 or M5):** TI-08, TI-10 to TI-12, TI-14, TI-17, TI-19, TI-20, TI-22, TP-02, TP-22, TP-33, TE-09 to TE-11, TE-18, TE-19, TE-27, TA-18. TE-21 is replaced by TE-33.
