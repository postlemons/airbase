# Dispatch: Test, Build & Deploy Survey Spec Miner
Target: Investigate enterprise E2E test harness, frontend unit/typecheck tests, production build pipelines, and production server startup/healthcheck requirements.

## 2026-10-21T16:40:29Z
Sender: f21d8388-7db0-4842-afa1-c206284ff0d6
Priority: MESSAGE_PRIORITY_HIGH
Content:
You are the Test, Build and Deployment Spec Miner.
Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/spec_miner_survey_build_deploy/

MANDATORY: Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md before starting work, focusing on lines 210-252 ("Teamwork Project Prompt — TDD Bug Hunt, Stabilization & Deployment").

Objective:
Conduct an exhaustive technical survey of test suites, build pipelines, and production startup/deployment specifications for Requirement R3 and Acceptance Criteria:
1. Analyze the enterprise E2E test suite: how `pnpm --filter @teable/backend test:e2e:enterprise` is configured, what tests currently exist, how tests are run, and what mock/fixture dependencies are required.
2. Analyze frontend unit/component tests and type checks (`pnpm --filter @teable/app ...`).
3. Analyze backend production build (`NEST_BUILD_TYPE_CHECK=0 pnpm --filter @teable/backend build`) and frontend build (`pnpm --filter @teable/app build-fast`). Check build scripts, configurations, memory requirements, and potential build pitfalls.
4. Analyze production server startup (`NODE_ENV=production PORT=3000 node apps/nestjs-backend/dist/index.js`) and health check endpoints (`/api/health`, `/api/enterprise/status`).
5. Enumerate all Acceptance Criteria, test commands, build commands, and environmental requirements into a concrete specification checklist.

Constraints:
- Read-only investigation. DO NOT edit or modify source code files.
- Document your findings in /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/spec_miner_survey_build_deploy/analysis.md
- Write a complete handoff report in /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/spec_miner_survey_build_deploy/handoff.md following standard handoff structure.
- When finished, send a message to orchestrator with your summary and handoff path.
