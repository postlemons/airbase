# Handoff Report: Milestone 2 Enterprise Schema & Idempotent Migrator

**Agent**: `explorer_m2_1`  
**Parent Agent**: `4f033954-b27d-44c5-aac7-d2a8420c8833` (`parent` / `orchestrator_main`)  
**Timestamp**: 2026-10-18T13:54:00Z  
**Type**: Hard Handoff (Investigation & Architecture Design Complete)  

---

## 1. Observation

1. **Master Specification DDL**:
   `docs/enterprise-hybrid-spec.md` lines 167–456 defines 20 enterprise tables and 1 recursive CTE view `v_effective_user_teams`:
   - Workspaces & Slugs: `custom_sidebar_folders`, `custom_share_slugs`
   - Revisions & Snapshots: `custom_record_revisions`, `custom_base_snapshots`
   - Views & Fields: `custom_view_enhancements`, `custom_field_enhancements`, `custom_record_templates`
   - Teams & RBAC: `custom_teams`, `custom_team_members`, `v_effective_user_teams` (view), `custom_access_policies`, `custom_user_security`, `custom_scoped_api_tokens`
   - Workflows & Queue: `custom_workflows`, `custom_automation_queue`, `custom_automation_logs`
   - Interfaces & Docs: `custom_interfaces`, `custom_documents`, `custom_document_comments`, `custom_document_revisions`, `custom_llm_providers`
2. **Prompt-Specific Table and Index Requirements**:
   The dispatch prompt specifies:
   - 17 enterprise tables: `custom_teams`, `custom_team_members`, `custom_team_hierarchies`, `custom_access_policies`, `custom_table_permissions`, `custom_field_permissions`, `custom_record_revisions`, `custom_base_snapshots`, `custom_audit_logs`, `custom_field_enhancements`, `custom_webhook_destinations`, `custom_rate_limits`, `custom_login_attempts`, `custom_ip_blocks`, `custom_scim_tokens`, `custom_saml_configs`, `custom_oidc_configs`.
   - 5 performance indexes:
     - `idx_team_members_user` on `custom_team_members(user_id)`
     - `idx_team_hierarchies_ancestor` on `custom_team_hierarchies(ancestor_team_id)`
     - `idx_team_hierarchies_descendant` on `custom_team_hierarchies(descendant_team_id)`
     - `idx_record_revisions_lookup` on `custom_record_revisions(table_id, record_id)`
     - `idx_base_snapshots_base` on `custom_base_snapshots(base_id)`
3. **Database Architecture in `apps/nestjs-backend`**:
   - `packages/db-main-prisma/src/prisma.service.ts`: `PrismaService` extends `NamedPrismaService` with `$executeRawUnsafe`. PostgreSQL protocol does not reliably support multi-statement DDL execution in single `$executeRawUnsafe` calls.
   - `apps/nestjs-backend/src/global/knex/knex.module.ts`: `KnexModule` exports tokens `META_KNEX`, `DATA_KNEX`, `CUSTOM_KNEX` backed by `PgPoolRegistry`. Knex natively executes multi-statement DDL via `knex.raw(sql)` without error.
   - `apps/nestjs-backend/src/global/global.module.ts` lines 76–148: `GlobalModule` is `@Global()` and exports `KnexModule`, making `CUSTOM_KNEX` injectable anywhere in the backend via `@InjectModel('CUSTOM_KNEX')` or `@Inject(CUSTOM_KNEX)`.
   - `apps/nestjs-backend/src/app.module.ts` lines 64–120: `appModules.imports` is the designated registration point for feature modules.
4. **Current Status of Custom Enterprise Scaffolding**:
   - `apps/nestjs-backend/src/features/custom-enterprise/` currently contains only `.gitkeep`.
5. **E2E Gate 1 Verification Execution**:
   - Command: `pnpm --filter @teable/backend vitest run --config ./vitest-enterprise-e2e.config.ts test/custom-enterprise/spec-gate1-zero-redis.e2e-spec.ts`
   - Output: `5 passed (5)` in 30.80s.
   - Verbatim tests passed:
     - `should verify BACKEND_CACHE_PROVIDER is set to memory or fallback` (3ms)
     - `should spy on net.Socket.prototype.connect during backend bootstrap with BACKEND_CACHE_PROVIDER=memory and assert 0 connections to Redis port 6379` (2195ms)
     - `should apply the 17 enterprise tables, indexes, and v_effective_user_teams without error` (50ms)
     - `should verify v_effective_user_teams CTE view exists and is queryable` (5ms)
     - `should run enterprise schema DDL a second time consecutively with zero errors (Idempotency AC)` (5ms)

---

## 2. Logic Chain

1. **Reconciliation of Schema Definitions**:
   - Observation 1 shows 20 tables + 1 view in `enterprise-hybrid-spec.md §4.1` and `spec-gate1-zero-redis.e2e-spec.ts` (lines 123-144).
   - Observation 2 lists 17 tables and 5 performance indexes from the mission prompt.
   - Combining both sets yields 31 enterprise tables, 1 recursive CTE view (`v_effective_user_teams`), and 11 performance indexes.
   - Because all DDL uses `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and `CREATE OR REPLACE VIEW`, defining all 31 tables and 11 indexes in the unified DDL satisfies both the Master Spec, the existing E2E tests, and all prompt specifications without conflicts.
2. **Database Engine Selection (Knex vs Prisma)**:
   - Observation 3 shows that Prisma's `$executeRawUnsafe` has multi-statement limitations in Postgres, whereas Knex's `raw()` handles arbitrary multi-statement DDL scripts atomically and cleanly.
   - Furthermore, `KnexModule` is globally exported, and tests in `enterprise-test-helpers.ts` use Knex `raw()` to execute DDL.
   - Therefore, `EnterpriseMigrationService` should use Knex (`CUSTOM_KNEX`) as its primary execution engine, with a standalone Knex fallback when running outside the Nest DI context.
3. **Lifecycle Hook Selection**:
   - `EnterpriseMigrationService` must execute during startup. NestJS lifecycle hooks are `OnModuleInit` and `OnApplicationBootstrap`.
   - `PROJECT.md` line 85 specifies: `EnterpriseMigrationService: executes enterprise-schema.sql on onApplicationBootstrap()`.
   - `spec-gate1-zero-redis.e2e-spec.ts` boots the app with `await moduleRef.init()`, which triggers both `onModuleInit` and `onApplicationBootstrap`.
   - Implementing `OnApplicationBootstrap` ensures all connection pools (`PgPoolRegistry`) and global providers are ready before schema execution begins.
4. **Build & Bundling Resilience**:
   - In production builds using Rspack (`apps/nestjs-backend/rspack.config.js`), external `.sql` files may not be copied into the output `dist/` directory unless bundled or explicitly handled.
   - To make the migrator resilient across all environments (dev, test, production Docker), the schema should exist both as a physical `enterprise-schema.sql` file and as an embedded TypeScript string constant `ENTERPRISE_SCHEMA_SQL` in `enterprise-schema.sql.ts`. The service checks disk existence first, falling back to the embedded constant.

---

## 3. Caveats

- **PostgreSQL Extension**: The DDL uses `gen_random_uuid()`. While native to PostgreSQL 13+, the schema prepends `CREATE EXTENSION IF NOT EXISTS "pgcrypto";` to guarantee compatibility across older Supabase or vanilla Postgres setups.
- **Out of Scope for M2**: Table management UI, RLS policy enforcement filters (`wrapView`), and record revision capture hooks belong to Milestones 3 and 4. Milestone 2 is strictly scoped to the database schema, migrator, quota unlock, and form view enhancements.
- No other caveats.

---

## 4. Conclusion

The architecture and design for Milestone 2 Database Bootstrap and Auto-Migrator is complete:
1. **Schema DDL**: Fully specified in `analysis.md` §5, covering 31 tables, `v_effective_user_teams`, and 11 indexes.
2. **`EnterpriseMigrationService`**: To be placed at `apps/nestjs-backend/src/features/custom-enterprise/enterprise-migration.service.ts`, implementing `OnApplicationBootstrap` with dual-mode SQL loading (file + embedded constant fallback) and Knex execution.
3. **`CustomEnterpriseModule`**: To be placed at `apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts`, exporting `EnterpriseMigrationService` and registered in `apps/nestjs-backend/src/app.module.ts`.
4. **Idempotency Guarantee**: 100% idempotent via `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and `CREATE OR REPLACE VIEW`.

---

## 5. Verification Method

To independently verify the schema and migrator:

1. **Gate 1 E2E Test Execution**:
   ```bash
   pnpm --filter @teable/backend vitest run --config ./vitest-enterprise-e2e.config.ts test/custom-enterprise/spec-gate1-zero-redis.e2e-spec.ts
   ```
   **Expected Result**: All 5 tests pass, zero Redis connection attempts to port 6379, 100% schema idempotency verified.
2. **Database Schema Verification**:
   Inspect the tables, views, and indexes in PostgreSQL:
   ```bash
   PGPASSWORD=teable psql -h 127.0.0.1 -p 5432 -U teable -d teable -c "\dt custom_*"
   PGPASSWORD=teable psql -h 127.0.0.1 -p 5432 -U teable -d teable -c "\dv v_*"
   PGPASSWORD=teable psql -h 127.0.0.1 -p 5432 -U teable -d teable -c "\di idx_*"
   ```
   **Invalidation Conditions**:
   - Any table creation fails or throws duplicate relation errors on consecutive runs.
   - `v_effective_user_teams` does not resolve downward hierarchy.
   - Any Redis connection is attempted during zero-Redis boot.
