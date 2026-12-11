# Teable Monorepo Architecture & Path Map

Always reference these relative paths when reading, searching, or modifying files:

## Frontend (`apps/nextjs-app`)
- **App Hooks (Billing, Auth, Space):** `apps/nextjs-app/src/features/app/hooks/`
  - Billing level hook: `apps/nextjs-app/src/features/app/hooks/useBillingLevel.ts`
- **Views (Grid, Kanban, Form, Calendar):** `apps/nextjs-app/src/features/app/blocks/view/`
- **Custom Enterprise UI:** `apps/nextjs-app/src/features/custom-enterprise/`
  - Interfaces: `apps/nextjs-app/src/features/custom-enterprise/interfaces/`
  - Field Renderers: `apps/nextjs-app/src/features/custom-enterprise/fields/`

## Backend (`apps/nestjs-backend`)
- **Main App Module & Configs:** `apps/nestjs-backend/src/`
- **Custom Enterprise Modules:** `apps/nestjs-backend/src/features/custom-enterprise/`
  - Database & Migrations: `apps/nestjs-backend/src/features/custom-enterprise/database/`
  - Services (Airtable Migrator, Workflows, Snapshots): `apps/nestjs-backend/src/features/custom-enterprise/services/`
  - Interceptors & Guards (RBAC, RLS): `apps/nestjs-backend/src/features/custom-enterprise/interceptors/`
  - Event Listeners: `apps/nestjs-backend/src/features/custom-enterprise/listeners/`

## Shared Packages
- **Core Models & Schemas:** `packages/core/src/`
- **Database Prisma Models:** `packages/db-main-prisma/`
- **SDK Components:** `packages/sdk/src/`

## Operational Rules
- Never attempt to read files directly from the root unless it is a top-level config (`package.json`, `.env`, `turbo.json`).
- Always resolve relative paths using the map above before calling file tools.