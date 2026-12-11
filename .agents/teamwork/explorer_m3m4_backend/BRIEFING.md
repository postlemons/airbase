# BRIEFING — 2026-10-19T20:21:00Z

## Mission
Investigate Teable's backend codebase to identify exact architectural insertion points for M3 (Custom Field Types, Universal RLS Choke Point) & M4 (Record History/Revisions, Base Snapshots, Enterprise Admin APIs).

## 🔒 My Identity
- Archetype: explorer
- Roles: investigation, synthesis
- Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m3m4_backend/
- Original parent: 5af6c9b3-1d60-4ca5-87e7-112285a78c72
- Milestone: M3 & M4 Backend Architecture

## 🔒 Key Constraints
- Read-only investigation — do NOT implement
- Adhere to NestJS best practices and Teable patterns
- Identify exact files, line numbers, classes, and insertion mechanisms

## Current Parent
- Conversation ID: 5af6c9b3-1d60-4ca5-87e7-112285a78c72
- Updated: 2026-10-19T20:21:00Z

## Investigation State
- **Explored paths**:
  - `apps/nestjs-backend/src/features/custom-enterprise/` (module, migration service, SQL schema, airtable migrator)
  - `apps/nestjs-backend/src/features/record/` (`RecordOpenApiController`, `RecordOpenApiService`, `RecordModifyService`, `RecordCreateService`, `RecordUpdateService`, `RecordDeleteService`, `RecordModifySharedService`, `TypeCastAndValidate`, `RecordPermissionService`, `query-builder/`)
  - `apps/nestjs-backend/src/features/aggregation/` (`AggregationService`, `AggregationOpenApiController`)
  - `apps/nestjs-backend/src/features/export/` (`ExportOpenApiService`)
  - `apps/nestjs-backend/src/features/attachments/plugins/` (`s3.ts`, `configs/storage.ts`)
  - `apps/nestjs-backend/src/features/auth/` (`AuthGuard`, `PermissionGuard`, `permissions.decorator.ts`)
  - `apps/nestjs-backend/test/custom-enterprise/` (All 8 E2E test suites, helper harnesses, 75 passing tests)
- **Key findings**:
  - `RecordPermissionService.wrapView` is verified as the 100% universal query choke point for record data across list, single get, socket bulk snapshot, doc IDs, search, aggregations, row counts, and CSV export.
  - `custom-enterprise` needs `database/enterprise-db.service.ts` to satisfy `airtable-migrator.service.ts` and provide Knex access.
  - Field subtype validation is cleanly integrated via an `APP_INTERCEPTOR` (`FieldSubtypeValidationInterceptor`) checking `custom_field_enhancements.subtype`.
  - Revisions lifecycle hooks cleanly into `RecordModifyService` (and `RecordOpenApiService`) with user context from `ClsService`.
  - S3/R2 snapshots cleanly leverage `@aws-sdk/client-s3` with `zlib` gzip/gunzip and transactional SQL restore.
  - Admin endpoints map to dedicated controllers in `features/custom-enterprise/controllers/` guarded by `EnterpriseAdminGuard` and class-validator DTOs.
- **Unexplored areas**: None for M3/M4 backend architecture. Full evidence chain complete.

## Key Decisions Made
- Confirmed all architectural integration points conform to NestJS best practices and require minimal core hook-ins.

## Artifact Index
- DISPATCH.md — Initial dispatch instructions
- progress.md — Liveness heartbeat and milestone tracking
- handoff.md — Complete 5-component architectural investigation report
