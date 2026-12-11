## 2026-10-21T18:00:42Z

You are the M3 Final Verification Worker.
Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/worker_m3/

MANDATORY: Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md before starting work, focusing on lines 210-252 ("Teamwork Project Prompt — TDD Bug Hunt, Stabilization & Deployment").
Also read:
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_stabilization/PROJECT.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_stabilization/handoff.md

Objective (Milestone M3: Automated Verification & Production Deployment):
Execute the complete verification workflow against all acceptance criteria:
1. Enterprise E2E Tests:
   `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend test:e2e:enterprise`
   Verify 100% pass rate.
2. Frontend Unit Tests:
   `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app test-unit`
   Verify 100% pass rate.
3. Frontend TypeScript Typecheck:
   `PATH="$HOME/.local/bin:$PATH" NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @teable/app typecheck`
   Verify 0 errors.
4. Backend Production Build:
   `PATH="$HOME/.local/bin:$PATH" NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build`
   Confirm clean compile and presence of `apps/nestjs-backend/dist/index.js`.
5. Frontend Production Fast Build:
   `PATH="$HOME/.local/bin:$PATH" NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @teable/app build-fast`
   Confirm clean Turbopack build.
6. Clear Port 3000 & Boot Production Server:
   `fuser -k 3000/tcp || true`
   Start production server:
   `NODE_ENV=production PORT=3000 BACKEND_CACHE_PROVIDER=memory node apps/nestjs-backend/dist/index.js`
   (Start as background process or with run_command WaitMsBeforeAsync).
7. Probe Live HTTP Health & Status Endpoints:
   Wait for server readiness, then probe:
   - `curl -i -s http://localhost:3000/api/health` (verify HTTP 200 with status ok)
   - `curl -i -s http://localhost:3000/api/enterprise/status` (verify HTTP 200 with enterprise-hybrid & zeroRedis: true)
   - `curl -i -s http://localhost:3000/health` (verify HTTP 200)

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All test runs and server boots must be genuine. DO NOT fake curl responses or fabricate test outputs. A teamwork_preview_auditor will independently verify your work.

Constraints:
- Record verbatim terminal commands, exit codes, and output snippets in `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/worker_m3/handoff.md`.
- When finished, send a message to orchestrator with your summary and handoff path.
