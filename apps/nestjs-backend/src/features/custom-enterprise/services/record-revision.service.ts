import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import { parseJsonSafe, safeJsonStringify } from '../utils/json.utils';

export interface IRecordRevision {
  id: string;
  baseId: string;
  tableId: string;
  recordId: string;
  userId?: string;
  userEmail?: string;
  operation: 'CREATE' | 'UPDATE' | 'DELETE' | 'REVERT';
  changedFields: Record<string, any>;
  previousSnapshot: Record<string, any>;
  newSnapshot: Record<string, any>;
  createdAt: string;
}

@Injectable()
export class RecordRevisionService {
  private readonly logger = new Logger(RecordRevisionService.name);

  constructor(private readonly enterpriseDb: EnterpriseDbService) {}

  async createRevision(data: {
    baseId: string;
    tableId: string;
    recordId: string;
    userId?: string;
    userEmail?: string;
    operation: 'CREATE' | 'UPDATE' | 'DELETE' | 'REVERT';
    previousSnapshot?: Record<string, any>;
    newSnapshot?: Record<string, any>;
    changedFields?: Record<string, any>;
  }): Promise<IRecordRevision> {
    const db = this.enterpriseDb.db;

    const [row] = await db('custom_record_revisions')
      .insert({
        base_id: data.baseId,
        table_id: data.tableId,
        record_id: data.recordId,
        user_id: data.userId || null,
        user_email: data.userEmail || null,
        operation: data.operation,
        previous_snapshot: JSON.stringify(data.previousSnapshot || {}),
        new_snapshot: JSON.stringify(data.newSnapshot || {}),
        changed_fields: JSON.stringify(data.changedFields || {}),
      })
      .returning('*');

    return this.mapRevision(row);
  }

  async getRevisions(
    tableId: string,
    recordId: string,
    limit = 50,
    offset = 0
  ): Promise<{ total: number; revisions: IRecordRevision[] }> {
    const db = this.enterpriseDb.db;

    const countRes = await db('custom_record_revisions')
      .where({ table_id: tableId, record_id: recordId })
      .count('* as count')
      .first();
    const total = Number(countRes?.count || 0);

    const rows = await db('custom_record_revisions')
      .where({ table_id: tableId, record_id: recordId })
      .orderBy('created_at', 'desc')
      .limit(limit)
      .offset(offset);

    return {
      total,
      revisions: rows.map((r) => this.mapRevision(r)),
    };
  }

  async getRevisionById(revisionId: string): Promise<IRecordRevision> {
    const db = this.enterpriseDb.db;
    const row = await db('custom_record_revisions').where({ id: revisionId }).first();
    if (!row) {
      throw new NotFoundException(`Revision ${revisionId} not found`);
    }
    return this.mapRevision(row);
  }

  async revertRecord(
    revisionId: string,
    actingUserId?: string,
    actingUserEmail?: string,
    usePreviousSnapshot = false
  ): Promise<{ reverted: boolean; recordId: string; restoredFields: Record<string, any> }> {
    const targetRev = await this.getRevisionById(revisionId);
    const db = this.enterpriseDb.db;

    // Get table metadata for physical table name
    const tableMeta = await db('table_meta').where({ id: targetRev.tableId }).first();
    const dbTableName = tableMeta ? tableMeta.db_table_name : targetRev.tableId;

    const hasTable = await db.schema.hasTable(dbTableName);
    if (!hasTable) {
      throw new NotFoundException(`Physical table ${dbTableName} not found`);
    }

    // Target state to restore
    const targetSnapshot = usePreviousSnapshot
      ? targetRev.previousSnapshot
      : targetRev.operation === 'DELETE'
      ? targetRev.previousSnapshot
      : targetRev.newSnapshot;

    // Capture current physical record state before revert
    const currentRecord = await db(dbTableName).where({ __id: targetRev.recordId }).first();

    const previousSnapshot = currentRecord ? { ...currentRecord } : {};
    const newSnapshot = { ...targetSnapshot };

    // Introspect active physical columns to protect against schema drift (dropped/renamed columns)
    const columnInfo = await db(dbTableName).columnInfo();
    const activeCols = new Set(Object.keys(columnInfo));

    const safeFields: Record<string, any> = {};
    for (const [k, v] of Object.entries(targetSnapshot)) {
      if (k !== '__id' && activeCols.has(k)) {
        safeFields[k] = v;
      }
    }

    // Atomically execute physical mutation and audit trail within a transaction
    return await db.transaction(async (trx) => {
      // Capture and lock current physical record state
      const currentRecord = await trx(dbTableName)
        .where({ __id: targetRev.recordId })
        .forUpdate()
        .first();

      const previousSnapshot = currentRecord ? { ...currentRecord } : {};
      const newSnapshot = { ...targetSnapshot };

      if (Object.keys(safeFields).length === 0) {
        if (targetRev.operation === 'CREATE' && usePreviousSnapshot) {
          // Rolling back a CREATE operation back to non-existent state
          await trx(dbTableName).where({ __id: targetRev.recordId }).del();
        } else {
          throw new BadRequestException(
            'Cannot revert record: none of the fields in this revision snapshot match active table columns.'
          );
        }
      } else {
        if (currentRecord) {
          await trx(dbTableName)
            .where({ __id: targetRev.recordId })
            .update(safeFields);
        } else {
          await trx(dbTableName).insert({
            __id: targetRev.recordId,
            ...safeFields,
          });
        }
      }

      // Log the revert operation in audit trail within the same transaction
      const [logged] = await trx('custom_record_revisions')
        .insert({
          base_id: targetRev.baseId,
          table_id: targetRev.tableId,
          record_id: targetRev.recordId,
          user_id: actingUserId || null,
          user_email: actingUserEmail || null,
          operation: 'REVERT',
          previous_snapshot: safeJsonStringify(previousSnapshot),
          new_snapshot: safeJsonStringify(newSnapshot),
          changed_fields: safeJsonStringify(safeFields),
        })
        .returning('*');

      this.logger.log(`Reverted record ${targetRev.recordId} in table ${dbTableName}`);

      return {
        reverted: true,
        recordId: targetRev.recordId,
        restoredFields: safeFields,
      };
    });
  }

  private mapRevision(row: any): IRecordRevision {
    return {
      id: row.id,
      baseId: row.base_id,
      tableId: row.table_id,
      recordId: row.record_id,
      userId: row.user_id,
      userEmail: row.user_email,
      operation: row.operation,
      changedFields: parseJsonSafe(row.changed_fields, {}),
      previousSnapshot: parseJsonSafe(row.previous_snapshot, {}),
      newSnapshot: parseJsonSafe(row.new_snapshot, {}),
      createdAt: row.created_at,
    };
  }
}
