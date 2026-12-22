# UI inventory (BUILD_PLAN §3.2)

**Design source:** the sibling folder `proofpass frontend` (mockups in `pngs/`, screens in `apps/`). Its `apps/*/src` was identical to this repository on 22 December 2026, so the built screens are the design. Where a mockup and the built screen differ (the mockups are older: portal sidebar, one institution), the built screen wins. `docs/FRONTEND_PLAN.md` does not exist (DV-15).

Baseline screenshots (mock mode, 1440×900 and 390×844): `.ui-baseline/mock/` (not in git), made with `apps/platform/scripts/ui-shots.mts`.

## Platform

| Design file | Route | Status | Phase |
|---|---|---|---|
| `B-landing/page-1,2` | `/` | BUILT | 4 |
| `C-wallet/page-01,02` | `/wallet/setup` | BUILT | 4 |
| `C-wallet/page-03..05` | `/wallet/unlock` | BUILT | 4 |
| `C-wallet/page-06..09` | `/wallet` | BUILT | 4 |
| `C-wallet/page-10,11` | `/wallet/offer` | BUILT | 4 |
| `C-wallet/page-12..14` | `/wallet/scan` | BUILT | 4 |
| `C-wallet/page-15..19` | `/wallet/r/[requestId]` | BUILT | 4 |
| `C-wallet/page-20,21` | `/wallet/credentials/[id]` | BUILT | 4 |
| `C-wallet/page-22,23` | `/wallet/activity` | BUILT | 4 |
| `C-wallet/page-24,25` | `/wallet/settings` | BUILT | 4 |
| built screen | `/wallet/paper` | BUILT (T2, link hidden) | — |
| — | `/wallet/document` | NO DESIGN; closest screen `/wallet/offer` | 6 |
| — | `/wallet/ext-done` | NO DESIGN; closest screen: the "Shared" state of `/wallet/r/[requestId]` | 5 |
| `D-verifier/page-01,02` | `/verify/login` | BUILT | 4 |
| `D-verifier/page-03,04` | `/verify/signup` | BUILT (T2, link hidden) | — |
| `D-verifier/page-05,06` | `/verify` | BUILT | 4 |
| `D-verifier/page-07..13` | `/verify/requests/[id]` | BUILT | 4 |
| `D-verifier/page-14,15` | `/verify/domain` | BUILT (T2, link hidden) | — |
| built screen | `/verify/history` | BUILT (T2, link hidden) | — |
| built screen | `/verify/api-keys` | BUILT | 5 |
| `E-admin/page-1,2` | `/admin/login` | BUILT | 4 |
| `E-admin/page-3,4` | `/admin` | BUILT | 4 |
| `E-admin/page-5,6` | `/admin/issuers/new` | BUILT | 4 |
| built screen | `/offline` | BUILT | — |

## Issuer (College)

| Design file | Route | Status | Phase |
|---|---|---|---|
| `F-issuer/page-1,2` | `/login` | BUILT | 4 |
| `F-issuer/page-3,4` | `/` | BUILT | 4 |
| `F-issuer/page-5,6` | `/issue` | BUILT | 4 |
| `F-issuer/page-7..9` | `/credentials/[id]` | BUILT | 4 |
| — | `/keys` | NO DESIGN (T2) | — |
| built screen | `/d/[docId]` | BUILT (T2, link hidden) | — |
| — | Bridge portal: `/login`, `/`, `/credentials/[id]` | NO DESIGN; reuses the College portal screens | 6 |

## Partner and extension

| Design file | Route | Status | Phase |
|---|---|---|---|
| built screen | partner `/` | BUILT (to reduce to one page, V-14) | 5 |
| — | extension button and page message | NO DESIGN; uses the button and banner tokens | 5 |
