# Milestone 2 Implementation Handoff Report: Schema Migrator, Quota Unlock & Form View

**Agent**: `worker_m2_1` (Milestone 2 Worker)  
**Parent Agent**: `4f033954-b27d-44c5-aac7-d2a8420c8833` (`parent` / `orchestrator_main`)  
**Date**: 2026-10-18T14:13:00Z  
**Type**: Hard Handoff (Milestone 2 Implementation Complete)

---

## 1. Observation

1. **Database Schema & Migrator Files Created**:
   - `apps/nestjs-backend/src/features/custom-enterprise/enterprise-schema.sql`: Contains 31 enterprise tables, recursive CTE view `v_effective_user_teams`, and 11 performance B-tree indexes, protected by `CREATE EXTENSION IF NOT EXISTS "pgcrypto"`, `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and `CREATE OR REPLACE VIEW`.
   - `apps/nestjs-backend/src/features/custom-enterprise/enterprise-schema.sql.ts`: Exports `ENTERPRISE_SCHEMA_SQL` embedded string constant ensuring bundling resilience in Rspack/Webpack dist builds.
   - `apps/nestjs-backend/src/features/custom-enterprise/enterprise-migration.service.ts`: Implements NestJS `OnApplicationBootstrap`. Injects `CUSTOM_KNEX` token from `KnexModule` (with fallback to knex instance via `PRISMA_DATABASE_URL` / `DATABASE_URL`). Executes multi-statement DDL via `client.raw(ddl)` with disk file check and embedded constant fallback.
   - `apps/nestjs-backend/src/features/custom-enterprise/custom-enterprise.module.ts`: Exports `EnterpriseMigrationService`.
   - `apps/nestjs-backend/src/features/custom-enterprise/index.ts`: Re-exports module, service, and SQL constant.
   - `apps/nestjs-backend/src/app.module.ts`: Registered `CustomEnterpriseModule` in `appModules.imports`.

2. **Frontend Quota Unlock & Billing Override**:
   - `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts`:
     Overridden to return `BillingProductLevel.Enterprise` (the string `'enterprise'`):
     ```typescript
     import { BillingProductLevel } from '@teable/openapi';

     export const useBillingLevel = (_props?: {
       spaceId?: string;
       baseId?: string;
     }): BillingProductLevel => {
       return BillingProductLevel.Enterprise;
     };
     ```
     Satisfies `getBillingLevelWeight()` in `UpgradeWrapper.tsx:49-50` returning weight 4, unlocking all Enterprise/Business routes and eliminating unneeded API polling queries.

3. **Form View Options Schema Extension**:
   - `packages/core/src/models/view/derivate/form-view-option.schema.ts:8`:
     Added `redirectUrl: z.string().url().optional().meta({ description: 'The redirect url of the form' })` to `formViewOptionSchema`.
   - Rebuilt core package: `pnpm --filter @teable/core build` succeeded with exit code 0 (`tsc --project ./tsconfig.build.json`).

4. **Form View URL Parameter Handling & Redirection**:
   - `apps/nextjs-app/src/features/custom-enterprise/form/form-url-params.ts`:
     Implements:
     - `parseFormUrlParams(searchParams: URLSearchParams)` extracting `prefillValues`, `hiddenFields`, and `redirectUrl`.
     - `findFieldByKey(fields, key)` supporting 4-tier matching (field ID, exact name, case-insensitive name, normalized slug).
     - `coercePrefillValue(field, rawValue)` handling boolean parsing for checkboxes and numeric parsing for number fields.
     - `isValidRedirectUrl(urlStr)` guarding against protocol/script injection (`http:` or `https:` only).
     - `handleFormSubmitCompletion(options)` directing redirection vs toast reset.
   - `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`:
     - Synchronous query param extraction in client mount `useEffect`.
     - Populates prefilled values directly into `formData` via `setFormData`.
     - Field partitioning: `formFields` (all non-computed, non-lookup fields) used to construct `finalData` so hidden prefilled fields are submitted to the backend; `renderedFields` (excluding `urlHiddenFieldIds`) used for DOM input rendering and user verification in `onVerify`.
     - On successful submission, safely executes `window.location.assign(completion.targetUrl)` when redirect URL is configured, or calls `onReset()` and displays success toast.

5. **Empirical Verification Results**:
   - `pnpm --filter @teable/core build`: Exit code 0.
   - `NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build`: Exit code 0 (`Rspack 2.2.5 compiled successfully in 722 ms`).
   - `pnpm --filter @teable/backend exec tsc --project tsconfig.build.json --noEmit`: Exit code 0.
   - `pnpm --filter @teable/app typecheck`: Exit code 0 (`tsc --project ./tsconfig.json --noEmit`).
   - ESLint on backend and frontend: Exit code 0, 0 errors, 0 warnings.
   - `vitest test/custom-enterprise/spec-gate1-zero-redis.e2e-spec.ts`: `5 passed (5)` in 24.59s.
   - `vitest test/custom-enterprise/form-view.e2e-spec.ts`: `12 passed (12)` in 2.79s.
   - `vitest src/features/app/components/billing/UpgradeWrapper.spec.tsx`: `2 passed (2)` in 9.99s.
   - `pnpm test:e2e:enterprise`: `7 passed (7 test files)`, `60 passed (60 tests)` in 29.68s.

---

## 2. Logic Chain

1. **Database Bootstrap & Idempotency**:
   - Observation 1 establishes that all 31 enterprise tables, `v_effective_user_teams` recursive CTE view, and 11 indexes are defined with `IF NOT EXISTS` and `CREATE OR REPLACE VIEW`.
   - Observation 5 confirms that running the migration a second consecutive time via Vitest does not throw or error, verifying 100% idempotency required by AC.
   - Dual-mode loading in `EnterpriseMigrationService` (checking candidate filesystem paths before falling back to `ENTERPRISE_SCHEMA_SQL`) guarantees compatibility with both development and production Rspack bundled containers.

2. **Billing Override & UI Quota Unlock**:
   - Observation 2 shows that `useBillingLevel()` returns `BillingProductLevel.Enterprise` (`'enterprise'`).
   - In `UpgradeWrapper.tsx`, `getBillingLevelWeight('enterprise')` returns 4. For any feature requirement (Free = 1, Pro = 2, Business = 3, Enterprise = 4), `4 >= targetWeight` evaluates to `true`.
   - Observation 5 confirms `UpgradeWrapper.spec.tsx` passes with 2/2 tests, verifying that the hook override does not break component semantics and eliminates paywall blocking.

3. **Form View Options Validation & Payload Integrity**:
   - Observation 3 shows `redirectUrl` added to `formViewOptionSchema`. Because the schema uses `.strict()`, adding `redirectUrl` allows view creation and PATCH updates to accept `options: { redirectUrl }` without Zod unrecognized key errors.
   - Observation 4 separates `formFields` from `renderedFields`. When a form parameter specifies `hide_<FieldName>=true`, the field is visually omitted from `renderedFields` and from `onVerify` validation, but remains present in `formFields.reduce(...)`.
   - The backend checks whether submitted fields have `columnMeta[fieldId].visible: true` in the Form View definition. Because client-side hiding does not mutate table column metadata, the backend permits the prefilled hidden fields, ensuring metadata (e.g. UTM parameters, source tags, lead attribution) is saved to the record.
   - Upon successful submission, `handleFormSubmitCompletion` validates that `redirectUrl` is an HTTP/HTTPS URL and issues `window.location.assign`, while empty/omitted redirect URLs trigger the default reset and toast.

---

## 3. Caveats

- **External Redirect URLs**: `window.location.assign` validates that redirect URLs parse as valid `http:` or `https:` protocols, disallowing `javascript:` or pseudo-protocols.
- **Rspack ESM Resolution**: To prevent Rspack from attempting to parse `.sql` files as JavaScript modules while still satisfying TypeScript's `noEmit` compiler options, `enterprise-migration.service.ts` imports from `./enterprise-schema.sql.js`, which Rspack maps to `.ts` via its `esmExtensionAlias` rule.
- No other caveats.

---

## 4. Conclusion

Milestone 2 implementation is complete:
1. Database auto-migrator applies 31 enterprise tables, `v_effective_user_teams` recursive CTE view, and 11 performance indexes idempotently on backend startup.
2. Frontend billing level is overridden to `enterprise` (weight 4), unlocking all enterprise-gated UI routes and features.
3. Form View URL parameters (`prefill_`, `hide_`, and submit redirect to `redirectUrl`) are fully implemented and integrated into `FromBody.tsx`.
4. All acceptance criteria and verification gates are satisfied, with 0 TypeScript errors, 0 ESLint errors, and 60/60 passing tests across the entire Enterprise E2E suite.

---

## 5. Verification Method

To independently reproduce and verify all changes:

1. **Core Package Build**:
   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   pnpm --filter @teable/core build
   ```
   *Expected*: Code 0, builds `dist/`.

2. **Backend Compilation & Typecheck**:
   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build
   pnpm --filter @teable/backend exec tsc --project tsconfig.build.json --noEmit
   ```
   *Expected*: Code 0, Rspack bundles successfully, 0 type errors.

3. **Frontend Typecheck**:
   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   pnpm --filter @teable/app typecheck
   ```
   *Expected*: Code 0, 0 type errors.

4. **Gate 1 Zero-Redis & Idempotency Test**:
   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   pnpm --filter @teable/backend vitest run --config ./vitest-enterprise-e2e.config.ts test/custom-enterprise/spec-gate1-zero-redis.e2e-spec.ts
   ```
   *Expected*: 5 passed (5).

5. **Form View Enhancements Test**:
   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   pnpm --filter @teable/backend vitest run --config ./vitest-enterprise-e2e.config.ts test/custom-enterprise/form-view.e2e-spec.ts
   ```
   *Expected*: 12 passed (12).

6. **Frontend Billing & UpgradeWrapper Test**:
   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   pnpm --filter @teable/app exec vitest run src/features/app/components/billing/UpgradeWrapper.spec.tsx
   ```
   *Expected*: 2 passed (2).

7. **Full Enterprise E2E Suite**:
   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   pnpm test:e2e:enterprise
   ```
   *Expected*: 7 passed (7 test files), 60 passed (60 tests).
