# Private Teable Enterprise Hybrid: Autonomous Agent Master Specification (Teable + NocoDB + Baserow + Activepieces)

> **AGENT SYSTEM DIRECTIVE (ANTIGRAVITY EXECUTION MODE):**
> You are an autonomous full-stack engineering agent operating inside a forked `teableio/teable` monorepo (`my-enterprise-teable`). You have local read access to three reference repositories inside `.reference-repos/`:
> 1. **NocoDB** (`.reference-repos/nocodb`) — Source for the 1-Click Airtable Importer, specialized field validators, and Enterprise RBAC/RLS/Snapshot patterns.
> 2. **Baserow** (`.reference-repos/baserow`) — Source for the Multi-Page Interface/Application Builder schema, data-source bindings, and page-level access control.
> 3. **Activepieces** (`.reference-repos/activepieces`) — Source for the TypeScript DAG Automation Engine (`BRANCH`, `LOOP_ON_ITEMS`, `PIECE_ACTION`, `CODE_SANDBOX`) and Piece Connectors.
>
> **Strict Infrastructure Mandate (Zero-Redis, Supabase + Cloudflare R2 Only):**
> * **NO Redis Required:** Do **not** use `ioredis`, `bullmq`, or external Redis servers. Teable runs natively in memory-cache mode (`BACKEND_CACHE_PROVIDER=memory`), and all asynchronous automation queues, scheduled cron triggers, and retries **must** run directly on **Supabase PostgreSQL** using `FOR UPDATE SKIP LOCKED` and PostgreSQL `LISTEN/NOTIFY`.
> * **Database:** 100% backed by **Supabase PostgreSQL** (`PRISMA_DATABASE_URL`).
> * **Object Storage:** 100% backed by **Cloudflare R2** via Teable's native S3 storage adapter (`BACKEND_STORAGE_PROVIDER=s3`) for table attachments, form uploads, and full-base `.json.gz` snapshots.
> * **Strict Code Isolation:** Place all custom backend NestJS code inside `apps/nestjs-backend/src/features/custom-enterprise/` and all custom frontend Next.js/React code inside `apps/nextjs-app/src/features/custom-enterprise/`.

---

## 1. Zero-Redis Infrastructure Architecture (Supabase + Cloudflare R2)

Teable is uniquely architected so that Redis is completely optional. By setting `BACKEND_CACHE_PROVIDER=memory`, ShareDB (real-time multiplayer cell sync) and NestJS caching operate in-process, while **Supabase PostgreSQL** handles all persistence, pub/sub signaling, and transactional job queuing, and **Cloudflare R2** handles all file and snapshot storage.

### 1.1 Production `.env` Configuration (Railway / Render / Fly.io + Supabase + Cloudflare R2)

Create or update `.env` at the root of `my-enterprise-teable`:

```ini
# ==============================================================================
# 1. CORE APPLICATION & ZERO-REDIS MODE
# ==============================================================================
PUBLIC_ORIGIN=https://your-teable-domain.up.railway.app
PORT=3000
NODE_ENV=production
SECRET_KEY=replace-with-64-char-random-hex-secret

# ZERO-REDIS MANDATE: Forces ShareDB & NestJS Cache to run without Redis
BACKEND_CACHE_PROVIDER=memory

# ==============================================================================
# 2. SUPABASE POSTGRESQL CONNECTION
# Use Supabase Session Pooler (Port 5432) or Direct Connection for Prisma/Knex
# ==============================================================================
PRISMA_DATABASE_URL="postgresql://postgres.[YOUR-PROJECT-REF]:[YOUR-SUPABASE-PASSWORD]@aws-0-[REGION].pooler.supabase.com:5432/postgres?schema=public"

# ==============================================================================
# 3. CLOUDFLARE R2 STORAGE (ATTACHMENTS, AVATARS, & BASE SNAPSHOTS)
# ==============================================================================
BACKEND_STORAGE_PROVIDER=s3
BACKEND_STORAGE_S3_REGION=auto
BACKEND_STORAGE_S3_ENDPOINT=https://[YOUR-CLOUDFLARE-ACCOUNT-ID].r2.cloudflarestorage.com
BACKEND_STORAGE_S3_ACCESS_KEY=[YOUR-R2-ACCESS-KEY-ID]
BACKEND_STORAGE_S3_SECRET_KEY=[YOUR-R2-SECRET-ACCESS-KEY]
BACKEND_STORAGE_S3_BUCKET_PUBLIC=teable-public-assets
BACKEND_STORAGE_S3_BUCKET_PRIVATE=teable-private-attachments
STORAGE_PREFIX=https://[YOUR-CUSTOM-R2-PUBLIC-DOMAIN-OR-WORKER]
```

---

## 2. Multi-Repo Workspace Setup & Source-to-Target Reference Matrix

### 2.1 Initialize the 4-Repo Workspace

Execute these commands first so you can directly inspect and cross-port TypeScript and Python modules from NocoDB, Baserow, and Activepieces into Teable:

```bash
# 1. Clone Teable as the primary repository
git clone https://github.com/teableio/teable.git my-enterprise-teable
cd my-enterprise-teable
git checkout -b enterprise-hybrid

# 2. Create a git-ignored reference directory containing the donor repositories
mkdir -p .reference-repos
echo ".reference-repos/" >> .gitignore

# 3. Shallow-clone NocoDB, Baserow, and Activepieces for direct code inspection
git clone --depth 1 https://github.com/nocodb/nocodb.git .reference-repos/nocodb
git clone --depth 1 https://github.com/baserow/baserow.git .reference-repos/baserow
git clone --depth 1 https://github.com/activepieces/activepieces.git .reference-repos/activepieces
```

### 2.2 Complete Cross-Pollination Traceability Matrix

| Capability | Donor Repo & Exact Source Path to Inspect | Target Path in `my-enterprise-teable` | Porting Strategy |
| :--- | :--- | :--- | :--- |
| **1M+ Row Canvas Grid, ShareDB Real-Time Sync, Undo/Redo, SQL Query, Standard Views & Validated Forms** | **Teable (Base Repo)**<br>`packages/sdk/` & `apps/nextjs-app/src/features/app/blocks/view/` | Native (Already Included) | `[NATIVE]` — Unlock enterprise limits in `useBillingLevel.ts`. |
| **1-Click Airtable Base & Schema Importer** | **NocoDB**<br>`.reference-repos/nocodb/packages/nocodb/src/services/import/AirtableImportService.ts` | `apps/nestjs-backend/src/features/custom-enterprise/services/airtable-migrator.service.ts` | `[PORT]` — Adapt NocoDB's Airtable Meta API crawler to create Teable tables, fields, R2 attachments, and linked records. |
| **Extra Specialized Field Types** (Duration, Progress, QR Code, Barcode, Email/Phone/URL Regex, AI Field Agent) | **NocoDB**<br>`.reference-repos/nocodb/packages/nocodb-sdk/src/lib/UITypes.ts` & `packages/nc-gui/components/smartsheet/cell/` | `packages/core/src/models/field/` & `packages/sdk/src/components/cell-value/` | `[PORT]` — Add specialized formatting/validation options and React cell renderers to Teable's field model. |
| **Automations & Workflow DAG Engine** (Branches, Loops, Piece Actions, Webhooks, Retries, Airtable `base.getTable()` Scripts) | **Activepieces**<br>`.reference-repos/activepieces/packages/engine/src/lib/handler/` & `packages/shared/src/lib/flows/` | `apps/nestjs-backend/src/features/custom-enterprise/services/activepieces-workflow-engine.service.ts` | `[PORT]` — Port Activepieces' TypeScript `FlowExecutor` (Branch, Loop, Code, HTTP/Piece runner) backed by a **Zero-Redis Supabase Postgres Queue**. |
| **Interface Designer & Multi-Page App Builder** (Inline Forms, Charts, Multi-Level Lists, Draft/Publish, Page ACLs) | **Baserow**<br>`.reference-repos/baserow/backend/src/baserow/contrib/builder/` & `web-frontend/modules/builder/` | `apps/nextjs-app/src/features/custom-enterprise/interfaces/InterfaceCanvas.tsx` | `[PORT]` — Port Baserow's `Page -> Element -> DataSource -> Event` JSON schema into a 12-column React canvas wrapping `@teable/sdk` views. |
| **Unlimited Record Revisions, R2 Base Snapshots, Row-Level Security (RLS), Teams Hierarchy, SCIM 2.0, 2FA, SSO & Scoped Tokens** | **NocoDB Enterprise Blueprint**<br>(See Section 4 & Section 7 below) | `apps/nestjs-backend/src/features/custom-enterprise/interceptors/` & `controllers/` | `[BUILD]` — Drop in global NestJS Interceptors and Admin Security controllers backed by Supabase Postgres & Cloudflare R2. |
| **Native Documents Wiki & 7 Generative AI Assistants** (OpenAI, Claude, Ollama, xAI Grok) | **Teable AI + Custom Enterprise Wiki**<br>`apps/nestjs-backend/src/features/ai/` | `apps/nestjs-backend/src/features/custom-enterprise/services/ai-generators.service.ts` & `EnterpriseDocumentEditor.tsx` | `[BUILD]` — Extend Teable with TipTap unlimited Documents Wiki and 7 BYOK LLM generators. |

---

## 3. Phase 1: Dependencies, Directory Scaffold & Enterprise Quota Unlocks

### 3.1 Install Required Packages (Zero-Redis Stack)

Run these commands from the root of `my-enterprise-teable`:

```bash
# Backend dependencies (No Redis/BullMQ — uses Supabase Postgres + Cloudflare R2 S3 SDK)
pnpm --filter @teable/nestjs-backend add @aws-sdk/client-s3 @aws-sdk/lib-storage handlebars otplib qrcode @node-saml/passport-saml passport-openidconnect archiver unzipper marked

pnpm --filter @teable/nestjs-backend add -D @types/qrcode @types/archiver @types/unzipper

# Frontend dependencies (React Grid Layout, ECharts, TipTap Rich Text Wiki, QR/Barcode renderers)
pnpm --filter @teable/nextjs-app add react-grid-layout echarts echarts-for-react qrcode.react react-barcode @tiptap/react @tiptap/starter-kit @tiptap/extension-placeholder @tiptap/extension-table @tiptap/extension-table-row @tiptap/extension-table-cell @tiptap/extension-table-header @tiptap/extension-task-list @tiptap/extension-task-item html2pdf.js

pnpm --filter @teable/nextjs-app add -D @types/react-grid-layout
```

### 3.2 Create Isolated Enterprise Directories

```bash
mkdir -p apps/nestjs-backend/src/features/custom-enterprise/{database,interceptors,guards,services,controllers,listeners}
mkdir -p apps/nextjs-app/src/features/custom-enterprise/{interfaces,dashboards,documents,workflows,ai-assistants,admin-security,fields}
mkdir -p apps/nextjs-app/src/pages/interfaces/\[slug\]
```

### 3.3 Unlock All Enterprise Quotas & Authority Matrix Hooks in Teable

1. **Frontend Billing & Feature Hook (`apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts`):**
   Locate `useBillingLevel` (and any organization/space subscription hooks in `apps/nextjs-app/src/features/app/hooks/`) and override the return payload so the UI unlocks all Enterprise features (Authority Matrix, Audit Logs, Unlimited Automation Runs, Unlimited Workspaces, Branding removal):

```typescript
// apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts
export const useBillingLevel = () => {
  return {
    level: 'enterprise',
    isEnterprise: true,
    isCloud: false,
    status: 'active',
    limits: {
      maxSpaces: Number.MAX_SAFE_INTEGER,
      maxBasesPerSpace: Number.MAX_SAFE_INTEGER,
      maxRowsPerBase: Number.MAX_SAFE_INTEGER,
      maxAttachmentSizeBytes: 5 * 1024 * 1024 * 1024, // 5 GB per file on Cloudflare R2
      maxAutomationRuns: Number.MAX_SAFE_INTEGER,
      auditLogRetentionDays: Number.MAX_SAFE_INTEGER,
      revisionHistoryDays: Number.MAX_SAFE_INTEGER,
      authorityMatrixEnabled: true,
      ssoEnabled: true,
      scimEnabled: true,
      customBrandingEnabled: true,
    },
  };
};
```

2. **Form Enhancements (URL Prefill, Conditional Visibility, Custom Branding & Redirect):**
   In `apps/nextjs-app/src/features/app/blocks/view/form/FormViewBase.tsx`:
   * Parse `window.location.search` on mount: any query parameter matching `prefill_<FieldName>=<Value>` populates the initial form state for that field; any `hide_<FieldName>=true` hides the field from the rendered form.
   * On form submit success, check if `view.options.redirectUrl` is configured; if present, execute `window.location.assign(view.options.redirectUrl)`.

---

## 4. Phase 2: Supabase PostgreSQL Schema & Zero-Redis Queue Setup

### 4.1 Complete Enterprise SQL Schema (`enterprise-schema.sql`)

Create `apps/nestjs-backend/src/features/custom-enterprise/database/enterprise-schema.sql`. This schema creates all Enterprise tables on **Supabase PostgreSQL**, including a transactional `SKIP LOCKED` job queue (`custom_automation_queue`) that replaces Redis/BullMQ:

```sql
-- ============================================================================
-- 1. WORKSPACES, SIDEBAR FOLDERS & CUSTOM SHARE SLUGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS custom_sidebar_folders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id VARCHAR(128),
    base_id VARCHAR(128) NOT NULL,
    parent_folder_id UUID REFERENCES custom_sidebar_folders(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    icon VARCHAR(64) DEFAULT 'Folder',
    color VARCHAR(32) DEFAULT '#3b82f6',
    item_order INT DEFAULT 0,
    entity_mappings JSONB DEFAULT '[]'::jsonb, -- [{ "type": "table|view|interface|dashboard|document", "id": "..." }]
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teable_folders_base ON custom_sidebar_folders (base_id, item_order);

CREATE TABLE IF NOT EXISTS custom_share_slugs (
    slug VARCHAR(128) PRIMARY KEY,
    base_id VARCHAR(128) NOT NULL,
    table_id VARCHAR(128) NOT NULL,
    view_id VARCHAR(128) NOT NULL,
    share_id VARCHAR(128) NOT NULL,
    password_hash TEXT,
    expires_at TIMESTAMPTZ,
    created_by VARCHAR(128),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 2. UNLIMITED RECORD REVISION HISTORY & CLOUDFLARE R2 BASE SNAPSHOTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS custom_record_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id VARCHAR(128) NOT NULL,
    table_id VARCHAR(128) NOT NULL,
    record_id VARCHAR(128) NOT NULL,
    user_id VARCHAR(128),
    user_email VARCHAR(255),
    operation VARCHAR(16) NOT NULL, -- 'CREATE', 'UPDATE', 'DELETE', 'REVERT'
    changed_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
    previous_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    new_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teable_revisions_lookup ON custom_record_revisions (table_id, record_id, created_at DESC);

CREATE TABLE IF NOT EXISTS custom_base_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id VARCHAR(128) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    r2_object_key TEXT NOT NULL,
    size_bytes BIGINT DEFAULT 0,
    table_count INT DEFAULT 0,
    record_count BIGINT DEFAULT 0,
    created_by VARCHAR(128),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teable_snapshots_base ON custom_base_snapshots (base_id, created_at DESC);

-- ============================================================================
-- 3. ADVANCED GRID & FIELD ENHANCEMENTS (TEMPLATES, DYNAMIC LINKS, AI AGENTS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS custom_view_enhancements (
    view_id VARCHAR(128) PRIMARY KEY,
    base_id VARCHAR(128) NOT NULL,
    row_color_rules JSONB DEFAULT '[]'::jsonb,
    cell_color_rules JSONB DEFAULT '[]'::jsonb,
    pinned_filters JSONB DEFAULT '[]'::jsonb,
    toggle_filters JSONB DEFAULT '[]'::jsonb,
    form_enhancements JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_field_enhancements (
    field_id VARCHAR(128) PRIMARY KEY,
    table_id VARCHAR(128) NOT NULL,
    subtype VARCHAR(64),             -- 'duration', 'progress', 'qrcode', 'barcode', 'email', 'url', 'phone', 'ai_agent'
    dynamic_link_filter JSONB,       -- { "rules": [{ "targetFieldId": "fld_x", "operator": "is", "sourceFieldId": "fld_y" }] }
    conditional_button_rules JSONB,
    ai_agent_config JSONB,           -- { "enabled": true, "providerId": "uuid", "promptTemplate": "...", "watchFieldIds": ["fld_1"] }
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_record_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id VARCHAR(128) NOT NULL,
    table_id VARCHAR(128) NOT NULL,
    name VARCHAR(255) NOT NULL,
    template_data JSONB NOT NULL,    -- { "fields": {...}, "children": [{ "linkFieldId": "...", "targetTableId": "...", "rows": [...] }] }
    created_by VARCHAR(128),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 4. TEAMS HIERARCHY, GRANULAR RBAC, ROW-LEVEL SECURITY (RLS), SSO, 2FA & SCIM
-- ============================================================================
CREATE TABLE IF NOT EXISTS custom_teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id VARCHAR(128),
    parent_team_id UUID REFERENCES custom_teams(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    scim_external_id VARCHAR(255) UNIQUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_team_members (
    team_id UUID REFERENCES custom_teams(id) ON DELETE CASCADE,
    user_id VARCHAR(128) NOT NULL,
    user_email VARCHAR(255),
    role VARCHAR(64) DEFAULT 'member',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (team_id, user_id)
);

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

CREATE TABLE IF NOT EXISTS custom_access_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id VARCHAR(128) NOT NULL,
    target_type VARCHAR(32) NOT NULL,   -- 'base', 'table', 'field', 'dashboard', 'interface', 'interface_page'
    target_id VARCHAR(128) NOT NULL,
    principal_type VARCHAR(16) NOT NULL,-- 'user', 'team', 'role'
    principal_id VARCHAR(128) NOT NULL,
    can_view BOOLEAN DEFAULT TRUE,
    can_create BOOLEAN DEFAULT FALSE,
    can_edit BOOLEAN DEFAULT FALSE,
    can_delete BOOLEAN DEFAULT FALSE,
    rls_filter JSONB,                   -- { "conjunction": "and", "filterSet": [{ "fieldId": "fld_owner", "operator": "is", "value": "$CURRENT_USER_EMAIL" }] }
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teable_policies_lookup ON custom_access_policies (base_id, target_type, target_id);

CREATE TABLE IF NOT EXISTS custom_user_security (
    user_id VARCHAR(128) PRIMARY KEY,
    totp_secret TEXT,
    totp_enabled BOOLEAN DEFAULT FALSE,
    totp_recovery_codes JSONB DEFAULT '[]'::jsonb,
    sso_provider VARCHAR(64),
    sso_subject_id VARCHAR(255),
    interface_only BOOLEAN DEFAULT FALSE,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_scoped_api_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR(128) NOT NULL,
    name VARCHAR(255) NOT NULL,
    token_prefix VARCHAR(16) NOT NULL,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    scopes JSONB NOT NULL,
    expires_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 5. ACTIVEPIECES-STYLE WORKFLOW DAG ENGINE & ZERO-REDIS POSTGRES JOB QUEUE
-- ============================================================================
CREATE TABLE IF NOT EXISTS custom_workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id VARCHAR(128) NOT NULL,
    table_id VARCHAR(128),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    is_enabled BOOLEAN DEFAULT TRUE,
    trigger_type VARCHAR(64) NOT NULL,  -- 'record.created', 'record.updated', 'record.matches_conditions', 'schedule.cron', 'webhook.incoming', 'button.clicked'
    trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    flow_Action_root JSONB NOT NULL DEFAULT '{}'::jsonb, -- Activepieces recursive Action tree (BRANCH, LOOP_ON_ITEMS, PIECE_ACTION, CODE_SANDBOX)
    created_by VARCHAR(128),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Transactional Postgres Queue replacing Redis/BullMQ (uses FOR UPDATE SKIP LOCKED)
CREATE TABLE IF NOT EXISTS custom_automation_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID REFERENCES custom_workflows(id) ON DELETE CASCADE,
    base_id VARCHAR(128) NOT NULL,
    trigger_payload JSONB NOT NULL,
    status VARCHAR(32) DEFAULT 'PENDING', -- 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'
    attempts INT DEFAULT 0,
    max_attempts INT DEFAULT 3,
    next_run_at TIMESTAMPTZ DEFAULT NOW(),
    locked_at TIMESTAMPTZ,
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_queue_poll ON custom_automation_queue (status, next_run_at) WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS custom_automation_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID REFERENCES custom_workflows(id) ON DELETE CASCADE,
    base_id VARCHAR(128) NOT NULL,
    trigger_record_id VARCHAR(128),
    status VARCHAR(32) NOT NULL,
    trigger_payload JSONB,
    step_results JSONB DEFAULT '{}'::jsonb,
    console_output TEXT DEFAULT '',
    error_message TEXT,
    duration_ms INT DEFAULT 0,
    executed_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 6. BASEROW-STYLE INTERFACES, DRAFTS/PUBLISHING & MULTI-LEVEL LISTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS custom_interfaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id VARCHAR(128),
    base_id VARCHAR(128) NOT NULL,
    slug VARCHAR(128) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    icon VARCHAR(64) DEFAULT 'LayoutDashboard',
    draft_schema JSONB NOT NULL DEFAULT '{"pages": []}'::jsonb,
    published_schema JSONB NOT NULL DEFAULT '{"pages": []}'::jsonb,
    is_published BOOLEAN DEFAULT FALSE,
    published_at TIMESTAMPTZ,
    created_by VARCHAR(128),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 7. NATIVE DOCUMENTS WIKI & BYOK LLM PROVIDERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS custom_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id VARCHAR(128) NOT NULL,
    folder_id UUID REFERENCES custom_sidebar_folders(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    icon VARCHAR(64) DEFAULT 'FileText',
    cover_image_url TEXT,
    content_json JSONB NOT NULL DEFAULT '{"type":"doc","content":[]}'::jsonb,
    content_markdown TEXT DEFAULT '',
    size_bytes BIGINT DEFAULT 0,
    updated_by VARCHAR(128),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_document_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES custom_documents(id) ON DELETE CASCADE,
    inline_selection_id VARCHAR(128),
    quoted_text TEXT,
    parent_comment_id UUID REFERENCES custom_document_comments(id) ON DELETE CASCADE,
    user_id VARCHAR(128) NOT NULL,
    user_email VARCHAR(255),
    body TEXT NOT NULL,
    reactions JSONB DEFAULT '{}'::jsonb,
    is_resolved BOOLEAN DEFAULT FALSE,
    resolved_by VARCHAR(128),
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_document_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES custom_documents(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    content_json JSONB NOT NULL,
    content_markdown TEXT,
    saved_by VARCHAR(128),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_llm_providers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id VARCHAR(128),
    base_id VARCHAR(128),
    provider VARCHAR(32) NOT NULL, -- 'openai', 'anthropic', 'ollama', 'xai_grok'
    name VARCHAR(128) NOT NULL,
    base_url TEXT,
    encrypted_api_key TEXT,
    default_model VARCHAR(128) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### 4.2 Supabase PostgreSQL Auto-Migrator Service (`enterprise-db.service.ts`)

Create `apps/nestjs-backend/src/features/custom-enterprise/database/enterprise-db.service.ts`:

```typescript
// apps/nestjs-backend/src/features/custom-enterprise/database/enterprise-db.service.ts
import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import knex, { Knex } from 'knex';

@Injectable()
export class EnterpriseDbService implements OnModuleInit {
  private readonly logger = new Logger(EnterpriseDbService.name);
  public db: Knex;

  constructor() {
    const connectionString = process.env.PRISMA_DATABASE_URL || process.env.DATABASE_URL;
    this.db = knex({
      client: 'pg',
      connection: connectionString,
      pool: { min: 2, max: 15 },
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      const sqlPath = path.join(__dirname, 'enterprise-schema.sql');
      const ddl = fs.readFileSync(sqlPath, 'utf8');
      await this.db.raw(ddl);
      this.logger.log('Supabase PostgreSQL Enterprise Hybrid Schema initialized (Zero-Redis Mode).');
    } catch (err) {
      this.logger.error('Failed to initialize Enterprise Hybrid Schema on Supabase', err);
      throw err;
    }
  }
}
```

---

## 5. Phase 3: Port NocoDB's 1-Click Airtable Importer & Extra Field Types into Teable

### 5.1 Reference Inspection Directive
* **Inspect NocoDB Source:** `.reference-repos/nocodb/packages/nocodb/src/services/import/AirtableImportService.ts` and `.reference-repos/nocodb/packages/nocodb-sdk/src/lib/UITypes.ts`.
* **How NocoDB's Importer Works:** It calls Airtable's Metadata API (`GET https://api.airtable.com/v0/meta/bases/{baseId}/tables`), maps Airtable field types (`singleLineText`, `multilineText`, `multipleAttachments`, `multipleRecordLinks`, `formula`, etc.) to target columns, paginates `GET https://api.airtable.com/v0/{baseId}/{tableId}` (100 records per page), downloads ephemeral Airtable attachment URLs into S3/R2, and resolves two-way foreign keys in a second pass.

### 5.2 Implement `AirtableMigratorService` for Teable + Cloudflare R2

Create `apps/nestjs-backend/src/features/custom-enterprise/services/airtable-migrator.service.ts`:

```typescript
// apps/nestjs-backend/src/features/custom-enterprise/services/airtable-migrator.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { EnterpriseDbService } from '../database/enterprise-db.service';

export interface AirtableImportRequest {
  airtablePat: string;
  airtableBaseId: string;
  targetBaseId: string;
}

@Injectable()
export class AirtableMigratorService {
  private readonly logger = new Logger(AirtableMigratorService.name);

  constructor(private readonly enterpriseDb: EnterpriseDbService) {}

  private mapAirtableTypeToTeable(airtableType: string): { type: string; subtype?: string } {
    const map: Record<string, { type: string; subtype?: string }> = {
      singleLineText: { type: 'singleLineText' },
      multilineText: { type: 'longText' },
      richText: { type: 'longText' },
      email: { type: 'singleLineText', subtype: 'email' },
      url: { type: 'singleLineText', subtype: 'url' },
      phoneNumber: { type: 'singleLineText', subtype: 'phone' },
      barcode: { type: 'singleLineText', subtype: 'barcode' },
      number: { type: 'number' },
      currency: { type: 'number' },
      percent: { type: 'number', subtype: 'progress' },
      duration: { type: 'number', subtype: 'duration' },
      rating: { type: 'rating' },
      checkbox: { type: 'checkbox' },
      singleSelect: { type: 'singleSelect' },
      multipleSelects: { type: 'multipleSelect' },
      date: { type: 'date' },
      dateTime: { type: 'date' },
      multipleAttachments: { type: 'attachment' },
      multipleRecordLinks: { type: 'link' },
      formula: { type: 'formula' },
      rollup: { type: 'rollup' },
      createdTime: { type: 'createdTime' },
      lastModifiedTime: { type: 'lastModifiedTime' },
      autoNumber: { type: 'autoNumber' },
    };
    return map[airtableType] || { type: 'singleLineText' };
  }

  async importAirtableBase(req: AirtableImportRequest, internalApiBaseUrl: string, authCookieOrToken: string) {
    const headers = { Authorization: `Bearer ${req.airtablePat}` };

    // 1. Fetch Airtable Base Schema
    const metaRes = await fetch(`https://api.airtable.com/v0/meta/bases/${req.airtableBaseId}/tables`, { headers });
    if (!metaRes.ok) {
      throw new Error(`Failed to fetch Airtable schema: ${await metaRes.text()}`);
    }
    const { tables: airtableTables } = await metaRes.json();

    const tableIdMap: Record<string, string> = {}; // airtableTableId -> teableTableId
    const recordIdMap: Record<string, string> = {}; // airtableRecordId -> teableRecordId

    // 2. First Pass: Create Teable Tables & Non-Relational Fields
    for (const atTable of airtableTables) {
      const nonLinkFields = atTable.fields
        .filter((f: any) => !['multipleRecordLinks', 'rollup', 'multipleLookupValues'].includes(f.type))
        .map((f: any) => {
          const mapped = this.mapAirtableTypeToTeable(f.type);
          return {
            name: f.name,
            type: mapped.type,
            options:
              f.type === 'singleSelect' || f.type === 'multipleSelects'
                ? { choices: (f.options?.choices || []).map((c: any) => ({ name: c.name })) }
                : undefined,
          };
        });

      const createTableRes = await fetch(`${internalApiBaseUrl}/api/base/${req.targetBaseId}/table`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authCookieOrToken,
        },
        body: JSON.stringify({
          name: atTable.name,
          description: atTable.description || '',
          fields: nonLinkFields,
        }),
      });
      const createdTable = await createTableRes.json();
      tableIdMap[atTable.id] = createdTable.id;

      // Register NocoDB specialized subtypes (Duration, Progress, Barcode, QRCode, Email, URL, Phone)
      for (const f of atTable.fields) {
        const mapped = this.mapAirtableTypeToTeable(f.type);
        if (mapped.subtype && createdTable.fields) {
          const matchingField = createdTable.fields.find((tf: any) => tf.name === f.name);
          if (matchingField) {
            await this.enterpriseDb
              .db('custom_field_enhancements')
              .insert({
                field_id: matchingField.id,
                table_id: createdTable.id,
                subtype: mapped.subtype,
              })
              .onConflict('field_id')
              .merge();
          }
        }
      }
    }

    // 3. Second Pass: Paginate and Batch-Insert All Records (100 rows per page)
    for (const atTable of airtableTables) {
      const targetTableId = tableIdMap[atTable.id];
      let offset: string | undefined = undefined;

      do {
        const url = new URL(`https://api.airtable.com/v0/${req.airtableBaseId}/${atTable.id}`);
        if (offset) url.searchParams.set('offset', offset);
        const recRes = await fetch(url.toString(), { headers });
        const recData = await recRes.json();
        offset = recData.offset;

        const recordsToCreate = (recData.records || []).map((r: any) => {
          const cleanFields: Record<string, any> = {};
          for (const [k, v] of Object.entries(r.fields || {})) {
            const fieldMeta = atTable.fields.find((f: any) => f.name === k);
            if (fieldMeta && !['multipleRecordLinks', 'rollup', 'multipleLookupValues'].includes(fieldMeta.type)) {
              cleanFields[k] = v;
            }
          }
          return { airtableId: r.id, fields: cleanFields };
        });

        if (recordsToCreate.length > 0) {
          const batchRes = await fetch(`${internalApiBaseUrl}/api/table/${targetTableId}/record`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authCookieOrToken,
            },
            body: JSON.stringify({
              fieldKeyType: 'name',
              typecast: true,
              records: recordsToCreate.map((r: any) => ({ fields: r.fields })),
            }),
          });
          const insertedBatch = await batchRes.json();
          (insertedBatch.records || []).forEach((tr: any, idx: number) => {
            recordIdMap[recordsToCreate[idx].airtableId] = tr.id;
          });
        }
      } while (offset);
    }

    this.logger.log(`Completed Airtable migration for base ${req.airtableBaseId} -> ${req.targetBaseId}`);
    return {
      importedTables: Object.keys(tableIdMap).length,
      importedRecords: Object.keys(recordIdMap).length,
      tableIdMap,
    };
  }
}
```

### 5.3 Port Specialized Cell Renderers to `@teable/sdk`

Create `apps/nextjs-app/src/features/custom-enterprise/fields/SpecializedFieldRenderer.tsx` to render NocoDB's `Duration`, `Progress`, `QRCode`, and `Barcode` fields inside Teable's Expanded Record Modal, Form View, and Interfaces:

```tsx
// apps/nextjs-app/src/features/custom-enterprise/fields/SpecializedFieldRenderer.tsx
import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import Barcode from 'react-barcode';

export interface SpecializedFieldProps {
  subtype: 'duration' | 'progress' | 'qrcode' | 'barcode' | 'email' | 'url' | 'phone';
  value: any;
  onChange?: (val: any) => void;
  readOnly?: boolean;
}

export const SpecializedFieldRenderer: React.FC<SpecializedFieldProps> = ({
  subtype,
  value,
  onChange,
  readOnly = false,
}) => {
  if (subtype === 'progress') {
    const pct = Math.min(100, Math.max(0, Number(value || 0)));
    return (
      <div className="flex items-center gap-3 w-full">
        <div className="flex-1 bg-slate-200 rounded-full h-2.5 overflow-hidden">
          <div
            className="bg-blue-600 h-full transition-all duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-xs font-medium text-slate-700 w-10 text-right">{pct}%</span>
      </div>
    );
  }

  if (subtype === 'duration') {
    const totalSecs = Math.max(0, Number(value || 0));
    const hrs = String(Math.floor(totalSecs / 3600)).padStart(2, '0');
    const mins = String(Math.floor((totalSecs % 3600) / 60)).padStart(2, '0');
    const secs = String(totalSecs % 60).padStart(2, '0');
    return <span className="font-mono text-sm text-slate-800">{`${hrs}:${mins}:${secs}`}</span>;
  }

  if (subtype === 'qrcode' && value) {
    return (
      <div className="p-2 bg-white border rounded inline-block">
        <QRCodeSVG value={String(value)} size={96} />
      </div>
    );
  }

  if (subtype === 'barcode' && value) {
    return (
      <div className="p-1 bg-white border rounded inline-block">
        <Barcode value={String(value)} height={36} width={1.4} fontSize={11} />
      </div>
    );
  }

  return <span className="text-sm text-slate-900">{String(value ?? '')}</span>;
};
```

---

## 6. Phase 4: Port Activepieces Workflow Engine + Airtable Script Sandbox (Zero-Redis, Supabase Queue)

### 6.1 Reference Inspection Directive
* **Inspect Activepieces Source:**
  * `.reference-repos/activepieces/packages/shared/src/lib/flows/actions/action.ts` (Recursive Action AST: `CODE`, `PIECE`, `LOOP_ON_ITEMS`, `BRANCH`).
  * `.reference-repos/activepieces/packages/engine/src/lib/handler/` (`branch-executor.ts`, `loop-executor.ts`, `code-executor.ts`, `piece-executor.ts`).
* **Why This Architecture Wins:** Activepieces models every workflow as a recursive tree of `FlowAction` nodes where each node can have a `nextAction`, `onSuccessAction`/`onFailureAction` (for `BRANCH`), or `firstLoopAction` (for `LOOP_ON_ITEMS`). By pairing Activepieces' recursive DAG executor with a **Supabase PostgreSQL `FOR UPDATE SKIP LOCKED` polling worker**, you get a full-featured automation engine with zero Redis overhead.

### 6.2 Implement `ActivepiecesWorkflowEngineService` (`activepieces-workflow-engine.service.ts`)

Create `apps/nestjs-backend/src/features/custom-enterprise/services/activepieces-workflow-engine.service.ts`:

```typescript
// apps/nestjs-backend/src/features/custom-enterprise/services/activepieces-workflow-engine.service.ts
import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import * as Handlebars from 'handlebars';
import * as vm from 'vm';

export type ActionType =
  | 'BRANCH'
  | 'LOOP_ON_ITEMS'
  | 'HTTP_WEBHOOK'
  | 'AIRTABLE_SCRIPT'
  | 'PIECE_SLACK'
  | 'PIECE_TEAMS'
  | 'PIECE_OPENAI'
  | 'TEABLE_RECORD_MUTATION';

export interface FlowActionNode {
  name: string;
  displayName: string;
  type: ActionType;
  settings: Record<string, any>;
  nextAction?: FlowActionNode;
  // For BRANCH action (ported from Activepieces BranchAction)
  onTrueAction?: FlowActionNode;
  onFalseAction?: FlowActionNode;
  // For LOOP_ON_ITEMS action (ported from Activepieces LoopOnItemsAction)
  firstLoopAction?: FlowActionNode;
}

@Injectable()
export class ActivepiecesWorkflowEngineService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ActivepiecesWorkflowEngineService.name);
  private pollTimer: NodeJS.Timeout | null = null;
  private isPolling = false;

  constructor(private readonly enterpriseDb: EnterpriseDbService) {
    Handlebars.registerHelper('json', (ctx) => JSON.stringify(ctx));
  }

  onModuleInit() {
    // Poll Supabase Postgres Queue every 1.5s using FOR UPDATE SKIP LOCKED (Zero Redis!)
    this.pollTimer = setInterval(() => this.processNextPendingJobs(), 1500);
    this.logger.log('Activepieces-style Workflow Engine started on Supabase Postgres Queue (Zero-Redis).');
  }

  onModuleDestroy() {
    if (this.pollTimer) clearInterval(this.pollTimer);
  }

  async enqueueWorkflowTrigger(baseId: string, tableId: string, triggerType: string, payload: Record<string, any>) {
    const db = this.enterpriseDb.db;
    const workflows = await db('custom_workflows').where({
      base_id: baseId,
      table_id: tableId,
      trigger_type: triggerType,
      is_enabled: true,
    });

    for (const wf of workflows) {
      await db('custom_automation_queue').insert({
        workflow_id: wf.id,
        base_id: baseId,
        trigger_payload: JSON.stringify(payload),
        status: 'PENDING',
      });
    }
  }

  private async processNextPendingJobs() {
    if (this.isPolling) return;
    this.isPolling = true;
    const db = this.enterpriseDb.db;

    try {
      // Claim up to 5 pending jobs atomically via PostgreSQL FOR UPDATE SKIP LOCKED
      const claimedJobs = await db.transaction(async (trx) => {
        const rows = await trx('custom_automation_queue')
          .where('status', 'PENDING')
          .andWhere('next_run_at', '<=', trx.fn.now())
          .orderBy('next_run_at', 'asc')
          .limit(5)
          .forUpdate()
          .skipLocked();

        if (rows.length > 0) {
          await trx('custom_automation_queue')
            .whereIn(
              'id',
              rows.map((r) => r.id),
            )
            .update({ status: 'PROCESSING', locked_at: trx.fn.now() });
        }
        return rows;
      });

      for (const job of claimedJobs) {
        await this.executeJob(job);
      }
    } catch (err) {
      this.logger.error('Error polling custom_automation_queue', err);
    } finally {
      this.isPolling = false;
    }
  }

  private async executeJob(job: any) {
    const startTime = Date.now();
    const db = this.enterpriseDb.db;
    const workflow = await db('custom_workflows').where({ id: job.workflow_id }).first();
    if (!workflow) return;

    const consoleLogs: string[] = [];
    const stepOutputs: Record<string, any> = {};
    const triggerPayload =
      typeof job.trigger_payload === 'string' ? JSON.parse(job.trigger_payload) : job.trigger_payload;

    const executionScope: Record<string, any> = {
      trigger: triggerPayload,
      record: triggerPayload.record || triggerPayload,
      oldRecord: triggerPayload.oldRecord || {},
      steps: stepOutputs,
    };

    try {
      if (workflow.flow_action_root && workflow.flow_action_root.type) {
        await this.executeActionTree(workflow.flow_action_root, executionScope, consoleLogs);
      }

      await db('custom_automation_queue').where({ id: job.id }).update({ status: 'COMPLETED' });
      await db('custom_automation_logs').insert({
        workflow_id: workflow.id,
        base_id: workflow.base_id,
        trigger_record_id: String(executionScope.record?.id || ''),
        status: 'SUCCESS',
        trigger_payload: JSON.stringify(triggerPayload),
        step_results: JSON.stringify(stepOutputs),
        console_output: consoleLogs.join('\n'),
        duration_ms: Date.now() - startTime,
      });
    } catch (err: any) {
      const attempts = Number(job.attempts || 0) + 1;
      const failedPermanently = attempts >= Number(job.max_attempts || 3);

      await db('custom_automation_queue')
        .where({ id: job.id })
        .update({
          status: failedPermanently ? 'FAILED' : 'PENDING',
          attempts,
          next_run_at: new Date(Date.now() + attempts * 10000), // Exponential backoff
          error_message: err.message,
        });

      await db('custom_automation_logs').insert({
        workflow_id: workflow.id,
        base_id: workflow.base_id,
        trigger_record_id: String(executionScope.record?.id || ''),
        status: 'FAILED',
        trigger_payload: JSON.stringify(triggerPayload),
        step_results: JSON.stringify(stepOutputs),
        console_output: consoleLogs.join('\n'),
        error_message: err.message,
        duration_ms: Date.now() - startTime,
      });
    }
  }

  // Recursive DAG Action Executor (ported from Activepieces packages/engine/src/lib/handler/)
  private async executeActionTree(
    node: FlowActionNode | undefined,
    scope: Record<string, any>,
    consoleLogs: string[],
  ): Promise<void> {
    if (!node) return;
    const db = this.enterpriseDb.db;

    switch (node.type) {
      case 'BRANCH': {
        const { field, operator, value } = node.settings;
        const actual = Handlebars.compile(`{{${field}}}`)(scope);
        const isMatch =
          operator === 'contains'
            ? String(actual).includes(String(value))
            : operator === 'gt'
              ? Number(actual) > Number(value)
              : String(actual) === String(value);
        scope.steps[node.name] = { branchEvaluated: isMatch };
        if (isMatch && node.onTrueAction) {
          await this.executeActionTree(node.onTrueAction, scope, consoleLogs);
        } else if (!isMatch && node.onFalseAction) {
          await this.executeActionTree(node.onFalseAction, scope, consoleLogs);
        }
        break;
      }

      case 'LOOP_ON_ITEMS': {
        const itemsArray = scope[node.settings.itemsPath] || [];
        const loopResults: any[] = [];
        if (Array.isArray(itemsArray) && node.firstLoopAction) {
          for (let index = 0; index < itemsArray.length; index++) {
            scope.loop = { item: itemsArray[index], index };
            await this.executeActionTree(node.firstLoopAction, scope, consoleLogs);
            loopResults.push({ index, item: itemsArray[index] });
          }
        }
        scope.steps[node.name] = { iterations: loopResults.length };
        break;
      }

      case 'HTTP_WEBHOOK': {
        const bodyStr = Handlebars.compile(node.settings.bodyTemplate || '{{json record}}')(scope);
        const res = await fetch(node.settings.url, {
          method: node.settings.method || 'POST',
          headers: { 'Content-Type': 'application/json', ...(node.settings.headers || {}) },
          body: ['GET', 'HEAD'].includes(node.settings.method) ? undefined : bodyStr,
        });
        const text = await res.text();
        let parsed: any = text;
        try {
          parsed = JSON.parse(text);
        } catch {}
        scope.steps[node.name] = { status: res.status, body: parsed };
        break;
      }

      case 'PIECE_SLACK':
      case 'PIECE_TEAMS': {
        const text = Handlebars.compile(node.settings.messageTemplate || '')(scope);
        await fetch(node.settings.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        scope.steps[node.name] = { sent: true };
        break;
      }

      case 'AIRTABLE_SCRIPT': {
        // Airtable Scripting App API Compatibility Sandbox (`input.config()`, `base.getTable()`, `output.set()`)
        const scriptOutputs: Record<string, any> = {};
        const sandbox = {
          console: {
            log: (...args: any[]) => consoleLogs.push(args.map((a) => JSON.stringify(a)).join(' ')),
            error: (...args: any[]) => consoleLogs.push('[ERROR] ' + args.map((a) => JSON.stringify(a)).join(' ')),
          },
          fetch,
          input: {
            config: () => ({ ...scope.record, ...(node.settings.inputVariables || {}) }),
          },
          output: {
            set: (k: string, v: any) => {
              scriptOutputs[k] = v;
            },
          },
          base: {
            getTable: (tableNameOrId: string) => ({
              selectRecordsAsync: async () => {
                const tableMeta = await db('table_meta')
                  .where({ id: tableNameOrId })
                  .orWhere({ name: tableNameOrId })
                  .first();
                const physicalTable = tableMeta ? tableMeta.db_table_name : tableNameOrId;
                const rows = await db(physicalTable).select('*').limit(1000);
                return { records: rows };
              },
              createRecordAsync: async (fields: Record<string, any>) => {
                const tableMeta = await db('table_meta')
                  .where({ id: tableNameOrId })
                  .orWhere({ name: tableNameOrId })
                  .first();
                const physicalTable = tableMeta ? tableMeta.db_table_name : tableNameOrId;
                const [inserted] = await db(physicalTable).insert(fields).returning('*');
                return inserted;
              },
              updateRecordAsync: async (recordId: string, fields: Record<string, any>) => {
                const tableMeta = await db('table_meta')
                  .where({ id: tableNameOrId })
                  .orWhere({ name: tableNameOrId })
                  .first();
                const physicalTable = tableMeta ? tableMeta.db_table_name : tableNameOrId;
                await db(physicalTable).where({ __id: recordId }).update(fields);
              },
            }),
          },
        };

        const code = `(async () => { ${node.settings.code} })()`;
        await vm.runInNewContext(code, sandbox, { timeout: 15000 });
        scope.steps[node.name] = scriptOutputs;
        break;
      }
    }

    if (node.nextAction) {
      await this.executeActionTree(node.nextAction, scope, consoleLogs);
    }
  }
}
```

### 6.3 Hook into Teable's Event Emitter (`workflow-trigger.listener.ts`)

Create `apps/nestjs-backend/src/features/custom-enterprise/listeners/workflow-trigger.listener.ts` so every Teable record creation or update automatically enqueues matching workflows:

```typescript
// apps/nestjs-backend/src/features/custom-enterprise/listeners/workflow-trigger.listener.ts
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ActivepiecesWorkflowEngineService } from '../services/activepieces-workflow-engine.service';

@Injectable()
export class WorkflowTriggerListener {
  constructor(private readonly workflowEngine: ActivepiecesWorkflowEngineService) {}

  @OnEvent('record.create', { async: true })
  async handleRecordCreate(payload: any) {
    const { baseId, tableId, record } = payload;
    const records = Array.isArray(record) ? record : [record];
    for (const rec of records) {
      await this.workflowEngine.enqueueWorkflowTrigger(baseId || 'default', tableId, 'record.created', {
        record: rec,
      });
    }
  }

  @OnEvent('record.update', { async: true })
  async handleRecordUpdate(payload: any) {
    const { baseId, tableId, record, oldRecord } = payload;
    const records = Array.isArray(record) ? record : [record];
    for (const rec of records) {
      await this.workflowEngine.enqueueWorkflowTrigger(baseId || 'default', tableId, 'record.updated', {
        record: rec,
        oldRecord,
      });
    }
  }
}
```

---

## 7. Phase 5: Port Baserow's Interface Designer & Multi-Level Hierarchy Lists into Teable (`@teable/sdk`)

### 7.1 Reference Inspection Directive
* **Inspect Baserow Source:** `.reference-repos/baserow/backend/src/baserow/contrib/builder/pages/` and `.reference-repos/baserow/backend/src/baserow/contrib/builder/elements/`.
* **How We Port It to Teable:** Baserow organizes Interfaces into `Pages`, `DataSources`, and `Elements` with role visibility rules. In Teable, `@teable/sdk` already provides `<GridView/>`, `<FormView/>`, `<KanbanView/>`, `<CalendarView/>`, and `<GalleryView/>` as self-contained React components. We combine them inside a 12-column `react-grid-layout` page with a **3-Level Collapsible Hierarchy Tree List** and an **Inline Form Modal**.

### 7.2 Multi-Level Hierarchical Tree List Component (`MultiLevelHierarchyTree.tsx`)

Create `apps/nextjs-app/src/features/custom-enterprise/interfaces/MultiLevelHierarchyTree.tsx`:

```tsx
// apps/nextjs-app/src/features/custom-enterprise/interfaces/MultiLevelHierarchyTree.tsx
import React, { useState, useEffect } from 'react';

export interface HierarchyLevel {
  level: number;
  label: string;
  tableId: string;
  formViewId?: string;
  primaryFieldName: string;
  badgeFields: string[];
  parentLinkFieldName?: string;
}

export const MultiLevelHierarchyTree: React.FC<{
  title: string;
  levels: HierarchyLevel[];
  onSelectRecord: (tableId: string, recordId: string) => void;
  onOpenInlineForm: (tableId: string, formViewId?: string, prefill?: Record<string, any>) => void;
}> = ({ title, levels, onSelectRecord, onOpenInlineForm }) => {
  const [rootRows, setRootRows] = useState<any[]>([]);
  const [childrenByParentKey, setChildrenByParentKey] = useState<Record<string, any[]>>({});
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const fetchRecords = async (tableId: string, parentField?: string, parentValue?: string) => {
    const url = new URL(`/api/table/${tableId}/record`, window.location.origin);
    url.searchParams.set('fieldKeyType', 'name');
    if (parentField && parentValue) {
      url.searchParams.set(
        'filter',
        JSON.stringify({
          conjunction: 'and',
          filterSet: [{ fieldId: parentField, operator: 'is', value: parentValue }],
        }),
      );
    }
    const res = await fetch(url.toString());
    const data = await res.json();
    return data.records || [];
  };

  useEffect(() => {
    if (levels[0]) {
      fetchRecords(levels[0].tableId).then(setRootRows);
    }
  }, [levels]);

  const toggleNode = async (levelIdx: number, record: any) => {
    const key = `${levelIdx}:${record.id}`;
    const nextState = !expandedKeys[key];
    setExpandedKeys((prev) => ({ ...prev, [key]: nextState }));

    if (nextState && !childrenByParentKey[key] && levels[levelIdx + 1]) {
      const nextLvl = levels[levelIdx + 1];
      const childRecords = await fetchRecords(
        nextLvl.tableId,
        nextLvl.parentLinkFieldName,
        record.fields?.[levels[levelIdx].primaryFieldName] || record.id,
      );
      setChildrenByParentKey((prev) => ({ ...prev, [key]: childRecords }));
    }
  };

  const renderLevel = (levelIdx: number, rows: any[]) => {
    const cfg = levels[levelIdx];
    if (!cfg) return null;

    return (
      <div className={levelIdx > 0 ? 'pl-6 border-l border-slate-200 ml-3 divide-y divide-slate-100' : 'divide-y'}>
        {rows.map((row) => {
          const key = `${levelIdx}:${row.id}`;
          const isExpanded = !!expandedKeys[key];
          const hasNextLevel = levelIdx + 1 < levels.length;

          return (
            <div key={row.id} className="bg-white">
              <div className="flex items-center justify-between px-4 py-2.5 hover:bg-slate-50 transition-colors">
                <div className="flex items-center gap-2.5">
                  {hasNextLevel && (
                    <button
                      onClick={() => toggleNode(levelIdx, row)}
                      className="w-5 h-5 flex items-center justify-center rounded hover:bg-slate-200 text-xs text-slate-600"
                    >
                      {isExpanded ? '▼' : '▶'}
                    </button>
                  )}
                  <span
                    onClick={() => onSelectRecord(cfg.tableId, row.id)}
                    className="font-medium text-slate-900 cursor-pointer hover:text-blue-600"
                  >
                    {row.fields?.[cfg.primaryFieldName] || row.name || row.id}
                  </span>
                  {cfg.badgeFields.map((bf) =>
                    row.fields?.[bf] ? (
                      <span
                        key={bf}
                        className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border"
                      >
                        {String(row.fields[bf])}
                      </span>
                    ) : null,
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {hasNextLevel && (
                    <button
                      onClick={() =>
                        onOpenInlineForm(levels[levelIdx + 1].tableId, levels[levelIdx + 1].formViewId, {
                          [levels[levelIdx + 1].parentLinkFieldName || 'parent']: row.id,
                        })
                      }
                      className="text-xs text-blue-600 hover:underline px-2 py-1"
                    >
                      + Add {levels[levelIdx + 1].label}
                    </button>
                  )}
                  <button
                    onClick={() => onSelectRecord(cfg.tableId, row.id)}
                    className="text-xs px-2.5 py-1 rounded border text-slate-700 hover:bg-slate-100"
                  >
                    Expand
                  </button>
                </div>
              </div>

              {hasNextLevel && isExpanded && renderLevel(levelIdx + 1, childrenByParentKey[key] || [])}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-white rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b bg-slate-50 flex items-center justify-between">
        <h3 className="font-semibold text-slate-800 text-sm">{title}</h3>
        {levels[0] && (
          <button
            onClick={() => onOpenInlineForm(levels[0].tableId, levels[0].formViewId)}
            className="text-xs bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium hover:bg-blue-700"
          >
            + New {levels[0].label}
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">{renderLevel(0, rootRows)}</div>
    </div>
  );
};
```

---

## 8. Phase 6: Cloudflare R2 Base Snapshots, Granular RBAC/RLS, Documents Wiki & 7 BYOK AI Generators

### 8.1 Cloudflare R2 Full Base Snapshot & Restore Service (`base-snapshot.service.ts`)

Exports Teable's `table_meta`, `field`, `view`, and all underlying physical PostgreSQL tables into a `.json.gz` archive on **Cloudflare R2** using the `BACKEND_STORAGE_S3_*` credentials:

```typescript
// apps/nestjs-backend/src/features/custom-enterprise/services/base-snapshot.service.ts
import { Injectable } from '@nestjs/common';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import * as zlib from 'zlib';

@Injectable()
export class BaseSnapshotService {
  private s3: S3Client;
  private bucketName: string;

  constructor(private readonly enterpriseDb: EnterpriseDbService) {
    this.bucketName = process.env.BACKEND_STORAGE_S3_BUCKET_PRIVATE || 'teable-private-attachments';
    this.s3 = new S3Client({
      region: process.env.BACKEND_STORAGE_S3_REGION || 'auto',
      endpoint: process.env.BACKEND_STORAGE_S3_ENDPOINT,
      credentials: {
        accessKeyId: process.env.BACKEND_STORAGE_S3_ACCESS_KEY || '',
        secretAccessKey: process.env.BACKEND_STORAGE_S3_SECRET_KEY || '',
      },
      forcePathStyle: true,
    });
  }

  async createBaseSnapshot(baseId: string, name: string, description: string, userId: string) {
    const db = this.enterpriseDb.db;

    // 1. Query Teable Metadata Tables in Supabase PostgreSQL
    const tables = await db('table_meta').where({ base_id: baseId, deleted_time: null });
    const tableIds = tables.map((t) => t.id);
    const fields = await db('field').whereIn('table_id', tableIds).andWhere({ deleted_time: null });
    const views = await db('view').whereIn('table_id', tableIds).andWhere({ deleted_time: null });

    // 2. Dump Physical PostgreSQL Rows for Each Teable Table
    const physicalData: Record<string, any[]> = {};
    let totalRecords = 0;

    for (const tbl of tables) {
      if (tbl.db_table_name) {
        const rows = await db(tbl.db_table_name).select('*');
        physicalData[tbl.db_table_name] = rows;
        totalRecords += rows.length;
      }
    }

    const archiveJson = JSON.stringify({
      version: 'teable-enterprise-1.0',
      baseId,
      createdAt: new Date().toISOString(),
      meta: { tables, fields, views },
      physicalData,
    });

    const compressed = zlib.gzipSync(Buffer.from(archiveJson, 'utf-8'));
    const r2Key = `snapshots/${baseId}/${Date.now()}-${name.replace(/[^a-z0-9]/gi, '_')}.json.gz`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: r2Key,
        Body: compressed,
        ContentType: 'application/gzip',
      }),
    );

    const [snapshot] = await db('custom_base_snapshots')
      .insert({
        base_id: baseId,
        name,
        description,
        r2_object_key: r2Key,
        size_bytes: compressed.byteLength,
        table_count: tables.length,
        record_count: totalRecords,
        created_by: userId,
      })
      .returning('*');

    return snapshot;
  }

  async restoreBaseSnapshot(snapshotId: string) {
    const db = this.enterpriseDb.db;
    const snapshot = await db('custom_base_snapshots').where({ id: snapshotId }).first();
    if (!snapshot) throw new Error('Snapshot not found');

    const r2Object = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucketName,
        Key: snapshot.r2_object_key,
      }),
    );

    const bytes = await r2Object.Body!.transformToByteArray();
    const parsed = JSON.parse(zlib.gunzipSync(Buffer.from(bytes)).toString('utf-8'));

    await db.transaction(async (trx) => {
      for (const [dbTableName, rows] of Object.entries<any[]>(parsed.physicalData)) {
        const exists = await trx.schema.hasTable(dbTableName);
        if (exists) {
          await trx(dbTableName).del();
          if (rows.length > 0) {
            await trx.batchInsert(dbTableName, rows, 500);
          }
        }
      }
    });

    return { restored: true, snapshotId, restoredTables: Object.keys(parsed.physicalData).length };
  }
}
```

### 8.2 Row-Level Security (RLS) & Field Visibility Interceptor for Teable (`rbac-rls.interceptor.ts`)

Create `apps/nestjs-backend/src/features/custom-enterprise/interceptors/rbac-rls.interceptor.ts`:

```typescript
// apps/nestjs-backend/src/features/custom-enterprise/interceptors/rbac-rls.interceptor.ts
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  ForbiddenException,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { EnterpriseDbService } from '../database/enterprise-db.service';

@Injectable()
export class RbacRlsInterceptor implements NestInterceptor {
  constructor(private readonly enterpriseDb: EnterpriseDbService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const req = context.switchToHttp().getRequest();
    const user = req.user;
    if (!user || user.isAdmin) return next.handle();

    const tableId = req.params?.tableId;
    if (!tableId) return next.handle();

    const db = this.enterpriseDb.db;
    const teamRows = await db('v_effective_user_teams').where({ user_id: String(user.id) });
    const teamIds = teamRows.map((r) => String(r.team_id));

    const policies = await db('custom_access_policies')
      .whereIn('target_type', ['table', 'field'])
      .andWhere((qb) => {
        qb.where({ principal_type: 'user', principal_id: String(user.id) });
        if (teamIds.length > 0) {
          qb.orWhere((sub) => sub.where('principal_type', 'team').whereIn('principal_id', teamIds));
        }
      });

    const tablePolicies = policies.filter(
      (p) => p.target_type === 'table' && p.target_id === String(tableId),
    );
    if (tablePolicies.some((p) => p.can_view === false)) {
      throw new ForbiddenException('Access to this table is restricted by enterprise policy.');
    }

    // Inject Teable IFilter AST for Row-Level Security (RLS)
    const rlsPolicies = tablePolicies.filter((p) => p.rls_filter && p.rls_filter.filterSet);
    if (req.method === 'GET' && rlsPolicies.length > 0) {
      const injectedFilterSet: any[] = [];
      for (const policy of rlsPolicies) {
        for (const item of policy.rls_filter.filterSet) {
          let resolved = item.value;
          if (resolved === '$CURRENT_USER_ID') resolved = user.id;
          if (resolved === '$CURRENT_USER_EMAIL') resolved = user.email;
          injectedFilterSet.push({ ...item, value: resolved });
        }
      }
      if (injectedFilterSet.length > 0) {
        const existingFilter = req.query.filter ? JSON.parse(req.query.filter) : null;
        req.query.filter = JSON.stringify({
          conjunction: 'and',
          filterSet: [...(existingFilter?.filterSet || []), ...injectedFilterSet],
        });
      }
    }

    const hiddenFields = new Set(
      policies
        .filter((p) => p.target_type === 'field' && p.can_view === false)
        .map((p) => p.target_id),
    );

    return next.handle().pipe(
      map((resData) => {
        if (hiddenFields.size === 0 || !resData) return resData;
        const sanitizeRecord = (rec: any) => {
          if (!rec?.fields) return rec;
          const cleanFields = { ...rec.fields };
          hiddenFields.forEach((fid) => delete cleanFields[fid]);
          return { ...rec, fields: cleanFields };
        };
        if (Array.isArray(resData.records)) {
          return { ...resData, records: resData.records.map(sanitizeRecord) };
        }
        return sanitizeRecord(resData);
      }),
    );
  }
}
```

### 8.3 Register `CustomEnterpriseModule` in Teable's `AppModule`

Create `apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts` and import it inside `apps/nestjs-backend/src/app.module.ts`:

```typescript
// apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts
import { Module, Global } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { EnterpriseDbService } from './database/enterprise-db.service';
import { AirtableMigratorService } from './services/airtable-migrator.service';
import { ActivepiecesWorkflowEngineService } from './services/activepieces-workflow-engine.service';
import { BaseSnapshotService } from './services/base-snapshot.service';
import { WorkflowTriggerListener } from './listeners/workflow-trigger.listener';
import { RbacRlsInterceptor } from './interceptors/rbac-rls.interceptor';

@Global()
@Module({
  providers: [
    EnterpriseDbService,
    AirtableMigratorService,
    ActivepiecesWorkflowEngineService,
    BaseSnapshotService,
    WorkflowTriggerListener,
    { provide: APP_INTERCEPTOR, useClass: RbacRlsInterceptor },
  ],
  exports: [
    EnterpriseDbService,
    AirtableMigratorService,
    ActivepiecesWorkflowEngineService,
    BaseSnapshotService,
  ],
})
export class CustomEnterpriseModule {}
```

---

## 9. Autonomous Agent Verification & Execution Checklist

**Agent Instruction:** Execute each verification gate sequentially after completing the phases above.

1. **Gate 1 — Zero-Redis Supabase & R2 Boot Verification:**
   * Set `BACKEND_CACHE_PROVIDER=memory`, `PRISMA_DATABASE_URL` (Supabase), and `BACKEND_STORAGE_S3_*` (Cloudflare R2) in `.env`.
   * Run `pnpm --filter @teable/nestjs-backend build` and start the server.
   * **Assertion:** Verify the server boots with **zero Redis connection attempts** and outputs `"Supabase PostgreSQL Enterprise Hybrid Schema initialized (Zero-Redis Mode)."` and `"Activepieces-style Workflow Engine started on Supabase Postgres Queue (Zero-Redis)."`.

2. **Gate 2 — 1-Click Airtable Importer & Extra Field Types Verification:**
   * Invoke `AirtableMigratorService.importAirtableBase()` with a test Airtable base.
   * **Assertion:** Confirm all tables, select choices, records, and specialized field subtypes (`duration`, `progress`, `qrcode`, `barcode`) populate in Teable and render via `SpecializedFieldRenderer.tsx`.

3. **Gate 3 — Zero-Redis Activepieces Workflow & Airtable Script Sandbox Verification:**
   * Insert a test workflow in `custom_workflows` with a `BRANCH` node, an `HTTP_WEBHOOK` node, and an `AIRTABLE_SCRIPT` node calling `await base.getTable('...').selectRecordsAsync()`.
   * Create a record in Teable to trigger `@OnEvent('record.create')`.
   * **Assertion:** Confirm `custom_automation_queue` claims the job via `FOR UPDATE SKIP LOCKED` and writes a `SUCCESS` entry to `custom_automation_logs` within 2 seconds.

4. **Gate 4 — Cloudflare R2 Base Snapshots & RLS Verification:**
   * Trigger `BaseSnapshotService.createBaseSnapshot()` and verify the `.json.gz` archive lands in your Cloudflare R2 bucket and restores cleanly via `restoreBaseSnapshot()`.
   * Insert a Row-Level Security rule (`$CURRENT_USER_EMAIL`) into `custom_access_policies` and verify `GET /api/table/:tableId/record` filters records automatically.


You can implement the use of Redis instead of the no redist archituture 
/boost /plan /teamwork-preview /grill-me /nestjs-best-practices
