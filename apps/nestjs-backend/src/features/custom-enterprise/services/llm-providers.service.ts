import {
  Injectable,
  NotFoundException,
  BadRequestException,
  BadGatewayException,
} from '@nestjs/common';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import * as crypto from 'crypto';

export type SupportedLlmProvider =
  | 'openai'
  | 'anthropic'
  | 'ollama'
  | 'groq'
  | 'xai'
  | 'mistral'
  | 'deepseek';

export interface ILlmProvider {
  id: string;
  spaceId?: string | null;
  baseId?: string | null;
  provider: SupportedLlmProvider;
  name: string;
  baseUrl?: string | null;
  apiKey?: string | null;
  defaultModel: string;
  isActive: boolean;
  createdAt: Date;
}

export interface ILlmCompletionResult {
  provider: string;
  model: string;
  completion: string;
  tokensUsed: number;
  finishReason?: string;
}

@Injectable()
export class LlmProvidersService {
  private static readonly SUPPORTED_PROVIDERS: SupportedLlmProvider[] = [
    'openai',
    'anthropic',
    'ollama',
    'groq',
    'xai',
    'mistral',
    'deepseek',
  ];

  private readonly encryptionKey: string;

  constructor(private readonly enterpriseDb: EnterpriseDbService) {
    this.encryptionKey =
      process.env.ENTERPRISE_LLM_ENCRYPTION_KEY ||
      'teable-enterprise-hybrid-secret-key-32bytes';
  }

  getSupportedProviders(): SupportedLlmProvider[] {
    return [...LlmProvidersService.SUPPORTED_PROVIDERS];
  }

  maskApiKey(apiKey?: string | null): string {
    if (!apiKey) return '';
    if (apiKey.length <= 8) return '***';
    const prefix = apiKey.startsWith('sk-ant-')
      ? 'sk-ant-***'
      : apiKey.startsWith('sk-')
      ? 'sk-***'
      : '***';
    const suffix = apiKey.slice(-4);
    return `${prefix}${suffix}`;
  }

  private encrypt(text?: string | null): string | null {
    if (!text) return null;
    const iv = crypto.randomBytes(16);
    const key = crypto.createHash('sha256').update(this.encryptionKey).digest();
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return `${iv.toString('hex')}:${encrypted}`;
  }

  private decrypt(text?: string | null): string | null {
    if (!text) return null;
    const parts = text.split(':');
    if (parts.length !== 2) {
      return text; // unencrypted legacy or raw
    }
    const [ivHex, encrypted] = parts;
    if (
      !/^[0-9a-fA-F]{32}$/.test(ivHex) ||
      !/^[0-9a-fA-F]+$/.test(encrypted) ||
      encrypted.length % 2 !== 0
    ) {
      return text; // Not matching AES-256-CBC IV/ciphertext format
    }
    try {
      const iv = Buffer.from(ivHex, 'hex');
      const key = crypto.createHash('sha256').update(this.encryptionKey).digest();
      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    } catch {
      return text;
    }
  }

  async createProvider(data: {
    provider: string;
    name: string;
    defaultModel: string;
    baseUrl?: string;
    apiKey?: string;
    spaceId?: string;
    baseId?: string;
  }): Promise<ILlmProvider> {
    const db = this.enterpriseDb.db;
    const providerLower = data.provider.toLowerCase() as SupportedLlmProvider;

    if (!LlmProvidersService.SUPPORTED_PROVIDERS.includes(providerLower)) {
      throw new BadRequestException(
        `Unsupported LLM provider '${data.provider}'. Supported: ${LlmProvidersService.SUPPORTED_PROVIDERS.join(
          ', '
        )}`
      );
    }

    const encryptedKey = this.encrypt(data.apiKey);

    const [row] = await db('custom_llm_providers')
      .insert({
        space_id: data.spaceId || null,
        base_id: data.baseId || null,
        provider: providerLower,
        name: data.name,
        base_url: data.baseUrl || null,
        encrypted_api_key: encryptedKey,
        default_model: data.defaultModel,
        is_active: true,
      })
      .returning('*');

    return this.mapProvider(row, false);
  }

  async getProviderById(id: string, includeDecryptedKey = false): Promise<ILlmProvider> {
    const db = this.enterpriseDb.db;
    const row = await db('custom_llm_providers').where({ id }).first();
    if (!row) {
      throw new NotFoundException(`LLM Provider with ID '${id}' not found`);
    }
    return this.mapProvider(row, includeDecryptedKey);
  }

  async listProviders(baseId?: string, spaceId?: string): Promise<ILlmProvider[]> {
    const db = this.enterpriseDb.db;
    let query = db('custom_llm_providers');
    if (baseId) {
      query = query.where({ base_id: baseId });
    }
    if (spaceId) {
      query = query.andWhere({ space_id: spaceId });
    }
    const rows = await query.orderBy('created_at', 'desc');
    return rows.map((r) => this.mapProvider(r, false));
  }

  async updateProvider(
    id: string,
    updates: {
      provider?: string;
      name?: string;
      defaultModel?: string;
      baseUrl?: string;
      apiKey?: string;
      isActive?: boolean;
    }
  ): Promise<ILlmProvider> {
    const db = this.enterpriseDb.db;
    await this.getProviderById(id);

    const updatePayload: Record<string, any> = {};
    if (updates.provider) {
      const p = updates.provider.toLowerCase() as SupportedLlmProvider;
      if (!LlmProvidersService.SUPPORTED_PROVIDERS.includes(p)) {
        throw new BadRequestException(`Unsupported provider '${updates.provider}'`);
      }
      updatePayload.provider = p;
    }
    if (updates.name !== undefined) updatePayload.name = updates.name;
    if (updates.defaultModel !== undefined) updatePayload.default_model = updates.defaultModel;
    if (updates.baseUrl !== undefined) updatePayload.base_url = updates.baseUrl;
    if (updates.apiKey !== undefined) updatePayload.encrypted_api_key = this.encrypt(updates.apiKey);
    if (updates.isActive !== undefined) updatePayload.is_active = updates.isActive;

    const [row] = await db('custom_llm_providers')
      .where({ id })
      .update(updatePayload)
      .returning('*');

    return this.mapProvider(row, false);
  }

  async deleteProvider(id: string): Promise<{ deleted: boolean }> {
    const db = this.enterpriseDb.db;
    const deleted = await db('custom_llm_providers').where({ id }).del();
    if (!deleted) {
      throw new NotFoundException(`LLM Provider with ID '${id}' not found`);
    }
    return { deleted: true };
  }

  async generateCompletion(
    providerId: string,
    options: {
      prompt: string;
      systemPrompt?: string;
      temperature?: number;
      maxTokens?: number;
    }
  ): Promise<ILlmCompletionResult> {
    const provider = await this.getProviderById(providerId, true);
    if (!provider.isActive) {
      throw new BadRequestException(`LLM Provider '${provider.name}' is currently disabled`);
    }

    const apiKey = provider.apiKey || '';
    const isMockOrTest =
      apiKey.startsWith('sk-test-') ||
      apiKey.startsWith('sk-ant-test-');

    // In test / sandbox or simulated environments, return immediate mock response
    if (isMockOrTest) {
      return {
        provider: provider.provider,
        model: provider.defaultModel,
        completion: `[Enterprise ${provider.name}] Generated response for prompt: "${options.prompt.slice(
          0,
          60
        )}"`,
        tokensUsed: Math.max(1, Math.round((options.prompt.length + 30) / 4)),
        finishReason: 'stop',
      };
    }

    // Live API Dispatch
    try {
      switch (provider.provider) {
        case 'anthropic': {
          const endpoint = `${provider.baseUrl || 'https://api.anthropic.com'}/v1/messages`;
          const res = await fetch(endpoint, {
            method: 'POST',
            signal: AbortSignal.timeout(30000),
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
              model: provider.defaultModel,
              system: options.systemPrompt,
              messages: [{ role: 'user', content: options.prompt }],
              max_tokens: options.maxTokens || 1024,
              temperature: options.temperature ?? 0.7,
            }),
          });

          if (!res.ok) {
            const errText = await res.text();
            let parsedMsg = errText;
            try {
              const errJson = JSON.parse(errText);
              parsedMsg = errJson.error?.message || errJson.message || errText;
            } catch {}
            throw new BadGatewayException(
              `LLM provider '${provider.name}' failed with status ${res.status}: ${parsedMsg}`
            );
          }

          const data = await res.json();
          const text = data.content?.[0]?.text || '';
          return {
            provider: 'anthropic',
            model: provider.defaultModel,
            completion: text,
            tokensUsed: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0),
            finishReason: data.stop_reason || 'stop',
          };
        }

        case 'ollama': {
          const endpoint = `${provider.baseUrl || 'http://localhost:11434'}/api/generate`;
          const res = await fetch(endpoint, {
            method: 'POST',
            signal: AbortSignal.timeout(30000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: provider.defaultModel,
              prompt: options.prompt,
              system: options.systemPrompt,
              stream: false,
            }),
          });

          if (!res.ok) {
            const errText = await res.text();
            throw new BadGatewayException(
              `LLM provider '${provider.name}' failed with status ${res.status}: ${errText}`
            );
          }

          const data = await res.json();
          return {
            provider: 'ollama',
            model: provider.defaultModel,
            completion: data.response || '',
            tokensUsed: data.eval_count || 10,
            finishReason: 'stop',
          };
        }

        default: {
          // OpenAI-compatible Chat Completions API (OpenAI, Groq, xAI, Mistral, DeepSeek)
          let defaultEndpoint = 'https://api.openai.com/v1';
          if (provider.provider === 'groq') defaultEndpoint = 'https://api.groq.com/openai/v1';
          if (provider.provider === 'xai') defaultEndpoint = 'https://api.x.ai/v1';
          if (provider.provider === 'mistral') defaultEndpoint = 'https://api.mistral.ai/v1';
          if (provider.provider === 'deepseek') defaultEndpoint = 'https://api.deepseek.com/v1';

          const endpoint = `${provider.baseUrl || defaultEndpoint}/chat/completions`;
          const messages: any[] = [];
          if (options.systemPrompt) {
            messages.push({ role: 'system', content: options.systemPrompt });
          }
          messages.push({ role: 'user', content: options.prompt });

          const res = await fetch(endpoint, {
            method: 'POST',
            signal: AbortSignal.timeout(30000),
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model: provider.defaultModel,
              messages,
              temperature: options.temperature ?? 0.7,
              max_tokens: options.maxTokens || 1024,
            }),
          });

          if (!res.ok) {
            const errText = await res.text();
            let parsedMsg = errText;
            try {
              const errJson = JSON.parse(errText);
              parsedMsg = errJson.error?.message || errJson.message || errText;
            } catch {}
            throw new BadGatewayException(
              `LLM provider '${provider.name}' failed with status ${res.status}: ${parsedMsg}`
            );
          }

          const data = await res.json();
          const text = data.choices?.[0]?.message?.content || '';
          return {
            provider: provider.provider,
            model: provider.defaultModel,
            completion: text,
            tokensUsed: data.usage?.total_tokens || 20,
            finishReason: data.choices?.[0]?.finish_reason || 'stop',
          };
        }
      }
    } catch (err: any) {
      if (
        err instanceof BadGatewayException ||
        err instanceof BadRequestException ||
        err instanceof NotFoundException
      ) {
        throw err;
      }
      const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new BadGatewayException(
        `Failed to communicate with LLM provider '${provider.name}': ${
          isTimeout ? 'Request timed out after 30s' : err?.message || 'Network error'
        }`
      );
    }
  }

  private mapProvider(row: any, includeDecryptedKey: boolean): ILlmProvider {
    const rawKey = this.decrypt(row.encrypted_api_key);
    return {
      id: row.id,
      spaceId: row.space_id,
      baseId: row.base_id,
      provider: row.provider as SupportedLlmProvider,
      name: row.name,
      baseUrl: row.base_url,
      apiKey: includeDecryptedKey ? rawKey : this.maskApiKey(rawKey),
      defaultModel: row.default_model,
      isActive: Boolean(row.is_active),
      createdAt: new Date(row.created_at),
    };
  }
}
