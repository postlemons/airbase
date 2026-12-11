import React, { useState } from 'react';

export type LlmProviderType =
  | 'openai'
  | 'anthropic'
  | 'ollama'
  | 'groq'
  | 'xai'
  | 'mistral'
  | 'deepseek';

export interface LlmProviderConfig {
  id: string;
  provider: LlmProviderType;
  name: string;
  defaultModel: string;
  baseUrl?: string;
  apiKey?: string;
  isActive: boolean;
  createdAt?: string;
}

export function formatMaskedApiKey(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export interface LlmProviderSettingsProps {
  baseId?: string;
  spaceId?: string;
  providers: LlmProviderConfig[];
  onAddProvider?: (provider: {
    provider: LlmProviderType;
    name: string;
    defaultModel: string;
    baseUrl?: string;
    apiKey?: string;
  }) => Promise<void>;
  onToggleActive?: (id: string, isActive: boolean) => Promise<void>;
  onDeleteProvider?: (id: string) => Promise<void>;
  onTestCompletion?: (id: string, prompt: string) => Promise<{ completion: string; tokensUsed: number }>;
}

export const PROVIDER_DEFAULTS: Record<
  LlmProviderType,
  { label: string; defaultModel: string; defaultBaseUrl?: string }
> = {
  openai: {
    label: 'OpenAI',
    defaultModel: 'gpt-4o',
    defaultBaseUrl: 'https://api.openai.com/v1',
  },
  anthropic: {
    label: 'Anthropic Claude',
    defaultModel: 'claude-3-5-sonnet-latest',
    defaultBaseUrl: 'https://api.anthropic.com',
  },
  ollama: {
    label: 'Ollama (Local / Self-Hosted)',
    defaultModel: 'llama3:8b',
    defaultBaseUrl: 'http://localhost:11434',
  },
  groq: {
    label: 'Groq Cloud',
    defaultModel: 'llama-3.3-70b-versatile',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
  },
  xai: {
    label: 'xAI Grok',
    defaultModel: 'grok-2-latest',
    defaultBaseUrl: 'https://api.x.ai/v1',
  },
  mistral: {
    label: 'Mistral AI',
    defaultModel: 'mistral-large-latest',
    defaultBaseUrl: 'https://api.mistral.ai/v1',
  },
  deepseek: {
    label: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
  },
};

export const LlmProviderSettings: React.FC<LlmProviderSettingsProps> = ({
  providers,
  onAddProvider,
  onToggleActive,
  onDeleteProvider,
  onTestCompletion,
}) => {
  const [selectedProvider, setSelectedProvider] = useState<LlmProviderType>('openai');
  const [name, setName] = useState('Enterprise OpenAI');
  const [defaultModel, setDefaultModel] = useState('gpt-4o');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ id: string; text: string; tokens: number } | null>(
    null
  );

  const handleProviderSelect = (p: LlmProviderType) => {
    setSelectedProvider(p);
    setName(`Enterprise ${PROVIDER_DEFAULTS[p].label}`);
    setDefaultModel(PROVIDER_DEFAULTS[p].defaultModel);
    setBaseUrl(PROVIDER_DEFAULTS[p].defaultBaseUrl || '');
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddProvider) return;
    setIsAdding(true);
    try {
      await onAddProvider({
        provider: selectedProvider,
        name,
        defaultModel,
        baseUrl: baseUrl || undefined,
        apiKey: apiKey || undefined,
      });
      setApiKey('');
    } finally {
      setIsAdding(false);
    }
  };

  const handleTest = async (providerId: string) => {
    if (!onTestCompletion) return;
    setTestingId(providerId);
    setTestResult(null);
    try {
      const res = await onTestCompletion(
        providerId,
        'Test prompt: verify model connectivity and latency.'
      );
      setTestResult({ id: providerId, text: res.completion, tokens: res.tokensUsed });
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="bg-card text-card-foreground rounded-lg border border-border shadow-sm p-6 space-y-6">
      <div>
        <h2 className="text-base font-bold text-foreground">BYOK Multi-LLM AI Generators</h2>
        <p className="text-xs text-muted-foreground mt-1">
          Bring Your Own Key (BYOK) for 7 enterprise AI providers. Keys are AES-256 encrypted in
          PostgreSQL and masked in UI.
        </p>
      </div>

      {/* Add Provider Form */}
      <form
        onSubmit={handleAddSubmit}
        className="p-4 bg-muted/40 rounded-lg border border-border space-y-4"
      >
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Register New Provider
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-foreground mb-1">AI Provider</label>
            <select
              value={selectedProvider}
              onChange={(e) => handleProviderSelect(e.target.value as LlmProviderType)}
              className="w-full text-xs p-2 bg-background text-foreground border border-input rounded-md focus:ring-1 focus:ring-ring focus:outline-none"
            >
              {Object.entries(PROVIDER_DEFAULTS).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">Display Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full text-xs p-2 bg-background text-foreground border border-input rounded-md focus:ring-1 focus:ring-ring focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">Default Model</label>
            <input
              type="text"
              value={defaultModel}
              onChange={(e) => setDefaultModel(e.target.value)}
              className="w-full text-xs p-2 bg-background text-foreground border border-input rounded-md focus:ring-1 focus:ring-ring focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Base URL (Optional)
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="e.g. https://api.openai.com/v1"
              className="w-full text-xs p-2 bg-background text-foreground border border-input rounded-md focus:ring-1 focus:ring-ring focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-foreground mb-1">
              API Key (leave blank for local Ollama)
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
              autoComplete="new-password"
              spellCheck={false}
              className="w-full text-xs p-2 bg-background text-foreground border border-input rounded-md focus:ring-1 focus:ring-ring focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isAdding}
            className="text-xs px-4 py-2 bg-primary text-primary-foreground rounded-md font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors shadow-sm"
          >
            {isAdding ? 'Adding Provider...' : '+ Add AI Provider'}
          </button>
        </div>
      </form>

      {/* Configured Providers List */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Configured AI Providers ({providers.length})
        </h3>

        {providers.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-lg">
            No AI providers configured. Register your OpenAI, Anthropic, or Ollama provider above.
          </div>
        ) : (
          providers.map((p) => (
            <div
              key={p.id}
              className="p-4 bg-card border border-border rounded-lg shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-foreground">{p.name}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-muted text-muted-foreground border border-border">
                    {p.provider}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                      p.isActive
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {p.isActive ? 'Active' : 'Disabled'}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground flex items-center gap-4">
                  <span>Model: <strong className="font-mono text-foreground">{p.defaultModel}</strong></span>
                  {p.apiKey && (
                    <span>Key: <strong className="font-mono text-foreground">{formatMaskedApiKey(p.apiKey)}</strong></span>
                  )}
                  {p.baseUrl && (
                    <span className="truncate max-w-xs text-muted-foreground/70">Endpoint: {p.baseUrl}</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleTest(p.id)}
                  disabled={testingId === p.id || !p.isActive}
                  className="text-xs px-3 py-1.5 rounded-md border border-input text-foreground hover:bg-accent disabled:opacity-50 font-medium transition-colors"
                >
                  {testingId === p.id ? 'Testing...' : 'Test Connection'}
                </button>

                {onToggleActive && (
                  <button
                    type="button"
                    onClick={() => onToggleActive(p.id, !p.isActive)}
                    className="text-xs px-2.5 py-1.5 rounded-md border border-input text-muted-foreground hover:bg-accent"
                  >
                    {p.isActive ? 'Disable' : 'Enable'}
                  </button>
                )}

                {onDeleteProvider && (
                  <button
                    type="button"
                    onClick={() => onDeleteProvider(p.id)}
                    className="text-xs px-2.5 py-1.5 rounded-md text-destructive hover:bg-destructive/10 border border-destructive/20"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Test Result Banner */}
      {testResult && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
          <div className="flex items-center justify-between font-semibold">
            <span>✓ Test Connection Succeeded</span>
            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
              Tokens Used: {testResult.tokens}
            </span>
          </div>
          <p className="font-mono text-[11px] bg-background/80 p-2 rounded border border-emerald-200 dark:border-emerald-800">
            {testResult.text}
          </p>
        </div>
      )}
    </div>
  );
};
