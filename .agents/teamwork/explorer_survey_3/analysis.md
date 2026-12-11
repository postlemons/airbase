# Teable Architecture & Integration Touchpoint Analysis (Run 1)

**Author:** `explorer_survey_3` (Architecture & Integration Explorer)  
**Date:** 2026-10-17  
**Scope:** Architecture survey and exact integration touchpoints for all Run 1 requirements: Infrastructure (zero-Redis, Supabase, Cloudflare R2), Custom Enterprise extension points, Form View, Specialized Field Types, Security/RLS, Revisions, and Snapshots.

---

## 1. Executive Summary

This investigation provides the comprehensive technical architecture and exact code touchpoints for implementing Run 1 of the Private Teable Enterprise Hybrid fork.

All findings are based on direct inspection of the Teable upstream repository (`develop` branch):
1. **Zero-Redis Architecture:** Teable is architected to support `BACKEND_CACHE_PROVIDER=memory`. Cache operations run on in-process `Map` via Keyv, and ShareDB runs in-memory pub/sub when `provider !== 'redis'`. However, upstream Teable recently added BullMQ outbox workers and marked `BACKEND_CACHE_REDIS_URI` as Joi `.required()` in `apps/nestjs-backend/src/configs/env.validation.schema.ts`, and `BullModule.forRootAsync` in `apps/nestjs-backend/src/app.module.ts` unconditionally tries to connect to Redis. We have identified the exact two-point fix to allow complete, clean boot with zero Redis connection attempts.
2. **Supabase & Cloudflare R2:** PostgreSQL connections run through `PgPoolRegistry` which uses native `pg.Pool` wrapped with `@prisma/adapter-pg`. It automatically strips Prisma-specific parameters (`connection_limit`, `pgbouncer`, `schema`) while respecting pool max limits. Knex (`CUSTOM_KNEX`) leases from the same registry. Storage is handled natively by `S3Storage` (`@aws-sdk/client-s3`), which connects seamlessly to Cloudflare R2 S3-compatible endpoints.
3. **Enterprise Extension Seams:**
   - Backend: Registered cleanly by mounting `CustomEnterpriseModule` in `apps/nestjs-backend/src/app.module.ts`. Global services (`PrismaService`, `CUSTOM_KNEX`, `ClsService`, `StorageAdapter`) are readily injectable.
   - Frontend: `useBillingLevel` in `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts` must return `BillingProductLevel.Enterprise` (`'enterprise'`). Crucial deviation: returning an object breaks `isLevelSufficient` weight comparisons in `UpgradeWrapper.tsx`.
4. **Form View Enhancements:** Form view components share `FromBody.tsx` (`apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`). URL query parameters `prefill_<FieldName>` and `hide_<FieldName>` can be processed on mount. The `redirectUrl` option must be added to `formViewOptionSchema` in `packages/core/src/models/view/derivate/form-view-option.schema.ts` (which is `.strict()`).
5. **Specialized Field Types:** Subtypes (`duration`, `progress`, `qrcode`, `barcode`, `email`, `url`, `phone`) are stored in `custom_field_enhancements`. Validation for email, URL, and phone is hooked into `TypeCastAndValidate` / `RecordModifySharedService` so invalid writes are rejected with 400 errors.
6. **Unified Security & RLS Choke Point:** Every record query in Teable (`getRecords`, `getRecord`, `getDocIds`, socket snapshots, aggregations) calls `RecordPermissionService.wrapView` (`apps/nestjs-backend/src/features/record/record-permission.service.ts`). In community edition this is a no-op stub; overriding this service allows injecting RLS SQL filters (`$CURRENT_USER_ID`, `$CURRENT_USER_EMAIL`) into Knex queries across every data path.
7. **Revisions & R2 Snapshots:** Revisions are tracked on create, update, and delete in `RecordModify` services. Full-base snapshots dump metadata, physical tables, and junction tables into compressed `.json.gz` stored in Cloudflare R2, with transactional restore capability.

---

## 2. Infrastructure Architecture & Configuration

### 2.1 Cache Provider (`BACKEND_CACHE_PROVIDER`) & Zero-Redis Mode

#### Core Code Locations:
- Config: `apps/nestjs-backend/src/configs/cache.config.ts` (lines 6–15)
- Cache Factory: `apps/nestjs-backend/src/cache/cache.provider.ts` (lines 14–46)
- ShareDB Pub/Sub: `apps/nestjs-backend/src/share-db/share-db.service.ts` (lines 66–76)
- Environment Schema: `apps/nestjs-backend/src/configs/env.validation.schema.ts` (lines 79–91)
- App Module Queue: `apps/nestjs-backend/src/app.module.ts` (lines 128–146)
- Conditional Queues: `apps/nestjs-backend/src/event-emitter/event-job/event-job.module.ts` (lines 25–47)

#### How Cache & ShareDB Work Without Redis:
1. In `cache.config.ts`:
   ```typescript
   export const cacheConfig = registerAs('cache', () => ({
     provider: (process.env.BACKEND_CACHE_PROVIDER ??
       (process.env.BACKEND_CACHE_REDIS_URI ? 'redis' : 'sqlite')) as 'memory' | 'sqlite' | 'redis',
     ...
   }));
   ```
2. In `cache.provider.ts`:
   ```typescript
   const store = match(provider)
     .with('memory', () => new Map())
     .with('sqlite', () => { ... })
     .with('redis', () => new KeyvRedis(redis, { useRedisSets: false }))
     .exhaustive();

   const keyv = new Keyv({ namespace: 'teable_cache', store: store });
   return new CacheService(keyv);
   ```
   When `BACKEND_CACHE_PROVIDER=memory`, `new Map()` is used. No Redis client is instantiated or connected.
3. In `share-db.service.ts`:
   ```typescript
   const { provider, redis } = this.cacheConfig;
   if (provider === 'redis') {
     if (!redis.uri) {
       throw new Error('Redis URI is required for Redis cache provider.');
     }
     const redisPubsub = new RedisPubSub({ redisURI: redis.uri });
     this.pubsub = redisPubsub;
   }
   ```
   When `provider !== 'redis'`, `this.pubsub` remains undefined, and ShareDB defaults to in-process in-memory pub/sub. A startup warning must be logged:
   `> Running without Redis pub/sub. Realtime collaboration is single-instance only.`

#### Upstream Conflict Identified & Fix Required:
In upstream Teable (`develop`), two barriers prevent zero-Redis boot:
1. `apps/nestjs-backend/src/configs/env.validation.schema.ts` line 91:
   `BACKEND_CACHE_REDIS_URI: Joi.string().pattern(...).required()`
   Fix: Make `BACKEND_CACHE_REDIS_URI` optional when `BACKEND_CACHE_PROVIDER` is `'memory'` or `'sqlite'`:
   ```typescript
   BACKEND_CACHE_REDIS_URI: Joi.when('BACKEND_CACHE_PROVIDER', {
     is: 'redis',
     then: Joi.string().pattern(/^(redis:\/\/|rediss:\/\/)/).required(),
     otherwise: Joi.string().pattern(/^(redis:\/\/|rediss:\/\/)/).optional(),
   }),
   ```
2. `apps/nestjs-backend/src/app.module.ts` lines 128–146:
   `BullModule.forRootAsync` unconditionally executes `await redis.connect()` using `cache?.redis.uri`.
   Fix: When `!redisUri` (or `BACKEND_CACHE_PROVIDER === 'memory'`), supply an in-memory ioredis mock client (or bypass external connection) so BullMQ does not attempt TCP network connections and logs no errors.

---

### 2.2 Storage Provider: Local vs S3 & Cloudflare R2

#### Core Code Locations:
- Config: `apps/nestjs-backend/src/configs/storage.ts` (lines 8–59)
- Provider Factory: `apps/nestjs-backend/src/features/attachments/plugins/storage.ts` (lines 21–48)
- S3 Adapter: `apps/nestjs-backend/src/features/attachments/plugins/s3.ts` (lines 41–110)
- Module Export: `apps/nestjs-backend/src/features/attachments/plugins/storage.module.ts` (lines 1–9)

#### How Cloudflare R2 Works with Teable's Native S3 Adapter:
Teable uses `@aws-sdk/client-s3` in `S3Storage` (`s3.ts`). Cloudflare R2 is an S3-compatible API:
- `BACKEND_STORAGE_PROVIDER=s3`
- `BACKEND_STORAGE_S3_REGION=auto`
- `BACKEND_STORAGE_S3_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com`
- `BACKEND_STORAGE_S3_ACCESS_KEY=<r2_access_key_id>`
- `BACKEND_STORAGE_S3_SECRET_KEY=<r2_secret_access_key>`
- `BACKEND_STORAGE_S3_FORCE_PATH_STYLE=true`

#### Bucket Naming Spec Deviation:
- Upstream Teable environment variable names in `storage.ts`:
  - `BACKEND_STORAGE_PUBLIC_BUCKET` (defaults to `'public'`)
  - `BACKEND_STORAGE_PRIVATE_BUCKET` (defaults to `'private'`)
- Spec §1.1 listed:
  - `BACKEND_STORAGE_S3_BUCKET_PUBLIC=teable-public-assets`
  - `BACKEND_STORAGE_S3_BUCKET_PRIVATE=teable-private-attachments`
- Solution: Support both in config:
  `publicBucket: process.env.BACKEND_STORAGE_PUBLIC_BUCKET ?? process.env.BACKEND_STORAGE_S3_BUCKET_PUBLIC ?? 'public'`
  `privateBucket: process.env.BACKEND_STORAGE_PRIVATE_BUCKET ?? process.env.BACKEND_STORAGE_S3_BUCKET_PRIVATE ?? 'private'`

#### Custom Module Access:
Any custom enterprise service (e.g., `BaseSnapshotService`) can import `StorageModule` and inject:
```typescript
@InjectStorageAdapter() private readonly storageAdapter: StorageAdapter
```
This gives direct access to `uploadFile`, `downloadFile`, `deleteFile`, `listObjects`, and presigned URLs.

---

### 2.3 Database Connections (`PRISMA_DATABASE_URL`) & Connection Pooling

#### Core Code Locations:
- Main Prisma Service: `packages/db-main-prisma/src/prisma.service.ts`
- PG Pool Registry: `packages/db-main-prisma/src/pg-pool-registry.ts`
- Prisma PG Adapter: `packages/db-main-prisma/src/prisma-pg-adapter.ts`
- Knex Integration: `apps/nestjs-backend/src/global/knex/knex.module.ts`

#### Connection Lifecycle & Supabase Pooler Compatibility:
1. **Driver Adapter:** Teable uses `@prisma/adapter-pg`. Rather than letting Prisma open raw TCP connections, Prisma delegates all querying to a shared Node `pg.Pool` instance managed by `PgPoolRegistry`.
2. **Pool Normalization (`normalizePoolConfig`):**
   - Parses `PRISMA_DATABASE_URL` (e.g. `postgresql://postgres.xxx:pass@aws-0-us-west-1.pooler.supabase.com:5432/postgres?schema=public`).
   - Extracts and strips Prisma-only search params: `['connection_limit', 'pgbouncer', 'pool_timeout', 'schema', 'statement_cache_size']`.
   - Reads `connection_limit` or `DATABASE_POOL_MAX` to set `max` connections (default 20).
   - Passes clean connection string to `pg.Pool`.
3. **Unified Knex & Prisma Pool:**
   - In `apps/nestjs-backend/src/global/knex/knex.module.ts`:
     `knex.client.acquireConnection = () => poolLease.pool.connect()`
   - Both Prisma queries and Knex raw queries (`CUSTOM_KNEX`, `DATA_KNEX`, `META_KNEX`) draw from the same physical pool.

---

## 3. Custom Enterprise Extension Points

### 3.1 Backend: `apps/nestjs-backend/src/features/custom-enterprise/`

#### Directory Scaffold:
```
apps/nestjs-backend/src/features/custom-enterprise/
├── custom-enterprise.module.ts
├── database/
│   ├── enterprise-db.service.ts
│   ├── enterprise-schema.sql
│   └── enterprise-db-init.provider.ts
├── controllers/
│   ├── custom-admin-teams.controller.ts
│   ├── custom-admin-policies.controller.ts
│   ├── custom-admin-snapshots.controller.ts
│   └── custom-admin-revisions.controller.ts
├── services/
│   ├── custom-teams.service.ts
│   ├── custom-policies.service.ts
│   ├── base-snapshot.service.ts
│   └── record-revision.service.ts
└── interceptors/
    └── rbac-rls.interceptor.ts
```

#### Clean Registration in `AppModule`:
In `apps/nestjs-backend/src/app.module.ts`:
```typescript
import { CustomEnterpriseModule } from './features/custom-enterprise/custom-enterprise.module';

export const appModules = {
  imports: [
    ...
    CustomEnterpriseModule,
  ],
  ...
};
```
No core module internals are modified. `CustomEnterpriseModule` imports `GlobalModule`, `PrismaModule`, `KnexModule`, and `StorageModule`, providing full access to all system capabilities.

---

### 3.2 Frontend: `apps/nextjs-app/src/features/custom-enterprise/` & `useBillingLevel`

#### Core Code Locations:
- Hook: `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts`
- EE Flag: `apps/nextjs-app/src/features/app/hooks/useIsEE.ts`
- Upgrade Wrapper: `apps/nextjs-app/src/features/app/components/billing/UpgradeWrapper.tsx`
- Level Config: `apps/nextjs-app/src/features/app/hooks/useBillingLevelConfig.ts`

#### Critical Implementation Deviation to Note:
- Spec §3.3 sample proposed:
  ```typescript
  export const useBillingLevel = () => ({
    level: 'enterprise',
    isEnterprise: true,
    limits: { ... }
  });
  ```
- **Real Teable Call Chain:**
  In `UpgradeWrapper.tsx` lines 50–56, 84, 118–120:
  ```typescript
  const currentLevel = useBillingLevel(...);
  isLevelSufficient(currentLevel, targetBillingLevel);
  ```
  `isLevelSufficient` calls `getBillingLevelWeight(currentLevel)`:
  ```typescript
  const getBillingLevelWeight = (level?: BillingProductLevel) => {
    switch (level) {
      case BillingProductLevel.Free: return 0;
      case BillingProductLevel.Pro: return 1;
      case BillingProductLevel.Business: return 2;
      case BillingProductLevel.Enterprise: return 3;
      default: return 0;
    }
  };
  ```
  If `useBillingLevel` returns an object, `switch (level)` hits `default` and evaluates weight as `0` (Free), causing the UI to disable all features!
- **Correct Solution:**
  `useBillingLevel` must return `BillingProductLevel.Enterprise` (the string `'enterprise'`). For components checking limit attributes, a companion hook `useEnterpriseLimits()` in `custom-enterprise/` provides the expanded limits object.

---

## 4. Form View Architecture & Touchpoints

### 4.1 Component Hierarchy
- Authenticated Container: `apps/nextjs-app/src/features/app/blocks/view/form/FormViewBase.tsx`
- Shared Public Container: `apps/nextjs-app/src/features/app/blocks/share/view/component/form/FormViewBase.tsx`
- Core Form Body Component: `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`

### 4.2 Form Options & Schema Update
In `packages/core/src/models/view/derivate/form-view-option.schema.ts`:
```typescript
export const formViewOptionSchema = z
  .object({
    coverUrl: z.string().optional(),
    logoUrl: z.string().optional(),
    submitLabel: z.string().optional(),
    redirectUrl: z.string().url().optional(), // Touchpoint: allow redirect URL
  })
  .strict();
```
Because the schema is `.strict()`, `redirectUrl` must be added here to avoid schema validation errors when saving form options.

### 4.3 URL Prefill and Field Hiding Processing
In `FromBody.tsx`:
1. On component mount, inspect `window.location.search` via `URLSearchParams`.
2. **Prefill (`prefill_<FieldName>=<value>`):**
   - Iterate through search params matching `^prefill_(.+)`.
   - Match field by name (`field.name === fieldName`) or ID (`field.id === fieldName`).
   - Populate `formData[field.id] = parsedValue`.
3. **Hide (`hide_<FieldName>=true`):**
   - Iterate through search params matching `^hide_(.+)` with value `true`.
   - Exclude matching field IDs from `visibleFields`.

### 4.4 Submit Redirect
In `FromBody.tsx` line 124 in `onSubmit`:
```typescript
await submit(finalData);
const redirectUrl = (view?.options as { redirectUrl?: string })?.redirectUrl;
if (redirectUrl) {
  window.location.assign(redirectUrl);
} else {
  toast.success(t('actions.submitSucceed'));
  onReset();
}
```

---

## 5. Specialized Field Types Architecture

### 5.1 Storage in `custom_field_enhancements`
Per spec §4.1:
```sql
CREATE TABLE IF NOT EXISTS custom_field_enhancements (
    field_id VARCHAR(128) PRIMARY KEY,
    table_id VARCHAR(128) NOT NULL,
    subtype VARCHAR(64), -- 'duration', 'progress', 'qrcode', 'barcode', 'email', 'url', 'phone'
    dynamic_link_filter JSONB,
    conditional_button_rules JSONB,
    ai_agent_config JSONB,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

### 5.2 Underlying Teable Core Types
- `duration` -> `FieldType.Number` (stores total seconds as integer/float)
- `progress` -> `FieldType.Number` (stores 0–100 numeric value)
- `qrcode` -> `FieldType.SingleLineText` (stores raw string/URL to encode)
- `barcode` -> `FieldType.SingleLineText` (stores code string)
- `email` -> `FieldType.SingleLineText` (with email validation)
- `url` -> `FieldType.SingleLineText` (with URL validation)
- `phone` -> `FieldType.SingleLineText` (with phone format validation)

### 5.3 Write Validation Enforcement Point
- **Touchpoint:** `apps/nestjs-backend/src/features/record/typecast.validate.ts` lines 159 & 280 (`this.field.validateCellValue`).
- In `RecordModifySharedService.validateFieldsAndTypecast`:
  Check if `custom_field_enhancements` has a subtype for the target `field_id`:
  - `email`: Validate with `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`. If invalid, throw `CustomHttpException('Invalid email format', HttpErrorCode.VALIDATION_ERROR)`.
  - `url`: Validate with `/^https?:\/\/.+/`. If invalid, throw `CustomHttpException('Invalid URL format', HttpErrorCode.VALIDATION_ERROR)`.
  - `phone`: Validate with `/^\+?[0-9\s\-().]{7,25}$/`. If invalid, throw `CustomHttpException('Invalid phone number format', HttpErrorCode.VALIDATION_ERROR)`.

### 5.4 UI Renderers
- Spec §5.3 component: `apps/nextjs-app/src/features/custom-enterprise/fields/SpecializedFieldRenderer.tsx`.
- Form View: In `apps/nextjs-app/src/features/app/blocks/view/form/components/FormField.tsx`, delegate to `SpecializedFieldRenderer` when a field subtype is present.
- Grid & Modal: In `packages/sdk/src/components/cell-value/CellValue.tsx`, delegate to specialized renderers for duration/progress formatting and QR/barcode display.

---

## 6. Security, Revisions, and Snapshots

### 6.1 Record Retrieval Endpoints & RLS Enforcement Choke Point

#### Record Retrieval Paths in Teable:
1. `GET /api/table/:tableId/record` -> `RecordService.getRecords`
2. `GET /api/table/:tableId/record/:recordId` -> `RecordService.getRecord`
3. `POST /api/table/:tableId/record/socket/snapshot-bulk` -> `RecordService.getSnapshotBulkWithPermission`
4. `POST /api/table/:tableId/record/socket/doc-ids` -> `RecordService.getDocIdsByQuery`
5. `GET /api/table/:tableId/aggregation` -> `AggregationService.getRowCount`, `getAggregations`, etc.
6. `GET /api/share/:shareId/view/records` -> `ShareService.getViewRecords`

#### The Universal RLS Choke Point: `RecordPermissionService.wrapView`
In `apps/nestjs-backend/src/features/record/record-permission.service.ts`:
```typescript
@Injectable()
export class RecordPermissionService {
  async wrapView(
    _tableId: string,
    builder: Knex.QueryBuilder,
    _query?: IWrapViewQuery
  ): Promise<{ viewCte?: string; builder: Knex.QueryBuilder; enabledFieldIds?: string[] }> {
    return { viewCte: undefined, builder };
  }
}
```
**Key Discovery:**
Every single query method in `RecordService` and `AggregationService` calls `recordPermissionService.wrapView(tableId, builder, ...)` before executing SQL queries!
By overriding `RecordPermissionService`:
1. **Row-Level Security:** Injects SQL `.whereRaw(rlsSql)` into the query builder, automatically resolving `$CURRENT_USER_ID` and `$CURRENT_USER_EMAIL`. This filters rows at the database level across table lists, single record fetches, search counts, and aggregations.
2. **Field Hiding:** Returns `enabledFieldIds` (excluding restricted fields), which `getSnapshotBulkWithPermission` automatically converts into the column projection, stripping hidden fields from responses.
3. **Table Deny:** If a policy has `can_view === false`, throws `ForbiddenException(403)`.

Supplemented with `RbacRlsInterceptor` in `apps/nestjs-backend/src/features/custom-enterprise/interceptors/rbac-rls.interceptor.ts` to provide immediate HTTP-level guardrails.

---

### 6.2 Teams Hierarchy & Recursive Inheritance

Per spec §4.1:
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
When checking access for a user, policies granted to a parent team automatically apply to members of child teams by querying `v_effective_user_teams`.

---

### 6.3 Unlimited Record Revision History

#### Schema: `custom_record_revisions`
Columns: `id UUID`, `base_id`, `table_id`, `record_id`, `user_id`, `user_email`, `operation` ('CREATE', 'UPDATE', 'DELETE', 'REVERT'), `changed_fields JSONB`, `previous_snapshot JSONB`, `new_snapshot JSONB`, `created_at`.

#### Lifecycle Capture Points:
1. **Create:** In `RecordCreateService.createRecords` (or `@EmitControllerEvent(Events.OPERATION_RECORDS_CREATE)`), record new snapshot with empty previous snapshot.
2. **Update:** In `RecordUpdateService.updateRecords`, `cellContexts` has `{ recordId, fieldId, oldValue, newValue }`. Both before and after values are captured per modified field.
3. **Delete:** In `RecordDeleteService.deleteRecords`, prior to batch deletion, `recordsForEvent` captures the full pre-deletion snapshot.
4. **Revert:** Revert endpoint fetches target revision's `previous_snapshot` and executes record update via `RecordUpdateService`.

---

### 6.4 Cloudflare R2 Full-Base Snapshot & Restore

#### Capture Flow (`BaseSnapshotService.createBaseSnapshot`):
1. Query metadata tables: `table_meta`, `field`, `view` for `base_id`.
2. Query physical table rows: For each table in `table_meta`, query rows from `db_table_name`.
3. Query junction tables: Inspect link fields for `fkHostTableName` and dump all junction table rows.
4. Serialize metadata and physical table rows into JSON.
5. Compress using `zlib.gzipSync`.
6. Upload to Cloudflare R2 private bucket (`teable-private-attachments`) under key `snapshots/${baseId}/${timestamp}-${name}.json.gz`.
7. Store record in `custom_base_snapshots`.

#### Restore Flow (`BaseSnapshotService.restoreBaseSnapshot`):
1. Fetch snapshot metadata from `custom_base_snapshots`.
2. Stream and gunzip `.json.gz` from R2 via `GetObjectCommand`.
3. In a Postgres transaction:
   - For each table and junction table in `physicalData`:
     - Truncate / delete existing rows.
     - Batch insert snapshot rows (preserving IDs, link relationships, and attachment JSON references).
4. Return restored table count and record count.

---

## 7. Deviations & Upstream Reality Matrix

| Feature / Area | Spec §4.1 / §8 Sample | Actual Upstream Teable Reality | Resolution / Fix |
| :--- | :--- | :--- | :--- |
| **Backend Package Name** | `@teable/nestjs-backend` | `@teable/backend` (`apps/nestjs-backend/package.json`) | Use `--filter @teable/backend` in pnpm commands. |
| **Frontend Package Name** | `@teable/nextjs-app` | `@teable/app` (`apps/nextjs-app/package.json`) | Use `--filter @teable/app` in pnpm commands. |
| **Node / pnpm Toolchain** | Unspecified | `pnpm >= 12` required by root (`engineStrict: true`) | Installed `pnpm 12.11.2` at `~/.local/bin/pnpm`. Prepend `PATH`. |
| **`useBillingLevel` Return** | Returns object `{ level: 'enterprise', limits: {...} }` | `UpgradeWrapper.tsx` expects string enum `BillingProductLevel` | Return `BillingProductLevel.Enterprise` (`'enterprise'`). |
| **`BACKEND_CACHE_REDIS_URI`** | Optional in memory mode | Marked Joi `.required()` in `env.validation.schema.ts` | Make conditional with `Joi.when('BACKEND_CACHE_PROVIDER', ...)`. |
| **`BullModule` Root Connection**| BullMQ absent in zero-Redis | `AppModule` unconditionally executes `await redis.connect()` | Supply in-memory ioredis mock when `redisUri` is unset. |
| **R2 Storage Buckets** | `BACKEND_STORAGE_S3_BUCKET_PUBLIC/PRIVATE` | `BACKEND_STORAGE_PUBLIC_BUCKET/PRIVATE_BUCKET` in `storage.ts` | Support both env var names with fallback in storage config. |
| **Form Options Schema** | `redirectUrl` present | `formViewOptionSchema` is `.strict()` without `redirectUrl` | Add `redirectUrl: z.string().url().optional()` to Zod schema. |
| **User Table Name** | Mentioned as `users` or `user` | Physical PostgreSQL table is `users` (`@@map("users")`) | Query `users` in raw SQL / Knex queries. |
| **RLS Universal Choke Point** | Spec only proposed an HTTP Interceptor | Single record, doc IDs, socket snapshots bypass HTTP query filter | Hook `RecordPermissionService.wrapView` to enforce RLS at DB query layer. |
