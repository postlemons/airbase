import type { Knex } from 'knex';
import { getTestDb, ensureEnterpriseSchema } from './enterprise-test-helpers';

/**
 * Record Revision Management logic simulating RecordRevisionService (Spec §4.1)
 */
export class RecordRevisionServiceHelper {
  constructor(private readonly db: Knex) {}

  async logRevision(params: {
    baseId: string;
    tableId: string;
    recordId: string;
    userId: string;
    userEmail: string;
    operation: 'CREATE' | 'UPDATE' | 'DELETE' | 'REVERT';
    previousSnapshot?: Record<string, any>;
    newSnapshot?: Record<string, any>;
    changedFields?: Record<string, any>;
  }) {
    const [revision] = await this.db('custom_record_revisions')
      .insert({
        base_id: params.baseId,
        table_id: params.tableId,
        record_id: params.recordId,
        user_id: params.userId,
        user_email: params.userEmail,
        operation: params.operation,
        previous_snapshot: JSON.stringify(params.previousSnapshot || {}),
        new_snapshot: JSON.stringify(params.newSnapshot || {}),
        changed_fields: JSON.stringify(params.changedFields || {}),
      })
      .returning('*');

    return revision;
  }

  async getRevisions(tableId: string, recordId: string) {
    return this.db('custom_record_revisions')
      .where({ table_id: tableId, record_id: recordId })
      .orderBy('created_at', 'desc');
  }

  async revertToRevision(
    revisionId: string,
    actingUser: { id: string; email: string },
    applyStateToRecordFn: (fields: Record<string, any>) => Promise<Record<string, any>>
  ) {
    const revision = await this.db('custom_record_revisions').where({ id: revisionId }).first();
    if (!revision) {
      throw new Error(`Revision ${revisionId} not found`);
    }

    // Historical target state to restore
    const targetFields = typeof revision.new_snapshot === 'string'
      ? JSON.parse(revision.new_snapshot)
      : revision.new_snapshot;

    const previousState = await applyStateToRecordFn(targetFields);

    const [revertRevision] = await this.db('custom_record_revisions')
      .insert({
        base_id: revision.base_id,
        table_id: revision.table_id,
        record_id: revision.record_id,
        user_id: actingUser.id,
        user_email: actingUser.email,
        operation: 'REVERT',
        previous_snapshot: JSON.stringify(previousState),
        new_snapshot: JSON.stringify(targetFields),
        changed_fields: JSON.stringify(targetFields),
      })
      .returning('*');

    return { reverted: true, targetFields, revertRevision };
  }
}

describe('Enterprise Record Revisions & Revert (e2e)', () => {
  let db: Knex;
  let revisionHelper: RecordRevisionServiceHelper;

  const testBaseId = 'base_test_rev_' + Date.now();
  const testTableId = 'tbl_test_rev_' + Date.now();
  const testRecordId = 'rec_test_' + Date.now();
  const testUser = { id: 'usr_editor_1', email: 'editor@enterprise.com' };

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);
    revisionHelper = new RecordRevisionServiceHelper(db);
  });

  afterAll(async () => {
    await db('custom_record_revisions').where({ base_id: testBaseId }).del();
    await db.destroy();
  });

  describe('Tier 1: Revision Logging on CREATE, UPDATE, and DELETE (Spec §4.1)', () => {
    it('should log a CREATE revision with empty previous_snapshot and complete new_snapshot', async () => {
      const initialFields = { title: 'Project Proposal', status: 'Draft', budget: 5000 };

      const rev = await revisionHelper.logRevision({
        baseId: testBaseId,
        tableId: testTableId,
        recordId: testRecordId,
        userId: testUser.id,
        userEmail: testUser.email,
        operation: 'CREATE',
        previousSnapshot: {},
        newSnapshot: initialFields,
        changedFields: initialFields,
      });

      expect(rev.id).toBeDefined();
      expect(rev.operation).toBe('CREATE');
      expect(rev.user_email).toBe(testUser.email);
      expect(rev.previous_snapshot).toEqual({});
      expect(rev.new_snapshot).toEqual(initialFields);
    });

    it('should log an UPDATE revision with captured delta and before/after snapshots', async () => {
      const beforeState = { title: 'Project Proposal', status: 'Draft', budget: 5000 };
      const afterState = { title: 'Project Proposal V2', status: 'In Review', budget: 7500 };
      const delta = { title: 'Project Proposal V2', status: 'In Review', budget: 7500 };

      const rev = await revisionHelper.logRevision({
        baseId: testBaseId,
        tableId: testTableId,
        recordId: testRecordId,
        userId: testUser.id,
        userEmail: testUser.email,
        operation: 'UPDATE',
        previousSnapshot: beforeState,
        newSnapshot: afterState,
        changedFields: delta,
      });

      expect(rev.operation).toBe('UPDATE');
      expect(rev.previous_snapshot).toEqual(beforeState);
      expect(rev.new_snapshot).toEqual(afterState);
      expect(rev.changed_fields).toEqual(delta);
    });

    it('should log a DELETE revision capturing final record state in previous_snapshot', async () => {
      const finalState = { title: 'Project Proposal V2', status: 'In Review', budget: 7500 };

      const rev = await revisionHelper.logRevision({
        baseId: testBaseId,
        tableId: testTableId,
        recordId: testRecordId,
        userId: testUser.id,
        userEmail: testUser.email,
        operation: 'DELETE',
        previousSnapshot: finalState,
        newSnapshot: {},
        changedFields: {},
      });

      expect(rev.operation).toBe('DELETE');
      expect(rev.previous_snapshot).toEqual(finalState);
      expect(rev.new_snapshot).toEqual({});
    });
  });

  describe('Tier 2: Revision Listing Ordered Chronologically', () => {
    it('should list all revisions for a record in descending timestamp order', async () => {
      const revisions = await revisionHelper.getRevisions(testTableId, testRecordId);

      expect(revisions.length).toBeGreaterThanOrEqual(3);
      // Newest revision is first
      expect(revisions[0].operation).toBe('DELETE');
      expect(revisions[1].operation).toBe('UPDATE');
      expect(revisions[2].operation).toBe('CREATE');
    });
  });

  describe('Tier 3: Revert to Revision Restoration Flow', () => {
    it('should revert record to an earlier snapshot and append a REVERT revision log', async () => {
      const revisions = await revisionHelper.getRevisions(testTableId, testRecordId);
      const createRevision = revisions.find((r) => r.operation === 'CREATE')!;

      let currentSimulatedState = { title: 'Project Proposal V2', status: 'In Review', budget: 7500 };

      const revertResult = await revisionHelper.revertToRevision(
        createRevision.id,
        { id: 'usr_admin', email: 'admin@enterprise.com' },
        async (targetFields) => {
          const prior = { ...currentSimulatedState };
          currentSimulatedState = { ...targetFields };
          return prior;
        }
      );

      expect(revertResult.reverted).toBe(true);
      expect(currentSimulatedState).toEqual({ title: 'Project Proposal', status: 'Draft', budget: 5000 });
      expect(revertResult.revertRevision.operation).toBe('REVERT');
      expect(revertResult.revertRevision.user_email).toBe('admin@enterprise.com');
    });
  });
});
