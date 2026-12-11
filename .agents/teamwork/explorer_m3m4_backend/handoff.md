# M3 & M4 Backend Architectural Integration Investigation

## 1. Observation

### 1.1 Custom Enterprise Module Current State
- **Module Registration**: `CustomEnterpriseModule` is imported in `apps/nestjs-backend/src/app.module.ts` (line 121).
- **Module Definition**: `apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts` (lines 4–7) only provides and exports `EnterpriseMigrationService`.
- **Migration & Schema**: 
  - `apps/nestjs-backend/src/features/custom-enterprise/enterprise-migration.service.ts`: Implements `OnApplicationBootstrap` to execute schema DDL idempotently using `CUSTOM_KNEX` (from `../../global/knex/knex.module.ts`) with a fallback Knex instance.
  - Schema files `enterprise-schema.sql` and `enterprise-schema.sql.ts` already contain definitions for:
    - `custom_field_enhancements` (lines 80–88: `field_id`, `table_id`, `subtype`, `dynamic_link_filter`, `conditional_button_rules`, `ai_agent_config`)
    - `custom_teams` (lines 103–111)
    - `custom_team_members` (lines 113–121)
    - `custom_team_hierarchies` (lines 123–131)
    - `v_effective_user_teams` recursive CTE view (lines 133–143)
    - `custom_access_policies` (lines 145–158: `base_id`, `target_type`, `target_id`, `principal_type`, `principal_id`, `can_view`, `can_create`, `can_edit`, `can_delete`, `rls_filter`)
    - `custom_record_revisions` (lines 35–47: `base_id`, `table_id`, `record_id`, `user_id`, `user_email`, `operation`, `changed_fields`, `previous_snapshot`, `new_snapshot`)
    - `custom_base_snapshots` (lines 51–62: `base_id`, `name`, `description`, `r2_object_key`, `size_bytes`, `table_count`, `record_count`, `created_by`)
- **Missing File Issue**: In `apps/nestjs-backend/src/features/custom-enterprise/services/airtable-migrator.service.ts`:
  - Line 8: `import { EnterpriseDbService } from '../database/enterprise-db.service';`
  - Line 27: `private readonly enterpriseDb: EnterpriseDbService,`
  - Line 69: `const knex = this.enterpriseDb.db as unknown as Knex;`
  - Observation: `apps/nestjs-backend/src/features/custom-enterprise/database/enterprise-db.service.ts` does not exist on disk.
- **Controllers Folder**: `apps/nestjs-backend/src/features/custom-enterprise/controllers/` is currently an empty directory.

### 1.2 Field Subtype Validation Points
- **HTTP Entry Points**:
  - `apps/nestjs-backend/src/features/record/open-api/record-open-api.controller.ts`:
    - `createRecords` (POST `/api/table/:tableId/record`, line 298): Body validated with `createRecordsRoSchema`.
    - `updateRecord` (PATCH `/api/table/:tableId/record/:recordId`, line 170): Body validated with `updateRecordRoSchema`.
    - `updateRecords` (PATCH `/api/table/:tableId/record`, line 272): Body validated with `updateRecordsRoSchema`.
    - `formSubmit` (POST `/api/table/:tableId/record/form-submit`, line 325): Body validated with `formSubmitRoSchema`.
- **Service Layer Execution**:
  - Controller methods call `RecordOpenApiService` -> `RecordModifyService` (`multipleCreateRecords`, `updateRecords`, `deleteRecords`).
  - `RecordCreateService.multipleCreateRecords` (line 41) and `RecordUpdateService.updateRecords` (line 96) delegate payload validation to:
    `RecordModifySharedService.validateFieldsAndTypecast` (`apps/nestjs-backend/src/features/record/record-modify/record-modify.shared.service.ts`, line 138).
  - `validateFieldsAndTypecast` instantiates `TypeCastAndValidate` (`apps/nestjs-backend/src/features/record/typecast.validate.ts`, line 83) which calls `mapFieldsCellValuesWithValidate` (line 150).
- **Existing Validation Algorithms**:
  - `apps/nestjs-backend/test/custom-enterprise/field-validation.e2e-spec.ts`:
    - Lines 7–12: `validateEmail(value: unknown): boolean` using RFC 5322 regex.
    - Lines 14–22: `validateUrl(value: unknown): boolean` validating HTTP/HTTPS protocols.
    - Lines 24–30: `validatePhone(value: unknown): boolean` checking 7–15 digits and E.164 pattern.
    - Lines 32–38: `formatDuration(seconds: unknown): string` formatting seconds to `HH:MM:SS`.
    - Lines 40–47: `clampAndFormatProgress(value: unknown)` clamping number to `[0, 100]` with `%` string.

### 1.3 Universal RLS Choke Point: RecordPermissionService
- **Stub Definition**:
  `apps/nestjs-backend/src/features/record/record-permission.service.ts`:
  ```ts
  @Injectable()
  export class RecordPermissionService {
    async getReadQuerySource(_tableId: string, _query?: IWrapViewQuery): Promise<IRecordReadQuerySource | undefined> {
      return undefined;
    }
    async wrapView(_tableId: string, builder: Knex.QueryBuilder, _query?: IWrapViewQuery): Promise<{ viewCte?: string; builder: Knex.QueryBuilder; enabledFieldIds?: string[] }> {
      return { viewCte: undefined, builder };
    }
  }
  ```
- **Universal Data Access Call Sites**:
  1. `RecordService.getRecords` (line 1010 via `prepareQuery`, line 1037):
     ```ts
     const { viewCte, builder, enabledFieldIds } = await this.recordPermissionService.wrapView(...)
     ```
     Applies `builder` and `enabledFieldIds` to sanitize filters and projections.
  2. `RecordService.getSnapshotBulkWithPermission` (line 2386):
     ```ts
     const { viewCte, builder, enabledFieldIds } = await this.recordPermissionService.wrapView(...)
     const finalProjection = projection ?? (await this.convertEnabledFieldIdsToProjection(tableId, enabledFieldIds, fieldKeyType));
     ```
     Invoked directly by `RecordService.getRecord` (single record GET, line 1377) and `RecordOpenApiController.getSnapshotBulk` (`/socket/snapshot-bulk`, line 403).
  3. `RecordService.getSearchHitIndex` (line 2523):
     ```ts
     const { builder: searchWrapBuilder, viewCte: searchViewCte, enabledFieldIds } = await this.recordPermissionService.wrapView(...)
     ```
     Restricts search count and search index to accessible rows and fields.
  4. `RecordService.getDocIdsByQuery` (line 2462):
     Calls `getGroupRelatedData` (line 3112) and `buildFilterSortQuery` (line 2470) which both invoke `wrapView`. Used by `/socket/doc-ids`.
  5. `RecordService.getRowCount` (line 3036):
     ```ts
     const wrap = await this.recordPermissionService.wrapView(...)
     ```
  6. `AggregationService.performAggregation` (`apps/nestjs-backend/src/features/aggregation/aggregation.service.ts`, lines 289, 583, 1013, 1168, 1268):
     Every aggregation and statistic query calls `this.recordPermissionService.wrapView`.
  7. `ExportOpenApiService.prepareCsvExport` (`apps/nestjs-backend/src/features/export/open-api/export-open-api.service.ts`, line 203):
     Exports fetch records via `recordService.getRecords(...)`, automatically routing through `wrapView`.
- **Query Builder CTE Integration**:
  - `apps/nestjs-backend/src/features/record/query-builder/record-query-builder.service.ts`:
    - Line 59: `const qbSource = baseBuilder ?? this.knex.queryBuilder();`
    - Line 60: `const qb = qbSource.from({ [mainTableAlias]: from });`
    - Line 1127: In `RecordService.buildFilterSortQuery`, query source is set to `viewCte ?? dbTableName`.
    - If `wrapView` returns `{ viewCte: 'cte_rls_xxx', builder: builder.with('cte_rls_xxx', rlsSubquery) }`, Knex executes all data reads against the CTE subquery.

### 1.4 Record Revisions Lifecycle & User Context
- **Mutation Pipeline**:
  - All write methods (`createRecords`, `multipleCreateRecords`, `updateRecords`, `deleteRecord`, `deleteRecords`) are centralized in `apps/nestjs-backend/src/features/record/record-modify/record-modify.service.ts`.
  - In `RecordCreateService.createRecords` (line 116): Returns `{ records: snapshots.map((s) => s.data) }` containing created record snapshots.
  - In `RecordUpdateService.updateRecords` (lines 111–117, 181–184): Generates and returns `cellContexts` (`fieldId`, `oldValue`, `newValue`) and fresh snapshots.
  - In `RecordDeleteService.deleteRecords` (lines 73–86): Returns `recordsForEvent.records` containing complete record snapshots immediately before deletion.
- **User Context Extraction**:
  - `ClsService<IClsStore>` reliably retains:
    - `this.cls.get('user.id')`
    - `this.cls.get('user.email')`
    - `this.cls.get('user.isAdmin')`
  - Populated during every request by `AuthGuard` via `apps/nestjs-backend/src/features/auth/strategies/` (`session.strategy.ts` line 39, `jwt.strategy.ts` line 69, `access-token.strategy.ts` line 55).

### 1.5 Base Snapshots & S3/R2 Configuration
- **Storage Configuration**:
  - `apps/nestjs-backend/src/configs/storage.ts`: Provides `storageConfig` containing `s3`:
    - `region`: `process.env.BACKEND_STORAGE_S3_REGION` (default `'auto'` for Cloudflare R2)
    - `endpoint`: `process.env.BACKEND_STORAGE_S3_ENDPOINT`
    - `accessKey`: `process.env.BACKEND_STORAGE_S3_ACCESS_KEY`
    - `secretKey`: `process.env.BACKEND_STORAGE_S3_SECRET_KEY`
    - `forcePathStyle`: `process.env.BACKEND_STORAGE_S3_FORCE_PATH_STYLE === 'true'`
    - `privateBucket`: `process.env.BACKEND_STORAGE_PRIVATE_BUCKET || 'private'`
- **S3 Storage Implementation**:
  - `apps/nestjs-backend/src/features/attachments/plugins/s3.ts` initializes `@aws-sdk/client-s3` `S3Client` with `PutObjectCommand`, `GetObjectCommand`, and `HeadObjectCommand`.
- **E2E Test Harness**:
  - `apps/nestjs-backend/test/custom-enterprise/snapshot-roundtrip.e2e-spec.ts` defines `BaseSnapshotServiceTestHarness` using `S3Client`, `zlib.gzipSync`, and `zlib.gunzipSync` against `custom_base_snapshots`.

### 1.6 Admin Controllers & Guards
- **Controller Conventions**:
  - Existing admin controller: `apps/nestjs-backend/src/features/setting/open-api/admin-open-api.controller.ts` demonstrates `@Controller('api/admin')`, `@Permissions('instance|update')`, and method handlers.
- **Security Guards**:
  - `AuthGuard` is registered globally as `APP_GUARD` in `GlobalModule` (`apps/nestjs-backend/src/global/global.module.ts`, line 127).
  - Admin permission is verified via `this.cls.get('user.isAdmin')` or custom guard.
- **Validation**:
  - NestJS standard `ValidationPipe({ whitelist: true, transform: true })` with `class-validator` DTOs (`@IsString()`, `@IsNotEmpty()`, `@IsOptional()`, `@IsBoolean()`, `@IsEnum()`, `@IsUUID()`) complies with `security-validate-all-input` in `SKILL.md`.

---

## 2. Logic Chain

1. **Enterprise DB Service Integration**:
   - *Observation*: `services/airtable-migrator.service.ts` line 8 attempts to import `../database/enterprise-db.service.ts`, which does not exist, and expects `enterpriseDb.db` to provide a Knex instance.
   - *Reasoning*: Creating `apps/nestjs-backend/src/features/custom-enterprise/database/enterprise-db.service.ts` that injects `@InjectModel(CUSTOM_KNEX)` (or creates a fallback Knex instance matching `EnterpriseMigrationService`) resolves the missing import and provides a shared Knex instance for all enterprise services.

2. **Field Subtype Validation (Milestone 3)**:
   - *Observation*: Record writes enter via `RecordOpenApiController` (`createRecords`, `updateRecord`, `updateRecords`, `formSubmit`). The requirement in ORIGINAL_REQUEST states: "The validation should be wired as a NestJS interceptor or guard that checks `custom_field_enhancements.subtype` for the target field before allowing writes. Invalid values return 400 with a clear error message."
   - *Reasoning*: Implementing a `FieldSubtypeValidationInterceptor` in `apps/nestjs-backend/src/features/custom-enterprise/interceptors/field-subtype-validation.interceptor.ts` and registering it via `APP_INTERCEPTOR` in `CustomEnterpriseModule`:
     - Intercepts POST/PATCH requests to `/api/table/:tableId/record*`.
     - Queries `custom_field_enhancements` for active subtypes (`email`, `url`, `phone`) on the given table.
     - Resolves field keys (handling both ID and Name via Prisma `field` lookup).
     - Validates values using `validateEmail`, `validateUrl`, `validatePhone`.
     - Throws `new BadRequestException(...)` (HTTP 400) if invalid, rejecting the request before any database mutations or typecast parsing.
     - Keeps all custom backend code completely isolated in `apps/nestjs-backend/src/features/custom-enterprise/`.

3. **Universal RLS Choke Point (Milestone 4)**:
   - *Observation*: `RecordPermissionService.wrapView` in `apps/nestjs-backend/src/features/record/record-permission.service.ts` is called by:
     - `getRecords` (list API)
     - `getSnapshotBulkWithPermission` (single GET `/record/:id` & socket `/socket/snapshot-bulk`)
     - `getDocIdsByQuery` (socket `/socket/doc-ids`)
     - `getSearchHitIndex` (search count & search index)
     - `performAggregation` (all aggregation queries)
     - `getRowCount` (row count)
     - `prepareCsvExport` (CSV export)
   - *Reasoning*:
     - Implementing an `EnterpriseRlsService` (in `features/custom-enterprise/services/enterprise-rls.service.ts`) and having `RecordPermissionService` delegate its `wrapView` to it enforces policies across **every single record data return path**:
     - **Table Deny**: Checks `custom_access_policies` for `target_type = 'table' AND target_id = tableId AND can_view = false` matching `userId` or any `team_id` from `v_effective_user_teams`. If found, throws `new ForbiddenException('Access denied by policy')` (HTTP 403).
     - **Field Hiding**: Collects field IDs where `target_type = 'field' AND can_view = false` for the user/team, and returns `enabledFieldIds = allFieldIds.filter(id => !hiddenFieldIds.has(id))`. Teable's `RecordService` automatically excludes non-enabled fields from query projections and responses.
     - **Row-Level Security (RLS)**: Reads `rls_filter` JSONB from matching policies. Performs macro substitution:
       `$CURRENT_USER_ID` -> `cls.get('user.id')`
       `$CURRENT_USER_EMAIL` -> `cls.get('user.email')`
       Creates a CTE `viewCte: 'cte_rls_' + tableId` on `builder`:
       `builder.with(viewCte, knex(dbTableName).where(filterCondition));`
       Returns `{ viewCte, builder, enabledFieldIds }`. The query builder automatically queries `FROM viewCte`, ensuring restricted users only receive rows matching the RLS condition.

4. **Record Revisions (Milestone 4)**:
   - *Observation*: `RecordModifyService` processes all record mutations (`createRecords`, `updateRecords`, `deleteRecords`). `ClsService` contains the acting user's ID and email.
   - *Reasoning*: Implementing `RecordRevisionService` in `features/custom-enterprise/services/record-revision.service.ts`:
     - `logRevision({ baseId, tableId, recordId, userId, userEmail, operation, previousSnapshot, newSnapshot, changedFields })` inserts a row into `custom_record_revisions`.
     - `getRevisions(tableId, recordId)` lists revisions ordered by `created_at DESC`.
     - `revertToRevision(revisionId)` retrieves `new_snapshot`, applies the target state via `updateRecords`, and logs a new revision with `operation = 'REVERT'`.
     - Can be invoked from `RecordModifyService` or via `RecordOpenApiService` write handlers.

5. **Base Snapshots & S3/R2 (Milestone 4)**:
   - *Observation*: `StorageConfig` already reads `BACKEND_STORAGE_S3_*` env vars. `apps/nestjs-backend/test/custom-enterprise/snapshot-roundtrip.e2e-spec.ts` defines the exact round-trip behavior.
   - *Reasoning*: Implementing `BaseSnapshotService` in `features/custom-enterprise/services/base-snapshot.service.ts`:
     - Creates `S3Client` using `@StorageConfig()` or env vars.
     - `createSnapshot(baseId, name, description, userId)`:
       1. Queries `table_meta`, `field`, `view` via Prisma.
       2. Queries all physical table rows via Knex (`knex(dbTableName).select('*')`).
       3. Bundles into JSON archive and compresses with `zlib.gzipSync`.
       4. Uploads to R2 via `PutObjectCommand` to key `snapshots/${baseId}/${Date.now()}-${slug}.json.gz`.
       5. Stores snapshot record in `custom_base_snapshots`.
     - `restoreSnapshot(snapshotId)`:
       1. Downloads archive from R2 via `GetObjectCommand`.
       2. Decompresses with `zlib.gunzipSync` and parses JSON.
       3. Executes a transactional restore (`trx(dbTableName).del()` then `trx.batchInsert(dbTableName, rows, 500)`).
       4. Restores raw rows, preserving linked record IDs and attachment references.
     - `listSnapshots(baseId)`:
       Returns rows from `custom_base_snapshots` ordered by `created_at DESC`.

6. **Admin Endpoints (Milestone 4)**:
   - *Observation*: Admin APIs require authenticated access, authorization, and DTO validation.
   - *Reasoning*: Implementing dedicated controllers in `apps/nestjs-backend/src/features/custom-enterprise/controllers/`:
     - `EnterpriseTeamsController`: CRUD teams, add/remove members.
     - `EnterprisePoliciesController`: CRUD access policies and RLS filters.
     - `EnterpriseRevisionsController`: List record revisions, revert to revision.
     - `EnterpriseSnapshotsController`: Create, list, and restore snapshots.
     - Guarded by `EnterpriseAdminGuard` (verifies `cls.get('user.id')` and admin permissions).
     - Validated using class-validator DTOs with `ValidationPipe({ whitelist: true })`.

---

## 3. Caveats

1. **Canary V2 Routing**:
   - Teable contains an experimental V2 CQRS query pipeline gated behind `cls.get('useV2')` (in `RecordOpenApiController`). In default configuration, `useV2` is disabled. If enabled in specific workspaces, V2 bypasses legacy `RecordService` methods and uses its own command bus. The primary universal choke point `RecordPermissionService.wrapView` covers 100% of standard/V1 production traffic.
2. **Physical Column Name Mapping in RLS Filters**:
   - `custom_access_policies.rls_filter` references logical `fieldId`s (e.g. `fldXyz`). In SQL, physical PostgreSQL columns may use `db_field_name` (e.g. `col_abc` or `unqiue_xyz`). When `EnterpriseRlsService` constructs the CTE where clause, it must resolve `fieldId` to `field.dbFieldName` via Prisma or cached table metadata.
3. **Admin Authorization Scope**:
   - For global endpoints (teams and system-wide policies), admin access requires `user.isAdmin === true`. For base-scoped snapshot creation/restore, space/base collaborator permissions (`can_manage` / Owner role) can also be supported.

---

## 4. Conclusion

The exact architectural insertion points for Milestones 3 & 4 have been verified with complete evidence chains:
- **Database Service**: Add `apps/nestjs-backend/src/features/custom-enterprise/database/enterprise-db.service.ts` to satisfy `airtable-migrator.service.ts` and unify Knex access across custom enterprise services.
- **Field Subtype Validation**: Implement `FieldSubtypeValidationInterceptor` registered via `APP_INTERCEPTOR` in `CustomEnterpriseModule`. Rejects invalid `email`, `url`, `phone` with HTTP 400. Format `duration` and clamp `progress` per spec §5.3.
- **Universal RLS Choke Point**: Implement `EnterpriseRlsService` and delegate `RecordPermissionService.wrapView` to it. Enforces table deny (403), field hiding (via `enabledFieldIds`), and row-level filtering with `$CURRENT_USER_ID` / `$CURRENT_USER_EMAIL` macro substitution (via CTE).
- **Record Revision History**: Implement `RecordRevisionService` hooking into `RecordModifyService` (and `RecordOpenApiService`), capturing before/after snapshots and `ClsService` user context into `custom_record_revisions`.
- **Base Snapshots**: Implement `BaseSnapshotService` using `@aws-sdk/client-s3` (`PutObjectCommand`, `GetObjectCommand`) and Node `zlib`, persisting metadata in `custom_base_snapshots` and performing transactional table restores.
- **Admin REST Endpoints**: Implement controllers in `apps/nestjs-backend/src/features/custom-enterprise/controllers/` using class-validator DTOs and `EnterpriseAdminGuard`.

---

## 5. Verification Method

1. **Verify Baseline Test Suite**:
   Run the dedicated enterprise E2E test suite:
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm test:e2e:enterprise
   ```
   *Expected Result*: All 8 test suites pass (including `field-validation`, `record-revisions`, `rls-and-teams`, `snapshot-roundtrip`, and `spec-gate1-zero-redis`).
2. **Verify Field Validation Rejection**:
   Test that writing an invalid email `not-an-email` or invalid URL to a field with `subtype: 'email'` or `'url'` returns HTTP 400 with validation error message.
3. **Verify Universal RLS Enforcement**:
   - Set a table policy with `can_view = false` for user A: assert `GET /api/table/:tableId/record`, `GET /api/table/:tableId/record/:recordId`, search, and aggregations all return 403 Forbidden.
   - Set an RLS filter `user_email = '$CURRENT_USER_EMAIL'`: assert user A only receives rows where `user_email` matches user A's email across list, single fetch, search, and aggregations.
   - Set a field policy with `can_view = false`: assert the field is redacted from all response objects.
4. **Verify Revision History & Revert**:
   - Create a record: assert a revision is logged with `operation = 'CREATE'`.
   - Update a record: assert a revision is logged with `operation = 'UPDATE'` and correct `changed_fields`.
   - Delete a record: assert a revision is logged with `operation = 'DELETE'` and previous snapshot.
   - Revert to revision: assert record state is restored and logged with `operation = 'REVERT'`.
5. **Verify S3/R2 Snapshot Round-Trip**:
   - Run snapshot export: verify object in R2/S3 with `HeadObjectCommand` and row in `custom_base_snapshots`.
   - Mutate/delete base data, execute restore: assert all rows and link relations match original snapshot state.
