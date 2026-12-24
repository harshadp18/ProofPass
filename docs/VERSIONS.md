# Versions

Exact versions installed (SPEC §2.4.1). The 14-day rule was checked on 2026-12-22 with `npm view <pkg> time`.

| Item | Version | Notes |
|---|---|---|
| Node.js | >= 22.13 (dev machine 24.15.0) | |
| pnpm | 10.34.10 | |
| typescript | 5.9.3 | |
| zod (all packages) | 4.6.7 | |
| next | 15.5.31 | DV-01 |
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

## Added in v5.0 (V-01)

All published on or before 8 December 2026 (14-day rule, checked 2026-12-22).

| Item | Version | Published | Where |
|---|---|---|---|
| pkijs | 4.0.1 | 2026-10-27 | `packages/attest` |
| asn1js | 4.1.0 | 2026-11-19 | `packages/attest` |
| pdfjs-dist | 6.5.438 | 2026-11-01 | `packages/attest` |
| pdf-lib | 1.17.1 | 2021-11-06 | `packages/attest` (dev, fixtures) |
| qrcode | 1.5.4 | 2024-08-05 | `packages/attest` (dev, fixtures), apps |
| esbuild | 0.28.2 | 2026-08-08 | `apps/extension` (dev) |
| @types/chrome | 0.3.10 | 2026-12-05 | `apps/extension` (dev) |
| jsdom | 31.0.1 | 2026-11-13 | `apps/extension` (dev); needs Node ^22.22.2, ^24.15.0 or >= 26 |
| Docker image | `postgres:16-alpine` | | local database |

## Added in BUILD_PLAN Phase 0

| Item | Version | Published | Where |
|---|---|---|---|
| drizzle-orm | 0.45.4 | 2026-10-08 | platform, issuer |
| drizzle-kit | 0.31.11 | 2026-09-21 | platform, issuer (dev) |
| postgres | 3.4.10 | 2026-11-30 | platform, issuer |
| undici | 7.30.5 | 2026-12-04 | platform |
| @playwright/test | 1.65.2 | 2026-12-01 | platform (dev) |

## Added in Phase 8

| Item | Version | Published | Where |
|---|---|---|---|
| zxing-wasm | 3.1.8 | 2026-11-24 | platform (wallet, DV-51) |
| pdfjs-dist | 6.5.438 | 2026-11-01 | platform (wallet, DV-51) |
| tesseract.js, tesseract.js-core | 7.0.0 | 2025-12-15 | platform (wallet, DV-75), copied to `public/ocr` by the build |
| @tesseract.js-data/eng | 1.0.0 (data `4.0.0_best_int`) | 2023-09-04 | platform (wallet, DV-75), copied to `public/ocr` by the build |
| postcss (override) | 8.5.34 | 2026-11-27 | `next`, build only (DV-58) |

## Dependency audit

`pnpm audit --prod` on 23 December 2026: no known vulnerabilities, after the override of `postcss`.

`pnpm audit` with development tools reports findings in `vitest` (`tinypool`, `@vitest/mocker`), `hardhat` (`zod`, `tmp`) and `drizzle-kit` (`esbuild`). They are not part of any deployment, run only on a developer's computer with the code of this repository, and stay as they are: most fixes need a new major version of the tool.
