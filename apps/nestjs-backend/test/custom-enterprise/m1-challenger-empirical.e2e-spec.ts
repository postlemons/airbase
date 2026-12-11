import type { INestApplication } from '@nestjs/common';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@teable/db-main-prisma';
import type { Knex } from 'knex';
import { ClsModule } from 'nestjs-cls';

import { Events } from '../../src/event-emitter/events/event.enum';
import { CustomEnterpriseModule } from '../../src/features/custom-enterprise/custom-enterprise.module';
import { ActivepiecesWorkflowEngineService } from '../../src/features/custom-enterprise/services/activepieces-workflow-engine.service';
import { RecordRevisionService } from '../../src/features/custom-enterprise/services/record-revision.service';
import { ensureEnterpriseSchema, getTestDb } from './enterprise-test-helpers';

/**
 * Empirical Challenger Test Harness:
 * 1. Queue Worker Crashes & Stale Zombie Job Reclamation
 * 2. Record Revision Event Capturing, Concurrency, and Batch Handling
 */
describe('M1 Empirical Challenger: Queue Reaper & Revision Capturing', () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let db: Knex;
  let eventEmitter: EventEmitter2;
  let workflowEngine: ActivepiecesWorkflowEngineService;
  let revisionService: RecordRevisionService;

  let spaceId: string;
  let userId: string;
  const testBaseId = `base_challenger_${Date.now()}`;
  const testTableId = `tbl_challenger_${Date.now()}`;
  const testDbTable = `test_challenger_${Date.now()}`;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);

    const existingBase = await db('base').first();
    const existingSpace = await db('space').first();
    spaceId = existingBase?.space_id || existingSpace?.id || `spc_challenger_${Date.now()}`;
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
      order: 9991,
      created_by: userId,
    });

    moduleRef = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ wildcard: true }),
        ClsModule.forRoot({ global: true }),
        CustomEnterpriseModule,
      ],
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

    eventEmitter = moduleRef.get(EventEmitter2);
    workflowEngine = moduleRef.get(ActivepiecesWorkflowEngineService);
    revisionService = moduleRef.get(RecordRevisionService);

    // Disable auto polling so we control tick execution empirically
    workflowEngine.setAutoPoll(false);

    await db('table_meta').insert({
      id: testTableId,
      base_id: testBaseId,
      name: 'Challenger Records Table',
      db_table_name: testDbTable,
      version: 1,
      order: 1,
      created_by: userId,
    });

    await db.schema.createTable(testDbTable, (t) => {
      t.string('__id').primary();
      t.string('title');
      t.string('status');
      t.integer('score');
      t.timestamp('__created_time').defaultTo(db.fn.now());
    });
  });

  afterAll(async () => {
    if (workflowEngine) {
      workflowEngine.onModuleDestroy();
    }
    await db.schema.dropTableIfExists(testDbTable);
    await db('table_meta').where({ id: testTableId }).del();
    await db('custom_record_revisions').where({ base_id: testBaseId }).del();
    await db('custom_record_revisions').where({ table_id: testTableId }).del();
    await db('custom_automation_logs').where({ base_id: testBaseId }).del();
    await db('custom_automation_queue').where({ base_id: testBaseId }).del();
    await db('custom_workflows').where({ base_id: testBaseId }).del();
    await db('base').where({ id: testBaseId }).del();

    if (app) {
      await app.close();
    }
    await db.destroy();
  });

  // =========================================================================
  // Challenge Track 1: Queue Worker Crashes & Zombie Reclamation
  // =========================================================================
  describe('Queue Worker Crashes & Zombie Reclamation', () => {
    let dummyWorkflowId: string;

    beforeAll(async () => {
      const wf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Queue Challenger Workflow',
        triggerType: 'manual',
        flowActionRoot: {
          name: 'step_noop',
          displayName: 'No-Op Step',
          type: 'BRANCH',
          settings: { field: 'record.title', operator: '!=', value: '' },
        },
      });
      dummyWorkflowId = wf.id;
    });

    it('1.1: Deterministically marks jobs as FAILED when attempts >= max_attempts and locked_at is stale', async () => {
      const staleTime = new Date(Date.now() - 10 * 60 * 1000); // 10 minutes ago (threshold is 5m)

      // Insert Job A: attempts == max_attempts (3 == 3)
      const [jobA] = await db('custom_automation_queue')
        .insert({
          workflow_id: dummyWorkflowId,
          base_id: testBaseId,
          trigger_payload: JSON.stringify({ record: { id: 'rec_job_a' } }),
          status: 'PROCESSING',
          attempts: 3,
          max_attempts: 3,
          locked_at: staleTime,
          next_run_at: staleTime,
        })
        .returning('*');

      // Insert Job B: attempts > max_attempts (5 > 3)
      const [jobB] = await db('custom_automation_queue')
        .insert({
          workflow_id: dummyWorkflowId,
          base_id: testBaseId,
          trigger_payload: JSON.stringify({ record: { id: 'rec_job_b' } }),
          status: 'PROCESSING',
          attempts: 5,
          max_attempts: 3,
          locked_at: staleTime,
          next_run_at: staleTime,
        })
        .returning('*');

      // Insert Job C: max_attempts is NULL in DB (should default to 3), attempts = 3
      const [jobC] = await db('custom_automation_queue')
        .insert({
          workflow_id: dummyWorkflowId,
          base_id: testBaseId,
          trigger_payload: JSON.stringify({ record: { id: 'rec_job_c' } }),
          status: 'PROCESSING',
          attempts: 3,
          max_attempts: null,
          locked_at: staleTime,
          next_run_at: staleTime,
        })
        .returning('*');

      // Trigger the engine's reaper
      await workflowEngine.processNextPendingJobs(10);

      const refreshedA = await db('custom_automation_queue').where({ id: jobA.id }).first();
      const refreshedB = await db('custom_automation_queue').where({ id: jobB.id }).first();
      const refreshedC = await db('custom_automation_queue').where({ id: jobC.id }).first();

      expect(refreshedA.status).toBe('FAILED');
      expect(refreshedA.locked_at).toBeNull();
      expect(refreshedA.error_message).toBe('Stale job exceeded maximum retry attempts');

      expect(refreshedB.status).toBe('FAILED');
      expect(refreshedB.locked_at).toBeNull();
      expect(refreshedB.error_message).toBe('Stale job exceeded maximum retry attempts');

      expect(refreshedC.status).toBe('FAILED');
      expect(refreshedC.locked_at).toBeNull();
      expect(refreshedC.error_message).toBe('Stale job exceeded maximum retry attempts');
    });

    it('1.2: Does NOT reap active jobs whose locked_at is fresh (< 5 minutes ago)', async () => {
      const freshTime = new Date(Date.now() - 2 * 60 * 1000); // 2 minutes ago (< 5 min threshold)

      const [freshJob] = await db('custom_automation_queue')
        .insert({
          workflow_id: dummyWorkflowId,
          base_id: testBaseId,
          trigger_payload: JSON.stringify({ record: { id: 'rec_fresh' } }),
          status: 'PROCESSING',
          attempts: 3,
          max_attempts: 3,
          locked_at: freshTime,
          next_run_at: freshTime,
        })
        .returning('*');

      await workflowEngine.processNextPendingJobs(10);

      const checkFresh = await db('custom_automation_queue').where({ id: freshJob.id }).first();
      expect(checkFresh.status).toBe('PROCESSING');
      expect(checkFresh.error_message).toBeNull();

      // Clean up test row
      await db('custom_automation_queue').where({ id: freshJob.id }).del();
    });

    it('1.3: Reclaims stale jobs with attempts < max_attempts back into PROCESSING and increments attempts', async () => {
      const staleTime = new Date(Date.now() - 7 * 60 * 1000); // 7 minutes ago

      // Job crashed on attempt 1 of 3
      const [retryJob] = await db('custom_automation_queue')
        .insert({
          workflow_id: dummyWorkflowId,
          base_id: testBaseId,
          trigger_payload: JSON.stringify({ record: { title: 'Needs Retry' } }),
          status: 'PROCESSING',
          attempts: 1,
          max_attempts: 3,
          locked_at: staleTime,
          next_run_at: staleTime,
        })
        .returning('*');

      // Process pending/stale jobs
      await workflowEngine.processNextPendingJobs(10);

      const checkRetry = await db('custom_automation_queue').where({ id: retryJob.id }).first();

      // Because the job was claimed and executed, its attempts were incremented to 2,
      // and upon successful noop execution, its status became COMPLETED.
      expect(checkRetry.attempts).toBe(2);
      expect(checkRetry.status).toBe('COMPLETED');
    });

    it('1.4: Handles a full multi-crash lifecycle until terminal FAILED status', async () => {
      // Create a workflow with a step that always fails
      const failingWf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Failing Crash Workflow',
        triggerType: 'manual',
        flowActionRoot: {
          name: 'step_fail',
          displayName: 'Failing Step',
          type: 'AIRTABLE_SCRIPT',
          settings: {
            code: 'throw new Error("Worker unhandled crash simulation");',
          },
        },
      });

      // Insert job in PENDING with max_attempts = 3
      const [job] = await db('custom_automation_queue')
        .insert({
          workflow_id: failingWf.id,
          base_id: testBaseId,
          trigger_payload: JSON.stringify({ record: { id: 'rec_crash_loop' } }),
          status: 'PENDING',
          attempts: 0,
          max_attempts: 3,
          next_run_at: db.fn.now(),
        })
        .returning('*');

      // Turn 1: Process -> fails in executeJob -> updates to PENDING with backoff, attempts = 1
      await workflowEngine.processNextPendingJobs(5);
      let row = await db('custom_automation_queue').where({ id: job.id }).first();
      expect(row.status).toBe('PENDING');
      expect(row.attempts).toBe(1);

      // Force next_run_at to now for Turn 2
      await db('custom_automation_queue').where({ id: job.id }).update({ next_run_at: db.fn.now() });

      // Turn 2: Process -> fails -> updates to PENDING, attempts = 2
      await workflowEngine.processNextPendingJobs(5);
      row = await db('custom_automation_queue').where({ id: job.id }).first();
      expect(row.status).toBe('PENDING');
      expect(row.attempts).toBe(2);

      // Simulate a hard worker crash during Turn 3:
      // Status becomes PROCESSING, locked_at is stale (> 5m ago), attempts is 3
      await db('custom_automation_queue')
        .where({ id: job.id })
        .update({
          status: 'PROCESSING',
          attempts: 3,
          locked_at: new Date(Date.now() - 10 * 60 * 1000),
        });

      // Turn 3: Reaper runs
      await workflowEngine.processNextPendingJobs(5);
      row = await db('custom_automation_queue').where({ id: job.id }).first();

      // Deterministically marked as FAILED by reaper!
      expect(row.status).toBe('FAILED');
      expect(row.locked_at).toBeNull();
      expect(row.error_message).toBe('Stale job exceeded maximum retry attempts');
    });

    it('1.5: Concurrently reaps a batch of 15 zombie jobs without race conditions or locks', async () => {
      const staleTime = new Date(Date.now() - 15 * 60 * 1000);
      const zombieIds: string[] = [];

      for (let i = 0; i < 15; i++) {
        const [inserted] = await db('custom_automation_queue')
          .insert({
            workflow_id: dummyWorkflowId,
            base_id: testBaseId,
            trigger_payload: JSON.stringify({ record: { index: i } }),
            status: 'PROCESSING',
            attempts: 3,
            max_attempts: 3,
            locked_at: staleTime,
            next_run_at: staleTime,
          })
          .returning('*');
        zombieIds.push(inserted.id);
      }

      // Concurrently trigger 3 processNextPendingJobs calls simulating multi-worker poll
      await Promise.all([
        workflowEngine.processNextPendingJobs(10),
        workflowEngine.processNextPendingJobs(10),
        workflowEngine.processNextPendingJobs(10),
      ]);

      const results = await db('custom_automation_queue').whereIn('id', zombieIds);
      expect(results.length).toBe(15);
      for (const r of results) {
        expect(r.status).toBe('FAILED');
        expect(r.locked_at).toBeNull();
        expect(r.error_message).toBe('Stale job exceeded maximum retry attempts');
      }
    });
  });

  // =========================================================================
  // Challenge Track 2: Record Revision Event Capturing Reliability & Concurrency
  // =========================================================================
  describe('Record Revision Event Capturing Reliability & Concurrency', () => {
    it('2.1: Parses canonical Teable OpEvent formats (IChangeRecord with oldValue and newValue)', async () => {
      const recId = `rec_change_fmt_${Date.now()}`;

      // Insert physical record
      await db(testDbTable).insert({
        __id: recId,
        title: 'Draft Title',
        status: 'draft',
        score: 10,
      });

      // Emit canonical TABLE_RECORD_UPDATE with { oldValue, newValue } change map
      await eventEmitter.emitAsync(Events.TABLE_RECORD_UPDATE, {
        tableId: testTableId,
        record: {
          id: recId,
          fields: {
            title: { oldValue: 'Draft Title', newValue: 'Published Title' },
            status: { oldValue: 'draft', newValue: 'published' },
            score: { oldValue: 10, newValue: 100 },
          },
        },
        context: {
          user: { id: 'usr_author', email: 'author@enterprise.test' },
        },
      });

      await new Promise((r) => setTimeout(r, 150));

      const revisions = await db('custom_record_revisions').where({
        table_id: testTableId,
        record_id: recId,
        operation: 'UPDATE',
      });

      expect(revisions.length).toBe(1);
      const rev = revisions[0];
      expect(rev.user_id).toBe('usr_author');
      expect(rev.user_email).toBe('author@enterprise.test');
      expect(rev.base_id).toBe(testBaseId); // Resolved from table_meta

      const prevSnap =
        typeof rev.previous_snapshot === 'string'
          ? JSON.parse(rev.previous_snapshot)
          : rev.previous_snapshot;
      const newSnap =
        typeof rev.new_snapshot === 'string' ? JSON.parse(rev.new_snapshot) : rev.new_snapshot;
      const changed =
        typeof rev.changed_fields === 'string'
          ? JSON.parse(rev.changed_fields)
          : rev.changed_fields;

      expect(prevSnap).toEqual({
        title: 'Draft Title',
        status: 'draft',
        score: 10,
      });
      expect(newSnap).toEqual({
        title: 'Published Title',
        status: 'published',
        score: 100,
      });
      expect(changed).toEqual({
        title: 'Published Title',
        status: 'published',
        score: 100,
      });
    });

    it('2.2: Captures bulk record creation (array of records in single event)', async () => {
      const batchRecords = [
        { id: `rec_bulk_1_${Date.now()}`, fields: { title: 'Batch One', score: 1 } },
        { id: `rec_bulk_2_${Date.now()}`, fields: { title: 'Batch Two', score: 2 } },
        { id: `rec_bulk_3_${Date.now()}`, fields: { title: 'Batch Three', score: 3 } },
      ];

      await eventEmitter.emitAsync(Events.TABLE_RECORD_CREATE, {
        tableId: testTableId,
        records: batchRecords,
        context: {
          user: { id: 'usr_importer', email: 'importer@enterprise.test' },
        },
      });

      await new Promise((r) => setTimeout(r, 150));

      for (const rec of batchRecords) {
        const revs = await db('custom_record_revisions').where({
          table_id: testTableId,
          record_id: rec.id,
          operation: 'CREATE',
        });
        expect(revs.length).toBe(1);
        expect(revs[0].user_id).toBe('usr_importer');
        const snap =
          typeof revs[0].new_snapshot === 'string'
            ? JSON.parse(revs[0].new_snapshot)
            : revs[0].new_snapshot;
        expect(snap).toMatchObject(rec.fields);
      }
    });

    it('2.3: Captures bulk record deletion (array of recordIds in single event)', async () => {
      const deletedIds = [`rec_del_1_${Date.now()}`, `rec_del_2_${Date.now()}`];

      await eventEmitter.emitAsync(Events.TABLE_RECORD_DELETE, {
        tableId: testTableId,
        recordIds: deletedIds,
        context: {
          user: { id: 'usr_cleanup', email: 'cleanup@enterprise.test' },
        },
      });

      await new Promise((r) => setTimeout(r, 150));

      for (const id of deletedIds) {
        const revs = await db('custom_record_revisions').where({
          table_id: testTableId,
          record_id: id,
          operation: 'DELETE',
        });
        expect(revs.length).toBe(1);
        expect(revs[0].user_id).toBe('usr_cleanup');
      }
    });

    it('2.4: Survives rapid concurrent bursts without dropping events or deadlocking', async () => {
      const burstRecId = `rec_burst_${Date.now()}`;
      const burstCount = 10;

      // Fire 10 concurrent update events rapidly
      const promises = [];
      for (let i = 0; i < burstCount; i++) {
        promises.push(
          eventEmitter.emitAsync(Events.TABLE_RECORD_UPDATE, {
            tableId: testTableId,
            record: {
              id: burstRecId,
              fields: {
                title: `Burst Title ${i}`,
                score: i * 10,
              },
            },
            prevRecord: {
              id: burstRecId,
              fields: {
                title: `Burst Title ${i - 1}`,
                score: (i - 1) * 10,
              },
            },
            userId: `usr_burst_${i}`,
            userEmail: `burst_${i}@enterprise.test`,
          })
        );
      }

      await Promise.all(promises);
      await new Promise((r) => setTimeout(r, 300));

      const revisions = await db('custom_record_revisions').where({
        table_id: testTableId,
        record_id: burstRecId,
      });

      // All 10 revisions captured cleanly
      expect(revisions.length).toBe(burstCount);

      // Verify pagination API can query them
      const paginated = await revisionService.getRevisions(testTableId, burstRecId, 5, 0);
      expect(paginated.total).toBe(burstCount);
      expect(paginated.revisions.length).toBe(5);
    });

    it('2.5: Handles missing user and unresolvable tableId safely without crashing', async () => {
      // Missing user context
      await eventEmitter.emitAsync(Events.TABLE_RECORD_CREATE, {
        tableId: testTableId,
        record: { id: `rec_anon_${Date.now()}`, fields: { title: 'Anonymous Post' } },
      });

      // Completely non-existent tableId
      await eventEmitter.emitAsync(Events.TABLE_RECORD_CREATE, {
        tableId: 'tbl_completely_unknown',
        record: { id: `rec_phantom_${Date.now()}`, fields: { title: 'Phantom' } },
      });

      await new Promise((r) => setTimeout(r, 150));

      const anonRev = await db('custom_record_revisions')
        .where({ table_id: testTableId })
        .orderBy('created_at', 'desc')
        .first();

      expect(anonRev).toBeDefined();
      expect(anonRev.user_id).toBeNull();
      expect(anonRev.user_email).toBeNull();

      const phantomRev = await db('custom_record_revisions')
        .where({ table_id: 'tbl_completely_unknown' })
        .first();

      expect(phantomRev).toBeDefined();
      expect(phantomRev.base_id).toBe('default'); // Fallback base_id
    });

    it('2.6: Seamlessly reverts record state using captured revision snapshots', async () => {
      const revertRecId = `rec_revert_${Date.now()}`;

      // Insert initial physical row
      await db(testDbTable).insert({
        __id: revertRecId,
        title: 'Original State',
        status: 'open',
        score: 50,
      });

      // Capture initial CREATE revision
      const rev1 = await revisionService.createRevision({
        baseId: testBaseId,
        tableId: testTableId,
        recordId: revertRecId,
        operation: 'CREATE',
        newSnapshot: { title: 'Original State', status: 'open', score: 50 },
      });

      // Mutate physical row to corrupted / accidental state
      await db(testDbTable)
        .where({ __id: revertRecId })
        .update({ title: 'Damaged State', status: 'closed', score: 0 });

      // Execute revert back to rev1
      const revertRes = await revisionService.revertRecord(
        rev1.id,
        'usr_admin_revert',
        'admin@enterprise.test'
      );

      expect(revertRes.reverted).toBe(true);

      // Verify physical table was restored
      const restoredRow = await db(testDbTable).where({ __id: revertRecId }).first();
      expect(restoredRow.title).toBe('Original State');
      expect(restoredRow.status).toBe('open');
      expect(restoredRow.score).toBe(50);

      // Verify audit trail logged REVERT operation
      const revertLog = await db('custom_record_revisions')
        .where({
          table_id: testTableId,
          record_id: revertRecId,
          operation: 'REVERT',
        })
        .first();

      expect(revertLog).toBeDefined();
      expect(revertLog.user_id).toBe('usr_admin_revert');
      expect(revertLog.user_email).toBe('admin@enterprise.test');
    });
  });
});
