# Technical Survey: Test Suites, Build Pipelines & Production Deployment Specifications

**Document Version:** 1.0.0  
**Survey Date:** 2026-10-21  
**Target Monorepo:** Teable / Airbase (Enterprise Hybrid Fork)  
**Survey Scope:** Requirement R3 (Automated Verification & Production Deployment) & Related Acceptance Criteria  
**Author:** Test, Build and Deployment Spec Miner

---

## 1. Executive Summary

An exhaustive technical investigation was conducted across the backend (`@teable/backend` in `apps/nestjs-backend`), frontend (`@teable/app` in `apps/nextjs-app`), build tools (Rspack 2.2.5, Turbopack Next.js 16.3.8, TypeScript 5.4.3), and test runners (Vitest 4.0.17).

### Key Empirical Findings:
1. **Enterprise E2E Test Suite (`test:e2e:enterprise`)**:
   - 100% Passing: 13 test files, 141 tests passing in 89.44s.
   - Configured with `pool: 'forks'`, `maxWorkers: 1` to ensure strict database test isolation and prevent race conditions.
   - Fully standalone: does not depend on cloud AWS S3 or BullMQ/Redis (uses in-memory `createMockS3Server` and `BullRedisMock`).
2. **Frontend Type Checks & Unit Tests**:
   - `typecheck` passes with 0 errors, but **requires** `NODE_OPTIONS="--max-old-space-size=4096"`; without it, `tsc` can trigger exit code 143 (SIGTERM / memory exhaustion).
   - `test-unit` passes 100%: 95 test files, 513 tests passing in 134.15s under `happy-dom`.
3. **Production Builds**:
   - Backend build with `NEST_BUILD_TYPE_CHECK=0` compiles cleanly via Rspack in **665 ms**. Omitting this flag triggers a 6GB `ForkTsCheckerWebpackPlugin` that OOMs on constrained environments.
   - Frontend `build-fast` compiles in **23.3s** (Turbopack), producing static and server-rendered bundles for 42 routes.
4. **Production Server Startup & Health Endpoints**:
   - Production server (`NODE_ENV=production PORT=3000 node apps/nestjs-backend/dist/index.js`) initializes successfully, boots zero-Redis Postgres queue, verifies 17 enterprise tables + `v_effective_user_teams` CTE view, and binds HTTP server.
   - **Critical Spec Gap Identified**: `HealthController` listens at `GET /health` (returning HTTP 200 with DB status), but **not** `GET /api/health` (which returns HTTP 404). Furthermore, `GET /api/enterprise/status` does not exist in any controller (HTTP 404).

---

## 2. Enterprise E2E Test Suite Specification

### 2.1 Configuration Analysis
- **Command**:
  ```bash
  PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend test:e2e:enterprise
  ```
- **Execution Script** (`apps/nestjs-backend/package.json` line 50):
  ```json
  "test:e2e:enterprise": "vitest run --config ./vitest-enterprise-e2e.config.ts"
  ```
- **Configuration File** (`apps/nestjs-backend/vitest-enterprise-e2e.config.ts`):
  ```typescript
  export default defineConfig({
    resolve: {
      alias: { buffer: 'node:buffer' },
      conditions: ['@teable/source'],
    },
    ssr: {
      resolve: {
        conditions: ['@teable/source'],
        externalConditions: ['@teable/source'],
      },
    },
    plugins: [
      swc.vite({ jsc: { target: 'es2022' } }),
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
  ```
- **Environment Flags Injected**:
  - `TZ=UTC`
  - `CI=true`
  - `NODE_ENV=test`

### 2.2 Test Suite Inventory
There are 13 test suites located in `apps/nestjs-backend/test/custom-enterprise/`:

| # | Test File | Test Count | Scope / Verified Features |
|---|---|---|---|
| 1 | `spec-gate1-zero-redis.e2e-spec.ts` | 4 | Spec §9 Gate 1: Zero-Redis boot, socket connection spying asserting 0 attempts to port 6379, 17 enterprise tables existence, `v_effective_user_teams` view queryability, idempotent DDL execution. |
| 2 | `spec-gate4-r2-rls-combined.e2e-spec.ts` | 1 | Spec §9 Gate 4: Full integration scenario combining Cloudflare R2 base snapshot export, data mutation, RLS policy enforcement, and base restoration. |
| 3 | `adversarial-concurrency-security.e2e-spec.ts` | 12 | Team hierarchy indirect cyclic loops detection; RLS base-deny & column whitelisting; interface slug concurrency race conditions; revision rollback under schema drift; corrupt archive upload handling; atomic queue claim & poison-pill prevention; LLM network timeouts; Activepieces queue error recovery. |
| 4 | `snapshot-roundtrip.e2e-spec.ts` | 7 | Full-base export to mock S3 R2 bucket, `.json.gz` compression, `HeadObject` validation, data deletion, and multi-table link-preserving restore. |
| 5 | `field-validation.e2e-spec.ts` | 20 | RFC 5322 practical email validation, HTTP/HTTPS URL protocol checks, E.164 7-15 digit phone validation, duration `HH:MM:SS` calculation, progress `[0, 100]` clamping, barcode (CODE128, EAN13, UPC) validations. |
| 6 | `form-view.e2e-spec.ts` | 12 | URL prefill parameter extraction (`prefill_<FieldName>`), hide parameter parsing (`hide_<FieldName>`), redirect URL schema verification and trigger. |
| 7 | `form-view-adversarial.e2e-spec.ts` | 15 | Strict schema rejection of unrecognized keys in `formViewOptionSchema`; filtering dangerous schemes (`javascript:`, `data:`, protocol-relative); exact ID vs Name precedence in field resolution; preserving hidden fields in submission payloads. |
| 8 | `m3-m4-services.e2e-spec.ts` | 22 | Direct NestJS service integration: `FieldValidationService`, `TeamsService` (hierarchical permissions), `EnterpriseRlsService` (SQL condition rewriting with `$CURRENT_USER_ID` and `$CURRENT_USER_EMAIL`), `RecordRevisionService` (CREATE/UPDATE/DELETE/REVERT), `BaseSnapshotService`. |
| 9 | `rls-and-teams.e2e-spec.ts` | 23 | Team CRUD, team membership management, downward recursive inheritance via `v_effective_user_teams`, table-level deny (HTTP 403), field-level hiding redaction, extended operators (`gt`, `isAnyOf`, `isNotEmpty`, `isEmpty`). |
| 10 | `record-revisions.e2e-spec.ts` | 8 | Granular revision capture on create/update/delete, before/after JSON diffs, user tracking, paginated revision history query, and rollback to arbitrary snapshot. |
| 11 | `interfaces.e2e-spec.ts` | 7 | Interfaces CRUD, slug collision prevention, draft schema vs published schema lifecycle, publish and discard workflows, multi-level hierarchy tree generation. |
| 12 | `documents-and-ai.e2e-spec.ts` | 5 | Native document wiki CRUD, hierarchical folder nesting, document versioning, inline comment threads, and multi-provider LLM BYOK credential management (7 providers). |
| 13 | `workflows-and-importer.e2e-spec.ts` | 5 | Activepieces-compatible workflow execution on Postgres queue; trigger payload validation; job state lifecycle (PENDING -> RUNNING -> COMPLETED/FAILED); Airtable importer field conversion. |
| **Total** | **13 files** | **141 tests** | **141 passing (0 failed, 0 skipped)** |

### 2.3 Fixture & Mock Architecture
1. **PostgreSQL Database Connection**:
   - `getTestDb()` in `test/custom-enterprise/enterprise-test-helpers.ts` acquires a Knex connection to `process.env.PRISMA_DATABASE_URL || process.env.DATABASE_URL || 'postgresql://teable:teable@127.0.0.1:5432/teable'`.
2. **Schema Bootstrapping**:
   - `ensureEnterpriseSchema(db)` applies the 17 custom enterprise tables, indexes, and `v_effective_user_teams` recursive CTE view idempotently before test suites run.
3. **Opaque-Box Cloudflare R2 / S3 Mock**:
   - `createMockS3Server()` starts a lightweight in-memory HTTP server (`http://127.0.0.1:<random-port>`) that implements S3 protocol methods: `PUT` (PutObject), `HEAD` (HeadObject), and `GET` (GetObject).
   - This allows testing real HTTP AWS SDK client requests (`@aws-sdk/client-s3`) without external internet access, live Cloudflare credentials, or stubbed mocks.
4. **BullMQ / Redis Mocking**:
   - `BullRedisMock` in `apps/nestjs-backend/src/app.module.ts` safely traps BullMQ worker connections in memory when `BACKEND_CACHE_PROVIDER=memory`.

---

## 3. Frontend Unit & Component Tests and Type Checks

### 3.1 Frontend Type Checking
- **Command**:
  ```bash
  PATH="$HOME/.local/bin:$PATH" NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @teable/app typecheck
  ```
- **Configuration** (`apps/nextjs-app/tsconfig.json`):
  - Extends: `../../tsconfig.base.json`
  - Target: `esnext`, Module: `esnext`, ModuleResolution: `Bundler`, JSX: `preserve`
  - Paths: Comprehensive aliasing for monorepo packages (`@teable/core`, `@teable/openapi`, `@teable/sdk`, `@teable/ui-lib`, etc.).
- **Observed Behavior**:
  - `tsc --project ./tsconfig.json --noEmit` exits with code 0 (0 errors).
  - **Memory Requirement**: Must allocate at least 4GB Node heap (`NODE_OPTIONS="--max-old-space-size=4096"`). Under default Node memory limits, the large AST generated by Next.js and workspace packages triggers SIGTERM (exit code 143).

### 3.2 Frontend Unit / Component Tests
- **Command**:
  ```bash
  PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app test-unit
  ```
- **Configuration** (`apps/nextjs-app/vitest.config.ts`):
  - Environment: `happy-dom`
  - Setup File: `./config/tests/setupVitest.ts`
  - Global Matchers: `@testing-library/jest-dom`
  - Timeout: 5,000ms default; 180,000ms during `SONAR_COVERAGE_RUN=1`.
- **Results**:
  - 95 test files passed (100%).
  - 513 individual unit and component tests passed (100%).
  - Execution Duration: ~134 seconds.
- **Custom Enterprise Frontend Tests**:
  - `apps/nextjs-app/src/features/custom-enterprise/fields/renderers.spec.ts` (Specialized field renderers: Duration, Progress, QRCode, Barcode, Email, URL, Phone)
  - `apps/nextjs-app/src/features/custom-enterprise/form/form-url-params.spec.ts` (Form prefill & hide parameters)
  - `apps/nextjs-app/src/features/custom-enterprise/interfaces/interfaces.spec.ts` (Interface canvas & hierarchy tree)
  - `apps/nextjs-app/src/features/custom-enterprise/documents/documents.spec.ts` (Document editor & comment anchors)
  - `apps/nextjs-app/src/features/custom-enterprise/llm/llm.spec.ts` (LLM configuration modal & provider cards)
  - `apps/nextjs-app/src/features/custom-enterprise/automations/automations.spec.tsx` (Automation builder & step graph)

---

## 4. Production Build Pipelines & Constraints

### 4.1 Backend Production Build (`@teable/backend`)
- **Command**:
  ```bash
  PATH="$HOME/.local/bin:$PATH" NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build
  ```
- **Build Tool**: Nest CLI 12.0.1 driving Rspack 2.2.5 (`apps/nestjs-backend/nest-cli.json`).
- **Entry Points & Artifacts**:
  - Main bundle: `apps/nestjs-backend/dist/index.js`
  - Worker bundles: `apps/nestjs-backend/dist/worker/parse.js` (collected dynamically by `collectWorkerEntries()` in `rspack.shared.js`).
  - Template assets: `apps/nestjs-backend/dist/templates/` copied via `CopyRspackPlugin`.
- **Build Performance & Memory Pitfall**:
  - `NEST_BUILD_TYPE_CHECK=0`: **Compiles in 665 ms!**
  - **Critical Pitfall**: If `NEST_BUILD_TYPE_CHECK` is unset or `1`, `rspack.config.js` instantiates `ForkTsCheckerWebpackPlugin({ typescript: { memoryLimit: 6144 } })`. On systems with less than ~8GB free physical RAM, this immediately crashes with Node OOM. Production deployment scripts and CI MUST pass `NEST_BUILD_TYPE_CHECK=0`.

### 4.2 Frontend Production Build (`@teable/app`)
- **Command**:
  ```bash
  PATH="$HOME/.local/bin:$PATH" NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @teable/app build-fast
  ```
- **Build Script** (`apps/nextjs-app/package.json` line 33):
  ```bash
  cross-env NEXT_BUILD_ENV_SENTRY_ENABLED=0 NEXT_BUILD_ENV_SOURCEMAPS=0 NEXT_BUILD_ENV_TYPECHECK=0 next build
  ```
- **Build Tool**: Next.js 16.3.8 (Turbopack).
- **Build Performance & Artifacts**:
  - Compiles in 9.4s, collects page data in 13.8s, total ~24s.
  - Generates `.next/` directory containing client static bundles, chunks, server bundles, and route manifests for 42 routes.
- **Service Worker / Mobile App Shell Note**:
  - `pnpm --filter @teable/app build` triggers `postbuild` (`node scripts/build-mobile-precache.mjs`), which parses `.next/build-manifest.json` and emits `public/mobile-sw.js`.
  - When running `build-fast`, `postbuild` is not automatically invoked by pnpm. If offline precaching for mobile is needed, execute:
    ```bash
    node apps/nextjs-app/scripts/build-mobile-precache.mjs
    ```

---

## 5. Production Server Startup & Health Check Endpoints

### 5.1 Production Server Invocation
- **Command**:
  ```bash
  NODE_ENV=production PORT=3000 BACKEND_CACHE_PROVIDER=memory node apps/nestjs-backend/dist/index.js
  ```
- **Startup Sequence**:
  1. `instrument.ts` & `tracing.ts`: Initializes OpenTelemetry telemetry (sampling 10%, trace exporters disabled in default env).
  2. `PrismaService`: Connects to PostgreSQL (`PRISMA_DATABASE_URL`).
  3. `CustomEnterpriseModule`:
     - `EnterpriseMigrationService.onModuleInit()` / `onApplicationBootstrap()`: Automatically verifies/applies all 17 custom enterprise tables, indexes, and `v_effective_user_teams` view.
     - Logs: `Enterprise Hybrid Schema & Data Outbox verified in PostgreSQL.`
  4. `ActivepiecesWorkflowEngineService`: Connects to `custom_automation_queue` on Supabase Postgres.
     - Logs: `Activepieces-style Workflow Engine started on Supabase Postgres Queue (Zero-Redis).`
  5. `NextService`: In production mode (`NODE_ENV=production`), initializes `createServer({ dev: false, dir: 'apps/nextjs-app', port })` and attaches Next.js request handler.
  6. `WsGateway`: Initializes SockJS realtime websocket gateway.
  7. Background Workers: Starts V2 schema runner, space migration worker, and cold history compactors.
  8. Port Listening: Prints `> Ready on http://localhost:3000`.

### 5.2 Health Check & Status Endpoints Analysis

| Endpoint | Target Component | Observed HTTP Response | Evaluation | Root Cause / Architecture Note |
|---|---|---|---|---|
| `GET /health` | Backend HealthController (`@nestjs/terminus`) | **HTTP 200 OK**<br>`{"status":"ok","info":{"metaDatabase":{"responseTime":354,"status":"up"}},...}` | **PASS** | `HealthController` in `apps/nestjs-backend/src/features/health/health.controller.ts` is decorated with `@Controller('health')` and `@Public()`. It pings PostgreSQL via `PrismaHealthIndicator`. |
| `GET /health/memory` | Backend Memory Diagnostics | **HTTP 200 OK**<br>`{"memoryUsage":{...},"pod":"..."}` | **PASS** | Returns RSS, heapTotal, heapUsed, external, and host name. |
| `GET /api/health` | Acceptance Criteria AC4 | **HTTP 404 Not Found**<br>`{"message":"Cannot GET /api/health","status":404,"code":"not_found"}` | **GAP** | In NestJS, `bootstrap.ts` does NOT set a global prefix (`app.setGlobalPrefix('api')` is absent). API controllers explicitly write `@Controller('api/...')`. Because `HealthController` has `@Controller('health')`, it only matches `/health`. |
| `GET /api/enterprise/status` | Acceptance Criteria R3 | **HTTP 404 Not Found**<br>`{"message":"Cannot GET /api/enterprise/status","status":404,"code":"not_found"}` | **GAP** | No controller in `custom-enterprise` defines a `status` route. Enterprise controllers exist for `teams`, `interfaces`, `snapshots`, `revisions`, `import`, `documents`, `llm`, `policies`, and `workflows`. |
| `GET /api/enterprise/teams` | Enterprise TeamsController | **HTTP 401 Unauthorized**<br>`{"message":"Unauthorized","status":401,"code":"unauthorized"}` | **PASS** | Verifies enterprise routing and auth guard enforcement. |
| `GET /api/_monitor/healthcheck` | Next.js Page API route | **HTTP 404 Not Found** | **N/A** | `NextController` in backend routes only frontend page paths to Next.js (`/`, `base/*`, `space/*`), leaving `/api/*` to NestJS. |

### 5.3 Stale Process Port Conflict Note
- During survey, port 3000 was held by a suspended background process (`PID 323266`, state `Tl`, parent `252164`). Any HTTP request to 3000 hung until client timeout.
- The NestJS bootstrap sequence contains automatic port-stepping (`getAvailablePort()` in `bootstrap.ts`), so if port 3000 is occupied, it increments to 3001, 3002, etc.
- Before production deployment or automated testing on port 3000, any stale Node processes holding port 3000 must be terminated (`kill -9 $(lsof -t -i:3000)` or `fuser -k 3000/tcp`).

---

## 6. Specification Checklist for Stabilization & Deployment

This checklist serves as the authoritative verification contract for the team:

### 1. Test Verification
- [ ] **Enterprise E2E Suite**:
  ```bash
  PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend test:e2e:enterprise
  ```
  - Preconditions: Local Postgres running on 5432 with `PRISMA_DATABASE_URL` configured.
  - Expected: 13 test files passed, 141 tests passed, 0 failures.
- [ ] **Frontend Type Check**:
  ```bash
  PATH="$HOME/.local/bin:$PATH" NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @teable/app typecheck
  ```
  - Expected: Exit code 0, 0 type errors.
- [ ] **Frontend Unit Tests**:
  ```bash
  PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app test-unit
  ```
  - Expected: 95 test files passed, 513 tests passed, 0 failures.

### 2. Build Verification
- [ ] **Backend Production Build**:
  ```bash
  PATH="$HOME/.local/bin:$PATH" NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build
  ```
  - Expected: Rspack compilation succeeds (< 2s), generates `apps/nestjs-backend/dist/index.js`.
- [ ] **Frontend Production Build**:
  ```bash
  PATH="$HOME/.local/bin:$PATH" NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @teable/app build-fast
  ```
  - Expected: Turbopack Next.js compilation succeeds (< 30s), generates `.next/` directory.

### 3. Runtime & Deployment Verification
- [ ] **Port Clearance**:
  ```bash
  fuser -k 3000/tcp || true
  ```
- [ ] **Production Server Startup**:
  ```bash
  NODE_ENV=production PORT=3000 BACKEND_CACHE_PROVIDER=memory node apps/nestjs-backend/dist/index.js
  ```
  - Expected: Logs display `Enterprise Hybrid Schema & Data Outbox verified in PostgreSQL`, `Nest application successfully started`, `Ready on http://localhost:3000`.
- [ ] **Health Endpoint Resolution** (Action required by stabilization team):
  - Request: `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/health` -> HTTP 200.
  - If Acceptance Criteria strictly enforces `/api/health`, `apps/nestjs-backend/src/features/health/health.controller.ts` should add route alias `@Controller(['health', 'api/health'])`.
  - If Acceptance Criteria strictly enforces `/api/enterprise/status`, add an enterprise status endpoint in `CustomEnterpriseModule` returning `{ status: 'ok', zeroRedis: true, enterpriseSchema: 'verified' }`.
