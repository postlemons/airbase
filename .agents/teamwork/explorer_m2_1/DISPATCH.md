## 2026-10-18T13:45:21Z
Your identity: explorer_m2_1 (Milestone 2 Explorer: Schema & Idempotent Migrator)
Your working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m2_1
Project root: /home/postlemons/Documents/GitHub/airbase

MANDATORY FIRST STEP:
Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md.
Also read:
- /home/postlemons/Documents/GitHub/airbase/docs/enterprise-hybrid-spec.md §4.1
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_main/PROJECT.md
- /home/postlemons/Documents/GitHub/airbase/.agents/skills/nestjs-best-practices/SKILL.md

MISSION:
Investigate and design the database bootstrap and auto-migrator for Milestone 2:
1. Examine the SQL schema definitions from `docs/enterprise-hybrid-spec.md §4.1`:
   - 17 enterprise tables: `custom_teams`, `custom_team_members`, `custom_team_hierarchies`, `custom_access_policies`, `custom_table_permissions`, `custom_field_permissions`, `custom_record_revisions`, `custom_base_snapshots`, `custom_audit_logs`, `custom_field_enhancements`, `custom_webhook_destinations`, `custom_rate_limits`, `custom_login_attempts`, `custom_ip_blocks`, `custom_scim_tokens`, `custom_saml_configs`, `custom_oidc_configs`.
   - The recursive CTE view `v_effective_user_teams` for downward team hierarchy resolution.
   - 5 performance indexes:
     - `idx_team_members_user` on `custom_team_members(user_id)`
     - `idx_team_hierarchies_ancestor` on `custom_team_hierarchies(ancestor_team_id)`
     - `idx_team_hierarchies_descendant` on `custom_team_hierarchies(descendant_team_id)`
     - `idx_record_revisions_lookup` on `custom_record_revisions(table_id, record_id)`
     - `idx_base_snapshots_base` on `custom_base_snapshots(base_id)`
2. Investigate how database connections are managed in `apps/nestjs-backend`:
   - Check `PrismaService` (`apps/nestjs-backend/src/prisma/prisma.service.ts` or equivalent) and how raw SQL queries are run (`$executeRawUnsafe`).
   - Check if Knex is available in backend for executing DDL migrations.
3. Design `EnterpriseMigrationService`:
   - File path: `apps/nestjs-backend/src/features/custom-enterprise/enterprise-migration.service.ts`.
   - How it hooks into `OnApplicationBootstrap` (or `onModuleInit`).
   - How it reads or bundles the SQL script (e.g. `enterprise-schema.sql` located in `custom-enterprise/` or as embedded SQL).
   - Ensure 100% idempotency: executing the migrator N times must never fail or corrupt existing data (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE OR REPLACE VIEW`).
4. Design `CustomEnterpriseModule`:
   - File path: `apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts`.
   - Provide `EnterpriseMigrationService`.
   - Register cleanly in `apps/nestjs-backend/src/app.module.ts`.
5. Check compatibility with existing test:
   - `apps/nestjs-backend/test/custom-enterprise/spec-gate1-zero-redis.e2e-spec.ts`.
6. Write your analysis to `analysis.md` and complete your handoff report in `handoff.md`.
Update `progress.md` with timestamps and notify parent when complete.
