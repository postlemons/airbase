## 2026-10-19T20:23:17Z
You are worker_m3_1, a teamwork_preview_worker.
Your working directory is /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/worker_m3_1/.
Your caller/parent is orchestrator_m3m4 (conversation ID: 5af6c9b3-1d60-4ca5-87e7-112285a78c72).

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

MANDATORY FIRST STEP: Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md (§## 2026-10-19T20:06:54Z).
Also read:
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_m3m4/PROJECT.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/spec_miner_m3m4_1/handoff.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m3m4_backend/handoff.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m3m4_frontend_tests/handoff.md
- /home/postlemons/Documents/GitHub/airbase/.agents/skills/nestjs-best-practices/SKILL.md

TASKS:
1. Database Service:
   - Create apps/nestjs-backend/src/features/custom-enterprise/database/enterprise-db.service.ts providing public readonly db: Knex and getKnex(): Knex injecting CUSTOM_KNEX (with fallback matching EnterpriseMigrationService).
   - This resolves the missing import in apps/nestjs-backend/src/features/custom-enterprise/services/airtable-migrator.service.ts.
2. Backend Field Validation & Interception:
   - Create apps/nestjs-backend/src/features/custom-enterprise/services/field-validation.service.ts:
     - validateEmail(value) (RFC 5322 regex)
     - validateUrl(value) (http/https protocols)
     - validatePhone(value) (7-15 digits, E.164 pattern)
     - formatDuration(seconds) (integer seconds formatted as HH:MM:SS, negative clamped to 0)
     - clampAndFormatProgress(value) (number clamped to [0, 100])
   - Create apps/nestjs-backend/src/features/custom-enterprise/interceptors/field-subtype-validation.interceptor.ts:
     - Intercepts writes on /api/table/:tableId/record* (create, update, form-submit).
     - Queries custom_field_enhancements.subtype for the table.
     - Validates payload cell values. Throws BadRequestException (HTTP 400) on invalid email, url, or phone.
     - Clamps progress values if provided.
   - Register EnterpriseDbService, FieldValidationService, and FieldSubtypeValidationInterceptor (via APP_INTERCEPTOR or providers) in CustomEnterpriseModule.
3. Frontend Dependency & Renderers:
   - Install react-barcode in apps/nextjs-app via `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app add react-barcode`.
   - Create ambient declaration apps/nextjs-app/src/features/custom-enterprise/fields/react-barcode.d.ts.
   - In apps/nextjs-app/src/features/custom-enterprise/fields/, create:
     - DurationRenderer.tsx
     - ProgressRenderer.tsx
     - QRCodeRenderer.tsx (using qrcode.react)
     - BarcodeRenderer.tsx (using react-barcode)
     - EmailRenderer.tsx
     - UrlRenderer.tsx
     - PhoneRenderer.tsx
     - SpecializedFieldRenderer.tsx (dispatcher taking subtype, value, onChange, readOnly)
     - index.ts (exporting all renderers and types)
   - Wire into Form View (FormCellEditor.tsx), Expanded Record View (CellEditor.tsx/CellValue.tsx), and Grid View column formatting (use-grid-columns.tsx).
4. Verification:
   - Extend apps/nestjs-backend/test/custom-enterprise/field-validation.e2e-spec.ts to assert that writing invalid email/url/phone returns 400, valid values succeed, and frontend renderers export cleanly.
   - Run tests: `PATH="$HOME/.local/bin:$PATH" pnpm test:e2e:enterprise`.
   - Run backend build: `PATH="$HOME/.local/bin:$PATH" NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build`.
   - Ensure all existing 75+ tests pass with 0 regressions.

Write complete handoff report to /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/worker_m3_1/handoff.md.
When finished, notify parent orchestrator via send_message.
