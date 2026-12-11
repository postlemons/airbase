# Teable Enterprise Hybrid: Automated E2E Test Infrastructure & Methodology

## 1. Overview & Objectives

This document establishes the architecture, test methodology, and execution framework for the **Teable Enterprise Hybrid (Run 1)** end-to-end (E2E) automated test suite.

The test suite is designed to be **opaque-box, requirement-driven, and fully automated**. It asserts behavior strictly through public boundaries (seams)—HTTP REST endpoints, PostgreSQL state, and S3/R2 storage artifacts—without coupling tests to internal implementation artifacts.

---

## 2. Test Architecture & Runner Invocation

### 2.1 Test Framework & Runner
The test runner is built upon Teable's native **Vitest** runner configured in `apps/nestjs-backend`. It executes against the compiled NestJS backend connected to PostgreSQL (Supabase/Docker) and S3/R2 (Cloudflare R2 or ephemeral S3-compatible test server).

### 2.2 Unified Single-Command Invocation
The entire Enterprise test suite can be run from the repository root via a single command:

```bash
PATH="$HOME/.local/bin:$PATH" pnpm test:e2e:enterprise
```

Or within the backend package directly:
```bash
cd apps/nestjs-backend && pnpm test:e2e:enterprise
```

### 2.3 Test Suite Layout
All enterprise automated test suites are isolated in:
```
apps/nestjs-backend/test/custom-enterprise/
├── form-view.e2e-spec.ts              # Form URL prefill, hide, and submit redirect
├── field-validation.e2e-spec.ts       # Email, URL, phone validation; duration/progress formatting
├── rls-and-teams.e2e-spec.ts          # RLS ($CURRENT_USER_EMAIL), table-deny 403, field hiding, team inheritance
├── record-revisions.e2e-spec.ts       # Before/after revision audit trail, list revisions, revert to revision
├── snapshot-roundtrip.e2e-spec.ts     # R2 .json.gz snapshot, S3 HeadObject check, mutate, restore, integrity
├── spec-gate1-zero-redis.e2e-spec.ts  # Spec Gate 1: Zero-Redis boot verification
└── spec-gate4-r2-rls-combined.e2e-spec.ts # Spec Gate 4: Combined R2 snapshot + RLS scenario
```

### 2.4 Test Isolation & Environment Harness
1. **Database Isolation**: Tests execute in clean, dedicated bases created dynamically per test suite (`createBase`), using transactional cleanup (`afterEach`/`afterAll`) to guarantee order independence.
2. **Session & Auth Context**: Tests utilize authenticated user sessions (`getCookie` / `apiSignin`) simulating multiple distinct principals:
   - Super Admin
   - Restricted User A (`userA@example.com`)
   - Restricted User B (`userB@example.com`)
   - Team Member C (`userC@example.com`)
3. **Storage Harness (Cloudflare R2)**:
   - When real Cloudflare R2 credentials are provided via `.env`, tests interact directly with the configured R2 bucket.
   - For isolated hermetic execution, tests utilize an ephemeral S3-compliant mock server implementing the AWS S3 REST API (`PutObject`, `HeadObject`, `GetObject`), ensuring verification of actual S3 SDK commands without mocking library internals.

---

## 3. 4-Tier Test Methodology

The testing strategy is organized into four distinct tiers ensuring complete depth, from individual features up to cross-cutting production scenarios:

```
+---------------------------------------------------------------+
|  Tier 4: Real-World Scenarios & Spec Gates                     |
|  - Spec Gate 1 (Zero-Redis boot, schema init)                 |
|  - Spec Gate 4 (R2 Snapshot + RLS Combined Disaster Recovery) |
+---------------------------------------------------------------+
                                ^
+---------------------------------------------------------------+
|  Tier 3: Cross-Feature Interactions                           |
|  - RLS filtering combined with recursive Team hierarchy       |
|  - Base snapshot round-trip preserving RLS & link foreign keys|
|  - Revision logging during Form View submissions & Reverts    |
+---------------------------------------------------------------+
                                ^
+---------------------------------------------------------------+
|  Tier 2: Boundary & Corner Cases                              |
|  - Invalid email/URL/phone rejections (400)                   |
|  - Duration negative values & progress percentage clamping    |
|  - Deeply nested team hierarchy inheritance                   |
|  - Missing auth tokens, table-deny 403 responses              |
+---------------------------------------------------------------+
                                ^
+---------------------------------------------------------------+
|  Tier 1: Feature Coverage (Core Capabilities)                 |
|  - Form URL prefill (`prefill_<FieldName>`) & hide (`hide_*`) |
|  - Valid email, URL, phone acceptance                         |
|  - Record revision creation, update, and delete logging       |
|  - Base snapshot creation to R2 .json.gz                      |
+---------------------------------------------------------------+
```

### Tier 1: Feature Coverage (Happy Path)
- **Objective**: Verify that each assigned feature functions correctly according to primary specifications.
- **Scope**:
  - Form View URL prefill populated in field inputs.
  - Form View submit redirect to `view.options.redirectUrl`.
  - Specialized field subtypes (`duration`, `progress`, `qrcode`, `barcode`, `email`, `url`, `phone`) properly stored and accepted on write with valid data.
  - Basic RLS filter matching `$CURRENT_USER_EMAIL` returning the user's records.
  - Record revisions logged on create, update, delete with acting user and timestamp.
  - Snapshot export generating `.json.gz` uploaded to Cloudflare R2.

### Tier 2: Boundary, Corner & Adversarial Cases
- **Objective**: Verify resilience against malicious, invalid, or boundary inputs.
- **Scope**:
  - **Email**: Rejection of malformed emails (`missing-at.com`, `@domain.com`, `user@domain..com`, whitespace).
  - **URL**: Rejection of invalid protocols (`javascript:...`, `not a url`), acceptance of valid query strings, ports, paths.
  - **Phone**: Rejection of non-phone strings (`abc12345`), acceptance of standard E.164 and localized formats.
  - **Duration & Progress**: Clamping progress to `[0, 100]`; handling zero and negative duration gracefully; high second count values.
  - **Access Deny**: Requesting access to table with `can_view=false` returns HTTP 403 Forbidden with standard error payload.
  - **Field Redaction**: Verifying hidden fields are completely removed from response JSON (not set to `null`).

### Tier 3: Cross-Feature Interactions
- **Objective**: Verify that independent subsystems interact reliably and predictably without regression.
- **Scope**:
  - **RLS + Team Hierarchy**: Member of child team inherits parent team's access policy via `v_effective_user_teams` recursive CTE.
  - **Revisions + Revert**: Reverting a record updates field values to earlier revision, verifies before/after snapshots, and generates a new `REVERT` revision.
  - **Snapshot + Relational Links**: Creating a snapshot across multiple linked tables, mutating link cell foreign keys, restoring from snapshot, and verifying bidirectional link integrity.

### Tier 4: Real-World Scenarios & Spec Verification Gates
- **Objective**: Validate end-to-end production workflows under operational constraints.
- **Scope**:
  - **Spec Gate 1**: Booting application in zero-Redis mode (`BACKEND_CACHE_PROVIDER=memory`), confirming zero Redis socket/network attempts, and verifying idempotent enterprise DDL initialization.
  - **Spec Gate 4**: Full disaster-recovery lifecycle: Multi-table base with RLS policies, teams, revisions, and attachments is exported to Cloudflare R2; data is scrambled/deleted; base is restored; verify all RLS filters, team policies, and row values match the original state exactly.

---

## 4. Comprehensive Test Matrix (PROJECT.md Features 1–51)

| # | Feature Name | Tier | Test File / Suite | Verification Seam & Method |
|---|--------------|------|-------------------|----------------------------|
| 1 | Master Spec Extraction | 1 | Documentation Audit | File inspection `docs/enterprise-hybrid-spec.md` |
| 2 | Safe In-Place Clone | 1 | Repository Check | Git branch `enterprise-hybrid`, preservation of `.agents/` |
| 3 | Reference Repos Setup | 1 | Repository Check | Verification of `.reference-repos/{nocodb,baserow,activepieces}` |
| 4 | Enterprise Directory Scaffolding | 1 | Repository Check | Directory existence in `apps/nestjs-backend` and `apps/nextjs-app` |
| 5 | Toolchain & Baseline Build | 1 | Build Harness | Clean `pnpm build` across core and backend workspaces |
| 6 | Zero-Redis Boot | 4 | `spec-gate1-zero-redis.e2e-spec.ts` | Server boot with `BACKEND_CACHE_PROVIDER=memory`, 0 Redis connections |
| 7 | Zero-Redis Validation Fix | 2 | `spec-gate1-zero-redis.e2e-spec.ts` | Config validation succeeds with empty Redis URI in memory mode |
| 8 | BullMQ/Queue Redis Mocking | 2 | `spec-gate1-zero-redis.e2e-spec.ts` | Queue operations execute without throwing Redis connection errors |
| 9 | Dual-Mode Redis Scaling | 3 | Infrastructure Test | When Redis URI is set, Redis client initializes; memory fallback when unset |
| 10 | Supabase Database Pooling | 2 | Database Harness | Knex + Prisma connection pooling verified with transaction checks |
| 11 | Cloudflare R2 Storage Adapter | 1 | `snapshot-roundtrip.e2e-spec.ts` | S3 PutObject and HeadObject verification on R2 endpoint |
| 12 | Environment Template | 1 | Repository Check | Verification of all documented keys in `.env.example` |
| 13 | Idempotent Schema Migrator | 2 | `spec-gate1-zero-redis.e2e-spec.ts` | Running migrator twice in succession produces 0 errors and unchanged schema |
| 14 | Enterprise Schema DDL | 1 | `spec-gate1-zero-redis.e2e-spec.ts` | Verification of 17 enterprise tables, indexes, and `v_effective_user_teams` |
| 15 | Billing Level Quota Override | 1 | Unit / SDK Test | `useBillingLevel()` returns `level: 'enterprise'` and unlimited quotas |
| 16 | Form View Options Schema | 1 | `form-view.e2e-spec.ts` | `formViewOptionSchema` parses valid URL `redirectUrl` and rejects non-URLs |
| 17 | Form View URL Prefill | 1 | `form-view.e2e-spec.ts` | `prefill_<Field>=val` query params populate initial form values |
| 18 | Form View URL Hide | 2 | `form-view.e2e-spec.ts` | `hide_<Field>=true` removes field from visible form fields |
| 19 | Form View Submit Redirect | 1 | `form-view.e2e-spec.ts` | Submission success triggers redirect to `redirectUrl` |
| 20 | Duration Field Type | 1 | `field-validation.e2e-spec.ts` | Storage in `custom_field_enhancements`, `HH:MM:SS` formatting |
| 21 | Progress Field Type | 1 | `field-validation.e2e-spec.ts` | Storage in `custom_field_enhancements`, percentage bounds clamping |
| 22 | QR Code Field Type | 1 | `field-validation.e2e-spec.ts` | Subtype metadata storage, string value payload |
| 23 | Barcode Field Type | 1 | `field-validation.e2e-spec.ts` | Subtype metadata storage, barcode symbology |
| 24 | Email Validation & Format | 2 | `field-validation.e2e-spec.ts` | API write rejection (400) for invalid emails; acceptance for valid |
| 25 | URL Validation & Format | 2 | `field-validation.e2e-spec.ts` | API write rejection (400) for invalid URLs; acceptance for valid |
| 26 | Phone Validation & Format | 2 | `field-validation.e2e-spec.ts` | API write rejection (400) for invalid phone numbers; acceptance for valid |
| 27 | Specialized UI Renderers | 1 | Frontend Component Test | Rendering checks for `SpecializedFieldRenderer` |
| 28 | Teams Hierarchy Schema | 1 | `rls-and-teams.e2e-spec.ts` | `custom_teams` parent-child relationships and `custom_team_members` |
| 29 | Team Membership Inheritance | 3 | `rls-and-teams.e2e-spec.ts` | Recursive downward inheritance verified via `v_effective_user_teams` |
| 30 | Access Policies Schema | 1 | `rls-and-teams.e2e-spec.ts` | `custom_access_policies` table row insertion and query |
| 31 | Table Deny Enforcement | 2 | `rls-and-teams.e2e-spec.ts` | `can_view=false` policy on table returns HTTP 403 Forbidden |
| 32 | Field Hiding Enforcement | 2 | `rls-and-teams.e2e-spec.ts` | `can_view=false` policy on field redacts field from API response |
| 33 | Universal RLS Query Injection | 3 | `rls-and-teams.e2e-spec.ts` | `RecordPermissionService.wrapView` or interceptor appends RLS filter |
| 34 | Macro Resolution | 2 | `rls-and-teams.e2e-spec.ts` | `$CURRENT_USER_ID` and `$CURRENT_USER_EMAIL` replaced with caller identity |
| 35 | Comprehensive Data Path RLS | 3 | `rls-and-teams.e2e-spec.ts` | RLS filter enforced on record list, single record fetch, search, aggregation |
| 36 | Record Revisions Capture | 1 | `record-revisions.e2e-spec.ts` | `custom_record_revisions` logs CREATE, UPDATE, DELETE before/after state |
| 37 | Record Revision History API | 1 | `record-revisions.e2e-spec.ts` | Query revisions for specific record ordered chronologically |
| 38 | Record Revision Revert API | 3 | `record-revisions.e2e-spec.ts` | Revert restores historical snapshot and logs `REVERT` operation |
| 39 | Base Snapshot Creation | 1 | `snapshot-roundtrip.e2e-spec.ts` | Full-base export compressed as `.json.gz` to R2 storage |
| 40 | Base Snapshot Listing API | 1 | `snapshot-roundtrip.e2e-spec.ts` | Snapshot metadata listed from `custom_base_snapshots` |
| 41 | Base Snapshot Restore | 3 | `snapshot-roundtrip.e2e-spec.ts` | Transactional restore wipes alterations and recovers original tables/records |
| 42 | Admin Endpoints | 2 | `rls-and-teams.e2e-spec.ts` | Authenticated admin APIs for teams, policies, snapshots with RBAC |
| 43 | Automated Test Suite Infra | 1 | `TEST_INFRA.md` & Runner | Vitest enterprise config and single-command runner |
| 44 | Form View Tests | 1 | `form-view.e2e-spec.ts` | Comprehensive test suite for Form prefill, hide, redirect |
| 45 | Field Validation Tests | 2 | `field-validation.e2e-spec.ts` | Comprehensive API write rejection/acceptance tests |
| 46 | RLS & Team Inheritance Tests | 3 | `rls-and-teams.e2e-spec.ts` | Comprehensive RLS, table deny, field hiding, team inheritance tests |
| 47 | Revision History & Revert Tests | 3 | `record-revisions.e2e-spec.ts` | Comprehensive audit trail and revert recovery tests |
| 48 | Snapshot Round-Trip Tests | 4 | `snapshot-roundtrip.e2e-spec.ts` | Full round-trip snapshot, S3 HeadObject, mutation, restore verification |
| 49 | Spec Gate 1 Verification | 4 | `spec-gate1-zero-redis.e2e-spec.ts` | Spec §9 Gate 1 zero-Redis Supabase boot check |
| 50 | Spec Gate 4 Verification | 4 | `spec-gate4-r2-rls-combined.e2e-spec.ts` | Spec §9 Gate 4 R2 snapshot + RLS combined verification |
| 51 | Run 1 Report | 1 | `docs/enterprise-run1-report.md` | Verification and documentation of test results and architecture |

---

## 5. Expected Output Derivation & Verification Seams

Every assertion in this test suite derives its expected output from explicit authoritative specifications:
1. **Master Specification**: `docs/enterprise-hybrid-spec.md` (§3.4 Form Enhancements, §4.1 Schema DDL, §5.3 Field Types, §8.1 Snapshots, §8.2 RLS/RBAC, §9 Verification Gates).
2. **Original Request**: `ORIGINAL_REQUEST.md` (§ Requirements R1–R5, § Acceptance Criteria).
3. **Project Plan**: `PROJECT.md` (§ Interface Contracts & Feature Inventory).

### Public Seams Under Test
| Seam | Observed Interface | Catches | Misses |
|------|--------------------|---------|--------|
| **HTTP REST API** | `POST /api/table/:tableId/record`, `GET /api/table/:tableId/record`, `PATCH`, `DELETE` | Validation failures, HTTP status codes (200, 201, 400, 403), sanitized payloads | Internal SQL query generation mechanics |
| **PostgreSQL Database** | Direct Knex/Prisma queries against `custom_*` tables and views (`v_effective_user_teams`) | Schema structure, data persistence, revision row accuracy, foreign key constraints | Client-side render formatting |
| **S3 / Cloudflare R2** | `PutObjectCommand`, `HeadObjectCommand`, `GetObjectCommand` | Compressed `.json.gz` payload existence, valid gzip format, byte size, S3 object key | Cloudflare CDN edge caching |
| **Form URL Query** | URL Search Param parsing & component prop derivation | Parameter extraction (`prefill_*`, `hide_*`), submission redirect URL dispatch | CSS styling nuances |
