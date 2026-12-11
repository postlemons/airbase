import { S3Client } from '@aws-sdk/client-s3';
import type { INestApplication } from '@nestjs/common';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { TerminusModule } from '@nestjs/terminus';
import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@teable/db-main-prisma';
import type { Knex } from 'knex';
import { ClsModule } from 'nestjs-cls';

import { Events } from '../../src/event-emitter/events/event.enum';
import { CustomEnterpriseModule } from '../../src/features/custom-enterprise/custom-enterprise.module';
import { ActivepiecesWorkflowEngineService } from '../../src/features/custom-enterprise/services/activepieces-workflow-engine.service';
import { BaseSnapshotService } from '../../src/features/custom-enterprise/services/base-snapshot.service';
import { EnterpriseRlsService } from '../../src/features/custom-enterprise/services/enterprise-rls.service';
import { HealthController } from '../../src/features/health/health.controller';
import type { IMockS3Server } from './enterprise-test-helpers';
import { createMockS3Server, ensureEnterpriseSchema, getTestDb } from './enterprise-test-helpers';

/**
 * Vertical-Slice TDD Test Suite — Red Phase
 * Covers the 7 backend edge cases and bugs identified in the backend survey:
 * 1. Automatic Record Revisions
 * 2. Workflow Trigger Event Names
 * 3. Postgres Queue Zombie Row Reaper
 * 4. Base Snapshot Robustness (404 S3 object handling & schema drift restore)
 * 5. Airtable Script Sandbox Isolation (cross-base queries & raw table access rejection)
 * 6. Knex RLS Column Qualification (table alias qualification & col = NULL avoidance)
 * 7. Health Check Route Aliases (/api/health and /api/enterprise/status)
 */
describe('M1 Backend TDD Bug Hunt & Hardening (e2e)', () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let db: Knex;
  let eventEmitter: EventEmitter2;
  let workflowEngine: ActivepiecesWorkflowEngineService;
  let snapshotService: BaseSnapshotService;
  let rlsService: EnterpriseRlsService;
  let mockS3: IMockS3Server;
  let baseUrl: string;

  let spaceId: string;
  let userId: string;
  const testBaseId = `base_tdd_${Date.now()}`;
  const testTableId = `tbl_tdd_${Date.now()}`;
  const testDbTable = `test_records_tdd_${Date.now()}`;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);

    const existingBase = await db('base').first();
    const existingSpace = await db('space').first();
    spaceId = existingBase?.space_id || existingSpace?.id || `spc_tdd_${Date.now()}`;
    userId = existingBase?.created_by || 'usr_tdd_tester';

    if (!existingSpace && !existingBase) {
      await db('space').insert({
        id: spaceId,
        name: 'TDD Test Space',
        created_by: userId,
      });
    }

    // Insert testBaseId into base table so foreign keys resolve cleanly
    await db('base').insert({
      id: testBaseId,
      space_id: spaceId,
      name: 'TDD Test Base',
      order: 9990,
      created_by: userId,
    });

    mockS3 = await createMockS3Server();

    moduleRef = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ wildcard: true }),
        ClsModule.forRoot({ global: true }),
        TerminusModule,
        CustomEnterpriseModule,
      ],
      controllers: [HealthController],
      providers: [
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: () => Promise.resolve([{ ping: 1 }]),
          },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    await app.listen(0);

    const server = app.getHttpServer();
    const port = (server.address() as { port: number }).port;
    baseUrl = `http://127.0.0.1:${port}`;

    eventEmitter = moduleRef.get(EventEmitter2);
    workflowEngine = moduleRef.get(ActivepiecesWorkflowEngineService);
    snapshotService = moduleRef.get(BaseSnapshotService);
    rlsService = moduleRef.get(EnterpriseRlsService);

    workflowEngine.setAutoPoll(false);

    const s3Client = new S3Client({
      region: 'auto',
      endpoint: mockS3.endpoint,
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
      forcePathStyle: true,
    });
    snapshotService.setS3Client(s3Client, 'test-snapshots-bucket');

    await db('table_meta').insert({
      id: testTableId,
      base_id: testBaseId,
      name: 'TDD Test Table',
      db_table_name: testDbTable,
      version: 1,
      order: 1,
      created_by: userId,
    });

    await db.schema.createTable(testDbTable, (t) => {
      t.string('__id').primary();
      t.string('title');
      t.string('status');
      t.string('email');
      t.timestamp('__created_time').defaultTo(db.fn.now());
    });
  });

  afterAll(async () => {
    if (workflowEngine) {
      workflowEngine.onModuleDestroy();
    }
    await db.schema.dropTableIfExists(testDbTable);
    await db('table_meta').where({ id: testTableId }).del();
    await db('custom_record_revisions').where({ table_id: testTableId }).del();
    await db('custom_automation_logs').where({ base_id: testBaseId }).del();
    await db('custom_automation_queue').where({ base_id: testBaseId }).del();
    await db('custom_workflows').where({ base_id: testBaseId }).del();
    await db('custom_access_policies').where({ base_id: testBaseId }).del();
    await db('custom_base_snapshots').where({ base_id: testBaseId }).del();
    await db('base').where({ id: testBaseId }).del();

    if (mockS3) {
      await mockS3.stop();
    }
    if (app) {
      await app.close();
    }
    await db.destroy();
  });

  // =========================================================================
  // Feature 1: Automatic Record Revisions
  // =========================================================================
  describe('Feature 1: Automatic Record Revisions', () => {
    const recordId = `rec_rev_${Date.now()}`;

    it('emits Events.TABLE_RECORD_CREATE and creates corresponding revision row in custom_record_revisions', async () => {
      await eventEmitter.emitAsync(Events.TABLE_RECORD_CREATE, {
        baseId: testBaseId,
        tableId: testTableId,
        record: {
          id: recordId,
          fields: { title: 'First Entry', status: 'Pending' },
        },
        user: { id: 'usr_creator', email: 'creator@enterprise.test' },
      });

      // Small async tick for event listener processing
      await new Promise((r) => setTimeout(r, 100));

      const revisions = await db('custom_record_revisions').where({
        table_id: testTableId,
        record_id: recordId,
        operation: 'CREATE',
      });

      expect(revisions.length).toBe(1);
      expect(revisions[0].user_id).toBe('usr_creator');
      expect(revisions[0].user_email).toBe('creator@enterprise.test');
      const newSnapshot =
        typeof revisions[0].new_snapshot === 'string'
          ? JSON.parse(revisions[0].new_snapshot)
          : revisions[0].new_snapshot;
      expect(newSnapshot).toMatchObject({ title: 'First Entry' });
    });

    it('emits Events.TABLE_RECORD_UPDATE and creates corresponding revision row with previous and new snapshots', async () => {
      await eventEmitter.emitAsync(Events.TABLE_RECORD_UPDATE, {
        baseId: testBaseId,
        tableId: testTableId,
        record: {
          id: recordId,
          fields: { title: 'First Entry Updated', status: 'Active' },
        },
        prevRecord: {
          id: recordId,
          fields: { title: 'First Entry', status: 'Pending' },
        },
        user: { id: 'usr_editor', email: 'editor@enterprise.test' },
      });

      await new Promise((r) => setTimeout(r, 100));

      const revisions = await db('custom_record_revisions').where({
        table_id: testTableId,
        record_id: recordId,
        operation: 'UPDATE',
      });

      expect(revisions.length).toBe(1);
      expect(revisions[0].user_id).toBe('usr_editor');
      expect(revisions[0].operation).toBe('UPDATE');
      const newSnapshot =
        typeof revisions[0].new_snapshot === 'string'
          ? JSON.parse(revisions[0].new_snapshot)
          : revisions[0].new_snapshot;
      expect(newSnapshot).toMatchObject({ status: 'Active' });
    });

    it('emits Events.TABLE_RECORD_DELETE and creates corresponding revision row capturing deleted state', async () => {
      await eventEmitter.emitAsync(Events.TABLE_RECORD_DELETE, {
        baseId: testBaseId,
        tableId: testTableId,
        recordId: recordId,
        prevRecord: {
          id: recordId,
          fields: { title: 'First Entry Updated', status: 'Active' },
        },
        user: { id: 'usr_deleter', email: 'deleter@enterprise.test' },
      });

      await new Promise((r) => setTimeout(r, 100));

      const revisions = await db('custom_record_revisions').where({
        table_id: testTableId,
        record_id: recordId,
        operation: 'DELETE',
      });

      expect(revisions.length).toBe(1);
      expect(revisions[0].user_id).toBe('usr_deleter');
      expect(revisions[0].operation).toBe('DELETE');
    });
  });

  // =========================================================================
  // Feature 2: Workflow Trigger Event Names
  // =========================================================================
  describe('Feature 2: Workflow Trigger Event Names', () => {
    let wfCreate: { id: string };
    let wfUpdate: { id: string };

    beforeAll(async () => {
      wfCreate = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Workflow Record Create Trigger',
        triggerType: 'record.created',
        flowActionRoot: {
          name: 'noop_create',
          displayName: 'No-Op Create',
          type: 'BRANCH',
          settings: { field: 'record.title', operator: '!=', value: '' },
        },
      });

      wfUpdate = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Workflow Record Update Trigger',
        triggerType: 'record.updated',
        flowActionRoot: {
          name: 'noop_update',
          displayName: 'No-Op Update',
          type: 'BRANCH',
          settings: { field: 'record.title', operator: '!=', value: '' },
        },
      });
    });

    it('enqueues job when canonical Events.TABLE_RECORD_CREATE (table.record.create) is emitted', async () => {
      await eventEmitter.emitAsync(Events.TABLE_RECORD_CREATE, {
        baseId: testBaseId,
        tableId: testTableId,
        record: { id: 'rec_wf_c1', title: 'New Customer' },
      });

      await new Promise((r) => setTimeout(r, 150));

      const queueJobs = await db('custom_automation_queue').where({
        workflow_id: wfCreate.id,
      });

      expect(queueJobs.length).toBe(1);
      expect(queueJobs[0].status).toBe('PENDING');
    });

    it('enqueues job when canonical Events.TABLE_RECORD_UPDATE (table.record.update) is emitted', async () => {
      await eventEmitter.emitAsync(Events.TABLE_RECORD_UPDATE, {
        baseId: testBaseId,
        tableId: testTableId,
        record: { id: 'rec_wf_u1', title: 'Customer Renamed' },
        oldRecord: { id: 'rec_wf_u1', title: 'Old Customer' },
      });

      await new Promise((r) => setTimeout(r, 150));

      const queueJobs = await db('custom_automation_queue').where({
        workflow_id: wfUpdate.id,
      });

      expect(queueJobs.length).toBe(1);
      expect(queueJobs[0].status).toBe('PENDING');
    });
  });

  // =========================================================================
  // Feature 3: Postgres Queue Zombie Row Reaper
  // =========================================================================
  describe('Feature 3: Postgres Queue Zombie Row Reaper', () => {
    it('detects a zombie job stuck in PROCESSING with attempts >= max_attempts and marks it FAILED', async () => {
      const wfZombie = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Zombie Test Workflow',
        triggerType: 'manual',
        flowActionRoot: {
          name: 'step1',
          displayName: 'Step 1',
          type: 'BRANCH',
          settings: { field: 'record.id', operator: '!=', value: '' },
        },
      });

      // Insert an orphaned job that crashed on its final (3rd) attempt 10 minutes ago
      const [zombieJob] = await db('custom_automation_queue')
        .insert({
          workflow_id: wfZombie.id,
          base_id: testBaseId,
          trigger_payload: JSON.stringify({ record: { id: 'rec_zombie' } }),
          status: 'PROCESSING',
          attempts: 3,
          max_attempts: 3,
          locked_at: new Date(Date.now() - 10 * 60 * 1000), // 10 minutes ago
          next_run_at: new Date(Date.now() - 10 * 60 * 1000),
        })
        .returning('*');

      // Trigger the queue processor / reaper
      const engine = workflowEngine as unknown as {
        reapStaleZombieJobs?: () => Promise<void>;
        reclaimStaleJobs?: () => Promise<void>;
      };
      if (typeof engine.reapStaleZombieJobs === 'function') {
        await engine.reapStaleZombieJobs();
      } else if (typeof engine.reclaimStaleJobs === 'function') {
        await engine.reclaimStaleJobs();
      } else {
        await workflowEngine.processNextPendingJobs(10);
      }

      const updated = await db('custom_automation_queue').where({ id: zombieJob.id }).first();

      expect(updated.status).toBe('FAILED');
      expect(updated.error_message).toMatch(
        /timeout|stale|exceeded|max.*attempts|exhausted|zombie/i
      );
    });
  });

  // =========================================================================
  // Feature 4: Base Snapshot Robustness
  // =========================================================================
  describe('Feature 4: Base Snapshot Robustness', () => {
    it('handles S3 404/NotFound gracefully in verifySnapshotObject without crashing with unhandled exception', async () => {
      const [missingSnapshot] = await db('custom_base_snapshots')
        .insert({
          base_id: testBaseId,
          name: 'Missing Snapshot 404',
          r2_object_key: 'snapshots/non-existent-key-404.json.gz',
          size_bytes: 5432,
          table_count: 1,
          record_count: 1,
          created_by: userId,
        })
        .returning('*');

      const verification = await snapshotService.verifySnapshotObject(missingSnapshot.id);

      expect(verification).toEqual({
        exists: false,
        sizeBytes: 0,
      });
    });

    it('handles schema drift (dropped physical column) during restoreBaseSnapshot without SQL column errors', async () => {
      const driftTableMetaId = `tbl_drift_${Date.now()}`;
      const driftDbTable = `test_drift_${Date.now()}`;

      await db('table_meta').insert({
        id: driftTableMetaId,
        base_id: testBaseId,
        name: 'Drift Table',
        db_table_name: driftDbTable,
        version: 1,
        order: 1,
        created_by: userId,
      });

      await db.schema.createTable(driftDbTable, (t) => {
        t.string('__id').primary();
        t.string('title');
        t.string('deprecated_col');
        t.timestamp('__created_time').defaultTo(db.fn.now());
      });

      await db(driftDbTable).insert({
        __id: 'rec_drift_1',
        title: 'Drift Row Initial',
        deprecated_col: 'legacy_val',
      });

      // 1. Take a full snapshot that includes 'deprecated_col'
      const snapshot = await snapshotService.createBaseSnapshot(
        testBaseId,
        'Drift Snapshot Before Alter',
        userId
      );

      // 2. Simulate schema drift: drop 'deprecated_col' from the physical table
      await db.schema.alterTable(driftDbTable, (t) => {
        t.dropColumn('deprecated_col');
      });

      // 3. Clear data from physical table to verify restore
      await db(driftDbTable).del();

      // 4. Restore the base snapshot. Must safely filter out deprecated_col rather than crash
      const restoreResult = await snapshotService.restoreBaseSnapshot(snapshot.id);
      expect(restoreResult.restored).toBe(true);

      const rows = await db(driftDbTable).select('*');
      expect(rows.length).toBe(1);
      expect(rows[0].title).toBe('Drift Row Initial');

      // Cleanup drift table
      await db.schema.dropTableIfExists(driftDbTable);
      await db('table_meta').where({ id: driftTableMetaId }).del();
    });
  });

  // =========================================================================
  // Feature 5: Airtable Script Sandbox Isolation
  // =========================================================================
  describe('Feature 5: Airtable Script Sandbox Isolation', () => {
    const baseA = `bse_a_${Date.now()}`;
    const baseB = `bse_b_${Date.now()}`;
    const tblMetaA = `tbl_a_${Date.now()}`;
    const tblMetaB = `tbl_b_${Date.now()}`;
    const dbTblA = `test_sbx_a_${Date.now()}`;
    const dbTblB = `test_sbx_b_${Date.now()}`;

    beforeAll(async () => {
      await db('base').insert([
        {
          id: baseA,
          space_id: spaceId,
          name: 'Base Alpha',
          order: 9991,
          created_by: userId,
        },
        {
          id: baseB,
          space_id: spaceId,
          name: 'Base Beta',
          order: 9992,
          created_by: userId,
        },
      ]);

      // Create Base A table
      await db('table_meta').insert({
        id: tblMetaA,
        base_id: baseA,
        name: 'Table Alpha',
        db_table_name: dbTblA,
        version: 1,
        order: 1,
        created_by: userId,
      });
      await db.schema.createTable(dbTblA, (t) => {
        t.string('__id').primary();
        t.string('title');
      });

      // Create Base B table containing sensitive confidential data
      await db('table_meta').insert({
        id: tblMetaB,
        base_id: baseB,
        name: 'Table Beta',
        db_table_name: dbTblB,
        version: 1,
        order: 1,
        created_by: userId,
      });
      await db.schema.createTable(dbTblB, (t) => {
        t.string('__id').primary();
        t.string('confidential_secret');
      });
      await db(dbTblB).insert({
        __id: 'rec_b_secret_1',
        confidential_secret: 'TOP_SECRET_CREDENTIALS',
      });
    });

    afterAll(async () => {
      await db.schema.dropTableIfExists(dbTblA);
      await db.schema.dropTableIfExists(dbTblB);
      await db('table_meta').whereIn('id', [tblMetaA, tblMetaB]).del();
      await db('custom_automation_logs').whereIn('base_id', [baseA, baseB]).del();
      await db('custom_automation_queue').whereIn('base_id', [baseA, baseB]).del();
      await db('custom_workflows').whereIn('base_id', [baseA, baseB]).del();
      await db('base').whereIn('id', [baseA, baseB]).del();
    });

    it('rejects script sandbox queries accessing tables from a different base', async () => {
      const wfExfiltrate = await workflowEngine.createWorkflow({
        baseId: baseA,
        tableId: tblMetaA,
        name: 'Cross-Base Exfiltration Workflow',
        triggerType: 'manual',
        flowActionRoot: {
          name: 'cross_base_step',
          displayName: 'Cross Base Step',
          type: 'AIRTABLE_SCRIPT',
          settings: {
            code: `
              const table = base.getTable('${tblMetaB}');
              const result = await table.selectRecordsAsync();
              output.set('data', result.records);
            `,
          },
        },
      });

      await workflowEngine.enqueueWorkflowTrigger(baseA, tblMetaA, 'manual', {});
      await workflowEngine.processNextPendingJobs(1);

      const logs = await workflowEngine.getAutomationLogs(wfExfiltrate.id);
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0].status).toBe('FAILED');
      expect(logs[0].error_message).toMatch(
        /not found|unauthorized|cross-base|forbidden|invalid table/i
      );
    });

    it('rejects script sandbox queries against raw DB tables not present in table_meta', async () => {
      const wfRawAccess = await workflowEngine.createWorkflow({
        baseId: baseA,
        tableId: tblMetaA,
        name: 'Raw DB Table Access Workflow',
        triggerType: 'manual',
        flowActionRoot: {
          name: 'raw_table_step',
          displayName: 'Raw Table Step',
          type: 'AIRTABLE_SCRIPT',
          settings: {
            code: `
              const table = base.getTable('custom_workflows');
              const result = await table.selectRecordsAsync();
              output.set('data', result.records);
            `,
          },
        },
      });

      await workflowEngine.enqueueWorkflowTrigger(baseA, tblMetaA, 'manual', {});
      await workflowEngine.processNextPendingJobs(10);

      const logs = await workflowEngine.getAutomationLogs(wfRawAccess.id);
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0].status).toBe('FAILED');
      expect(logs[0].error_message).toMatch(
        /not found|unauthorized|forbidden|invalid table|unregistered/i
      );
    });
  });

  // =========================================================================
  // Feature 6: Knex RLS Column Qualification
  // =========================================================================
  describe('Feature 6: Knex RLS Column Qualification', () => {
    const parentTblMetaId = `tbl_rls_p_${Date.now()}`;
    const childTblMetaId = `tbl_rls_c_${Date.now()}`;
    const parentDbTable = `test_rls_parent_${Date.now()}`;
    const childDbTable = `test_rls_child_${Date.now()}`;
    const testRlsUser = { id: 'usr_rls_target', email: 'rls@company.test' };

    beforeAll(async () => {
      await db('table_meta').insert([
        {
          id: parentTblMetaId,
          base_id: testBaseId,
          name: 'RLS Parent',
          db_table_name: parentDbTable,
          version: 1,
          order: 1,
          created_by: userId,
        },
        {
          id: childTblMetaId,
          base_id: testBaseId,
          name: 'RLS Child',
          db_table_name: childDbTable,
          version: 1,
          order: 2,
          created_by: userId,
        },
      ]);

      // Both tables deliberately share the column name 'status'
      await db.schema.createTable(parentDbTable, (t) => {
        t.string('__id').primary();
        t.string('status');
        t.string('name');
      });

      await db.schema.createTable(childDbTable, (t) => {
        t.string('__id').primary();
        t.string('status');
        t.string('parent_id');
      });

      await db(parentDbTable).insert({
        __id: 'rec_p1',
        status: 'active',
        name: 'Parent Alpha',
      });

      await db(childDbTable).insert({
        __id: 'rec_c1',
        status: 'active',
        parent_id: 'rec_p1',
      });
    });

    afterAll(async () => {
      await db.schema.dropTableIfExists(childDbTable);
      await db.schema.dropTableIfExists(parentDbTable);
      await db('table_meta').whereIn('id', [parentTblMetaId, childTblMetaId]).del();
      await db('custom_access_policies').where({ base_id: testBaseId }).del();
    });

    it('produces qualified column names in wrapView to prevent PostgreSQL 42702 ambiguous column errors on joins', async () => {
      // Add access policy filtering by status
      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'table',
        target_id: parentTblMetaId,
        principal_type: 'user',
        principal_id: testRlsUser.id,
        can_view: true,
        rls_filter: JSON.stringify({
          conjunction: 'and',
          filterSet: [
            {
              fieldId: 'status',
              operator: 'is',
              value: 'active',
            },
          ],
        }),
      });

      // Construct a joined Knex query where both parent and child tables have 'status'
      const joinBuilder = db(parentDbTable)
        .select(`${parentDbTable}.*`, `${childDbTable}.__id as child_id`)
        .innerJoin(childDbTable, `${parentDbTable}.__id`, `${childDbTable}.parent_id`);

      const wrapped = await rlsService.wrapView(parentTblMetaId, joinBuilder, testRlsUser);

      // Must execute cleanly against PostgreSQL without throwing 42702 column reference "status" is ambiguous
      const rows = await wrapped.builder;
      expect(Array.isArray(rows)).toBe(true);
      expect(rows.length).toBe(1);
      expect(rows[0].name).toBe('Parent Alpha');
    });

    it('avoids invalid SQL "col = NULL" when evaluating null or undefined target values', async () => {
      const nullUser = { id: 'usr_no_email' };

      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'table',
        target_id: parentTblMetaId,
        principal_type: 'user',
        principal_id: nullUser.id,
        can_view: true,
        rls_filter: JSON.stringify({
          conjunction: 'and',
          filterSet: [
            {
              fieldId: 'name',
              operator: 'is',
              value: null,
            },
          ],
        }),
      });

      const simpleBuilder = db(parentDbTable).select('*');
      const wrapped = await rlsService.wrapView(parentTblMetaId, simpleBuilder, nullUser);

      const sql = wrapped.builder.toSQL().sql;
      // SQL specification: "= NULL" is invalid 3-valued logic; must use "IS NULL"
      expect(sql).not.toMatch(/=\s*NULL/i);
      expect(sql.toLowerCase()).toContain('is null');
    });
  });

  // =========================================================================
  // Feature 7: Health Check Route Aliases
  // =========================================================================
  describe('Feature 7: Health Check Route Aliases', () => {
    it('GET /api/health returns HTTP 200 with status ok matching /health', async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.status).toBe('ok');
    });

    it('GET /api/enterprise/status returns HTTP 200 with enterprise hybrid status details', async () => {
      const res = await fetch(`${baseUrl}/api/enterprise/status`);
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.status).toBe('ok');
      expect(data.mode).toBe('enterprise-hybrid');
      expect(data.zeroRedis).toBe(true);
    });
  });
});
