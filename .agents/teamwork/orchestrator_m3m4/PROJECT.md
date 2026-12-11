# Project: Teable Enterprise Hybrid (Milestones 3 & 4)

## Architecture
- **Monorepo**: `@teable/backend` (`apps/nestjs-backend`), `@teable/app` (`apps/nextjs-app`), packages (`packages/core`, `packages/sdk`, `packages/db-main-prisma`).
- **Database**: Supabase PostgreSQL accessed via Prisma (`PRISMA_DATABASE_URL`) and Knex (`knex.module.ts`), sharing connection pooling via `PgPoolRegistry`.
- **Storage**: Cloudflare R2 accessed via S3-compatible adapter (`@aws-sdk/client-s3`) using `BACKEND_STORAGE_S3_*` env vars.
- **Cache & Infrastructure**: Zero-Redis mode (`BACKEND_CACHE_PROVIDER=memory`), in-memory Keyv map, in-memory ShareDB pub/sub, Postgres-backed queue.
- **Custom Enterprise Isolation**:
  - All custom backend NestJS code: `apps/nestjs-backend/src/features/custom-enterprise/`.
  - All custom frontend Next.js/React code: `apps/nextjs-app/src/features/custom-enterprise/`.
  - Minimal hook-ins in existing files strictly limited to module registration, universal choke point delegation (`RecordPermissionService`), cell renderer mapping, and DTO/schema bindings.

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Enterprise DB Provider | `EnterpriseDbService` providing shared Knex instance resolving missing import in `airtable-migrator.service.ts` | M3 | Backend Survey |
| 2 | Field Validation Service | `FieldValidationService` implementing RFC 5322 email regex, http/https URL validation, E.164 phone 7-15 digits, duration formatting (HH:MM:SS), progress clamping ([0, 100]) | M3 | Spec §5.3, ORIGINAL_REQUEST R1 |
| 3 | Field Subtype Interceptor | `FieldSubtypeValidationInterceptor` registered via `APP_INTERCEPTOR` checking `custom_field_enhancements.subtype` on record writes and rejecting invalid writes with 400 | M3 | ORIGINAL_REQUEST R1 |
| 4 | Frontend Barcode Dependency | Add `react-barcode` to `apps/nextjs-app` with ambient type definition `react-barcode.d.ts` | M3 | Frontend Survey |
| 5 | Specialized Frontend Renderers | `DurationRenderer`, `ProgressRenderer`, `QRCodeRenderer` (`qrcode.react`), `BarcodeRenderer` (`react-barcode`), `EmailRenderer`, `UrlRenderer`, `PhoneRenderer`, `SpecializedFieldRenderer`, and `index.ts` | M3 | Spec §5.3, ORIGINAL_REQUEST R1 |
| 6 | Frontend View Integration | Wire `SpecializedFieldRenderer` into Expanded Record View (`CellEditor`), Form View (`FormCellEditor`), and Grid View text/link formatting | M3 | Spec §5.3, Frontend Survey |
| 7 | M3 Contract & Integration Tests | Extend `field-validation.e2e-spec.ts` with API write rejection (400 on invalid values) and frontend renderer export assertions | M3 | ORIGINAL_REQUEST AC |
| 8 | Teams Service & Hierarchy | `TeamsService` managing CRUD for teams and members with parent/child hierarchy | M4 | Spec §4.1, ORIGINAL_REQUEST R2 |
| 9 | Downward Team Inheritance | Access resolution leveraging recursive CTE `v_effective_user_teams` granting parent team members access to child team assets | M4 | Spec §4.1, ORIGINAL_REQUEST R2 |
| 10 | Universal RLS Service | `EnterpriseRlsService` integrated into `RecordPermissionService.wrapView` | M4 | Spec §8.2, ORIGINAL_REQUEST R2 |
| 11 | Table-Level Deny | Enforce `can_view=false` policy on tables returning HTTP 403 Forbidden across all record data paths | M4 | Spec §8.2, ORIGINAL_REQUEST R2 |
| 12 | Field-Level Hiding | Redact fields marked `can_view=false` from record responses via `enabledFieldIds` projection filtering | M4 | Spec §8.2, ORIGINAL_REQUEST R2 |
| 13 | Row-Level Security Filtering | Inject CTE filter on queries with `$CURRENT_USER_ID` and `$CURRENT_USER_EMAIL` macro substitution | M4 | Spec §8.2, ORIGINAL_REQUEST R2 |
| 14 | Universal Choke Point Coverage | Enforce RLS across list, single GET, socket snapshot-bulk, doc-ids, search, aggregations, row-count, CSV export | M4 | Backend Survey, ORIGINAL_REQUEST R2 |
| 15 | Record Revision Logging | `RecordRevisionService` capturing `CREATE`, `UPDATE`, `DELETE`, `REVERT` with before/after snapshots and `ClsService` user context into `custom_record_revisions` | M4 | Spec §4.1, ORIGINAL_REQUEST R2 |
| 16 | Record Revision API & Revert | List revisions for a record sorted newest first; revert to prior snapshot and log `REVERT` row | M4 | Spec §4.1, ORIGINAL_REQUEST R2 |
| 17 | Cloudflare R2 Base Snapshot Export | `BaseSnapshotService` using `@aws-sdk/client-s3` and `zlib` to compress base metadata and table rows to `.json.gz` uploaded to R2, logging to `custom_base_snapshots` | M4 | Spec §8.1, ORIGINAL_REQUEST R2 |
| 18 | Cloudflare R2 Base Snapshot Restore | Download from R2, unzip, and transactionally delete and batch-insert rows, preserving relational links and attachment references | M4 | Spec §8.1, ORIGINAL_REQUEST R2 |
| 19 | Base Snapshot Listing API | List snapshots for a base from `custom_base_snapshots` ordered by `created_at DESC` | M4 | Spec §8.1, ORIGINAL_REQUEST R2 |
| 20 | Admin REST Controllers & DTOs | Dedicated controllers in `features/custom-enterprise/controllers/` for Teams, Policies, Revisions, and Snapshots with `EnterpriseAdminGuard` and class-validator DTOs | M4 | ORIGINAL_REQUEST R2 |
| 21 | Full Enterprise E2E Test Suite | Run all tests via `pnpm test:e2e:enterprise` verifying M1-M4 functionality | M5 | ORIGINAL_REQUEST AC |
| 22 | Spec §9 Gate 1 Verification | Verify zero-Redis boot with log/network check | M5 | Spec §9 Gate 1 |
| 23 | Spec §9 Gate 4 Verification | Verify R2 snapshot + RLS combined under active RLS rules | M5 | Spec §9 Gate 4 |
| 24 | Final Checkpoint Report | Generate comprehensive documentation in `docs/enterprise-m3m4-report.md` | M5 | ORIGINAL_REQUEST AC |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M3 | Specialized Field Types & Validation | Features 1–7: EnterpriseDbService, FieldValidationService, FieldSubtypeValidationInterceptor, react-barcode install & ambient types, frontend renderers, view integration, M3 contract tests | M0, M1, M2 | IN_PROGRESS |
| M4 | Security & Governance | Features 8–20: TeamsService & inheritance, EnterpriseRlsService & RecordPermissionService universal choke point (table deny 403, field hiding, RLS row filter with macro substitution), RecordRevisionService (create/update/delete/revert), BaseSnapshotService (R2 export/restore/list), Admin REST controllers & DTOs | M3 | PLANNED |
| M5 | Full Suite Verification, Spec Gates & Report | Features 21–24: Execute full E2E test suite, verify Spec §9 Gate 1 & Gate 4, produce `docs/enterprise-m3m4-report.md`, notify Sentinel | M3, M4 | PLANNED |

## Interface Contracts

### 1. Database Service Contract
- File: `apps/nestjs-backend/src/features/custom-enterprise/database/enterprise-db.service.ts`
- Exports: `EnterpriseDbService` with property `public readonly db: Knex` and method `getKnex(): Knex`.
- Resolves: `airtable-migrator.service.ts` import and unifies Knex access across all custom enterprise services.

### 2. Field Validation Service & Interceptor Contract
- File: `apps/nestjs-backend/src/features/custom-enterprise/services/field-validation.service.ts`
- Methods:
  - `validateEmail(value: unknown): boolean` (RFC 5322 regex)
  - `validateUrl(value: unknown): boolean` (`http:` and `https:` protocols)
  - `validatePhone(value: unknown): boolean` (7–15 digits, E.164 pattern)
  - `formatDuration(seconds: unknown): string` (integer seconds formatted as `HH:MM:SS`)
  - `clampAndFormatProgress(value: unknown): { clamped: number; formatted: string }` (`[0, 100]`)
- Interceptor: `FieldSubtypeValidationInterceptor` registered via `APP_INTERCEPTOR` in `CustomEnterpriseModule`.
  - Intercepts writes on `/api/table/:tableId/record*` and form submits.
  - Queries `custom_field_enhancements.subtype` for the table.
  - Rejects invalid writes with `BadRequestException` (HTTP 400).

### 3. Frontend Specialized Renderers Contract
- Directory: `apps/nextjs-app/src/features/custom-enterprise/fields/`
- Components:
  - `DurationRenderer.tsx`: monospace `HH:MM:SS`
  - `ProgressRenderer.tsx`: progress track + clamped fill + `${pct}%`
  - `QRCodeRenderer.tsx`: `<QRCodeSVG value={value} size={96} />` from `qrcode.react`
  - `BarcodeRenderer.tsx`: `<Barcode value={value} height={36} ... />` from `react-barcode`
  - `EmailRenderer.tsx`: `<a href="mailto:...">`
  - `UrlRenderer.tsx`: `<a href="..." target="_blank">`
  - `PhoneRenderer.tsx`: `<a href="tel:...">`
  - `SpecializedFieldRenderer.tsx`: dispatcher component matching `subtype`
  - `react-barcode.d.ts`: ambient type declarations for `react-barcode`
  - `index.ts`: export all renderers and types

### 4. Teams & Downward Inheritance Contract
- Service: `TeamsService` in `features/custom-enterprise/services/teams.service.ts`
- Uses: `v_effective_user_teams` recursive CTE view:
  A member of parent team A inherits membership of child team B and child team C. Access policies assigned to team B or C automatically apply to user.

### 5. Universal RLS Choke Point Contract
- Service: `RecordPermissionService.wrapView(tableId: string, builder: Knex.QueryBuilder, query?: IWrapViewQuery)`
- Behavior:
  1. Checks `user.isAdmin`: if true, bypasses checks.
  2. Resolves effective teams from `v_effective_user_teams`.
  3. Checks table-level policy: if `can_view === false`, throws `ForbiddenException` (HTTP 403).
  4. Field hiding: checks field-level policies where `can_view === false`. Excludes hidden field IDs from `enabledFieldIds`.
  5. Row-level filter: reads `rls_filter` from `custom_access_policies`, replaces `$CURRENT_USER_ID` with `cls.get('user.id')` and `$CURRENT_USER_EMAIL` with `cls.get('user.email')`.
  6. Wraps query in CTE subquery (`viewCte: 'cte_rls_' + tableId`).

### 6. Record Revisions Contract
- Service: `RecordRevisionService` in `features/custom-enterprise/services/record-revision.service.ts`
- Operations:
  - `CREATE`: logs created fields and user into `custom_record_revisions`.
  - `UPDATE`: logs before/after snapshots and changed field delta.
  - `DELETE`: logs final record snapshot before deletion.
  - `REVERT`: restores historical snapshot fields and logs `REVERT` operation.

### 7. Base Snapshot & R2 Storage Contract
- Service: `BaseSnapshotService` in `features/custom-enterprise/services/base-snapshot.service.ts`
- Methods:
  - `createSnapshot(baseId, name, description, userId)`: dumps metadata and physical table rows, gzips to `.json.gz`, uploads to R2 using S3 client, records metadata in `custom_base_snapshots`.
  - `restoreSnapshot(snapshotId)`: downloads from R2, gunzips, transactionally truncates and batch-inserts table rows, preserving link IDs and attachment references.
  - `listSnapshots(baseId)`: returns snapshot history ordered by `created_at DESC`.

### 8. Admin REST API Contract
- Controllers in `apps/nestjs-backend/src/features/custom-enterprise/controllers/`:
  - `EnterpriseTeamsController`: `/api/custom-enterprise/teams`
  - `EnterprisePoliciesController`: `/api/custom-enterprise/policies`
  - `EnterpriseRevisionsController`: `/api/custom-enterprise/revisions`
  - `EnterpriseSnapshotsController`: `/api/custom-enterprise/snapshots`
- Guard: `EnterpriseAdminGuard` verifying authentication and admin role.
- Input validation: class-validator DTOs with `ValidationPipe`.

## Code Layout
- Custom backend code: `apps/nestjs-backend/src/features/custom-enterprise/`
  - `controllers/`: Admin REST controllers and DTOs
  - `database/`: `enterprise-db.service.ts`
  - `guards/`: `enterprise-admin.guard.ts`
  - `interceptors/`: `field-subtype-validation.interceptor.ts`
  - `services/`: `field-validation.service.ts`, `teams.service.ts`, `enterprise-rls.service.ts`, `record-revision.service.ts`, `base-snapshot.service.ts`
- Custom frontend code: `apps/nextjs-app/src/features/custom-enterprise/`
  - `fields/`: Specialized field cell renderers, ambient types, index.ts
- Test suites: `apps/nestjs-backend/test/custom-enterprise/`
- Spec document: `docs/enterprise-hybrid-spec.md`
- Final checkpoint report: `docs/enterprise-m3m4-report.md`
