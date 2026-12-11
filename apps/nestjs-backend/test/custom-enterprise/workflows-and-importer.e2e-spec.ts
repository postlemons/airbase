import type { Knex } from 'knex';
import {
  getTestDb,
  ensureEnterpriseSchema,
} from './enterprise-test-helpers';
import { EnterpriseDbService } from '../../src/features/custom-enterprise/database/enterprise-db.service';
import { AirtableMigratorService } from '../../src/features/custom-enterprise/services/airtable-migrator.service';
import {
  ActivepiecesWorkflowEngineService,
  FlowActionNode,
} from '../../src/features/custom-enterprise/services/activepieces-workflow-engine.service';
import { WorkflowTriggerListener } from '../../src/features/custom-enterprise/listeners/workflow-trigger.listener';

describe('Airtable Importer & Activepieces Workflow Engine (e2e)', () => {
  let db: Knex;
  let enterpriseDb: EnterpriseDbService;
  let airtableMigrator: AirtableMigratorService;
  let workflowEngine: ActivepiecesWorkflowEngineService;
  let triggerListener: WorkflowTriggerListener;

  let testBaseId = `base_wf_${Date.now()}`;
  const testTableId = `tbl_wf_${Date.now()}`;
  const testDbTable = `test_wf_records_${Date.now()}`;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);

    const existingBase = await db('base').first();
    if (existingBase) {
      testBaseId = existingBase.id;
    }

    enterpriseDb = new EnterpriseDbService(db);
    airtableMigrator = new AirtableMigratorService(enterpriseDb);
    workflowEngine = new ActivepiecesWorkflowEngineService(enterpriseDb);
    workflowEngine.setAutoPoll(false); // Controlled execution in tests
    triggerListener = new WorkflowTriggerListener(workflowEngine, enterpriseDb);

    // Setup physical table for testing
    await db.schema.createTable(testDbTable, (t) => {
      t.string('__id').primary();
      t.string('title');
      t.string('status');
      t.integer('amount');
    });

    await db('table_meta')
      .insert({
        id: testTableId,
        base_id: testBaseId,
        name: 'Test Workflow Table',
        db_table_name: testDbTable,
        order: 0,
        version: 1,
        created_by: 'usr_test',
      })
      .onConflict('id')
      .ignore();
  });

  afterAll(async () => {
    await db.schema.dropTableIfExists(testDbTable);
    await db('table_meta').where({ id: testTableId }).del();
    await db('custom_automation_logs').where({ base_id: testBaseId }).del();
    await db('custom_automation_queue').where({ base_id: testBaseId }).del();
    await db('custom_workflows').where({ base_id: testBaseId }).del();
    await db('custom_field_enhancements').where('table_id', 'like', 'tbl_at_%').del();
    await db('table_meta').where('id', 'like', 'tbl_at_%').del();
    workflowEngine.onModuleDestroy();
    await db.destroy();
  });

  describe('Milestone 5: Airtable Importer', () => {
    it('maps all standard and specialized Airtable field types', () => {
      expect(airtableMigrator.mapAirtableTypeToTeable('singleLineText')).toEqual({
        type: 'singleLineText',
      });
      expect(airtableMigrator.mapAirtableTypeToTeable('email')).toEqual({
        type: 'singleLineText',
        subtype: 'email',
      });
      expect(airtableMigrator.mapAirtableTypeToTeable('url')).toEqual({
        type: 'singleLineText',
        subtype: 'url',
      });
      expect(airtableMigrator.mapAirtableTypeToTeable('phoneNumber')).toEqual({
        type: 'singleLineText',
        subtype: 'phone',
      });
      expect(airtableMigrator.mapAirtableTypeToTeable('barcode')).toEqual({
        type: 'singleLineText',
        subtype: 'barcode',
      });
      expect(airtableMigrator.mapAirtableTypeToTeable('percent')).toEqual({
        type: 'number',
        subtype: 'progress',
      });
      expect(airtableMigrator.mapAirtableTypeToTeable('duration')).toEqual({
        type: 'number',
        subtype: 'duration',
      });
      expect(airtableMigrator.mapAirtableTypeToTeable('multipleRecordLinks')).toEqual({
        type: 'link',
      });
      expect(airtableMigrator.mapAirtableTypeToTeable('multipleAttachments')).toEqual({
        type: 'attachment',
      });
    });

    it('imports Airtable schema and records via simulated API crawler', async () => {
      const mockTables = [
        {
          id: 'tblCust123',
          name: 'Customers',
          fields: [
            { id: 'fldName', name: 'Name', type: 'singleLineText' },
            { id: 'fldMail', name: 'Email', type: 'email' },
            { id: 'fldSite', name: 'Website', type: 'url' },
            { id: 'fldPhone', name: 'Phone', type: 'phoneNumber' },
          ],
        },
      ];

      const mockRecords = [
        { id: 'rec001', fields: { Name: 'Alice', Email: 'alice@corp.io', Website: 'https://alice.io' } },
        { id: 'rec002', fields: { Name: 'Bob', Email: 'bob@corp.io', Phone: '+15551234567' } },
      ];

      // Custom mock fetch implementation
      const customFetch: typeof fetch = (async (url: string | URL) => {
        const urlStr = url.toString();
        if (urlStr.includes('/meta/bases/')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ tables: mockTables }),
          } as Response;
        }
        if (urlStr.includes('/tblCust123')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ records: mockRecords }),
          } as Response;
        }
        return { ok: false, status: 404, statusText: 'Not Found' } as Response;
      }) as any;

      const result = await airtableMigrator.importAirtableBase(
        {
          airtablePat: 'pat_test_key_xyz',
          airtableBaseId: 'appTestBase123',
          targetBaseId: testBaseId,
        },
        undefined,
        undefined,
        customFetch
      );

      expect(result.importedTables).toBe(1);
      expect(result.importedRecords).toBe(2);
      expect(result.tableIdMap['tblCust123']).toBe('tbl_at_tblcust123');

      // Verify specialized subtypes persisted in custom_field_enhancements
      const enhancements = await db('custom_field_enhancements').where({
        table_id: 'tbl_at_tblcust123',
      });
      const subtypeMap = new Map(enhancements.map((e) => [e.field_id, e.subtype]));
      expect(subtypeMap.get('fldMail')).toBe('email');
      expect(subtypeMap.get('fldSite')).toBe('url');
      expect(subtypeMap.get('fldPhone')).toBe('phone');

      // Verify table metadata registered in table_meta
      const tableMeta = await db('table_meta').where({ id: 'tbl_at_tblcust123' }).first();
      expect(tableMeta).toBeDefined();
      expect(tableMeta.name).toBe('Customers');
    });
  });

  describe('Milestone 6: Activepieces Workflow DAG Engine (Zero-Redis)', () => {
    let branchWorkflowId: string;

    it('creates a workflow with BRANCH action node and enqueues trigger', async () => {
      const flowTree: FlowActionNode = {
        name: 'check_urgency',
        displayName: 'Check Urgency',
        type: 'BRANCH',
        settings: {
          field: 'record.status',
          operator: '==',
          value: 'URGENT',
        },
        onTrueAction: {
          name: 'urgent_branch_step',
          displayName: 'Mark High Priority',
          type: 'BRANCH',
          settings: { field: 'record.amount', operator: 'gt', value: 100 },
        },
        onFalseAction: {
          name: 'standard_branch_step',
          displayName: 'Log Normal',
          type: 'BRANCH',
          settings: { field: 'record.status', operator: '==', value: 'NORMAL' },
        },
      };

      const workflow = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Urgent Task Router',
        triggerType: 'record.created',
        flowActionRoot: flowTree,
      });

      branchWorkflowId = workflow.id;
      expect(workflow.id).toBeDefined();
      expect(workflow.name).toBe('Urgent Task Router');

      // Enqueue job via trigger
      const enqueuedCount = await workflowEngine.enqueueWorkflowTrigger(
        testBaseId,
        testTableId,
        'record.created',
        { record: { id: 'rec_101', status: 'URGENT', amount: 500 } }
      );
      expect(enqueuedCount).toBe(1);

      // Verify pending job in custom_automation_queue
      const pendingJobs = await db('custom_automation_queue').where({
        workflow_id: branchWorkflowId,
        status: 'PENDING',
      });
      expect(pendingJobs).toHaveLength(1);
    });

    it('processes queue using FOR UPDATE SKIP LOCKED and writes execution log', async () => {
      // Process pending job
      const processedCount = await workflowEngine.processNextPendingJobs(5);
      expect(processedCount).toBeGreaterThanOrEqual(1);

      // Verify job status updated to COMPLETED
      const completedJobs = await db('custom_automation_queue').where({
        workflow_id: branchWorkflowId,
        status: 'COMPLETED',
      });
      expect(completedJobs).toHaveLength(1);

      // Verify log entry in custom_automation_logs
      const logs = await workflowEngine.getAutomationLogs(branchWorkflowId);
      expect(logs).toHaveLength(1);
      expect(logs[0].status).toBe('SUCCESS');
      expect(logs[0].stepResults['check_urgency']?.branchEvaluated).toBe(true);
      expect(logs[0].stepResults['urgent_branch_step']?.branchEvaluated).toBe(true);
    });

    it('executes LOOP_ON_ITEMS and collects iteration metrics', async () => {
      const loopTree: FlowActionNode = {
        name: 'loop_line_items',
        displayName: 'Process Line Items',
        type: 'LOOP_ON_ITEMS',
        settings: { itemsPath: 'record.items' },
        firstLoopAction: {
          name: 'log_item',
          displayName: 'Item Step',
          type: 'BRANCH',
          settings: { field: 'loop.item.qty', operator: 'gt', value: 0 },
        },
      };

      const loopWf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        name: 'Line Items Processor',
        triggerType: 'manual',
        flowActionRoot: loopTree,
      });

      await workflowEngine.enqueueWorkflowTrigger(testBaseId, 'tbl_none', 'manual', {
        record: {
          id: 'rec_order_99',
          items: [{ sku: 'A', qty: 2 }, { sku: 'B', qty: 5 }, { sku: 'C', qty: 1 }],
        },
      });

      await workflowEngine.processNextPendingJobs(1);

      const logs = await workflowEngine.getAutomationLogs(loopWf.id);
      expect(logs[0].status).toBe('SUCCESS');
      expect(logs[0].stepResults['loop_line_items']?.iterations).toBe(3);
    });

    it('executes AIRTABLE_SCRIPT in sandbox with input.config() and output.set()', async () => {
      // Seed physical row
      await db(testDbTable).del();
      await db(testDbTable).insert({
        __id: 'rec_script_1',
        title: 'Draft Invoice',
        status: 'PENDING',
        amount: 250,
      });

      const scriptTree: FlowActionNode = {
        name: 'airtable_script_node',
        displayName: 'Run Calculation Script',
        type: 'AIRTABLE_SCRIPT',
        settings: {
          inputVariables: { taxRate: 0.1 },
          code: `
            const cfg = input.config();
            const tax = cfg.amount * cfg.taxRate;
            const total = cfg.amount + tax;
            output.set('calculatedTotal', total);
            output.set('tax', tax);
            console.log('Processed total:', total);
          `,
        },
      };

      const scriptWf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        name: 'Invoice Tax Calculator',
        triggerType: 'record.created',
        flowActionRoot: scriptTree,
      });

      await workflowEngine.enqueueWorkflowTrigger(testBaseId, testTableId, 'record.created', {
        record: { id: 'rec_script_1', amount: 250 },
      });

      await workflowEngine.processNextPendingJobs(10);

      const logs = await workflowEngine.getAutomationLogs(scriptWf.id);
      expect(logs[0].status).toBe('SUCCESS');
      expect(logs[0].stepResults['airtable_script_node']?.calculatedTotal).toBe(275);
      expect(logs[0].stepResults['airtable_script_node']?.tax).toBe(25);
      expect(logs[0].consoleOutput).toContain('Processed total: 275');
    });

    it('enqueues workflow trigger via WorkflowTriggerListener event handler', async () => {
      const listenerWf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Event Listener Test Workflow',
        triggerType: 'record.created',
        flowActionRoot: {
          name: 'noop',
          displayName: 'No-Op',
          type: 'BRANCH',
          settings: { field: 'record.title', operator: '!=', value: '' },
        },
      });

      // Fire @OnEvent('record.create')
      await triggerListener.handleRecordCreate({
        baseId: testBaseId,
        tableId: testTableId,
        record: { id: 'rec_event_1', title: 'New Customer Record' },
      });

      const pending = await db('custom_automation_queue').where({
        workflow_id: listenerWf.id,
        status: 'PENDING',
      });
      expect(pending).toHaveLength(1);
    });

    it('resolves baseId from table_meta when baseId is omitted in RecordCreateEvent', async () => {
      const listenerWf2 = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Omitted BaseId Event Listener Test',
        triggerType: 'record.created',
        flowActionRoot: {
          name: 'noop',
          displayName: 'No-Op',
          type: 'BRANCH',
          settings: { field: 'record.title', operator: '!=', value: '' },
        },
      });

      // Fire event with only tableId (standard core RecordCreateEvent shape)
      await triggerListener.handleRecordCreate({
        tableId: testTableId,
        record: { id: 'rec_event_no_base', title: 'No BaseId Record' },
      });

      const pending = await db('custom_automation_queue').where({
        workflow_id: listenerWf2.id,
        status: 'PENDING',
      });
      expect(pending).toHaveLength(1);
      expect(pending[0].base_id).toBe(testBaseId);
    });

    it('enqueues record.deleted workflow trigger via WorkflowTriggerListener', async () => {
      const deleteWf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Delete Event Listener Test',
        triggerType: 'record.deleted',
        flowActionRoot: {
          name: 'noop',
          displayName: 'No-Op',
          type: 'BRANCH',
          settings: { field: 'recordId', operator: '!=', value: '' },
        },
      });

      await triggerListener.handleRecordDelete({
        tableId: testTableId,
        recordId: 'rec_event_to_delete',
      });

      const pending = await db('custom_automation_queue').where({
        workflow_id: deleteWf.id,
        status: 'PENDING',
      });
      expect(pending).toHaveLength(1);
      expect(pending[0].base_id).toBe(testBaseId);
    });

    it('executes TEABLE_RECORD_MUTATION with operation DELETE', async () => {
      // Seed a record in testDbTable
      await db(testDbTable).insert({
        __id: 'rec_to_mutate_del',
        title: 'Delete Me Later',
        status: 'Active',
        amount: 100,
      });

      const deleteMutationWf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Mutation Delete WF',
        triggerType: 'manual',
        flowActionRoot: {
          name: 'del_node',
          displayName: 'Delete Node',
          type: 'TEABLE_RECORD_MUTATION',
          settings: {
            targetTableId: testTableId,
            operation: 'DELETE',
            recordId: '{{record.targetId}}',
          },
        },
      });

      await workflowEngine.enqueueWorkflowTrigger(testBaseId, testTableId, 'manual', {
        record: { targetId: 'rec_to_mutate_del' },
      });

      let processed = 0;
      do {
        processed = await workflowEngine.processNextPendingJobs(10);
      } while (processed > 0);

      const found = await db(testDbTable).where({ __id: 'rec_to_mutate_del' }).first();
      expect(found).toBeUndefined();
    });

    it('recovers and executes orphaned jobs stuck in PROCESSING due to worker crash', async () => {
      const crashWf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Crash Recovery Test Workflow',
        triggerType: 'manual',
        flowActionRoot: {
          name: 'recovered_step',
          displayName: 'Recovered Step',
          type: 'BRANCH',
          settings: { field: 'record.recovered', operator: '==', value: true },
        },
      });

      // Insert an orphaned job simulate crash 10 minutes ago
      const [staleJob] = await db('custom_automation_queue')
        .insert({
          workflow_id: crashWf.id,
          base_id: testBaseId,
          trigger_payload: JSON.stringify({ record: { recovered: true } }),
          status: 'PROCESSING',
          locked_at: new Date(Date.now() - 10 * 60 * 1000), // 10 minutes ago
          next_run_at: new Date(Date.now() - 10 * 60 * 1000),
        })
        .returning('*');

      // Run queue processing
      const processed = await workflowEngine.processNextPendingJobs(10);
      expect(processed).toBeGreaterThanOrEqual(1);

      // Verify stale job was recovered and completed
      const updatedJob = await db('custom_automation_queue').where({ id: staleJob.id }).first();
      expect(updatedJob.status).toBe('COMPLETED');

      // Verify log entry was created
      const logs = await workflowEngine.getAutomationLogs(crashWf.id);
      expect(logs).toHaveLength(1);
      expect(logs[0].status).toBe('SUCCESS');
    });

    it('prunes old automation logs based on retention cutoff', async () => {
      const pruneWf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        name: 'Prune Retention WF',
        triggerType: 'manual',
        flowActionRoot: {
          name: 'noop',
          displayName: 'No-Op',
          type: 'BRANCH',
          settings: { field: 'v', operator: '=', value: '1' },
        },
      });

      // Seed an old log and a recent log
      const [oldLog] = await db('custom_automation_logs')
        .insert({
          workflow_id: pruneWf.id,
          base_id: testBaseId,
          status: 'SUCCESS',
          executed_at: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000), // 40 days ago
        })
        .returning('*');

      const [recentLog] = await db('custom_automation_logs')
        .insert({
          workflow_id: pruneWf.id,
          base_id: testBaseId,
          status: 'SUCCESS',
          executed_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000), // 5 days ago
        })
        .returning('*');

      const prunedCount = await workflowEngine.pruneOldAutomationLogs(30);
      expect(prunedCount).toBeGreaterThanOrEqual(1);

      const oldFound = await db('custom_automation_logs').where({ id: oldLog.id }).first();
      expect(oldFound).toBeUndefined();

      const recentFound = await db('custom_automation_logs').where({ id: recentLog.id }).first();
      expect(recentFound).toBeDefined();
    });

    it('gracefully returns 0 on empty queue without opening unnecessary transactions', async () => {
      // Clear queue for this base
      await db('custom_automation_queue').where({ base_id: testBaseId }).del();
      const processed = await workflowEngine.processNextPendingJobs(5);
      expect(processed).toBe(0);
    });

    it('safely handles circular step outputs without crashing workflow execution or logging', async () => {
      const circularWf = await workflowEngine.createWorkflow({
        baseId: testBaseId,
        tableId: testTableId,
        name: 'Circular Output Workflow',
        triggerType: 'manual',
        flowActionRoot: {
          name: 'script_circular',
          displayName: 'Script with Circular Obj',
          type: 'AIRTABLE_SCRIPT',
          settings: {
            code: `
              const obj = { name: 'cyclic' };
              obj.self = obj;
              output.set('data', obj);
            `,
          },
        },
      });

      await workflowEngine.enqueueWorkflowTrigger(testBaseId, testTableId, 'manual', {
        record: { id: 'rec_circ_1' },
      });

      await workflowEngine.processNextPendingJobs(5);

      const logs = await workflowEngine.getAutomationLogs(circularWf.id);
      expect(logs).toHaveLength(1);
      expect(logs[0].status).toBe('SUCCESS');
      expect(logs[0].stepResults['script_circular']?.data?.self).toBe('[Circular]');
    });
  });
});
