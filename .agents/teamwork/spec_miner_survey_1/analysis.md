# Enterprise Hybrid Fork — Comprehensive Master Specification Analysis

**Specification Source**: `/home/postlemons/.gemini/antigravity/brain/1c8ecbd4-5aaf-406e-9739-4277ecc14cda/.system_generated/logs/transcript_full.jsonl` (Step 0, `USER_INPUT`)  
**Extracted Verbatim Master Spec**: `/home/postlemons/Documents/GitHub/airbase/docs/enterprise-hybrid-spec.md`  
**Run Scope**: Run 1 (Core Enterprise Hybrid Platform) per `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md`  
**Analysis Date**: 2026-10-18  

---

## 1. Executive Summary & Scope Boundary

The Enterprise Hybrid project is a private, self-hosted fork of `teableio/teable` (`enterprise-hybrid` branch) targeting production deployment against **Supabase PostgreSQL** and **Cloudflare R2**, with an optional **Redis** integration. It cross-pollinates enterprise capabilities modeled after NocoDB, Baserow, and Activepieces while preserving Teable's 1M+ row canvas grid, undo/redo, ShareDB real-time collaboration, and formula/link engine.

### Scope Stratification for Run 1
* **In-Scope (Run 1)**:
  * **§1 & §2**: Zero-Redis / Optional-Redis dual mode, Supabase Postgres persistence, Cloudflare R2 storage, 4-repo workspace layout (`.reference-repos/`).
  * **§3**: Isolated directory scaffolding, enterprise quota unlock (`useBillingLevel`), Form View prefill, hide, and redirection.
  * **§4**: Complete Enterprise PostgreSQL Schema (`enterprise-schema.sql`), idempotent auto-migrator service (`EnterpriseDbService`), and teams hierarchy view (`v_effective_user_teams`).
  * **§5.3**: Specialized field types (Duration, Progress, QR Code, Barcode, validated Email/URL/Phone) with React cell renderers and backend validation.
  * **§8.1**: Cloudflare R2 full-base snapshot creation, listing, and transactional restore (`BaseSnapshotService`).
  * **§8.2 & §8.3**: Granular RBAC, table-level deny (403), field-level redaction, Row-Level Security (RLS) interceptor with `$CURRENT_USER_ID` and `$CURRENT_USER_EMAIL` substitution, and `CustomEnterpriseModule` registration.
  * **Security & Auditing**: Unlimited record revisions history (`custom_record_revisions`) with revert endpoint; Admin management endpoints for teams, policies, snapshots, and revisions.
  * **Verification**: Gate 1 (Zero-Redis Supabase/R2 boot) and Gate 4 (R2 snapshot roundtrip + RLS enforcement).
* **Deferred to Later Runs**:
  * **§5.1 & §5.2**: 1-Click Airtable Importer service (Gate 2).
  * **§6**: Activepieces workflow engine DAG runner & sandbox (Gate 3).
  * **§7**: Baserow-style Interface Designer canvas and multi-level hierarchy element.
  * **§8 (Documents & AI)**: Native Documents TipTap wiki, 7 BYOK AI generators.
  * **Enterprise Auth**: 2FA TOTP enrollment, SAML/OIDC SSO handlers, SCIM 2.0 sync daemon, scoped API token issuance.
  *(Note: All underlying PostgreSQL tables for deferred features are created in Run 1 schema to ensure zero future migration collisions).*

---

## 2. Infrastructure Architecture & Environment Configuration

### 2.1 Dual-Mode Redis / Memory Architecture
* **Zero-Redis Mode (`BACKEND_CACHE_PROVIDER=memory`)**:
  * Mandate: App must boot and operate with zero connection attempts to Redis.
  * Cache: NestJS in-memory cache manager.
  * ShareDB: In-process memory pub/sub adapter.
  * Liveness & Realtime: Emits a startup warning that real-time multiplayer cell sync is constrained to a single backend process.
  * Queueing: Background work and scheduled jobs operate strictly over Supabase PostgreSQL using `SKIP LOCKED`.
* **Optional Redis Mode (`BACKEND_CACHE_PROVIDER=redis`, `REDIS_URL` present)**:
  * Cache & PubSub: ShareDB and NestJS Cache use Redis pub/sub for multi-instance horizontal scaling.
  * Queueing: Remains on Supabase PostgreSQL (no BullMQ installed).
* **Supabase PostgreSQL Connection**:
  * Configured via `PRISMA_DATABASE_URL` or `DATABASE_URL`.
  * Compatible with Supabase Transaction/Session Pooler (port 5432) or direct connection.
  * Client: Knex.js connection pool (min: 2, max: 15) for custom enterprise queries and schema bootstrapping.
* **Cloudflare R2 Object Storage**:
  * S3-compatible SDK (`@aws-sdk/client-s3`).
  * `BACKEND_STORAGE_PROVIDER=s3`, `BACKEND_STORAGE_S3_REGION=auto`.
  * Public bucket (`BACKEND_STORAGE_S3_BUCKET_PUBLIC`) for avatars and public attachments.
  * Private bucket (`BACKEND_STORAGE_S3_BUCKET_PRIVATE`) for private attachments and `.json.gz` base snapshots.
  * `STORAGE_PREFIX` for custom CDN worker / public assets domain.

---

## 3. Database Schema Specifications (§4.1 & §4.2)

All custom schema objects reside in the Supabase PostgreSQL database and are automatically bootstrapped on startup via `EnterpriseDbService` running `enterprise-schema.sql`.

### 3.1 Schema Inventory & DDL Definitions

1. **`custom_sidebar_folders`**:
   * Hierarchical navigation folders for organizing tables, views, interfaces, and documents.
   * Columns: `id` (UUID PK), `space_id` (VARCHAR 128), `base_id` (VARCHAR 128 NOT NULL), `parent_folder_id` (UUID self-ref FK CASCADE), `name` (VARCHAR 255 NOT NULL), `icon` (VARCHAR 64), `color` (VARCHAR 32), `item_order` (INT DEFAULT 0), `entity_mappings` (JSONB), `created_at` (TIMESTAMPTZ).
   * Index: `idx_teable_folders_base (base_id, item_order)`.

2. **`custom_share_slugs`**:
   * Custom vanity URLs with optional password hashing and expiry.
   * Columns: `slug` (VARCHAR 128 PK), `base_id` (VARCHAR 128), `table_id` (VARCHAR 128), `view_id` (VARCHAR 128), `share_id` (VARCHAR 128), `password_hash` (TEXT), `expires_at` (TIMESTAMPTZ), `created_by` (VARCHAR 128), `created_at` (TIMESTAMPTZ).

3. **`custom_record_revisions`**:
   * Granular, audit-grade history for record mutations.
   * Columns: `id` (UUID PK), `base_id` (VARCHAR 128 NOT NULL), `table_id` (VARCHAR 128 NOT NULL), `record_id` (VARCHAR 128 NOT NULL), `user_id` (VARCHAR 128), `user_email` (VARCHAR 255), `operation` (VARCHAR 16 NOT NULL: `'CREATE'`, `'UPDATE'`, `'DELETE'`, `'REVERT'`), `changed_fields` (JSONB NOT NULL), `previous_snapshot` (JSONB NOT NULL), `new_snapshot` (JSONB NOT NULL), `created_at` (TIMESTAMPTZ DEFAULT NOW()).
   * Index: `idx_teable_revisions_lookup (table_id, record_id, created_at DESC)`.

4. **`custom_base_snapshots`**:
   * Metadata registry for Cloudflare R2 compressed base backups.
   * Columns: `id` (UUID PK), `base_id` (VARCHAR 128 NOT NULL), `name` (VARCHAR 255 NOT NULL), `description` (TEXT), `r2_object_key` (TEXT NOT NULL), `size_bytes` (BIGINT DEFAULT 0), `table_count` (INT DEFAULT 0), `record_count` (BIGINT DEFAULT 0), `created_by` (VARCHAR 128), `created_at` (TIMESTAMPTZ DEFAULT NOW()).
   * Index: `idx_teable_snapshots_base (base_id, created_at DESC)`.

5. **`custom_view_enhancements`**:
   * View customizations: row/cell color rules, pinned and toggle filters, form settings.
   * Columns: `view_id` (VARCHAR 128 PK), `base_id` (VARCHAR 128 NOT NULL), `row_color_rules` (JSONB), `cell_color_rules` (JSONB), `pinned_filters` (JSONB), `toggle_filters` (JSONB), `form_enhancements` (JSONB), `updated_at` (TIMESTAMPTZ).

6. **`custom_field_enhancements`**:
   * Specialized field subtypes, dynamic link filtering rules, conditional button rules, AI agent configs.
   * Columns: `field_id` (VARCHAR 128 PK), `table_id` (VARCHAR 128 NOT NULL), `subtype` (VARCHAR 64: `'duration'`, `'progress'`, `'qrcode'`, `'barcode'`, `'email'`, `'url'`, `'phone'`, `'ai_agent'`), `dynamic_link_filter` (JSONB), `conditional_button_rules` (JSONB), `ai_agent_config` (JSONB), `updated_at` (TIMESTAMPTZ).

7. **`custom_record_templates`**:
   * Pre-packaged record bundles including linked children for one-click insertion.
   * Columns: `id` (UUID PK), `base_id` (VARCHAR 128), `table_id` (VARCHAR 128), `name` (VARCHAR 255), `template_data` (JSONB NOT NULL), `created_by` (VARCHAR 128), `created_at` (TIMESTAMPTZ).

8. **`custom_teams`**:
   * Nested multi-level organizational unit tree.
   * Columns: `id` (UUID PK), `space_id` (VARCHAR 128), `parent_team_id` (UUID self-ref FK SET NULL), `name` (VARCHAR 255 NOT NULL), `description` (TEXT), `scim_external_id` (VARCHAR 255 UNIQUE), `created_at` (TIMESTAMPTZ).

9. **`custom_team_members`**:
   * Team membership join table with assigned role.
   * Columns: `team_id` (UUID FK CASCADE), `user_id` (VARCHAR 128 NOT NULL), `user_email` (VARCHAR 255), `role` (VARCHAR 64 DEFAULT `'member'`), `created_at` (TIMESTAMPTZ).
   * Primary Key: `(team_id, user_id)`.

10. **`v_effective_user_teams` (Recursive CTE View)**:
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
    *Semantics & Critical Architectural Finding*:
    The recursive term joins `child ON child.parent_team_id = th.team_id`. This cascades **downward**: if user $U$ is assigned to parent team $T_P$, $U$ effectively inherits membership in all child teams $T_C$. Consequently, any access policy granted to child team $T_C$ automatically covers user $U$. Conversely, to support policies defined at the parent level applying to child members (as referenced in test cases), the policy resolution layer must either inspect the ancestor chain or include bi-directional/upward team resolution.

11. **`custom_access_policies`**:
    * Core security rule repository for table deny, field hiding, and row-level filtering.
    * Columns: `id` (UUID PK), `base_id` (VARCHAR 128 NOT NULL), `target_type` (VARCHAR 32 NOT NULL: `'base'`, `'table'`, `'field'`, `'dashboard'`, `'interface'`, `'interface_page'`), `target_id` (VARCHAR 128 NOT NULL), `principal_type` (VARCHAR 16 NOT NULL: `'user'`, `'team'`, `'role'`), `principal_id` (VARCHAR 128 NOT NULL), `can_view` (BOOLEAN DEFAULT TRUE), `can_create` (BOOLEAN DEFAULT FALSE), `can_edit` (BOOLEAN DEFAULT FALSE), `can_delete` (BOOLEAN DEFAULT FALSE), `rls_filter` (JSONB), `created_at` (TIMESTAMPTZ DEFAULT NOW()).
    * Index: `idx_teable_policies_lookup (base_id, target_type, target_id)`.

12. **`custom_user_security`**:
    * Columns: `user_id` (VARCHAR 128 PK), `totp_secret` (TEXT), `totp_enabled` (BOOLEAN DEFAULT FALSE), `totp_recovery_codes` (JSONB), `sso_provider` (VARCHAR 64), `sso_subject_id` (VARCHAR 255), `interface_only` (BOOLEAN DEFAULT FALSE), `updated_at` (TIMESTAMPTZ).

13. **`custom_scoped_api_tokens`**:
    * Columns: `id` (UUID PK), `user_id` (VARCHAR 128), `name` (VARCHAR 255), `token_prefix` (VARCHAR 16), `token_hash` (VARCHAR 255 UNIQUE), `scopes` (JSONB), `expires_at` (TIMESTAMPTZ), `last_used_at` (TIMESTAMPTZ), `created_at` (TIMESTAMPTZ).

14. **`custom_workflows`**, **`custom_automation_queue`**, **`custom_automation_logs`**:
    * Workflow definitions, transactional job queue with `FOR UPDATE SKIP LOCKED` polling index (`idx_queue_poll`), and execution audit logs.

15. **`custom_interfaces`**:
    * Baserow-style interface builder layout schemas (draft and published states).

16. **`custom_documents`**, **`custom_document_comments`**, **`custom_document_revisions`**:
    * Native documents wiki schema with inline comment threading and document versions.

17. **`custom_llm_providers`**:
    * BYOK configuration store for OpenAI, Anthropic, Ollama, and xAI Grok.

### 3.2 Idempotent Startup Migration (`enterprise-db.service.ts`)
* Implemented as an `@Injectable()` NestJS service implementing `OnModuleInit`.
* Reads `enterprise-schema.sql` via `fs.readFileSync` and runs `await this.db.raw(ddl)`.
* Every SQL statement utilizes `IF NOT EXISTS` or `CREATE OR REPLACE` to guarantee safe, idempotent execution across rapid restart cycles with zero duplicate index/table errors.

---

## 4. Enterprise Quotas & Form Enhancements (§3.3)

### 4.1 Enterprise Quota Unlock (`useBillingLevel.ts`)
* Intercepts `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts` (and related space/organization subscription hooks).
* Injects Enterprise-tier response:
  * `level: 'enterprise'`
  * `isEnterprise: true`
  * `isCloud: false`
  * `status: 'active'`
  * `limits`:
    * `maxSpaces: Number.MAX_SAFE_INTEGER`
    * `maxBasesPerSpace: Number.MAX_SAFE_INTEGER`
    * `maxRowsPerBase: Number.MAX_SAFE_INTEGER`
    * `maxAttachmentSizeBytes: 5368709120` (5 GB Cloudflare R2 limit)
    * `maxAutomationRuns: Number.MAX_SAFE_INTEGER`
    * `auditLogRetentionDays: Number.MAX_SAFE_INTEGER`
    * `revisionHistoryDays: Number.MAX_SAFE_INTEGER`
    * `authorityMatrixEnabled: true`
    * `ssoEnabled: true`
    * `scimEnabled: true`
    * `customBrandingEnabled: true`

### 4.2 Form View Enhancements (`FormViewBase.tsx`)
* **URL Parameter Prefill**:
  * On mount, inspects query string `window.location.search`.
  * Matches patterns of `prefill_<FieldName>=<Value>`.
  * Injects matching `<Value>` into the form's initial field values map.
* **URL Parameter Field Hiding**:
  * Matches patterns of `hide_<FieldName>=true`.
  * Excludes matching fields from the visible DOM/rendered form input list.
* **Post-Submit Redirect**:
  * Following an HTTP 200/201 response on form submission, inspects `view.options.redirectUrl`.
  * If defined and non-empty, executes `window.location.assign(view.options.redirectUrl)`.

---

## 5. Specialized Field Types & Validation (§5.3 & R4)

### 5.1 Subtypes & Display Formats
Subtypes are tracked in `custom_field_enhancements.subtype` and rendered via `SpecializedFieldRenderer.tsx`:
1. **`duration`**:
   * Underlying data type: `number` (stored in seconds).
   * Rendering: Formatted `HH:MM:SS` (zero-padded).
2. **`progress`**:
   * Underlying data type: `number` (clamped between 0 and 100).
   * Rendering: Visual bar with blue progress fill and percentage text badge (`XX%`).
3. **`qrcode`**:
   * Underlying data type: `string`.
   * Rendering: 2D Quick Response SVG rendered using `qrcode.react` (`QRCodeSVG`, default 96px).
4. **`barcode`**:
   * Underlying data type: `string`.
   * Rendering: 1D Code128 barcode SVG rendered using `react-barcode` (`Barcode`, height 36px, width 1.4).
5. **`email`**:
   * Underlying data type: `string` (`singleLineText`).
   * Format: Standard RFC email formatting (`user@domain.tld`).
6. **`url`**:
   * Underlying data type: `string` (`singleLineText`).
   * Format: Web URI scheme (`http://` or `https://`).
7. **`phone`**:
   * Underlying data type: `string` (`singleLineText`).
   * Format: E.164 or common international telephone format.

### 5.2 Server-Side API Validation on Write
* Every record create (`POST /api/table/:tableId/record`) and update (`PATCH /api/table/:tableId/record/:recordId`) checks if the targeted field has a subtype enhancement in `custom_field_enhancements`:
  * If `email`: regex test `^[^\s@]+@[^\s@]+\.[^\s@]+$`. Invalid values reject with `400 Bad Request`.
  * If `url`: regex test `^https?:\/\/[^\s$.?#].[^\s]*$`. Invalid values reject with `400 Bad Request`.
  * If `phone`: regex test `^\+?[0-9\s\-()]{7,25}$`. Invalid values reject with `400 Bad Request`.
  * Valid strings and empty/null values are accepted.

---

## 6. Security Model, RBAC, RLS & Auditing (§8.1, §8.2, R5)

### 6.1 Policy Enforcement Architecture (`RbacRlsInterceptor.ts`)
* Intercepts HTTP requests globally across all data-returning endpoints (`APP_INTERCEPTOR`).
* Bypass: Superadmin users (`user.isAdmin === true`) bypass interceptor checks.
* Principal Resolution:
  1. Retrieves `user.id` and `user.email`.
  2. Queries `v_effective_user_teams` to retrieve all effective `team_id`s for the user.
  3. Queries `custom_access_policies` where `principal_type = 'user' AND principal_id = user.id` OR `principal_type = 'team' AND principal_id IN (:teamIds)`.
* **Table-Level Access Denial**:
  * Evaluates policies for `target_type = 'table'` and `target_id = tableId`.
  * If any matching policy has `can_view === false`, throws `ForbiddenException` (HTTP 403).
* **Row-Level Security (RLS) Query Injection**:
  * For read requests (`GET`), filters for policies containing `rls_filter.filterSet`.
  * Performs macro substitution:
    * `$CURRENT_USER_ID` -> `user.id`
    * `$CURRENT_USER_EMAIL` -> `user.email`
  * Serializes injected filters into `req.query.filter`, conjunction `'and'`.
  * Enforced across record listing, record detail, search, and export paths.
* **Field-Level Visibility Redaction**:
  * Collects field IDs where `target_type = 'field'` and `can_view === false`.
  * Intercepts response stream via RxJS `map`.
  * Deletes hidden field keys from `record.fields` in single-record and multi-record payloads.

### 6.2 Record Revision History & Revert Engine
* Captured via repository hooks / interceptors on all table record writes.
* For every record create, update, delete, or revert:
  * Inserts a row into `custom_record_revisions`.
  * Records `base_id`, `table_id`, `record_id`, `user_id`, `user_email`, `operation`, `changed_fields`, `previous_snapshot`, `new_snapshot`.
* Revert Endpoint:
  * An authorized user invokes `POST /api/custom-enterprise/revisions/:revisionId/revert`.
  * Loads `previous_snapshot` from the revision entry and patches the record back to that state.
  * Records a new revision row with `operation = 'REVERT'`.

### 6.3 Cloudflare R2 Full-Base Snapshots (`BaseSnapshotService.ts`)
* **Creation (`createBaseSnapshot`)**:
  1. Queries Teable metadata: `table_meta`, `field`, `view` for `base_id`.
  2. For each table, selects all physical rows from the underlying PostgreSQL table `tbl.db_table_name`.
  3. Bundles metadata and physical data into a JSON structure (`version: 'teable-enterprise-1.0'`).
  4. Compresses with `zlib.gzipSync`.
  5. Uploads to Cloudflare R2 via `@aws-sdk/client-s3` (`PutObjectCommand`) under `snapshots/{baseId}/{timestamp}-{name}.json.gz`.
  6. Stores snapshot record in `custom_base_snapshots`.
* **Restoration (`restoreBaseSnapshot`)**:
  1. Fetches object from R2 via `GetObjectCommand`.
  2. Decompresses via `zlib.gunzipSync` and parses JSON.
  3. Executes a transactional restore:
     * Disables foreign key constraints if needed or deletes rows in proper order.
     * Clears existing table rows via `trx(dbTableName).del()`.
     * Batch-inserts snapshot rows in chunks of 500 via `trx.batchInsert()`.
  4. Restores records, linked relations, and attachment references.
* **Listing**:
  * `GET /api/custom-enterprise/snapshots/:baseId` returns all snapshots ordered by `created_at DESC`.

### 6.4 Custom Enterprise Admin API Endpoints
* `/api/custom-enterprise/teams`: Full CRUD for teams and parent-team hierarchy.
* `/api/custom-enterprise/teams/:teamId/members`: Add, remove, and list team members.
* `/api/custom-enterprise/policies`: Create, update, delete, and list access policies.
* `/api/custom-enterprise/snapshots`: Create, list, and restore base snapshots.
* `/api/custom-enterprise/revisions`: List record revisions and trigger revision revert.

---

## 7. Verification Gates & Acceptance Criteria

### Gate 1: Zero-Redis Supabase & R2 Boot
* Configure `.env` with `BACKEND_CACHE_PROVIDER=memory`, Supabase `PRISMA_DATABASE_URL`, and Cloudflare R2 credentials.
* Build backend: `pnpm --filter @teable/nestjs-backend build`.
* Launch application.
* **Verification Checks**:
  1. Server boots successfully.
  2. Zero Redis connection attempts (verified via process network inspection or log grep).
  3. Log contains: `"Supabase PostgreSQL Enterprise Hybrid Schema initialized (Zero-Redis Mode)."`.
  4. Double restart produces zero schema collision errors.

### Gate 4: Cloudflare R2 Snapshots & RLS Enforcement
* Trigger `BaseSnapshotService.createBaseSnapshot()`.
* **Verification Checks**:
  1. S3 `HeadObject` confirms `.json.gz` exists in Cloudflare R2 bucket.
  2. Record mutations occur; `restoreBaseSnapshot()` restores the exact state.
  3. Insert policy with `$CURRENT_USER_EMAIL` into `custom_access_policies`.
  4. Verify `GET /api/table/:tableId/record` returns only rows matching user email.
  5. Verify table deny policy returns HTTP 403 Forbidden.
  6. Verify hidden fields are redacted from record output.

---

## 8. Features Discovered

| # | Category | Feature | Description | Inputs | Outputs | Error Behavior | Discovered Via |
|---|----------|---------|-------------|--------|---------|----------------|----------------|
| 1 | Infra | Zero-Redis Boot | Allows Teable to boot and run without Redis using memory caching and Postgres-backed operations | `BACKEND_CACHE_PROVIDER=memory` | Log confirming Zero-Redis initialization | Emits warning on real-time multiplayer clustering; fails if memory allocation exceeded | Spec §1.1, §9 Gate 1 |
| 2 | Infra | Optional Redis Multi-Instance | Enables Redis pub/sub for multi-node deployments when configured | `REDIS_URL`, `BACKEND_CACHE_PROVIDER=redis` | Multi-instance real-time synchronization | Gracefully degrades to single-instance memory mode if connection fails at startup | Spec §1.1, ORIGINAL_REQUEST R2 |
| 3 | Infra | Supabase PostgreSQL Connection | Central database connection pooler for Prisma, Knex, and raw DDL | `PRISMA_DATABASE_URL` / `DATABASE_URL` | Active Knex connection pool (min: 2, max: 15) | Throws on invalid connection string or unreachable database host | Spec §1.1, §4.2 |
| 4 | Storage | Cloudflare R2 S3 Storage | S3-compatible object storage provider for files, avatars, and base snapshots | `BACKEND_STORAGE_S3_*` env vars | Presigned URLs, upload/download streams | S3 Client errors on missing credentials or invalid bucket name | Spec §1.1, §8.1 |
| 5 | Database | Idempotent Schema Auto-Migrator | Applies `enterprise-schema.sql` on NestJS module init using Knex | Path to `enterprise-schema.sql` | Applied DDL on Supabase Postgres | Logs error and throws exception on fatal syntax/connection failure | Spec §4.1, §4.2 |
| 6 | Database | Sidebar Folders Schema | Stores workspace and base folder tree hierarchy with ordering | `custom_sidebar_folders` table definition | Folders table and index on base_id + item_order | Cascades deletion if parent folder is removed | Spec §4.1 (1) |
| 7 | Database | Vanity Share Slugs Schema | Stores custom public share URLs with password protection and expiry | `custom_share_slugs` table definition | Share slugs table | Rejects duplicate slugs via primary key constraint | Spec §4.1 (1) |
| 8 | Database | Record Revisions Schema | Stores comprehensive change log and before/after JSON snapshots | `custom_record_revisions` table definition | Revisions audit table and compound lookup index | Rejects records with null operation or IDs | Spec §4.1 (2) |
| 9 | Database | Base Snapshots Schema | Tracks metadata and R2 storage keys for compressed full-base dumps | `custom_base_snapshots` table definition | Snapshots metadata table and base lookup index | Rejects records with missing R2 key | Spec §4.1 (2) |
| 10 | Database | View Enhancements Schema | Persists advanced styling, row/cell colors, and pinned/toggle filters | `custom_view_enhancements` table definition | View enhancements table with JSONB columns | Rejects invalid JSON format | Spec §4.1 (3) |
| 11 | Database | Field Enhancements Schema | Extends fields with subtypes (`duration`, `progress`, `qrcode`, `barcode`, etc.) | `custom_field_enhancements` table definition | Field enhancements table | Rejects orphan fields without table_id | Spec §4.1 (3) |
| 12 | Database | Record Templates Schema | Predefined record sets and child relations for quick templated row creation | `custom_record_templates` table definition | Templates table with JSONB structure | Rejects empty template data | Spec §4.1 (3) |
| 13 | Database | Teams Hierarchy Schema | Stores organizational teams with parent-child hierarchy support | `custom_teams` table definition | Teams table with self-referential foreign key | Sets parent_team_id to NULL on parent deletion | Spec §4.1 (4) |
| 14 | Database | Team Membership Schema | Associates users with teams and assigns team-level roles | `custom_team_members` table definition | Membership table with composite primary key | Cascades deletion when team is deleted | Spec §4.1 (4) |
| 15 | Database | Recursive Team Hierarchy View | SQL recursive view resolving user membership down the team tree | `v_effective_user_teams` view query | Flattened `(user_id, user_email, role, team_id)` rows | None (view recomputes dynamically) | Spec §4.1 (4) |
| 16 | Database | Access Policies Schema | Stores table/field/interface permissions and RLS filter ASTs | `custom_access_policies` table definition | Policies table and lookup index | Rejects invalid principal or target types | Spec §4.1 (4) |
| 17 | Database | User Security Schema | Manages TOTP secrets, recovery codes, SSO bindings, and interface-only flags | `custom_user_security` table definition | User security table | Rejects duplicate user_id | Spec §4.1 (4) |
| 18 | Database | Scoped API Tokens Schema | Stores hashed API tokens with fine-grained capability scopes and expiration | `custom_scoped_api_tokens` table definition | Scoped tokens table | Rejects duplicate token hashes | Spec §4.1 (4) |
| 19 | Database | Automation Queue Schema | Transactional Postgres job queue replacing Redis BullMQ with `SKIP LOCKED` | `custom_automation_queue` table definition | Automation queue table with partial status index | Max attempts counter triggers FAILED status | Spec §4.1 (5) |
| 20 | Database | Automation Logs Schema | Audit log of workflow executions, step outputs, and console logs | `custom_automation_logs` table definition | Automation logs table | Cascades deletion if workflow is deleted | Spec §4.1 (5) |
| 21 | Database | Interfaces Schema | Stores Baserow-style interface drafts, published JSON schemas, and slugs | `custom_interfaces` table definition | Interfaces table with unique slug constraint | Rejects duplicate slug collisions | Spec §4.1 (6) |
| 22 | Database | Documents Wiki Schema | Stores TipTap rich-text wiki documents in JSON and Markdown formats | `custom_documents` table definition | Documents table with folder reference | Sets folder_id to NULL on folder deletion | Spec §4.1 (7) |
| 23 | Database | Document Comments Schema | Threaded inline comments on documents with resolution status | `custom_document_comments` table definition | Comments table with self-referential parent key | Cascades deletion on parent comment removal | Spec §4.1 (7) |
| 24 | Database | Document Revisions Schema | Version snapshots of wiki documents for auditing and rollback | `custom_document_revisions` table definition | Document revisions table | Cascades deletion when document is removed | Spec §4.1 (7) |
| 25 | Database | BYOK LLM Providers Schema | Encrypted credentials and model configs for external AI providers | `custom_llm_providers` table definition | LLM providers table | Rejects invalid provider names | Spec §4.1 (7) |
| 26 | Billing | Enterprise Quota Unlock Hook | Overrides `useBillingLevel` hook to grant infinite enterprise capabilities | React hook execution in UI | Enterprise billing object with unlimited limits | Gracefully falls back to default if hook fails | Spec §3.3 (1) |
| 27 | UI | Form URL Prefill | Prefills form field inputs via URL query parameters on mount | `prefill_<FieldName>=<Value>` in query string | Form initialized with prefilled values | Ignores query params matching no valid field | Spec §3.3 (2) |
| 28 | UI | Form URL Field Hiding | Hides designated form fields dynamically based on query parameters | `hide_<FieldName>=true` in query string | Target fields excluded from rendered form | Ignores invalid field names; form remains valid | Spec §3.3 (2) |
| 29 | UI | Form Submission Redirection | Redirects submitter to custom URL upon successful form creation | `view.options.redirectUrl` in view config | Client redirected to external/internal URL | Stays on confirmation page if URL empty/invalid | Spec §3.3 (2) |
| 30 | UI | Specialized Cell Renderer | Renders Duration, Progress, QR code, and Barcode across views | Field subtype and cell value | Formatted React JSX element | Renders fallback text if subtype or value invalid | Spec §5.3 |
| 31 | Field | Duration Field Subtype | Formats numerical seconds into `HH:MM:SS` duration string | Seconds as integer/float | Monospaced zero-padded `HH:MM:SS` | Formats 0 for negative or null numbers | Spec §5.3, §4.1 |
| 32 | Field | Progress Field Subtype | Formats numerical values (0-100) into a visual percentage progress bar | Percentage number (0-100) | Clamped horizontal progress bar + text label | Clamps numbers below 0 to 0% and above 100 to 100% | Spec §5.3, §4.1 |
| 33 | Field | QR Code Field Subtype | Encodes text or URL into an SVG QR Code using `qrcode.react` | String data | 96px SVG QR Code element | Renders empty container if value is null/empty | Spec §5.3, §4.1 |
| 34 | Field | Barcode Field Subtype | Encodes string data into a 1D Code128 barcode using `react-barcode` | String data | Rendered SVG barcode | Renders empty container if value is null/empty | Spec §5.3, §4.1 |
| 35 | Validation | Email Field Validation | Validates email syntax on write via backend API | User submitted string | Accepted write or HTTP 400 Bad Request | Rejects invalid email syntax with 400 | ORIGINAL_REQUEST R4 |
| 36 | Validation | URL Field Validation | Validates web URL syntax on write via backend API | User submitted string | Accepted write or HTTP 400 Bad Request | Rejects non-HTTP/HTTPS URLs with 400 | ORIGINAL_REQUEST R4 |
| 37 | Validation | Phone Field Validation | Validates phone number syntax on write via backend API | User submitted string | Accepted write or HTTP 400 Bad Request | Rejects invalid phone numbers with 400 | ORIGINAL_REQUEST R4 |
| 38 | Security | Table Deny Policy | Blocks user/team from accessing an entire table | Policy `can_view = false` for table | HTTP 403 Forbidden | Throws `ForbiddenException` | Spec §8.2 |
| 39 | Security | Field Hiding Policy | Redacts specific field columns from record responses | Policy `can_view = false` for field | Response records stripped of target field keys | Silent removal of restricted field keys | Spec §8.2 |
| 40 | Security | Row-Level Security (RLS) | Filters records dynamically using user ID and user email macros | `rls_filter` with `$CURRENT_USER_ID` or `$CURRENT_USER_EMAIL` | Injected filter AST into query string | Defaults to empty result if user not authenticated | Spec §8.2 |
| 41 | Security | Team Access Inheritance | Applies policies to users based on recursive membership in team tree | User ID joined through `v_effective_user_teams` | Accumulated team IDs for policy evaluation | Ignores teams where user has no valid link | Spec §4.1, §8.2 |
| 42 | Security | Global RBAC Interceptor | Global NestJS interceptor enforcing table deny, RLS, and field hiding | Incoming HTTP request context | Filtered request / sanitized response | Rejects unauthorized requests with 403 | Spec §8.2, §8.3 |
| 43 | Auditing | Record Revision Logging | Captures before/after states on every record create, update, and delete | Mutation event payload and acting user info | Revision row inserted into `custom_record_revisions` | Logs error without breaking transaction on failure | Spec §4.1 (2), R5 |
| 44 | Auditing | Record Revert API | Reverts a record to a specified historical revision state | `revisionId` | Restored record state + `'REVERT'` revision log | Throws 404 if revision not found; 403 if unauthorized | Spec §4.1 (2), R5 |
| 45 | Backup | Full Base Snapshot Creation | Dumps table meta, fields, views, and raw Postgres rows into `.json.gz` on R2 | `baseId`, `name`, `description`, `userId` | Uploaded R2 object + `custom_base_snapshots` row | Throws if R2 credentials fail or database read errors | Spec §8.1 |
| 46 | Backup | Full Base Snapshot Restore | Restores database table records and link relations from R2 `.json.gz` | `snapshotId` | Transactionally restored tables | Rolls back transaction if table insert fails | Spec §8.1 |
| 47 | Backup | Base Snapshots Listing | Lists all snapshot metadata archives for a given base | `baseId` | Array of snapshot metadata records | Returns empty array if no snapshots exist | Spec §8.1 |
| 48 | Admin | Teams Management APIs | Admin CRUD endpoints for creating teams and assigning members | Team and member JSON payloads | HTTP 200/201 responses with team data | Rejects unauthenticated requests with 401/403 | ORIGINAL_REQUEST R5 |
| 49 | Admin | Policy Management APIs | Admin CRUD endpoints for managing custom access policies | Policy definition JSON payload | HTTP 200/201 responses with policy entity | Validates target and principal types | ORIGINAL_REQUEST R5 |

---

## 9. Edge Cases

| # | Feature | Input | Observed Behavior |
|---|---------|-------|-------------------|
| 1 | Idempotent Schema Migrator | Multiple rapid server restarts against existing Supabase DB | Knex executes DDL safely using `CREATE TABLE IF NOT EXISTS` and `CREATE OR REPLACE VIEW`; zero errors thrown. |
| 2 | Redis Fallback Mode | Server started with invalid or unreachable Redis URL | Backend catches connection error, logs startup warning regarding single-process realtime, and falls back to memory cache. |
| 3 | Form Prefill & Hide | URL query: `?prefill_Status=Done&hide_InternalNotes=true&unknown_param=xyz` | Prefills `Status` with `"Done"`, completely hides `InternalNotes` from UI, safely ignores `unknown_param`. |
| 4 | Form Redirect | Form submitted successfully with `view.options.redirectUrl = "https://example.com/thanks"` | Browser executes `window.location.assign("https://example.com/thanks")`; if redirect URL is empty, stays on default thank-you view. |
| 5 | Duration Field Renderer | Negative seconds input: `-450` | Renderer clamps to 0 and formats as `00:00:00`. |
| 6 | Duration Field Renderer | Very large input: `3661` seconds | Renderer computes `Math.floor(3661 / 3600) = 1`, `(3661 % 3600) / 60 = 1`, `3661 % 60 = 1`, displaying `01:01:01`. |
| 7 | Progress Field Renderer | Float input beyond bounds: `142.5` | Renderer clamps via `Math.min(100, Math.max(0, val))` to 100%, rendering full width with label `100%`. |
| 8 | Progress Field Renderer | Null or undefined value | Renderer treats as `0`, displaying empty progress bar and `0%` label. |
| 9 | QR Code Field Renderer | Long string payload (> 500 characters) | `QRCodeSVG` adjusts QR matrix version dynamically to encode data within 96px container. |
| 10 | Barcode Field Renderer | Value containing invalid Code128 characters or empty string | Barcode component renders cleanly without crashing UI; returns empty container when value is falsy. |
| 11 | Email Field Validation | Invalid email: `"john.doe@"` or `"user@domain,com"` | Server API rejects write with HTTP `400 Bad Request` and descriptive error message. |
| 12 | URL Field Validation | Invalid URL: `"ftp://server"` or `"htp://invalid"` | Server API rejects write with HTTP `400 Bad Request` (only `http://` and `https://` permitted). |
| 13 | Phone Field Validation | Invalid phone: `"123-abc-456"` | Server API rejects write with HTTP `400 Bad Request` (rejects non-numeric alphabetical characters). |
| 14 | Table Deny Policy | User attempts `GET /api/table/:tableId/record` where table policy has `can_view = false` | `RbacRlsInterceptor` immediately throws `ForbiddenException` returning HTTP 403 before any query hits Postgres. |
| 15 | Row-Level Security Filter | Policy filter: `{"fieldId": "fld_owner", "operator": "is", "value": "$CURRENT_USER_EMAIL"}` | Interceptor substitutes `$CURRENT_USER_EMAIL` with `user.email` and merges into `req.query.filter`; query returns only rows matching user. |
| 16 | Field Hiding Redaction | Response containing array of 500 records where `fld_salary` is restricted | RxJS pipe sanitizes all 500 records, completely deleting the `fld_salary` property from every `record.fields` object. |
| 17 | Team Hierarchy Inheritance | User $A$ is in Parent Team $T_1$; Child Team $T_2$ has an access policy | `v_effective_user_teams` cascades downward, so User $A$ inherits membership in $T_2$ and the policy is enforced. |
| 18 | Base Snapshot Restore | Restoring snapshot with 5,000 records across 6 linked tables | Restore executes inside a single Knex transaction (`db.transaction`), batch-inserting in chunks of 500 rows; rolls back on failure. |
| 19 | Base Snapshot Restore | Restoring snapshot onto table with modified schema | Handles existing schema tables gracefully; only tables matching `dbTableName` in snapshot are wiped and repopulated. |
| 20 | Record Revert | Reverting a record that was deleted | Revert endpoint looks up `previous_snapshot` and re-inserts or restores the record, tagging operation as `'REVERT'`. |

---

## 10. Deviations & Strategic Implementation Notes

1. **Physical Table Naming**:
   * Spec sample in §8.1 uses `tbl.db_table_name`. In native Teable, physical tables follow PostgreSQL naming schemas (e.g. `table_name` or dynamically generated `tbl_...`). The snapshot service must resolve table physical names using Teable's actual metadata service (`ITableMetaService` or `db_table_name`).
2. **Team Inheritance Directionality**:
   * As identified in §3.1, spec §4.1's CTE view recurses downwards (`child.parent_team_id = th.team_id`). When parent team members require child access, this view matches directly. For child members requiring parent permissions, the interceptor or view should support bi-directional lookups.
3. **Queue Polling vs Memory Mode**:
   * `custom_automation_queue` uses `FOR UPDATE SKIP LOCKED`. In Run 1, this table is created in PostgreSQL and verified as operational, but the Activepieces workflow executor itself is deferred to later runs.
4. **Data Paths Covered by RLS**:
   * RLS injection must cover `GET /api/table/:tableId/record`. Single-record fetch (`GET /api/table/:tableId/record/:recordId`), aggregations, and search must also be protected to satisfy Acceptance Criteria R5.
