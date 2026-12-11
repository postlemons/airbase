## 2026-10-21T17:05:53Z

You are the M2 Frontend Stability Worker.
Working directory: /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/worker_m2/

MANDATORY: Read /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/ORIGINAL_REQUEST.md before starting work, focusing on lines 210-252 ("Teamwork Project Prompt — TDD Bug Hunt, Stabilization & Deployment").
Also read:
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/orchestrator_stabilization/PROJECT.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_frontend/analysis.md
- /home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_frontend/handoff.md

Objective:
Implement frontend stability, low-end device optimization, design token consistency, and accessibility fixes (Features 8-13):
1. Hydration Gating:
   In `apps/nextjs-app/src/features/app/blocks/view/form/FormViewBase.tsx`, use `useIsHydrated()` to gate rendering (return `<ViewSkeleton />` before hydration, matching `GridViewBase.tsx`) to prevent mobile SSR hydration mismatch and layout shift.
2. Form Semantics & Autofill:
   In `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`, wrap the field controls in a `<form onSubmit={...}>` element so Enter key triggers submission and browser autofill heuristics work properly.
   In `apps/nextjs-app/src/features/app/blocks/view/form/components/FormField.tsx`, associate field labels with inputs using semantic `<label htmlFor={...}>` and aria attributes (`aria-required`, `aria-invalid`).
3. Subtype Whitelist Gap:
   In `apps/nextjs-app/src/features/app/blocks/view/form/components/FormCellEditor.tsx`, include `'duration'` in the subtype whitelist so computed duration fields render with `SpecializedFieldRenderer` (`DurationRenderer`) instead of falling back to generic text.
4. Design Tokens & Dark Mode Contrast:
   In `apps/nextjs-app/src/features/custom-enterprise/fields/QRCodeRenderer.tsx` and `BarcodeRenderer.tsx`, ensure the label/caption text maintains WCAG AA contrast (>= 4.5:1) in both light and dark mode (e.g., inside the `bg-white` container use `text-slate-700 dark:text-slate-800`).
   In `EmailRenderer.tsx`, `UrlRenderer.tsx`, and `PhoneRenderer.tsx`, ensure warning text has `dark:text-amber-400` alongside `text-amber-600`.
5. Focus Rings & Touch Target A11y:
   Add explicit `focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none` across interactive buttons and links in custom enterprise fields and interface components.
   In `apps/nextjs-app/src/features/custom-enterprise/interfaces/MultiLevelHierarchyTree.tsx`, ensure the node expand/collapse button touch target meets WCAG 2.5.5 minimum (at least 44x44px target area, e.g., `min-h-[44px] min-w-[44px] flex items-center justify-center`).
6. Interface Canvas Memoization:
   In `apps/nextjs-app/src/features/custom-enterprise/interfaces/InterfaceCanvas.tsx`, wrap `handleOpenInlineForm` in `useCallback` and provide a stable fallback reference `const EMPTY_LEVELS = []` for `levels` to prevent breaking `React.memo` on child tree components.

Verification:
Execute and verify each of the following:
1. `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app test-unit`
2. `PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app vitest run src/features/custom-enterprise`
3. `PATH="$HOME/.local/bin:$PATH" NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @teable/app typecheck`
4. `PATH="$HOME/.local/bin:$PATH" NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @teable/app build-fast`

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Constraints:
- You own frontend files in `apps/nextjs-app/`. DO NOT modify backend files in `apps/nestjs-backend/`.
- Document your changes in `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/worker_m2/progress.md` and `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/worker_m2/handoff.md`.
- When finished, send a message to orchestrator with your summary and handoff path.
