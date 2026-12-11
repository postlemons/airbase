import { Injectable, Logger, Optional, OnModuleDestroy } from '@nestjs/common';
import createKnex, { Knex } from 'knex';
import { InjectModel } from 'nest-knexjs';
import { CUSTOM_KNEX } from '../../../global/knex/knex.module';

@Injectable()
export class EnterpriseDbService implements OnModuleDestroy {
  private readonly logger = new Logger(EnterpriseDbService.name);
  private fallbackKnex?: Knex;

  constructor(
    @Optional()
    @InjectModel(CUSTOM_KNEX)
    private readonly knex?: Knex
  ) {}

  get db(): Knex {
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
        pool: { min: 1, max: 10 },
      });
    }
    return this.fallbackKnex;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.fallbackKnex) {
      this.logger.log('Closing fallback Knex connection pool on module shutdown');
      await this.fallbackKnex.destroy();
      this.fallbackKnex = undefined;
    }
  }
}
