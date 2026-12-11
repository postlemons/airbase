# Teable Enterprise Hybrid Workspace & Fork Setup Analysis

**Author:** `explorer_survey_2` (Workspace & Fork Setup Explorer)  
**Date:** 2026-10-17  
**Scope:** Investigation of repository initialization, branch setup, reference donor repositories, and Teable monorepo architecture.

---

## 1. Executive Summary

This report delivers a complete technical roadmap for Milestone 0 (Workspace & Fork Setup) of the Teable Enterprise Hybrid project. 

Key findings:
1. **Preservation of Existing State:** `/home/postlemons/Documents/GitHub/airbase` is currently an uninitialized directory containing only `.agents/` and `docs/enterprise-hybrid-spec.md`. Direct `git clone` fails because the target directory is not empty. We proved empirically that a sequence of `git init` + `git remote add` + `git fetch origin develop` + `git checkout -b enterprise-hybrid origin/develop` cleanly initializes the repository and checks out all Teable source files while preserving `.agents/` and `docs/` completely intact.
2. **Branch Origin:** The active default branch on `teableio/teable` is `develop` (commit `b91d88eeb0e9`, containing v1.10.0 and subsequent dependencies updates). The `main` branch is an old release pointer (v1.1.0-beta). `enterprise-hybrid` MUST branch from `origin/develop`.
3. **Reference Donor Repositories:** All three donor repositories (`nocodb/nocodb`, `baserow/baserow`, `activepieces/activepieces`) clone cleanly using `--depth 1` into `.reference-repos/` with a total disk footprint of ~1.02GB. Crucially, path inspection revealed discrepancies in the spec:
   - NocoDB's Airtable importer is at `packages/nocodb/src/modules/jobs/jobs/at-import/at-import.processor.ts` (not `packages/nocodb/src/services/import/AirtableImportService.ts`).
   - Activepieces' workflow engine is at `packages/server/engine/src/lib/handler/` and `packages/core/execution/src/lib/flows/` (not `packages/engine/src/lib/handler/` or `packages/shared/src/lib/flows/`).
4. **Monorepo Package Naming Discrepancies:**
   - Backend package name is `@teable/backend` in `apps/nestjs-backend/package.json` (NOT `@teable/nestjs-backend`).
   - Frontend package name is `@teable/app` in `apps/nextjs-app/package.json` (NOT `@teable/nextjs-app`).
   - Running `pnpm --filter @teable/nestjs-backend` will fail with "No projects matched the filters". Commands must use `--filter @teable/backend` or path filter `--filter ./apps/nestjs-backend`.
5. **Toolchain Requirement (pnpm 12):**
   - Teable root `package.json` specifies `"packageManager": "pnpm@12.11.2"` and `"engines": { "pnpm": ">=12" }` with `engineStrict: true` in `pnpm-workspace.yaml`.
   - The host system `/usr/bin/pnpm` is `11.26.0`, which causes an immediate `ERR_PNPM_UNSUPPORTED_ENGINE` failure.
   - We installed `pnpm@12.11.2` in `~/.local/bin/pnpm`. Agents and developers must ensure `PATH="$HOME/.local/bin:$PATH"` is prepended before invoking `pnpm`.
6. **Zero-Redis Validation Conflict in Upstream Teable:**
   - Upstream Teable recently added BullMQ outbox triggers and marked `BACKEND_CACHE_REDIS_URI` as Joi `.required()` in `apps/nestjs-backend/src/configs/env.validation.schema.ts` (lines 88-91).
   - In zero-Redis mode (`BACKEND_CACHE_PROVIDER=memory`), this validation fails at startup unless `BACKEND_CACHE_REDIS_URI` is relaxed or conditional.

---

## 2. Current State of `/home/postlemons/Documents/GitHub/airbase`

### 2.1 File System Inspection
Directory listing of the workspace root reveals:
```
/home/postlemons/Documents/GitHub/airbase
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

- **Git Status:** Executing `git status` returns:
  `fatal: not a git repository (or any of the parent directories): .git`
- **Protection Requirement:** `.agents/` contains all team coordination metadata and skills, and `docs/enterprise-hybrid-spec.md` contains the 1,536-line verbatim master specification. Neither must be overwritten, wiped, or corrupted during repository setup.

---

## 3. Clone & Branch Strategy for `teableio/teable`

### 3.1 Non-Empty Target Directory Challenge
Running standard `git clone https://github.com/teableio/teable.git .` in `/home/postlemons/Documents/GitHub/airbase` fails immediately:
```
fatal: destination path '.' already exists and is not an empty directory.
```

### 3.2 Evaluated Strategies

#### Strategy A: In-Place `git init` + `git fetch` + `git checkout -b` (Recommended)
```bash
cd /home/postlemons/Documents/GitHub/airbase
git init
git remote add origin https://github.com/teableio/teable.git
git fetch origin develop
git checkout -b enterprise-hybrid origin/develop
```
**Empirical Verification in `/tmp/test-nonempty-clone-2`:**
- Fetched all remote objects cleanly.
- Checked out working tree onto branch `enterprise-hybrid` tracking `origin/develop`.
- Resulting `git status`:
  ```
  On branch enterprise-hybrid
  Your branch is up to date with 'origin/develop'.

  Untracked files:
    (use "git add <file>..." to include in what will be committed)
          .agents/
          docs/
  ```
- Result: **100% preservation of `.agents/` and `docs/enterprise-hybrid-spec.md`**.

#### Strategy B: Clone to Temporary Directory and Move
```bash
git clone https://github.com/teableio/teable.git /tmp/teable-clone
mv /tmp/teable-clone/.git /home/postlemons/Documents/GitHub/airbase/.git
cd /home/postlemons/Documents/GitHub/airbase
git checkout -b enterprise-hybrid
git checkout .
```
- Drawback: Requires double disk space in `/tmp` and file move across directories. Strategy A is cleaner, faster, and standard git practice.

### 3.3 Default Branch Identification
Querying the remote repository symref:
```bash
git ls-remote --symref https://github.com/teableio/teable.git HEAD
# Output:
# ref: refs/heads/develop  HEAD
# b91d88eeb0e923263db24b7f8d29ddb4f50a544e  HEAD
```
The active development branch is `develop`. The `main` branch is frozen at legacy commit `9b9a2cf` (v1.1.0-beta). Therefore, the new branch `enterprise-hybrid` must branch directly off `origin/develop`.

---

## 4. Reference Donor Repositories Setup (`.reference-repos/`)

### 4.1 Git-Ignore Requirements
Teable's default `.gitignore` does NOT ignore `.reference-repos/`, `.agents/`, or `.env`.
To ensure none of these leak into git commits, the following lines must be added to `.gitignore`:
```gitignore
# Custom Enterprise Fork Ignores
.reference-repos/
.agents/
.env
```

### 4.2 Shallow Clone Commands & Benchmarks
The donor repositories should be cloned into `.reference-repos/` using shallow clones (`--depth 1`):

```bash
mkdir -p .reference-repos
git clone --depth 1 https://github.com/nocodb/nocodb.git .reference-repos/nocodb
git clone --depth 1 https://github.com/baserow/baserow.git .reference-repos/baserow
git clone --depth 1 https://github.com/activepieces/activepieces.git .reference-repos/activepieces
```

**Measured Footprint:**
| Repository | Remote URL | Shallow Clone Size | Verification Status |
| :--- | :--- | :--- | :--- |
| **NocoDB** | `https://github.com/nocodb/nocodb.git` | ~219 MB | Verified (`HEAD: 10f21566`) |
| **Baserow** | `https://github.com/baserow/baserow.git` | ~445 MB | Verified (`HEAD: 0d332bec`) |
| **Activepieces** | `https://github.com/activepieces/activepieces.git` | ~359 MB | Verified (`HEAD: 860ce5b8`) |
| **Total** | | **~1.02 GB** | Verified |

### 4.3 Crucial Donor Code Path Corrections
The master spec referenced several donor paths that changed in recent upstream versions of those repositories. Implementers must use the verified actual paths below:

1. **NocoDB Airtable Importer:**
   - *Spec cited path:* `.reference-repos/nocodb/packages/nocodb/src/services/import/AirtableImportService.ts` (Does NOT exist).
   - *Verified actual path:* `.reference-repos/nocodb/packages/nocodb/src/modules/jobs/jobs/at-import/at-import.processor.ts`.
   - *Supporting SDK types:* `.reference-repos/nocodb/packages/nocodb-sdk/src/lib/data-import.ts` (defines `AirtableImportReport`, `AirtableImportIssueKind`).
   - *UI types:* `.reference-repos/nocodb/packages/nocodb-sdk/src/lib/UITypes.ts` (verified present).

2. **Activepieces Workflow Engine:**
   - *Spec cited path:* `.reference-repos/activepieces/packages/engine/src/lib/handler/` (Does NOT exist).
   - *Verified actual path:* `.reference-repos/activepieces/packages/server/engine/src/lib/handler/` (contains `branch-execution.ts`, `loop-execution.ts`, `code-execution.ts`, `piece-execution.ts`).
   - *Spec cited AST types:* `.reference-repos/activepieces/packages/shared/src/lib/flows/` (Does NOT exist).
   - *Verified actual AST types:* `.reference-repos/activepieces/packages/core/execution/src/lib/flows/` (or `packages/server/api/src/app/flows/`).

3. **Baserow Interface Designer:**
   - *Spec cited path:* `.reference-repos/baserow/backend/src/baserow/contrib/builder/` (Verified present: 36 subdirectories and files including `elements/`, `data_sources/`, `pages/`, `workflow_actions/`).

---

## 5. Teable Monorepo Architecture

### 5.1 Package Manager & Toolchain
- **Package Manager:** `pnpm@12.11.2`
- **Root Configuration:**
  - `packageManager: "pnpm@12.11.2"`
  - `engines: { "node": ">=22.0.0", "pnpm": ">=12", "npm": "please-use-pnpm" }`
  - `pnpm-workspace.yaml`: contains `engineStrict: true`.
- **System Version vs Required Version:**
  - The host system default is `/usr/bin/pnpm` (`11.26.0`).
  - Running any pnpm command with `11.26.0` throws:
    `[ERR_PNPM_UNSUPPORTED_ENGINE] Unsupported environment: Expected version >=12, Got 11.26.0`.
  - Resolution: `pnpm@12.11.2` has been installed to `/home/postlemons/.local/bin/pnpm`.
  - Always prepend PATH: `export PATH="$HOME/.local/bin:$PATH"`.

### 5.2 Workspace Structure & Package Naming
Running `pnpm -r ls --depth -1` reveals 55 workspace packages. The most critical packages and their exact names are:

| Directory | Package Name (`package.json`) | Purpose | Spec Naming Deviation |
| :--- | :--- | :--- | :--- |
| `apps/nestjs-backend` | **`@teable/backend`** | NestJS backend service, APIs, ShareDB | Spec called it `@teable/nestjs-backend` |
| `apps/nextjs-app` | **`@teable/app`** | Next.js frontend, UI views, SSR | Spec called it `@teable/nextjs-app` |
| `packages/core` | **`@teable/core`** | Core domain models, fields, formulas | Matched |
| `packages/sdk` | **`@teable/sdk`** | React SDK components, hooks, cell renderers | Matched |
| `packages/openapi` | **`@teable/openapi`** | REST API contracts and Zod schemas | Matched |
| `packages/db-main-prisma` | **`@teable/db-main-prisma`** | Main Prisma client & migrations (Postgres) | Matched |
| `packages/db-data-prisma` | **`@teable/db-data-prisma`** | Base dynamic data tables Prisma client | Matched |
| `packages/ui-lib` | **`@teable/ui-lib`** | Shared UI component library | Matched |
| `packages/formula` | **`@teable/formula`** | Formula parsing and evaluation | Matched |
| `packages/v2/*` | 41 `@teable/v2-*` packages | Modular v2 adapters, queries, repositories | Matched |

> **⚠️ WARNING ON PNPM FILTERS:**
> Attempting `pnpm --filter @teable/nestjs-backend add ...` will fail.
> Implementers must use:
> `pnpm --filter @teable/backend add ...` (or `pnpm --filter ./apps/nestjs-backend add ...`)
> and
> `pnpm --filter @teable/app add ...` (or `pnpm --filter ./apps/nextjs-app add ...`)

---

## 6. Database & Prisma Architecture

Teable utilizes a dual-Prisma schema architecture:

### 6.1 `@teable/db-main-prisma` (`packages/db-main-prisma`)
- **Schema Location:** `prisma/postgres/schema.prisma`
- **Template Source:** `prisma/template.prisma`
  - Rendered via: `echo '{ "PRISMA_PROVIDER": "postgres" }' | pnpm mustache - ./prisma/template.prisma > ./prisma/postgres/schema.prisma`
- **Primary Environment Variable:** `PRISMA_DATABASE_URL` (with fallback to `PRISMA_META_DATABASE_URL` or `DATABASE_URL`).
- **Generation Script:** `scripts/run-prisma-command.mjs` wraps the Prisma CLI. In CI and local builds, `scripts/prisma-generate-ci.mjs` generates the client using a fallback dummy URL without requiring an active PostgreSQL connection.

### 6.2 `@teable/db-data-prisma` (`packages/db-data-prisma`)
- **Schema Location:** `prisma/schema.prisma`
- **Purpose:** Handles the underlying dynamic data tables created for each user table.

### 6.3 Prisma Commands
| Task | Command |
| :--- | :--- |
| Generate Prisma clients | `node scripts/prisma-generate-ci.mjs ./prisma/postgres/schema.prisma` |
| Apply Postgres migrations | `pnpm --filter @teable/db-main-prisma prisma-migrate deploy --schema ./prisma/postgres/schema.prisma` |
| Seed database | `pnpm --filter @teable/db-main-prisma prisma-db-seed` |

---

## 7. Infrastructure & Zero-Redis Mode Investigation

### 7.1 Requirement R2: Zero-Redis Supabase + Cloudflare R2
The specification requires:
- `BACKEND_CACHE_PROVIDER=memory`
- Zero Redis connection attempts when Redis is absent.
- Full persistence to Supabase Postgres via `PRISMA_DATABASE_URL`.
- Object storage to Cloudflare R2 via Teable's S3 adapter (`BACKEND_STORAGE_PROVIDER=s3`).

### 7.2 Conflict Identified in Upstream Teable
In `apps/nestjs-backend/src/configs/env.validation.schema.ts` (lines 88-91):
```typescript
  // cache-redis
  BACKEND_CACHE_REDIS_URI: Joi.string()
    .pattern(/^(redis:\/\/|rediss:\/\/)/)
    .message('Cache `redis` the URI must start with the protocol `redis://` or `rediss://`')
    .required(),
```
Even if `BACKEND_CACHE_PROVIDER=memory` is configured, Joi schema validation currently rejects startup if `BACKEND_CACHE_REDIS_URI` is undefined.

**Required Fix for Milestone 1:**
Update `apps/nestjs-backend/src/configs/env.validation.schema.ts`:
```typescript
  BACKEND_CACHE_REDIS_URI: Joi.when('BACKEND_CACHE_PROVIDER', {
    is: 'redis',
    then: Joi.string()
      .pattern(/^(redis:\/\/|rediss:\/\/)/)
      .message('Cache `redis` the URI must start with the protocol `redis://` or `rediss://`')
      .required(),
    otherwise: Joi.string()
      .pattern(/^(redis:\/\/|rediss:\/\/)/)
      .optional(),
  }),
```
This ensures zero-Redis mode boots cleanly without schema validation rejection.

---

## 8. Build, Test, and Dev Commands Matrix

| Operation | Command | Notes |
| :--- | :--- | :--- |
| **Install all dependencies** | `PATH="$HOME/.local/bin:$PATH" pnpm install` | Requires pnpm 12 |
| **Generate all Prisma clients** | `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/db-main-prisma run prisma-generate-ci` | Offline generation |
| **Build all core packages** | `PATH="$HOME/.local/bin:$PATH" pnpm build:packages` | Compiles `@teable/core`, `@teable/sdk`, etc. |
| **Build backend** | `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend build` | Uses Nest CLI / Rspack |
| **Build frontend** | `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app build` | Uses Next.js build |
| **Start backend (dev)** | `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend dev` | Rspack watch mode |
| **Start frontend (dev)** | `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app dev` | Next.js dev server |
| **Run backend unit tests** | `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/backend test-unit` | Vitest silent |
| **Run frontend unit tests** | `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app test-unit` | Vitest silent |
| **Typecheck entire monorepo** | `PATH="$HOME/.local/bin:$PATH" pnpm g:typecheck` | Parallel TSC |
| **Lint entire monorepo** | `PATH="$HOME/.local/bin:$PATH" pnpm g:lint` | ESLint |

---

## 9. Next Steps for Milestone 0 Implementation

1. Execute the in-place Git repository setup in `/home/postlemons/Documents/GitHub/airbase`.
2. Update `.gitignore` with `.reference-repos/`, `.agents/`, and `.env`.
3. Create custom enterprise directories in backend and frontend:
   - `apps/nestjs-backend/src/features/custom-enterprise/{database,interceptors,guards,services,controllers,listeners}`
   - `apps/nextjs-app/src/features/custom-enterprise/{interfaces,dashboards,documents,workflows,ai-assistants,admin-security,fields}`
4. Clone the 3 reference repositories into `.reference-repos/`.
5. Prepend `PATH="$HOME/.local/bin:$PATH"` in developer/agent workflows.
