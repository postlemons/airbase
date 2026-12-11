import * as http from 'node:http';
import * as net from 'node:net';
import createKnex, { Knex } from 'knex';

/**
 * Acquire a Knex connection to the test PostgreSQL database.
 */
export function getTestDb(): Knex {
  const connectionString =
    process.env.PRISMA_DATABASE_URL ||
    process.env.DATABASE_URL ||
    'postgresql://teable:teable@127.0.0.1:5432/teable';

  return createKnex({
    client: 'pg',
    connection: connectionString,
    pool: { min: 1, max: 10 },
  });
}

/**
 * Idempotently applies the Enterprise Hybrid Schema (17 tables, indexes, and v_effective_user_teams view)
 * if not already initialized.
 */
export async function ensureEnterpriseSchema(db: Knex): Promise<void> {
  const ddl = `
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

    CREATE TABLE IF NOT EXISTS custom_record_templates (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        base_id VARCHAR(128) NOT NULL,
        table_id VARCHAR(128) NOT NULL,
        name VARCHAR(255) NOT NULL,
        template_data JSONB NOT NULL,
        created_by VARCHAR(128),
        created_at TIMESTAMPTZ DEFAULT NOW()
    );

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
        provider VARCHAR(32) NOT NULL,
        name VARCHAR(128) NOT NULL,
        base_url TEXT,
        encrypted_api_key TEXT,
        default_model VARCHAR(128) NOT NULL,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;
  await db.raw(ddl);
}

/**
 * Ephemeral in-memory mock S3 HTTP server that implements PutObject, HeadObject, and GetObject.
 * Enables opaque-box testing of BaseSnapshotService via real HTTP network calls without mocking the AWS SDK.
 */
export interface IMockS3Server {
  endpoint: string;
  objects: Map<string, { body: Buffer; contentType: string }>;
  stop: () => Promise<void>;
}

export async function createMockS3Server(): Promise<IMockS3Server> {
  const objects = new Map<string, { body: Buffer; contentType: string }>();

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    // Path format: /<bucket>/<key...>
    const pathParts = url.pathname.replace(/^\//, '').split('/');
    const bucket = pathParts[0];
    const key = pathParts.slice(1).join('/');
    const fullKey = `${bucket}/${key}`;

    if (req.method === 'PUT') {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        const contentType = req.headers['content-type'] || 'application/octet-stream';
        objects.set(fullKey, { body, contentType });
        res.setHeader('ETag', '"test-etag-123"');
        res.writeHead(200);
        res.end();
      });
      return;
    }

    if (req.method === 'HEAD') {
      const obj = objects.get(fullKey);
      if (!obj) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader('Content-Type', obj.contentType);
      res.setHeader('Content-Length', String(obj.body.length));
      res.setHeader('ETag', '"test-etag-123"');
      res.writeHead(200);
      res.end();
      return;
    }

    if (req.method === 'GET') {
      const obj = objects.get(fullKey);
      if (!obj) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader('Content-Type', obj.contentType);
      res.setHeader('Content-Length', String(obj.body.length));
      res.setHeader('ETag', '"test-etag-123"');
      res.writeHead(200);
      res.end(obj.body);
      return;
    }

    res.writeHead(405);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as net.AddressInfo;
  const endpoint = `http://127.0.0.1:${address.port}`;

  return {
    endpoint,
    objects,
    stop: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}
