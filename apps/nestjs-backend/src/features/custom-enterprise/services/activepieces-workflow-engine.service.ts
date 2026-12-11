import * as vm from 'vm';
import type { OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as Handlebars from 'handlebars';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import { parseJsonSafe, safeJsonStringify } from '../utils/json.utils';

export type ActionType =
  | 'BRANCH'
  | 'LOOP_ON_ITEMS'
  | 'HTTP_WEBHOOK'
  | 'AIRTABLE_SCRIPT'
  | 'PIECE_SLACK'
  | 'PIECE_TEAMS'
  | 'PIECE_OPENAI'
  | 'TEABLE_RECORD_MUTATION';

export interface FlowActionNode {
  name: string;
  displayName: string;
  type: ActionType;
  settings: Record<string, any>;
  nextAction?: FlowActionNode;
  onTrueAction?: FlowActionNode;
  onFalseAction?: FlowActionNode;
  firstLoopAction?: FlowActionNode;
}

export interface IWorkflow {
  id: string;
  baseId: string;
  tableId?: string;
  name: string;
  description?: string;
  isEnabled: boolean;
  triggerType: string;
  triggerConfig: Record<string, any>;
  flowActionRoot: FlowActionNode;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IAutomationLog {
  id: string;
  workflowId: string;
  baseId: string;
  triggerRecordId?: string;
  status: 'SUCCESS' | 'FAILED';
  triggerPayload: Record<string, any>;
  stepResults: Record<string, any>;
  consoleOutput: string;
  errorMessage?: string;
  durationMs: number;
  executedAt: string;
}

@Injectable()
export class ActivepiecesWorkflowEngineService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ActivepiecesWorkflowEngineService.name);
  private pollTimer: NodeJS.Timeout | null = null;
  private isPolling = false;
  private autoPollEnabled = true;

  constructor(private readonly enterpriseDb: EnterpriseDbService) {
    Handlebars.registerHelper('json', (ctx) => JSON.stringify(ctx));
  }

  onModuleInit() {
    // Poll Supabase Postgres Queue every 1500ms using FOR UPDATE SKIP LOCKED
    if (this.autoPollEnabled) {
      this.pollTimer = setInterval(() => {
        this.processNextPendingJobs().catch((err) => {
          this.logger.error('Error in workflow polling loop', err);
        });
      }, 1500);
      this.logger.log(
        'Activepieces-style Workflow Engine started on Supabase Postgres Queue (Zero-Redis).'
      );
    }
  }

  onModuleDestroy() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  setAutoPoll(enabled: boolean): void {
    this.autoPollEnabled = enabled;
    if (!enabled && this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async createWorkflow(data: {
    baseId: string;
    tableId?: string;
    name: string;
    description?: string;
    triggerType: string;
    triggerConfig?: Record<string, any>;
    flowActionRoot: FlowActionNode;
    createdBy?: string;
  }): Promise<IWorkflow> {
    const db = this.enterpriseDb.db;
    const [row] = await db('custom_workflows')
      .insert({
        base_id: data.baseId,
        table_id: data.tableId || null,
        name: data.name,
        description: data.description || null,
        trigger_type: data.triggerType,
        trigger_config: JSON.stringify(data.triggerConfig || {}),
        flow_action_root: JSON.stringify(data.flowActionRoot || {}),
        created_by: data.createdBy || null,
      })
      .returning('*');

    return this.mapWorkflow(row);
  }

  async getWorkflows(baseId: string): Promise<IWorkflow[]> {
    const db = this.enterpriseDb.db;
    const rows = await db('custom_workflows')
      .where({ base_id: baseId })
      .orderBy('created_at', 'desc');
    return rows.map((r) => this.mapWorkflow(r));
  }

  async getWorkflowById(workflowId: string): Promise<IWorkflow> {
    const db = this.enterpriseDb.db;
    const row = await db('custom_workflows').where({ id: workflowId }).first();
    if (!row) {
      throw new NotFoundException(`Workflow ${workflowId} not found`);
    }
    return this.mapWorkflow(row);
  }

  async updateWorkflow(
    workflowId: string,
    data: {
      name?: string;
      description?: string;
      isEnabled?: boolean;
      triggerType?: string;
      triggerConfig?: Record<string, any>;
      flowActionRoot?: FlowActionNode;
    }
  ): Promise<IWorkflow> {
    const db = this.enterpriseDb.db;
    const [updated] = await db('custom_workflows')
      .where({ id: workflowId })
      .update({
        ...(data.name != null ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.isEnabled !== undefined ? { is_enabled: data.isEnabled } : {}),
        ...(data.triggerType != null ? { trigger_type: data.triggerType } : {}),
        ...(data.triggerConfig ? { trigger_config: JSON.stringify(data.triggerConfig) } : {}),
        ...(data.flowActionRoot ? { flow_action_root: JSON.stringify(data.flowActionRoot) } : {}),
        updated_at: db.fn.now(),
      })
      .returning('*');

    if (!updated) {
      throw new NotFoundException(`Workflow ${workflowId} not found`);
    }
    return this.mapWorkflow(updated);
  }

  async deleteWorkflow(workflowId: string): Promise<void> {
    const db = this.enterpriseDb.db;
    const count = await db('custom_workflows').where({ id: workflowId }).del();
    if (!count) {
      throw new NotFoundException(`Workflow ${workflowId} not found`);
    }
  }

  async enqueueWorkflowTrigger(
    baseId: string,
    tableId: string,
    triggerType: string,
    payload: Record<string, any>
  ): Promise<number> {
    const db = this.enterpriseDb.db;
    const workflows = await db('custom_workflows')
      .where({
        base_id: baseId,
        trigger_type: triggerType,
        is_enabled: true,
      })
      .andWhere((qb) => {
        qb.where({ table_id: tableId }).orWhereNull('table_id');
      });

    for (const wf of workflows) {
      await db('custom_automation_queue').insert({
        workflow_id: wf.id,
        base_id: baseId,
        trigger_payload: JSON.stringify(payload),
        status: 'PENDING',
        next_run_at: db.fn.now(),
      });
    }

    return workflows.length;
  }

  async processNextPendingJobs(limit = 5): Promise<number> {
    if (this.isPolling) return 0;
    this.isPolling = true;
    const db = this.enterpriseDb.db;
    let processedCount = 0;

    try {
      // 1. First, reap zombie jobs stuck in PROCESSING where attempts >= max_attempts
      const staleThreshold = new Date(Date.now() - 5 * 60 * 1000);
      await db('custom_automation_queue')
        .where('status', 'PROCESSING')
        .andWhere('locked_at', '<=', staleThreshold)
        .andWhere(db.raw('COALESCE(attempts, 0) >= COALESCE(max_attempts, 3)'))
        .update({
          status: 'FAILED',
          error_message: 'Stale job exceeded maximum retry attempts',
          locked_at: null,
        });

      // Lightweight peek before opening a transaction to avoid connection thrashing when idle
      const hasCandidate = await db('custom_automation_queue')
        .where((qb) => {
          qb.where('status', 'PENDING')
            .andWhere('next_run_at', '<=', db.fn.now())
            .andWhere(db.raw('COALESCE(attempts, 0) < COALESCE(max_attempts, 3)'));
        })
        .orWhere((qb) => {
          qb.where('status', 'PROCESSING')
            .andWhere('locked_at', '<=', staleThreshold)
            .andWhere(db.raw('COALESCE(attempts, 0) < COALESCE(max_attempts, 3)'));
        })
        .first('id');

      if (!hasCandidate) {
        return 0;
      }

      // Claim up to `limit` pending jobs atomically via PostgreSQL FOR UPDATE SKIP LOCKED
      // Also automatically reclaims orphaned jobs stuck in PROCESSING where locked_at <= NOW() - 5 minutes
      const claimedJobs = await db.transaction(async (trx) => {
        const rows = await trx('custom_automation_queue')
          .where((qb) => {
            qb.where('status', 'PENDING')
              .andWhere('next_run_at', '<=', trx.fn.now())
              .andWhere(trx.raw('COALESCE(attempts, 0) < COALESCE(max_attempts, 3)'));
          })
          .orWhere((qb) => {
            qb.where('status', 'PROCESSING')
              .andWhere('locked_at', '<=', staleThreshold)
              .andWhere(trx.raw('COALESCE(attempts, 0) < COALESCE(max_attempts, 3)'));
          })
          .orderBy('next_run_at', 'asc')
          .limit(limit)
          .forUpdate()
          .skipLocked();

        if (rows.length > 0) {
          await trx('custom_automation_queue')
            .whereIn(
              'id',
              rows.map((r) => r.id)
            )
            .update({
              status: 'PROCESSING',
              locked_at: trx.fn.now(),
              attempts: trx.raw('COALESCE(attempts, 0) + 1'),
            });
        }
        return rows;
      });

      for (const job of claimedJobs) {
        await this.executeJob(job);
        processedCount++;
      }
    } catch (err) {
      this.logger.error('Error polling custom_automation_queue', err);
    } finally {
      this.isPolling = false;
    }

    return processedCount;
  }

  async executeJob(job: any): Promise<void> {
    const startTime = Date.now();
    const db = this.enterpriseDb.db;
    const workflow = await db('custom_workflows').where({ id: job.workflow_id }).first();
    if (!workflow) {
      await db('custom_automation_queue').where({ id: job.id }).update({
        status: 'FAILED',
        error_message: 'Associated workflow not found',
      });
      return;
    }

    const consoleLogs: string[] = [];
    const stepOutputs: Record<string, any> = {};
    let triggerPayload: Record<string, any> = {};
    let executionScope: Record<string, any> = {
      trigger: {},
      record: {},
      oldRecord: {},
      steps: stepOutputs,
    };

    try {
      try {
        triggerPayload = parseJsonSafe(job.trigger_payload, {});
      } catch (parseErr: any) {
        throw new Error(`Invalid trigger payload JSON: ${parseErr.message}`);
      }

      executionScope = {
        baseId: workflow.base_id || job.base_id,
        tableId: workflow.table_id,
        trigger: triggerPayload,
        record: triggerPayload.record || triggerPayload,
        oldRecord: triggerPayload.oldRecord || {},
        steps: stepOutputs,
      };

      const flowRoot: FlowActionNode = parseJsonSafe(
        workflow.flow_action_root,
        {} as FlowActionNode
      );

      if (flowRoot && flowRoot.type) {
        await this.executeActionTree(flowRoot, executionScope, consoleLogs);
      }

      await db('custom_automation_queue').where({ id: job.id }).update({
        status: 'COMPLETED',
        locked_at: null,
      });
      await db('custom_automation_logs').insert({
        workflow_id: workflow.id,
        base_id: workflow.base_id,
        trigger_record_id: String(executionScope.record?.id || executionScope.record?.__id || ''),
        status: 'SUCCESS',
        trigger_payload: safeJsonStringify(triggerPayload),
        step_results: safeJsonStringify(stepOutputs),
        console_output: consoleLogs.join('\n'),
        duration_ms: Date.now() - startTime,
      });
    } catch (err: any) {
      const attempts = Number(job.attempts || 0) + 1;
      const failedPermanently = attempts >= Number(job.max_attempts || 3);
      // Exponential backoff with jitter (2s, 4s, 8s...) capped at 60s
      const backoffMs = Math.min(
        60000,
        Math.pow(2, attempts) * 1000 + Math.floor(Math.random() * 1000)
      );

      await db('custom_automation_queue')
        .where({ id: job.id })
        .update({
          status: failedPermanently ? 'FAILED' : 'PENDING',
          attempts,
          next_run_at: new Date(Date.now() + backoffMs),
          locked_at: null,
          error_message: err.message,
        });

      await db('custom_automation_logs').insert({
        workflow_id: workflow.id,
        base_id: workflow.base_id,
        trigger_record_id: String(executionScope.record?.id || executionScope.record?.__id || ''),
        status: 'FAILED',
        trigger_payload: safeJsonStringify(triggerPayload),
        step_results: safeJsonStringify(stepOutputs),
        console_output: consoleLogs.join('\n'),
        error_message: err.message,
        duration_ms: Date.now() - startTime,
      });
    }
  }

  // Recursive DAG Action Executor (ported from Activepieces packages/engine/src/lib/handler/)
  async executeActionTree(
    node: FlowActionNode | undefined,
    scope: Record<string, any>,
    consoleLogs: string[],
    depth = 0
  ): Promise<void> {
    if (!node || depth > 20) return;
    const db = this.enterpriseDb.db;

    switch (node.type) {
      case 'BRANCH': {
        const { field, operator, value } = node.settings || {};
        const actual = Handlebars.compile(`{{${field}}}`)(scope);
        let isMatch = false;

        if (operator === 'contains') {
          isMatch = String(actual).includes(String(value));
        } else if (operator === 'gt') {
          isMatch = Number(actual) > Number(value);
        } else if (operator === 'lt') {
          isMatch = Number(actual) < Number(value);
        } else if (operator === '!=' || operator === 'isNot') {
          isMatch = String(actual) !== String(value);
        } else {
          isMatch = String(actual) === String(value);
        }

        scope.steps[node.name] = { branchEvaluated: isMatch, evaluatedValue: actual };
        if (isMatch && node.onTrueAction) {
          await this.executeActionTree(node.onTrueAction, scope, consoleLogs, depth + 1);
        } else if (!isMatch && node.onFalseAction) {
          await this.executeActionTree(node.onFalseAction, scope, consoleLogs, depth + 1);
        }
        break;
      }

      case 'LOOP_ON_ITEMS': {
        const itemsPath = node.settings?.itemsPath || 'items';
        const rawItems = itemsPath.includes('.')
          ? itemsPath.split('.').reduce((acc: any, part: string) => acc?.[part], scope)
          : scope[itemsPath];

        // Cap loop iterations to 500 to avoid runaway memory/CPU starvation
        const itemsArray = (Array.isArray(rawItems) ? rawItems : []).slice(0, 500);
        const loopResults: any[] = [];
        const prevLoop = scope.loop;

        if (node.firstLoopAction) {
          for (let index = 0; index < itemsArray.length; index++) {
            scope.loop = { item: itemsArray[index], index };
            await this.executeActionTree(node.firstLoopAction, scope, consoleLogs, depth + 1);
            loopResults.push({ index, item: itemsArray[index] });
          }
        }
        scope.loop = prevLoop;
        scope.steps[node.name] = { iterations: loopResults.length };
        break;
      }

      case 'HTTP_WEBHOOK': {
        const bodyStr = Handlebars.compile(node.settings?.bodyTemplate || '{{json record}}')(scope);
        const url = node.settings?.url;
        if (!url) {
          throw new Error('HTTP_WEBHOOK requires url');
        }

        const method = node.settings?.method || 'POST';
        try {
          const res = await fetch(url, {
            method,
            signal: AbortSignal.timeout(10000),
            headers: { 'Content-Type': 'application/json', ...(node.settings?.headers || {}) },
            body: ['GET', 'HEAD'].includes(method) ? undefined : bodyStr,
          });

          const text = await res.text();
          let parsed: any = text;
          try {
            parsed = JSON.parse(text);
          } catch {}

          scope.steps[node.name] = { status: res.status, ok: res.ok, body: parsed };
        } catch (fetchErr: any) {
          scope.steps[node.name] = { status: 0, ok: false, error: fetchErr.message };
          throw fetchErr;
        }
        break;
      }

      case 'PIECE_SLACK':
      case 'PIECE_TEAMS': {
        const text = Handlebars.compile(node.settings?.messageTemplate || '')(scope);
        const webhookUrl = node.settings?.webhookUrl;
        if (webhookUrl) {
          await fetch(webhookUrl, {
            method: 'POST',
            signal: AbortSignal.timeout(10000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text }),
          });
        }
        scope.steps[node.name] = { sent: true, text };
        break;
      }

      case 'AIRTABLE_SCRIPT': {
        // Airtable Scripting API Compatibility Sandbox
        const scriptOutputs: Record<string, any> = {};
        const baseId = scope.baseId;

        const findTable = async (tableNameOrId: string) => {
          if (!tableNameOrId) {
            throw new Error(`Invalid table identifier: ${tableNameOrId}`);
          }
          const tableMeta = await db('table_meta')
            .where({ base_id: baseId })
            .andWhere((qb) => {
              qb.where({ id: tableNameOrId }).orWhere({ name: tableNameOrId });
            })
            .first();

          if (!tableMeta) {
            throw new Error(`Table '${tableNameOrId}' not found or unauthorized in base ${baseId}`);
          }
          return tableMeta;
        };

        const sandbox = {
          console: {
            log: (...args: any[]) =>
              consoleLogs.push(
                args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')
              ),
            error: (...args: any[]) =>
              consoleLogs.push(
                '[ERROR] ' +
                  args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')
              ),
          },
          fetch,
          input: {
            config: () => ({ ...scope.record, ...(node.settings?.inputVariables || {}) }),
          },
          output: {
            set: (k: string, v: any) => {
              scriptOutputs[k] = v;
            },
          },
          base: {
            getTable: (tableNameOrId: string) => ({
              selectRecordsAsync: async () => {
                const tableMeta = await findTable(tableNameOrId);
                const physicalTable = tableMeta.db_table_name;
                const exists = await db.schema.hasTable(physicalTable);
                const rows = exists ? await db(physicalTable).select('*').limit(1000) : [];
                return { records: rows };
              },
              createRecordAsync: async (fields: Record<string, any>) => {
                const tableMeta = await findTable(tableNameOrId);
                const physicalTable = tableMeta.db_table_name;
                const [inserted] = await db(physicalTable).insert(fields).returning('*');
                return inserted;
              },
              updateRecordAsync: async (recordId: string, fields: Record<string, any>) => {
                const tableMeta = await findTable(tableNameOrId);
                const physicalTable = tableMeta.db_table_name;
                await db(physicalTable).where({ __id: recordId }).update(fields);
              },
              deleteRecordAsync: async (recordId: string) => {
                const tableMeta = await findTable(tableNameOrId);
                const physicalTable = tableMeta.db_table_name;
                await db(physicalTable).where({ __id: recordId }).del();
              },
            }),
          },
        };

        const code = `(async () => { ${node.settings?.code || ''} })()`;
        let scriptTimer: NodeJS.Timeout | undefined;
        try {
          const scriptPromise = vm.runInNewContext(code, sandbox, { timeout: 15000 });
          const timeoutPromise = new Promise((_, reject) => {
            scriptTimer = setTimeout(
              () => reject(new Error('Script execution timed out after 15000ms')),
              15000
            );
          });
          await Promise.race([scriptPromise, timeoutPromise]);
        } finally {
          if (scriptTimer) {
            clearTimeout(scriptTimer);
          }
        }
        scope.steps[node.name] = scriptOutputs;
        break;
      }

      case 'TEABLE_RECORD_MUTATION': {
        const { targetTableId, operation, recordFields, recordId } = node.settings || {};
        const tableMeta = await db('table_meta').where({ id: targetTableId }).first();
        const physicalTable = tableMeta ? tableMeta.db_table_name : targetTableId;

        const exists = physicalTable ? await db.schema.hasTable(physicalTable) : false;
        if (exists) {
          // Interpolate template values in recordFields using Handlebars
          const interpolatedFields: Record<string, any> = {};
          for (const [k, v] of Object.entries(recordFields || {})) {
            if (typeof v === 'string' && v.includes('{{')) {
              try {
                interpolatedFields[k] = Handlebars.compile(v)(scope);
              } catch {
                interpolatedFields[k] = v;
              }
            } else {
              interpolatedFields[k] = v;
            }
          }

          if (operation === 'CREATE') {
            const [inserted] = await db(physicalTable).insert(interpolatedFields).returning('*');
            scope.steps[node.name] = { created: inserted };
          } else if (operation === 'UPDATE' && recordId) {
            const resolvedRecordId =
              typeof recordId === 'string' && recordId.includes('{{')
                ? Handlebars.compile(recordId)(scope)
                : recordId;
            if (resolvedRecordId) {
              await db(physicalTable).where({ __id: resolvedRecordId }).update(interpolatedFields);
              scope.steps[node.name] = { updated: resolvedRecordId };
            }
          } else if (operation === 'DELETE' && recordId) {
            const resolvedRecordId =
              typeof recordId === 'string' && recordId.includes('{{')
                ? Handlebars.compile(recordId)(scope)
                : recordId;
            if (resolvedRecordId) {
              await db(physicalTable).where({ __id: resolvedRecordId }).del();
              scope.steps[node.name] = { deleted: resolvedRecordId };
            }
          }
        }
        break;
      }
    }

    if (node.nextAction) {
      await this.executeActionTree(node.nextAction, scope, consoleLogs, depth + 1);
    }
  }

  async getAutomationLogs(workflowId: string, limit = 50): Promise<IAutomationLog[]> {
    const db = this.enterpriseDb.db;
    const rows = await db('custom_automation_logs')
      .where({ workflow_id: workflowId })
      .orderBy('executed_at', 'desc')
      .limit(limit);

    return rows.map((r) => ({
      id: r.id,
      workflowId: r.workflow_id,
      baseId: r.base_id,
      triggerRecordId: r.trigger_record_id,
      status: r.status,
      triggerPayload: parseJsonSafe(r.trigger_payload, {}),
      stepResults: parseJsonSafe(r.step_results, {}),
      consoleOutput: r.console_output || '',
      errorMessage: r.error_message,
      error_message: r.error_message,
      durationMs: Number(r.duration_ms || 0),
      executedAt: r.executed_at,
    }));
  }

  async pruneOldAutomationLogs(retentionDays = 30): Promise<number> {
    const db = this.enterpriseDb.db;
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const deleted = await db('custom_automation_logs').where('executed_at', '<', cutoff).delete();
    this.logger.log(`Pruned ${deleted} automation logs older than ${retentionDays} days`);
    return deleted;
  }

  private mapWorkflow(row: any): IWorkflow {
    return {
      id: row.id,
      baseId: row.base_id,
      tableId: row.table_id,
      name: row.name,
      description: row.description,
      isEnabled: row.is_enabled,
      triggerType: row.trigger_type,
      triggerConfig: parseJsonSafe(row.trigger_config, {}),
      flowActionRoot: parseJsonSafe(row.flow_action_root, {} as FlowActionNode),
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
