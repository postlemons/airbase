# Execution Plan — Milestone 3 & Milestone 4

## Overview
Implement Milestone 3 (Specialized Field Types) and Milestone 4 (Security & Governance) on top of the established M0-M2 codebase for the Enterprise Hybrid fork of Teable.

## Step 0: Survey & Codebase Mapping (Parallel 3 Explorers)
- **Explorer 1 (Spec Miner)**: In-depth requirements extraction from `docs/enterprise-hybrid-spec.md` (§5.3, §4.1, §8.1, §8.2, §8.3) and reference patterns in `.reference-repos/nocodb`.
- **Explorer 2 (Backend Infrastructure Explorer)**: Inspect `apps/nestjs-backend/src/features/custom-enterprise/`, `RecordPermissionService`, `knex.module.ts`, `app.module.ts`, database schemas, and current hook-in points.
- **Explorer 3 (E2E Test & Frontend Explorer)**: Inspect existing 60 enterprise E2E tests, Vitest setup, `apps/nextjs-app/src/features/custom-enterprise/`, packages, and dependencies.

## Step 1: Milestone 3 — Specialized Field Types
- Backend validation service in `apps/nestjs-backend/src/features/custom-enterprise/services/`:
  - email (RFC 5322), url (http/https), phone (7-15 digits E.164-ish) -> 400 on invalid.
  - duration (stored as integer seconds, formatted HH:MM:SS in responses).
  - progress (clamped to [0, 100]).
  - Wired as NestJS interceptor/guard checking `custom_field_enhancements.subtype`.
- Frontend renderers in `apps/nextjs-app/src/features/custom-enterprise/fields/`:
  - `DurationRenderer`, `ProgressRenderer`, `QRCodeRenderer` (`qrcode.react`), `BarcodeRenderer` (`react-barcode`), `EmailRenderer`, `UrlRenderer`, `PhoneRenderer`.
  - Install dependencies `qrcode.react` and `react-barcode` in frontend app.
- Verification Gate: Reviewers, Challengers, Forensic Auditor.

## Step 2: Milestone 4 — Security & Governance
- Teams hierarchy: `TeamsService`, membership CRUD, downward inheritance via `v_effective_user_teams`.
- Row-Level Security:
  - Universal choke point integration (`RecordPermissionService`).
  - Table deny (403), field hiding (stripped from response), row filter with `$CURRENT_USER_ID` / `$CURRENT_USER_EMAIL` substitution.
- Record revisions:
  - `RecordRevisionService` logging CREATE/UPDATE/DELETE to `custom_record_revisions`.
  - Listing revisions (paginated, newest first) and revert functionality.
- Cloudflare R2 Base Snapshots:
  - `BaseSnapshotService` using `@aws-sdk/client-s3` and `zlib`.
  - Export (`.json.gz`), restore (preserving links and attachments), list snapshots.
- Admin REST Endpoints & DTOs:
  - Controllers in `apps/nestjs-backend/src/features/custom-enterprise/controllers/` with auth and class-validator DTOs.
- Verification Gate: Reviewers, Challengers, Forensic Auditor.

## Step 3: Integration, E2E Testing, Spec Gates & Report
- Run full enterprise test suite (`pnpm test:e2e:enterprise`).
- Verify Spec §9 Gate 1 (zero-Redis boot) and Gate 4 (R2 snapshot + RLS).
- Produce checkpoint report in `docs/enterprise-m3m4-report.md`.
- Send victory report to Sentinel.
