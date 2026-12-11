## 2026-10-21T17:05:53Z
You are the M1 Backend TDD Test Writer.
Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/test_writer_m1/

MANDATORY: Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md before starting work, focusing on lines 210-252 ("Teamwork Project Prompt — TDD Bug Hunt, Stabilization & Deployment").
Also read:
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_stabilization/PROJECT.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_backend/analysis.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_backend/handoff.md

Objective (Vertical-Slice TDD - Red Phase):
Create a new comprehensive test suite file:
`apps/nestjs-backend/test/custom-enterprise/tdd-bug-hunt.e2e-spec.ts`
Write isolated vertical-slice tests targeting the specific backend edge cases and bugs identified in the survey:
1. Automatic Record Revisions: Emitting `Events.TABLE_RECORD_CREATE`, `Events.TABLE_RECORD_UPDATE`, and `Events.TABLE_RECORD_DELETE` via EventEmitter2 should create corresponding revision rows in `custom_record_revisions`.
2. Workflow Trigger Event Names: Verify `WorkflowTriggerListener` receives events for record creation and update using canonical `Events.TABLE_RECORD_CREATE` ('table.record.create') and `Events.TABLE_RECORD_UPDATE` ('table.record.update').
3. Postgres Queue Zombie Row Reaper: Insert an automation queue row with `status = 'PROCESSING'`, `attempts = 3`, and `locked_at` older than 5 minutes. Verify that a stale job reaper detects and marks it `status = 'FAILED'`.
4. Base Snapshot Robustness:
   - Verify `verifySnapshotObject` handles S3 404/NotFound without crashing with an unhandled 500 error.
   - Verify `restoreBaseSnapshot` handles schema where columns have been dropped or added, and applies base locking.
5. Airtable Script Sandbox Isolation:
   - Verify script sandbox table queries reject accessing tables in a different base.
   - Verify raw table names not present in `table_meta` are rejected.
6. Knex RLS Column Qualification:
   - Verify `EnterpriseRlsService.wrapView` produces qualified column names to avoid PostgreSQL 42702 ambiguous column errors on joins, and avoids invalid SQL `col = NULL`.
7. Health Check Route Aliases:
   - Test `GET /api/health` returns HTTP 200 with status ok (matching `/health`).
   - Test `GET /api/enterprise/status` returns HTTP 200 with enterprise hybrid status details.

Execute the test suite using:
`PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend vitest run test/custom-enterprise/tdd-bug-hunt.e2e-spec.ts`
Document which tests fail (verifying the RED phase of TDD) and which tests pass.

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Constraints:
- Only create and modify test files in `apps/nestjs-backend/test/custom-enterprise/`. DO NOT modify backend application source code in `apps/nestjs-backend/src/`.
- Document your work in `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/test_writer_m1/progress.md` and `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/test_writer_m1/handoff.md`.
- When finished, send a message to orchestrator with your summary and handoff path.
