import { S3Client } from '@aws-sdk/client-s3';
import type { INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { TerminusModule } from '@nestjs/terminus';
import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@teable/db-main-prisma';
import type { Knex } from 'knex';
import { ClsModule } from 'nestjs-cls';

import { CustomEnterpriseModule } from '../../src/features/custom-enterprise/custom-enterprise.module';
import { BaseSnapshotService } from '../../src/features/custom-enterprise/services/base-snapshot.service';
import { EnterpriseRlsService } from '../../src/features/custom-enterprise/services/enterprise-rls.service';
import { HealthController } from '../../src/features/health/health.controller';
import type { IMockS3Server } from './enterprise-test-helpers';
import { createMockS3Server, ensureEnterpriseSchema, getTestDb } from './enterprise-test-helpers';

/**
 * Empirical Challenger M1.2 Adversarial Stress Test Suite
 *
 * Stresses 4 critical target areas:
 * 1. Base Snapshot Restore under aggressive schema drift (multiple dropped columns, newly added columns with defaults/nulls, batch chunks)
 * 2. S3 404 HeadObject Handling (404/NotFound/NoSuchKey cleanly caught, but non-404 errors like 403/500 strictly rethrown)
 * 3. Knex RLS Column Qualification under 3-way table joins with multiple conflicting column names (PostgreSQL 42702 ambiguity check)
 * 4. Health and Enterprise Status Routes over real HTTP network requests (parity, status codes, JSON headers, query params, HEAD requests)
 */
describe('Challenger M1.2: Empirical Stress Test Suite (e2e)', () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let db: Knex;
  let snapshotService: BaseSnapshotService;
  let rlsService: EnterpriseRlsService;
  let mockS3: IMockS3Server;
  let baseUrl: string;

  let spaceId: string;
  let userId: string;
  const testBaseId = `base_challenger_${Date.now()}`;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);

    const existingBase = await db('base').first();
    const existingSpace = await db('space').first();
    spaceId = existingBase?.space_id || existingSpace?.id || `spc_ch_${Date.now()}`;
    userId = existingBase?.created_by || 'usr_challenger';

    if (!existingSpace && !existingBase) {
      await db('space').insert({
        id: spaceId,
        name: 'Challenger Space',
        created_by: userId,
      });
    }

    await db('base').insert({
      id: testBaseId,
      space_id: spaceId,
      name: 'Challenger Base',
      order: 9998,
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

    snapshotService = moduleRef.get(BaseSnapshotService);
    rlsService = moduleRef.get(EnterpriseRlsService);

    const s3Client = new S3Client({
      region: 'auto',
      endpoint: mockS3.endpoint,
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
      forcePathStyle: true,
    });
    snapshotService.setS3Client(s3Client, 'challenger-snapshots-bucket');
  });

  afterAll(async () => {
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
  // Target 1: Snapshot Restoration Gracefully Handles Schema Drift
  // =========================================================================
  describe('Target 1: Snapshot Restoration Schema Drift Stress Tests', () => {
    const multiDriftTblId = `tbl_md_${Date.now()}`;
    const multiDriftDbTbl = `test_md_${Date.now()}`;

    beforeAll(async () => {
      await db('table_meta').insert({
        id: multiDriftTblId,
        base_id: testBaseId,
        name: 'Multi Drift Table',
        db_table_name: multiDriftDbTbl,
        version: 1,
        order: 1,
        created_by: userId,
      });

      await db.schema.createTable(multiDriftDbTbl, (t) => {
        t.string('__id').primary();
        t.string('title');
        t.string('dropped_alpha');
        t.string('dropped_beta');
        t.string('dropped_gamma');
        t.string('survivor_col');
        t.timestamp('__created_time').defaultTo(db.fn.now());
      });
    });

    afterAll(async () => {
      await db.schema.dropTableIfExists(multiDriftDbTbl);
      await db('table_meta').where({ id: multiDriftTblId }).del();
    });

    it('handles multiple (3+) dropped columns during restore without SQL 42703 errors', async () => {
      // 1. Insert 5 rows with all columns populated
      const initialRows = [];
      for (let i = 1; i <= 5; i++) {
        initialRows.push({
          __id: `rec_md_${i}`,
          title: `Title ${i}`,
          dropped_alpha: `alpha_${i}`,
          dropped_beta: `beta_${i}`,
          dropped_gamma: `gamma_${i}`,
          survivor_col: `survived_${i}`,
        });
      }
      await db(multiDriftDbTbl).insert(initialRows);

      // 2. Take full snapshot
      const snapshot = await snapshotService.createBaseSnapshot(
        testBaseId,
        'Multi-Column Drift Snapshot',
        userId
      );

      // 3. Drop THREE columns simultaneously to simulate heavy schema drift
      await db.schema.alterTable(multiDriftDbTbl, (t) => {
        t.dropColumn('dropped_alpha');
        t.dropColumn('dropped_beta');
        t.dropColumn('dropped_gamma');
      });

      // 4. Wipe table
      await db(multiDriftDbTbl).del();

      // 5. Restore snapshot
      const restoreResult = await snapshotService.restoreBaseSnapshot(snapshot.id);
      expect(restoreResult.restored).toBe(true);

      // 6. Verify surviving data is intact
      const rows = await db(multiDriftDbTbl).select('*').orderBy('__id', 'asc');
      expect(rows.length).toBe(5);
      expect(rows[0].title).toBe('Title 1');
      expect(rows[0].survivor_col).toBe('survived_1');
      expect(rows[4].title).toBe('Title 5');
      expect(rows[4].survivor_col).toBe('survived_5');
    });

    it('handles newly added columns with defaults/nulls in physical table during restore', async () => {
      // Add a NEW column that did NOT exist when snapshot was taken
      await db.schema.alterTable(multiDriftDbTbl, (t) => {
        t.string('newly_added_col').defaultTo('default_after_snapshot');
      });

      // Clear table
      await db(multiDriftDbTbl).del();

      // List existing snapshots and restore the first one
      const snapshots = await snapshotService.listSnapshots(testBaseId);
      expect(snapshots.length).toBeGreaterThan(0);

      const restoreResult = await snapshotService.restoreBaseSnapshot(snapshots[0].id);
      expect(restoreResult.restored).toBe(true);

      const rows = await db(multiDriftDbTbl).select('*').orderBy('__id', 'asc');
      expect(rows.length).toBe(5);
      expect(rows[0].survivor_col).toBe('survived_1');
      // The newly added column should safely take its default value or remain null
      expect(rows[0].newly_added_col).toBe('default_after_snapshot');

      // Drop newly added column for cleanup
      await db.schema.alterTable(multiDriftDbTbl, (t) => {
        t.dropColumn('newly_added_col');
      });
    });

    it('handles large batch restore (>50 records) with schema drift across batchInsert chunks', async () => {
      const batchTableId = `tbl_batch_${Date.now()}`;
      const batchDbTable = `test_batch_${Date.now()}`;

      await db('table_meta').insert({
        id: batchTableId,
        base_id: testBaseId,
        name: 'Batch Table',
        db_table_name: batchDbTable,
        version: 1,
        order: 2,
        created_by: userId,
      });

      await db.schema.createTable(batchDbTable, (t) => {
        t.string('__id').primary();
        t.string('item_name');
        t.string('obsolete_field');
      });

      const batchRows = [];
      for (let i = 0; i < 60; i++) {
        batchRows.push({
          __id: `rec_batch_${i}`,
          item_name: `Batch Item ${i}`,
          obsolete_field: `Old Value ${i}`,
        });
      }
      await db(batchDbTable).insert(batchRows);

      const snapshot = await snapshotService.createBaseSnapshot(
        testBaseId,
        'Batch 60 Snapshot',
        userId
      );

      // Drop obsolete_field
      await db.schema.alterTable(batchDbTable, (t) => {
        t.dropColumn('obsolete_field');
      });

      // Clear table
      await db(batchDbTable).del();

      const restoreResult = await snapshotService.restoreBaseSnapshot(snapshot.id);
      expect(restoreResult.restored).toBe(true);

      const countResult = await db(batchDbTable).count('* as total').first();
      expect(Number(countResult?.total)).toBe(60);

      // Cleanup batch table
      await db.schema.dropTableIfExists(batchDbTable);
      await db('table_meta').where({ id: batchTableId }).del();
    });
  });

  // =========================================================================
  // Target 2: S3 404 HeadObject Handling Stress Tests
  // =========================================================================
  describe('Target 2: S3 404 HeadObject Handling Stress Tests', () => {
    it('returns { exists: false, sizeBytes: 0 } cleanly on real HTTP 404 from S3 server', async () => {
      const [snap404] = await db('custom_base_snapshots')
        .insert({
          base_id: testBaseId,
          name: 'Snapshot NonExistent',
          r2_object_key: 'snapshots/does-not-exist-at-all.json.gz',
          size_bytes: 1024,
          table_count: 1,
          record_count: 1,
          created_by: userId,
        })
        .returning('*');

      const result = await snapshotService.verifySnapshotObject(snap404.id);
      expect(result).toEqual({
        exists: false,
        sizeBytes: 0,
      });
    });

    it('returns { exists: true, sizeBytes: > 0 } when object actually exists in S3', async () => {
      // Put an object directly in mock S3
      const key = `snapshots/${testBaseId}/real-object-${Date.now()}.json.gz`;
      const content = Buffer.from('test-gzip-snapshot-bytes', 'utf-8');
      mockS3.objects.set(`challenger-snapshots-bucket/${key}`, {
        body: content,
        contentType: 'application/gzip',
      });

      const [snapFound] = await db('custom_base_snapshots')
        .insert({
          base_id: testBaseId,
          name: 'Snapshot Exists In S3',
          r2_object_key: key,
          size_bytes: content.length,
          table_count: 1,
          record_count: 1,
          created_by: userId,
        })
        .returning('*');

      const result = await snapshotService.verifySnapshotObject(snapFound.id);
      expect(result.exists).toBe(true);
      expect(result.sizeBytes).toBe(content.length);
    });

    it('does NOT mask non-404 errors (e.g. invalid endpoint / connection refused) as exists:false', async () => {
      // Create a snapshot pointing to a broken S3 client with dead endpoint (e.g. port 1)
      const brokenS3Client = new S3Client({
        region: 'auto',
        endpoint: 'http://127.0.0.1:1', // Connection refused
        credentials: { accessKeyId: 'x', secretAccessKey: 'y' },
        forcePathStyle: true,
        maxAttempts: 1,
      });

      const originalClient = snapshotService.s3;
      snapshotService.setS3Client(brokenS3Client);

      const [snapErr] = await db('custom_base_snapshots')
        .insert({
          base_id: testBaseId,
          name: 'Snapshot Error Test',
          r2_object_key: 'snapshots/broken-client.json.gz',
          size_bytes: 1024,
          table_count: 1,
          record_count: 1,
          created_by: userId,
        })
        .returning('*');

      // Crucial empirical check: verifySnapshotObject MUST throw, NOT return exists:false!
      await expect(snapshotService.verifySnapshotObject(snapErr.id)).rejects.toThrow();

      // Restore working client
      snapshotService.setS3Client(originalClient);
    });

    it('throws NotFoundException when snapshotId does not exist in DB', async () => {
      const nonExistentSnapshotId = '00000000-0000-0000-0000-000000000000';
      await expect(
        snapshotService.verifySnapshotObject(nonExistentSnapshotId)
      ).rejects.toThrow(/not found/i);
    });
  });

  // =========================================================================
  // Target 3: Knex RLS Column Qualification on Joins Stress Tests
  // =========================================================================
  describe('Target 3: Knex RLS Column Qualification Stress Tests', () => {
    const projMetaId = `tbl_proj_${Date.now()}`;
    const taskMetaId = `tbl_task_${Date.now()}`;
    const commMetaId = `tbl_comm_${Date.now()}`;

    const projDbTbl = `test_ch_proj_${Date.now()}`;
    const taskDbTbl = `test_ch_task_${Date.now()}`;
    const commDbTbl = `test_ch_comm_${Date.now()}`;

    const testUser = { id: 'usr_rls_stress', email: 'challenger@airbase.test' };

    beforeAll(async () => {
      await db('table_meta').insert([
        {
          id: projMetaId,
          base_id: testBaseId,
          name: 'Projects Table',
          db_table_name: projDbTbl,
          version: 1,
          order: 1,
          created_by: userId,
        },
        {
          id: taskMetaId,
          base_id: testBaseId,
          name: 'Tasks Table',
          db_table_name: taskDbTbl,
          version: 1,
          order: 2,
          created_by: userId,
        },
        {
          id: commMetaId,
          base_id: testBaseId,
          name: 'Comments Table',
          db_table_name: commDbTbl,
          version: 1,
          order: 3,
          created_by: userId,
        },
      ]);

      // All THREE tables deliberately share 'status', 'name', 'created_at'
      await db.schema.createTable(projDbTbl, (t) => {
        t.string('__id').primary();
        t.string('status');
        t.string('name');
        t.string('owner_id');
        t.string('owner_email');
        t.timestamp('created_at').defaultTo(db.fn.now());
      });

      await db.schema.createTable(taskDbTbl, (t) => {
        t.string('__id').primary();
        t.string('status');
        t.string('name');
        t.string('project_id');
        t.timestamp('created_at').defaultTo(db.fn.now());
      });

      await db.schema.createTable(commDbTbl, (t) => {
        t.string('__id').primary();
        t.string('status');
        t.string('name');
        t.string('task_id');
        t.timestamp('created_at').defaultTo(db.fn.now());
      });

      // Seed data
      await db(projDbTbl).insert({
        __id: 'proj_1',
        status: 'active',
        name: 'Project One',
        owner_id: testUser.id,
        owner_email: testUser.email,
      });
      await db(projDbTbl).insert({
        __id: 'proj_2',
        status: 'archived',
        name: 'Project Two',
        owner_id: 'usr_other',
        owner_email: 'other@test.com',
      });

      await db(taskDbTbl).insert({
        __id: 'task_1',
        status: 'active',
        name: 'Task One',
        project_id: 'proj_1',
      });

      await db(commDbTbl).insert({
        __id: 'comm_1',
        status: 'active',
        name: 'Comment One',
        task_id: 'task_1',
      });
    });

    afterAll(async () => {
      await db.schema.dropTableIfExists(commDbTbl);
      await db.schema.dropTableIfExists(taskDbTbl);
      await db.schema.dropTableIfExists(projDbTbl);
      await db('table_meta').whereIn('id', [projMetaId, taskMetaId, commMetaId]).del();
      await db('custom_access_policies').where({ base_id: testBaseId }).del();
    });

    it('qualifies columns in 3-table join with multiple conflicting columns (status, name)', async () => {
      // Create policy filtering on both 'status' and 'name'
      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'table',
        target_id: projMetaId,
        principal_type: 'user',
        principal_id: testUser.id,
        can_view: true,
        rls_filter: JSON.stringify({
          conjunction: 'and',
          filterSet: [
            { fieldId: 'status', operator: 'is', value: 'active' },
            { fieldId: 'name', operator: 'is', value: 'Project One' },
          ],
        }),
      });

      // 3-way join query where all 3 tables have 'status' and 'name'
      const joinBuilder = db(projDbTbl)
        .select(
          `${projDbTbl}.__id as proj_id`,
          `${projDbTbl}.name as proj_name`,
          `${taskDbTbl}.__id as task_id`,
          `${commDbTbl}.__id as comm_id`
        )
        .innerJoin(taskDbTbl, `${projDbTbl}.__id`, `${taskDbTbl}.project_id`)
        .innerJoin(commDbTbl, `${taskDbTbl}.__id`, `${commDbTbl}.task_id`);

      const wrapped = await rlsService.wrapView(projMetaId, joinBuilder, testUser);

      // Must execute cleanly without PostgreSQL 42702 ("column reference status is ambiguous")
      const rows = await wrapped.builder;
      expect(Array.isArray(rows)).toBe(true);
      expect(rows.length).toBe(1);
      expect(rows[0].proj_name).toBe('Project One');
    });

    it('evaluates RLS with OR conjunction without ambiguous column collisions', async () => {
      await db('custom_access_policies').where({ base_id: testBaseId }).del();

      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'table',
        target_id: projMetaId,
        principal_type: 'user',
        principal_id: testUser.id,
        can_view: true,
        rls_filter: JSON.stringify({
          conjunction: 'or',
          filterSet: [
            { fieldId: 'status', operator: 'is', value: 'archived' },
            { fieldId: 'name', operator: 'is', value: 'Project One' },
          ],
        }),
      });

      const joinBuilder = db(projDbTbl)
        .select(`${projDbTbl}.*`, `${taskDbTbl}.name as task_name`)
        .innerJoin(taskDbTbl, `${projDbTbl}.__id`, `${taskDbTbl}.project_id`);

      const wrapped = await rlsService.wrapView(projMetaId, joinBuilder, testUser);
      const rows = await wrapped.builder;
      expect(rows.length).toBe(1);
      expect(rows[0].name).toBe('Project One');
    });

    it('evaluates $CURRENT_USER_ID and $CURRENT_USER_EMAIL substitutions with qualification', async () => {
      await db('custom_access_policies').where({ base_id: testBaseId }).del();

      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'table',
        target_id: projMetaId,
        principal_type: 'user',
        principal_id: testUser.id,
        can_view: true,
        rls_filter: JSON.stringify({
          conjunction: 'and',
          filterSet: [
            { fieldId: 'owner_id', operator: 'is', value: '$CURRENT_USER_ID' },
            { fieldId: 'owner_email', operator: 'is', value: '$CURRENT_USER_EMAIL' },
          ],
        }),
      });

      const joinBuilder = db(projDbTbl)
        .select(`${projDbTbl}.*`)
        .innerJoin(taskDbTbl, `${projDbTbl}.__id`, `${taskDbTbl}.project_id`);

      const wrapped = await rlsService.wrapView(projMetaId, joinBuilder, testUser);
      const rows = await wrapped.builder;
      expect(rows.length).toBe(1);
      expect(rows[0].owner_id).toBe(testUser.id);
      expect(rows[0].owner_email).toBe(testUser.email);
    });

    it('evaluates isEmpty / isNotEmpty operators cleanly on qualified columns', async () => {
      await db('custom_access_policies').where({ base_id: testBaseId }).del();

      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'table',
        target_id: projMetaId,
        principal_type: 'user',
        principal_id: testUser.id,
        can_view: true,
        rls_filter: JSON.stringify({
          conjunction: 'and',
          filterSet: [{ fieldId: 'name', operator: 'isNotEmpty', value: null }],
        }),
      });

      const joinBuilder = db(projDbTbl)
        .select(`${projDbTbl}.*`)
        .innerJoin(taskDbTbl, `${projDbTbl}.__id`, `${taskDbTbl}.project_id`);

      const wrapped = await rlsService.wrapView(projMetaId, joinBuilder, testUser);
      const rows = await wrapped.builder;
      expect(rows.length).toBe(1);
      expect(rows[0].name).toBeTruthy();
    });
  });

  // =========================================================================
  // Target 4: Health and Enterprise Status Routes over Real HTTP
  // =========================================================================
  describe('Target 4: Health and Enterprise Status Routes HTTP Stress Tests', () => {
    it('GET /api/health responds with HTTP 200, application/json, and status ok', async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/json');

      const data = await res.json();
      expect(data).toHaveProperty('status', 'ok');
      expect(data).toHaveProperty('info');
    });

    it('GET /health produces identical response to /api/health (route alias parity)', async () => {
      const resCanonical = await fetch(`${baseUrl}/health`);
      const resAlias = await fetch(`${baseUrl}/api/health`);

      expect(resCanonical.status).toBe(200);
      expect(resAlias.status).toBe(200);

      const jsonCanonical = await resCanonical.json();
      const jsonAlias = await resAlias.json();

      expect(jsonCanonical.status).toBe(jsonAlias.status);
      expect(jsonCanonical.info).toEqual(jsonAlias.info);
    });

    it('GET /api/enterprise/status responds with HTTP 200 and valid enterprise payload', async () => {
      const res = await fetch(`${baseUrl}/api/enterprise/status`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/json');

      const data = await res.json();
      expect(data.status).toBe('ok');
      expect(data.mode).toBe('enterprise-hybrid');
      expect(data.zeroRedis).toBe(true);
      expect(typeof data.timestamp).toBe('string');
      // Verify valid ISO timestamp
      expect(new Date(data.timestamp).toISOString()).toBe(data.timestamp);
    });

    it('GET /api/health/memory and /health/memory return valid memory usage stats', async () => {
      const resAlias = await fetch(`${baseUrl}/api/health/memory`);
      expect(resAlias.status).toBe(200);

      const dataAlias = await resAlias.json();
      expect(dataAlias).toHaveProperty('memoryUsage');
      expect(dataAlias.memoryUsage).toHaveProperty('heapUsed');
      expect(dataAlias.memoryUsage).toHaveProperty('heapTotal');
      expect(dataAlias.memoryUsage).toHaveProperty('rss');

      const resCanonical = await fetch(`${baseUrl}/health/memory`);
      expect(resCanonical.status).toBe(200);
      const dataCanonical = await resCanonical.json();
      expect(dataCanonical).toHaveProperty('memoryUsage');
    });

    it('responds cleanly to query parameters and fuzzing on health and status endpoints', async () => {
      const resHealth = await fetch(`${baseUrl}/api/health?probe=k8s-liveness&t=${Date.now()}`);
      expect(resHealth.status).toBe(200);
      const dataHealth = await resHealth.json();
      expect(dataHealth.status).toBe('ok');

      const resStatus = await fetch(
        `${baseUrl}/api/enterprise/status?check=true&foo=bar&nested=%7B%22a%22%3A1%7D`
      );
      expect(resStatus.status).toBe(200);
      const dataStatus = await resStatus.json();
      expect(dataStatus.status).toBe('ok');
    });

    it('handles HEAD requests gracefully on /api/health and /api/enterprise/status', async () => {
      const resHealthHead = await fetch(`${baseUrl}/api/health`, { method: 'HEAD' });
      expect(resHealthHead.status).toBe(200);

      const resStatusHead = await fetch(`${baseUrl}/api/enterprise/status`, { method: 'HEAD' });
      expect(resStatusHead.status).toBe(200);
    });
  });
});
