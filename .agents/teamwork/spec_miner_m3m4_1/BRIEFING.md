# BRIEFING — 2026-10-19T23:19:25Z

## Mission
Extract exhaustive, unambiguous specifications for Milestone 3 (Specialized Field Types) and Milestone 4 (Security & Governance) for the Enterprise Hybrid Teable fork.

## 🔒 My Identity
- Archetype: teamwork_preview_spec_miner
- Roles: Specification Miner
- Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/spec_miner_m3m4_1/
- Original parent: 5af6c9b3-1d60-4ca5-87e7-112285a78c72
- Milestone: Milestone 3 & Milestone 4

## 🔒 Key Constraints
- Strict code isolation: all custom backend code in apps/nestjs-backend/src/features/custom-enterprise/, frontend in apps/nextjs-app/src/features/custom-enterprise/
- Zero-Redis mode compatibility
- Supabase PostgreSQL persistence (PRISMA_DATABASE_URL)
- Cloudflare R2 object storage (BACKEND_STORAGE_S3_*)
- Production-intended code quality, adhere to NestJS best practices

## Current Parent
- Conversation ID: 5af6c9b3-1d60-4ca5-87e7-112285a78c72
- Updated: 2026-10-19T23:19:25Z

## Loaded Skills
- Source: /home/postlemons/Documents/GitHub/airbase/.agents/skills/nestjs-best-practices/SKILL.md
  - Core methodology: 40 rules across 10 categories prioritizing architecture, constructor injection, class-validator DTOs, guards, exception filters.

## Task Summary
- **What to mine**: Exhaustive technical specifications for M3 (Specialized Field Types: duration, progress, qrcode, barcode, email, url, phone, validation rules, formatting, storage in custom_field_enhancements) and M4 (Security & Governance: teams hierarchy & v_effective_user_teams CTE, custom_access_policies table deny/field hiding/row-level filtering with macro substitution, custom_record_revisions CRUD & revert, custom_base_snapshots R2 export/restore/list, Admin REST API endpoints with auth & class-validator DTOs).
- **Status**: Completed. Handoff report written to handoff.md.

## Key Decisions Made
- Checked existing codebase, prior tests in test/custom-enterprise/, and reference repos.
- Validated all 8 test suites (75/75 tests passing) with pnpm test:e2e:enterprise.
- Identified universal RLS choke point in RecordPermissionService.wrapView and RbacRlsInterceptor.
- Outlined precise DTO requirements, regexes, formatters, and admin REST API endpoints.

## Artifact Index
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/spec_miner_m3m4_1/DISPATCH.md — Initial dispatch instructions
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/spec_miner_m3m4_1/progress.md — Liveness & progress tracking
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/spec_miner_m3m4_1/handoff.md — Final structured report
