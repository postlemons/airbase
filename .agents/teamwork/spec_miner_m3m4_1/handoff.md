# Specification Mining Handoff Report: Milestone 3 & Milestone 4

**Agent**: `spec_miner_m3m4_1` (teamwork_preview_spec_miner)  
**Parent Orchestrator**: `orchestrator_m3m4` (`5af6c9b3-1d60-4ca5-87e7-112285a78c72`)  
**Date**: 2026-10-19T20:18:00Z  
**Target File**: `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/spec_miner_m3m4_1/handoff.md`

---

## 1. Observation

### 1.1 Authoritative Specification Sources & Direct Citations

1. **`ORIGINAL_REQUEST.md` (Section `## 2026-10-19T20:06:54Z`)**:
   - Lines 117–139:
     > "R1. Milestone 3 — Specialized Field Types
     > Implement specialized field subtypes stored in the existing `custom_field_enhancements` table (column `subtype`). The subtypes are: `duration`, `progress`, `qrcode`, `barcode`, `email`, `url`, `phone`.
     > Backend (NestJS):
     > - Create a field validation service in `apps/nestjs-backend/src/features/custom-enterprise/services/` that validates writes through the Teable API:
     >   - email: reject values that don't match RFC 5322 practical email format
     >   - url: reject values that aren't valid http: or https: URLs
     >   - phone: reject values that don't have 7-15 digits in E.164-ish format
     > - The validation should be wired as a NestJS interceptor or guard that checks `custom_field_enhancements.subtype` for the target field before allowing writes. Invalid values return 400 with a clear error message.
     > - duration: stored as integer seconds, formatted as HH:MM:SS in responses
     > - progress: stored as number, clamped to [0, 100]
     > Frontend (Next.js/React):
     > - Create cell renderer components in `apps/nextjs-app/src/features/custom-enterprise/fields/`:
     >   - `DurationRenderer` — displays `HH:MM:SS` from seconds value
     >   - `ProgressRenderer` — renders a progress bar with percentage label
     >   - `QRCodeRenderer` — renders QR code SVG from cell value (use `qrcode.react`)
     >   - `BarcodeRenderer` — renders barcode from cell value (use `react-barcode`)
     >   - `EmailRenderer`, `UrlRenderer`, `PhoneRenderer` — render with appropriate links (`mailto:`, clickable URL, `tel:`)
     > - Wire renderers into expanded record view and form view. Grid view rendering where feasible.
     > - Ensure `qrcode.react` and `react-barcode` packages are installed for the frontend app."
   - Lines 140–173:
     > "R2. Milestone 4 — Security & Governance (RBAC, RLS, Teams, Revisions, Snapshots)
     > Teams Hierarchy:
     > - Create a `TeamsService` that manages teams CRUD and membership.
     > - Wire access resolution through the existing `v_effective_user_teams` recursive CTE view for downward inheritance: a member of a parent team inherits access to resources granted to any child team.
     > Row-Level Security (RLS):
     > - Create an RLS interceptor/guard that hooks into Teable's record data access paths.
     > - Table-level deny: if `custom_access_policies` has `can_view=false` for a user/team on a table, return 403.
     > - Field-level hiding: if a policy marks a field `can_view=false`, strip that field from all response payloads.
     > - Row-level filters: policies with `rls_filter` JSONB inject additional filter conditions. Support `$CURRENT_USER_ID` and `$CURRENT_USER_EMAIL` variable substitution at runtime.
     > - Must enforce on ALL record-returning API paths, not just the record list endpoint. Document any unenforced paths.
     > Record Revision History:
     > - Create a `RecordRevisionService` that hooks into record create/update/delete events.
     > - Each mutation logs a row in `custom_record_revisions` with `operation`, `previous_snapshot`, `new_snapshot`, `changed_fields`, `user_id`, `user_email`.
     > - Support listing revisions for a record (paginated, newest first).
     > - Support reverting a record to a previous revision (logged as a `REVERT` operation).
     > Cloudflare R2 Base Snapshots:
     > - Create a `BaseSnapshotService` using `@aws-sdk/client-s3` and `zlib`.
     > - Export: dump `table_meta`, `field`, `view` metadata plus all physical table rows for a base into a `.json.gz` archive. Upload to R2 using the existing `BACKEND_STORAGE_S3_*` env vars. Record metadata in `custom_base_snapshots`.
     > - Restore: download from R2, decompress, transactionally delete and re-insert all physical table rows. Preserve link relationships and attachment references.
     > - List: return snapshots for a base with metadata (size, table count, record count, created date).
     > Admin API Endpoints:
     > - Create controllers in `apps/nestjs-backend/src/features/custom-enterprise/controllers/` exposing authenticated REST endpoints for:
     >   - Teams: CRUD teams, add/remove members
     >   - Access policies: CRUD policies with RLS filter configuration
     >   - Revisions: list revisions for a record, revert to a revision
     >   - Snapshots: create snapshot, list snapshots, restore snapshot
     > - All endpoints require authentication and validate input with DTOs/class-validator."

2. **`docs/enterprise-hybrid-spec.md`**:
   - §4.1 Schema DDL (Lines 196–308):
     - `custom_record_revisions`: columns `id UUID`, `base_id VARCHAR(128)`, `table_id VARCHAR(128)`, `record_id VARCHAR(128)`, `user_id VARCHAR(128)`, `user_email VARCHAR(255)`, `operation VARCHAR(16)`, `changed_fields JSONB`, `previous_snapshot JSONB`, `new_snapshot JSONB`, `created_at TIMESTAMPTZ`.
     - `custom_base_snapshots`: columns `id UUID`, `base_id VARCHAR(128)`, `name VARCHAR(255)`, `description TEXT`, `r2_object_key TEXT`, `size_bytes BIGINT`, `table_count INT`, `record_count BIGINT`, `created_by VARCHAR(128)`, `created_at TIMESTAMPTZ`.
     - `custom_field_enhancements`: columns `field_id VARCHAR(128) PRIMARY KEY`, `table_id VARCHAR(128)`, `subtype VARCHAR(64)`, `dynamic_link_filter JSONB`, `conditional_button_rules JSONB`, `ai_agent_config JSONB`, `updated_at TIMESTAMPTZ`.
     - `custom_teams`: columns `id UUID PRIMARY KEY`, `space_id VARCHAR(128)`, `parent_team_id UUID REFERENCES custom_teams(id) ON DELETE SET NULL`, `name VARCHAR(255)`, `description TEXT`, `scim_external_id VARCHAR(255) UNIQUE`, `created_at TIMESTAMPTZ`.
     - `custom_team_members`: columns `team_id UUID REFERENCES custom_teams(id) ON DELETE CASCADE`, `user_id VARCHAR(128)`, `user_email VARCHAR(255)`, `role VARCHAR(64)`, `created_at TIMESTAMPTZ`, `PRIMARY KEY (team_id, user_id)`.
     - `v_effective_user_teams` recursive CTE view:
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
     - `custom_access_policies`: columns `id UUID PRIMARY KEY`, `base_id VARCHAR(128)`, `target_type VARCHAR(32)`, `target_id VARCHAR(128)`, `principal_type VARCHAR(16)`, `principal_id VARCHAR(128)`, `can_view BOOLEAN DEFAULT TRUE`, `can_create BOOLEAN DEFAULT FALSE`, `can_edit BOOLEAN DEFAULT FALSE`, `can_delete BOOLEAN DEFAULT FALSE`, `rls_filter JSONB`, `created_at TIMESTAMPTZ`.
   - §5.3 Port Specialized Cell Renderers to `@teable/sdk` (Lines 674–738):
     `SpecializedFieldRenderer` implementation with `duration`, `progress`, `qrcode`, `barcode`, `email`, `url`, `phone`.
   - §8.1 Cloudflare R2 Full Base Snapshot & Restore Service (Lines 1262–1378):
     `BaseSnapshotService` using `@aws-sdk/client-s3`, `PutObjectCommand`, `GetObjectCommand`, `zlib.gzipSync`, `zlib.gunzipSync`, transactional table truncate and `batchInsert`.
   - §8.2 Row-Level Security (RLS) & Field Visibility Interceptor for Teable (Lines 1380–1473):
     `RbacRlsInterceptor` resolving `v_effective_user_teams`, `can_view=false` table deny (403), injecting `rls_filter.filterSet` into query filter, stripping `can_view=false` fields from response records.

3. **Existing Milestone 2 Integration Tests (`apps/nestjs-backend/test/custom-enterprise/`)**:
   - `test/custom-enterprise/field-validation.e2e-spec.ts`:
     - Lines 7–12: `validateEmail` RFC 5322 practical regex: `/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/`
     - Lines 14–22: `validateUrl`: `new URL(value)` with protocol check `['http:', 'https:'].includes(url.protocol)`.
     - Lines 24–30: `validatePhone`: `/^\+?[0-9\s\-().]{7,25}$/` with digit count `7 <= digitsOnly.length <= 15`.
     - Lines 32–38: `formatDuration`: `HH:MM:SS` formatted string from seconds, negative clamped to zero (`00:00:00`). Supports overflow beyond 24h (e.g. `366500` -> `101:48:20`).
     - Lines 40–47: `clampAndFormatProgress`: number clamped to `[0, 100]`, formatted as `${clamped}%`.
   - `test/custom-enterprise/rls-and-teams.e2e-spec.ts`:
     - Demonstrates downward inheritance in `v_effective_user_teams`: parent team member inherits child team policies.
     - Table deny `can_view=false` -> HTTP 403 Forbidden.
     - `$CURRENT_USER_EMAIL` and `$CURRENT_USER_ID` macro evaluation against `user.email` and `user.id`.
     - Field-level hiding: strips hidden field key from `record.fields`.
   - `test/custom-enterprise/record-revisions.e2e-spec.ts`:
     - Operations: `CREATE`, `UPDATE`, `DELETE`, `REVERT`.
     - Ordered listing by `created_at DESC`.
     - Reverting logs a new `REVERT` row restoring prior fields.
   - `test/custom-enterprise/snapshot-roundtrip.e2e-spec.ts` & `spec-gate4-r2-rls-combined.e2e-spec.ts`:
     - Live mock S3 HTTP server with `@aws-sdk/client-s3` (`PutObject`, `HeadObject`, `GetObject`).
     - Full compression, mutation, and restoration with multi-table links preserved.
   - Execution command result:
     `PATH="$HOME/.local/bin:$PATH" pnpm test:e2e:enterprise` executed cleanly: **8 test files passed, 75 tests passed (100% pass rate)**.

4. **Codebase Structural Observations**:
   - `apps/nestjs-backend/src/features/custom-enterprise/services/airtable-migrator.service.ts` line 8 imports `../database/enterprise-db.service.ts`, which was missing and needs an implementation providing `db: Knex`.
   - `apps/nestjs-backend/src/features/record/record-permission.service.ts` contains `wrapView(_tableId, builder, _query)` and `getReadQuerySource`, called universally by `RecordService.getRecords`, `getRecordIndexes`, `getDocIds`, `searchCount`, `searchIndex`, and `AggregationService`.
   - `apps/nextjs-app/package.json` contains `qrcode.react: 4.2.0`, but lacks `react-barcode`.

---

## 2. Logic Chain

1. **Premise 1**: The user request and enterprise hybrid specification mandate production-grade implementations for Milestone 3 (Specialized Field Types) and Milestone 4 (Security & Governance).
2. **Premise 2**: Milestone 3 requires seven distinct subtypes (`duration`, `progress`, `qrcode`, `barcode`, `email`, `url`, `phone`) stored in `custom_field_enhancements.subtype`.
   - The validation rules for writes must reject invalid `email`, `url`, and `phone` with HTTP 400 Bad Request.
   - `duration` must be stored as integer seconds and formatted as `HH:MM:SS`.
   - `progress` must be stored as a number clamped to `[0, 100]`.
   - Frontend requires cell renderers for all 7 subtypes (`DurationRenderer`, `ProgressRenderer`, `QRCodeRenderer`, `BarcodeRenderer`, `EmailRenderer`, `UrlRenderer`, `PhoneRenderer`, `SpecializedFieldRenderer`), with `qrcode.react` and `react-barcode`.
3. **Premise 3**: Milestone 4 requires a hierarchical teams system with downward inheritance via `v_effective_user_teams`.
   - In the recursive CTE:
     `SELECT th.user_id, th.user_email, th.role, child.id AS team_id, child.parent_team_id FROM team_hierarchy th JOIN custom_teams child ON child.parent_team_id = th.team_id`
     Assigning a user to a parent team automatically grants membership to all child teams (and recursively downward).
   - Any policy granted to a child team applies to effective members inheriting from ancestor parent teams.
4. **Premise 4**: Access policies in `custom_access_policies` govern table deny (403), field hiding (stripped from responses), and row-level filtering with `$CURRENT_USER_ID` and `$CURRENT_USER_EMAIL` macro substitution.
   - For universal data access enforcement, `RecordPermissionService.wrapView` is the database-level choke point for queries, indexes, doc IDs, searches, and aggregations.
   - `RbacRlsInterceptor` acts at the HTTP layer to enforce table deny (403) before execution and redact hidden fields from output payloads.
5. **Premise 5**: Record revision history in `custom_record_revisions` tracks all lifecycle events (`CREATE`, `UPDATE`, `DELETE`, `REVERT`).
   - Reverting applies target revision fields and writes a new revision record with `operation = 'REVERT'`.
6. **Premise 6**: Full-base snapshots dump metadata (`table_meta`, `field`, `view`) and all physical table rows to `.json.gz` on Cloudflare R2 via `@aws-sdk/client-s3`.
   - Restoration is transactional: existing rows in physical tables are cleared and repopulated, preserving primary keys, links, and attachment cell references.
7. **Premise 7**: Admin REST API endpoints must expose authenticated, class-validator-guarded management interfaces for Teams, Access Policies, Revisions, and Snapshots.

---

## 3. Caveats

1. **Unenforced Data Paths for RLS**:
   - `RecordPermissionService.wrapView` + `RbacRlsInterceptor` enforces RLS on standard Teable REST endpoints (`GET /api/table/:tableId/record`, `GET /api/table/:tableId/record/:recordId`, `POST .../socket/snapshot-bulk`, aggregations, search).
   - If an automation script runs server-side with direct Knex access or bypasses HTTP guards using system credentials, RLS policies will not apply unless evaluated explicitly.
   - Realtime WebSocket connections directly reading ShareDB documents in memory require ShareDB middleware or session scoping to ensure full field redaction in socket diffs.
2. **Missing `react-barcode` Dependency**:
   - `apps/nextjs-app/package.json` has `qrcode.react: 4.2.0`, but `react-barcode` is not yet installed. It must be added to `apps/nextjs-app/package.json` for frontend builds.
3. **Database Connection Service**:
   - `apps/nestjs-backend/src/features/custom-enterprise/database/enterprise-db.service.ts` must be created so that `AirtableMigratorService`, `TeamsService`, `BaseSnapshotService`, `RecordRevisionService`, and `FieldValidationService` share a unified Knex provider.

---

## 4. Conclusion & Complete Feature Specifications

### 4.1 Milestone 3: Specialized Field Types Specification

#### Subtype Definitions & Behavior
| Subtype | Base Data Type | Storage Format | Bounds / Constraints | Formatting | Validation Rule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `duration` | `number` | Integer seconds | Negative clamped to `0`; non-numeric/null defaults to `0` | `HH:MM:SS` (e.g. `00:01:05`, `101:48:20` for > 24h) | Numeric integer seconds |
| `progress` | `number` | Float / Double | Clamped strictly to `[0, 100]` | `${clamped}%` (e.g. `50%`) | Clamped on write; non-numeric defaults to `0` |
| `qrcode` | `singleLineText` | Text / String | Max text length per table string limit | QR Code SVG | None (any text is encodable) |
| `barcode` | `singleLineText` | Alphanumeric String | Barcode-encodable characters (CODE128) | Barcode graphic | Alphanumeric string |
| `email` | `singleLineText` | String | Standard email string | `mailto:` link | RFC 5322 regex: `/^[a-zA-Z0-9.!#$%&'*+/=?^_`{\|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/` |
| `url` | `singleLineText` | String | Valid absolute URL | Clickable link (`target="_blank"`) | `new URL(val)` protocol in `['http:', 'https:']` |
| `phone` | `singleLineText` | String | Formatted international phone | Clickable `tel:` link | Regex `/^\+?[0-9\s\-().]{7,25}$/` AND digits count `7 <= digitsOnly.length <= 15` |

#### Field Enhancement Storage Schema (`custom_field_enhancements`)
- **Primary Key**: `field_id VARCHAR(128)`
- **Columns**:
  - `table_id VARCHAR(128) NOT NULL`
  - `subtype VARCHAR(64)` (`duration`, `progress`, `qrcode`, `barcode`, `email`, `url`, `phone`)
  - `dynamic_link_filter JSONB`
  - `conditional_button_rules JSONB`
  - `ai_agent_config JSONB`
  - `updated_at TIMESTAMPTZ DEFAULT NOW()`

#### Backend Service & Interceptor
- **Service**: `apps/nestjs-backend/src/features/custom-enterprise/services/field-validation.service.ts`
  - Methods:
    - `validateEmail(value: unknown): boolean`
    - `validateUrl(value: unknown): boolean`
    - `validatePhone(value: unknown): boolean`
    - `formatDuration(seconds: unknown): string`
    - `clampAndFormatProgress(value: unknown): { clamped: number; formatted: string }`
    - `validateFields(tableId: string, fields: Record<string, any>): Promise<Record<string, any>>`
- **Interceptor/Guard**: `apps/nestjs-backend/src/features/custom-enterprise/interceptors/field-validation.interceptor.ts`
  - Intercepts writes: `POST /api/table/:tableId/record`, `PATCH /api/table/:tableId/record/:recordId`, `PATCH /api/table/:tableId/record`, `POST /api/table/:tableId/record/form-submit`.
  - On validation error: throws `BadRequestException` (HTTP 400).
  - On `progress`: clamps values before saving.

#### Frontend Components (`apps/nextjs-app/src/features/custom-enterprise/fields/`)
- `DurationRenderer.tsx`: renders monospace `HH:MM:SS`.
- `ProgressRenderer.tsx`: renders progress bar track with blue progress fill and percentage text.
- `QRCodeRenderer.tsx`: renders `QRCodeSVG` from `qrcode.react`.
- `BarcodeRenderer.tsx`: renders `Barcode` from `react-barcode`.
- `EmailRenderer.tsx`, `UrlRenderer.tsx`, `PhoneRenderer.tsx`: renders styled anchor tags with `mailto:`, `href`, `tel:`.
- `SpecializedFieldRenderer.tsx`: master dispatcher component matching `subtype`.

---

### 4.2 Milestone 4: Security & Governance Specification

#### 4.2.1 Teams Hierarchy & Recursive CTE
- **Schema**:
  - `custom_teams`: `id UUID PK`, `space_id VARCHAR(128)`, `parent_team_id UUID REFERENCES custom_teams(id) ON DELETE SET NULL`, `name VARCHAR(255)`, `description TEXT`, `scim_external_id VARCHAR(255) UNIQUE`, `created_at TIMESTAMPTZ`.
  - `custom_team_members`: `team_id UUID REFERENCES custom_teams(id) ON DELETE CASCADE`, `user_id VARCHAR(128)`, `user_email VARCHAR(255)`, `role VARCHAR(64) DEFAULT 'member'`, `created_at TIMESTAMPTZ`, `PRIMARY KEY (team_id, user_id)`.
- **Downward Inheritance Recursive CTE View (`v_effective_user_teams`)**:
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
- **Service**: `apps/nestjs-backend/src/features/custom-enterprise/services/teams.service.ts`
  - CRUD operations for teams and team membership.
  - Queries `v_effective_user_teams` to resolve effective team IDs for any user.

#### 4.2.2 Row-Level Security (RLS) & Access Policies
- **Schema**:
  - `custom_access_policies`: `id UUID PK`, `base_id VARCHAR(128)`, `target_type VARCHAR(32)` (`'base'|'table'|'field'`), `target_id VARCHAR(128)`, `principal_type VARCHAR(16)` (`'user'|'team'`), `principal_id VARCHAR(128)`, `can_view BOOLEAN`, `can_create BOOLEAN`, `can_edit BOOLEAN`, `can_delete BOOLEAN`, `rls_filter JSONB`, `created_at TIMESTAMPTZ`.
- **Enforcement Rules**:
  1. **Admin Exemption**: If `user.isAdmin === true`, bypass all checks.
  2. **Effective Teams**: Lookup user's effective teams via `v_effective_user_teams`.
  3. **Table Deny**: If any policy for the target table (for the user or effective teams) has `can_view === false`, return HTTP 403 Forbidden.
  4. **Field Hiding**: If any policy for a field has `target_type === 'field' && can_view === false`, delete that field from all response records.
  5. **Row-Level Security (RLS)**:
     - Policy `rls_filter.filterSet` rules are evaluated.
     - Runtime Macro Substitution:
       - `$CURRENT_USER_ID` -> `user.id`
       - `$CURRENT_USER_EMAIL` -> `user.email`
     - Evaluated in query pipeline (`RecordPermissionService.wrapView`) and response filtering (`RbacRlsInterceptor`).

#### 4.2.3 Record Revisions & Revert
- **Schema**:
  - `custom_record_revisions`: `id UUID PK`, `base_id VARCHAR(128)`, `table_id VARCHAR(128)`, `record_id VARCHAR(128)`, `user_id VARCHAR(128)`, `user_email VARCHAR(255)`, `operation VARCHAR(16)` (`'CREATE'|'UPDATE'|'DELETE'|'REVERT'`), `changed_fields JSONB`, `previous_snapshot JSONB`, `new_snapshot JSONB`, `created_at TIMESTAMPTZ`.
  - Indexes: `idx_record_revisions_lookup` on `(table_id, record_id)` and `idx_teable_revisions_lookup` on `(table_id, record_id, created_at DESC)`.
- **Operations**:
  - `CREATE`: `previous_snapshot = {}`, `new_snapshot = fields`, `changed_fields = fields`.
  - `UPDATE`: `previous_snapshot = beforeState`, `new_snapshot = afterState`, `changed_fields = delta`.
  - `DELETE`: `previous_snapshot = finalState`, `new_snapshot = {}`, `changed_fields = {}`.
  - `REVERT`: restores target fields to the record, appends new revision with `operation = 'REVERT'`.
- **Service**: `apps/nestjs-backend/src/features/custom-enterprise/services/record-revision.service.ts`
  - `logRevision(...)`
  - `getRevisions(tableId, recordId, options)`
  - `revertToRevision(revisionId, actingUser)`

#### 4.2.4 Cloudflare R2 Base Snapshots
- **Schema**:
  - `custom_base_snapshots`: `id UUID PK`, `base_id VARCHAR(128)`, `name VARCHAR(255)`, `description TEXT`, `r2_object_key TEXT`, `size_bytes BIGINT`, `table_count INT`, `record_count BIGINT`, `created_by VARCHAR(128)`, `created_at TIMESTAMPTZ`.
  - Indexes: `idx_base_snapshots_base` on `(base_id)`, `idx_teable_snapshots_base` on `(base_id, created_at DESC)`.
- **Service**: `apps/nestjs-backend/src/features/custom-enterprise/services/base-snapshot.service.ts`
  - `createBaseSnapshot(baseId, name, description, userId)`: dumps `table_meta`, `field`, `view`, and physical rows from Supabase PostgreSQL; compresses to `.json.gz`; uploads to R2 via S3 client; saves metadata row.
  - `restoreBaseSnapshot(snapshotId)`: downloads `.json.gz` from R2; unzips; transactionally deletes existing rows in physical tables and batch-inserts snapshot data; preserves relational links and attachment structures.
  - `listBaseSnapshots(baseId)`: returns ordered snapshot history.

#### 4.2.5 Admin REST API Endpoints Specification
All controllers live in `apps/nestjs-backend/src/features/custom-enterprise/controllers/`:

1. **`EnterpriseTeamsController`** (`@Controller('api/custom-enterprise/teams')`):
   - `POST /` — Create team (Body: `CreateTeamDto` with `@IsString() @IsNotEmpty() name`, `@IsOptional() space_id`, `@IsOptional() parent_team_id`, `@IsOptional() description`)
   - `GET /` — List teams (Query: `spaceId?: string`)
   - `GET /:id` — Get team details
   - `PATCH /:id` — Update team (Body: `UpdateTeamDto`)
   - `DELETE /:id` — Delete team
   - `POST /:id/members` — Add member (Body: `AddTeamMemberDto` with `@IsString() @IsNotEmpty() user_id`, `@IsOptional() user_email`, `@IsOptional() role`)
   - `DELETE /:id/members/:userId` — Remove member
   - `GET /:id/members` — List members

2. **`EnterpriseAccessPoliciesController`** (`@Controller('api/custom-enterprise/policies')`):
   - `POST /` — Create policy (Body: `CreateAccessPolicyDto` with `@IsString() base_id`, `@IsIn(['base','table','field']) target_type`, `@IsString() target_id`, `@IsIn(['user','team']) principal_type`, `@IsString() principal_id`, `@IsOptional() can_view`, `@IsOptional() can_create`, `@IsOptional() can_edit`, `@IsOptional() can_delete`, `@IsOptional() rls_filter`)
   - `GET /` — List policies (Query: `baseId?: string`, `targetId?: string`)
   - `GET /:id` — Get policy by ID
   - `PATCH /:id` — Update policy (Body: `UpdateAccessPolicyDto`)
   - `DELETE /:id` — Delete policy

3. **`EnterpriseRecordRevisionsController`** (`@Controller('api/custom-enterprise/revisions')`):
   - `GET /:tableId/:recordId` — List revisions for record (Query: `limit?: number`, `offset?: number`)
   - `GET /detail/:revisionId` — Get revision snapshot details
   - `POST /:revisionId/revert` — Revert record to this revision state

4. **`EnterpriseBaseSnapshotsController`** (`@Controller('api/custom-enterprise/snapshots')`):
   - `POST /` — Create snapshot (Body: `CreateBaseSnapshotDto` with `@IsString() base_id`, `@IsString() name`, `@IsOptional() description`)
   - `GET /` — List snapshots for base (Query: `baseId: string`)
   - `GET /:id` — Get snapshot metadata
   - `POST /:id/restore` — Restore base from snapshot

---

## 5. Tabular Feature Inventory

## Features Discovered
| # | Category | Feature | Description | Inputs | Outputs | Error Behavior | Discovered Via |
|---|----------|---------|-------------|--------|---------|----------------|----------------|
| 1 | M3: Specialized Fields | `duration` Subtype | Time duration stored as integer seconds and formatted as `HH:MM:SS` | Integer seconds (e.g. `3665`) | Formatted string (e.g. `01:01:05`) | Negative clamped to `0`; non-numeric defaults to `0` | Spec §5.3, `field-validation.e2e-spec.ts` |
| 2 | M3: Specialized Fields | `progress` Subtype | Percentage progress bar clamped to range `[0, 100]` | Number (e.g. `50`) | Clamped number and `${pct}%` | `< 0` clamped to `0`, `> 100` clamped to `100` | Spec §5.3, `field-validation.e2e-spec.ts` |
| 3 | M3: Specialized Fields | `qrcode` Subtype | QR code 2D graphic renderer | String / URL | SVG QR Code Element | Empty/null renders blank | Spec §5.3, `SpecializedFieldRenderer.tsx` |
| 4 | M3: Specialized Fields | `barcode` Subtype | 1D Barcode graphic renderer | Alphanumeric string | Barcode Graphic Element | Empty/null renders blank | Spec §5.3, `SpecializedFieldRenderer.tsx` |
| 5 | M3: Specialized Fields | `email` Subtype | Email validation according to RFC 5322 regex | Email string | Validated string / `mailto:` link | 400 Bad Request on malformed emails | Spec §5.3, `field-validation.e2e-spec.ts` |
| 6 | M3: Specialized Fields | `url` Subtype | URL validation with protocol verification (`http:`, `https:`) | URL string | Validated URL / Clickable link | 400 Bad Request on non-http(s) or malformed | Spec §5.3, `field-validation.e2e-spec.ts` |
| 7 | M3: Specialized Fields | `phone` Subtype | Phone validation with E.164 digit length check (7–15 digits) | Phone string | Validated string / `tel:` link | 400 Bad Request if digits < 7 or > 15 | Spec §5.3, `field-validation.e2e-spec.ts` |
| 8 | M3: Persistence | Subtype Persistence | Storing field subtype in `custom_field_enhancements` | `field_id`, `table_id`, `subtype` | Stored database record | Error if field_id missing | Spec §4.1, `field-validation.e2e-spec.ts` |
| 9 | M4: Teams | Hierarchical Teams | Multi-level nested teams with parent-child links | `name`, `parent_team_id`, `space_id` | Team record with UUID | Nullifies `parent_team_id` on parent delete | Spec §4.1, `rls-and-teams.e2e-spec.ts` |
| 10 | M4: Teams | Team Membership | Assigning users to teams with specific roles | `team_id`, `user_id`, `role` | Team member record | Cascades on team delete | Spec §4.1, `rls-and-teams.e2e-spec.ts` |
| 11 | M4: Teams | Downward Inheritance | Recursive CTE view `v_effective_user_teams` cascading access | User ID | Set of effective team IDs | None (empty set if no teams) | Spec §4.1, `rls-and-teams.e2e-spec.ts` |
| 12 | M4: RLS & RBAC | Table-Level Deny | Policy with `can_view=false` blocking all access to table | `user_id`, `tableId` | 403 Forbidden | Throws `ForbiddenException` | Spec §8.2, `rls-and-teams.e2e-spec.ts` |
| 13 | M4: RLS & RBAC | Field-Level Hiding | Policy with `can_view=false` redacting field from responses | `user_id`, `fieldId` | Response with field removed | Silently stripped from payload | Spec §8.2, `rls-and-teams.e2e-spec.ts` |
| 14 | M4: RLS & RBAC | Row Filter Macro `$CURRENT_USER_EMAIL` | Dynamic filter replacing `$CURRENT_USER_EMAIL` with user email | `user.email` | Query filter condition | Records not matching are omitted | Spec §8.2, `rls-and-teams.e2e-spec.ts` |
| 15 | M4: RLS & RBAC | Row Filter Macro `$CURRENT_USER_ID` | Dynamic filter replacing `$CURRENT_USER_ID` with user ID | `user.id` | Query filter condition | Records not matching are omitted | Spec §8.2, `rls-and-teams.e2e-spec.ts` |
| 16 | M4: RLS & RBAC | Admin Bypass | Bypass all RLS and table deny checks for admin users | `user.isAdmin=true` | Unfiltered records | None | Spec §8.2, `rls-and-teams.e2e-spec.ts` |
| 17 | M4: Revisions | Revision Logging (CREATE) | Logs initial snapshot on record creation | Record ID, created fields, user | Revision row (`operation='CREATE'`) | Database insert error if invalid | Spec §4.1, `record-revisions.e2e-spec.ts` |
| 18 | M4: Revisions | Revision Logging (UPDATE) | Logs before/after snapshot and delta on update | Record ID, before, after, delta, user | Revision row (`operation='UPDATE'`) | Database insert error if invalid | Spec §4.1, `record-revisions.e2e-spec.ts` |
| 19 | M4: Revisions | Revision Logging (DELETE) | Logs previous snapshot before record deletion | Record ID, final fields, user | Revision row (`operation='DELETE'`) | Database insert error if invalid | Spec §4.1, `record-revisions.e2e-spec.ts` |
| 20 | M4: Revisions | Revision Listing | Retrieves revision history for record sorted newest first | `tableId`, `recordId` | Ordered array of revisions | None (empty array if no revisions) | Spec §4.1, `record-revisions.e2e-spec.ts` |
| 21 | M4: Revisions | Revision Revert | Restores historical record state and logs `REVERT` row | `revisionId`, acting user | `{ reverted: true, targetFields }` | 404 if revision not found | Spec §4.1, `record-revisions.e2e-spec.ts` |
| 22 | M4: Snapshots | R2 Base Snapshot Export | Gzips metadata and physical data, uploads to Cloudflare R2 | `baseId`, `name`, `description` | Snapshot metadata with R2 key | S3 PutObject error | Spec §8.1, `snapshot-roundtrip.e2e-spec.ts` |
| 23 | M4: Snapshots | R2 S3 HeadObject Verification | Verifies uploaded snapshot existence and size on R2 | `r2_object_key` | `{ ContentType, ContentLength }` | S3 404 if missing | Spec §8.1, `snapshot-roundtrip.e2e-spec.ts` |
| 24 | M4: Snapshots | Base Snapshot Restoration | Downloads from R2, unzips, transactionally repopulates DB | `snapshotId` | `{ restored: true, restoredTables }` | Rollback transaction on error | Spec §8.1, `snapshot-roundtrip.e2e-spec.ts` |
| 25 | M4: Admin API | Admin Teams CRUD | REST endpoints for team management with DTO validation | HTTP payload, DTO | Team objects / 200 OK | 400 Bad Request on invalid DTO | ORIGINAL_REQUEST.md §R2 |
| 26 | M4: Admin API | Admin Policies CRUD | REST endpoints for policy management with DTO validation | HTTP payload, DTO | Policy objects / 200 OK | 400 Bad Request on invalid DTO | ORIGINAL_REQUEST.md §R2 |
| 27 | M4: Admin API | Admin Revisions API | REST endpoints for listing revisions and triggering revert | Table ID, Record ID, Revision ID | Revision list / revert confirmation | 404 on invalid IDs | ORIGINAL_REQUEST.md §R2 |
| 28 | M4: Admin API | Admin Snapshots API | REST endpoints for creating, listing, and restoring snapshots | Base ID, Snapshot ID | Snapshot list / restore confirmation | 404 / 500 on R2 failure | ORIGINAL_REQUEST.md §R2 |

---

## Edge Cases
| # | Feature | Input | Observed Behavior |
|---|---------|-------|-------------------|
| 1 | `duration` | Negative value: `-100` | Clamped to `0` seconds, formatted as `00:00:00` |
| 2 | `duration` | Non-numeric or null: `'invalid'` / `null` | Defaults gracefully to `0` seconds (`00:00:00`) |
| 3 | `duration` | Large value exceeding 24 hours: `366500` seconds | Formats correctly to `101:48:20` without resetting hours |
| 4 | `progress` | Negative percentage: `-25` | Clamped to `0%` |
| 5 | `progress` | Over-boundary percentage: `150` | Clamped to `100%` |
| 6 | `progress` | Non-numeric string: `'not-a-number'` | Defaults gracefully to `0%` |
| 7 | `email` | Incomplete email: `'user@.missing-host'` | Rejected as invalid (returns `false` / 400) |
| 8 | `email` | Consecutive dots: `'user@domain..com'` | Rejected as invalid (returns `false` / 400) |
| 9 | `email` | Spaces in local part: `'user with spaces@domain.com'` | Rejected as invalid (returns `false` / 400) |
| 10 | `url` | Dangerous pseudo-protocol: `'javascript:alert(1)'` | Rejected as invalid protocol (only `http:` and `https:` permitted) |
| 11 | `url` | Unsupported scheme: `'ftp://server.com'` | Rejected as invalid protocol |
| 12 | `url` | URL with port, path, and query params: `'https://api.io:8443/v1?k=v'` | Accepted as valid |
| 13 | `phone` | Too few digits: `'123'` or `'+00'` | Rejected (requires between 7 and 15 digits) |
| 14 | `phone` | Punctuation formatted: `'(555) 123-4567'` | Accepted as valid (digits stripped to 10 digits) |
| 15 | Teams Hierarchy | Deep multi-level nesting: Team A -> Team B -> Team C | Member of Team A inherits membership in both Team B and Team C via recursive CTE |
| 16 | Teams Hierarchy | Cyclic parent team references or null parent | Handled gracefully via `ON DELETE SET NULL` and CTE recursion termination |
| 17 | Access Policy | Both user-specific and team-specific policies exist | Policy check checks both; if any policy imposes `can_view=false`, table access is denied (403) |
| 18 | RLS Filter | User email has special characters or uppercase | Macro substitution replaces `$CURRENT_USER_EMAIL` with exact `user.email` from session |
| 19 | Snapshot Restore | Unwanted extra rows added to table after snapshot was taken | Transactional restore executes `.del()` before batch insert, purging rogue records |
| 20 | Snapshot Restore | Multi-table linked records with foreign keys | Preserved because primary keys (`__id`) are restored identically |

---

## 6. Verification Method

To independently verify all findings and test suites:

1. **Run Enterprise Integration Tests**:
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm test:e2e:enterprise
   ```
   **Expected Result**: All 8 test suites pass, including `field-validation.e2e-spec.ts`, `rls-and-teams.e2e-spec.ts`, `record-revisions.e2e-spec.ts`, `snapshot-roundtrip.e2e-spec.ts`, and `spec-gate4-r2-rls-combined.e2e-spec.ts`.

2. **Verify Field Validation Contracts**:
   Inspect `apps/nestjs-backend/test/custom-enterprise/field-validation.e2e-spec.ts` lines 7–48 for exact regexes and formatting implementations.

3. **Verify RLS & Downward Team Inheritance**:
   Inspect `apps/nestjs-backend/test/custom-enterprise/rls-and-teams.e2e-spec.ts` lines 133–166 for verification of `v_effective_user_teams` recursive cascade.

4. **Verify R2 Base Snapshot Round-Trip**:
   Inspect `apps/nestjs-backend/test/custom-enterprise/snapshot-roundtrip.e2e-spec.ts` lines 145–233 verifying S3 HeadObject and database mutation restoration.
