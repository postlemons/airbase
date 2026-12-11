import { Injectable, Logger, ForbiddenException } from '@nestjs/common';
import type { Knex } from 'knex';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import { parseJsonSafe } from '../utils/json.utils';
import { TeamsService } from './teams.service';

export interface IAccessPolicy {
  id: string;
  baseId: string;
  targetType: 'base' | 'table' | 'field' | 'dashboard' | 'interface' | 'interface_page';
  targetId: string;
  principalType: 'user' | 'team' | 'role';
  principalId: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  rlsFilter?: Record<string, any>;
  createdAt: string;
}

export interface IUserContext {
  id: string;
  email?: string;
  isAdmin?: boolean;
}

@Injectable()
export class EnterpriseRlsService {
  private readonly logger = new Logger(EnterpriseRlsService.name);

  constructor(
    private readonly enterpriseDb: EnterpriseDbService,
    private readonly teamsService: TeamsService
  ) {}

  async createPolicy(data: {
    baseId: string;
    targetType: string;
    targetId: string;
    principalType: string;
    principalId: string;
    canView?: boolean;
    canCreate?: boolean;
    canEdit?: boolean;
    canDelete?: boolean;
    rlsFilter?: Record<string, any>;
  }): Promise<IAccessPolicy> {
    const db = this.enterpriseDb.db;
    const [policy] = await db('custom_access_policies')
      .insert({
        base_id: data.baseId,
        target_type: data.targetType,
        target_id: data.targetId,
        principal_type: data.principalType,
        principal_id: data.principalId,
        can_view: data.canView !== undefined ? data.canView : true,
        can_create: data.canCreate !== undefined ? data.canCreate : false,
        can_edit: data.canEdit !== undefined ? data.canEdit : false,
        can_delete: data.canDelete !== undefined ? data.canDelete : false,
        rls_filter: data.rlsFilter ? JSON.stringify(data.rlsFilter) : null,
      })
      .returning('*');

    return this.mapPolicy(policy);
  }

  async getPolicies(
    baseId: string,
    targetType?: string,
    targetId?: string
  ): Promise<IAccessPolicy[]> {
    const db = this.enterpriseDb.db;
    const query = db('custom_access_policies').where({ base_id: baseId });
    if (targetType) {
      query.andWhere({ target_type: targetType });
    }
    if (targetId) {
      query.andWhere({ target_id: targetId });
    }
    const rows = await query.orderBy('created_at', 'desc');
    return rows.map((r) => this.mapPolicy(r));
  }

  async deletePolicy(policyId: string): Promise<void> {
    const db = this.enterpriseDb.db;
    await db('custom_access_policies').where({ id: policyId }).del();
  }

  async wrapView(
    tableId: string,
    builder: Knex.QueryBuilder,
    user?: IUserContext
  ): Promise<{ viewCte?: string; builder: Knex.QueryBuilder; enabledFieldIds?: string[] }> {
    // If unauthenticated or super admin, no enterprise RLS restrictions apply
    if (!user || user.isAdmin) {
      return { builder };
    }

    const db = this.enterpriseDb.db;

    // 0. Resolve baseId for table
    const tableMeta = await db('table_meta').where({ id: tableId }).first();
    const baseId = tableMeta?.base_id;

    // 1. Resolve user's effective teams (downward inheritance via recursive CTE)
    const effectiveTeamIds = await this.teamsService.getEffectiveUserTeamIds(user.id);

    // 2. Fetch all matching access policies for this user and their teams
    const policiesQuery = db('custom_access_policies').whereIn('target_type', [
      'base',
      'table',
      'field',
    ]);
    if (baseId) {
      policiesQuery.andWhere({ base_id: baseId });
    }
    const policies = await policiesQuery.andWhere((qb) => {
      qb.where({ principal_type: 'user', principal_id: user.id });
      if (effectiveTeamIds.length > 0) {
        qb.orWhere((sub) =>
          sub.where('principal_type', 'team').whereIn('principal_id', effectiveTeamIds)
        );
      }
    });

    // 3. Enforce Base-Level Deny (403 Forbidden)
    if (baseId) {
      const basePolicies = policies.filter(
        (p) => p.target_type === 'base' && (p.target_id === baseId || p.base_id === baseId)
      );
      if (basePolicies.some((p) => p.can_view === false)) {
        throw new ForbiddenException('Access to this base is restricted by enterprise policy.');
      }
    }

    // 4. Enforce Table-Level Deny (403 Forbidden)
    const tablePolicies = policies.filter(
      (p) => p.target_type === 'table' && p.target_id === tableId
    );
    if (tablePolicies.some((p) => p.can_view === false)) {
      throw new ForbiddenException('Access to this table is restricted by enterprise policy.');
    }

    // 5. Enforce Field-Level Hiding
    const hiddenFieldIds = new Set<string>();
    for (const p of policies) {
      if (p.target_type === 'field' && p.can_view === false) {
        hiddenFieldIds.add(p.target_id);
      }
    }

    let enabledFieldIds: string[] | undefined = undefined;
    if (hiddenFieldIds.size > 0) {
      const allFields = await db('field')
        .where({ table_id: tableId, deleted_time: null })
        .select('id');
      enabledFieldIds = allFields.map((f) => f.id).filter((fId) => !hiddenFieldIds.has(fId));
    }

    // 6. Enforce Row-Level Security (RLS) Filter
    const rlsPolicies = tablePolicies.filter((p) => p.rls_filter);
    if (rlsPolicies.length > 0) {
      for (const policy of rlsPolicies) {
        const rawFilter = parseJsonSafe<any>(policy.rls_filter, null);

        if (rawFilter?.filterSet && Array.isArray(rawFilter.filterSet)) {
          // Resolve field IDs to physical column names if needed
          const tableFields = await db('field')
            .where({ table_id: tableId, deleted_time: null })
            .select('id', 'name', 'db_field_name');

          const fieldMap = new Map<string, string>();
          for (const tf of tableFields) {
            const col = tf.db_field_name || tf.id;
            fieldMap.set(tf.id, col);
            fieldMap.set(tf.name, col);
            if (tf.db_field_name) {
              fieldMap.set(tf.db_field_name, tf.db_field_name);
            }
          }

          // Also allow existing physical table columns from database schema
          if (tableMeta?.db_table_name) {
            const exists = await db.schema.hasTable(tableMeta.db_table_name);
            if (exists) {
              const colInfo = await db(tableMeta.db_table_name).columnInfo();
              for (const colName of Object.keys(colInfo)) {
                fieldMap.set(colName, colName);
              }
            }
          }

          const physicalTable = tableMeta?.db_table_name || tableId;
          const isOr = String(rawFilter.conjunction).toLowerCase() === 'or';
          builder.andWhere((subQuery) => {
            let addedCount = 0;
            rawFilter.filterSet.forEach((item: any) => {
              const colName = fieldMap.get(item.fieldId);
              if (!colName) {
                // Safely skip non-existent / unmapped / deleted fields to prevent SQL injection or syntax error
                return;
              }

              const qualifiedCol = colName.includes('.') ? colName : `${physicalTable}.${colName}`;

              let targetVal = item.value;
              if (targetVal === '$CURRENT_USER_ID') {
                targetVal = user.id;
              } else if (targetVal === '$CURRENT_USER_EMAIL') {
                targetVal = user.email || null;
              }

              const op = item.operator || 'is';

              const applyClause = (q: Knex.QueryBuilder) => {
                if (targetVal === null || targetVal === undefined) {
                  if (
                    op === 'isNot' ||
                    op === '!=' ||
                    op === 'isNotEmpty' ||
                    op === 'is_not_empty'
                  ) {
                    q.whereNotNull(qualifiedCol);
                  } else {
                    q.whereNull(qualifiedCol);
                  }
                } else if (op === 'is' || op === 'equal' || op === '=') {
                  q.where(qualifiedCol, '=', targetVal);
                } else if (op === 'isNot' || op === '!=') {
                  q.where(qualifiedCol, '!=', targetVal);
                } else if (op === 'contains') {
                  const escapedVal = String(targetVal).replace(/[%_\\]/g, '\\$&');
                  q.where(qualifiedCol, 'ilike', `%${escapedVal}%`);
                } else if (op === 'gt' || op === '>') {
                  q.where(qualifiedCol, '>', targetVal);
                } else if (op === 'gte' || op === '>=') {
                  q.where(qualifiedCol, '>=', targetVal);
                } else if (op === 'lt' || op === '<') {
                  q.where(qualifiedCol, '<', targetVal);
                } else if (op === 'lte' || op === '<=') {
                  q.where(qualifiedCol, '<=', targetVal);
                } else if (op === 'in' || op === 'isAnyOf') {
                  q.whereIn(qualifiedCol, Array.isArray(targetVal) ? targetVal : [targetVal]);
                } else if (op === 'notIn' || op === 'isNoneOf') {
                  q.whereNotIn(qualifiedCol, Array.isArray(targetVal) ? targetVal : [targetVal]);
                } else if (op === 'isEmpty' || op === 'is_empty') {
                  q.where((emptyQ) =>
                    emptyQ.whereNull(qualifiedCol).orWhere(qualifiedCol, '=', '')
                  );
                } else if (op === 'isNotEmpty' || op === 'is_not_empty') {
                  q.where((notEmptyQ) =>
                    notEmptyQ.whereNotNull(qualifiedCol).andWhere(qualifiedCol, '!=', '')
                  );
                }
              };

              if (isOr && addedCount > 0) {
                subQuery.orWhere((orQ) => applyClause(orQ));
              } else {
                applyClause(subQuery);
              }
              addedCount++;
            });
          });
        }
      }
    }

    return { builder, enabledFieldIds };
  }

  private mapPolicy(row: any): IAccessPolicy {
    return {
      id: row.id,
      baseId: row.base_id,
      targetType: row.target_type,
      targetId: row.target_id,
      principalType: row.principal_type,
      principalId: row.principal_id,
      canView: row.can_view,
      canCreate: row.can_create,
      canEdit: row.can_edit,
      canDelete: row.can_delete,
      rlsFilter: parseJsonSafe<Record<string, any> | undefined>(row.rls_filter, undefined),
      createdAt: row.created_at,
    };
  }
}
