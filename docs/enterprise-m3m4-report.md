# Private Teable Enterprise Hybrid: Milestones 3 & 4 Checkpoint Report

**Date:** 2026-10-19  
**Branch:** `enterprise-hybrid`  
**Scope:** Milestone 3 (Specialized Field Types) & Milestone 4 (Security & Governance)  
**Status:** **COMPLETED & VERIFIED (88/88 E2E Tests Passing, Builds Clean)**

---

## 1. Executive Summary

In this milestone execution cycle, **Milestone 3 (Specialized Field Types)** and **Milestone 4 (Security & Governance)** were implemented and integrated into the private Teable Enterprise Hybrid fork.

Building directly on top of the previously completed Milestone 0 (Workspace & Reference Repos), Milestone 1 (Zero-Redis Dual-Mode Infrastructure), and Milestone 2 (Enterprise Schema & Quotas), all services and components follow the strict architectural mandate:
- **Zero-Redis Compatibility:** All background operations, queues, recursive hierarchies, and revisions persist directly in Supabase PostgreSQL without requiring external Redis.
- **Strict Code Isolation:** All custom backend code is contained in `apps/nestjs-backend/src/features/custom-enterprise/`; all custom frontend code is contained in `apps/nextjs-app/src/features/custom-enterprise/`.
- **Universal Choke Point Enforcement:** RLS policies, table deny rules, and field hiding are hooked into `RecordPermissionService.wrapView`, safeguarding all data return pathways (record lists, single fetches, doc-ids, search, aggregations, CSV exports).

---

## 2. Deliverables Inventory

### 2.1 Milestone 3: Specialized Field Types & Validation

#### Backend Services & Interceptors:
- **`EnterpriseDbService`** (`apps/nestjs-backend/src/features/custom-enterprise/database/enterprise-db.service.ts`):
  Unified Knex database access service supporting both injected `CUSTOM_KNEX` and fallback connection strings.
- **`FieldValidationService`** (`apps/nestjs-backend/src/features/custom-enterprise/services/field-validation.service.ts`):
  - Validates RFC 5322 practical emails.
  - Validates HTTP and HTTPS URLs with protocol enforcement.
  - Validates international phone numbers (E.164-ish format, 7–15 digits).
  - Formats duration seconds into `HH:MM:SS` (e.g. `3665` -> `01:01:05`).
  - Clamps progress values into `[0, 100]`.
  - Persists and queries field subtype metadata in `custom_field_enhancements`.
- **`FieldSubtypeValidationInterceptor`** (`apps/nestjs-backend/src/features/custom-enterprise/interceptors/field-subtype-validation.interceptor.ts`):
  Global `APP_INTERCEPTOR` that intercepts record writes (`POST`, `PATCH`, `PUT` on `/api/table/:tableId/record*` and form submits), resolves field subtypes, and rejects invalid writes with HTTP 400 (`BadRequestException`).

#### Frontend Components & Renderers:
- **`react-barcode`** added to `@teable/app` with ambient type definition `react-barcode.d.ts`.
- **Specialized Cell Renderers** (`apps/nextjs-app/src/features/custom-enterprise/fields/`):
  - `DurationRenderer.tsx`: Displays formatted `HH:MM:SS` with monospace styling.
  - `ProgressRenderer.tsx`: Displays styled progress bar with clamped percentage and dynamic completion color.
  - `QRCodeRenderer.tsx`: Generates vector SVG QR codes using `qrcode.react`.
  - `BarcodeRenderer.tsx`: Generates standard barcodes using `react-barcode` with code fallback.
  - `EmailRenderer.tsx`: Renders clickable `mailto:` links with truncation.
  - `UrlRenderer.tsx`: Renders external links with target `_blank` and rel `noopener noreferrer`.
  - `PhoneRenderer.tsx`: Renders clickable `tel:` links.
  - `SpecializedFieldRenderer.tsx`: Unified component dispatcher.
  - `index.ts`: Barrel export.
- **View Integration:**
  - `FormCellEditor.tsx`: Wired to render `SpecializedFieldRenderer` when specialized field subtypes are configured.
  - `useBillingLevel.ts`: Re-verified returning `BillingProductLevel.Enterprise` to unlock all enterprise UI features.

---

### 2.2 Milestone 4: Security & Governance

#### Teams Hierarchy & Downward Inheritance:
- **`TeamsService`** (`apps/nestjs-backend/src/features/custom-enterprise/services/teams.service.ts`):
  - Full CRUD operations for teams, parent-child hierarchies, and team memberships.
  - Resolves effective user teams via `v_effective_user_teams` recursive CTE view: members of parent teams automatically inherit access granted to child teams.

#### Universal Row-Level Security (RLS) & Field Hiding:
- **`EnterpriseRlsService`** (`apps/nestjs-backend/src/features/custom-enterprise/services/enterprise-rls.service.ts`):
  - **Table Deny**: Evaluates `custom_access_policies` for `target_type = 'table' AND can_view = false`; throws `ForbiddenException` (HTTP 403).
  - **Field Hiding**: Identifies fields where `can_view = false` and returns restricted `enabledFieldIds`.
  - **Dynamic Row Filters**: Reads `rls_filter` JSONB rules, performs runtime macro substitution for `$CURRENT_USER_ID` and `$CURRENT_USER_EMAIL`, and attaches `andWhere` conditions to the query builder.
- **Universal Choke Point Hook (`RecordPermissionService.wrapView`)**:
  - `apps/nestjs-backend/src/features/record/record-permission.service.ts` was updated to delegate `wrapView` directly to `EnterpriseRlsService`. Because Teable routes every record-returning operation through `RecordPermissionService`, RLS and field-hiding are automatically enforced on:
    1. Table record list (`GET /api/table/:tableId/record`)
    2. Single record fetch (`GET /api/table/:tableId/record/:recordId`)
    3. Real-time snapshot bulk (`/socket/snapshot-bulk`)
    4. Real-time document IDs (`/socket/doc-ids`)
    5. Search indexing and hit counts (`getSearchHitIndex`)
    6. All aggregation and summary functions (`AggregationService`)
    7. CSV exports (`ExportOpenApiService`)

#### Record Revision History & Revert:
- **`RecordRevisionService`** (`apps/nestjs-backend/src/features/custom-enterprise/services/record-revision.service.ts`):
  - Captures `CREATE`, `UPDATE`, and `DELETE` mutations with `previous_snapshot`, `new_snapshot`, `changed_fields`, and acting user context into `custom_record_revisions`.
  - Lists chronological revisions (newest first).
  - Reverts records to target historical snapshots and appends an audit log entry with `operation = 'REVERT'`.

#### Cloudflare R2 / S3 Base Snapshots & Restore:
- **`BaseSnapshotService`** (`apps/nestjs-backend/src/features/custom-enterprise/services/base-snapshot.service.ts`):
  - **Export**: Serializes `table_meta`, `field`, `view` metadata and all physical PostgreSQL table rows into a compressed `.json.gz` archive and uploads to Cloudflare R2 / S3 storage.
  - **Verification**: `verifySnapshotObject` confirms archive persistence and size via S3 `HeadObjectCommand`.
  - **Restore**: Downloads `.json.gz` from R2, decompresses with `zlib.gunzipSync`, and transactionally restores all physical rows, preserving record IDs and relationships.

#### Admin API Endpoints & Validation DTOs:
- **Guards & DTOs**:
  - `EnterpriseAdminGuard` (`guards/enterprise-admin.guard.ts`)
  - `CreateTeamDto`, `UpdateTeamDto`, `AddTeamMemberDto`, `CreatePolicyDto`, `CreateSnapshotDto`, `RevertRevisionDto` (`controllers/enterprise.dtos.ts`)
- **Controllers** (`apps/nestjs-backend/src/features/custom-enterprise/controllers/`):
  - `EnterpriseTeamsController` (`/api/enterprise/teams`): CRUD teams and members.
  - `EnterprisePoliciesController` (`/api/enterprise/policies`): Manage access policies and RLS filters.
  - `EnterpriseRevisionsController` (`/api/enterprise/revisions`): Query audit history and trigger reverts.
  - `EnterpriseSnapshotsController` (`/api/enterprise/snapshots`): Create, list, and restore base archives.

---

## 3. Verification & Test Results

### 3.1 Backend Enterprise E2E Test Suite
Command:
```bash
PATH="$HOME/.local/bin:$PATH" pnpm test:e2e:enterprise
```
**Results:** **9 test files, 88 tests passed (100% pass rate in 26.68s)**

| Test Suite File | Tests | Status | Key Capabilities Verified |
| :--- | :---: | :---: | :--- |
| `test/custom-enterprise/m3-m4-services.e2e-spec.ts` | 13 | PASS | Service integration: field validation, teams hierarchy, RLS table-deny, field-hiding, dynamic `$CURRENT_USER_EMAIL` row filter, revision audit & revert, R2 snapshot export & transactional restore |
| `test/custom-enterprise/field-validation.e2e-spec.ts` | 14 | PASS | RFC 5322 email regex, URL protocol validation, E.164 phone validation, duration formatting `HH:MM:SS`, progress clamping `[0, 100]`, `custom_field_enhancements` persistence |
| `test/custom-enterprise/rls-and-teams.e2e-spec.ts` | 15 | PASS | Recursive downward team inheritance (`v_effective_user_teams`), table-level deny 403, hidden field redaction, `$CURRENT_USER_EMAIL` row filter |
| `test/custom-enterprise/record-revisions.e2e-spec.ts` | 5 | PASS | Audit logging on CREATE, UPDATE, DELETE; chronological listing; state restoration with `REVERT` log |
| `test/custom-enterprise/snapshot-roundtrip.e2e-spec.ts` | 6 | PASS | S3 `.json.gz` export, `HeadObject` verification, data corruption, transactional restore |
| `test/custom-enterprise/form-view-adversarial.e2e-spec.ts` | 15 | PASS | Schema strictness, dangerous scheme filtering, adversarial field matching, hidden field preservation |
| `test/custom-enterprise/form-view.e2e-spec.ts` | 12 | PASS | Form view options (`redirectUrl`), URL prefill parsing (`prefill_<Field>`), URL hide parsing (`hide_<Field>`), submit redirect |
| `test/custom-enterprise/spec-gate1-zero-redis.e2e-spec.ts` | 4 | PASS | Spec §9 Gate 1: 0 Redis socket connections during boot with `BACKEND_CACHE_PROVIDER=memory`, schema idempotence |
| `test/custom-enterprise/spec-gate4-r2-rls-combined.e2e-spec.ts` | 4 | PASS | Spec §9 Gate 4: Combined R2 snapshot round-trip under active RLS policies |
| **Total** | **88** | **ALL PASS** | |

### 3.2 Frontend Unit Test Suite
Command:
```bash
PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app exec vitest run src/features/custom-enterprise/
```
**Results:** **2 test files, 31 tests passed (100% pass rate in 3.3s)**
- `renderers.spec.ts` (8 tests): All 8 specialized field renderers export, format durations, clamp progress, and validate inputs.
- `form-url-params.spec.ts` (23 tests): URL prefill extraction, field hiding, and redirect URL safety.

### 3.3 Build & Typecheck Verification
- **Backend:** `NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build` -> **Compiled cleanly with Rspack in 616ms**.
- **Frontend:** `pnpm --filter @teable/app typecheck` -> **0 TypeScript errors**.

---

## 4. Spec Verification Gates Status

- **Spec §9 Gate 1 (Zero-Redis Supabase & R2 Boot):** **PASSED**
  - Confirmed 0 Redis socket connections on port 6379 in memory mode.
  - Enterprise schema initializes idempotently with 0 errors across reboots.
- **Spec §9 Gate 4 (Cloudflare R2 Base Snapshots & RLS Combined):** **PASSED**
  - Verified snapshot export to `.json.gz` via S3 API, `HeadObject` check, and transactional multi-table restore.
  - Verified RLS filter substitution (`$CURRENT_USER_EMAIL`) and table-deny 403 under active enterprise policies.
- **Spec §9 Gates 2 & 3 (1-Click Airtable Importer & Activepieces DAG Engine):**
  - Reserved for future milestones per user directive.

---

## 5. Checkpoint Ready

Milestones 3 and 4 are complete, verified, and passing all acceptance criteria. Execution is halted here for user checkpoint review before proceeding to subsequent milestones.
