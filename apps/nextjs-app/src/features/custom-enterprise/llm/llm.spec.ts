import { describe, it, expect } from 'vitest';
import {
  LlmProviderSettings,
  PROVIDER_DEFAULTS,
  LlmProviderType,
} from './index';

describe('Milestone 8: BYOK Multi-LLM Providers Frontend (Unit)', () => {
  it('exports LlmProviderSettings component and PROVIDER_DEFAULTS', () => {
    expect(LlmProviderSettings).toBeDefined();
    expect(PROVIDER_DEFAULTS).toBeDefined();
  });

  it('contains configuration defaults for all 7 supported enterprise AI providers', () => {
    const expectedProviders: LlmProviderType[] = [
      'openai',
      'anthropic',
      'ollama',
      'groq',
      'xai',
      'mistral',
      'deepseek',
    ];

    expect(Object.keys(PROVIDER_DEFAULTS)).toHaveLength(7);
    for (const p of expectedProviders) {
      expect(PROVIDER_DEFAULTS[p]).toBeDefined();
      expect(PROVIDER_DEFAULTS[p].label).toBeDefined();
      expect(PROVIDER_DEFAULTS[p].defaultModel).toBeDefined();
    }

    expect(PROVIDER_DEFAULTS['openai'].defaultModel).toBe('gpt-4o');
    expect(PROVIDER_DEFAULTS['anthropic'].defaultModel).toBe('claude-3-5-sonnet-latest');
    expect(PROVIDER_DEFAULTS['ollama'].defaultModel).toBe('llama3:8b');
    expect(PROVIDER_DEFAULTS['groq'].defaultModel).toBe('llama-3.3-70b-versatile');
    expect(PROVIDER_DEFAULTS['xai'].defaultModel).toBe('grok-2-latest');
    expect(PROVIDER_DEFAULTS['mistral'].defaultModel).toBe('mistral-large-latest');
    expect(PROVIDER_DEFAULTS['deepseek'].defaultModel).toBe('deepseek-chat');
  });

  it('securely masks API keys in UI to prevent secret leakage in DOM', async () => {
    const { formatMaskedApiKey } = await import('./LlmProviderSettings');
    expect(formatMaskedApiKey('')).toBe('');
    expect(formatMaskedApiKey('1234567')).toBe('••••••••');
    expect(formatMaskedApiKey('12345678')).toBe('••••••••');
    expect(formatMaskedApiKey('sk-ant-api03-1234567890abcdef')).toBe('sk-a••••cdef');
    expect(formatMaskedApiKey('sk-proj-abc123xyz999')).toBe('sk-p••••z999');
  });
});
