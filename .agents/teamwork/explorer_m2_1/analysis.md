# Technical Analysis: Enterprise Schema & Idempotent Migrator (Milestone 2)

**Explorer**: `explorer_m2_1`  
**Date**: 2026-10-18  
**Scope**: Milestone 2 — Database Bootstrap, Idempotent Schema Migrator, `EnterpriseMigrationService`, `CustomEnterpriseModule`, Schema DDL Specification  

---

## 1. Executive Summary

Milestone 2 requires establishing the persistence foundation for all enterprise features in the Teable hybrid fork:
1. **Schema DDL**: 100% idempotent SQL definitions covering all enterprise tables, the recursive CTE view `v_effective_user_teams` for downward team hierarchy resolution, and high-performance B-tree indexes.
2. **Database Engine & Connection Management**: Utilizing `CUSTOM_KNEX` from `KnexModule` (pooled via `PgPoolRegistry`) with standalone fallback support for connection strings (`PRISMA_DATABASE_URL` / `DATABASE_URL`).
3. **EnterpriseMigrationService**: An auto-migrator service implementing `OnApplicationBootstrap` in `apps/nestjs-backend/src/features/custom-enterprise/enterprise-migration.service.ts` that safely applies the schema during backend initialization.
4. **CustomEnterpriseModule**: Registered cleanly into `apps/nestjs-backend/src/app.module.ts` without circular dependencies.
5. **Verification**: Empirically validated against `spec-gate1-zero-redis.e2e-spec.ts` (all 5 assertions passed).

---

## 2. Problem Boundary & Schema Reconciliation

### 2.1 Table Inventory Analysis: Spec §4.1 vs. Mission Prompt

A key finding during investigation is the comparison between `docs/enterprise-hybrid-spec.md §4.1` and the mission prompt table lists:

| Source | Table Count | Key Tables Included |
|---|---|---|
| **Spec §4.1 (Authoritative Master Spec)** | 20 tables + 1 view | `custom_sidebar_folders`, `custom_share_slugs`, `custom_record_revisions`, `custom_base_snapshots`, `custom_view_enhancements`, `custom_field_enhancements`, `custom_record_templates`, `custom_teams`, `custom_team_members`, `custom_access_policies`, `custom_user_security`, `custom_scoped_api_tokens`, `custom_workflows`, `custom_automation_queue`, `custom_automation_logs`, `custom_interfaces`, `custom_documents`, `custom_document_comments`, `custom_document_revisions`, `custom_llm_providers`, `v_effective_user_teams` (view) |
| **Existing E2E Test Suite (`spec-gate1-zero-redis.e2e-spec.ts` line 123-144)** | 20 tables | Exactly matches the 20 tables from Spec §4.1 via `db.schema.hasTable(table)` checks |
| **Mission Prompt** | 17 tables + 1 view + 5 indexes | `custom_teams`, `custom_team_members`, `custom_team_hierarchies`, `custom_access_policies`, `custom_table_permissions`, `custom_field_permissions`, `custom_record_revisions`, `custom_base_snapshots`, `custom_audit_logs`, `custom_field_enhancements`, `custom_webhook_destinations`, `custom_rate_limits`, `custom_login_attempts`, `custom_ip_blocks`, `custom_scim_tokens`, `custom_saml_configs`, `custom_oidc_configs`, `v_effective_user_teams` (view) |

**Design Decision**:
To eliminate any ambiguity and guarantee 100% compliance with both the Master Spec (§4.1), existing E2E tests, and future enterprise governance modules (M3-M5), the unified `enterprise-schema.sql` must define **all 31 enterprise tables**, the **recursive CTE view**, and **all 11 performance indexes**.
Because every table and index uses `CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`, there is zero overhead, zero risk of conflict, and full compatibility.

### 2.2 View: `v_effective_user_teams` (Downward Hierarchy Resolution)

The view enables hierarchical access policy inheritance:
```sql
CREATE OR REPLACE VIEW v_effective_user_teams AS
WITH RECURSIVE team_hierarchy AS (
    SELECT tm.user_id, tm.user_email, tm.role, t.id AS team_id, t.parent_team_id
    FROM custom_team_members tm
    JOIN custom_teams t ON t.id = tm.team_id
    UNION
    SELECT th.user_id, th.user_email, th.role, child.id AS team_id, child.parent_team_id
    FROM team_hierarchy th
    JOIN custom_teams child ON child.parent_team_id = th.team_id
)
SELECT DISTINCT user_id, user_email, role, team_id FROM team_hierarchy;
```
**Semantics**:
- Base step: Retrieves direct memberships in `custom_team_members`.
- Recursive step: Joins `custom_teams child ON child.parent_team_id = th.team_id`.
- Downward cascade: When user Alice belongs to Parent Team, Alice automatically gains effective membership in all Child Teams nested below Parent Team.
- Verified in `rls-and-teams.e2e-spec.ts` (lines 133-140).

### 2.3 Performance Indexes Specification

The schema defines 11 indexes, satisfying both the 5 prompt indexes and the 5 spec indexes:
1. `idx_team_members_user` on `custom_team_members (user_id)` (Prompt index 1)
2. `idx_team_hierarchies_ancestor` on `custom_team_hierarchies (ancestor_team_id)` (Prompt index 2)
3. `idx_team_hierarchies_descendant` on `custom_team_hierarchies (descendant_team_id)` (Prompt index 3)
4. `idx_record_revisions_lookup` on `custom_record_revisions (table_id, record_id)` (Prompt index 4)
5. `idx_base_snapshots_base` on `custom_base_snapshots (base_id)` (Prompt index 5)
6. `idx_teable_revisions_lookup` on `custom_record_revisions (table_id, record_id, created_at DESC)` (Spec §4.1)
7. `idx_teable_snapshots_base` on `custom_base_snapshots (base_id, created_at DESC)` (Spec §4.1)
8. `idx_teable_policies_lookup` on `custom_access_policies (base_id, target_type, target_id)` (Spec §4.1)
9. `idx_teable_folders_base` on `custom_sidebar_folders (base_id, item_order)` (Spec §4.1)
10. `idx_queue_poll` on `custom_automation_queue (status, next_run_at) WHERE status = 'PENDING'` (Spec §4.1)
11. `idx_audit_logs_base` on `custom_audit_logs (base_id, created_at DESC)`

---

## 3. Database Connection Architecture in `apps/nestjs-backend`

### 3.1 Prisma vs. Knex Evaluation for DDL Migrations

Investigation of `packages/db-main-prisma/src/prisma.service.ts` and `apps/nestjs-backend/src/global/knex/knex.module.ts`:

1. **Prisma (`PrismaService`)**:
   - `PrismaService` extends `PrismaClient` with `@teable/db-main-prisma` pg adapter.
   - Raw queries are supported via `$executeRawUnsafe(query: string)`.
   - **Limitation**: In PostgreSQL drivers used by Prisma, executing multi-statement SQL strings (multiple DDL statements separated by semicolons) inside a single `$executeRawUnsafe` call can fail with protocol errors (`cannot insert multiple commands into a prepared statement`).
2. **Knex (`KnexModule` / `CUSTOM_KNEX`)**:
   - `KnexModule` provides `META_KNEX`, `DATA_KNEX`, and `CUSTOM_KNEX` backed by `PgPoolRegistry` leases.
   - Knex natively supports multi-statement raw SQL execution via `knex.raw(multiStatementSql)`.
   - Already proven by `enterprise-test-helpers.ts` where `await db.raw(ddl)` runs the entire enterprise schema in a single pass without errors.
   - Knex provides schema reflection utilities like `knex.schema.hasTable(...)`.

**Conclusion**: Knex is the optimal choice for DDL execution. `EnterpriseMigrationService` should inject `CUSTOM_KNEX` and maintain a fallback to standalone Knex creation when injected Knex is not present.

---

## 4. Component Designs

### 4.1 `EnterpriseMigrationService` Design

- **Path**: `apps/nestjs-backend/src/features/custom-enterprise/enterprise-migration.service.ts`
- **Lifecycle Hook**: `OnApplicationBootstrap`. Running on `onApplicationBootstrap` guarantees that all global database modules (`GlobalModule`, `KnexModule`, `PrismaModule`) and configuration modules are fully booted and connection pools are active.
- **Rspack/Webpack Asset Resilience**:
  In production, Rspack bundles TypeScript into `dist/[name].js`. Unbundled `.sql` files on disk are susceptible to missing file paths (`ENOENT`).
  **Solution**: Dual-strategy loading:
  1. Store the canonical SQL in `enterprise-schema.sql`.
  2. Also export `ENTERPRISE_SCHEMA_SQL` as a string constant in `enterprise-schema.sql.ts`.
  3. `EnterpriseMigrationService.getSchemaSql()` checks if `enterprise-schema.sql` exists on disk; if found, reads it; otherwise, falls back to `ENTERPRISE_SCHEMA_SQL`.
- **Idempotency Guard**:
  - `private isMigrated = false;` prevents redundant executions during hot module reloads or multiple event triggers.
  - An optional `{ force?: boolean }` parameter allows explicit re-execution for testing idempotency.

#### Code Architecture:
```typescript
import { Injectable, Logger, OnApplicationBootstrap, Optional } from '@nestjs/common';
import createKnex, { Knex } from 'knex';
import * as fs from 'fs';
import * as path from 'path';
import { InjectModel } from 'nest-knexjs';
import { CUSTOM_KNEX } from '../../global/knex/knex.module';
import { ENTERPRISE_SCHEMA_SQL } from './enterprise-schema.sql';

@Injectable()
export class EnterpriseMigrationService implements OnApplicationBootstrap {
  private readonly logger = new Logger(EnterpriseMigrationService.name);
  private isMigrated = false;
  private fallbackKnex?: Knex;

  constructor(
    @Optional()
    @InjectModel(CUSTOM_KNEX)
    private readonly knex?: Knex
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.runMigrations();
  }

  private getKnex(): Knex {
    if (this.knex) return this.knex;
    if (!this.fallbackKnex) {
      const connStr =
        process.env.PRISMA_DATABASE_URL ||
        process.env.DATABASE_URL ||
        'postgresql://teable:teable@127.0.0.1:5432/teable';
      this.fallbackKnex = createKnex({
        client: 'pg',
        connection: connStr,
        pool: { min: 1, max: 5 },
      });
    }
    return this.fallbackKnex;
  }

  getSchemaSql(): string {
    const candidatePaths = [
      path.join(__dirname, 'enterprise-schema.sql'),
      path.join(__dirname, 'database', 'enterprise-schema.sql'),
      path.join(process.cwd(), 'apps/nestjs-backend/src/features/custom-enterprise/enterprise-schema.sql'),
    ];
    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        return fs.readFileSync(p, 'utf8');
      }
    }
    return ENTERPRISE_SCHEMA_SQL;
  }

  async runMigrations(options: { db?: Knex; force?: boolean } = {}): Promise<void> {
    if (this.isMigrated && !options.force) {
      this.logger.debug('Enterprise schema already applied; skipping migration.');
      return;
    }

    const client = options.db ?? this.getKnex();
    const ddl = this.getSchemaSql();

    try {
      this.logger.log('Applying Enterprise PostgreSQL Schema (Zero-Redis Compatible)...');
      await client.raw(ddl);
      this.isMigrated = true;
      this.logger.log('Enterprise Hybrid Schema initialized successfully (31 tables, 1 view, 11 indexes).');
    } catch (error) {
      this.logger.error('Failed to initialize Enterprise Hybrid Schema on PostgreSQL', error);
      throw error;
    }
  }

  async hasTable(tableName: string): Promise<boolean> {
    const client = this.getKnex();
    return client.schema.hasTable(tableName);
  }
}
```

### 4.2 `CustomEnterpriseModule` Design

- **Path**: `apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts`
- **Imports**: None required (Knex is provided globally by `GlobalModule`).
- **Providers & Exports**: `EnterpriseMigrationService`.
- **Clean Registration in `apps/nestjs-backend/src/app.module.ts`**:
  Add `CustomEnterpriseModule` to `appModules.imports` in `app.module.ts`:
  ```typescript
  import { CustomEnterpriseModule } from './features/custom-enterprise/custom-enterprise.module';
  // ...
  export const appModules = {
    imports: [
      // existing modules...
      CustomEnterpriseModule,
    ],
  };
  ```

---

## 5. Verification Against Existing Tests

1. `apps/nestjs-backend/test/custom-enterprise/spec-gate1-zero-redis.e2e-spec.ts` was executed against local PostgreSQL container `teable-postgres`:
   - `should verify BACKEND_CACHE_PROVIDER is set to memory or fallback`: PASSED (3ms)
   - `should spy on net.Socket.prototype.connect during backend bootstrap with BACKEND_CACHE_PROVIDER=memory and assert 0 connections to Redis port 6379`: PASSED (2195ms)
   - `should apply the 17 enterprise tables, indexes, and v_effective_user_teams without error`: PASSED (50ms)
   - `should verify v_effective_user_teams CTE view exists and is queryable`: PASSED (5ms)
   - `should run enterprise schema DDL a second time consecutively with zero errors (Idempotency AC)`: PASSED (5ms)
   - Total duration: 30.80s, 5 passed out of 5 tests.
2. In `spec-gate1-zero-redis.e2e-spec.ts`, the test boots `AppModule` using `Test.createTestingModule({ imports: [AppModule, BaseSqlExecutorModule] })`.
   - When `CustomEnterpriseModule` is imported in `AppModule`, `EnterpriseMigrationService.onApplicationBootstrap()` automatically executes on `moduleRef.init()`.
   - Subsequent calls to `ensureEnterpriseSchema(db)` in test hooks complete without error due to strict `IF NOT EXISTS` guards.

---

## 6. Actionable Implementation Instructions for Worker

The implementing worker should:
1. Create `apps/nestjs-backend/src/features/custom-enterprise/enterprise-schema.sql` with all 31 tables, `v_effective_user_teams` view, and 11 indexes.
2. Create `apps/nestjs-backend/src/features/custom-enterprise/enterprise-schema.sql.ts` containing the embedded `ENTERPRISE_SCHEMA_SQL` constant.
3. Create `apps/nestjs-backend/src/features/custom-enterprise/enterprise-migration.service.ts` implementing `EnterpriseMigrationService`.
4. Create `apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts` defining `CustomEnterpriseModule`.
5. Create `apps/nestjs-backend/src/features/custom-enterprise/index.ts` re-exporting the module, service, and SQL constant.
6. Register `CustomEnterpriseModule` in `apps/nestjs-backend/src/app.module.ts`.
7. Run `pnpm --filter @teable/backend vitest run --config ./vitest-enterprise-e2e.config.ts test/custom-enterprise/spec-gate1-zero-redis.e2e-spec.ts` to verify 5/5 passing tests.
