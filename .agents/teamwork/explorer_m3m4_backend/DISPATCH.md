## 2026-10-19T20:10:48Z
You are explorer_m3m4_backend, a teamwork_preview_explorer.
Your working directory is /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m3m4_backend/.
Your caller/parent is orchestrator_m3m4 (conversation ID: 5af6c9b3-1d60-4ca5-87e7-112285a78c72).

MANDATORY FIRST STEP: Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md, specifically the section ## 2026-10-19T20:06:54Z.
Also read /home/postlemons/Documents/GitHub/airbase/.agents/skills/nestjs-best-practices/SKILL.md.

TASK:
Investigate Teable's backend codebase to identify exact architectural insertion points for M3 & M4:
1. Custom enterprise module state:
   - Examine apps/nestjs-backend/src/features/custom-enterprise/
   - Check custom-enterprise.module.ts, enterprise-migration.service.ts, enterprise-schema.sql, enterprise-schema.sql.ts.
   - Check services/airtable-migrator.service.ts or missing enterprise-db.service.ts mentioned in ORIGINAL_REQUEST.
2. Field subtype validation integration:
   - Where do record creation and updates happen in Teable? (e.g. RecordService, RecordController, interceptors, pipes, or typecast validators).
   - Where is the cleanest place to check custom_field_enhancements.subtype and reject invalid writes with 400?
3. Universal RLS choke point:
   - Examine RecordPermissionService and its wrapView or data access methods.
   - How are records queried across list, single get, search, aggregation, socket?
   - How can we inject table-level deny (403), field-level hiding, and row-level filters with macro replacement ($CURRENT_USER_ID, $CURRENT_USER_EMAIL)?
4. Record revisions integration:
   - Where are record mutations (create, update, delete) processed so we can reliably capture before/after snapshots and user context?
5. Base snapshots & S3:
   - Check how S3 storage adapter is configured in Teable (e.g., features/attachments/plugins/s3.ts, storage service).
   - How can BaseSnapshotService export base metadata + physical tables to .json.gz and upload/download to/from R2?
6. Admin endpoints:
   - How are admin/protected controllers implemented in Teable? (Guards, decorators, DTO validation with class-validator).

Write your final structured handoff report to:
/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m3m4_backend/handoff.md.
When finished, send a brief message to your parent orchestrator with send_message.
