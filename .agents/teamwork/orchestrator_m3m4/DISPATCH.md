# Dispatch Log

## 2026-10-19T20:09:09Z
You are the Project Orchestrator for the continuation of the private, self-hosted "Enterprise Hybrid" fork of Teable.

Your Working Directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_m3m4/
Project Root: /home/postlemons/Documents/GitHub/airbase
User Intent & Specification: Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md (specifically the section `## 2026-10-19T20:06:54Z`).

Task Overview:
Implement Milestone 3 (Specialized Field Types) and Milestone 4 (Security & Governance) on top of the existing M0-M2 codebase. Production-intended code for the owner's deployment.

Prior Work (M0-M2 is COMPLETE and passing — do NOT redo or break):
- Milestone 0: Workspace on branch `enterprise-hybrid`, reference repos in `.reference-repos/`, pnpm at `$HOME/.local/bin/pnpm`.
- Milestone 1: Zero-Redis dual-mode infrastructure (`BACKEND_CACHE_PROVIDER=memory` with 0 Redis connections, `BullRedisMock`).
- Milestone 2: Enterprise schema (17+ tables including `custom_field_enhancements`, `custom_teams`, `custom_team_members`, `v_effective_user_teams` CTE view, `custom_access_policies`, `custom_record_revisions`, `custom_base_snapshots`) applied idempotently on bootstrap. Form prefill/hide/redirect. 60 contract E2E tests passing.

Key Requirements:
1. Milestone 3 — Specialized Field Types:
   - Backend validation service in `apps/nestjs-backend/src/features/custom-enterprise/services/` wired as an interceptor/guard checking `custom_field_enhancements.subtype` before allowing writes:
     - email (RFC 5322), url (http/https), phone (7-15 digits E.164-ish) rejecting invalid values with 400.
     - duration (stored as integer seconds, formatted HH:MM:SS in responses).
     - progress (clamped to [0, 100]).
   - Frontend renderers in `apps/nextjs-app/src/features/custom-enterprise/fields/`: DurationRenderer, ProgressRenderer, QRCodeRenderer (qrcode.react), BarcodeRenderer (react-barcode), EmailRenderer, UrlRenderer, PhoneRenderer. Ensure frontend dependencies installed.
2. Milestone 4 — Security & Governance:
   - Teams hierarchy: `TeamsService`, membership CRUD, downward inheritance via `v_effective_user_teams`.
   - Row-Level Security (RLS): interceptor/guard at universal choke point (`RecordPermissionService` / data access paths). Table deny (403), field hiding (stripped from response), row filter with `$CURRENT_USER_ID` and `$CURRENT_USER_EMAIL` substitution.
   - Record revisions: `RecordRevisionService` logging CREATE/UPDATE/DELETE to `custom_record_revisions`, listing revisions, reverting.
   - Cloudflare R2 Base Snapshots: `BaseSnapshotService` using `@aws-sdk/client-s3` and `zlib` for export (`.json.gz`), restore (preserving links/attachments), and listing.
   - Admin REST endpoints in `apps/nestjs-backend/src/features/custom-enterprise/controllers/` for teams, policies, revisions, snapshots with auth & class-validator DTOs.
3. Tests & Report:
   - Add contract/integration tests to the enterprise E2E suite (`pnpm test:e2e:enterprise`).
   - Verify Spec §9 Gate 1 and Gate 4.
   - Generate checkpoint report in `docs/enterprise-m3m4-report.md`.

Technical Rules:
- Toolchain: Always use `PATH="$HOME/.local/bin:$PATH" pnpm ...`
- Backend build: `PATH="$HOME/.local/bin:$PATH" NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build`
- All custom backend code in `apps/nestjs-backend/src/features/custom-enterprise/`.
- All custom frontend code in `apps/nextjs-app/src/features/custom-enterprise/`.
- Follow NestJS best practices: read `/home/postlemons/Documents/GitHub/airbase/.agents/skills/nestjs-best-practices/SKILL.md`.
- Maintain plan.md and progress.md in your working directory.
- When all acceptance criteria are met, send a completion message to the Sentinel for victory audit.
