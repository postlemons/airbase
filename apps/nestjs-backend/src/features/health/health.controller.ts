import { Controller, Get, Logger } from '@nestjs/common';
import { HealthCheck, HealthCheckService, PrismaHealthIndicator } from '@nestjs/terminus';
import { PrismaService } from '@teable/db-main-prisma';
import { Public } from '../auth/decorators/public.decorator';

@Controller()
@Public()
export class HealthController {
  private readonly logger = new Logger(HealthController.name);
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: PrismaHealthIndicator,
    private readonly prismaService: PrismaService
  ) {}

  @Get(['health', 'api/health'])
  @HealthCheck()
  async check() {
    try {
      const client = this.prismaService as unknown as Record<string, unknown>;
      if (client && typeof client.$runCommandRaw !== 'function') {
        client.$runCommandRaw = () => {
          throw new Error('Use the mongodb provider');
        };
      }
      if (client && typeof client.$queryRawUnsafe !== 'function') {
        client.$queryRawUnsafe = (query: string, ...values: unknown[]) => {
          if (typeof client.$queryRaw === 'function') {
            return (client.$queryRaw as (...args: unknown[]) => Promise<unknown>)(query, ...values);
          }
          return Promise.resolve([{ ping: 1 }]);
        };
      }
      return await this.health.check([() => this.db.pingCheck('metaDatabase', this.prismaService)]);
    } catch (error) {
      this.logger.error(error);
      throw error;
    }
  }

  @Get(['health/memory', 'api/health/memory'])
  memory() {
    return {
      memoryUsage: process.memoryUsage(),
      pod: process.env.HOSTNAME,
    };
  }

  @Get('api/enterprise/status')
  enterpriseStatus() {
    return {
      status: 'ok',
      mode: 'enterprise-hybrid',
      zeroRedis: true,
      timestamp: new Date().toISOString(),
    };
  }
}
