import type { Knex } from 'knex';
import {
  getTestDb,
  ensureEnterpriseSchema,
} from './enterprise-test-helpers';
import { EnterpriseDbService } from '../../src/features/custom-enterprise/database/enterprise-db.service';
import { DocumentsService } from '../../src/features/custom-enterprise/services/documents.service';
import { LlmProvidersService } from '../../src/features/custom-enterprise/services/llm-providers.service';
import { EnterpriseDocumentsController } from '../../src/features/custom-enterprise/controllers/enterprise-documents.controller';
import { EnterpriseLlmController } from '../../src/features/custom-enterprise/controllers/enterprise-llm.controller';
import { vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';

describe('Milestone 8: Native Documents Wiki & BYOK Multi-LLM Providers (e2e)', () => {
  let db: Knex;
  let enterpriseDb: EnterpriseDbService;
  let documentsService: DocumentsService;
  let llmService: LlmProvidersService;
  let docsController: EnterpriseDocumentsController;
  let llmController: EnterpriseLlmController;

  const testBaseId = `base_wiki_${Date.now()}`;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);

    enterpriseDb = new EnterpriseDbService(db);
    documentsService = new DocumentsService(enterpriseDb);
    llmService = new LlmProvidersService(enterpriseDb);
    docsController = new EnterpriseDocumentsController(documentsService);
    llmController = new EnterpriseLlmController(llmService);
  });

  afterAll(async () => {
    await db('custom_document_comments')
      .whereIn(
        'document_id',
        db('custom_documents').select('id').where({ base_id: testBaseId })
      )
      .del();
    await db('custom_document_revisions')
      .whereIn(
        'document_id',
        db('custom_documents').select('id').where({ base_id: testBaseId })
      )
      .del();
    await db('custom_documents').where({ base_id: testBaseId }).del();
    await db('custom_llm_providers').where({ base_id: testBaseId }).del();
    await db.destroy();
  });

  describe('Tier 1: Native Documents Wiki, Versioning & Inline Comments', () => {
    let docId: string;
    let initialRevisionId: string;

    it('creates a new wiki document with markdown and JSON content', async () => {
      const doc = await docsController.createDocument(
        {
          baseId: testBaseId,
          title: 'Product Architecture Overview',
          icon: 'BookOpen',
          contentMarkdown: '# Architecture\nThis document describes the enterprise hybrid engine.',
          contentJson: {
            type: 'doc',
            content: [{ type: 'paragraph', text: 'Architecture overview' }],
          },
        },
        { id: 'usr_architect', email: 'architect@company.com' }
      );

      expect(doc).toBeDefined();
      expect(doc.id).toBeDefined();
      docId = doc.id;
      expect(doc.title).toBe('Product Architecture Overview');
      expect(doc.icon).toBe('BookOpen');
      expect(doc.contentMarkdown).toContain('Architecture');
      expect(doc.sizeBytes).toBeGreaterThan(0);
    });

    it('lists documents for the base', async () => {
      const list = await docsController.listDocuments(testBaseId);
      expect(list.length).toBeGreaterThanOrEqual(1);
      const found = list.find((d) => d.id === docId);
      expect(found).toBeDefined();
      expect(found?.title).toBe('Product Architecture Overview');
    });

    it('updates document content and automatically generates an immutable revision snapshot', async () => {
      // Get initial revision count
      const initialRevisions = await docsController.listRevisions(docId);
      expect(initialRevisions).toHaveLength(0); // Before first update

      const updated = await docsController.updateDocument(
        docId,
        {
          title: 'Product Architecture Overview (v2)',
          contentMarkdown: '# Architecture v2\nUpdated with Zero-Redis PostgreSQL queue and R2 storage.',
          contentJson: {
            type: 'doc',
            content: [{ type: 'paragraph', text: 'Updated architecture' }],
          },
        },
        { id: 'usr_architect', email: 'architect@company.com' }
      );

      expect(updated.title).toBe('Product Architecture Overview (v2)');
      expect(updated.contentMarkdown).toContain('Zero-Redis');

      // Check revision history
      const revisions = await docsController.listRevisions(docId);
      expect(revisions).toHaveLength(1);
      initialRevisionId = revisions[0].id;
      expect(revisions[0].title).toBe('Product Architecture Overview');
      expect(revisions[0].contentMarkdown).toContain('Architecture');
    });

    it('reverts document to an earlier revision snapshot', async () => {
      const reverted = await docsController.revertRevision(
        docId,
        initialRevisionId,
        { id: 'usr_architect', email: 'architect@company.com' }
      );

      expect(reverted.title).toBe('Product Architecture Overview');
      expect(reverted.contentMarkdown).toContain('This document describes the enterprise hybrid engine.');

      // Reverting also records the previous state as a new revision
      const revisions = await docsController.listRevisions(docId);
      expect(revisions).toHaveLength(2);
    });

    it('supports inline commenting and thread resolution', async () => {
      const comment = await docsController.addComment(
        docId,
        {
          body: 'Does this architecture support multi-tenant isolation?',
          inlineSelectionId: 'sel_para_1',
          quotedText: 'describes the enterprise hybrid engine',
        },
        { id: 'usr_reviewer', email: 'reviewer@company.com' }
      );

      expect(comment.id).toBeDefined();
      expect(comment.body).toContain('multi-tenant');
      expect(comment.quotedText).toBe('describes the enterprise hybrid engine');
      expect(comment.isResolved).toBe(false);

      // Add a reply
      const reply = await docsController.addComment(
        docId,
        {
          body: 'Yes, via custom_access_policies and Supabase RLS.',
          parentCommentId: comment.id,
        },
        { id: 'usr_architect', email: 'architect@company.com' }
      );
      expect(reply.parentCommentId).toBe(comment.id);

      // List comments
      const comments = await docsController.listComments(docId);
      expect(comments).toHaveLength(2);

      // Resolve thread
      const resolved = await docsController.resolveComment(comment.id, {
        id: 'usr_architect',
      });
      expect(resolved.isResolved).toBe(true);
      expect(resolved.resolvedBy).toBe('usr_architect');
    });
  });

  describe('Tier 2: BYOK Multi-LLM Providers (7 Providers) & Secure Execution', () => {
    let openaiProviderId: string;
    let anthropicProviderId: string;
    let ollamaProviderId: string;

    it('registers BYOK OpenAI provider with encrypted/masked API key', async () => {
      const provider = await llmController.createProvider({
        baseId: testBaseId,
        provider: 'openai',
        name: 'Enterprise OpenAI (GPT-4o)',
        defaultModel: 'gpt-4o',
        apiKey: 'sk-test-live-key-1234567890abcdef',
      });

      expect(provider.id).toBeDefined();
      openaiProviderId = provider.id;
      expect(provider.provider).toBe('openai');
      expect(provider.defaultModel).toBe('gpt-4o');
      // Key should be masked in API output
      expect(provider.apiKey).toMatch(/^sk-\*\*\*cdef$/);
    });

    it('registers BYOK Anthropic (Claude 3.5 Sonnet) and Ollama local providers', async () => {
      const claude = await llmController.createProvider({
        baseId: testBaseId,
        provider: 'anthropic',
        name: 'Anthropic Claude 3.5 Sonnet',
        defaultModel: 'claude-3-5-sonnet-latest',
        apiKey: 'sk-ant-test-abcdef123456',
      });
      anthropicProviderId = claude.id;
      expect(claude.provider).toBe('anthropic');

      const ollama = await llmController.createProvider({
        baseId: testBaseId,
        provider: 'ollama',
        name: 'Local Ollama Llama 3',
        defaultModel: 'llama3:8b',
        baseUrl: 'http://localhost:11434',
        apiKey: 'sk-test-ollama',
      });
      ollamaProviderId = ollama.id;
      expect(ollama.provider).toBe('ollama');
      expect(ollama.baseUrl).toBe('http://localhost:11434');
    });

    it('lists registered providers with active status', async () => {
      const providers = await llmController.listProviders(testBaseId);
      expect(providers.length).toBeGreaterThanOrEqual(3);

      const providersMap = new Set(providers.map((p) => p.provider));
      expect(providersMap.has('openai')).toBe(true);
      expect(providersMap.has('anthropic')).toBe(true);
      expect(providersMap.has('ollama')).toBe(true);
    });

    it('supports 7 BYOK providers catalog verification', () => {
      const supported = llmService.getSupportedProviders();
      expect(supported).toEqual(
        expect.arrayContaining([
          'openai',
          'anthropic',
          'ollama',
          'groq',
          'xai',
          'mistral',
          'deepseek',
        ])
      );
      expect(supported.length).toBe(7);
    });

    it('executes text completion using OpenAI-compatible BYOK provider in test/sandbox mode', async () => {
      const response = await llmController.generateCompletion(openaiProviderId, {
        prompt: 'Summarize table schema in one sentence',
        systemPrompt: 'You are an enterprise database AI assistant.',
      });

      expect(response).toBeDefined();
      expect(response.completion).toBeDefined();
      expect(typeof response.completion).toBe('string');
      expect(response.provider).toBe('openai');
      expect(response.model).toBe('gpt-4o');
      expect(response.tokensUsed).toBeGreaterThan(0);
    });

    it('executes text completion using Anthropic Claude provider in test/sandbox mode', async () => {
      const response = await llmController.generateCompletion(anthropicProviderId, {
        prompt: 'Generate 3 sample categories for a CRM',
      });

      expect(response).toBeDefined();
      expect(response.provider).toBe('anthropic');
      expect(response.model).toBe('claude-3-5-sonnet-latest');
      expect(response.completion.length).toBeGreaterThan(0);
    });

    it('executes text completion using Local Ollama provider in test/sandbox mode', async () => {
      const response = await llmController.generateCompletion(ollamaProviderId, {
        prompt: 'Write a SQL query to calculate sum',
      });

      expect(response).toBeDefined();
      expect(response.provider).toBe('ollama');
      expect(response.model).toBe('llama3:8b');
      expect(response.completion.length).toBeGreaterThan(0);
    });

    it('updates provider config and deactivates provider', async () => {
      const updated = await llmController.updateProvider(openaiProviderId, {
        name: 'Enterprise OpenAI (GPT-4o Mini)',
        defaultModel: 'gpt-4o-mini',
        isActive: false,
      });

      expect(updated.name).toBe('Enterprise OpenAI (GPT-4o Mini)');
      expect(updated.defaultModel).toBe('gpt-4o-mini');
      expect(updated.isActive).toBe(false);
    });

    it('deletes an LLM provider cleanly', async () => {
      const res = await llmController.deleteProvider(openaiProviderId);
      expect(res.deleted).toBe(true);

      await expect(llmController.getProvider(openaiProviderId)).rejects.toThrow(
        NotFoundException
      );
    });

    it('handles upstream API failures and throws BadGatewayException with upstream details', async () => {
      const failProvider = await llmController.createProvider({
        baseId: testBaseId,
        provider: 'openai',
        name: 'Failing Remote Provider',
        defaultModel: 'gpt-4o',
        baseUrl: 'https://api.openai-custom-test.com/v1',
        apiKey: 'live-api-key-failing-upstream-123',
      });

      const originalFetch = global.fetch;
      try {
        global.fetch = vi.fn().mockResolvedValue({
          ok: false,
          status: 401,
          statusText: 'Unauthorized',
          text: async () => JSON.stringify({ error: { message: 'Incorrect API key provided' } }),
        } as any);

        await expect(
          llmController.generateCompletion(failProvider.id, {
            prompt: 'Test prompt that will fail',
          })
        ).rejects.toThrow(/Incorrect API key provided|Unauthorized|status 401/i);
      } finally {
        global.fetch = originalFetch;
        await llmController.deleteProvider(failProvider.id);
      }
    });
  });
});
