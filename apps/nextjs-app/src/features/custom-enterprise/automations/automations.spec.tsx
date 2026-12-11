import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import { AutomationDashboard, IWorkflow, IAutomationLog } from './AutomationDashboard';

const mockWorkflow: IWorkflow = {
  id: 'wf-123',
  baseId: 'bse-123',
  name: 'Slack on Lead',
  description: 'Notify when high priority record arrives',
  isEnabled: true,
  triggerType: 'RECORD_CREATED',
  triggerConfig: {},
  flowActionRoot: {
    name: 'slack_notification',
    displayName: 'Send Slack Notification',
    type: 'PIECE_SLACK',
    settings: { channel: '#leads' },
  },
  createdAt: '2026-10-20T00:00:00.000Z',
  updatedAt: '2026-10-20T00:00:00.000Z',
};

const mockLogs: IAutomationLog[] = [
  {
    id: 'log-1',
    workflowId: 'wf-123',
    baseId: 'bse-123',
    status: 'SUCCESS',
    triggerPayload: { recordId: 'rec-1' },
    stepResults: { slack: { ok: true } },
    consoleOutput: 'Slack notification posted successfully',
    durationMs: 42,
    executedAt: '2026-10-20T00:01:00.000Z',
  },
];

describe('AutomationDashboard', () => {
  it('renders empty state when no workflows exist', () => {
    render(<AutomationDashboard baseId="bse-123" workflows={[]} />);
    expect(screen.getByText('No automations configured yet')).toBeInTheDocument();
    expect(screen.getByText('Build First Automation')).toBeInTheDocument();
  });

  it('renders workflows with trigger and action details', () => {
    render(<AutomationDashboard baseId="bse-123" workflows={[mockWorkflow]} />);
    expect(screen.getByText('Slack on Lead')).toBeInTheDocument();
    expect(screen.getByText('Notify when high priority record arrives')).toBeInTheDocument();
    expect(screen.getByText('RECORD_CREATED')).toBeInTheDocument();
    expect(screen.getByText('Send Slack Notification')).toBeInTheDocument();
    expect(screen.getByText(/of 1 active/)).toBeInTheDocument();
  });

  it('calls onUpdateWorkflow when toggle button is clicked', () => {
    const onUpdate = vi.fn();
    render(<AutomationDashboard baseId="bse-123" workflows={[mockWorkflow]} onUpdateWorkflow={onUpdate} />);
    const toggleButton = screen.getByLabelText('Deactivate automation');
    fireEvent.click(toggleButton);
    expect(onUpdate).toHaveBeenCalledWith('wf-123', { isEnabled: false });
  });

  it('calls onTriggerWorkflow when Run Test button is clicked', async () => {
    const onTrigger = vi.fn().mockResolvedValue(undefined);
    render(<AutomationDashboard baseId="bse-123" workflows={[mockWorkflow]} onTriggerWorkflow={onTrigger} />);
    const runBtn = screen.getByLabelText('Run Test');
    await act(async () => {
      fireEvent.click(runBtn);
    });
    expect(onTrigger).toHaveBeenCalledWith('wf-123', expect.objectContaining({ test: true }));
  });

  it('opens logs modal and displays execution logs', async () => {
    const onFetchLogs = vi.fn().mockResolvedValue(mockLogs);
    render(
      <AutomationDashboard
        baseId="bse-123"
        workflows={[mockWorkflow]}
        onFetchLogs={onFetchLogs}
      />
    );
    const logsBtn = screen.getByLabelText('View Logs');
    await act(async () => {
      fireEvent.click(logsBtn);
    });
    expect(onFetchLogs).toHaveBeenCalledWith('wf-123');
    expect(await screen.findByText('Automation Logs: Slack on Lead')).toBeInTheDocument();
    expect(await screen.findByText('Slack notification posted successfully')).toBeInTheDocument();
  });

  it('opens create modal and submits new workflow', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(<AutomationDashboard baseId="bse-123" workflows={[]} onCreateWorkflow={onCreate} />);
    const createBtn = screen.getByLabelText('Create New Automation');
    await act(async () => {
      fireEvent.click(createBtn);
    });

    expect(screen.getByText('Create New Automation')).toBeInTheDocument();
    const nameInput = screen.getByPlaceholderText('e.g. Notify Team on High Priority Record');
    await act(async () => {
      fireEvent.change(nameInput, { target: { value: 'New Test Automation' } });
    });

    const submitBtn = screen.getByRole('button', { name: 'Create Automation' });
    await act(async () => {
      fireEvent.click(submitBtn);
    });

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        baseId: 'bse-123',
        name: 'New Test Automation',
        isEnabled: true,
      })
    );
  });
});
