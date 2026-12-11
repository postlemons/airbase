import * as fs from 'fs';
import * as path from 'path';
import type { OnApplicationBootstrap, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Injectable, Logger, Optional } from '@nestjs/common';
import createKnex, { Knex } from 'knex';
import { InjectModel } from 'nest-knexjs';
import { CUSTOM_KNEX } from '../../global/knex/knex.module';
import { ENTERPRISE_SCHEMA_SQL } from './enterprise-schema.sql.js';

@Injectable()
export class EnterpriseMigrationService
  implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(EnterpriseMigrationService.name);
  private isMigrated = false;
  private fallbackKnex?: Knex;

  constructor(
    @Optional()
    @InjectModel(CUSTOM_KNEX)
    private readonly knex?: Knex
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.runMigrations();
    } catch (err: any) {
      this.logger.warn(
        `Enterprise migration during onModuleInit encountered an issue (will retry in onApplicationBootstrap): ${err?.message || err}`
      );
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.isMigrated) {
      try {
        await this.runMigrations();
      } catch (err: any) {
        this.logger.error(
          `Enterprise migration in onApplicationBootstrap failed: ${err?.message || err}`
        );
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.fallbackKnex) {
      this.logger.log('Closing fallback Knex connection pool on module shutdown');
      await this.fallbackKnex.destroy();
      this.fallbackKnex = undefined;
    }
  }

  private getKnex(): Knex {
    if (this.knex) {
      return this.knex;
    }
    if (!this.fallbackKnex) {
      const connStr =
        process.env.PRISMA_DATABASE_URL ||
        process.env.DATABASE_URL ||
        'postgresql://teable:teable@127.0.0.1:5432/teable';
      this.fallbackKnex = createKnex({
        client: 'pg',
        connection: connStr,
        pool: { min: 1, max: 5 },
      });
    }
    return this.fallbackKnex;
  }

  getSchemaSql(): string {
    const candidatePaths = [
      path.join(__dirname, 'enterprise-schema.sql'),
      path.join(__dirname, 'database', 'enterprise-schema.sql'),
      path.join(
        process.cwd(),
        'apps/nestjs-backend/src/features/custom-enterprise/enterprise-schema.sql'
      ),
    ];
    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        try {
          return fs.readFileSync(p, 'utf8');
        } catch {
          // If read fails, continue to next candidate
        }
      }
    }
    return ENTERPRISE_SCHEMA_SQL;
  }

  async runMigrations(options: { db?: Knex; force?: boolean } = {}): Promise<void> {
    if (this.isMigrated && !options.force) {
      this.logger.debug('Enterprise schema already applied; skipping migration.');
      return;
    }

    const client = options.db ?? this.getKnex();

    // Check if enterprise tables and data outbox tables exist to avoid running DDL on every boot
    if (!options.force) {
      try {
        const checkResult = await client.raw(
          "SELECT to_regclass('public.custom_automation_queue') as reg, to_regclass('public.domain_event_outbox') as outbox"
        );
        if (checkResult?.rows?.[0]?.reg && checkResult?.rows?.[0]?.outbox) {
          this.isMigrated = true;
          this.logger.log('Enterprise Hybrid Schema & Data Outbox verified in PostgreSQL.');
          return;
        }
      } catch (checkErr: any) {
        this.logger.warn(
          `Could not verify existing schema: ${checkErr?.message || checkErr}. Proceeding with migration.`
        );
      }
    }

    const ddl = this.getSchemaSql();
    const maxRetries = 3;
    let attempt = 0;

    while (attempt < maxRetries) {
      attempt++;
      try {
        this.logger.log(
          `Applying Enterprise PostgreSQL Schema (attempt ${attempt}/${maxRetries})...`
        );
        let hasLock = false;
        try {
          await client.raw('SELECT pg_advisory_lock(88442201)');
          hasLock = true;
        } catch (lockErr) {
          this.logger.warn(`Could not acquire pg_advisory_lock: ${lockErr}`);
        }

        try {
          await client.raw(ddl);
          this.isMigrated = true;
          this.logger.log(
            'Enterprise Hybrid Schema initialized successfully (31 tables, 1 view, 26 indexes).'
          );
          return;
        } finally {
          if (hasLock) {
            try {
              await client.raw('SELECT pg_advisory_unlock(88442201)');
            } catch {
              // ignore unlock error
            }
          }
        }
      } catch (error: any) {
        const isTransient =
          error?.code === 'EAI_AGAIN' ||
          error?.code === 'ETIMEDOUT' ||
          error?.code === 'ECONNRESET' ||
          error?.code === 'ECONNREFUSED';

        if (isTransient && attempt < maxRetries) {
          this.logger.warn(
            `Transient error during enterprise migration (${error?.code || error?.message}). Retrying in 2s...`
          );
          await new Promise((resolve) => setTimeout(resolve, 2000));
          continue;
        }

        this.logger.error('Failed to initialize Enterprise Hybrid Schema on PostgreSQL', error);
        throw error;
      }
    }
  }

  async hasTable(tableName: string): Promise<boolean> {
    const client = this.getKnex();
    return client.schema.hasTable(tableName);
  }
}
