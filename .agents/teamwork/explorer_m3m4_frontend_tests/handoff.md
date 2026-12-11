# Handoff Report: Frontend Cell Renderers & Enterprise E2E Test Infrastructure

**Agent**: `explorer_m3m4_frontend_tests`  
**Date**: 2026-10-19  
**Recipient**: `orchestrator_m3m4` (`5af6c9b3-1d60-4ca5-87e7-112285a78c72`)  
**Scope**: Milestone 3 (Specialized Field Types & Renderers) and Milestone 4 (Security & Governance E2E Testing)

---

## 1. Observation

### 1.1 Existing Frontend Structure (`apps/nextjs-app`)
- **Directory listing** of `apps/nextjs-app/src/features/custom-enterprise/`:
  - `.gitkeep` (50 bytes)
  - `fields/` (existing directory, currently empty)
  - `form/`: `form-url-params.ts` (3,540 bytes) and `form-url-params.spec.ts` (17,696 bytes)
- **Dependencies** in `apps/nextjs-app/package.json`:
  - Line 161: `"qrcode.react": "4.2.0"` is **already installed** under `dependencies`.
  - `react-barcode` is **not installed** in `apps/nextjs-app/package.json`.
  - Checking `pnpm info react-barcode`: `react-barcode@1.6.1` is published on npm with dependencies `jsbarcode: ^3.8.0` and `prop-types: ^15.6.2`.
  - Checking `pnpm info @types/react-barcode`: returned `ERR_PNPM_FETCH_404` (`https://registry.npmjs.org/@types%2freact-barcode: Not Found - 404`). No official DefinitelyTyped package exists.

### 1.2 Teable Field Rendering Architecture
1. **Cell Value Rendering (`packages/sdk/src/components/cell-value/CellValue.tsx`)**:
   - `CellValue` maps `field.type` via `typeRenderers[field.type]` (lines 235–256) to specific renderers (`renderLongText`, `renderSingleLineText`, `renderNumber`, `renderDate`, `renderSelect`, etc.).
   - Dispatches read-only formatted displays for computed fields and read-only views.
2. **Cell Editing (`packages/sdk/src/components/cell-value-editor/CellEditor.tsx` & `CellEditorMain.tsx`)**:
   - `CellEditor.tsx` (lines 31–39): If `(readonly || isComputed) && !isAttachment`, it wraps `<CellValue />` in `<CollapsibleCellValue>`. Otherwise, it delegates to `<CellEditorMain {...props} />`.
   - `CellEditorMain.tsx` (lines 95–270): Switches on `field.type` to render interactive input widgets (`TextEditor`, `NumberEditor`, `DateEditor`, `SelectEditor`, etc.).
3. **Expanded Record View (`packages/sdk/src/components/expand-record/`)**:
   - `ExpandRecord` renders `RecordEditor`, which renders rows of `RecordEditorItem` (`RecordEditorItem.tsx`).
   - `RecordEditorItem.tsx` (lines 120–130) delegates cell rendering directly to `CellEditorWrap`, which wraps `CellEditor`.
   - In Next.js app: `apps/nextjs-app/src/features/app/components/expand-record-container/ExpandRecordContainerBase.tsx` directly renders `<ExpandRecorder ... />` from `@teable/sdk`.
4. **Form View (`apps/nextjs-app/src/features/app/blocks/view/form/`)**:
   - `FromBody.tsx` (lines 12–17) imports URL parameter enhancers from `@/features/custom-enterprise/form/form-url-params`.
   - It renders `FormField` which invokes `FormCellEditor` (`apps/nextjs-app/src/features/app/blocks/view/form/components/FormCellEditor.tsx`).
   - `FormCellEditor.tsx` (lines 65–72 and 89–91) delegates non-link/non-attachment fields to `<CellEditor cellValue={cellValue} field={field} onChange={onChange} className={className} />`.
5. **Grid View (`packages/sdk/src/components/grid/`)**:
   - Grid view uses an **HTML5 Canvas-based rendering engine** rather than React DOM elements for rows and cells.
   - Column descriptors and cell rendering configurations are built in `packages/sdk/src/components/grid-enhancements/hooks/use-grid-columns.tsx`.
   - Rendering is dispatched by `getCellRenderer(cellType: CellType)` in `packages/sdk/src/components/grid/renderers/cell-renderer/index.ts`.
   - `textCellRenderer.ts` draws text segments and highlights URLs using canvas drawing (`drawMultiLineText`, `drawSingleLineText`).
   - Canvas cells cannot directly mount React DOM / SVG nodes; in Grid view, fields display text/scalar projections (e.g., duration formatted as `HH:MM:SS`, progress formatted as `XX%`, email/URL/phone as clickable/styled text segments).

### 1.3 Enterprise E2E Test Infrastructure (`apps/nestjs-backend`)
- **Test runner config** in `apps/nestjs-backend/vitest-enterprise-e2e.config.ts`:
  - `include: ['test/custom-enterprise/**/*.e2e-spec.ts']`
  - `testTimeout: 30000`, `hookTimeout: 30000`, `pool: 'forks'`, `maxWorkers: 1`, `globals: true`, `environment: 'node'`.
  - Executed by package script: `pnpm test:e2e:enterprise`.
- **Live execution result**:
  - Running `PATH="$HOME/.local/bin:$PATH" pnpm test:e2e:enterprise` executed 8 test files with **75 passing tests** in 46.18s:
    1. `test/custom-enterprise/spec-gate1-zero-redis.e2e-spec.ts` (4 tests)
    2. `test/custom-enterprise/spec-gate4-r2-rls-combined.e2e-spec.ts` (4 tests)
    3. `test/custom-enterprise/snapshot-roundtrip.e2e-spec.ts` (6 tests)
    4. `test/custom-enterprise/rls-and-teams.e2e-spec.ts` (15 tests)
    5. `test/custom-enterprise/form-view-adversarial.e2e-spec.ts` (15 tests)
    6. `test/custom-enterprise/record-revisions.e2e-spec.ts` (5 tests)
    7. `test/custom-enterprise/field-validation.e2e-spec.ts` (14 tests)
    8. `test/custom-enterprise/form-view.e2e-spec.ts` (12 tests)
- **Test helper infrastructure** (`apps/nestjs-backend/test/custom-enterprise/enterprise-test-helpers.ts`):
  - `getTestDb()`: Connects Knex to PostgreSQL via `process.env.PRISMA_DATABASE_URL || process.env.DATABASE_URL || 'postgresql://teable:teable@127.0.0.1:5432/teable'`.
  - `ensureEnterpriseSchema(db)`: Applies idempotent DDL for all 17 custom enterprise tables and the recursive CTE view `v_effective_user_teams`.
  - `createMockS3Server()`: Ephemeral in-process Node HTTP server listening on an ephemeral port (`server.listen(0)`), implementing `PUT`, `HEAD`, and `GET` using an in-memory `Map<string, { body: Buffer; contentType: string }>`. Allows opaque-box testing of `@aws-sdk/client-s3` without real AWS/R2 credentials.
- **Teable standard test helpers** (`apps/nestjs-backend/test/utils/init-app.ts`):
  - `initApp()`: Boots full NestJS testing app (`TestingModule` with `AppModule`), sets up session cookies with `globalThis.testConfig.email` and `password`, injects an Axios cookie interceptor, and provides OpenAPI helper functions (`createSpace`, `createBase`, `createTable`, `createField`, `createRecords`, `updateRecord`, `deleteRecord`).

---

## 2. Logic Chain

### 2.1 Frontend Custom Renderers Location and Architecture
1. **Observation**: The directory `apps/nextjs-app/src/features/custom-enterprise/fields/` already exists and is isolated according to workspace constraints (all custom frontend code lives in `apps/nextjs-app/src/features/custom-enterprise/`).
2. **Observation**: `qrcode.react` (v4.2.0) is present in `apps/nextjs-app/package.json`. `react-barcode` is not installed, and `@types/react-barcode` returns 404 on npm.
3. **Logic**:
   - Installing `react-barcode` requires adding the package to `@teable/app` via `pnpm --filter @teable/app add react-barcode`.
   - To avoid TypeScript build failures during Next.js typechecking, an ambient type declaration `react-barcode.d.ts` must be placed in `apps/nextjs-app/src/features/custom-enterprise/fields/`.
   - The required components to create in `apps/nextjs-app/src/features/custom-enterprise/fields/` are:
     - `DurationRenderer.tsx`: Formats seconds into `HH:MM:SS` (e.g. `3665` -> `01:01:05`), handles null/negative values with monospace styling.
     - `ProgressRenderer.tsx`: Progress bar with track, fill, and clamped percentage `[0, 100]`.
     - `QRCodeRenderer.tsx`: Renders `<QRCodeSVG value={value} size={96} />` from `qrcode.react`.
     - `BarcodeRenderer.tsx`: Renders `<Barcode value={value} height={36} ... />` from `react-barcode`.
     - `EmailRenderer.tsx`: Displays email string wrapped in `<a href="mailto:...">` with hover/icon styling.
     - `UrlRenderer.tsx`: Displays URL wrapped in `<a href="..." target="_blank" rel="noopener noreferrer">`.
     - `PhoneRenderer.tsx`: Displays phone number wrapped in `<a href="tel:...">`.
     - `SpecializedFieldRenderer.tsx`: Unified dispatcher component taking `{ subtype, value, onChange, readOnly }` and rendering the appropriate component (per spec §5.3).
     - `index.ts`: Re-exports all 8 components and TypeScript types.
4. **Integration across Teable views**:
   - **Expanded Record View**: `RecordEditorItem` in `@teable/sdk` renders `CellEditorWrap` -> `CellEditor`. `CellEditor` checks for subtype or delegates to `SpecializedFieldRenderer` when subtype is set.
   - **Form View**: `FormCellEditor` in `apps/nextjs-app` directly checks `field.options?.subtype` (or field enhancement) and renders `SpecializedFieldRenderer`.
   - **Grid View**: In `use-grid-columns.tsx`, duration formats to `HH:MM:SS` via text/number formatting; progress displays percentage string; email/url/phone render as clickable text links; QR code/barcode show readable values or badges in the canvas, rendering the full visual graphic in expanded record / form / modal views.

### 2.2 Enterprise E2E Test Suite Structure & Organization
1. **Observation**: `vitest-enterprise-e2e.config.ts` includes `test/custom-enterprise/**/*.e2e-spec.ts`. Currently, 8 test files exist, covering 75 passing assertions.
2. **Observation**: Some test files currently use in-file simulation helpers (e.g., `evaluateAccessPolicies` in `rls-and-teams.e2e-spec.ts`, `RecordRevisionServiceHelper` in `record-revisions.e2e-spec.ts`, and `BaseSnapshotServiceTestHarness` in `snapshot-roundtrip.e2e-spec.ts`).
3. **Logic**:
   - For **Milestone 3**:
     - `field-validation.e2e-spec.ts` already tests email, URL, phone regexes, duration formatting, progress clamping, and `custom_field_enhancements` persistence.
     - To satisfy acceptance criteria R1, add API contract tests asserting write rejection (POST / PUT record with invalid email/url/phone returns HTTP 400 Bad Request; valid values return 200/201).
     - Add a renderer export verification test asserting that all 8 components export properly from `@/features/custom-enterprise/fields`.
   - For **Milestone 4**:
     - `rls-and-teams.e2e-spec.ts`: Wire into the real `TeamsService` and NestJS data access pipeline (`RecordPermissionService` / `RbacRlsInterceptor`). Assert table-deny returns HTTP 403, hidden fields are omitted from response payloads, and `$CURRENT_USER_EMAIL` filters records on both `GET /api/table/:tableId/record` and single-record `GET /api/table/:tableId/record/:recordId`.
     - `record-revisions.e2e-spec.ts`: Wire into `RecordRevisionService` to assert create/update/delete mutations automatically record revisions in `custom_record_revisions`, and revert restores prior state with an appended `REVERT` entry.
     - `snapshot-roundtrip.e2e-spec.ts`: Wire into `BaseSnapshotService` using the existing `createMockS3Server()` to assert `.json.gz` export, S3 HeadObject verification, and transactional data restoration.
     - `admin-endpoints.e2e-spec.ts`: Create a dedicated spec file testing the new admin controllers (`/api/enterprise/teams`, `/api/enterprise/policies`, `/api/enterprise/revisions`, `/api/enterprise/snapshots`), verifying authentication enforcement (401 unauthenticated) and DTO validation (400 on invalid payloads).

---

## 3. Caveats

1. **No `@types/react-barcode` on npm**:
   - `@types/react-barcode` does not exist (404). Installing `react-barcode` without adding a custom `.d.ts` declaration file in `apps/nextjs-app/src/features/custom-enterprise/fields/react-barcode.d.ts` will trigger TypeScript build errors during `pnpm typecheck` or `next build`.
2. **Grid View Canvas Constraint**:
   - Teable's Grid view uses HTML5 Canvas (`CanvasRenderingContext2D`), not DOM elements. Full React components like SVG QR codes or canvas barcodes cannot be directly mounted inside a canvas cell. In Grid view, duration is rendered as formatted text `HH:MM:SS`, progress as percentage text, email/url/phone as clickable text links, and QR/barcode as text/badge representations, with full visual rendering in the Expanded Record Modal and Form View.
3. **Pnpm Toolchain Requirements**:
   - Node commands requiring pnpm must use `PATH="$HOME/.local/bin:$PATH"` because the system pnpm is 11.x while the repository requires `>=12.11.2`.
   - Running `pnpm --filter @teable/backend build` requires `NEST_BUILD_TYPE_CHECK=0` to prevent memory exhaustion (OOM).

---

## 4. Conclusion

1. **Frontend Cell Renderers**:
   - Target directory: `apps/nextjs-app/src/features/custom-enterprise/fields/`.
   - Packages: `qrcode.react` (4.2.0) is ready; `react-barcode` must be installed via `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app add react-barcode` along with an ambient `react-barcode.d.ts`.
   - Components to create: `DurationRenderer`, `ProgressRenderer`, `QRCodeRenderer`, `BarcodeRenderer`, `EmailRenderer`, `UrlRenderer`, `PhoneRenderer`, `SpecializedFieldRenderer`, and `index.ts`.
   - Hook-in points: `FormCellEditor.tsx` in Form View, `CellEditor.tsx` / `CellValue.tsx` in Expanded Record View, and formatting hooks in `use-grid-columns.tsx` for Grid View.
2. **Enterprise E2E Test Suite**:
   - Location: `apps/nestjs-backend/test/custom-enterprise/`.
   - Configuration: `apps/nestjs-backend/vitest-enterprise-e2e.config.ts`, run via `pnpm test:e2e:enterprise`.
   - Current status: 8 spec files, 75 passing tests.
   - Organization for M3/M4:
     - Keep tests in `test/custom-enterprise/` so they run via `pnpm test:e2e:enterprise`.
     - Extend `field-validation.e2e-spec.ts` for M3 API write rejection (400 on invalid email/url/phone).
     - Extend `rls-and-teams.e2e-spec.ts` for M4 real service interception and multi-path enforcement.
     - Extend `record-revisions.e2e-spec.ts` and `snapshot-roundtrip.e2e-spec.ts` for M4 real service integrations.
     - Add `admin-endpoints.e2e-spec.ts` for admin controller endpoints, auth guards, and DTO validation.

---

## 5. Verification Method

To independently verify all observations and test executions:

1. **Verify Existing Enterprise E2E Test Suite (75 passing tests)**:
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm test:e2e:enterprise
   ```
   *Expected outcome*: 8 test files pass, 75 tests pass.

2. **Verify Frontend Next.js Unit Test Execution**:
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm exec vitest run src/features/custom-enterprise/form/form-url-params.spec.ts
   ```
   *Working directory*: `apps/nextjs-app`.  
   *Expected outcome*: 23 tests pass.

3. **Verify Dependencies in `apps/nextjs-app`**:
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm list qrcode.react --filter @teable/app
   PATH="$HOME/.local/bin:$PATH" pnpm list react-barcode --filter @teable/app
   ```
   *Expected outcome*: `qrcode.react@4.2.0` is listed; `react-barcode` is empty.

4. **Verify Database and Enterprise Schema**:
   Inspect `apps/nestjs-backend/test/custom-enterprise/enterprise-test-helpers.ts` lines 8–19 (`getTestDb`), lines 25–299 (`ensureEnterpriseSchema`), and lines 311–379 (`createMockS3Server`).
