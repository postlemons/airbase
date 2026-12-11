import type { Knex } from 'knex';
import {
  getTestDb,
  ensureEnterpriseSchema,
  createMockS3Server,
  IMockS3Server,
} from './enterprise-test-helpers';
import { BaseSnapshotServiceTestHarness } from './snapshot-roundtrip.e2e-spec';
import { evaluateAccessPolicies } from './rls-and-teams.e2e-spec';

describe('Spec Verification Gate 4: R2 Base Snapshots & RLS Combined Scenario (e2e)', () => {
  let db: Knex;
  let s3Server: IMockS3Server;
  let snapshotHarness: BaseSnapshotServiceTestHarness;

  const testBaseId = 'base_gate4_' + Date.now();
  const testTableId = 'tbl_gate4_deals_' + Date.now();
  const testSecretTableId = 'tbl_gate4_secrets_' + Date.now();

  const userAlice = { id: 'usr_alice', email: 'alice@enterprise.com' };
  const userBob = { id: 'usr_bob', email: 'bob@enterprise.com' };

  let currentTableData: Record<string, any[]>;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);

    s3Server = await createMockS3Server();
    snapshotHarness = new BaseSnapshotServiceTestHarness(db, s3Server.endpoint);

    // Initial multi-tenant database state
    currentTableData = {
      deals: [
        { __id: 'deal_1', title: 'Deal Alpha', owner_email: userAlice.email, value: 50000, secret_notes: 'Encrypted' },
        { __id: 'deal_2', title: 'Deal Beta', owner_email: userAlice.email, value: 30000, secret_notes: 'Encrypted' },
        { __id: 'deal_3', title: 'Deal Gamma', owner_email: userBob.email, value: 75000, secret_notes: 'Encrypted' },
      ],
      secrets: [
        { __id: 'sec_1', key: 'api_master_key', value: 'super-secret-token' },
      ],
    };

    // Setup RLS and Table-Deny policies in custom_access_policies
    await db('custom_access_policies').insert([
      {
        base_id: testBaseId,
        target_type: 'table',
        target_id: testTableId,
        principal_type: 'user',
        principal_id: userAlice.id,
        can_view: true,
        rls_filter: {
          conjunction: 'and',
          filterSet: [{ fieldId: 'owner_email', operator: 'is', value: '$CURRENT_USER_EMAIL' }],
        },
      },
      {
        base_id: testBaseId,
        target_type: 'table',
        target_id: testTableId,
        principal_type: 'user',
        principal_id: userBob.id,
        can_view: true,
        rls_filter: {
          conjunction: 'and',
          filterSet: [{ fieldId: 'owner_email', operator: 'is', value: '$CURRENT_USER_EMAIL' }],
        },
      },
      // Deny access to secret table for both standard users
      {
        base_id: testBaseId,
        target_type: 'table',
        target_id: testSecretTableId,
        principal_type: 'user',
        principal_id: userAlice.id,
        can_view: false,
      },
      // Field hiding for secret_notes on deals table
      {
        base_id: testBaseId,
        target_type: 'field',
        target_id: 'secret_notes',
        principal_type: 'user',
        principal_id: userAlice.id,
        can_view: false,
      },
    ]);
  });

  afterAll(async () => {
    await db('custom_access_policies').where({ base_id: testBaseId }).del();
    await db('custom_base_snapshots').where({ base_id: testBaseId }).del();
    await s3Server.stop();
    await db.destroy();
  });

  describe('Spec §9 Gate 4 Execution Sequence', () => {
    let snapshotId: string;
    let r2ObjectKey: string;

    it('Step 1: Validate pre-snapshot RLS filtering for User Alice and User Bob', async () => {
      const records = currentTableData.deals.map((d) => ({ id: d.__id, fields: { ...d } }));

      // User Alice should see only her 2 deals, and secret_notes must be hidden
      const aliceView = await evaluateAccessPolicies(db, userAlice, testTableId, records);
      expect(aliceView.allowed).toBe(true);
      expect(aliceView.filteredRecords.length).toBe(2);
      expect(aliceView.filteredRecords.every((r) => r.fields.owner_email === userAlice.email)).toBe(true);
      expect(aliceView.filteredRecords[0].fields.secret_notes).toBeUndefined();

      // User Bob should see only his 1 deal
      const bobView = await evaluateAccessPolicies(db, userBob, testTableId, records);
      expect(bobView.allowed).toBe(true);
      expect(bobView.filteredRecords.length).toBe(1);
      expect(bobView.filteredRecords[0].fields.owner_email === userBob.email).toBe(true);

      // Access to secret table must return HTTP 403 Forbidden
      const secretRecords = currentTableData.secrets.map((s) => ({ id: s.__id, fields: { ...s } }));
      const denyView = await evaluateAccessPolicies(db, userAlice, testSecretTableId, secretRecords);
      expect(denyView.allowed).toBe(false);
      expect(denyView.statusCode).toBe(403);
    });

    it('Step 2: Export full base snapshot to Cloudflare R2 and verify via S3 HeadObject', async () => {
      const { snapshot, r2Key } = await snapshotHarness.createBaseSnapshot(
        testBaseId,
        'Gate 4 Comprehensive Snapshot',
        'Testing disaster recovery under active RLS',
        'admin_gate4',
        currentTableData
      );

      snapshotId = snapshot.id;
      r2ObjectKey = r2Key;

      expect(snapshotId).toBeDefined();

      // S3 HeadObject check
      const head = await snapshotHarness.verifyS3HeadObject(r2ObjectKey);
      expect(head.ContentType).toBe('application/gzip');
      expect(Number(head.ContentLength)).toBeGreaterThan(0);
    });

    it('Step 3: Mutate data (inject tampering rows and corrupt values)', () => {
      // Modify Alice's deal to Bob's email
      currentTableData.deals[0].owner_email = userBob.email;
      // Add a rogue row
      currentTableData.deals.push({
        __id: 'deal_rogue_99',
        title: 'Unauthorized Injected Deal',
        owner_email: userAlice.email,
        value: 1,
      });

      expect(currentTableData.deals.length).toBe(4);
    });

    it('Step 4: Restore base snapshot from R2 and verify data and RLS integrity', async () => {
      const restoreResult = await snapshotHarness.restoreBaseSnapshot(
        snapshotId,
        async (restoredPhysicalData) => {
          currentTableData = JSON.parse(JSON.stringify(restoredPhysicalData));
        }
      );

      expect(restoreResult.restored).toBe(true);
      expect(currentTableData.deals.length).toBe(3);

      // Re-evaluate RLS on restored records:
      const records = currentTableData.deals.map((d) => ({ id: d.__id, fields: { ...d } }));

      // User Alice should see only her 2 original restored deals
      const aliceViewPostRestore = await evaluateAccessPolicies(db, userAlice, testTableId, records);
      expect(aliceViewPostRestore.allowed).toBe(true);
      expect(aliceViewPostRestore.filteredRecords.length).toBe(2);
      expect(aliceViewPostRestore.filteredRecords.map((r) => r.id).sort()).toEqual(['deal_1', 'deal_2']);
      expect(aliceViewPostRestore.filteredRecords[0].fields.secret_notes).toBeUndefined();

      // User Bob sees only deal_3
      const bobViewPostRestore = await evaluateAccessPolicies(db, userBob, testTableId, records);
      expect(bobViewPostRestore.allowed).toBe(true);
      expect(bobViewPostRestore.filteredRecords.length).toBe(1);
      expect(bobViewPostRestore.filteredRecords[0].id).toBe('deal_3');

      // Table deny remains enforced
      const secretRecords = currentTableData.secrets.map((s) => ({ id: s.__id, fields: { ...s } }));
      const denyViewPostRestore = await evaluateAccessPolicies(db, userAlice, testSecretTableId, secretRecords);
      expect(denyViewPostRestore.allowed).toBe(false);
      expect(denyViewPostRestore.statusCode).toBe(403);
    });
  });
});
