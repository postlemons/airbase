# Backend Architecture Technical Survey Report: Requirement R1

**Author:** Backend Architecture Explorer  
**Date:** 2026-10-21  
**Target Requirement:** R1 — TDD-Driven Backend Bug Hunting & Hardening (Zero-Redis Queue, Outbox Relays, Snapshot/Restoration, Concurrency Race Conditions, and TDD Seams)

---

## 1. Executive Summary

An exhaustive technical survey was conducted across the backend codebase (`@teable/backend` in `apps/nestjs-backend/`) focusing on Requirement R1. The backend implements a hybrid architecture supporting zero-Redis operation (Supabase Postgres + Cloudflare R2) and optional Redis clustering. 

Key survey highlights:
- **Zero-Redis Queue & Outbox Systems**: Two distinct queue systems exist. The custom enterprise automation queue (`custom_automation_queue`) uses native PostgreSQL `FOR UPDATE SKIP LOCKED` polling with exponential backoff. The core V2 domain event and computed outbox relays operate via periodic database polling (`DomainEventOutboxRelayService` every 5s) and `BullRedisMock` to prevent Redis socket attempts during boot while falling back to in-memory event emitters.
- **Critical Edge-Case Bugs & Race Conditions Identified**:
  1. **Record Revision Event Disconnect**: `RecordRevisionService` is completely disconnected from core record create/update/delete events. No revisions are automatically created when mutating records through the REST API.
  2. **Workflow Event Name Mismatch**: `WorkflowTriggerListener` listens to `'record.create'` and `'record.update'`, whereas Teable emits `Events.TABLE_RECORD_CREATE` (`'table.record.create'`) and `Events.TABLE_RECORD_UPDATE` (`'table.record.update'`), preventing automated workflow triggers from firing.
  3. **Queue Poison-Pill / Zombie Row Leak**: If a worker crashes on its final allowed attempt (`attempts >= max_attempts`), the job remains permanently locked in `status = 'PROCESSING'` because the reclamation query requires `attempts < max_attempts`.
  4. **Snapshot Restoration Concurrency Race & Table Wipe**: `restoreBaseSnapshot` performs non-locked deletes and batch inserts across tables. Concurrent API writes during restore can corrupt data. In addition, `restoreBaseSnapshot` does not prune newly created tables and fails if columns were dropped since snapshot creation.
  5. **Snapshot Verification Unhandled 404**: `BaseSnapshotService.verifySnapshotObject` executes `HeadObjectCommand` without catching 404 errors, causing unhandled 500 exceptions when objects are missing.
  6. **Airtable Script Cross-Base Data Leak & SQL Injection**: Sandbox allows querying and mutating tables across bases without `base_id` validation and allows arbitrary table modifications if `tableMeta` is missing.
  7. **RLS Knex Ambiguous Column / Null Bugs**: In `EnterpriseRlsService`, where clauses lack table qualification (`mainTableAlias`), causing PostgreSQL `42702 ambiguous column` errors on joined views, and comparisons against null evaluate to `col = NULL` (which never matches).
- **Test Coverage & TDD Seams**: 13 enterprise E2E test suites (141 tests) pass in `vitest-enterprise-e2e.config.ts`. Clear harness seams exist at the `EnterpriseDbService` Knex layer, `RecordPermissionService.wrapView` universal choke point, `ActivepiecesWorkflowEngineService` queue polling layer, and `BaseSnapshotService.setS3Client` mock seam.

---

## 2. Zero-Redis Postgres Queue & Outbox Relays Architecture

### 2.1 Custom Enterprise Automation Queue (`custom_automation_queue`)
- **File**: `apps/nestjs-backend/src/features/custom-enterprise/services/activepieces-workflow-engine.service.ts`
- **Database Table**: `custom_automation_queue` defined in `apps/nestjs-backend/src/features/custom-enterprise/enterprise-schema.sql` (lines 312–328)
- **Key Columns**: `id UUID`, `workflow_id UUID`, `base_id VARCHAR(128)`, `trigger_payload JSONB`, `status VARCHAR(32) ('PENDING'|'PROCESSING'|'COMPLETED'|'FAILED')`, `attempts INT DEFAULT 0`, `max_attempts INT DEFAULT 3`, `locked_at TIMESTAMPTZ`, `next_run_at TIMESTAMPTZ`, `error_message TEXT`.

#### Mechanism:
1. **Enqueueing**: `enqueueWorkflowTrigger` queries `custom_workflows` for active triggers and inserts rows with `status = 'PENDING'` and `next_run_at = NOW()`.
2. **Polling**: An interval timer runs every 1500ms (`setInterval` in `onModuleInit`).
3. **Atomic Claiming**: Uses a Knex transaction with PostgreSQL `FOR UPDATE SKIP LOCKED`:
   ```ts
   const rows = await trx('custom_automation_queue')
     .where((qb) => {
       qb.where('status', 'PENDING')
         .andWhere('next_run_at', '<=', trx.fn.now())
         .andWhere(trx.raw('COALESCE(attempts, 0) < COALESCE(max_attempts, 3)'));
     })
     .orWhere((qb) => {
       qb.where('status', 'PROCESSING')
         .andWhere('locked_at', '<=', staleThreshold)
         .andWhere(trx.raw('COALESCE(attempts, 0) < COALESCE(max_attempts, 3)'));
     })
     .orderBy('next_run_at', 'asc')
     .limit(limit)
     .forUpdate()
     .skipLocked();
   ```
4. **Execution & Backoff**: Executes DAG nodes (`BRANCH`, `LOOP_ON_ITEMS`, `HTTP_WEBHOOK`, `AIRTABLE_SCRIPT`, `TEABLE_RECORD_MUTATION`). On failure, computes exponential backoff with jitter (`min(60000, 2^attempts * 1000 + rand(1000))`) and re-schedules if `attempts < max_attempts`.

### 2.2 Core V2 Outbox Relays & Redis Guarding
- **BullMQ Mocking**: In `apps/nestjs-backend/src/app.module.ts` (lines 126–160), `BullRedisMock` extends `RedisMock` to intercept BullMQ initialization when `BACKEND_CACHE_PROVIDER=memory` or `BACKEND_CACHE_REDIS_URI` is unset.
- **Event Job Fallback**: `apps/nestjs-backend/src/event-emitter/event-job/event-job.module.ts` conditionally registers `FallbackQueueModule` when `!env.BACKEND_CACHE_REDIS_URI`, utilizing `LocalQueueProvider` and `localQueueEventEmitter` (Node.js in-memory EventEmitter).
- **Domain Event Relay**: `apps/nestjs-backend/src/features/v2/domain-event-outbox-trigger/domain-event-outbox-relay.service.ts` polls Postgres directly every 5000ms (`RELAY_INTERVAL_MS = 5000`) using `peekDueDomainEventWork` and `worker.pollOnce()`.
- **Computed Outbox Redrive**: `apps/nestjs-backend/src/features/v2/computed-outbox-trigger/computed-outbox-redrive.service.ts` re-arms pending durable tasks from `computed_update_outbox` on bootstrap and on a 5-minute interval.

---

## 3. Snapshot & Restoration Services Architecture

- **File**: `apps/nestjs-backend/src/features/custom-enterprise/services/base-snapshot.service.ts`
- **Class**: `BaseSnapshotService`
- **Database Table**: `custom_base_snapshots` (lines 51–62 of `enterprise-schema.sql`)
- **Storage Layer**: AWS S3 SDK v3 (`@aws-sdk/client-s3`), configured for Cloudflare R2 via `BACKEND_STORAGE_S3_*` environment variables.

### Workflow:
1. **Export (`createBaseSnapshot`)**:
   - Fetches metadata for tables, fields, and views from `table_meta`, `field`, and `view`.
   - Reads physical data in chunks of 2,000 rows (`CHUNK_SIZE = 2000`) via `limit(CHUNK_SIZE).offset(offset)` to prevent Node.js heap exhaustion.
   - Serializes into JSON and compresses asynchronously using `zlib.gzip`.
   - Uploads to R2 under key `snapshots/{baseId}/{timestamp}-{safeName}.json.gz`.
   - Inserts record into `custom_base_snapshots` with byte size, table count, and record count.
2. **Verification (`verifySnapshotObject`)**:
   - Calls `HeadObjectCommand` against R2/S3.
3. **Restore (`restoreBaseSnapshot`)**:
   - Fetches archive via `GetObjectCommand`, unzips via `zlib.gunzip`, and parses JSON.
   - Inside a database transaction:
     - Sets `session_replication_role = "replica"` (fallback: `SET CONSTRAINTS ALL DEFERRED`).
     - Upserts `table_meta`, `field`, and `view` on conflict `id`.
     - For each physical table, creates the table if missing, deletes existing records (`del()`), and batch-inserts snapshot rows in chunks of 500 (`batchInsert`).

---

## 4. In-Depth Bug Inventory & Concurrency Race Conditions

### Bug 1: Disconnected Record Revision History
- **Location**: `apps/nestjs-backend/src/features/custom-enterprise/services/record-revision.service.ts` & `apps/nestjs-backend/src/event-emitter/listeners/`
- **Impact**: Critical. Spec §4.1 and AC state: "creating a record produces a revision with operation='CREATE'...", but `RecordRevisionService` is never called when records are created, updated, or deleted via the core Teable API.
- **Root Cause**: There is no event listener registered in `CustomEnterpriseModule` listening to `Events.TABLE_RECORD_CREATE`, `Events.TABLE_RECORD_UPDATE`, or `Events.TABLE_RECORD_DELETE`.
- **Remediation**: Create a `RecordRevisionListener` in `apps/nestjs-backend/src/features/custom-enterprise/listeners/record-revision.listener.ts` listening to `Events.TABLE_RECORD_*` that calls `RecordRevisionService.createRevision()`.

### Bug 2: Workflow Trigger Listener Event Name Mismatch
- **Location**: `apps/nestjs-backend/src/features/custom-enterprise/listeners/workflow-trigger.listener.ts` lines 11 and 32
- **Impact**: High. Automation workflows triggered by record mutations never execute.
- **Root Cause**: `@OnEvent('record.create')` and `@OnEvent('record.update')` are used, but Teable emits `Events.TABLE_RECORD_CREATE` (`'table.record.create'`) and `Events.TABLE_RECORD_UPDATE` (`'table.record.update'`).
- **Remediation**: Update the decorator to use `Events.TABLE_RECORD_CREATE` and `Events.TABLE_RECORD_UPDATE`.

### Bug 3: Poison Pill Zombie Row in Automation Queue
- **Location**: `apps/nestjs-backend/src/features/custom-enterprise/services/activepieces-workflow-engine.service.ts` lines 243–257
- **Impact**: Medium-High. Crashing jobs leak permanently in `custom_automation_queue`.
- **Root Cause**: In `processNextPendingJobs`, line 268 increments `attempts`: `attempts = attempts + 1`. If the worker crashes during execution on attempt 3, the row in DB has `status = 'PROCESSING'` and `attempts = 3`. When `staleThreshold` passes, the query requires `COALESCE(attempts, 0) < COALESCE(max_attempts, 3)`. Since `3 < 3` is false, the row is never selected again, remaining in `'PROCESSING'` permanently.
- **Remediation**: Add a stale job reclamation step that marks orphaned jobs where `status = 'PROCESSING'`, `locked_at <= staleThreshold`, and `attempts >= max_attempts` as `status = 'FAILED'`, with `error_message = 'Job timed out and exceeded max retry attempts'`.

### Bug 4: BaseSnapshotService.verifySnapshotObject Unhandled Exception
- **Location**: `apps/nestjs-backend/src/features/custom-enterprise/services/base-snapshot.service.ts` lines 176–188
- **Impact**: Medium. Unhandled 500 error when verifying a deleted or non-existent snapshot object.
- **Root Cause**: AWS SDK `HeadObjectCommand` throws a 404/NotFound error if the object is missing. The method does not catch it.
- **Remediation**: Wrap `HeadObjectCommand` in a try/catch block. Catch `NotFound` or `NoSuchKey` (or `$metadata.httpStatusCode === 404`) and return `{ exists: false, sizeBytes: 0 }`.

### Bug 5: Snapshot Restore Concurrency & Schema Drift
- **Location**: `apps/nestjs-backend/src/features/custom-enterprise/services/base-snapshot.service.ts` lines 220–273
- **Impact**: High. Concurrent writes during restore cause data corruption; restore crashes if schema has drifted (e.g. column dropped since snapshot).
- **Root Cause**:
  1. No base-level advisory lock (`pg_advisory_xact_lock`) is acquired to prevent concurrent writes.
  2. Tables created after snapshot are not pruned.
  3. `batchInsert` attempts to insert snapshot columns into the physical table without checking if columns still exist in the current physical schema.
- **Remediation**:
  1. Acquire an advisory lock on the base ID: `SELECT pg_advisory_xact_lock(hashtext(?))`.
  2. Inspect current table columns via `db(dbTableName).columnInfo()` and filter rows before `batchInsert` (identical to the safety check in `RecordRevisionService.revertRecord`).

### Bug 6: Airtable Script Cross-Base Data Leak & SQL Injection
- **Location**: `apps/nestjs-backend/src/features/custom-enterprise/services/activepieces-workflow-engine.service.ts` lines 509–537
- **Impact**: High. Sandbox scripts can access tables in other bases or mutate arbitrary DB tables.
- **Root Cause**: `db('table_meta').where({ id: tableNameOrId }).orWhere({ name: tableNameOrId }).first()` does not filter by `base_id: workflow.base_id`. If `tableMeta` is null, it falls back to `physicalTable = tableNameOrId`.
- **Remediation**: Filter `table_meta` by `base_id: workflow.base_id`. Disallow fallback to arbitrary table names if `tableMeta` is not found.

### Bug 7: RLS Ambiguous Column and Null Comparison Bugs
- **Location**: `apps/nestjs-backend/src/features/custom-enterprise/services/enterprise-rls.service.ts` lines 200–232
- **Impact**: High. Queries with joins crash with PostgreSQL error `42702 ambiguous column`. Unset `$CURRENT_USER_EMAIL` or null target values generate invalid `col = NULL` SQL clauses.
- **Root Cause**: Knex clauses generated in `applyClause` do not qualify column names with the primary table alias (`mainTableAlias`). In addition, null equality must use `whereNull` rather than `where(col, '=', null)`.
- **Remediation**: Accept or resolve `tableAlias` in `wrapView` (or qualify columns with `tableMeta.db_table_name`), and handle null/empty `$CURRENT_USER_*` values safely with `whereNull` or explicit fallback.

### Bug 8: Teams Hierarchy Concurrency Race on Indirect Cycles
- **Location**: `apps/nestjs-backend/src/features/custom-enterprise/services/teams.service.ts` lines 98–114
- **Impact**: Medium. Concurrent `updateTeam` calls can introduce cycles in `custom_teams`, breaking the `v_effective_user_teams` recursive CTE with an infinite loop.
- **Root Cause**: Cycle detection walks ancestor chains without transaction or row locks (`FOR UPDATE`).
- **Remediation**: Wrap `updateTeam` in a transaction and lock the target team and parent team rows with `.forUpdate()` during validation.

---

## 5. Existing Test Coverage & Vertical-Slice TDD Seams

### 5.1 Test Inventory (`apps/nestjs-backend/test/custom-enterprise/`)
| Test File | Passed Tests | Key Scenarios Covered |
|---|---|---|
| `spec-gate1-zero-redis.e2e-spec.ts` | 5 | Zero-Redis boot, socket port 6379 connect spy, schema migration idempotency |
| `spec-gate4-r2-rls-combined.e2e-spec.ts` | 3 | S3/R2 snapshot round-trip under active RLS policies |
| `field-validation.e2e-spec.ts` | 14 | RFC 5322 email, HTTP/HTTPS URL, E.164 phone, duration formatting, progress clamping, DB persistence |
| `form-view.e2e-spec.ts` | 12 | Form prefill, hide, and redirect URL parsing and validation |
| `form-view-adversarial.e2e-spec.ts` | 18 | Malicious scripts in redirectUrl, unicode prefill, excessive length, duplicate params |
| `rls-and-teams.e2e-spec.ts` | 18 | `v_effective_user_teams` CTE, team inheritance, table deny 403, field hiding, row filters |
| `record-revisions.e2e-spec.ts` | 5 | Manual revision logging helper, chronological listing, revert to snapshot |
| `snapshot-roundtrip.e2e-spec.ts` | 5 | Base snapshot archive creation, chunked dump, S3 mock upload, restore |
| `m3-m4-services.e2e-spec.ts` | 19 | Comprehensive service-level tests for M3 and M4 services |
| `workflows-and-importer.e2e-spec.ts` | 13 | Airtable schema mapping, workflow queue atomic claim, DAG actions |
| `interfaces.e2e-spec.ts` | 8 | Enterprise interfaces CRUD, unique slug generation and resolution |
| `documents-and-ai.e2e-spec.ts` | 12 | Documents wiki CRUD, threaded comments, LLM provider invocation |
| `adversarial-concurrency-security.e2e-spec.ts` | 9 | Team cycles, RLS unmapped columns, slug collision 409, CREATE revert, poison-pill prevention |
| **Total** | **141** | **All 141 tests passing in 38s** |

### 5.2 Seams for Vertical-Slice TDD
To implement minimal, robust fixes via Test-Driven Development (TDD), use the following public interface seams:

1. **`RecordRevisionListener` Seam (Event Emitter -> DB)**:
   - Public seam: `EventEmitter2.emit(Events.TABLE_RECORD_CREATE, new RecordCreateEvent(tableId, record, context))`
   - Test approach: Dispatch `RecordCreateEvent`, `RecordUpdateEvent`, and `RecordDeleteEvent`, then assert that a corresponding row exists in `custom_record_revisions` with correct before/after snapshots and user context.
2. **`WorkflowTriggerListener` Seam (Event Emitter -> Queue)**:
   - Public seam: `EventEmitter2.emit(Events.TABLE_RECORD_CREATE, ...)`
   - Test approach: Trigger a record mutation event and assert that `custom_automation_queue` contains an enqueued job for matching workflows.
3. **`ActivepiecesWorkflowEngineService.reclaimStaleJobs` Seam (Queue Maintenance)**:
   - Public seam: `workflowEngine.processNextPendingJobs()` or dedicated `reclaimStaleJobs()`
   - Test approach: Insert a job with `status = 'PROCESSING'`, `locked_at = NOW() - 10 minutes`, and `attempts = 3`. Call the reclamation method and assert that `status` transitions to `'FAILED'` with a descriptive `error_message`.
4. **`BaseSnapshotService.verifySnapshotObject` Seam**:
   - Public seam: `snapshotService.verifySnapshotObject(snapshotId)`
   - Test approach: Inject an S3Client mock whose `HeadObjectCommand` throws a 404 error; assert that `verifySnapshotObject` returns `{ exists: false, sizeBytes: 0 }` instead of throwing an unhandled exception.
5. **`BaseSnapshotService.restoreBaseSnapshot` Schema Drift Seam**:
   - Public seam: `snapshotService.restoreBaseSnapshot(snapshotId)`
   - Test approach: Snapshot a table, drop one column from the physical table, then execute restore. Assert that restore completes successfully without throwing Postgres column-not-found errors.
6. **`EnterpriseRlsService.wrapView` Ambiguous Column Seam**:
   - Public seam: `rlsService.wrapView(tableId, builder, user)`
   - Test approach: Execute `wrapView` on a table with a join on a linked table, where both tables share column names. Assert that executing the resulting Knex query builder does not throw Postgres error `42702`.

---

## 6. Architecture & Contract Mapping

### 6.1 Custom Enterprise Directory Layout (`apps/nestjs-backend/src/features/custom-enterprise/`)
```
custom-enterprise/
├── custom-enterprise.module.ts      # @Global() NestJS module registering all components
├── enterprise-migration.service.ts  # OnApplicationBootstrap idempotent schema DDL executor
├── enterprise-schema.sql            # Master SQL DDL (17 enterprise tables, views, indexes)
├── enterprise-schema.sql.ts         # TypeScript-wrapped SQL DDL
├── database/
│   └── enterprise-db.service.ts     # Injects CUSTOM_KNEX or provides fallback connection pool
├── services/
│   ├── base-snapshot.service.ts     # S3/R2 full-base snapshot creation & transactional restore
│   ├── record-revision.service.ts   # Record revision audit trail & rollback engine
│   ├── enterprise-rls.service.ts    # Base/Table deny, field hiding, Knex row filter injection
│   ├── teams.service.ts             # Teams hierarchy management & recursive CTE resolution
│   ├── field-validation.service.ts  # Subtype validation (email, url, phone) & formatting
│   ├── activepieces-workflow-engine.service.ts # Zero-Redis Postgres queue & DAG engine
│   ├── airtable-migrator.service.ts # Airtable API base migration & subtype mapping
│   ├── interfaces.service.ts        # Enterprise interface designer & published slugs
│   ├── documents.service.ts         # Enterprise documents wiki & threaded comments
│   └── llm-providers.service.ts     # BYO LLM provider integration & chat completions
├── controllers/
│   ├── enterprise.dtos.ts           # Class-validator DTOs for all enterprise requests
│   ├── enterprise-teams.controller.ts       # /api/enterprise/teams
│   ├── enterprise-policies.controller.ts    # /api/enterprise/policies
│   ├── enterprise-revisions.controller.ts   # /api/enterprise/revisions
│   ├── enterprise-snapshots.controller.ts   # /api/enterprise/snapshots
│   ├── enterprise-workflows.controller.ts   # /api/enterprise/workflows
│   ├── enterprise-import.controller.ts      # /api/enterprise/import
│   ├── enterprise-interfaces.controller.ts  # /api/enterprise/interfaces
│   ├── enterprise-documents.controller.ts   # /api/enterprise/documents
│   └── enterprise-llm.controller.ts         # /api/enterprise/llm
├── guards/
│   └── enterprise-admin.guard.ts    # Admin authorization guard (user.isAdmin / org.isAdmin)
├── interceptors/
│   └── field-subtype-validation.interceptor.ts # Global interceptor validating POST/PATCH /record
├── listeners/
│   └── workflow-trigger.listener.ts # Event listener for workflow triggers
└── utils/
    └── json.utils.ts                # Safe JSON parsing & serialization utilities
```

### 6.2 Core Backend Touchpoints
- **`RecordPermissionService`** (`apps/nestjs-backend/src/features/record/record-permission.service.ts`):
  Injects `EnterpriseRlsService` and calls `wrapView` on all record-reading endpoints.
- **`AppModule`** (`apps/nestjs-backend/src/app.module.ts`):
  Imports `CustomEnterpriseModule` at line 121; configures `BullModule` with `BullRedisMock` when in memory mode.
- **`Events` Enum** (`apps/nestjs-backend/src/event-emitter/events/event.enum.ts`):
  Defines `TABLE_RECORD_CREATE = 'table.record.create'`, `TABLE_RECORD_UPDATE = 'table.record.update'`, `TABLE_RECORD_DELETE = 'table.record.delete'`.
- **`StorageConfig`** (`apps/nestjs-backend/src/configs/storage.ts`):
  Provides S3/R2 bucket, region, endpoint, and credential configuration.

---

## 7. Recommended Action Plan for TDD Hardening

1. **Step 1: Wire Automatic Record Revision Listener**:
   Write a failing integration test in `test/custom-enterprise/record-revisions.e2e-spec.ts` asserting that `Events.TABLE_RECORD_*` produces rows in `custom_record_revisions`. Implement `RecordRevisionListener` in `custom-enterprise/listeners/record-revision.listener.ts` and register it in `CustomEnterpriseModule`.
2. **Step 2: Correct Workflow Trigger Event Mapping**:
   Write a failing test in `workflows-and-importer.e2e-spec.ts` dispatching `Events.TABLE_RECORD_CREATE` and asserting queue insertion. Update `@OnEvent` in `WorkflowTriggerListener`.
3. **Step 3: Fix Queue Poison-Pill / Zombie Row Reclamation**:
   Write a failing test in `adversarial-concurrency-security.e2e-spec.ts` for a job with `status = 'PROCESSING'`, `locked_at <= staleThreshold`, and `attempts = 3`. Update `processNextPendingJobs` (or add a cleanup query) to transition it to `'FAILED'`.
4. **Step 4: Harden BaseSnapshotService S3 Error Handling & Schema Drift**:
   Write failing tests for:
   - `verifySnapshotObject` with missing S3 object -> assert `{ exists: false, sizeBytes: 0 }`.
   - `restoreBaseSnapshot` after column drop -> assert restore succeeds by filtering rows against `columnInfo`.
5. **Step 5: Scope Airtable Script Sandbox**:
   Write a failing test for cross-base table access in `AIRTABLE_SCRIPT`. Fix table lookup to require `base_id = workflow.base_id`.
6. **Step 6: Qualify RLS Column Names & Handle Nulls**:
   Write a failing test in `rls-and-teams.e2e-spec.ts` executing `wrapView` against a joined table. Fix `EnterpriseRlsService.wrapView` to use table-qualified columns and `whereNull` for null values.
