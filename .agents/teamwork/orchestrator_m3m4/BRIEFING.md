# BRIEFING — 2026-10-19T20:23:00Z

## Mission
Orchestrate Milestone 3 (Specialized Field Types) and Milestone 4 (Security & Governance) for the Enterprise Hybrid fork of Teable.

## 🔒 My Identity
- Archetype: orchestrator
- Roles: orchestrator, user_liaison, human_reporter, successor
- Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_m3m4/
- Original parent: parent (Sentinel)
- Original parent conversation ID: c8f58c8f-4750-4378-a0cc-8ad352528a93

## 🔒 My Workflow
- **Pattern**: Project Pattern (Orchestrator → Survey → Decompose & Delegate / Iteration Loop)
- **Scope document**: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_m3m4/PROJECT.md
1. **Survey**: Spawn 3 Explorers (including spec miner) to map M3 & M4 codebase interfaces, existing schemas, reference patterns, and test harnesses. (COMPLETED)
2. **Decompose & Delegate**:
   - Milestone 3: Specialized Field Types (Backend validation service, interceptor/guard, frontend renderers Duration/Progress/QRCode/Barcode/Email/Url/Phone, dependencies). (IN PROGRESS)
   - Milestone 4: Security & Governance (Teams hierarchy & v_effective_user_teams, RLS table deny/field hiding/row filters at RecordPermissionService, Revisions logging & revert, Base Snapshots export & restore to Cloudflare R2, Admin REST APIs). (PLANNED)
   - Final Milestone: E2E Verification & Report (pnpm test:e2e:enterprise, Spec §9 Gate 1 & Gate 4, docs/enterprise-m3m4-report.md). (PLANNED)
3. **Iteration Loop (per milestone)**:
   - Spawn Worker (1)
   - Spawn Reviewers (2)
   - Spawn Challengers (2)
   - Spawn Forensic Auditor (1)
   - Gate check in GATE_STATUS.md
4. **On failure**: Retry → Replace → Skip (except Auditor) → Redistribute → Redesign
5. **Succession**: At 16 spawns, soft handoff, spawn successor

- **Work items**:
  1. Survey phase (Map M3/M4 codebase & requirements) [done]
  2. Milestone 3: Specialized Field Types [in-progress]
  3. Milestone 4: Security & Governance [pending]
  4. Final E2E Suite, Gates & Report [pending]
- **Current phase**: 1 (Milestone 3 Execution)
- **Current focus**: worker_m3_1 implementation

## 🔒 Key Constraints
- NEVER write, modify, or create source code files directly.
- NEVER run build/test commands yourself — require workers to do so.
- NEVER investigate or explore the problem at the code level — dispatch Explorers.
- Use file-editing tools ONLY for metadata/state files (.md) in .agents/teamwork/orchestrator_m3m4/.
- Audit is a binary veto: INTEGRITY VIOLATION means failure, no exceptions.
- Zero-Redis mode must be preserved (`BACKEND_CACHE_PROVIDER=memory`).
- All custom backend code in `apps/nestjs-backend/src/features/custom-enterprise/`.
- All custom frontend code in `apps/nextjs-app/src/features/custom-enterprise/`.
- Toolchain: Always `PATH="$HOME/.local/bin:$PATH" pnpm ...`.
- Backend build: `PATH="$HOME/.local/bin:$PATH" NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build`.

## Current Parent
- Conversation ID: c8f58c8f-4750-4378-a0cc-8ad352528a93
- Updated: not yet

## Key Decisions Made
- Survey phase successfully merged into `PROJECT.md` with 24 feature inventory items, full interface contracts, and clear code boundaries.
- Milestone 3 Worker (`worker_m3_1`) dispatched with exclusive write ownership of M3 backend & frontend files.

## Team Roster
| Agent | Type | Work Item | Status | Conv ID |
|-------|------|-----------|--------|---------|
| spec_miner_m3m4_1 | teamwork_preview_spec_miner | Survey M3/M4 specs from spec doc & NocoDB | completed | 36765734-3641-4ab5-8228-57cdc8f66673 |
| explorer_m3m4_backend | teamwork_preview_explorer | Survey backend hook-ins & RLS/revisions/snapshots | completed | 021ea6f8-84a8-4d6e-ac54-3876c0071022 |
| explorer_m3m4_frontend_tests | teamwork_preview_explorer | Survey frontend renderers & E2E test suite | completed | 77a73a77-2ba5-4c2c-9ab0-009803fe6aac |
| worker_m3_1 | teamwork_preview_worker | Milestone 3 Implementation | in-progress | 9226ac52-92d9-4c6f-944a-a6b8b1cadd64 |

## Succession Status
- Succession required: no
- Spawn count: 4 / 16
- Pending subagents: 9226ac52-92d9-4c6f-944a-a6b8b1cadd64
- Predecessor: none
- Successor: not yet spawned

## Active Timers
- Heartbeat cron: 5af6c9b3-1d60-4ca5-87e7-112285a78c72/task-22
- Safety timer: none (handled by heartbeat cron)

## Artifact Index
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md — Original User Request
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_m3m4/DISPATCH.md — Incoming Dispatch
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_m3m4/PROJECT.md — Global Architecture & Feature Inventory
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_m3m4/BRIEFING.md — Persistent memory
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_m3m4/plan.md — Orchestration Plan
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_m3m4/progress.md — Liveness & Progress
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/spec_miner_m3m4_1/handoff.md — Spec miner report
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m3m4_backend/handoff.md — Backend explorer report
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m3m4_frontend_tests/handoff.md — Frontend/test explorer report
