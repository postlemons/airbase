## 2026-10-18T13:56:21Z
Your identity: worker_m2_1 (Milestone 2 Worker: Schema Migrator, Quota Unlock & Form View)
Your working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/worker_m2_1
Project root: /home/postlemons/Documents/GitHub/airbase

MANDATORY FIRST STEP:
Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md.
Also read:
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_main/PROJECT.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m2_1/handoff.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m2_1/analysis.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m2_2/handoff.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m2_3/handoff.md
- /home/postlemons/Documents/GitHub/airbase/.agents/skills/nestjs-best-practices/SKILL.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

EXCLUSIVE FILE OWNERSHIP:
You own exclusively:
- apps/nestjs-backend/src/features/custom-enterprise/enterprise-schema.sql
- apps/nestjs-backend/src/features/custom-enterprise/enterprise-schema.sql.ts
- apps/nestjs-backend/src/features/custom-enterprise/enterprise-migration.service.ts
- apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts
- apps/nestjs-backend/src/app.module.ts (registration of CustomEnterpriseModule)
- apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts
- packages/core/src/models/view/derivate/form-view-option.schema.ts
- apps/nextjs-app/src/features/custom-enterprise/form/form-url-params.ts
- apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx

SCOPE OF WORK (Milestone 2):
1. PART 1: Database Bootstrap & Idempotent Migrator:
   - Create `apps/nestjs-backend/src/features/custom-enterprise/enterprise-schema.sql` and `enterprise-schema.sql.ts` containing all 31 enterprise tables, the recursive CTE view `v_effective_user_teams`, and 11 indexes per `explorer_m2_1/analysis.md §5`. Ensure 100% idempotency (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE OR REPLACE VIEW`).
   - Create `apps/nestjs-backend/src/features/custom-enterprise/enterprise-migration.service.ts` implementing `OnApplicationBootstrap`. Inject `CUSTOM_KNEX` (with fallback to knex instance via PRISMA_DATABASE_URL). Use dual-mode SQL loading (read file from disk, fall back to embedded `ENTERPRISE_SCHEMA_SQL` constant for Rspack runtime resilience).
   - Create `apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts` exporting `EnterpriseMigrationService`.
   - Register `CustomEnterpriseModule` in `apps/nestjs-backend/src/app.module.ts`.

2. PART 2: Frontend Quota Unlock & Billing Override:
   - In `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts`:
     Override `useBillingLevel` to return `BillingProductLevel.Enterprise` (string `'enterprise'`), giving weight 4 in `UpgradeWrapper.tsx`. Maintain signature compatibility with callers.

3. PART 3: Form View Enhancements:
   - In `packages/core/src/models/view/derivate/form-view-option.schema.ts`:
     Add `redirectUrl: z.string().url().optional().meta({ description: 'The redirect url of the form' })` to `formViewOptionSchema`.
   - Run `export PATH="$HOME/.local/bin:$PATH" && pnpm --filter @teable/core build`.
   - Create `apps/nextjs-app/src/features/custom-enterprise/form/form-url-params.ts`:
     Implement multi-tier field matching (ID, exact name, case-insensitive, normalized slug), URL search params extraction for `prefill_<FieldName>` and `hide_<FieldName>`, and safe redirect handler.
   - Update `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`:
     Extract URL params on mount; populate prefill values into form state; separate rendered fields (visually omitted when marked hide) from submission fields (builds `finalData` including hidden prefilled values); on submit success, if `redirectUrl` is present, redirect via `window.location.assign`.

4. PART 4: Verification Protocol:
   - `export PATH="$HOME/.local/bin:$PATH"`
   - `pnpm --filter @teable/core build`
   - `NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build`
   - `pnpm --filter @teable/backend exec tsc --project tsconfig.build.json --noEmit`
   - `pnpm --filter @teable/app typecheck`
   - `pnpm --filter @teable/backend vitest run --config ./vitest-enterprise-e2e.config.ts test/custom-enterprise/spec-gate1-zero-redis.e2e-spec.ts`
   - `pnpm --filter @teable/backend vitest run --config ./vitest-enterprise-e2e.config.ts test/custom-enterprise/form-view.e2e-spec.ts`
   - `pnpm --filter @teable/app exec vitest run src/features/app/components/billing/UpgradeWrapper.spec.tsx`
   - `pnpm test:e2e:enterprise`

5. Write your complete 5-component handoff report to `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/worker_m2_1/handoff.md`. Include exact commands run and authentic outputs.
Update `progress.md` and notify parent when complete.
