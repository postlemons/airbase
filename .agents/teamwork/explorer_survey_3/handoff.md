# Handoff Report: Teable Architecture & Integration Touchpoints (Run 1)

**Agent:** `explorer_survey_3` (Architecture & Integration Explorer)  
**Date:** 2026-10-17  
**Task:** Investigate Teable architecture and identify exact integration touchpoints for all Run 1 requirements.

---

## 1. Observation

1. **Cache & Zero-Redis Mode:**
   - In `apps/nestjs-backend/src/configs/cache.config.ts` (lines 7–8):
     `provider: (process.env.BACKEND_CACHE_PROVIDER ?? (process.env.BACKEND_CACHE_REDIS_URI ? 'redis' : 'sqlite')) as 'memory' | 'sqlite' | 'redis'`
   - In `apps/nestjs-backend/src/cache/cache.provider.ts` (lines 22–36):
     ```typescript
     const store = match(provider)
       .with('memory', () => new Map())
       .with('sqlite', () => { ... })
       .with('redis', () => new KeyvRedis(redis, { useRedisSets: false }))
       .exhaustive();
     ```
   - In `apps/nestjs-backend/src/share-db/share-db.service.ts` (lines 66–75):
     ```typescript
     const { provider, redis } = this.cacheConfig;
     if (provider === 'redis') {
       if (!redis.uri) {
         throw new Error('Redis URI is required for Redis cache provider.');
       }
       const redisPubsub = new RedisPubSub({ redisURI: redis.uri });
       this.logger.log(`> Detected Redis cache; enabled the Redis pub/sub adapter for ShareDB.`);
       this.pubsub = redisPubsub;
     }
     ```
   - In `apps/nestjs-backend/src/configs/env.validation.schema.ts` (lines 88–91):
     ```typescript
     BACKEND_CACHE_REDIS_URI: Joi.string()
       .pattern(/^(redis:\/\/|rediss:\/\/)/)
       .message('Cache `redis` the URI must start with the protocol `redis://` or `rediss://`')
       .required(),
     ```
   - In `apps/nestjs-backend/src/app.module.ts` (lines 128–137):
     ```typescript
     BullModule.forRootAsync({
       imports: [ConfigModule],
       useFactory: async (configService: ConfigService) => {
         const redisUri = configService.get<ICacheConfig>('cache')?.redis.uri;
         if (!redisUri) {
           throw new Error('Redis URI is not defined');
         }
         const redis = new Redis(redisUri, { lazyConnect: true, maxRetriesPerRequest: null });
         await redis.connect();
     ```

2. **Storage & Cloudflare R2:**
   - In `apps/nestjs-backend/src/configs/storage.ts` (lines 18–19, 31–37):
     ```typescript
     publicBucket: process.env.BACKEND_STORAGE_PUBLIC_BUCKET || 'public',
     privateBucket: process.env.BACKEND_STORAGE_PRIVATE_BUCKET || 'private',
     s3: {
       region: process.env.BACKEND_STORAGE_S3_REGION!,
       endpoint: process.env.BACKEND_STORAGE_S3_ENDPOINT,
       accessKey: process.env.BACKEND_STORAGE_S3_ACCESS_KEY!,
       secretKey: process.env.BACKEND_STORAGE_S3_SECRET_KEY!,
       forcePathStyle: process.env.BACKEND_STORAGE_S3_FORCE_PATH_STYLE === 'true',
     }
     ```
   - In `apps/nestjs-backend/src/features/attachments/plugins/s3.ts` (lines 78–87): S3Client configured with `@aws-sdk/client-s3`.
   - In `apps/nestjs-backend/src/features/attachments/plugins/storage.module.ts`: exports `storageAdapterProvider` with token `Symbol.for('ObjectStorage')`, injectable via `InjectStorageAdapter()`.

3. **Database Connections & Pooling:**
   - In `packages/db-main-prisma/src/pg-pool-registry.ts` (lines 209–223):
     `prismaOnlySearchParams = ['connection_limit', 'pgbouncer', 'pool_timeout', 'schema', 'statement_cache_size']`
     Normalized connection string strips Prisma query parameters and sets `max` from `connection_limit` or `DATABASE_POOL_MAX` (default 20).
   - In `packages/db-main-prisma/src/prisma.service.ts` (line 85): `adapter: createPrismaPgAdapter(poolLease.pool, schema)`.
   - In `apps/nestjs-backend/src/global/knex/knex.module.ts` (lines 16–21):
     `knex.client.acquireConnection = () => poolLease.pool.connect()` (shares same physical pool).

4. **Frontend `useBillingLevel`:**
   - In `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts` (line 26):
     `return subscriptionSummary?.level ?? baseUsage?.level ?? instanceUsage?.level;`
   - In `apps/nextjs-app/src/features/app/components/billing/UpgradeWrapper.tsx` (lines 50–56, 118–120):
     `isLevelSufficient(currentLevel, targetBillingLevel)` calls `getBillingLevelWeight(currentLevel)` which matches string enum `BillingProductLevel.Enterprise` (`'enterprise'`). Plain object returns weight `0` (Free).

5. **Form View:**
   - In `packages/core/src/models/view/derivate/form-view-option.schema.ts` (lines 3–9):
     `formViewOptionSchema = z.object({ coverUrl: ..., logoUrl: ..., submitLabel: ... }).strict();`
   - Form View render body: `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`.
   - Submit handler: line 124 in `FromBody.tsx`.

6. **Specialized Field Types:**
   - Base types: `FieldType.SingleLineText` and `FieldType.Number` in `packages/core/src/models/field/constant.ts`.
   - Validation in write path: `apps/nestjs-backend/src/features/record/typecast.validate.ts` lines 159 & 280 (`this.field.validateCellValue`).

7. **Universal Record Query Choke Point (`RecordPermissionService.wrapView`):**
   - In `apps/nestjs-backend/src/features/record/record-permission.service.ts` (lines 17–35):
     `wrapView(_tableId, builder, _query)` called by:
     - `record.service.ts`: `getSnapshotBulkWithPermission` (line 2386), `getDocIdsByQuery` (line 2523), `searchCount` (line 1010).
     - `aggregation.service.ts`: `getRowCount` (line 289), `getGroupPoints` (line 583), `getAggregations` (line 1013), `getCalendarDailyCollection` (line 1168), `getTaskStatusCollection` (line 1268).

---

## 2. Logic Chain

1. **Infrastructure Zero-Redis Feasibility:**
   - From Observation 1.1, Teable already contains an in-memory cache provider (`new Map()`) and an in-memory pub/sub fallback in ShareDB.
   - However, from Observation 1.4 and 1.5, upstream Teable added a strict Joi `.required()` check on `BACKEND_CACHE_REDIS_URI` and `BullModule.forRootAsync` which unconditionally attempts to connect to Redis.
   - Therefore, relaxing the Joi validation schema to conditional when `BACKEND_CACHE_PROVIDER === 'memory'`, and supplying an in-memory ioredis mock to BullModule when `redisUri` is unset, ensures complete boot with zero Redis connection attempts.

2. **Supabase & R2 Compatibility:**
   - From Observation 2, Teable's `S3Storage` uses standard `@aws-sdk/client-s3` with `forcePathStyle`, which natively supports Cloudflare R2's S3-compatible API.
   - From Observation 3, `PgPoolRegistry` strips Supabase pooler parameters (`pgbouncer`, `connection_limit`) while respecting pool max limits and sharing connection leases between Knex and Prisma.
   - Therefore, Supabase and Cloudflare R2 integrate without modifying Teable's database or storage engines.

3. **`useBillingLevel` Override Constraint:**
   - From Observation 4, `UpgradeWrapper.tsx` evaluates user tier by passing `currentLevel` to `getBillingLevelWeight()`, which uses a `switch` on `BillingProductLevel` enum values (`'free'`, `'pro'`, `'business'`, `'enterprise'`).
   - If `useBillingLevel` returns an object as proposed in spec §3.3 sample, the switch hits `default` and evaluates weight to `0` (Free tier).
   - Therefore, `useBillingLevel` must return the string `'enterprise'` (`BillingProductLevel.Enterprise`) to successfully unlock all UI features.

4. **Universal Security & RLS Filtering:**
   - From Observation 7, `RecordPermissionService.wrapView` is invoked across all record retrieval paths: table record list (`getRecords`), single record (`getRecord`), socket bulk snapshots (`getSnapshotBulk`), and aggregations (`getRowCount`, `getAggregations`).
   - Therefore, overriding `RecordPermissionService.wrapView` to inject row-level security SQL (`$CURRENT_USER_ID`, `$CURRENT_USER_EMAIL`) into Knex query builders secures all data-returning endpoints at the database query level, leaving zero exposed paths.

5. **Base Snapshots & Revisions:**
   - From Observation 1, 2, and 7, dumping `table_meta`, `field`, `view`, and physical table rows (including link junction tables) to `.json.gz` via `@aws-sdk/client-s3` creates self-contained base archives in Cloudflare R2.
   - Restoring table rows in a Postgres transaction brings back records, links, and attachment references without modifying remote object storage.
   - For revisions, `RecordUpdateService` already computes `cellContexts` containing both `oldValue` and `newValue`, providing complete before/after deltas on every write.

---

## 3. Caveats

1. **Realtime Multi-Instance Scaling:** In zero-Redis mode (`BACKEND_CACHE_PROVIDER=memory`), ShareDB pub/sub operates within a single Node.js process. Scaling across multiple backend instances requires setting `BACKEND_CACHE_PROVIDER=redis` and configuring `BACKEND_CACHE_REDIS_URI`.
2. **Junction Table Identification:** Many-to-many link tables are not stored in `table_meta` directly; they are created as physical PostgreSQL tables referenced by `field.options.fkHostTableName`. The snapshot service must inspect link field options to include all junction tables.
3. **Out-of-Scope Modules:** As specified in `ORIGINAL_REQUEST.md`, Airtable importer, workflow engine, interface builder, and 2FA/SSO/SCIM are deferred to later runs; their database schema tables may be created idempotently during startup.

---

## 4. Conclusion

1. **Milestone 1 (Infrastructure):** Achievable cleanly by setting `BACKEND_CACHE_PROVIDER=memory`, configuring Supabase `PRISMA_DATABASE_URL`, configuring Cloudflare R2 `BACKEND_STORAGE_S3_*`, making `BACKEND_CACHE_REDIS_URI` optional in `env.validation.schema.ts`, and mocking BullModule's connection when Redis is absent.
2. **Milestone 2 (Custom Enterprise Scaffold & Quota Unlock):** Scaffolding `apps/nestjs-backend/src/features/custom-enterprise/` and registering `CustomEnterpriseModule` in `app.module.ts` isolates all enterprise backend code. In frontend, overriding `useBillingLevel` to return `'enterprise'` unlocks all features without breaking `UpgradeWrapper.tsx`.
3. **Milestone 3 (Form View & Field Types):** Adding `redirectUrl` to `formViewOptionSchema`, adding URL param prefill/hide logic in `FromBody.tsx`, storing field subtypes in `custom_field_enhancements`, and adding email/URL/phone validation in `typecast.validate.ts` satisfies all Milestone 3 requirements.
4. **Milestone 4 (Security, Revisions, Snapshots):** Overriding `RecordPermissionService.wrapView` provides a unified RLS choke point across all record paths. `BaseSnapshotService` utilizing `@aws-sdk/client-s3` and `zlib` provides complete round-trip backup/restore to Cloudflare R2.

---

## 5. Verification Method

1. **Inspect Analysis Report:**
   Read `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_3/analysis.md` for full line-by-line documentation.
2. **Verify Code Locations & Line References:**
   - Cache config: `view_file` on `apps/nestjs-backend/src/configs/cache.config.ts` lines 6–15.
   - Cache provider: `view_file` on `apps/nestjs-backend/src/cache/cache.provider.ts` lines 20–37.
   - ShareDB pubsub: `view_file` on `apps/nestjs-backend/src/share-db/share-db.service.ts` lines 66–75.
   - Storage adapter: `view_file` on `apps/nestjs-backend/src/features/attachments/plugins/storage.ts` lines 21–48.
   - Knex pool lease: `view_file` on `apps/nestjs-backend/src/global/knex/knex.module.ts` lines 16–21.
   - Record permission choke point: `view_file` on `apps/nestjs-backend/src/features/record/record-permission.service.ts` lines 17–35.
   - Billing level weight check: `view_file` on `apps/nextjs-app/src/features/app/components/billing/UpgradeWrapper.tsx` lines 50–56, 84, 118–120.
3. **Invalidation Conditions:**
   - If `useBillingLevel` returning `'enterprise'` still causes upgrade modals to appear in tests.
   - If any data retrieval path bypasses `RecordPermissionService.wrapView`.
