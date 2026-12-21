# ProofPass — instructions for Claude Code

Authoritative spec: docs/SPEC.md (v4.2). Read the section for the current task before writing code. Frontend detail: docs/FRONTEND_PLAN.md.

## Rules
- Follow docs/SPEC.md exactly. Decisions in §0.3 are final. Record any unavoidable deviation in docs/DEVIATIONS.md.
- Build the minimum complete demonstration (§1.1) first, then P1 in the order of §13.2. P2 features only after Phase 8 passes.
- Keep docs/TRACEABILITY.md current; a feature is done only when its tests pass.
- Only edit folders your developer owns (§13.1) unless told otherwise.
- Work phase by phase (§13). Run the phase's exit checks before moving on. Commit as `phase-N: <summary>`.
- TypeScript strict. Validate every API input with the shared Zod schemas in packages/core/src/api.
- Never log or return secrets, nonces, offer/claim codes, credentials or presentations. Use server/log.ts.
- Never add a dependency not listed in SPEC §2.4.2.
- Security checks (signature, holder binding, issuer trust, validity, status, one-time use) are never configurable.
- Never add inline scripts without the CSP nonce; never use dangerouslySetInnerHTML.
- Every new core function gets a unit test in the same change.

## Commands
- Install: pnpm install
- DB: docker compose up -d
- Core tests: pnpm --filter @proofpass/core test
- Contract tests: pnpm --filter @proofpass/contracts test
- Integration: pnpm --filter @proofpass/issuer test:int ; pnpm --filter @proofpass/platform test:int
- E2E: pnpm --filter @proofpass/platform e2e
- Dev: pnpm dev (platform on :3000, College issuer on :3001, partner on :3002); extra issuers: pnpm --filter @proofpass/issuer dev:corp (:3003), dev:club (:3004)

## Task size
Do one endpoint, one screen or one core module per task, with its tests.

## Project-specific (this repo)
- Frontend UI (`apps/*/src/app/**/page.tsx`, `apps/*/src/components/**`, `apps/*/public/**`) is finished: do not restyle or refactor it. Ask before touching a UI file for backend wiring.
- Windows PowerShell: chain with `;`, not `&&`.
- Passphrase policy is 12–128 characters (spec patch P-7).
- Spec patches P-1..P-7 are in docs/SPEC.md (search "P-1" … "P-7").
