/**
 * Embedded enterprise PostgreSQL schema string constant.
 * Ensures the schema is available in bundled environments (e.g., Rspack/Webpack dist)
 * even when raw .sql asset files are not bundled directly into the distribution output.
 */
export const ENTERPRISE_SCHEMA_SQL = `
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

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
    entity_mappings JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teable_folders_base ON custom_sidebar_folders (base_id, item_order);
CREATE INDEX IF NOT EXISTS idx_sidebar_folders_parent ON custom_sidebar_folders (parent_folder_id);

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
    operation VARCHAR(16) NOT NULL,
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
    subtype VARCHAR(64),
    dynamic_link_filter JSONB,
    conditional_button_rules JSONB,
    ai_agent_config JSONB,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_field_enhancements_table ON custom_field_enhancements (table_id);

CREATE TABLE IF NOT EXISTS custom_record_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id VARCHAR(128) NOT NULL,
    table_id VARCHAR(128) NOT NULL,
    name VARCHAR(255) NOT NULL,
    template_data JSONB NOT NULL,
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
CREATE INDEX IF NOT EXISTS idx_teams_parent ON custom_teams (parent_team_id);
CREATE INDEX IF NOT EXISTS idx_teams_space ON custom_teams (space_id);

CREATE TABLE IF NOT EXISTS custom_team_members (
    team_id UUID REFERENCES custom_teams(id) ON DELETE CASCADE,
    user_id VARCHAR(128) NOT NULL,
    user_email VARCHAR(255),
    role VARCHAR(64) DEFAULT 'member',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (team_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_team_members_user ON custom_team_members (user_id);

CREATE TABLE IF NOT EXISTS custom_team_hierarchies (
    ancestor_team_id UUID NOT NULL REFERENCES custom_teams(id) ON DELETE CASCADE,
    descendant_team_id UUID NOT NULL REFERENCES custom_teams(id) ON DELETE CASCADE,
    depth INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (ancestor_team_id, descendant_team_id)
);
CREATE INDEX IF NOT EXISTS idx_team_hierarchies_descendant ON custom_team_hierarchies (descendant_team_id);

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
    target_type VARCHAR(32) NOT NULL,
    target_id VARCHAR(128) NOT NULL,
    principal_type VARCHAR(16) NOT NULL,
    principal_id VARCHAR(128) NOT NULL,
    can_view BOOLEAN DEFAULT TRUE,
    can_create BOOLEAN DEFAULT FALSE,
    can_edit BOOLEAN DEFAULT FALSE,
    can_delete BOOLEAN DEFAULT FALSE,
    rls_filter JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teable_policies_lookup ON custom_access_policies (base_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_policies_principal ON custom_access_policies (base_id, principal_type, principal_id);

CREATE TABLE IF NOT EXISTS custom_table_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id VARCHAR(128) NOT NULL,
    table_id VARCHAR(128) NOT NULL,
    principal_type VARCHAR(16) NOT NULL,
    principal_id VARCHAR(128) NOT NULL,
    can_read BOOLEAN DEFAULT TRUE,
    can_create BOOLEAN DEFAULT FALSE,
    can_update BOOLEAN DEFAULT FALSE,
    can_delete BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_field_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id VARCHAR(128) NOT NULL,
    table_id VARCHAR(128) NOT NULL,
    field_id VARCHAR(128) NOT NULL,
    principal_type VARCHAR(16) NOT NULL,
    principal_id VARCHAR(128) NOT NULL,
    can_read BOOLEAN DEFAULT TRUE,
    can_write BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id VARCHAR(128),
    base_id VARCHAR(128),
    user_id VARCHAR(128),
    user_email VARCHAR(255),
    action VARCHAR(64) NOT NULL,
    target_type VARCHAR(32),
    target_id VARCHAR(128),
    details JSONB DEFAULT '{}'::jsonb,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_base ON custom_audit_logs (base_id, created_at DESC);

CREATE TABLE IF NOT EXISTS custom_webhook_destinations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id VARCHAR(128) NOT NULL,
    name VARCHAR(255) NOT NULL,
    url TEXT NOT NULL,
    secret VARCHAR(255),
    events JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_rate_limits (
    key VARCHAR(255) PRIMARY KEY,
    points INT NOT NULL DEFAULT 0,
    expire_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_login_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    identifier VARCHAR(255) NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    successful BOOLEAN DEFAULT FALSE,
    attempted_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON custom_login_attempts (ip_address, attempted_at DESC);

CREATE TABLE IF NOT EXISTS custom_ip_blocks (
    ip_address VARCHAR(45) PRIMARY KEY,
    reason TEXT,
    blocked_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_scim_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id VARCHAR(128) NOT NULL,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_saml_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id VARCHAR(128) NOT NULL UNIQUE,
    idp_entity_id TEXT NOT NULL,
    idp_sso_url TEXT NOT NULL,
    idp_certificate TEXT NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_oidc_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id VARCHAR(128) NOT NULL UNIQUE,
    issuer_url TEXT NOT NULL,
    client_id VARCHAR(255) NOT NULL,
    client_secret TEXT NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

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
CREATE INDEX IF NOT EXISTS idx_scoped_tokens_user ON custom_scoped_api_tokens (user_id);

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
    trigger_type VARCHAR(64) NOT NULL,
    trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    flow_action_root JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by VARCHAR(128),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_workflows_lookup ON custom_workflows (base_id, trigger_type, is_enabled);
CREATE INDEX IF NOT EXISTS idx_workflows_table ON custom_workflows (table_id) WHERE table_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS custom_automation_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID REFERENCES custom_workflows(id) ON DELETE CASCADE,
    base_id VARCHAR(128) NOT NULL,
    trigger_payload JSONB NOT NULL,
    status VARCHAR(32) DEFAULT 'PENDING',
    attempts INT DEFAULT 0,
    max_attempts INT DEFAULT 3,
    next_run_at TIMESTAMPTZ DEFAULT NOW(),
    locked_at TIMESTAMPTZ,
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_queue_poll ON custom_automation_queue (status, next_run_at) WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_queue_workflow ON custom_automation_queue (workflow_id);
CREATE INDEX IF NOT EXISTS idx_queue_stale_processing ON custom_automation_queue (status, locked_at) WHERE status = 'PROCESSING';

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
CREATE INDEX IF NOT EXISTS idx_automation_logs_workflow ON custom_automation_logs (workflow_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_automation_logs_base ON custom_automation_logs (base_id, executed_at DESC);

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
CREATE INDEX IF NOT EXISTS idx_interfaces_base ON custom_interfaces (base_id, created_at DESC);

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
CREATE INDEX IF NOT EXISTS idx_documents_base_updated ON custom_documents (base_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_folder ON custom_documents (folder_id);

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
CREATE INDEX IF NOT EXISTS idx_document_comments_doc ON custom_document_comments (document_id);
CREATE INDEX IF NOT EXISTS idx_document_comments_parent ON custom_document_comments (parent_comment_id);

CREATE TABLE IF NOT EXISTS custom_document_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES custom_documents(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    content_json JSONB NOT NULL,
    content_markdown TEXT,
    saved_by VARCHAR(128),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_document_revisions_doc ON custom_document_revisions (document_id, created_at DESC);

CREATE TABLE IF NOT EXISTS custom_llm_providers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id VARCHAR(128),
    base_id VARCHAR(128),
    provider VARCHAR(32) NOT NULL,
    name VARCHAR(128) NOT NULL,
    base_url TEXT,
    encrypted_api_key TEXT,
    default_model VARCHAR(128) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_llm_providers_scope ON custom_llm_providers (base_id, space_id);

-- ============================================================================
-- 11. V2 DATA-PLANE OUTBOX & EVENT RELAY (Auto-provisioned for single DB)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "domain_event_outbox" (
    "id" TEXT NOT NULL,
    "base_id" TEXT NOT NULL,
    "table_id" TEXT,
    "message_name" TEXT NOT NULL,
    "schema_version" INTEGER NOT NULL,
    "aggregate_id" TEXT,
    "payload" JSONB NOT NULL,
    "payload_bytes" INTEGER NOT NULL,
    "catalog_generation" INTEGER NOT NULL,
    "required_consumers" JSONB NOT NULL,
    "binding_id" TEXT,
    "storage_epoch" INTEGER,
    "unpublished" BOOLEAN NOT NULL DEFAULT TRUE,
    "settled" TEXT,
    "settled_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "domain_event_outbox_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "domain_event_outbox_base_id_idx" ON "domain_event_outbox"("base_id");
CREATE INDEX IF NOT EXISTS "domain_event_outbox_unpublished_idx" ON "domain_event_outbox"("created_at") WHERE unpublished;

CREATE TABLE IF NOT EXISTS "domain_event_delivery" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "consumer_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 12,
    "lease_token" TEXT,
    "lease_expires_at" TIMESTAMPTZ,
    "next_attempt_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "domain_event_delivery_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "domain_event_delivery_event_id_consumer_id_key"
  ON "domain_event_delivery"("event_id", "consumer_id");
CREATE INDEX IF NOT EXISTS "domain_event_delivery_due_idx"
  ON "domain_event_delivery"("next_attempt_at")
  WHERE status IN ('pending', 'processing');

CREATE TABLE IF NOT EXISTS "domain_event_inbox" (
    "consumer_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "domain_event_inbox_pkey" PRIMARY KEY ("consumer_id","event_id")
);

CREATE TABLE IF NOT EXISTS "computed_update_outbox" (
    "id" TEXT NOT NULL,
    "base_id" TEXT NOT NULL,
    "worker_lane" TEXT NOT NULL DEFAULT 'production',
    "seed_table_id" TEXT NOT NULL,
    "seed_record_ids" JSONB,
    "change_type" TEXT NOT NULL,
    "steps" JSONB,
    "edges" JSONB,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 8,
    "next_run_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMP(3),
    "locked_by" TEXT,
    "last_error" TEXT,
    "estimated_complexity" INTEGER NOT NULL DEFAULT 0,
    "plan_hash" TEXT NOT NULL,
    "dirty_stats" JSONB,
    "run_id" TEXT,
    "origin_run_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "run_total_steps" INTEGER NOT NULL DEFAULT 0,
    "run_completed_steps_before" INTEGER NOT NULL DEFAULT 0,
    "affected_table_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "affected_field_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "sync_max_level" INTEGER,
    "stage_depth" INTEGER NOT NULL DEFAULT 0,
    "predecessor_task_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "computed_update_outbox_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "computed_update_outbox_status_next_run_at_idx" ON "computed_update_outbox"("status", "next_run_at");
CREATE INDEX IF NOT EXISTS "computed_update_outbox_base_id_seed_table_id_idx" ON "computed_update_outbox"("base_id", "seed_table_id");

CREATE TABLE IF NOT EXISTS "computed_update_pause_scope" (
    "id" TEXT NOT NULL,
    "scope_type" TEXT NOT NULL,
    "scope_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    CONSTRAINT "computed_update_pause_scope_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "computed_update_dead_letter" (
    "id" TEXT NOT NULL,
    "base_id" TEXT NOT NULL,
    "seed_table_id" TEXT NOT NULL,
    "seed_record_ids" JSONB,
    "change_type" TEXT NOT NULL,
    "steps" JSONB,
    "edges" JSONB,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "computed_update_dead_letter_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "computed_update_run_history" (
    "id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "base_id" TEXT NOT NULL,
    "seed_table_id" TEXT NOT NULL,
    "completed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "computed_update_run_history_pkey" PRIMARY KEY ("id")
);
`;
