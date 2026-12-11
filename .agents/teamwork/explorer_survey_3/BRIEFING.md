# BRIEFING — 2026-10-17T23:33:00Z

## Mission
Investigate Teable architecture and identify exact integration touchpoints for all Run 1 requirements (infrastructure, custom enterprise extension points, form view, field types, security/revisions/snapshots).

## 🔒 My Identity
- Archetype: explorer
- Roles: Architecture & Integration Explorer
- Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_3
- Original parent: 4f033954-b27d-44c5-aac7-d2a8420c8833
- Milestone: Run 1 Architecture & Integration Survey

## 🔒 Key Constraints
- Read-only investigation — do NOT implement
- Scope limited to Run 1 architecture touchpoints: Infrastructure (cache/storage/db), Custom Enterprise extension points, Form View, Field Types, Security/Revisions/Snapshots.
- Write analysis.md, handoff.md, progress.md in working directory.

## Current Parent
- Conversation ID: 4f033954-b27d-44c5-aac7-d2a8420c8833
- Updated: 2026-10-17T23:18:33Z

## Investigation State
- **Explored paths**:
  - `apps/nestjs-backend/src/configs/{cache.config.ts, storage.ts, env.validation.schema.ts}`
  - `apps/nestjs-backend/src/cache/{cache.provider.ts, cache.service.ts}`
  - `apps/nestjs-backend/src/share-db/share-db.service.ts`
  - `apps/nestjs-backend/src/app.module.ts`
  - `packages/db-main-prisma/src/{prisma.service.ts, pg-pool-registry.ts, prisma-pg-adapter.ts}`
  - `apps/nestjs-backend/src/global/knex/knex.module.ts`
  - `apps/nextjs-app/src/features/app/hooks/{useBillingLevel.ts, useIsEE.ts, useBillingLevelConfig.ts}`
  - `apps/nextjs-app/src/features/app/components/billing/UpgradeWrapper.tsx`
  - `packages/core/src/models/view/derivate/form-view-option.schema.ts`
  - `apps/nextjs-app/src/features/app/blocks/view/form/components/{FromBody.tsx, FormField.tsx, FormPreviewer.tsx}`
  - `apps/nextjs-app/src/features/app/blocks/view/form/FormViewBase.tsx`
  - `apps/nextjs-app/src/features/app/blocks/share/view/component/form/FormViewBase.tsx`
  - `packages/core/src/models/field/{constant.ts, show-as/}`
  - `packages/sdk/src/components/cell-value/CellValue.tsx`
  - `apps/nestjs-backend/src/features/record/typecast.validate.ts`
  - `apps/nestjs-backend/src/features/record/record-modify/{record-create.service.ts, record-update.service.ts, record-delete.service.ts, record-modify.shared.service.ts}`
  - `apps/nestjs-backend/src/features/record/record.service.ts`
  - `apps/nestjs-backend/src/features/record/record-permission.service.ts`
  - `apps/nestjs-backend/src/features/record/open-api/record-open-api.controller.ts`
  - `apps/nestjs-backend/src/features/aggregation/open-api/aggregation-open-api.controller.ts`
  - `apps/nestjs-backend/src/features/share/share.controller.ts`
- **Key findings**:
  - Identified zero-Redis boot conflict in upstream Teable: Joi `.required()` on `BACKEND_CACHE_REDIS_URI` and unconditional `BullModule.forRootAsync` connection. Formulated exact fixes.
  - Identified critical `useBillingLevel` deviation: returning an object fails `isLevelSufficient` weight comparison in `UpgradeWrapper.tsx`. Must return `BillingProductLevel.Enterprise` (`'enterprise'`).
  - Identified universal RLS choke point: `RecordPermissionService.wrapView` is called by every query path in Teable (`getRecords`, `getRecord`, `getDocIds`, socket snapshots, aggregations).
  - Validated Cloudflare R2 S3 compatibility, database connection pooling via `PgPoolRegistry`, form view options schema strictness, and revision capture mechanisms.
- **Unexplored areas**: None for Run 1 scope.

## Key Decisions Made
- Completed deep inspection of Teable `develop` branch.
- Documented all exact file touchpoints and line numbers in analysis.md and handoff.md.

## Artifact Index
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_3/DISPATCH.md — Incoming task dispatch
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_3/BRIEFING.md — Persistent state
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_3/progress.md — Progress log
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_3/analysis.md — Comprehensive architecture & touchpoint analysis report
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_3/handoff.md — 5-component handoff report
