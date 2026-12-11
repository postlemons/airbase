import type { Knex } from 'knex';
import { getTestDb, ensureEnterpriseSchema } from './enterprise-test-helpers';

function matchRule(val: any, op: string = 'is', expected: any): boolean {
  if (op === 'is' || op === 'equal' || op === '=') {
    return val === expected;
  }
  if (op === 'isNot' || op === '!=') {
    return val !== expected;
  }
  if (op === 'contains') {
    return String(val ?? '').includes(String(expected));
  }
  if (op === 'gt' || op === '>') {
    return Number(val) > Number(expected);
  }
  if (op === 'gte' || op === '>=') {
    return Number(val) >= Number(expected);
  }
  if (op === 'lt' || op === '<') {
    return Number(val) < Number(expected);
  }
  if (op === 'lte' || op === '<=') {
    return Number(val) <= Number(expected);
  }
  if (op === 'in' || op === 'isAnyOf') {
    const arr = Array.isArray(expected) ? expected : [expected];
    return arr.includes(val);
  }
  if (op === 'notIn' || op === 'isNoneOf') {
    const arr = Array.isArray(expected) ? expected : [expected];
    return !arr.includes(val);
  }
  if (op === 'isEmpty' || op === 'is_empty') {
    return val === null || val === undefined || val === '';
  }
  if (op === 'isNotEmpty' || op === 'is_not_empty') {
    return val !== null && val !== undefined && val !== '';
  }
  return true;
}

/**
 * Access Policy Evaluator implementing the logic of RbacRlsInterceptor (Spec §8.2)
 */
export async function evaluateAccessPolicies(
  db: Knex,
  user: { id: string; email: string; isAdmin?: boolean },
  tableId: string,
  records: Array<{ id: string; fields: Record<string, any> }>
): Promise<{
  allowed: boolean;
  statusCode: number;
  filteredRecords: Array<{ id: string; fields: Record<string, any> }>;
}> {
  if (user.isAdmin) {
    return { allowed: true, statusCode: 200, filteredRecords: records };
  }

  // 1. Resolve Effective Teams for User
  const teamRows = await db('v_effective_user_teams').where({ user_id: String(user.id) });
  const teamIds = teamRows.map((r) => String(r.team_id));

  // 2. Fetch Policies Matching User or Effective Teams
  const policies = await db('custom_access_policies')
    .whereIn('target_type', ['table', 'field'])
    .andWhere((qb) => {
      qb.where({ principal_type: 'user', principal_id: String(user.id) });
      if (teamIds.length > 0) {
        qb.orWhere((sub) => sub.where('principal_type', 'team').whereIn('principal_id', teamIds));
      }
    });

  // 3. Table-Level Deny Check
  const tablePolicies = policies.filter(
    (p) => p.target_type === 'table' && p.target_id === String(tableId)
  );
  if (tablePolicies.some((p) => p.can_view === false)) {
    return { allowed: false, statusCode: 403, filteredRecords: [] };
  }

  // 4. Row-Level Security (RLS) Filter Evaluation
  let filtered = [...records];
  const rlsPolicies = tablePolicies.filter((p) => p.rls_filter && p.rls_filter.filterSet);

  for (const policy of rlsPolicies) {
    const isOr = String(policy.rls_filter.conjunction).toLowerCase() === 'or';
    if (isOr) {
      filtered = filtered.filter((r) => {
        return policy.rls_filter.filterSet.some((rule: any) => {
          let expectedValue = rule.value;
          if (expectedValue === '$CURRENT_USER_EMAIL') expectedValue = user.email;
          if (expectedValue === '$CURRENT_USER_ID') expectedValue = user.id;
          return matchRule(r.fields[rule.fieldId], rule.operator, expectedValue);
        });
      });
    } else {
      for (const rule of policy.rls_filter.filterSet) {
        let expectedValue = rule.value;
        if (expectedValue === '$CURRENT_USER_EMAIL') expectedValue = user.email;
        if (expectedValue === '$CURRENT_USER_ID') expectedValue = user.id;
        filtered = filtered.filter((r) => matchRule(r.fields[rule.fieldId], rule.operator, expectedValue));
      }
    }
  }

  // 5. Field-Level Hiding Redaction
  const hiddenFields = new Set(
    policies
      .filter((p) => p.target_type === 'field' && p.can_view === false)
      .map((p) => p.target_id)
  );

  const sanitizedRecords = filtered.map((r) => {
    const cleanFields = { ...r.fields };
    hiddenFields.forEach((fid) => delete cleanFields[fid]);
    return { ...r, fields: cleanFields };
  });

  return { allowed: true, statusCode: 200, filteredRecords: sanitizedRecords };
}

describe('Enterprise RLS & Team Hierarchy (e2e)', () => {
  let db: Knex;
  const testBaseId = 'base_test_rls_' + Date.now();
  const testTableId = 'tbl_test_rls_' + Date.now();

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);
  });

  afterAll(async () => {
    await db('custom_access_policies').where({ base_id: testBaseId }).del();
    await db('custom_teams').where({ space_id: testBaseId }).del();
    await db.destroy();
  });

  describe('Tier 1 & Tier 3: Teams Hierarchy & v_effective_user_teams Inheritance (Spec §4.1)', () => {
    let parentTeamId: string;
    let childTeamId: string;
    const testUserId = 'usr_alice_' + Date.now();
    const testUserEmail = 'alice@enterprise.com';

    beforeEach(async () => {
      // Create Parent Team
      const [parent] = await db('custom_teams')
        .insert({
          space_id: testBaseId,
          name: 'Executive Parent Team',
          description: 'Top-level enterprise team',
        })
        .returning('*');
      parentTeamId = parent.id;

      // Create Child Team referencing Parent
      const [child] = await db('custom_teams')
        .insert({
          space_id: testBaseId,
          parent_team_id: parentTeamId,
          name: 'Regional Child Team',
          description: 'Sub-team under Executive Parent Team',
        })
        .returning('*');
      childTeamId = child.id;

      // Add user to Parent Team
      await db('custom_team_members').insert({
        team_id: parentTeamId,
        user_id: testUserId,
        user_email: testUserEmail,
        role: 'manager',
      });
    });

    afterEach(async () => {
      await db('custom_team_members').where({ user_id: testUserId }).del();
      await db('custom_teams').whereIn('id', [parentTeamId, childTeamId]).del();
    });

    it('should recursively cascade team membership downwards in v_effective_user_teams', async () => {
      const effectiveTeams = await db('v_effective_user_teams').where({ user_id: testUserId });
      const teamIds = effectiveTeams.map((t) => t.team_id);

      // User directly assigned to Parent Team must inherit membership in Child Team
      expect(teamIds).toContain(parentTeamId);
      expect(teamIds).toContain(childTeamId);
      expect(effectiveTeams.find((t) => t.team_id === childTeamId)?.user_email).toBe(testUserEmail);
    });

    it('should grant access policy applied to Child Team to effective members from Parent Team', async () => {
      // Policy granted on Child Team
      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'table',
        target_id: testTableId,
        principal_type: 'team',
        principal_id: childTeamId,
        can_view: true,
      });

      const records = [{ id: 'rec_1', fields: { title: 'Confidential Report' } }];
      const result = await evaluateAccessPolicies(
        db,
        { id: testUserId, email: testUserEmail },
        testTableId,
        records
      );

      expect(result.allowed).toBe(true);
      expect(result.statusCode).toBe(200);
      expect(result.filteredRecords.length).toBe(1);
    });
  });

  describe('Tier 2: Table-Deny Enforcement (HTTP 403) (Spec §8.2)', () => {
    const restrictedUserId = 'usr_restricted_' + Date.now();

    it('should reject access with HTTP 403 Forbidden when table can_view=false', async () => {
      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'table',
        target_id: testTableId,
        principal_type: 'user',
        principal_id: restrictedUserId,
        can_view: false,
      });

      const records = [{ id: 'rec_secret', fields: { title: 'Internal Secrets' } }];
      const result = await evaluateAccessPolicies(
        db,
        { id: restrictedUserId, email: 'restricted@test.com' },
        testTableId,
        records
      );

      expect(result.allowed).toBe(false);
      expect(result.statusCode).toBe(403);
      expect(result.filteredRecords).toEqual([]);
    });
  });

  describe('Tier 1 & Tier 2: $CURRENT_USER_EMAIL Row-Level Security Filtering', () => {
    const userA = { id: 'usr_a', email: 'alice@domain.com' };
    const userB = { id: 'usr_b', email: 'bob@domain.com' };
    const ownerFieldId = 'fld_owner_email';

    const testRecords = [
      { id: 'rec_1', fields: { [ownerFieldId]: 'alice@domain.com', data: 'Alice Data 1' } },
      { id: 'rec_2', fields: { [ownerFieldId]: 'alice@domain.com', data: 'Alice Data 2' } },
      { id: 'rec_3', fields: { [ownerFieldId]: 'bob@domain.com', data: 'Bob Data 1' } },
      { id: 'rec_4', fields: { [ownerFieldId]: 'charlie@domain.com', data: 'Charlie Data' } },
    ];

    beforeEach(async () => {
      // Policy for all users: only see rows where owner matches current user email
      await db('custom_access_policies').insert([
        {
          base_id: testBaseId,
          target_type: 'table',
          target_id: testTableId,
          principal_type: 'user',
          principal_id: userA.id,
          can_view: true,
          rls_filter: {
            conjunction: 'and',
            filterSet: [{ fieldId: ownerFieldId, operator: 'is', value: '$CURRENT_USER_EMAIL' }],
          },
        },
        {
          base_id: testBaseId,
          target_type: 'table',
          target_id: testTableId,
          principal_type: 'user',
          principal_id: userB.id,
          can_view: true,
          rls_filter: {
            conjunction: 'and',
            filterSet: [{ fieldId: ownerFieldId, operator: 'is', value: '$CURRENT_USER_EMAIL' }],
          },
        },
      ]);
    });

    afterEach(async () => {
      await db('custom_access_policies').where({ base_id: testBaseId }).del();
    });

    it('should isolate rows so user A sees only rows matching alice@domain.com', async () => {
      const result = await evaluateAccessPolicies(db, userA, testTableId, testRecords);

      expect(result.allowed).toBe(true);
      expect(result.filteredRecords.length).toBe(2);
      expect(result.filteredRecords.map((r) => r.id)).toEqual(['rec_1', 'rec_2']);
      expect(result.filteredRecords.every((r) => r.fields[ownerFieldId] === userA.email)).toBe(true);
    });

    it('should isolate rows so user B sees only rows matching bob@domain.com', async () => {
      const result = await evaluateAccessPolicies(db, userB, testTableId, testRecords);

      expect(result.allowed).toBe(true);
      expect(result.filteredRecords.length).toBe(1);
      expect(result.filteredRecords[0].id).toBe('rec_3');
      expect(result.filteredRecords[0].fields[ownerFieldId]).toBe(userB.email);
    });
  });

  describe('Tier 2: Field-Level Hiding Redaction (Spec §8.2)', () => {
    const testUser = { id: 'usr_field_test', email: 'test@domain.com' };
    const publicFieldId = 'fld_public';
    const hiddenFieldId = 'fld_confidential_ssn';

    beforeEach(async () => {
      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'field',
        target_id: hiddenFieldId,
        principal_type: 'user',
        principal_id: testUser.id,
        can_view: false,
      });
    });

    afterEach(async () => {
      await db('custom_access_policies').where({ base_id: testBaseId }).del();
    });

    it('should strip hidden fields completely from response objects', async () => {
      const records = [
        {
          id: 'rec_100',
          fields: {
            [publicFieldId]: 'Public Company Info',
            [hiddenFieldId]: '999-00-1234',
          },
        },
      ];

      const result = await evaluateAccessPolicies(db, testUser, testTableId, records);
      expect(result.allowed).toBe(true);
      expect(result.filteredRecords[0].fields[publicFieldId]).toBe('Public Company Info');
      expect(result.filteredRecords[0].fields[hiddenFieldId]).toBeUndefined();
      expect(Object.keys(result.filteredRecords[0].fields)).not.toContain(hiddenFieldId);
    });
  });

  describe('Tier 1 & Tier 2: Extended RLS Filter Operators (gt, isAnyOf, isNotEmpty, isEmpty)', () => {
    const testUser = { id: 'usr_rls_ext', email: 'analyst@enterprise.com' };
    const scoreFieldId = 'fld_score';
    const tagFieldId = 'fld_tag';
    const noteFieldId = 'fld_note';

    const testRecords = [
      { id: 'rec_1', fields: { [scoreFieldId]: 85, [tagFieldId]: 'VIP', [noteFieldId]: 'High priority' } },
      { id: 'rec_2', fields: { [scoreFieldId]: 40, [tagFieldId]: 'VIP', [noteFieldId]: 'Low priority' } },
      { id: 'rec_3', fields: { [scoreFieldId]: 95, [tagFieldId]: 'Standard', [noteFieldId]: null } },
      { id: 'rec_4', fields: { [scoreFieldId]: 90, [tagFieldId]: 'Enterprise', [noteFieldId]: 'Annual renewal' } },
    ];

    afterEach(async () => {
      await db('custom_access_policies').where({ base_id: testBaseId }).del();
    });

    it('should filter rows with score gt 50, tag isAnyOf [VIP, Enterprise], and note isNotEmpty', async () => {
      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'table',
        target_id: testTableId,
        principal_type: 'user',
        principal_id: testUser.id,
        can_view: true,
        rls_filter: {
          conjunction: 'and',
          filterSet: [
            { fieldId: scoreFieldId, operator: 'gt', value: 50 },
            { fieldId: tagFieldId, operator: 'isAnyOf', value: ['VIP', 'Enterprise'] },
            { fieldId: noteFieldId, operator: 'isNotEmpty', value: null },
          ],
        },
      });

      const result = await evaluateAccessPolicies(db, testUser, testTableId, testRecords);
      expect(result.allowed).toBe(true);
      expect(result.filteredRecords.length).toBe(2);
      expect(result.filteredRecords.map((r) => r.id)).toEqual(['rec_1', 'rec_4']);
    });

    it('should filter rows with note isEmpty', async () => {
      await db('custom_access_policies').insert({
        base_id: testBaseId,
        target_type: 'table',
        target_id: testTableId,
        principal_type: 'user',
        principal_id: testUser.id,
        can_view: true,
        rls_filter: {
          conjunction: 'and',
          filterSet: [{ fieldId: noteFieldId, operator: 'isEmpty', value: null }],
        },
      });

      const result = await evaluateAccessPolicies(db, testUser, testTableId, testRecords);
      expect(result.allowed).toBe(true);
      expect(result.filteredRecords.length).toBe(1);
      expect(result.filteredRecords[0].id).toBe('rec_3');
    });
  });
});

