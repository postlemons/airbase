# BRIEFING — 2026-10-18T13:56:00Z

## Mission
Investigate Form View URL parameter enhancements (prefill, hide) and submit redirect URL support across core, frontend, and backend tests.

## 🔒 My Identity
- Archetype: explorer
- Roles: explorer, analyzer, synthesizer
- Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_m2_3
- Original parent: 4f033954-b27d-44c5-aac7-d2a8420c8833
- Milestone: Milestone 2: Form View Enhancements

## 🔒 Key Constraints
- Read-only investigation — do NOT implement
- Inspect packages/core/src/models/view/derivate/form-view-option.schema.ts
- Inspect apps/nextjs-app form rendering
- Design URL parameter handling (prefill_*, hide_*, redirectUrl)
- Inspect apps/nestjs-backend/test/custom-enterprise/form-view.e2e-spec.ts

## Current Parent
- Conversation ID: 4f033954-b27d-44c5-aac7-d2a8420c8833
- Updated: 2026-10-18T13:56:00Z

## Investigation State
- **Explored paths**:
  - `packages/core/src/models/view/derivate/form-view-option.schema.ts`
  - `packages/core/src/models/view/view.schema.ts`, `option.schema.ts`
  - `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`, `FormField.tsx`, `FormPreviewer.tsx`
  - `apps/nextjs-app/src/features/app/blocks/share/view/component/form/FormView.tsx`, `FormViewBase.tsx`
  - `apps/nestjs-backend/src/features/record/open-api/record-open-api.service.ts`, `is-not-hidden-field.ts`
  - `apps/nestjs-backend/test/custom-enterprise/form-view.e2e-spec.ts`
- **Key findings**:
  - `formViewOptionSchema` is `.strict()`; rejects `redirectUrl` unless declared.
  - Adding `redirectUrl: z.string().url().optional()` cleanly enables persistence and passes all schema tests.
  - `FromBody.tsx` is the common form rendering/submit convergence point.
  - In `FromBody.tsx`, `visibleFields` was used for both DOM rendering and payload construction. Separating `renderedFields` (hides DOM elements) from `formFields` (builds `finalData`) preserves prefilled hidden values upon submission.
  - Backend allows prefilled hidden fields because DB `columnMeta[fieldId].visible` is true.
  - All 12 automated tests in `form-view.e2e-spec.ts` pass cleanly.
- **Unexplored areas**: None for M2 Form View scope.

## Key Decisions Made
- Design custom enterprise helper `apps/nextjs-app/src/features/custom-enterprise/form/form-url-params.ts` to maintain clean separation of enterprise code.
- Hook into `FromBody.tsx` as authorized in `PROJECT.md`.
- Multi-tier matching (`findFieldByKey`) supports field ID, exact name, case-insensitive, and normalized names.

## Artifact Index
- DISPATCH.md — Initial dispatch message
- BRIEFING.md — Persistent context & state
- progress.md — Liveness heartbeat & progress log
- analysis.md — Full technical analysis and code blueprint
- handoff.md — 5-component handoff report
