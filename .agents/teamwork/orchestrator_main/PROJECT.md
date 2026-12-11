# Project: Teable Enterprise Hybrid (Run 1)

## Architecture
- **Monorepo**: `@teable/backend` (`apps/nestjs-backend`), `@teable/app` (`apps/nextjs-app`), core packages (`packages/core`, `packages/sdk`, `packages/db-main-prisma`).
- **Database**: Supabase PostgreSQL accessed via Prisma (`PRISMA_DATABASE_URL`) and Knex (`knex.module.ts`), sharing a connection pool via `PgPoolRegistry`.
- **Storage**: Cloudflare R2 accessed via S3-compatible adapter (`@aws-sdk/client-s3`) in `features/attachments/plugins/s3.ts`.
- **Cache & Pub/Sub**: Dual-mode:
  - Memory Mode (`BACKEND_CACHE_PROVIDER=memory`): zero Redis connections, in-memory Keyv map, in-memory ShareDB pub/sub, Postgres-backed queue.
  - Redis Mode (`BACKEND_CACHE_PROVIDER=redis`): Redis cache and Redis ShareDB pub/sub for multi-instance scaling.
- **Enterprise Isolation**:
  - Backend custom enterprise code strictly isolated in `apps/nestjs-backend/src/features/custom-enterprise/`.
  - Frontend custom enterprise code strictly isolated in `apps/nextjs-app/src/features/custom-enterprise/`.
  - Hook-ins strictly limited to: `app.module.ts` registration, `useBillingLevel.ts`, `form-view-option.schema.ts`, `FromBody.tsx`, `typecast.validate.ts`, and `RecordPermissionService.wrapView`.

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Master Spec Extraction | Verbatim extraction of master specification to docs/enterprise-hybrid-spec.md | Phase 0 | ORIGINAL_REQUEST §1 |
| 2 | Safe In-Place Clone | Git init/remote/fetch origin/develop checkout to branch enterprise-hybrid preserving .agents/ | M0 | ORIGINAL_REQUEST R1 |
| 3 | Reference Repos Setup | Shallow clone of nocodb, baserow, activepieces into .reference-repos/ | M0 | ORIGINAL_REQUEST R1 |
| 4 | Enterprise Directory Scaffolding | Create custom-enterprise dirs in nestjs-backend and nextjs-app | M0 | ORIGINAL_REQUEST R1 |
| 5 | Toolchain & Baseline Build | pnpm 12.11.2, pnpm install, pnpm build baseline check | M0 | ORIGINAL_REQUEST AC |
| 6 | Zero-Redis Boot | BACKEND_CACHE_PROVIDER=memory boots with zero Redis connection attempts | M1 | ORIGINAL_REQUEST R2 |
| 7 | Zero-Redis Validation Fix | Relax env.validation.schema.ts BACKEND_CACHE_REDIS_URI when provider=memory | M1 | Spec §1.2 |
| 8 | BullMQ/Queue Redis Mocking | Fallback/guard BullModule connection when Redis URI is absent | M1 | Explorer 3 finding |
| 9 | Dual-Mode Redis Scaling | Multi-instance cache & ShareDB pub/sub when Redis URI configured | M1 | ORIGINAL_REQUEST R2 |
| 10 | Supabase Database Pooling | PRISMA_DATABASE_URL with pgbouncer/connection_limit handling | M1 | ORIGINAL_REQUEST R2, Spec §1.1 |
| 11 | Cloudflare R2 Storage Adapter | S3-compatible configuration for public and private buckets | M1 | ORIGINAL_REQUEST R2, Spec §1.3 |
| 12 | Environment Template | Comprehensive .env.example documenting all variables | M1 | ORIGINAL_REQUEST R2 |
| 13 | Idempotent Schema Migrator | Knex startup runner applying 21 schema objects idempotently | M2 | ORIGINAL_REQUEST R3, Spec §4.1 |
| 14 | Enterprise Schema DDL | 17 tables, v_effective_user_teams CTE view, 5 indexes | M2 | Spec §4.1 |
| 15 | Billing Level Quota Override | useBillingLevel returning 'enterprise' (BillingProductLevel.Enterprise) | M2 | ORIGINAL_REQUEST R3, Spec §3.3 |
| 16 | Form View Options Schema | Extend formViewOptionSchema with redirectUrl | M2 | ORIGINAL_REQUEST R3, Spec §4.1 |
| 17 | Form View URL Prefill | prefill_<FieldName>=<value> populates initial form field values | M2 | ORIGINAL_REQUEST R3, Spec §3.4 |
| 18 | Form View URL Hide | hide_<FieldName>=true hides specified fields from form view | M2 | ORIGINAL_REQUEST R3, Spec §3.4 |
| 19 | Form View Submit Redirect | Redirect to redirectUrl after successful form submission | M2 | ORIGINAL_REQUEST R3, Spec §3.4 |
| 20 | Duration Field Type | Stored in custom_field_enhancements with unit/format options | M3 | ORIGINAL_REQUEST R4, Spec §5.3 |
| 21 | Progress Field Type | Stored in custom_field_enhancements with min/max/color options | M3 | ORIGINAL_REQUEST R4, Spec §5.3 |
| 22 | QR Code Field Type | Stored in custom_field_enhancements with error correction/size options | M3 | ORIGINAL_REQUEST R4, Spec §5.3 |
| 23 | Barcode Field Type | Stored in custom_field_enhancements with barcode symbology options | M3 | ORIGINAL_REQUEST R4, Spec §5.3 |
| 24 | Email Validation & Format | API write validation rejecting invalid emails | M3 | ORIGINAL_REQUEST R4, Spec §5.3 |
| 25 | URL Validation & Format | API write validation rejecting invalid URLs | M3 | ORIGINAL_REQUEST R4, Spec §5.3 |
| 26 | Phone Validation & Format | API write validation rejecting invalid phone numbers | M3 | ORIGINAL_REQUEST R4, Spec §5.3 |
| 27 | Specialized UI Renderers | Rendering in expanded record view, form view, and grid view | M3 | ORIGINAL_REQUEST R4, Spec §5.3 |
| 28 | Teams Hierarchy Schema | custom_teams & custom_team_members with parent_team_id | M4 | ORIGINAL_REQUEST R5, Spec §4.1 |
| 29 | Team Membership Inheritance | Recursive downward inheritance via v_effective_user_teams | M4 | ORIGINAL_REQUEST R5, Spec §4.1 |
| 30 | Access Policies Schema | custom_access_policies table with table/field/row rules | M4 | ORIGINAL_REQUEST R5, Spec §4.1 |
| 31 | Table Deny Enforcement | HTTP 403 returned on restricted tables | M4 | ORIGINAL_REQUEST R5, Spec §8.2 |
| 32 | Field Hiding Enforcement | Hidden fields stripped from all response objects | M4 | ORIGINAL_REQUEST R5, Spec §8.2 |
| 33 | Universal RLS Query Injection | Hook into RecordPermissionService.wrapView injecting row filters | M4 | ORIGINAL_REQUEST R5, Spec §8.2 |
| 34 | Macro Resolution | Resolve $CURRENT_USER_ID and $CURRENT_USER_EMAIL in RLS filters | M4 | ORIGINAL_REQUEST R5, Spec §8.2 |
| 35 | Comprehensive Data Path RLS | Applied to record list, single record, search, doc IDs, aggregations | M4 | ORIGINAL_REQUEST R5, Spec §8.2 |
| 36 | Record Revisions Capture | Full before/after snapshots and acting user on create/update/delete | M4 | ORIGINAL_REQUEST R5, Spec §4.1 |
| 37 | Record Revision History API | List revisions for a given record | M4 | ORIGINAL_REQUEST R5, Spec §4.1 |
| 38 | Record Revision Revert API | Revert record state to a specific revision snapshot | M4 | ORIGINAL_REQUEST R5, Spec §4.1 |
| 39 | Base Snapshot Creation | Full-base export to .json.gz in Cloudflare R2 | M4 | ORIGINAL_REQUEST R5, Spec §8.1 |
| 40 | Base Snapshot Listing API | List snapshots for a base from custom_base_snapshots | M4 | ORIGINAL_REQUEST R5, Spec §8.1 |
| 41 | Base Snapshot Restore | Transactional restore restoring records, links, and attachments | M4 | ORIGINAL_REQUEST R5, Spec §8.1 |
| 42 | Admin Endpoints | Authenticated management endpoints for teams, policies, revisions, snapshots | M4 | ORIGINAL_REQUEST R5 |
| 43 | Automated Test Suite Infra | Centralized test runner, automated verification across Tiers 1-4 | M5 | ORIGINAL_REQUEST AC |
| 44 | Form View Tests | Prefill, hide, and redirect test suite | M5 | ORIGINAL_REQUEST AC |
| 45 | Field Validation Tests | API rejection of invalid email/URL/phone, duration/progress formatting | M5 | ORIGINAL_REQUEST AC |
| 46 | RLS & Team Inheritance Tests | Multi-user email filtering, table deny 403, field hiding, team inheritance | M5 | ORIGINAL_REQUEST AC |
| 47 | Revision History & Revert Tests | Create/update/delete revision logging and revert verification | M5 | ORIGINAL_REQUEST AC |
| 48 | Snapshot Round-Trip Tests | R2 snapshot upload verification (HeadObject), restore integrity assertion | M5 | ORIGINAL_REQUEST AC |
| 49 | Spec Gate 1 Verification | Zero-Redis boot verification with log/network check | M5 | Spec §9 Gate 1 |
| 50 | Spec Gate 4 Verification | R2 snapshot + RLS verification | M5 | Spec §9 Gate 4 |
| 51 | Run 1 Report | Comprehensive documentation in docs/enterprise-run1-report.md | M5 | ORIGINAL_REQUEST AC |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M0 | Workspace & Fork Setup | Teable clone into root on enterprise-hybrid, reference repos, custom enterprise dirs, pnpm install & build check | none | DONE |
| M1 | Infrastructure (Supabase, R2, Optional Redis) | Memory cache mode, zero-Redis validation fix & Bull guard, Redis scaling mode, R2 S3 setup, .env.example | M0 | DONE |
| M2 | Enterprise Schema, Quota Unlock & Form View | Idempotent Knex enterprise migrator (21 objects), useBillingLevel override, form view prefill/hide/redirect | M0, M1 | DONE |
| M3 | Specialized Field Types & Validation | Duration, Progress, QR code, Barcode, Email/URL/Phone API write validation & formatting | M0, M2 | STOPPED_PER_USER_DIRECTIVE |
| M4 | Security, Teams, RLS, Revisions & Snapshots | Teams hierarchy & v_effective_user_teams, RecordPermissionService.wrapView RLS injection, revisions & revert, R2 snapshot/restore, admin APIs | M0, M1, M2 | STOPPED_PER_USER_DIRECTIVE |
| M5 | E2E Automated Test Suite, Verification Gates & Report | Tiers 1-4 automated tests, Gate 1 & Gate 4 verification, Tier 5 adversarial hardening, docs/enterprise-run1-report.md | M1, M2, M3, M4 | STOPPED_PER_USER_DIRECTIVE |

## Interface Contracts
### Custom Enterprise Backend Scaffolding
- Module: `CustomEnterpriseModule` in `apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts`
- Imported in: `apps/nestjs-backend/src/app.module.ts`
- Services exported:
  - `EnterpriseMigrationService`: executes `enterprise-schema.sql` on `onApplicationBootstrap()`
  - `AccessPolicyService`: queries `v_effective_user_teams` and `custom_access_policies`
  - `RecordRevisionService`: logs deltas to `custom_record_revisions`, reverts record state
  - `BaseSnapshotService`: creates `.json.gz` to R2, restores snapshot transactions

### RLS Interception Contract
- Service: `RecordPermissionService.wrapView(tableId: string, builder: Knex.QueryBuilder, query: IGetRecordsQuery)`
- Behavior:
  1. Resolves `userId = req.user.id`, `userEmail = req.user.email`.
  2. Resolves effective teams via `v_effective_user_teams`.
  3. Checks table-level policy: if `can_view === false`, throws `ForbiddenException` (HTTP 403).
  4. Resolves row-level filter expressions: replaces `$CURRENT_USER_ID` with `userId` and `$CURRENT_USER_EMAIL` with `userEmail`.
  5. Appends filter condition to `builder`.
  6. Field hiding: strips fields where `can_view === false` from output record payloads.

### Billing Override Contract
- Hook: `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts`
- Return value: `BillingProductLevel.Enterprise` (string `'enterprise'`) to satisfy `getBillingLevelWeight()` in `UpgradeWrapper.tsx`.

### Form View Option Contract
- Schema: `packages/core/src/models/view/derivate/form-view-option.schema.ts`
- Shape: extends Zod schema with `redirectUrl: z.string().url().optional()`.
- Component: `FromBody.tsx` parses URL params `prefill_<FieldName>` and `hide_<FieldName>`, and redirects to `redirectUrl` on submit.

## Code Layout
- Custom backend code: `apps/nestjs-backend/src/features/custom-enterprise/`
- Custom frontend code: `apps/nextjs-app/src/features/custom-enterprise/`
- Spec document: `docs/enterprise-hybrid-spec.md`
- Final report: `docs/enterprise-run1-report.md`
- E2E Test suites: `test/enterprise-e2e/` or `apps/nestjs-backend/test/custom-enterprise/`
