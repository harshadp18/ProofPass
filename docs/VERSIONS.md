# Versions

Exact versions installed (SPEC §2.4.1). The 14-day rule was checked on 2026-12-22 with `npm view <pkg> time`.

| Item | Version | Notes |
|---|---|---|
| Node.js | >= 22.13 (dev machine 24.15.0) | |
| pnpm | 10.34.10 | |
| typescript | 5.9.3 | |
| zod (`packages/core`) | 4.x (resolved 4.6.7) | apps still on 3.25 (DV-01) |
| jose | 6.3.1 | |
| viem | 2.58.10 | |
| vitest | 3.2.7 | |
| hardhat | 3.24.0 | DV-07 |
| @nomicfoundation/hardhat-toolbox-viem | 5.0.7 | |
| @nomicfoundation/hardhat-ignition | 3.1.11 | |
| @nomicfoundation/hardhat-viem | 3.1.1 | |
| @nomicfoundation/hardhat-viem-assertions | 3.1.6 | |
| @nomicfoundation/hardhat-network-helpers | 3.0.12 | |
| @nomicfoundation/hardhat-node-test-runner | 3.1.3 | |
| @openzeppelin/contracts | 5.6.1 | |
| solc | 0.8.28 | optimizer 200 runs, evm `cancun` |
| @sd-jwt/sd-jwt-vc | 0.25.1 | dev dependency, interop tests only (DV-04) |
| Token Status List draft | **draft-ietf-oauth-status-list-22** (15 Dec 2026) | S-PIN, DV-05 |
| SD-JWT VC draft (library's target) | draft 23 | per @sd-jwt/sd-jwt-vc docs |
