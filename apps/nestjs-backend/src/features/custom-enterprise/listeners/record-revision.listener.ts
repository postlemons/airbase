import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Events } from '../../../event-emitter/events/event.enum';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import { RecordRevisionService } from '../services/record-revision.service';

interface IRecordPayload {
  baseId?: string;
  tableId: string;
  recordId?: string | string[];
  recordIds?: string[];
  record?: Record<string, unknown> | Array<Record<string, unknown>>;
  records?: Array<Record<string, unknown>>;
  prevRecord?: Record<string, unknown>;
  oldRecord?: Record<string, unknown>;
  previousRecord?: Record<string, unknown>;
  user?: { id?: string; email?: string };
  userId?: string;
  userEmail?: string;
}

interface IGenericEvent {
  payload?: IRecordPayload;
  context?: { user?: { id?: string; email?: string } };
  [key: string]: unknown;
}

@Injectable()
export class RecordRevisionListener {
  private readonly logger = new Logger(RecordRevisionListener.name);

  constructor(
    private readonly revisionService: RecordRevisionService,
    private readonly enterpriseDb: EnterpriseDbService
  ) {}

  private async resolveBaseId(baseId?: string, tableId?: string): Promise<string> {
    if (baseId) return baseId;
    if (tableId) {
      const db = this.enterpriseDb.db;
      const meta = await db('table_meta').where({ id: tableId }).first();
      if (meta?.base_id) return meta.base_id;
    }
    return 'default';
  }

  private extractUserInfo(
    payload: IRecordPayload,
    context?: { user?: { id?: string; email?: string } }
  ) {
    const user = payload.user || context?.user;
    return {
      userId: user?.id || payload.userId,
      userEmail: user?.email || payload.userEmail,
    };
  }

  private extractChangeFormat(fieldsObj: Record<string, unknown>) {
    let isChangeFormat = false;
    const prev: Record<string, unknown> = {};
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fieldsObj)) {
      if (v && typeof v === 'object' && ('oldValue' in v || 'newValue' in v)) {
        isChangeFormat = true;
        const change = v as { oldValue?: unknown; newValue?: unknown };
        prev[k] = change.oldValue;
        next[k] = change.newValue;
      }
    }
    return isChangeFormat ? { prev, next } : null;
  }

  private computeDiff(
    prev: Record<string, unknown>,
    next: Record<string, unknown>
  ): Record<string, unknown> {
    const diff: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(next)) {
      if (prev[k] !== v) {
        diff[k] = v;
      }
    }
    return diff;
  }

  private extractSnapshots(rec: Record<string, unknown>, prevRec?: Record<string, unknown>) {
    const rawFields = rec.fields;
    if (rawFields && typeof rawFields === 'object') {
      const fieldsObj = rawFields as Record<string, unknown>;
      const changeFormat = this.extractChangeFormat(fieldsObj);
      if (changeFormat) {
        return {
          previousSnapshot: changeFormat.prev,
          newSnapshot: changeFormat.next,
          changedFields: { ...changeFormat.next },
        };
      }
      const prevFields = (prevRec?.fields || prevRec || {}) as Record<string, unknown>;
      return {
        previousSnapshot: prevFields,
        newSnapshot: fieldsObj,
        changedFields: this.computeDiff(prevFields, fieldsObj),
      };
    }

    const prevSnapshot = (prevRec?.fields || prevRec || {}) as Record<string, unknown>;
    return {
      previousSnapshot: prevSnapshot,
      newSnapshot: rec,
      changedFields: this.computeDiff(prevSnapshot, rec),
    };
  }

  @OnEvent(Events.TABLE_RECORD_CREATE, { async: true })
  @OnEvent('record.create', { async: true })
  async handleRecordCreate(event: IGenericEvent) {
    if (!event) return;
    const payload = (event.payload || event) as IRecordPayload;
    const { userId, userEmail } = this.extractUserInfo(payload, event.context);
    const tableId = payload.tableId;

    try {
      const baseId = await this.resolveBaseId(payload.baseId, tableId);
      const rawRecords = payload.record || payload.records;
      const records = Array.isArray(rawRecords) ? rawRecords : [rawRecords];

      for (const rec of records) {
        if (!rec) continue;
        const recordId = String(rec.id || payload.recordId || '');
        const newSnapshot = ((rec.fields ? rec.fields : rec) || {}) as Record<string, unknown>;

        await this.revisionService.createRevision({
          baseId,
          tableId,
          recordId,
          userId,
          userEmail,
          operation: 'CREATE',
          newSnapshot,
          previousSnapshot: {},
          changedFields: newSnapshot,
        });
      }
    } catch (err) {
      this.logger.error('Failed to create record revision on create event', err);
    }
  }

  @OnEvent(Events.TABLE_RECORD_UPDATE, { async: true })
  @OnEvent('record.update', { async: true })
  async handleRecordUpdate(event: IGenericEvent) {
    if (!event) return;
    const payload = (event.payload || event) as IRecordPayload;
    const { userId, userEmail } = this.extractUserInfo(payload, event.context);
    const tableId = payload.tableId;

    try {
      const baseId = await this.resolveBaseId(payload.baseId, tableId);
      const rawRecords = payload.record || payload.records;
      const records = Array.isArray(rawRecords) ? rawRecords : [rawRecords];
      const prevRec = payload.prevRecord || payload.oldRecord || payload.previousRecord;

      for (const rec of records) {
        if (!rec) continue;
        const recordId = String(rec.id || payload.recordId || '');
        const { previousSnapshot, newSnapshot, changedFields } = this.extractSnapshots(
          rec,
          prevRec
        );

        await this.revisionService.createRevision({
          baseId,
          tableId,
          recordId,
          userId,
          userEmail,
          operation: 'UPDATE',
          previousSnapshot,
          newSnapshot,
          changedFields,
        });
      }
    } catch (err) {
      this.logger.error('Failed to create record revision on update event', err);
    }
  }

  @OnEvent(Events.TABLE_RECORD_DELETE, { async: true })
  @OnEvent('record.delete', { async: true })
  async handleRecordDelete(event: IGenericEvent) {
    if (!event) return;
    const payload = (event.payload || event) as IRecordPayload;
    const { userId, userEmail } = this.extractUserInfo(payload, event.context);
    const tableId = payload.tableId;

    try {
      const baseId = await this.resolveBaseId(payload.baseId, tableId);
      const rawRecordIds =
        payload.recordId || payload.recordIds || (payload.record as Record<string, unknown>)?.id;
      const recordIds = Array.isArray(rawRecordIds) ? rawRecordIds : [rawRecordIds];
      const prevRec =
        payload.prevRecord || payload.oldRecord || (payload.record as Record<string, unknown>);
      const previousSnapshot = (prevRec?.fields || prevRec || {}) as Record<string, unknown>;

      for (const recordId of recordIds) {
        if (!recordId) continue;
        await this.revisionService.createRevision({
          baseId,
          tableId,
          recordId: String(recordId),
          userId,
          userEmail,
          operation: 'DELETE',
          previousSnapshot,
          newSnapshot: {},
          changedFields: {},
        });
      }
    } catch (err) {
      this.logger.error('Failed to create record revision on delete event', err);
    }
  }
}
