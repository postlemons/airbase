import type { Knex } from 'knex';
import {
  getTestDb,
  ensureEnterpriseSchema,
} from './enterprise-test-helpers';
import { EnterpriseDbService } from '../../src/features/custom-enterprise/database/enterprise-db.service';
import { TeamsService } from '../../src/features/custom-enterprise/services/teams.service';
import { EnterpriseRlsService } from '../../src/features/custom-enterprise/services/enterprise-rls.service';
import { InterfacesService } from '../../src/features/custom-enterprise/services/interfaces.service';
import { RecordRevisionService } from '../../src/features/custom-enterprise/services/record-revision.service';
import { BaseSnapshotService } from '../../src/features/custom-enterprise/services/base-snapshot.service';
import { ActivepiecesWorkflowEngineService } from '../../src/features/custom-enterprise/services/activepieces-workflow-engine.service';
import { LlmProvidersService } from '../../src/features/custom-enterprise/services/llm-providers.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  BadGatewayException,
} from '@nestjs/common';

describe('Adversarial Security, Concurrency & System Hardening (e2e)', () => {
  let db: Knex;
  let enterpriseDb: EnterpriseDbService;
  let teamsService: TeamsService;
  let rlsService: EnterpriseRlsService;
  let interfacesService: InterfacesService;
  let revisionsService: RecordRevisionService;
  let snapshotService: BaseSnapshotService;
  let workflowEngine: ActivepiecesWorkflowEngineService;
  let llmService: LlmProvidersService;

  let testBaseId = `base_adv_${Date.now()}`;
  const testTableId = `tbl_adv_${Date.now()}`;
  const testDbTable = `test_adv_records_${Date.now()}`;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);

    const existingBase = await db('base').first();
    if (existingBase) {
      testBaseId = existingBase.id;
    }

    enterpriseDb = new EnterpriseDbService(db);
    teamsService = new TeamsService(enterpriseDb);
    rlsService = new EnterpriseRlsService(enterpriseDb, teamsService);
    interfacesService = new InterfacesService(enterpriseDb);
    revisionsService = new RecordRevisionService(enterpriseDb);
    snapshotService = new BaseSnapshotService(enterpriseDb);
    workflowEngine = new ActivepiecesWorkflowEngineService(enterpriseDb);
    workflowEngine.setAutoPoll(false);
    llmService = new LlmProvidersService(enterpriseDb);

    // Create test physical table
    await db.schema.createTable(testDbTable, (t) => {
      t.string('__id').primary();
      t.string('col_name');
      t.string('col_status');
    });

    // Register table in table_meta
    await db('table_meta')
      .insert({
        id: testTableId,
        base_id: testBaseId,
        name: 'Adversarial Test Table',
        db_table_name: testDbTable,
        order: 0,
        version: 1,
        created_by: 'usr_adv_test',
      })
      .onConflict('id')
      .ignore();

    // Register test field
    await db('field')
      .insert({
        id: 'fld_adv_name',
        table_id: testTableId,
        name: 'Name',
        type: 'singleLineText',
        cell_value_type: 'string',
        db_field_type: 'text',
        db_field_name: 'col_name',
        order: 0,
        version: 1,
        created_by: 'usr_adv_test',
      })
      .onConflict('id')
      .ignore();
  });

  afterAll(async () => {
    workflowEngine.onModuleDestroy();
    await db.schema.dropTableIfExists(testDbTable);
    await db('field').where({ table_id: testTableId }).del();
    await db('table_meta').where({ id: testTableId }).del();
    await db('custom_access_policies').where({ base_id: testBaseId }).del();
    await db('custom_interfaces').where({ base_id: testBaseId }).del();
    await db('custom_record_revisions').where({ table_id: testTableId }).del();
    await db('custom_automation_logs').where({ base_id: testBaseId }).del();
    await db('custom_automation_queue').where({ base_id: testBaseId }).del();
    await db('custom_workflows').where({ base_id: testBaseId }).del();
    await db('custom_teams').where('name', 'like', 'adv_team_%').del();
    await db.destroy();
  });

  describe('1. Team Hierarchy: Indirect Cycle Detection & Validation', () => {
    it('prevents indirect circular team loops (A -> B -> C -> A)', async () => {
      const teamA = await teamsService.createTeam({ name: 'adv_team_A' });
      const teamB = await teamsService.createTeam({ name: 'adv_team_B', parentTeamId: teamA.id });
      const teamC = await teamsService.createTeam({ name: 'adv_team_C', parentTeamId: teamB.id });

      // Attempting to make Team A a child of Team C creates cycle A -> B -> C -> A
      await expect(
        teamsService.updateTeam(teamA.id, { parentTeamId: teamC.id })
      ).rejects.toThrow(BadRequestException);

      // Attempting to assign a non-existent parent team should reject
      await expect(
        teamsService.updateTeam(teamA.id, { parentTeamId: '00000000-0000-0000-0000-000000000000' })
      ).rejects.toThrow();
    });
  });

  describe('2. Enterprise RLS: Base Deny & Unknown Column Whitelisting', () => {
    it('enforces base-level deny policy in wrapView', async () => {
      // Create a base-level deny policy for user
      const testUserId = `usr_base_denied_${Date.now()}`;
      await rlsService.createPolicy({
        baseId: testBaseId,
        targetType: 'base',
        targetId: testBaseId,
        principalType: 'user',
        principalId: testUserId,
        canView: false,
      });

      const qb = db(testDbTable).select('*');
      await expect(
        rlsService.wrapView(testTableId, qb, { id: testUserId, isAdmin: false })
      ).rejects.toThrow(ForbiddenException);
    });

    it('safely ignores unmapped or deleted fieldIds without crashing with SQL error', async () => {
      const testUserId = `usr_rls_safe_${Date.now()}`;
      await rlsService.createPolicy({
        baseId: testBaseId,
        targetType: 'table',
        targetId: testTableId,
        principalType: 'user',
        principalId: testUserId,
        canView: true,
        rlsFilter: {
          conjunction: 'and',
          filterSet: [
            { fieldId: 'fld_non_existent_column', operator: 'is', value: 'secret' },
            { fieldId: 'fld_adv_name', operator: 'is', value: 'AllowedName' },
          ],
        },
      });

      const qb = db(testDbTable).select('*');
      const result = await rlsService.wrapView(testTableId, qb, { id: testUserId, isAdmin: false });
      // Executing the query should NOT throw PostgreSQL 42703 column does not exist
      const querySql = result.builder.toQuery();
      expect(querySql).toContain('col_name');
      expect(querySql).not.toContain('fld_non_existent_column');
      await expect(result.builder).resolves.toBeDefined();
    });
  });

  describe('3. Interfaces Concurrency: Slug Race Condition Catching', () => {
    it('translates Postgres duplicate key 23505 to ConflictException 409', async () => {
      const slug = `adv-slug-${Date.now()}`;
      await interfacesService.createInterface({
        baseId: testBaseId,
        slug,
        name: 'First Interface',
      });

      // Direct concurrent insert simulation
      await expect(
        interfacesService.createInterface({
          baseId: testBaseId,
          slug,
          name: 'Duplicate Slug Interface',
        })
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('4. Record Revisions: CREATE Rollback & Schema Drift', () => {
    it('deletes physical record when reverting a CREATE revision', async () => {
      const recId = `rec_adv_create_${Date.now()}`;
      await db(testDbTable).insert({
        __id: recId,
        col_name: 'To Be Reverted',
        col_status: 'Active',
      });

      const rev = await revisionsService.createRevision({
        baseId: testBaseId,
        tableId: testTableId,
        recordId: recId,
        operation: 'CREATE',
        previousSnapshot: {},
        newSnapshot: { __id: recId, col_name: 'To Be Reverted', col_status: 'Active' },
      });

      const revertResult = await revisionsService.revertRecord(rev.id, undefined, undefined, true);
      expect(revertResult.reverted).toBe(true);

      const check = await db(testDbTable).where({ __id: recId }).first();
      expect(check).toBeUndefined();
    });

    it('safely filters out non-existent snapshot columns during revert', async () => {
      const recId = `rec_adv_drift_${Date.now()}`;
      await db(testDbTable).insert({
        __id: recId,
        col_name: 'Initial State',
        col_status: 'Active',
      });

      const rev = await revisionsService.createRevision({
        baseId: testBaseId,
        tableId: testTableId,
        recordId: recId,
        operation: 'UPDATE',
        previousSnapshot: { __id: recId, col_name: 'Initial State', dropped_col: 'old_value' },
        newSnapshot: { __id: recId, col_name: 'Updated State' },
      });

      // Revert should not crash when restoring dropped_col
      const revertResult = await revisionsService.revertRecord(rev.id, undefined, undefined, true);
      expect(revertResult.reverted).toBe(true);
      const restored = await db(testDbTable).where({ __id: recId }).first();
      expect(restored.col_name).toBe('Initial State');
    });
  });

  describe('5. Base Snapshot: Corrupt Archive Safety', () => {
    it('rejects corrupted snapshot archive with BadRequestException', async () => {
      // Mock S3 client to return corrupted bytes
      snapshotService.setS3Client({
        send: async (cmd: any) => {
          if (cmd.constructor.name === 'GetObjectCommand') {
            return {
              Body: {
                transformToByteArray: async () => Buffer.from('NOT_A_VALID_GZIP_ARCHIVE'),
              },
            };
          }
          return {};
        },
      } as any);

      // Create snapshot record
      const [snap] = await db('custom_base_snapshots')
        .insert({
          base_id: testBaseId,
          name: 'Corrupt Snapshot',
          r2_object_key: 'snapshots/corrupt.json.gz',
        })
        .returning('*');

      await expect(snapshotService.restoreBaseSnapshot(snap.id)).rejects.toThrow(
        BadRequestException
      );
    });
  });

  describe('6. Zero-Redis Queue: Atomic Claim & Crash Poison-Pill Prevention', () => {
    it('increments attempts upon claiming so worker crashes do not loop infinitely', async () => {
      const wf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        name: 'Crash Test Workflow',
        triggerType: 'MANUAL',
        flowActionRoot: {
          name: 'step1',
          displayName: 'Step 1',
          type: 'BRANCH',
          settings: { field: 'trigger.value', operator: '=', value: 'test' },
        },
      });

      const [job] = await db('custom_automation_queue')
        .insert({
          workflow_id: wf.id,
          base_id: testBaseId,
          trigger_payload: JSON.stringify({ value: 'test' }),
          status: 'PENDING',
          attempts: 0,
          next_run_at: db.fn.now(),
        })
        .returning('*');

      // Process pending jobs
      await workflowEngine.processNextPendingJobs(1);

      // Verify that claimed job in DB had its attempts incremented
      const updatedJob = await db('custom_automation_queue').where({ id: job.id }).first();
      expect(updatedJob.attempts).toBeGreaterThanOrEqual(1);
    });
  });

  describe('7. LLM Providers: Network Error & Timeout Handling', () => {
    it('converts network fetch failure into BadGatewayException instead of 500 error', async () => {
      const provider = await llmService.createProvider({
        provider: 'ollama',
        name: 'Unreachable Provider',
        defaultModel: 'llama3',
        baseUrl: 'http://127.0.0.1:59999', // Non-existent port
        apiKey: 'real-sk-key', // bypasses test mock prefix
      });

      await expect(
        llmService.generateCompletion(provider.id, { prompt: 'Hello' })
      ).rejects.toThrow(BadGatewayException);
    });
  });

  describe('8. RecordRevisionService: Schema Drift & Transactional Integrity', () => {
    it('throws BadRequestException and preserves physical record when revision snapshot fields no longer exist', async () => {
      // Seed physical row
      const recordId = 'rec_drift_1';
      await db(testDbTable).insert({
        __id: recordId,
        col_name: 'Original Name',
        col_status: 'Active',
      });

      // Create a revision with fields that do not match active physical columns
      const [driftRev] = await db('custom_record_revisions')
        .insert({
          base_id: testBaseId,
          table_id: testTableId,
          record_id: recordId,
          operation: 'UPDATE',
          previous_snapshot: JSON.stringify({ old_dropped_col: 'Old Value' }),
          new_snapshot: JSON.stringify({ old_dropped_col: 'New Value' }),
          changed_fields: JSON.stringify({ old_dropped_col: 'New Value' }),
        })
        .returning('*');

      // Attempting to revert must throw BadRequestException rather than deleting the record
      await expect(
        revisionsService.revertRecord(driftRev.id, { actingUserId: 'usr_admin' })
      ).rejects.toThrow(BadRequestException);

      // Verify physical record was NOT deleted
      const recordAfter = await db(testDbTable).where({ __id: recordId }).first();
      expect(recordAfter).toBeDefined();
      expect(recordAfter.col_name).toBe('Original Name');
    });
  });

  describe('9. Activepieces Queue: Runtime Error Handling & Lock Release', () => {
    it('gracefully catches script execution errors, sets error_message and releases lock without hanging in PROCESSING', async () => {
      const wf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        name: 'Runtime Error Test WF',
        triggerType: 'MANUAL',
        flowActionRoot: {
          name: 'failing_script',
          displayName: 'Failing Script',
          type: 'AIRTABLE_SCRIPT',
          settings: {
            code: `throw new Error('Fatal deliberate error in sandbox');`,
          },
        },
      });

      const [failingJob] = await db('custom_automation_queue')
        .insert({
          workflow_id: wf.id,
          base_id: testBaseId,
          trigger_payload: JSON.stringify({ test: true }),
          status: 'PENDING',
          attempts: 0,
          next_run_at: db.fn.now(),
        })
        .returning('*');

      // Process pending jobs - must not throw uncaught error
      const processed = await workflowEngine.processNextPendingJobs(1);
      expect(processed).toBe(1);

      // Verify job was transitioned with error message and lock released
      const updatedJob = await db('custom_automation_queue').where({ id: failingJob.id }).first();
      expect(updatedJob.error_message).toContain('Fatal deliberate error in sandbox');
      expect(updatedJob.locked_at).toBeNull();
      expect(updatedJob.attempts).toBe(1);
    });
  });
});
