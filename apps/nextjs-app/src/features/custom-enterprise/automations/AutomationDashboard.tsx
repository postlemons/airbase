import React, { useState, useMemo } from 'react';
import {
  Play,
  History,
  Trash2,
  Plus,
  Power,
  Workflow as WorkflowIcon,
  Zap,
  Clock,
  Code,
  GitBranch,
  Repeat,
  Send,
  Bot,
  Database,
  CheckCircle2,
  XCircle,
  AlertCircle,
} from 'lucide-react';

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

export interface AutomationDashboardProps {
  baseId: string;
  workflows?: IWorkflow[];
  isLoading?: boolean;
  onCreateWorkflow?: (workflow: Partial<IWorkflow>) => Promise<void>;
  onUpdateWorkflow?: (id: string, updates: Partial<IWorkflow>) => Promise<void>;
  onDeleteWorkflow?: (id: string) => Promise<void>;
  onTriggerWorkflow?: (id: string, payload?: Record<string, any>) => Promise<void>;
  onFetchLogs?: (workflowId: string) => Promise<IAutomationLog[]>;
}

export const TRIGGER_TYPES: { id: string; label: string; icon: React.ElementType }[] = [
  { id: 'RECORD_CREATED', label: 'When Record Created', icon: Zap },
  { id: 'RECORD_UPDATED', label: 'When Record Updated', icon: Clock },
  { id: 'RECORD_DELETED', label: 'When Record Deleted', icon: Trash2 },
  { id: 'WEBHOOK', label: 'Incoming Webhook', icon: Send },
  { id: 'CRON_SCHEDULE', label: 'Scheduled Cron', icon: Clock },
];

export const ACTION_TEMPLATES: {
  type: ActionType;
  name: string;
  displayName: string;
  icon: React.ElementType;
  description: string;
  defaultSettings: Record<string, any>;
}[] = [
  {
    type: 'PIECE_SLACK',
    name: 'slack_notification',
    displayName: 'Send Slack Notification',
    icon: Send,
    description: 'Post message to a Slack channel or webhook URL',
    defaultSettings: { channel: '#general', message: 'New record created: {{record.id}}' },
  },
  {
    type: 'PIECE_OPENAI',
    name: 'ai_enrichment',
    displayName: 'OpenAI Prompt & Completion',
    icon: Bot,
    description: 'Generate text or analyze record fields with OpenAI / LLM',
    defaultSettings: { model: 'gpt-4o', prompt: 'Summarize: {{record.notes}}' },
  },
  {
    type: 'AIRTABLE_SCRIPT',
    name: 'custom_sandbox_code',
    displayName: 'JavaScript / Sandbox Script',
    icon: Code,
    description: 'Execute custom JavaScript code securely in VM sandbox',
    defaultSettings: { code: 'console.log("Processing record:", input.record); return { success: true };' },
  },
  {
    type: 'HTTP_WEBHOOK',
    name: 'http_request',
    displayName: 'Outgoing HTTP Request',
    icon: Send,
    description: 'Call external REST API or webhook endpoint',
    defaultSettings: { method: 'POST', url: 'https://api.example.com/webhook', headers: {} },
  },
  {
    type: 'BRANCH',
    name: 'conditional_branch',
    displayName: 'Branch (If / Else Condition)',
    icon: GitBranch,
    description: 'Execute different action branches based on condition',
    defaultSettings: { condition: '{{record.status}} === "Approved"' },
  },
  {
    type: 'LOOP_ON_ITEMS',
    name: 'loop_items',
    displayName: 'Loop On Items',
    icon: Repeat,
    description: 'Iterate over a list of items or child records',
    defaultSettings: { itemsPath: '{{record.items}}' },
  },
  {
    type: 'TEABLE_RECORD_MUTATION',
    name: 'mutate_record',
    displayName: 'Teable Record Mutation',
    icon: Database,
    description: 'Create, update, or delete records in another table',
    defaultSettings: { operation: 'UPDATE', fields: {} },
  },
];

export const AutomationDashboard: React.FC<AutomationDashboardProps> = ({
  baseId,
  workflows = [],
  isLoading = false,
  onCreateWorkflow,
  onUpdateWorkflow,
  onDeleteWorkflow,
  onTriggerWorkflow,
  onFetchLogs,
}) => {
  const [selectedWorkflow, setSelectedWorkflow] = useState<IWorkflow | null>(null);
  const [logs, setLogs] = useState<IAutomationLog[]>([]);
  const [isLogsOpen, setIsLogsOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newWorkflowName, setNewWorkflowName] = useState('');
  const [newWorkflowDesc, setNewWorkflowDesc] = useState('');
  const [newTriggerType, setNewTriggerType] = useState('RECORD_CREATED');
  const [selectedActionType, setSelectedActionType] = useState<ActionType>('PIECE_SLACK');
  const [isTriggering, setIsTriggering] = useState<string | null>(null);

  const activeCount = useMemo(() => workflows.filter((w) => w.isEnabled).length, [workflows]);

  const handleToggle = async (workflow: IWorkflow) => {
    if (onUpdateWorkflow) {
      await onUpdateWorkflow(workflow.id, { isEnabled: !workflow.isEnabled });
    }
  };

  const handleTriggerTest = async (workflowId: string) => {
    if (!onTriggerWorkflow) return;
    setIsTriggering(workflowId);
    try {
      await onTriggerWorkflow(workflowId, { test: true, timestamp: Date.now() });
    } finally {
      setIsTriggering(null);
    }
  };

  const handleOpenLogs = async (workflow: IWorkflow) => {
    setSelectedWorkflow(workflow);
    setIsLogsOpen(true);
    if (onFetchLogs) {
      const fetched = await onFetchLogs(workflow.id);
      setLogs(fetched || []);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkflowName.trim() || !onCreateWorkflow) return;

    const actionTemplate = ACTION_TEMPLATES.find((a) => a.type === selectedActionType) || ACTION_TEMPLATES[0];

    const newWorkflow: Partial<IWorkflow> = {
      baseId,
      name: newWorkflowName.trim(),
      description: newWorkflowDesc.trim() || undefined,
      triggerType: newTriggerType,
      triggerConfig: {},
      isEnabled: true,
      flowActionRoot: {
        name: actionTemplate.name,
        displayName: actionTemplate.displayName,
        type: actionTemplate.type,
        settings: actionTemplate.defaultSettings,
      },
    };

    await onCreateWorkflow(newWorkflow);
    setIsCreateOpen(false);
    setNewWorkflowName('');
    setNewWorkflowDesc('');
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-background p-6">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2">
            <WorkflowIcon className="size-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Automations & Workflows
            </h1>
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
              Enterprise Activepieces Engine (Zero-Redis)
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Execute transactional DAG workflow automations backed by Supabase PostgreSQL queues.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{activeCount}</span> of {workflows.length} active
          </div>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label="Create New Automation"
          >
            <Plus className="size-4" />
            <span>Create Automation</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      {isLoading ? (
        <div className="flex flex-1 items-center justify-center p-12 text-sm text-muted-foreground">
          Loading automations...
        </div>
      ) : workflows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-border p-12 text-center">
          <WorkflowIcon className="mb-3 size-12 text-muted-foreground/60" />
          <h2 className="text-base font-semibold text-foreground">No automations configured yet</h2>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            Create automated triggers that notify Slack, execute sandbox scripts, run OpenAI prompts, or update records automatically.
          </p>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="mt-4 flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
          >
            <Plus className="size-3.5" />
            <span>Build First Automation</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
          {workflows.map((workflow) => {
            const TriggerIcon =
              TRIGGER_TYPES.find((t) => t.id === workflow.triggerType)?.icon || Zap;
            const ActionIcon =
              ACTION_TEMPLATES.find((a) => a.type === workflow.flowActionRoot?.type)?.icon || Code;

            return (
              <div
                key={workflow.id}
                className="flex flex-col justify-between rounded-lg border border-border bg-card p-4 shadow-sm transition hover:border-primary/50"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="rounded-md bg-muted p-1.5 text-foreground">
                        <TriggerIcon className="size-4" />
                      </div>
                      <h3 className="font-semibold text-sm text-foreground truncate" title={workflow.name}>
                        {workflow.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggle(workflow)}
                      aria-label={workflow.isEnabled ? 'Deactivate automation' : 'Activate automation'}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-ring ${
                        workflow.isEnabled ? 'bg-primary' : 'bg-muted'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-4 transform rounded-full bg-background shadow ring-0 transition duration-200 ease-in-out ${
                          workflow.isEnabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {workflow.description && (
                    <p className="mt-2 text-xs text-muted-foreground line-clamp-2">
                      {workflow.description}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      <TriggerIcon className="size-3" />
                      {workflow.triggerType}
                    </span>
                    <span className="text-muted-foreground/60 text-xs">→</span>
                    <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      <ActionIcon className="size-3" />
                      {workflow.flowActionRoot?.displayName || workflow.flowActionRoot?.type || 'Action'}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleTriggerTest(workflow.id)}
                      disabled={isTriggering === workflow.id}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-foreground hover:bg-muted focus:outline-none"
                      title="Trigger immediate test execution"
                      aria-label="Run Test"
                    >
                      <Play className="size-3 text-primary" />
                      <span>{isTriggering === workflow.id ? 'Running...' : 'Run Test'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenLogs(workflow)}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none"
                      title="View execution logs"
                      aria-label="View Logs"
                    >
                      <History className="size-3" />
                      <span>Logs</span>
                    </button>
                  </div>

                  {onDeleteWorkflow && (
                    <button
                      type="button"
                      onClick={() => onDeleteWorkflow(workflow.id)}
                      className="rounded p-1 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive focus:outline-none"
                      title="Delete workflow"
                      aria-label="Delete workflow"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Execution Logs Modal */}
      {isLogsOpen && selectedWorkflow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-lg border border-border bg-card p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Automation Logs: {selectedWorkflow.name}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Recent transaction runs executed via PostgreSQL SKIP LOCKED queue.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsLogsOpen(false)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Close logs dialog"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4">
              {logs.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No execution runs recorded yet. Click &quot;Run Test&quot; to execute this automation.
                </div>
              ) : (
                <div className="space-y-3">
                  {logs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-md border border-border bg-background p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {log.status === 'SUCCESS' ? (
                            <span className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="size-3.5" />
                              SUCCESS
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 font-semibold text-destructive">
                              <XCircle className="size-3.5" />
                              FAILED
                            </span>
                          )}
                          <span className="text-muted-foreground">
                            {new Date(log.executedAt).toLocaleTimeString()}
                          </span>
                        </div>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {log.durationMs}ms
                        </span>
                      </div>

                      {log.errorMessage && (
                        <div className="mt-2 rounded bg-destructive/10 p-2 text-destructive">
                          <span className="font-semibold">Error:</span> {log.errorMessage}
                        </div>
                      )}

                      {log.consoleOutput && (
                        <div className="mt-2 rounded bg-muted p-2 font-mono text-[11px] text-foreground overflow-x-auto whitespace-pre-wrap">
                          {log.consoleOutput}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-border pt-3 text-right">
              <button
                type="button"
                onClick={() => setIsLogsOpen(false)}
                className="rounded-md bg-muted px-4 py-2 text-xs font-medium text-foreground hover:bg-muted/80"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Automation Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateSubmit}
            className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-lg border border-border bg-card p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">Create New Automation</h2>
                <p className="text-xs text-muted-foreground">
                  Connect triggers to active actions with full DAG branching.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto py-4">
              <div>
                <label htmlFor="workflow-name-input" className="block text-xs font-medium text-foreground">
                  Automation Name *
                </label>
                <input
                  id="workflow-name-input"
                  type="text"
                  required
                  value={newWorkflowName}
                  onChange={(e) => setNewWorkflowName(e.target.value)}
                  placeholder="e.g. Notify Team on High Priority Record"
                  className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>

              <div>
                <label htmlFor="workflow-desc-input" className="block text-xs font-medium text-foreground">
                  Description
                </label>
                <input
                  id="workflow-desc-input"
                  type="text"
                  value={newWorkflowDesc}
                  onChange={(e) => setNewWorkflowDesc(e.target.value)}
                  placeholder="Optional details regarding workflow purpose"
                  className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>

              <div>
                <label htmlFor="workflow-trigger-select" className="block text-xs font-medium text-foreground">
                  Trigger Event
                </label>
                <select
                  id="workflow-trigger-select"
                  value={newTriggerType}
                  onChange={(e) => setNewTriggerType(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  {TRIGGER_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground">Initial Action Node</label>
                <div className="mt-2 grid grid-cols-1 gap-2">
                  {ACTION_TEMPLATES.map((tmpl) => {
                    const isSelected = selectedActionType === tmpl.type;
                    const Icon = tmpl.icon;
                    return (
                      <div
                        key={tmpl.type}
                        onClick={() => setSelectedActionType(tmpl.type)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedActionType(tmpl.type);
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        aria-pressed={isSelected}
                        className={`flex cursor-pointer items-start gap-3 rounded-md border p-2.5 transition focus:outline-none focus:ring-1 focus:ring-ring ${
                          isSelected
                            ? 'border-primary bg-primary/5 text-foreground'
                            : 'border-border bg-background text-muted-foreground hover:border-muted-foreground/40'
                        }`}
                      >
                        <div
                          className={`rounded p-1.5 ${
                            isSelected ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'
                          }`}
                        >
                          <Icon className="size-4" />
                        </div>
                        <div className="flex-1">
                          <div className="font-semibold text-xs text-foreground">{tmpl.displayName}</div>
                          <div className="text-[11px] text-muted-foreground">{tmpl.description}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-md border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
              >
                Create Automation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
