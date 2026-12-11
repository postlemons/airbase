/* eslint-disable @typescript-eslint/naming-convention */
import fs from 'node:fs';
import path from 'node:path';
import type { DynamicModule } from '@nestjs/common';
import { Logger, Module } from '@nestjs/common';
import { ConfigModule as BaseConfigModule } from '@nestjs/config';
import { authConfig } from './auth.config';
import { baseConfig } from './base.config';
import { bootstrapConfigs, nextJsConfig } from './bootstrap.config';
import { cacheConfig } from './cache.config';
import { computedOutboxTriggerConfig } from './computed-outbox-trigger.config';
import { envValidationSchema } from './env.validation.schema';
import { loggerConfig } from './logger.config';
import { mailConfig } from './mail.config';
import { oauthConfig } from './oauth.config';
import { riskControlConfig } from './risk-control.config';
import { enforceSecretsPolicy } from './secrets/secrets-policy';
import { storageConfig } from './storage';
import { thresholdConfig } from './threshold.config';
import { trashConfig } from './trash.config';

const configurations = [
  ...bootstrapConfigs,
  loggerConfig,
  mailConfig,
  authConfig,
  baseConfig,
  storageConfig,
  thresholdConfig,
  cacheConfig,
  computedOutboxTriggerConfig,
  oauthConfig,
  trashConfig,
  riskControlConfig,
];

// The env files live in the nextjs-app package. NEXTJS_DIR is relative to the
// backend package dir, but the process may be started from the repo root (make,
// IDE run configs) — probe the known anchors instead of trusting cwd, since a
// silently unresolved path means the secrets policy would warn and fall back
// to the legacy source-code defaults instead of using your .env values.
const resolveEnvFileDir = (): string => {
  const nextJsDir = nextJsConfig().dir;
  const candidates = [
    path.resolve(process.cwd(), nextJsDir),
    path.resolve(process.cwd(), 'apps/nextjs-app'),
    path.resolve(process.cwd(), 'community/apps/nextjs-app'),
    process.cwd(),
  ];
  return candidates.find((dir) => fs.existsSync(dir)) ?? process.cwd();
};

@Module({})
export class ConfigModule {
  static async register(): Promise<DynamicModule> {
    const envDir = resolveEnvFileDir();
    const envCandidates = [
      path.join(process.cwd(), '.env.development.local'),
      path.join(process.cwd(), '.env.local'),
      path.join(process.cwd(), '.env'),
      path.join(envDir, '.env.development.local'),
      path.join(envDir, '.env.development'),
      path.join(envDir, '.env'),
    ];
    // Deduplicate and prioritize existing files
    const existingEnvFiles = envCandidates
      .filter((file, index, self) => self.indexOf(file) === index)
      .filter((file) => fs.existsSync(file));

    const envFilePath =
      existingEnvFiles.length > 0
        ? existingEnvFiles
        : ['.env.development.local', '.env.development', '.env'].map((str) => path.join(envDir, str));

    for (const envFile of envFilePath) {
      Logger.attachBuffer();
      Logger.log(`[Env File Path]: ${envFile}`);
      Logger.detachBuffer();
    }

    const dynamicModule = await BaseConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      expandVariables: true,
      load: configurations,
      envFilePath,
      validationSchema: envValidationSchema,
    });
    // forRoot has merged the env files into process.env (@nestjs/config 12 does so only
    // after its async Standard Schema validation, hence the await); enforce the secrets
    // policy now, before any config factory resolves a secret.
    enforceSecretsPolicy();
    return dynamicModule;
  }
}
