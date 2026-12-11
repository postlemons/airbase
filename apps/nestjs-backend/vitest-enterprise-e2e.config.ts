import swc from 'unplugin-swc';
import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';

process.env.TZ = 'UTC';
process.env.CI = 'true';
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

export default defineConfig({
  resolve: {
    alias: {
      buffer: 'node:buffer',
    },
    conditions: ['@teable/source'],
  },
  ssr: {
    resolve: {
      conditions: ['@teable/source'],
      externalConditions: ['@teable/source'],
    },
  },
  plugins: [
    swc.vite({
      jsc: {
        target: 'es2022',
      },
    }),
    tsconfigPaths({ ignoreConfigErrors: true }),
  ],
  cacheDir: '../../.cache/vitest/nestjs-backend/enterprise-e2e',
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 30000,
    passWithNoTests: false,
    pool: 'forks',
    maxWorkers: 1,
    reporters: ['verbose'],
    include: ['test/custom-enterprise/**/*.e2e-spec.ts'],
  },
});
