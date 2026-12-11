# Handoff Report: Workspace & Fork Setup Exploration

**Agent:** `explorer_survey_2` (Workspace & Fork Setup Explorer)  
**Date:** 2026-10-17  
**Working Directory:** `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_2`  
**Target Milestone:** Phase 0 / Milestone 0 (Workspace & Fork Setup)  
**Handoff Type:** Hard (Task complete)

---

### 1. Observation

1. **Current Directory State (`/home/postlemons/Documents/GitHub/airbase`):**
   - File listing:
     ```
     /home/postlemons/Documents/GitHub/airbase/
     ├── .agents/
     │   ├── skills/
     │   └── teamwork/
     │       ├── ORIGINAL_REQUEST.md
     │       ├── orchestrator_main/
     │       ├── spec_miner_survey_1/
     │       ├── explorer_survey_2/
     │       └── ...
     └── docs/
         └── enterprise-hybrid-spec.md
     ```
   - Running `git status` returned:
     `fatal: not a git repository (or any of the parent directories): .git`
   - `docs/enterprise-hybrid-spec.md` is 1,536 lines long (authoritative verbatim master specification).

2. **Git Clone Behavior into Non-Empty Directory:**
   - Standard `git clone https://github.com/teableio/teable.git .` fails with:
     `fatal: destination path '.' already exists and is not an empty directory.`
   - In-place initialization test (`/tmp/test-nonempty-clone-2`):
     ```bash
     git init
     git remote add origin https://github.com/teableio/teable.git
     git fetch --depth 1 origin develop
     git checkout -b enterprise-hybrid origin/develop
     ```
     Executed successfully with exit code 0. Result: `branch 'enterprise-hybrid' set up to track 'origin/develop'`, working tree clean with `.agents/` and `docs/` preserved intact as untracked files.

3. **Remote Head & Branches:**
   - `git ls-remote --symref https://github.com/teableio/teable.git HEAD` returned:
     `ref: refs/heads/develop  HEAD`
     `b91d88eeb0e923263db24b7f8d29ddb4f50a544e  HEAD`
   - `refs/heads/main` points to `9b9a2cf41b7e` (release v1.1.0-beta from earlier development).
   - Latest release tags (e.g. `release.2026-10-16T07-06-34Z.3445`, `v1.10.0`) are on the `develop` lineage.

4. **Reference Donor Repositories Inspection:**
   - Cloning `https://github.com/nocodb/nocodb.git`, `https://github.com/baserow/baserow.git`, and `https://github.com/activepieces/activepieces.git` with `--depth 1`:
     - `nocodb`: 219 MB
     - `baserow`: 445 MB
     - `activepieces`: 359 MB
     - Total: ~1.02 GB
   - **Path Discrepancies:**
     - NocoDB: Spec cites `.reference-repos/nocodb/packages/nocodb/src/services/import/AirtableImportService.ts`. Verified actual location: `packages/nocodb/src/modules/jobs/jobs/at-import/at-import.processor.ts`. `UITypes.ts` is at `packages/nocodb-sdk/src/lib/UITypes.ts`.
     - Activepieces: Spec cites `packages/engine/src/lib/handler/` and `packages/shared/src/lib/flows/`. Verified actual locations: `packages/server/engine/src/lib/handler/` (contains `branch-execution.ts`, `loop-execution.ts`, etc.) and `packages/core/execution/src/lib/flows/`.
     - Baserow: Spec cites `backend/src/baserow/contrib/builder/`. Verified present.

5. **Package Management & Toolchain:**
   - Root `package.json` specifies `"packageManager": "pnpm@12.11.2"` and `"engines": { "node": ">=22.0.0", "pnpm": ">=12" }`. `pnpm-workspace.yaml` specifies `engineStrict: true`.
   - Host default `/usr/bin/pnpm` is `11.26.0`. Running commands with it yields `[ERR_PNPM_UNSUPPORTED_ENGINE]`.
   - Installed `pnpm@12.11.2` into `/home/postlemons/.local/bin/pnpm`.
   - Default pnpm store path: `/home/postlemons/.local/share/pnpm/store/v11` on the 468GB NVMe drive (41GB available).

6. **Monorepo Package Names:**
   - Running `pnpm -r ls --depth -1` reveals 55 packages.
   - `apps/nestjs-backend/package.json`: `"name": "@teable/backend"` (NOT `@teable/nestjs-backend`).
   - `apps/nextjs-app/package.json`: `"name": "@teable/app"` (NOT `@teable/nextjs-app`).
   - `pnpm --filter @teable/nestjs-backend` fails with "No projects matched the filters". Use `--filter @teable/backend` or `--filter ./apps/nestjs-backend`.

7. **Database & Prisma Architecture:**
   - `@teable/db-main-prisma` (`packages/db-main-prisma`):
     - Main schema: `prisma/postgres/schema.prisma` (generated from `prisma/template.prisma`).
     - Script: `scripts/prisma-generate-ci.mjs` generates Prisma clients offline with a placeholder fallback URL (`postgresql://prisma-generate@127.0.0.1:5432/prisma-generate?schema=public`).
   - `@teable/db-data-prisma` (`packages/db-data-prisma`):
     - Data schema: `prisma/schema.prisma`.

8. **Zero-Redis Validation Conflict:**
   - `apps/nestjs-backend/src/configs/env.validation.schema.ts` (lines 88-91):
     `BACKEND_CACHE_REDIS_URI` is unconditionally `.required()`.
   - In zero-Redis mode (`BACKEND_CACHE_PROVIDER=memory`), this causes NestJS startup validation to reject the environment.

---

### 2. Logic Chain

1. **Step 1: Workspace Preservation:**
   - *Observation:* `/home/postlemons/Documents/GitHub/airbase` contains `.agents/` and `docs/enterprise-hybrid-spec.md` with no `.git`.
   - *Reasoning:* A plain `git clone` into `.` fails. `git init` followed by `git remote add` and `git fetch origin develop` downloads git history into `.git` without modifying the working tree. `git checkout -b enterprise-hybrid origin/develop` populates the tracked files of Teable while leaving untracked files (`.agents/` and `docs/`) untouched.
   - *Conclusion:* In-place `git init` + `git fetch` is the exact, zero-risk method to clone Teable into `airbase`.

2. **Step 2: Correct Base Branch:**
   - *Observation:* `git ls-remote --symref` shows `HEAD` points to `refs/heads/develop`. `main` is an obsolete release tag (`v1.1.0-beta`).
   - *Reasoning:* Branching off `main` would miss critical bug fixes, monorepo modernizations, and recent releases (v1.10.0).
   - *Conclusion:* The `enterprise-hybrid` branch MUST branch from `origin/develop`.

3. **Step 3: Reference Repositories & Path Alignments:**
   - *Observation:* Shallow clones take ~1.02 GB total. Spec paths for NocoDB Airtable import and Activepieces workflow engine do not exist at the historical paths cited in the spec.
   - *Reasoning:* Both donor projects refactored their folder structures (NocoDB moved import jobs into `modules/jobs/jobs/at-import/`; Activepieces moved to `packages/server/engine/` and `packages/core/execution/`).
   - *Conclusion:* Code inspection for porting features must use the verified paths documented in Section 4 of `analysis.md`.

4. **Step 4: Package Manager and Toolchain Alignment:**
   - *Observation:* Root `package.json` requires pnpm >= 12 with `engineStrict: true`. System pnpm is 11.26.0.
   - *Reasoning:* Monorepo scripts and dependency resolution fail under pnpm 11.
   - *Conclusion:* All subsequent commands and agents must execute with `PATH="$HOME/.local/bin:$PATH"` where `pnpm@12.11.2` is installed.

5. **Step 5: Package Name Discrepancies:**
   - *Observation:* In `apps/nestjs-backend/package.json`, `name` is `@teable/backend`. In `apps/nextjs-app/package.json`, `name` is `@teable/app`.
   - *Reasoning:* Using the spec's `--filter @teable/nestjs-backend` string will error out in pnpm CLI.
   - *Conclusion:* Commands must target `--filter @teable/backend` (or `./apps/nestjs-backend`) and `--filter @teable/app` (or `./apps/nextjs-app`).

6. **Step 6: Zero-Redis Bootstrap Readiness:**
   - *Observation:* `env.validation.schema.ts` requires `BACKEND_CACHE_REDIS_URI`.
   - *Reasoning:* Requirement R2 demands zero-Redis boot. With `BACKEND_CACHE_PROVIDER=memory`, the server fails validation before connecting to the DB.
   - *Conclusion:* The schema in `apps/nestjs-backend/src/configs/env.validation.schema.ts` must make `BACKEND_CACHE_REDIS_URI` optional when `BACKEND_CACHE_PROVIDER=memory`.

---

### 3. Caveats

1. **Host PATH Configuration:**
   - `/usr/bin/pnpm` remains at 11.26.0 for system-wide users who don't have `$HOME/.local/bin` prepended. All agents running bash commands must prepend `PATH="$HOME/.local/bin:$PATH"`.
2. **Git LFS / Large Assets:**
   - Teable does not require Git LFS for core code, but reference donor repos contain full histories if cloned without `--depth 1`. Shallow clones (`--depth 1`) are mandatory to keep disk usage within the ~1GB footprint.
3. **Upstream Schema Migration Shadow Database:**
   - Upstream Teable uses a shadow database in development migrations (`schema=shadow`). In Supabase, connection poolers (port 6543) do not support shadow databases or prepared statement caches. Direct connections (port 5432) or `statement_cache_size=0` should be used with Supabase pooler per spec §1.1.

---

### 4. Conclusion

The repository survey is 100% complete. All prerequisite questions for Milestone 0 and subsequent milestones have been answered with empirical verification:
- Safe clone command sequence identified and tested.
- Target branch identified (`origin/develop`).
- Reference repos tested and verified (~1.02GB footprint).
- Donor path corrections cataloged.
- Toolchain upgraded to pnpm 12.11.2 and tested.
- Monorepo package naming discrepancies documented.
- Upstream Zero-Redis validation issue uncovered and resolution specified.

The project is ready to proceed with Milestone 0 execution.

---

### 5. Verification Method

To independently verify these conclusions:

1. **Verify pnpm 12:**
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm -v
   # Output must be 12.11.2
   ```

2. **Verify Teable Remote Default Branch:**
   ```bash
   git ls-remote --symref https://github.com/teableio/teable.git HEAD
   # Output must show `ref: refs/heads/develop HEAD`
   ```

3. **Verify Non-Empty Directory Clone Procedure:**
   ```bash
   cd /home/postlemons/Documents/GitHub/airbase
   git init
   git remote add origin https://github.com/teableio/teable.git
   git fetch origin develop
   git checkout -b enterprise-hybrid origin/develop
   git status
   # Output will show branch enterprise-hybrid with .agents/ and docs/ intact as untracked files
   ```

4. **Verify Reference Repositories:**
   ```bash
   mkdir -p .reference-repos
   git clone --depth 1 https://github.com/nocodb/nocodb.git .reference-repos/nocodb
   git clone --depth 1 https://github.com/baserow/baserow.git .reference-repos/baserow
   git clone --depth 1 https://github.com/activepieces/activepieces.git .reference-repos/activepieces
   # Verify corrected paths
   test -f .reference-repos/nocodb/packages/nocodb/src/modules/jobs/jobs/at-import/at-import.processor.ts
   test -d .reference-repos/activepieces/packages/server/engine/src/lib/handler
   test -d .reference-repos/baserow/backend/src/baserow/contrib/builder
   ```

5. **Verify Monorepo Package Filters:**
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend list
   PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app list
   ```
