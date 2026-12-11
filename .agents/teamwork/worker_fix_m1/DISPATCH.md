## 2026-10-21T17:27:20Z
[Message] timestamp=2026-10-21T17:27:20Z sender=f21d8388-7db0-4842-afa1-c206284ff0d6 priority=MESSAGE_PRIORITY_HIGH content=You are the M1 Backend Fix Worker (TDD Green Phase).
Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/worker_fix_m1/

MANDATORY: Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md before starting work, focusing on lines 210-252 ("Teamwork Project Prompt — TDD Bug Hunt, Stabilization & Deployment").
Also read:
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_stabilization/PROJECT.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/test_writer_m1/handoff.md
- apps/nestjs-backend/test/custom-enterprise/tdd-bug-hunt.e2e-spec.ts

Objective (TDD Green Phase):
Implement minimal, genuine fixes in backend services, listeners, and controllers so that all 14 tests in `apps/nestjs-backend/test/custom-enterprise/tdd-bug-hunt.e2e-spec.ts` pass, while ensuring all existing 141 tests in the enterprise suite continue to pass with 0 regressions.

Specific Fixes Required:
1. Feature 1 (Automatic Record Revisions):
   - Create `RecordRevisionListener` in `apps/nestjs-backend/src/features/custom-enterprise/listeners/record-revision.listener.ts`.
   - Listen to `Events.TABLE_RECORD_CREATE` ('table.record.create'), `Events.TABLE_RECORD_UPDATE` ('table.record.update'), and `Events.TABLE_RECORD_DELETE` ('table.record.delete').
   - Call `RecordRevisionService.createRevision()` capturing operation, snapshots, changed fields, userId, and userEmail.
   - Register the listener in `CustomEnterpriseModule` (`apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts`).
2. Feature 2 (Canonical Workflow Event Names):
   - In `apps/nestjs-backend/src/features/custom-enterprise/listeners/workflow-trigger.listener.ts`, ensure listeners handle canonical `Events.TABLE_RECORD_CREATE` ('table.record.create') and `Events.TABLE_RECORD_UPDATE` ('table.record.update') alongside existing event names.
3. Feature 3 (Postgres Queue Zombie Row Reaper):
   - In `apps/nestjs-backend/src/features/custom-enterprise/services/activepieces-workflow-engine.service.ts`:
   - In `processNextPendingJobs()`, add logic to identify stale jobs in `custom_automation_queue` where `status = 'PROCESSING'` and `locked_at <= staleThreshold` and `attempts >= max_attempts`, and transition them to `status = 'FAILED'`, updating `error = 'Stale job exceeded maximum retry attempts'`.
4. Feature 4 (Base Snapshot Robustness):
   - In `apps/nestjs-backend/src/features/custom-enterprise/services/base-snapshot.service.ts`:
   - In `verifySnapshotObject()`, catch 404 / NotFound / NoSuchKey errors from `HeadObjectCommand` and return `false` cleanly instead of throwing an unhandled exception.
   - In `restoreBaseSnapshot()`:
     - Wrap the base restore in a PostgreSQL transactional advisory lock (`SELECT pg_advisory_xact_lock(hashtext(?))`).
     - Inspect the current physical table columns using `trx(dbTableName).columnInfo()` before running `batchInsert`, and filter the snapshot rows to retain only columns that currently exist in the database table schema to gracefully handle schema drift.
5. Feature 5 (Airtable Script Sandbox Isolation):
   - In `apps/nestjs-backend/src/features/custom-enterprise/services/activepieces-workflow-engine.service.ts`:
   - In the script sandbox table resolution (`findTable`, `readRecords`, `createRecords`, `updateRecords`, `deleteRecords`), scope `table_meta` queries with `where({ base_id: baseId })`.
   - Reject queries if no matching table is found in the current base (do not fallback to raw arbitrary database table names).
6. Feature 6 (Knex RLS Column Qualification & Null Handling):
   - In `apps/nestjs-backend/src/features/custom-enterprise/services/enterprise-rls.service.ts`:
   - In `wrapView()`, ensure all column references generated in `where()` clauses are qualified with the table alias (`${alias}.${col}`) to avoid PostgreSQL error 42702 (ambiguous column) on table joins.
   - When filtering with `$CURRENT_USER_EMAIL` or other values, if the target value is null, undefined, or empty, use `.whereNull(col)` or correct conditional logic rather than generating invalid SQL `col = NULL`.
7. Feature 7 (Health Check Route Aliases & Enterprise Status):
   - In `apps/nestjs-backend/src/features/health/health.controller.ts`:
   - Add route alias so that `GET /api/health` behaves identically to `GET /health` (e.g. `@Get(['', 'api/health', 'health'])` or `@Controller(['health', 'api/health'])`).
   - Create `GET /api/enterprise/status` endpoint (either in `HealthController` or in `apps/nestjs-backend/src/features/custom-enterprise/controllers/enterprise-admin.controller.ts`) returning `{ status: 'ok', mode: 'enterprise-hybrid', zeroRedis: true, timestamp: ... }`.

Verification:
- Run: `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend test:e2e:enterprise test/custom-enterprise/tdd-bug-hunt.e2e-spec.ts` (all 14 pass!)
- Run: `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend test:e2e:enterprise` (all 155 enterprise tests pass!)
- Run: `PATH="$HOME/.local/bin:$PATH" NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build` (compiles in < 2s with exit code 0)
