## 2026-10-17T23:18:33Z

Your identity: explorer_survey_3 (Architecture & Integration Explorer)
Your working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_3
Project root: /home/postlemons/Documents/GitHub/airbase

MANDATORY FIRST STEP:
Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md.
Also read `/home/postlemons/Documents/GitHub/airbase/.agents/skills/nestjs-best-practices/SKILL.md`.

MISSION:
Investigate Teable's architecture and identify exact integration touchpoints for all Run 1 requirements:
1. Infrastructure:
   - How `BACKEND_CACHE_PROVIDER` is implemented in Teable backend. How Redis is configured, where Redis connection is created, and how memory fallback works (no Redis connection attempts when memory mode is selected).
   - How storage providers (local vs S3) work in Teable, and how Cloudflare R2 works with S3-compatible endpoints and credentials.
   - How database connections (`PRISMA_DATABASE_URL`) are initialized and pooled.
2. Custom Enterprise directory structure and extension points:
   - Backend: `apps/nestjs-backend/src/features/custom-enterprise/` - how to create an enterprise feature module and register it with the main NestJS AppModule cleanly without modifying core modules except the required minimal registration.
   - Frontend: `apps/nextjs-app/src/features/custom-enterprise/` - how `useBillingLevel` is implemented and how to override it cleanly.
3. Form View:
   - Where form view component is located, how form options are parsed, how `prefill_<FieldName>` and `hide_<FieldName>` can be processed from URL parameters, and how redirect on submit (`redirectUrl`) works.
4. Field Types:
   - How field types are registered in Teable (backend core / sdk / UI cell renderers / form fields). How to add Duration, Progress, QR code, Barcode, Email, URL, Phone with validation.
5. Security, Revisions, and Snapshots:
   - How records are fetched across different endpoints (table record list, single record, search, aggregation, share). Where RLS filtering can be applied globally or via interceptors/services.
   - How revisions are tracked and where create/update/delete events occur.
   - How base snapshot and restore can be implemented (exporting base tables, records, links, attachments to `.json.gz` in R2, and restoring them).
6. Write your findings to `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_3/analysis.md` and handoff report in `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_3/handoff.md`.
7. Update `progress.md` with timestamps and notify parent when complete.
