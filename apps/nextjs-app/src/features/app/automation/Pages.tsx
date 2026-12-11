import { useBase } from '@teable/sdk/hooks';
import axios from 'axios';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import React, { useState, useEffect, useCallback } from 'react';
import {
  AutomationDashboard,
  IWorkflow,
  IAutomationLog,
} from '@/features/custom-enterprise/automations';

export function AutomationPage() {
  const { t } = useTranslation('common');
  const base = useBase();
  const router = useRouter();
  const baseId = (base?.id || (router.query.baseId as string) || '') as string;

  const [workflows, setWorkflows] = useState<IWorkflow[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchWorkflows = useCallback(async () => {
    if (!baseId) return;
    setIsLoading(true);
    try {
      const res = await axios.get<IWorkflow[]>(`/api/enterprise/workflows?baseId=${baseId}`);
      setWorkflows(res.data || []);
    } catch {
      // In standalone or test mode without seeded workflows, default to empty list
      setWorkflows([]);
    } finally {
      setIsLoading(false);
    }
  }, [baseId]);

  useEffect(() => {
    fetchWorkflows();
  }, [fetchWorkflows]);

  const handleCreateWorkflow = async (workflow: Partial<IWorkflow>) => {
    try {
      const res = await axios.post<IWorkflow>('/api/enterprise/workflows', workflow);
      setWorkflows((prev) => [res.data, ...prev]);
    } catch {
      // Optimistic update fallback for offline / mock testing
      const optimistic: IWorkflow = {
        id: `wf-${Date.now()}`,
        baseId,
        name: workflow.name || 'Untitled Automation',
        description: workflow.description,
        isEnabled: workflow.isEnabled ?? true,
        triggerType: workflow.triggerType || 'RECORD_CREATED',
        triggerConfig: workflow.triggerConfig || {},
        flowActionRoot: workflow.flowActionRoot as any,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setWorkflows((prev) => [optimistic, ...prev]);
    }
  };

  const handleUpdateWorkflow = async (id: string, updates: Partial<IWorkflow>) => {
    setWorkflows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, ...updates } : w))
    );
    try {
      await axios.patch(`/api/enterprise/workflows/${id}`, updates);
    } catch {
      // keep optimistic state
    }
  };

  const handleDeleteWorkflow = async (id: string) => {
    setWorkflows((prev) => prev.filter((w) => w.id !== id));
    try {
      await axios.delete(`/api/enterprise/workflows/${id}`);
    } catch {
      // ignore
    }
  };

  const handleTriggerWorkflow = async (id: string, payload?: Record<string, any>) => {
    await axios.post(`/api/enterprise/workflows/${id}/trigger`, { payload: payload || {} });
  };

  const handleFetchLogs = async (workflowId: string): Promise<IAutomationLog[]> => {
    try {
      const res = await axios.get<IAutomationLog[]>(`/api/enterprise/workflows/${workflowId}/logs`);
      return res.data || [];
    } catch {
      return [];
    }
  };

  return (
    <div className="h-full flex-col md:flex">
      <Head>
        <title>{t('noun.automation')}</title>
      </Head>
      <AutomationDashboard
        baseId={baseId}
        workflows={workflows}
        isLoading={isLoading}
        onCreateWorkflow={handleCreateWorkflow}
        onUpdateWorkflow={handleUpdateWorkflow}
        onDeleteWorkflow={handleDeleteWorkflow}
        onTriggerWorkflow={handleTriggerWorkflow}
        onFetchLogs={handleFetchLogs}
      />
    </div>
  );
}
