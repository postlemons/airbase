# Handoff Report: Backend Architecture Survey (Requirement R1)

**Agent:** Backend Architecture Explorer  
**Working Directory:** `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_backend/`  
**Recipient:** Orchestrator (`f21d8388-7db0-4842-afa1-c206284ff0d6`)  
**Timestamp:** 2026-10-21T16:55:00Z  

---

## 1. Observation

### 1.1 Zero-Redis Postgres Queue & Outbox Implementation
- **Custom Automation Queue**: Located at `apps/nestjs-backend/src/features/custom-enterprise/services/activepieces-workflow-engine.service.ts`.
  - Lines 76–85: `onModuleInit` starts `setInterval` every 1500ms calling `processNextPendingJobs()`.
  - Lines 242–257: Claims jobs using Knex transaction with PostgreSQL `FOR UPDATE SKIP LOCKED`:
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
  - Line 268: Atomically updates `status: 'PROCESSING'`, `locked_at: trx.fn.now()`, and `attempts: trx.raw('COALESCE(attempts, 0) + 1')`.
  - Lines 344–360: On job failure, calculates exponential backoff with jitter and sets `status = failedPermanently ? 'FAILED' : 'PENDING'`.
- **Core V2 Outbox & Relays**:
  - `apps/nestjs-backend/src/app.module.ts` lines 126–180: Passes `BullRedisMock` into `BullModule.forRootAsync` when `provider === 'memory' || !redisUri`.
  - `apps/nestjs-backend/src/features/v2/domain-event-outbox-trigger/domain-event-outbox-relay.service.ts` lines 46–55: Starts periodic relay interval every 5000ms (`RELAY_INTERVAL_MS = 5000`) calling `peekDueDomainEventWork` and `DomainEventOutboxWorker.pollOnce()`.
  - `apps/nestjs-backend/src/features/v2/computed-outbox-trigger/computed-outbox-redrive.service.ts` lines 56–68: Re-arms durable computed tasks from Postgres at application bootstrap and every 5 minutes.

### 1.2 Base Snapshot & Restoration Services
- **Service**: `apps/nestjs-backend/src/features/custom-enterprise/services/base-snapshot.service.ts`.
  - Lines 90–116: `createBaseSnapshot` reads physical tables in chunks of 2000 (`CHUNK_SIZE = 2000`) to avoid Node.js heap exhaustion.
  - Lines 127–139: Compresses via `zlib.gzip` and uploads to Cloudflare R2 / S3 via `@aws-sdk/client-s3` `PutObjectCommand`.
  - Lines 176–188: `verifySnapshotObject` invokes `HeadObjectCommand` directly without catching 404/NotFound errors.
  - Lines 220–273: `restoreBaseSnapshot` downloads archive, decompresses via `zlib.gunzip`, sets `session_replication_role = "replica"` (fallback `SET CONSTRAINTS ALL DEFERRED`), upserts metadata, and executes `trx(dbTableName).del()` followed by `trx.batchInsert(dbTableName, rows, 500)` without column existence filtering or base-level locking.

### 1.3 Identified Bugs & Concurrency Issues
- **Observation A (Disconnected Revisions)**:
  `grep_search` across `apps/nestjs-backend/src/` for `RecordRevisionService` showed references only in `custom-enterprise.module.ts`, `controllers/enterprise-revisions.controller.ts`, and `services/record-revision.service.ts`. Neither `RecordModifyService` nor any event listener in `src/event-emitter/listeners/` invokes `RecordRevisionService.createRevision()`.
- **Observation B (Event Name Mismatch)**:
  In `apps/nestjs-backend/src/features/custom-enterprise/listeners/workflow-trigger.listener.ts`:
  - Line 11: `@OnEvent('record.create', { async: true })`
  - Line 32: `@OnEvent('record.update', { async: true })`
  In `apps/nestjs-backend/src/event-emitter/events/event.enum.ts`:
  - Line 27: `TABLE_RECORD_CREATE = 'table.record.create'`
  - Line 29: `TABLE_RECORD_UPDATE = 'table.record.update'`
  The event names do not match; record events are never captured by `WorkflowTriggerListener`.
- **Observation C (Queue Poison-Pill / Zombie Row)**:
  In `activepieces-workflow-engine.service.ts`:
  Lines 247 & 252 require `COALESCE(attempts, 0) < COALESCE(max_attempts, 3)`.
  If a worker crashes while processing attempt 3, `attempts` in the DB is 3. When `staleThreshold` (5 minutes) elapses, the condition `3 < 3` evaluates to false. The row remains permanently locked in `status = 'PROCESSING'` and is never reclaimed or marked as `'FAILED'`.
- **Observation D (Airtable Script Cross-Base Leak & Arbitrary Table Mutation)**:
  In `activepieces-workflow-engine.service.ts`:
  - Lines 511–514 & 521–524:
    ```ts
    const tableMeta = await db('table_meta')
      .where({ id: tableNameOrId })
      .orWhere({ name: tableNameOrId })
      .first();
    const physicalTable = tableMeta ? tableMeta.db_table_name : tableNameOrId;
    ```
    No `base_id` check is performed. A script running in Base A can query or mutate tables in Base B. Furthermore, if `tableMeta` is null, `physicalTable = tableNameOrId` allows querying or mutating any database table directly.
- **Observation E (RLS Ambiguous Column & Null Handling)**:
  In `apps/nestjs-backend/src/features/custom-enterprise/services/enterprise-rls.service.ts`:
  - Lines 209–232: Generates `where(colName, ...)` clauses without table qualification (`mainTableAlias`). In joined queries, PostgreSQL throws error `42702: column reference "..." is ambiguous`.
  - Lines 200–210: If `$CURRENT_USER_EMAIL` is used but `user.email` is undefined, `user.email || ''` is `''`. If target values are null, `q.where(col, '=', null)` generates `col = NULL` in SQL, which never evaluates to true.

### 1.4 Test Suite Execution Results
- Executed: `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend test:e2e:enterprise`
- Result: Exited with code 0.
- Output: 13 test files passed, 141 tests passed, duration 38.20s.

---

## 2. Logic Chain

1. **Zero-Redis Stability**:
   - *Premise*: Spec §9 Gate 1 mandates zero-Redis boot and background operation with no Redis socket connection attempts.
   - *Evidence*: `spec-gate1-zero-redis.e2e-spec.ts` passes; `BullRedisMock` intercepts BullMQ; `DomainEventOutboxRelayService` polls Postgres directly every 5s; `ActivepiecesWorkflowEngineService` uses native Postgres `FOR UPDATE SKIP LOCKED`.
   - *Inference*: The zero-Redis queue architecture is fundamentally sound, but contains specific edge-case bugs in error recovery and event wiring.

2. **Record Revision Disconnection**:
   - *Premise*: Acceptance criteria require that creating, updating, or deleting a record produces a revision in `custom_record_revisions`.
   - *Evidence*: `RecordRevisionService` is only called manually in test helpers and controllers. No listener exists in `CustomEnterpriseModule` for `Events.TABLE_RECORD_*`.
   - *Inference*: Revisions are not recorded during standard user interaction through the Teable API. Wiring an event listener (`RecordRevisionListener`) to `Events.TABLE_RECORD_CREATE`, `TABLE_RECORD_UPDATE`, and `TABLE_RECORD_DELETE` will complete the vertical slice.

3. **Queue Zombie Row Leak**:
   - *Premise*: Worker crashes must not permanently leak jobs in `custom_automation_queue`.
   - *Evidence*: When a job is claimed, `attempts` is incremented. A crash on the 3rd attempt leaves `status = 'PROCESSING'` and `attempts = 3`. The polling query filters with `attempts < max_attempts`, permanently excluding the crashed job from ever being reclaimed or marked `'FAILED'`.
   - *Inference*: A maintenance query must explicitly detect orphaned rows (`status = 'PROCESSING'` AND `locked_at <= NOW() - interval` AND `attempts >= max_attempts`) and update their status to `'FAILED'` with a descriptive error message.

4. **Snapshot Hardening**:
   - *Premise*: Snapshots must be robust against corrupted archives, missing S3 objects, concurrent writes, and schema evolution.
   - *Evidence*: `HeadObjectCommand` throws unhandled 404s when objects are absent; `restoreBaseSnapshot` performs un-isolated deletes without table locks and fails `batchInsert` if columns have been dropped from the physical schema.
   - *Inference*: Adding 404 catching in `verifySnapshotObject`, advisory locks in `restoreBaseSnapshot`, and column filtering via `columnInfo()` brings snapshot restoration up to enterprise production grade.

---

## 3. Caveats

- **Frontend Integration**: This survey focused exclusively on the backend (`@teable/backend`). Frontend UI token consistency, view layouts, and client-side memory optimizations (Requirement R2) were not surveyed here.
- **Reference Repositories**: Reference implementations in `.reference-repos/` (`nocodb`, `baserow`, `activepieces`) were used for structural comparison of DAG execution and outbox queue patterns.
- **Read-Only Scope**: In accordance with constraints, no source code modifications were made. All findings and proposed remedies are documented for the implementing workers.

---

## 4. Conclusion

The backend architecture is well-structured, modular, and performs cleanly against the current 141 enterprise test cases. However, it contains several critical runtime vulnerabilities and unenforced seams that must be addressed under Requirement R1:
1. Wire `RecordRevisionListener` to automatically log revisions on core record mutations.
2. Fix event names in `WorkflowTriggerListener` (`Events.TABLE_RECORD_*`).
3. Add stale job zombie reclamation in `ActivepiecesWorkflowEngineService`.
4. Harden `BaseSnapshotService` against S3 404 exceptions, schema drift, and concurrent writes.
5. Scope `AIRTABLE_SCRIPT` sandbox table access by `base_id` to prevent cross-base data leaks.
6. Qualify column names in `EnterpriseRlsService.wrapView` to prevent ambiguous column errors on joins.

All 6 fixes can be verified using isolated, vertical-slice TDD tests utilizing the seams identified in Section 5 of `analysis.md`.

---

## 5. Verification Method

To independently verify the observations, claims, and test baseline in this report:

1. **Verify Test Baseline**:
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend test:e2e:enterprise
   ```
   *Expected result*: 13 test files passed, 141 tests passed with 0 errors.

2. **Verify Event Name Mismatch in Source**:
   Inspect line 11 of `apps/nestjs-backend/src/features/custom-enterprise/listeners/workflow-trigger.listener.ts`:
   ```bash
   grep -n "@OnEvent" apps/nestjs-backend/src/features/custom-enterprise/listeners/workflow-trigger.listener.ts
   ```
   Compare against line 27 of `apps/nestjs-backend/src/event-emitter/events/event.enum.ts`.

3. **Verify Disconnected Record Revision Service**:
   Run grep search across backend source files:
   ```bash
   grep -rn "createRevision" apps/nestjs-backend/src/
   ```
   Notice that `createRevision` is only referenced in `record-revision.service.ts`, `enterprise-revisions.controller.ts`, and test files.

4. **Verify Detailed Technical Survey**:
   Read `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_backend/analysis.md` for complete code mapping, schema definitions, and TDD seam specifications.
