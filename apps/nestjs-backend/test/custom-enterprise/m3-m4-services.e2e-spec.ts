import type { Knex } from 'knex';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  getTestDb,
  ensureEnterpriseSchema,
  createMockS3Server,
} from './enterprise-test-helpers';
import { EnterpriseDbService } from '../../src/features/custom-enterprise/database/enterprise-db.service';
import { FieldValidationService } from '../../src/features/custom-enterprise/services/field-validation.service';
import { TeamsService } from '../../src/features/custom-enterprise/services/teams.service';
import { EnterpriseRlsService } from '../../src/features/custom-enterprise/services/enterprise-rls.service';
import { RecordRevisionService } from '../../src/features/custom-enterprise/services/record-revision.service';
import { BaseSnapshotService } from '../../src/features/custom-enterprise/services/base-snapshot.service';
import { S3Client } from '@aws-sdk/client-s3';

describe('Milestones 3 & 4 Enterprise Services Integration (e2e)', () => {
  let db: Knex;
  let enterpriseDb: EnterpriseDbService;
  let validationService: FieldValidationService;
  let teamsService: TeamsService;
  let rlsService: EnterpriseRlsService;
  let revisionService: RecordRevisionService;
  let snapshotService: BaseSnapshotService;
  let mockS3: { endpoint: string; objects: Map<string, any>; stop: () => Promise<void> };

  let testBaseId: string;
  const testTableId = `tbl_m3m4_${Date.now()}`;
  const testDbTable = `test_records_${Date.now()}`;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);

    const existingBase = await db('base').first();
    testBaseId = existingBase?.id || `bse_m3m4_${Date.now()}`;

    // Mock S3 server for Cloudflare R2 snapshot testing
    mockS3 = await createMockS3Server();

    // Instantiate Enterprise Services
    enterpriseDb = new EnterpriseDbService(db);
    validationService = new FieldValidationService(enterpriseDb);
    teamsService = new TeamsService(enterpriseDb);
    rlsService = new EnterpriseRlsService(enterpriseDb, teamsService);
    revisionService = new RecordRevisionService(enterpriseDb);
    snapshotService = new BaseSnapshotService(enterpriseDb);

    // Configure S3 client pointing to in-process mock server
    const s3Client = new S3Client({
      region: 'auto',
      endpoint: mockS3.endpoint,
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
      forcePathStyle: true,
    });
    snapshotService.setS3Client(s3Client, 'test-snapshots-bucket');

    // Setup test table metadata & physical table
    if (existingBase) {
      await db('table_meta').insert({
        id: testTableId,
        base_id: testBaseId,
        name: 'M3M4 Test Table',
        db_table_name: testDbTable,
        version: 1,
        order: 1,
        created_by: 'usr_test',
      });
    }

    await db.schema.createTable(testDbTable, (t) => {
      t.string('__id').primary();
      t.string('name');
      t.string('email');
      t.string('website');
      t.string('phone');
      t.integer('duration_secs');
      t.integer('progress_pct');
      t.timestamp('__created_time').defaultTo(db.fn.now());
    });
  });

  afterAll(async () => {
    await db.schema.dropTableIfExists(testDbTable);
    await db('field').where({ table_id: testTableId }).del();
    await db('table_meta').where({ id: testTableId }).del();
    await db('custom_access_policies').where({ base_id: testBaseId }).del();
    await db('custom_base_snapshots').where({ base_id: testBaseId }).del();
    await db('custom_record_revisions').where({ base_id: testBaseId }).del();
    await db('custom_field_enhancements').where({ table_id: testTableId }).del();
    if (mockS3) {
      await mockS3.stop();
    }
    await db.destroy();
  });

  describe('Milestone 3: Specialized Field Types & Validation', () => {
    it('persists and retrieves field enhancements in custom_field_enhancements', async () => {
      await validationService.setFieldSubtype(testTableId, 'fld_email', 'email');
      await validationService.setFieldSubtype(testTableId, 'fld_duration', 'duration');
      await validationService.setFieldSubtype(testTableId, 'fld_progress', 'progress');

      const map = await validationService.getTableFieldEnhancements(testTableId);
      expect(map.get('fld_email')).toBe('email');
      expect(map.get('fld_duration')).toBe('duration');
      expect(map.get('fld_progress')).toBe('progress');
    });

    it('accepts valid email and throws BadRequestException on invalid email', () => {
      expect(() =>
        validationService.validateFieldValue('email', 'alice@company.org')
      ).not.toThrow();

      expect(() =>
        validationService.validateFieldValue('email', 'not-an-email')
      ).toThrow(BadRequestException);
    });

    it('accepts valid HTTP/HTTPS URL and throws BadRequestException on invalid URL', () => {
      expect(() =>
        validationService.validateFieldValue('url', 'https://example.com/api')
      ).not.toThrow();

      expect(() =>
        validationService.validateFieldValue('url', 'ftp://invalid-scheme.com')
      ).toThrow(BadRequestException);

      expect(() =>
        validationService.validateFieldValue('url', 'not-a-url')
      ).toThrow(BadRequestException);
    });

    it('accepts valid phone and throws BadRequestException on invalid phone', () => {
      expect(() =>
        validationService.validateFieldValue('phone', '+1 (555) 234-5678')
      ).not.toThrow();

      expect(() =>
        validationService.validateFieldValue('phone', '123')
      ).toThrow(BadRequestException);
    });
  });

  describe('Milestone 4: Teams Hierarchy & Recursive Inheritance', () => {
    let parentTeamId: string;
    let childTeamId: string;

    it('creates nested teams hierarchy and adds members', async () => {
      const parent = await teamsService.createTeam({
        name: 'Executive Parent Team',
        description: 'Top-level department',
      });
      parentTeamId = parent.id;

      const child = await teamsService.createTeam({
        name: 'Engineering Child Team',
        parentTeamId: parent.id,
      });
      childTeamId = child.id;

      // Add User A to Parent Team
      await teamsService.addMember(parentTeamId, 'user_alice', 'alice@corp.com', 'lead');
      // Add User B to Child Team only
      await teamsService.addMember(childTeamId, 'user_bob', 'bob@corp.com', 'developer');

      const parentMembers = await teamsService.getMembers(parentTeamId);
      expect(parentMembers).toHaveLength(1);
      expect(parentMembers[0].userId).toBe('user_alice');
    });

    it('resolves downward team inheritance via v_effective_user_teams CTE', async () => {
      // User A (in parent) must inherit effective membership in BOTH parent and child teams
      const aliceEffectiveTeams = await teamsService.getEffectiveUserTeamIds('user_alice');
      expect(aliceEffectiveTeams).toContain(parentTeamId);
      expect(aliceEffectiveTeams).toContain(childTeamId);

      // User B (in child only) only has child team
      const bobEffectiveTeams = await teamsService.getEffectiveUserTeamIds('user_bob');
      expect(bobEffectiveTeams).toContain(childTeamId);
      expect(bobEffectiveTeams).not.toContain(parentTeamId);
    });
  });

  describe('Milestone 4: Row-Level Security (RLS) & Field Hiding', () => {
    it('throws ForbiddenException (HTTP 403) when table access is denied by policy', async () => {
      await rlsService.createPolicy({
        baseId: testBaseId,
        targetType: 'table',
        targetId: testTableId,
        principalType: 'user',
        principalId: 'user_restricted',
        canView: false,
      });

      const qb = db(testDbTable).select('*');
      await expect(
        rlsService.wrapView(testTableId, qb, { id: 'user_restricted', email: 'restricted@corp.com' })
      ).rejects.toThrow(ForbiddenException);
    });

    it('filters enabledFieldIds when field hiding policy applies', async () => {
      // Insert mock field metadata
      const hasTableMeta = await db('table_meta').where({ id: testTableId }).first();
      if (hasTableMeta) {
        await db('field').insert([
          {
            id: 'fld_public',
            table_id: testTableId,
            name: 'Public Field',
            type: 'singleLineText',
            cell_value_type: 'string',
            db_field_type: 'text',
            db_field_name: 'name',
            version: 1,
            created_by: 'usr_test',
            order: 1,
          },
          {
            id: 'fld_secret_salary',
            table_id: testTableId,
            name: 'Secret Salary',
            type: 'number',
            cell_value_type: 'number',
            db_field_type: 'integer',
            db_field_name: 'progress_pct',
            version: 1,
            created_by: 'usr_test',
            order: 2,
          },
        ]);
      }

      await rlsService.createPolicy({
        baseId: testBaseId,
        targetType: 'field',
        targetId: 'fld_secret_salary',
        principalType: 'user',
        principalId: 'user_employee',
        canView: false,
      });

      const qb = db(testDbTable).select('*');
      const result = await rlsService.wrapView(testTableId, qb, {
        id: 'user_employee',
        email: 'employee@corp.com',
      });

      if (hasTableMeta) {
        expect(result.enabledFieldIds).toBeDefined();
        expect(result.enabledFieldIds).toContain('fld_public');
        expect(result.enabledFieldIds).not.toContain('fld_secret_salary');
      }

      await db('field').where({ table_id: testTableId }).del();
    });

    it('applies dynamic RLS row-level filter substituting $CURRENT_USER_EMAIL', async () => {
      // Clear previous policies on table
      await db('custom_access_policies').where({ target_id: testTableId }).del();

      // Seed 2 rows in physical table
      await db(testDbTable).del();
      await db(testDbTable).insert([
        { __id: 'rec_alice', name: 'Alice Task', email: 'alice@corp.com' },
        { __id: 'rec_bob', name: 'Bob Task', email: 'bob@corp.com' },
      ]);

      // Create policy: only see rows where email = $CURRENT_USER_EMAIL
      await rlsService.createPolicy({
        baseId: testBaseId,
        targetType: 'table',
        targetId: testTableId,
        principalType: 'user',
        principalId: 'user_alice',
        canView: true,
        rlsFilter: {
          conjunction: 'and',
          filterSet: [{ fieldId: 'email', operator: 'is', value: '$CURRENT_USER_EMAIL' }],
        },
      });

      const qb = db(testDbTable).select('*');
      await rlsService.wrapView(testTableId, qb, {
        id: 'user_alice',
        email: 'alice@corp.com',
      });

      const rows = await qb;
      expect(rows).toHaveLength(1);
      expect(rows[0].__id).toBe('rec_alice');
      expect(rows[0].email).toBe('alice@corp.com');
    });

    it('applies extended RLS operators (gt, isAnyOf, isNotEmpty, isEmpty)', async () => {
      await db('custom_access_policies').where({ target_id: testTableId }).del();

      await db(testDbTable).del();
      await db(testDbTable).insert([
        { __id: 'rec_1', name: 'Task 1', email: 'alice@corp.com', progress_pct: 80, website: 'https://alpha.com' },
        { __id: 'rec_2', name: 'Task 2', email: 'bob@corp.com', progress_pct: 30, website: 'https://beta.com' },
        { __id: 'rec_3', name: 'Task 3', email: 'alice@corp.com', progress_pct: 90, website: null },
        { __id: 'rec_4', name: 'Task 4', email: 'charlie@corp.com', progress_pct: 100, website: 'https://charlie.com' },
      ]);

      await rlsService.createPolicy({
        baseId: testBaseId,
        targetType: 'table',
        targetId: testTableId,
        principalType: 'user',
        principalId: 'user_analyst',
        canView: true,
        rlsFilter: {
          conjunction: 'and',
          filterSet: [
            { fieldId: 'progress_pct', operator: 'gt', value: 50 },
            { fieldId: 'email', operator: 'isAnyOf', value: ['alice@corp.com', 'bob@corp.com'] },
            { fieldId: 'website', operator: 'isNotEmpty', value: null },
          ],
        },
      });

      const qb = db(testDbTable).select('*');
      await rlsService.wrapView(testTableId, qb, {
        id: 'user_analyst',
        email: 'analyst@corp.com',
      });

      const rows = await qb;
      // Only rec_1 matches: progress_pct > 50 (80), email in list, website is not null
      expect(rows).toHaveLength(1);
      expect(rows[0].__id).toBe('rec_1');
    });
  });

  describe('Milestone 4: Record Revision History & Revert', () => {
    const testRecordId = 'rec_rev_101';

    it('logs CREATE, UPDATE, and DELETE revisions', async () => {
      // CREATE
      const revCreate = await revisionService.createRevision({
        baseId: testBaseId,
        tableId: testTableId,
        recordId: testRecordId,
        userId: 'usr_admin',
        userEmail: 'admin@corp.com',
        operation: 'CREATE',
        newSnapshot: { name: 'Initial Name', status: 'Pending' },
      });
      expect(revCreate.operation).toBe('CREATE');
      expect(revCreate.newSnapshot.name).toBe('Initial Name');

      // UPDATE
      const revUpdate = await revisionService.createRevision({
        baseId: testBaseId,
        tableId: testTableId,
        recordId: testRecordId,
        userId: 'usr_admin',
        userEmail: 'admin@corp.com',
        operation: 'UPDATE',
        previousSnapshot: { name: 'Initial Name', status: 'Pending' },
        newSnapshot: { name: 'Updated Name', status: 'Approved' },
        changedFields: { name: 'Updated Name', status: 'Approved' },
      });
      expect(revUpdate.operation).toBe('UPDATE');

      const history = await revisionService.getRevisions(testTableId, testRecordId);
      expect(history.total).toBe(2);
      expect(history.revisions[0].operation).toBe('UPDATE'); // newest first
    });

    it('reverts record state and logs a REVERT operation', async () => {
      // Put row in physical table
      await db(testDbTable).del();
      await db(testDbTable).insert({
        __id: testRecordId,
        name: 'Current Bad Name',
      });

      // Target revision to revert back to
      const goodRevision = await revisionService.createRevision({
        baseId: testBaseId,
        tableId: testTableId,
        recordId: testRecordId,
        operation: 'UPDATE',
        newSnapshot: { name: 'Good Original Name' },
      });

      const revertResult = await revisionService.revertRecord(
        goodRevision.id,
        'usr_admin',
        'admin@corp.com'
      );
      expect(revertResult.reverted).toBe(true);

      // Verify physical table restored
      const restoredRow = await db(testDbTable).where({ __id: testRecordId }).first();
      expect(restoredRow.name).toBe('Good Original Name');

      // Verify REVERT audit log appended
      const revisions = await revisionService.getRevisions(testTableId, testRecordId);
      expect(revisions.revisions[0].operation).toBe('REVERT');
    });

    it('safely reverts snapshots containing primary key __id without constraint violations', async () => {
      await db(testDbTable).del();
      await db(testDbTable).insert({ __id: testRecordId, name: 'State To Overwrite' });

      const snapWithPk = await revisionService.createRevision({
        baseId: testBaseId,
        tableId: testTableId,
        recordId: testRecordId,
        operation: 'UPDATE',
        newSnapshot: { __id: testRecordId, name: 'Reverted With Clean PK' },
      });

      const res = await revisionService.revertRecord(snapWithPk.id, 'usr_admin', 'admin@corp.com');
      expect(res.reverted).toBe(true);

      const row = await db(testDbTable).where({ __id: testRecordId }).first();
      expect(row.name).toBe('Reverted With Clean PK');
      expect(row.__id).toBe(testRecordId);
    });
  });

  describe('Milestone 4: Cloudflare R2 Base Snapshots & Restore', () => {
    let snapshotId: string;

    it('creates a compressed .json.gz snapshot and uploads to R2/S3', async () => {
      // Seed physical data
      await db(testDbTable).del();
      await db(testDbTable).insert([
        { __id: 'row_snap_1', name: 'Snap Alpha', email: 'alpha@test.com' },
        { __id: 'row_snap_2', name: 'Snap Beta', email: 'beta@test.com' },
      ]);

      const snapshot = await snapshotService.createBaseSnapshot(
        testBaseId,
        'Full Base Backup',
        'Automated disaster recovery snapshot',
        'usr_admin',
        {
          [testDbTable]: [
            { __id: 'row_snap_1', name: 'Snap Alpha', email: 'alpha@test.com' },
            { __id: 'row_snap_2', name: 'Snap Beta', email: 'beta@test.com' },
          ],
        }
      );

      snapshotId = snapshot.id;
      expect(snapshot.baseId).toBe(testBaseId);
      expect(snapshot.tableCount).toBeGreaterThanOrEqual(1);
      expect(snapshot.recordCount).toBe(2);
      expect(snapshot.sizeBytes).toBeGreaterThan(0);
      expect(snapshot.r2ObjectKey).toContain('.json.gz');

      // Verify object exists in S3 via HeadObject
      const head = await snapshotService.verifySnapshotObject(snapshotId);
      expect(head.exists).toBe(true);
      expect(head.sizeBytes).toBeGreaterThan(0);
    });

    it('restores base records transactionally from R2 snapshot after data mutation/deletion', async () => {
      // Mutate and delete records in physical table
      await db(testDbTable).where({ __id: 'row_snap_1' }).update({ name: 'CORRUPTED DATA' });
      await db(testDbTable).where({ __id: 'row_snap_2' }).del();

      // Restore from snapshot
      const restoreRes = await snapshotService.restoreBaseSnapshot(snapshotId);
      expect(restoreRes.restored).toBe(true);
      expect(restoreRes.restoredRecords).toBe(2);

      // Assert physical rows restored to exact snapshot state
      const rows = await db(testDbTable).orderBy('__id', 'asc');
      expect(rows).toHaveLength(2);
      expect(rows[0].__id).toBe('row_snap_1');
      expect(rows[0].name).toBe('Snap Alpha');
      expect(rows[1].__id).toBe('row_snap_2');
      expect(rows[1].name).toBe('Snap Beta');
    });
  });
});
