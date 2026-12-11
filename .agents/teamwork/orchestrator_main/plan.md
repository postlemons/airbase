# Project Plan: Teable Enterprise Hybrid Fork (Run 1)

## Objectives & Scope
Build Run 1 of the private, self-hosted "enterprise hybrid" fork of the open-source Teable monorepo (`teableio/teable`).
In scope: spec sections 1, 2, 3, 4, 5.3, 8.1, 8.2, 8.3, plus record revisions and the teams hierarchy from the schema.
Out of scope: Airtable importer, workflow/automation engine, interface designer, documents wiki, AI generators, 2FA/SSO/SCIM/scoped tokens.

## Strategy & Topology
Pattern: Project Orchestrator
- Phase 0: Survey & Spec Extraction
  - Dispatch Spec Miner / Explorer to extract verbatim master spec from transcript log to `docs/enterprise-hybrid-spec.md` and survey codebase architecture.
- Milestone 0: Workspace & Fork Setup
  - Clone Teable repository into working directory root, create branch `enterprise-hybrid`, clone reference repos into `.reference-repos/`, create custom directories `apps/nestjs-backend/src/features/custom-enterprise/` and `apps/nextjs-app/src/features/custom-enterprise/`.
- Milestone 1: Infrastructure
  - Supabase Postgres connection, Cloudflare R2 storage settings, optional Redis with memory fallback (`BACKEND_CACHE_PROVIDER=memory`), documented `.env.example`.
- Milestone 2: Enterprise Schema & Quota Unlock
  - Idempotent startup migration for enterprise tables/views/indices, `useBillingLevel` override for Enterprise tier, form view enhancements (`prefill_*`, `hide_*`, redirectUrl).
- Milestone 3: Specialized Field Types
  - Duration, progress, QR code, barcode, email/url/phone validation & formatting in expanded/form/grid views.
- Milestone 4: Security & Governance
  - Teams hierarchy & inheritance (`v_effective_user_teams`), RLS ($CURRENT_USER_ID / $CURRENT_USER_EMAIL, table deny, field hiding), record revision history & revert, R2 base snapshots & restore, authenticated admin endpoints.
- Milestone 5: E2E Automated Test Suite & Spec Verification Gates
  - Test suites for form view, field validation, RLS & team inheritance, revisions & restore, snapshot round-trip. Spec Gate 1 and Gate 4 passes.
- Phase Final: Comprehensive Report
  - Verification of all acceptance criteria, compilation of `docs/enterprise-run1-report.md`.
