# BRIEFING — 2026-10-18T13:56:00Z

## Mission
Investigate frontend billing level override (`useBillingLevel.ts`), callers like `UpgradeWrapper.tsx`, backend quota guards / self-hosted behavior, and formulate precise modification to unlock all enterprise features.

## 🔒 My Identity
- Archetype: explorer
- Roles: investigator, analyzer, synthesizer
- Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m2_2
- Original parent: 4f033954-b27d-44c5-aac7-d2a8420c8833
- Milestone: Milestone 2: Enterprise Hybrid Backend & Billing Hook (Subtask 2: Quota Unlock & Billing Hook)

## 🔒 Key Constraints
- Read-only investigation — do NOT implement / modify source code
- Files for content delivery, Messages for coordination
- Return string `'enterprise'` (`BillingProductLevel.Enterprise`) from `useBillingLevel`
- Write only to `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m2_2/`

## Current Parent
- Conversation ID: 4f033954-b27d-44c5-aac7-d2a8420c8833
- Updated: 2026-10-18T13:56:00Z

## Investigation State
- **Explored paths**:
  - `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts`
  - `packages/openapi/src/billing/subscription/get-subscription-summary.ts`
  - `apps/nextjs-app/src/features/app/components/billing/UpgradeWrapper.tsx`
  - `apps/nextjs-app/src/features/app/components/billing/UpgradeWrapper.spec.tsx`
  - `apps/nextjs-app/src/features/app/hooks/useSeatConfirm.ts`
  - `apps/nextjs-app/src/features/app/components/billing/LevelWithUpgrade.tsx`
  - `apps/nextjs-app/src/features/app/hooks/useBillingLevelConfig.ts`
  - `apps/nextjs-app/src/features/app/blocks/base/base-side-bar/BasePageRouter.tsx`
  - `apps/nestjs-backend` quota/billing guards (found zero backend billing gates)
  - `packages/v2/core/src/domain/shared/TableDataSafetyLimits.ts`
  - `packages/v2/adapter-repository-postgres/src/repositories/PostgresTableRowLimitPlugin.ts`
- **Key findings**:
  - `BillingProductLevel` is a string enum in `@teable/openapi`: `'free'`, `'pro'`, `'business'`, `'enterprise'`.
  - `useBillingLevel()` must return `BillingProductLevel.Enterprise` (string `'enterprise'`), NOT an object.
  - Returning an object breaks `UpgradeWrapper.tsx:40-48` `getBillingLevelWeight()`, dropping weight to 0 and locking features.
  - Returning `'enterprise'` assigns weight 4, satisfying all targets (`Pro` = 2, `Business` = 3, `Enterprise` = 4), which sets `needsUpgrade = false` and `badge = null`.
  - Self-hosted backend has zero billing middleware, no Stripe code, and unbounded row limits.
- **Unexplored areas**: None within scope of Milestone 2 Subtask 2.

## Key Decisions Made
- Formulated exact drop-in replacement for `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts`.
- Documented `isCommunity` / `NEXT_BUILD_ENV_EDITION=EE` relationship in caveats.
- Completed `analysis.md` and `handoff.md`.

## Artifact Index
- DISPATCH.md — incoming dispatch records
- progress.md — liveness heartbeat and step tracking
- analysis.md — deep investigation findings
- handoff.md — 5-component handoff report
