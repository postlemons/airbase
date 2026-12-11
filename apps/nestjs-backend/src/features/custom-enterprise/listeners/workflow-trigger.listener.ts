import { Injectable, Logger, Optional } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Events } from '../../../event-emitter/events/event.enum';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import { ActivepiecesWorkflowEngineService } from '../services/activepieces-workflow-engine.service';

interface IWorkflowTriggerPayload {
  baseId?: string;
  tableId: string;
  recordId?: string | string[];
  recordIds?: string[];
  record?: Record<string, unknown> | Array<Record<string, unknown>>;
  oldRecord?: Record<string, unknown>;
  [key: string]: unknown;
}

interface IWorkflowTriggerEvent {
  payload?: IWorkflowTriggerPayload;
  [key: string]: unknown;
}

@Injectable()
export class WorkflowTriggerListener {
  private readonly logger = new Logger(WorkflowTriggerListener.name);

  constructor(
    private readonly workflowEngine: ActivepiecesWorkflowEngineService,
    @Optional() private readonly enterpriseDb?: EnterpriseDbService
  ) {}

  private async resolveBaseId(baseId?: string, tableId?: string): Promise<string> {
    if (baseId) return baseId;
    if (tableId && this.enterpriseDb) {
      try {
        const db = this.enterpriseDb.db;
        const meta = await db('table_meta').where({ id: tableId }).first();
        if (meta?.base_id) return meta.base_id;
      } catch (err) {
        this.logger.warn(`Could not resolve baseId for table ${tableId}: ${err}`);
      }
    }
    return 'default';
  }

  @OnEvent(Events.TABLE_RECORD_CREATE, { async: true })
  @OnEvent('record.create', { async: true })
  async handleRecordCreate(event: IWorkflowTriggerEvent) {
    if (!event) return;
    const payload = (event.payload || event) as IWorkflowTriggerPayload;
    const { baseId: rawBaseId, tableId, record } = payload;
    const baseId = await this.resolveBaseId(rawBaseId, tableId);
    const records = Array.isArray(record) ? record : [record];

    for (const rec of records) {
      if (!rec) continue;
      try {
        await this.workflowEngine.enqueueWorkflowTrigger(
          baseId,
          tableId,
          'record.created',
          { record: rec }
        );
      } catch (err) {
        this.logger.error('Failed to enqueue record.created workflow trigger', err);
      }
    }
  }

  @OnEvent(Events.TABLE_RECORD_UPDATE, { async: true })
  @OnEvent('record.update', { async: true })
  async handleRecordUpdate(event: IWorkflowTriggerEvent) {
    if (!event) return;
    const payload = (event.payload || event) as IWorkflowTriggerPayload;
    const { baseId: rawBaseId, tableId, record, oldRecord } = payload;
    const baseId = await this.resolveBaseId(rawBaseId, tableId);
    const records = Array.isArray(record) ? record : [record];

    for (const rec of records) {
      if (!rec) continue;
      try {
        await this.workflowEngine.enqueueWorkflowTrigger(
          baseId,
          tableId,
          'record.updated',
          { record: rec, oldRecord }
        );
      } catch (err) {
        this.logger.error('Failed to enqueue record.updated workflow trigger', err);
      }
    }
  }

  @OnEvent(Events.TABLE_RECORD_DELETE, { async: true })
  @OnEvent('record.delete', { async: true })
  async handleRecordDelete(event: IWorkflowTriggerEvent) {
    if (!event) return;
    const payload = (event.payload || event) as IWorkflowTriggerPayload;
    const { baseId: rawBaseId, tableId } = payload;
    const baseId = await this.resolveBaseId(rawBaseId, tableId);
    const rawRecordIds =
      payload.recordId || payload.recordIds || (payload.record as Record<string, unknown>)?.id;
    const recordIds = Array.isArray(rawRecordIds) ? rawRecordIds : [rawRecordIds];

    for (const recordId of recordIds) {
      if (!recordId) continue;
      try {
        await this.workflowEngine.enqueueWorkflowTrigger(
          baseId,
          tableId,
          'record.deleted',
          { recordId: String(recordId), oldRecord: payload.oldRecord || payload.record }
        );
      } catch (err) {
        this.logger.error('Failed to enqueue record.deleted workflow trigger', err);
      }
    }
  }
}
