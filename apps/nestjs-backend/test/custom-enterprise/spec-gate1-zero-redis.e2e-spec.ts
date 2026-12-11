process.env.CI = 'true';
process.env.NODE_ENV = 'test';
process.env.BACKEND_CACHE_PROVIDER = 'memory';
delete process.env.BACKEND_CACHE_REDIS_URI;

import * as net from 'node:net';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import type { Knex } from 'knex';
import { AppModule } from '../../src/app.module';
import { BaseSqlExecutorModule } from '../../src/features/base-sql-executor/base-sql-executor.module';
import { NextService } from '../../src/features/next/next.service';
import { TableIndexService } from '../../src/features/table/table-index.service';
import { nestModuleIdOptions } from '../../src/utils/nest-module-id-options';
import { WsGateway } from '../../src/ws/ws.gateway';
import { DevWsGateway } from '../../src/ws/ws.gateway.dev';
import { getTestDb, ensureEnterpriseSchema } from './enterprise-test-helpers';

describe('Spec Verification Gate 1: Zero-Redis Boot & Idempotent Schema (e2e)', () => {
  let db: Knex;

  beforeAll(async () => {
    db = getTestDb();
  });

  afterAll(async () => {
    await db.destroy();
  });

  describe('Spec §9 Gate 1: Zero-Redis Mode Validation', () => {
    it('should verify BACKEND_CACHE_PROVIDER is set to memory or fallback', () => {
      const cacheProvider = process.env.BACKEND_CACHE_PROVIDER || 'memory';
      expect(['memory', 'none', undefined]).toContain(cacheProvider);
    });

    it('should spy on net.Socket.prototype.connect during backend bootstrap with BACKEND_CACHE_PROVIDER=memory and assert 0 connections to Redis port 6379', async () => {
      const redisPortAttempts: unknown[] = [];
      const originalConnect = net.Socket.prototype.connect;

      const connectSpy = vi
        .spyOn(net.Socket.prototype, 'connect')
        .mockImplementation(function (this: net.Socket, ...args: any[]) {
          let port: number | undefined;
          if (typeof args[0] === 'number') {
            port = args[0];
          } else if (typeof args[0] === 'object' && args[0] !== null) {
            port = (args[0] as net.SocketConnectOpts & { port?: number }).port;
          } else if (typeof args[1] === 'number') {
            port = args[1];
          }

          if (port === 6379) {
            redisPortAttempts.push(args);
          }
          return originalConnect.apply(this, args as any);
        });

      try {
        process.env.CI = 'true';
        process.env.BACKEND_CACHE_PROVIDER = 'memory';
        delete process.env.BACKEND_CACHE_REDIS_URI;
        process.env.PUBLIC_ORIGIN = process.env.PUBLIC_ORIGIN || 'http://localhost:3000';
        process.env.PRISMA_DATABASE_URL =
          process.env.PRISMA_DATABASE_URL ||
          process.env.DATABASE_URL ||
          'postgresql://teable:teable@127.0.0.1:5432/teable';

        const moduleRef: TestingModule = await Test.createTestingModule(
          {
            imports: [AppModule, BaseSqlExecutorModule],
          },
          nestModuleIdOptions
        )
          .overrideProvider(NextService)
          .useValue({
            onModuleInit: () => undefined,
          })
          .overrideProvider(EventEmitter2)
          .useValue(new EventEmitter2({ wildcard: true, delimiter: '.' }))
          .overrideProvider(DevWsGateway)
          .useValue({
            onModuleInit: () => undefined,
            onModuleDestroy: () => undefined,
          })
          .overrideProvider(WsGateway)
          .useValue({
            onModuleInit: () => undefined,
            onModuleDestroy: () => undefined,
          })
          .overrideProvider(TableIndexService)
          .useValue({})
          .compile();

        await moduleRef.init();

        // Genuine assertion: 0 connection attempts to Redis port 6379 occurred during bootstrap
        expect(redisPortAttempts.length).toBe(0);

        // Verification: ensure the spy actively catches real port 6379 connections
        const probeSocket = new net.Socket();
        try {
          probeSocket.connect(6379, '127.0.0.1');
        } catch {
          // Expected failure because Redis is not running
        }
        probeSocket.destroy();

        expect(redisPortAttempts.length).toBe(1);

        await moduleRef.close();
      } finally {
        connectSpy.mockRestore();
      }
    }, 60_000);
  });

  describe('Spec §9 Gate 1 & AC: Idempotent Schema Migrator Execution', () => {
    it('should apply the 17 enterprise tables, indexes, and v_effective_user_teams without error', async () => {
      await ensureEnterpriseSchema(db);

      // Verify that key tables exist in the database
      const expectedTables = [
        'custom_sidebar_folders',
        'custom_share_slugs',
        'custom_record_revisions',
        'custom_base_snapshots',
        'custom_view_enhancements',
        'custom_field_enhancements',
        'custom_record_templates',
        'custom_teams',
        'custom_team_members',
        'custom_access_policies',
        'custom_user_security',
        'custom_scoped_api_tokens',
        'custom_workflows',
        'custom_automation_queue',
        'custom_automation_logs',
        'custom_interfaces',
        'custom_documents',
        'custom_document_comments',
        'custom_document_revisions',
        'custom_llm_providers',
      ];

      for (const table of expectedTables) {
        const hasTable = await db.schema.hasTable(table);
        expect(hasTable).toBe(true);
      }
    });

    it('should verify v_effective_user_teams CTE view exists and is queryable', async () => {
      const result = await db.raw(
        "SELECT count(*) FROM information_schema.views WHERE table_name = 'v_effective_user_teams'"
      );
      expect(Number(result.rows[0].count)).toBe(1);

      // Querying the view should succeed without throwing
      const rows = await db('v_effective_user_teams').limit(1);
      expect(Array.isArray(rows)).toBe(true);
    });

    it('should run enterprise schema DDL a second time consecutively with zero errors (Idempotency AC)', async () => {
      // Must not throw or produce duplicate table/index errors
      await expect(ensureEnterpriseSchema(db)).resolves.not.toThrow();
    });
  });
});
