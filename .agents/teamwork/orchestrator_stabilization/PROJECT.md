# Project: Airbase TDD Bug Hunt, Stabilization & Deployment

## Architecture
Airbase is an enterprise hybrid fork of Teable built on:
- **Backend (`apps/nestjs-backend`)**: NestJS modular application with Fastify HTTP adapter, Knex/Kysely database access, BullRedisMock for zero-Redis memory mode fallback, PostgreSQL `FOR UPDATE SKIP LOCKED` automation queues, and `@aws-sdk/client-s3` base snapshots. Custom enterprise features reside in `src/features/custom-enterprise/`.
- **Frontend (`apps/nextjs-app`)**: Next.js 16 (Turbopack) application with React, Tailwind CSS, Lucide icons, `@teable/sdk` Canvas-based virtualized Grid View, Form View, and Interface Designer. Custom enterprise components reside in `src/features/custom-enterprise/`.
- **Testing & Verification**: Vitest enterprise E2E suite (`test:e2e:enterprise`), frontend unit test suite (`test-unit`), Turbopack production fast build (`build-fast`), and Rspack production backend build (`build`).

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Automatic Record Revisions | Wire `RecordRevisionListener` to canonical `Events.TABLE_RECORD_*` to record revision rows on user mutations | M1 | Backend Survey |
| 2 | Canonical Event Names | Align `WorkflowTriggerListener` to listen to canonical `Events.TABLE_RECORD_CREATE` and `Events.TABLE_RECORD_UPDATE` | M1 | Backend Survey |
| 3 | Postgres Queue Zombie Reclamation | Add orphan reaper in `ActivepiecesWorkflowEngineService` to mark crashed jobs (`attempts >= max_attempts` & stale lock) as FAILED | M1 | Backend Survey |
| 4 | Base Snapshot Robustness | Add advisory locking, schema column drift filtering, and S3 404 handling in `BaseSnapshotService` | M1 | Backend Survey |
| 5 | Airtable Script Sandbox Isolation | Scope `AIRTABLE_SCRIPT` sandbox table queries by `base_id` and validate against `table_meta` | M1 | Backend Survey |
| 6 | Knex RLS Join Qualification | Qualify column names in `EnterpriseRlsService.wrapView` to prevent PostgreSQL 42702 ambiguous column errors on joins | M1 | Backend Survey |
| 7 | Health Check Route Aliases | Add `/api/health` alias to `HealthController` and create `/api/enterprise/status` endpoint | M1 | Spec Miner Survey |
| 8 | Form View Hydration Guard | Add `useIsHydrated()` gating in `FormViewBase.tsx` to prevent mobile SSR hydration mismatch and layout shift | M2 | Frontend Survey |
| 9 | Semantic Form Landmarks | Wrap fields in `FromBody.tsx` with `<form onSubmit={...}>` and connect `<label htmlFor={...}>` in `FormField.tsx` | M2 | Frontend Survey |
| 10 | Duration Subtype Whitelist | Include `'duration'` in `FormCellEditor.tsx` subtype whitelist for computed duration fields | M2 | Frontend Survey |
| 11 | Design Token & Dark Mode Contrast | Fix WCAG dark mode contrast in `QRCodeRenderer`, `BarcodeRenderer`, and warning text in `Email`/`Url`/`Phone` renderers | M2 | Frontend Survey |
| 12 | Focus Rings & Touch Target A11y | Add `focus-visible:ring-2` to buttons/links and enlarge `MultiLevelHierarchyTree` expand touch targets to >= 44x44px | M2 | Frontend Survey |
| 13 | Interface Canvas Memoization | Wrap `handleOpenInlineForm` in `useCallback` and provide stable default arrays in `InterfaceCanvas.tsx` | M2 | Frontend Survey |
| 14 | E2E Regression Verification | Verify all 141+ enterprise E2E tests pass cleanly with 0 failures | M3 | Spec Miner Survey |
| 15 | Frontend Unit & Typecheck Verification | Verify 513+ frontend unit tests pass and `typecheck` passes with 0 errors | M3 | Spec Miner Survey |
| 16 | Constrained Production Builds | Verify backend builds with `NEST_BUILD_TYPE_CHECK=0` and frontend builds with `build-fast` | M3 | Spec Miner Survey |
| 17 | Production Server Boot & Health Check | Verify production server starts cleanly on port 3000 and responds HTTP 200 on `/api/health` and `/api/enterprise/status` | M3 | Spec Miner Survey |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Backend TDD Bug Hunt & Hardening | Fix Features 1, 2, 3, 4, 5, 6, 7 via TDD (failing tests first -> minimal fixes -> passing tests) | none | DONE |
| M2 | Frontend Stability & Low-End Optimization | Implement Features 8, 9, 10, 11, 12, 13 (hydration, memoization, tokens, a11y) | none | DONE |
| M3 | Production Build, Server Boot & Final Verification | Execute Features 14, 15, 16, 17: build both packages, boot server on port 3000, verify HTTP 200 health checks, run full test suites | M1, M2 | DONE |

## Interface Contracts

### Backend Event Emitter ↔ Custom Enterprise Listeners
- `Events.TABLE_RECORD_CREATE = 'table.record.create'`
- `Events.TABLE_RECORD_UPDATE = 'table.record.update'`
- `Events.TABLE_RECORD_DELETE = 'table.record.delete'`
- Payload: `{ tableId: string, recordId: string, record?: Record<string, unknown>, prevRecord?: Record<string, unknown>, userId?: string, userEmail?: string }`

### Postgres Automation Queue Status Transitions
- PENDING -> PROCESSING (claimed via `FOR UPDATE SKIP LOCKED`)
- PROCESSING -> COMPLETED (on success)
- PROCESSING -> PENDING (on retry with exponential backoff)
- PROCESSING -> FAILED (on terminal failure OR when reaper reclaims stale lock where `attempts >= max_attempts`)

### Health & Status API Endpoints
- `GET /health` -> HTTP 200 `{"status": "ok", ...}`
- `GET /api/health` -> HTTP 200 `{"status": "ok", ...}` (exact alias)
- `GET /api/enterprise/status` -> HTTP 200 `{"status": "ok", "mode": "enterprise-hybrid", "zeroRedis": true, ...}`

### Frontend Form View Hydration
- `useIsHydrated()` evaluates to `false` on SSR and initial client mount -> renders `<ViewSkeleton />`
- Once hydrated (`isHydrated === true`) -> renders `<FormEditor />` (desktop edit) or `<FormPreviewer />` (preview or mobile)

## Code Layout
- Custom Backend Services: `apps/nestjs-backend/src/features/custom-enterprise/services/`
- Custom Backend Listeners: `apps/nestjs-backend/src/features/custom-enterprise/listeners/`
- Custom Backend Controllers: `apps/nestjs-backend/src/features/custom-enterprise/controllers/`
- Backend Health Controller: `apps/nestjs-backend/src/features/health/health.controller.ts`
- Backend Enterprise Tests: `apps/nestjs-backend/test/custom-enterprise/`
- Custom Frontend Renderers: `apps/nextjs-app/src/features/custom-enterprise/fields/`
- Custom Frontend Interfaces: `apps/nextjs-app/src/features/custom-enterprise/interfaces/`
- Core Frontend Form View: `apps/nextjs-app/src/features/app/blocks/view/form/`
