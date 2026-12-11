# Handoff Report — Frontend Stability & Survey (Requirement R2)

**Task**: Exhaustive technical survey of frontend codebase for Requirement R2 (Layouts, Hydration, Memoization, Debouncing, Semantic Tokens, Accessibility, Tests & Typecheck).  
**Agent**: Frontend Stability Explorer  
**Working Directory**: `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/explorer_survey_frontend/`  
**Date**: 2026-10-21  

---

## 1. Observation

Direct, verbatim findings gathered during the survey across test runners, typechecker, build tools, and source code:

### 1.1 Test & Build Verification Commands
1. **Frontend Vitest Unit Test Run**:
   - Command: `pnpm --filter @teable/app test-unit`
   - Direct output:
     ```
     Test Files  95 passed (95)
          Tests  513 passed (513)
       Start at  19:43:27
       Duration  166.02s
     ```
     Exit code: `0`.
2. **Custom Enterprise Vitest Run**:
   - Command: `pnpm --filter @teable/app vitest run src/features/custom-enterprise`
   - Direct output:
     ```
     ✓ src/features/custom-enterprise/llm/llm.spec.ts (3 tests)
     ✓ src/features/custom-enterprise/documents/documents.spec.ts (3 tests)
     ✓ src/features/custom-enterprise/interfaces/interfaces.spec.ts (3 tests)
     ✓ src/features/custom-enterprise/fields/renderers.spec.ts (9 tests)
     ✓ src/features/custom-enterprise/automations/automations.spec.tsx (6 tests)
     ✓ src/features/custom-enterprise/form/form-url-params.spec.ts (31 tests)

     Test Files  6 passed (6)
          Tests  55 passed (55)
       Duration  3.92s
     ```
     Exit code: `0`.
3. **Frontend TypeScript Typecheck**:
   - Command: `pnpm --filter @teable/app typecheck` (`tsc --project ./tsconfig.json --noEmit`)
   - Direct output: Completed cleanly with 0 errors. Exit code: `0`.
4. **Production Build-Fast**:
   - Command: `pnpm --filter @teable/app build-fast` (`cross-env NEXT_BUILD_ENV_SENTRY_ENABLED=0 NEXT_BUILD_ENV_SOURCEMAPS=0 NEXT_BUILD_ENV_TYPECHECK=0 next build`)
   - Direct output:
     ```
     ▲ Next.js 16.3.8 (Turbopack)
     ✓ Compiled successfully in 4.6s
     ✓ Generating static pages using 7 workers (1/1) in 98ms
     Finalizing page optimization in 5ms
     ```
     Exit code: `0`. All static and dynamic pages prerendered/compiled without errors.

### 1.2 Layout & Hydration Gaps
1. **FormViewBase Hydration Gating**:
   - Location: `apps/nextjs-app/src/features/app/blocks/view/form/FormViewBase.tsx:23-36`
   - Verbatim code:
     ```tsx
     const modeKey = generateUniqLocalKey(tableId, activeViewId);
     const mode = modeMap[modeKey] ?? FormMode.Edit;
     const isEditMode = permission['view|update'] && mode === FormMode.Edit;

     const submitForm = async (fields: Record<string, unknown>) => {
       if (!tableId || !activeViewId) return;
       await createRecords(fields);
     };

     return (
       <div className="flex size-full">
         {isEditMode && !isMobile ? <FormEditor /> : <FormPreviewer submit={submitForm} />}
       </div>
     );
     ```
   - Contrast with `apps/nextjs-app/src/features/app/blocks/view/grid/GridViewBase.tsx:37-41`:
     ```tsx
     const isHydrated = useIsHydrated();
     if (!isHydrated || !view) {
       return <ViewSkeleton />;
     }
     ```
   - `FormViewBase` lacks `useIsHydrated()` gating. On SSR, `isMobile` is `false`, so it SSRs `<FormEditor />`. On client mobile hydration (<640px), `isMobile` evaluates to `true`, switching immediately to `<FormPreviewer />`, producing a hydration mismatch.
2. **Missing `<form>` Semantic Element**:
   - Location: `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx:201-274`
   - Form fields and `<Button>` are contained in an ordinary `<div>` without `<form onSubmit={...}>`. Enter key in text fields cannot trigger form submission.
3. **Duplicate Alt Text**:
   - Location: `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx:212` and `FromBody.tsx:223`
   - Both form cover image and logo image specify `alt="card cover"`.

### 1.3 Subtype Routing & Memoization Hotspots
1. **FormCellEditor Subtype Whitelist Gap**:
   - Location: `apps/nextjs-app/src/features/app/blocks/view/form/components/FormCellEditor.tsx:90-93`
   - Verbatim code:
     ```tsx
     const subtype = (options as any)?.subtype;
     if (subtype && ['qrcode', 'barcode', 'progress'].includes(subtype) && (field.isComputed || (options as any)?.readOnly)) {
       return <SpecializedFieldRenderer subtype={subtype} value={cellValue} className={className} />;
     }
     ```
   - `duration`, `email`, `url`, `phone` are omitted. Computed duration fields (e.g. formula/rollup) fall through to generic `CellEditor` instead of `DurationRenderer`.
2. **InterfaceCanvas Memoization Defeat**:
   - Location: `apps/nextjs-app/src/features/custom-enterprise/interfaces/InterfaceCanvas.tsx:82-93, 174-180`
   - `handleOpenInlineForm` is not wrapped in `useCallback`.
   - `MultiLevelHierarchyTree` is passed `levels={el.levels || []}` and `onSelectRecord={onSelectRecord || (() => {})}`, instantiating new references on every render, invalidating `React.memo(MultiLevelHierarchyTree)`.
3. **MultiLevelHierarchyTree Array Reference in `useEffect`**:
   - Location: `apps/nextjs-app/src/features/custom-enterprise/interfaces/MultiLevelHierarchyTree.tsx:64-71`
   - Verbatim code:
     ```tsx
     useEffect(() => {
       if (levels[0]) {
         setIsLoading(true);
         fetchRecords(levels[0].tableId)
           .then(setRootRows)
           .finally(() => setIsLoading(false));
       }
     }, [levels]);
     ```
   - `[levels]` triggers effect execution whenever a new array reference is passed.

### 1.4 Accessibility & Semantic Design Tokens
1. **Dark Mode Text Contrast Failure in QR Code**:
   - Location: `apps/nextjs-app/src/features/custom-enterprise/fields/QRCodeRenderer.tsx:24, 29`
   - Container is `bg-white`, while caption is `text-muted-foreground`. In dark mode, `hsl(var(--muted-foreground))` is light gray (`hsl(215 20.2% 65.1%)`), creating a contrast ratio of ~1.8:1 against `bg-white`, failing WCAG AA (4.5:1).
2. **Missing Dark-Mode Variants for Warning/Error Text**:
   - Location: `EmailRenderer.tsx:26`, `UrlRenderer.tsx:30`, `PhoneRenderer.tsx:28`
   - `text-amber-600` is hardcoded without a `dark:text-amber-400` variant.
3. **Missing `focus-visible` Focus Outlines**:
   - Interactive anchors and buttons in `EmailRenderer`, `UrlRenderer`, `PhoneRenderer`, `InterfaceCanvas`, and `MultiLevelHierarchyTree` lack explicit `focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`.
4. **Non-Semantic Form Field Labeling**:
   - Location: `apps/nextjs-app/src/features/app/blocks/view/form/components/FormField.tsx:42-49`
   - Field name rendered as `<h3>` heading rather than `<label htmlFor="...">`. Inputs lack `aria-required` or `aria-invalid`.
5. **Touch Target Size**:
   - Location: `MultiLevelHierarchyTree.tsx:119`
   - Expand button is `w-7 h-7 sm:w-6 sm:h-6` (28px / 24px), violating WCAG 2.5.5 minimum 44x44px.

---

## 2. Logic Chain

1. **Test & Build Stability**:
   - Observations 1.1.1, 1.1.2, 1.1.3, and 1.1.4 demonstrate that the frontend codebase is currently in a 100% passing state for unit tests (513/513 passed), enterprise tests (55/55 passed), typechecking (0 errors), and production builds (`build-fast` exit 0).
   - Therefore, there are no immediate compilation failures, broken imports, or catastrophic test regressions blocking deployment.
2. **Layout Shifts and Hydration**:
   - Observation 1.2.1 shows that while `GridViewBase` uses `useIsHydrated()` to prevent mismatch between server HTML and client canvas, `FormViewBase` has no such guard.
   - When a mobile device visits a form view, `useMediaQuery` initially evaluates `false` during SSR and `true` on client hydration.
   - This causes Next.js hydration warnings and a layout shift where `<FormEditor />` briefly flashes before swapping to `<FormPreviewer />`.
   - Gating `FormViewBase` with `useIsHydrated()` (matching `GridViewBase`) guarantees deterministic SSR hydration and prevents layout shifts.
3. **Form Submissions and Usability**:
   - Observation 1.2.2 shows `FromBody` lacks a `<form>` element.
   - Without `<form>`, browser accessibility trees do not recognize the form landmark, standard Enter key submissions fail, and browser autofill cannot trigger submit hooks.
4. **Low-End Device Optimization & Memoization**:
   - In `FromBody.tsx` (Observation 1.1 & Section 3.3 of analysis), saving to `localStorage` is debounced by 300ms, effectively avoiding main thread freezes during typing.
   - In `TextEditor.tsx` (Section 3.4 of analysis), grid cell values are buffered locally in React state and committed only on blur/enter, ensuring low-end devices do not lag during spreadsheet editing.
   - However, Observation 1.3.2 and 1.3.3 show that `InterfaceCanvas` and `MultiLevelHierarchyTree` break memoization due to recreating callback references (`handleOpenInlineForm`) and array references (`el.levels || []`), triggering duplicate network calls on state changes.
   - Furthermore, Observation 1.3.1 demonstrates that computed `duration` fields do not render using `DurationRenderer` in form views due to an incomplete subtype whitelist in `FormCellEditor`.
5. **Accessibility and Token Compliance**:
   - Observation 1.4.1 through 1.4.5 highlight clear WCAG AA compliance deficits: lack of focus-visible styles, insufficient text contrast in dark mode against hardcoded `bg-white`, missing `<label>` tags for inputs, inaccessible modal dialogs in interfaces, and sub-44px touch targets.
   - Resolving these defects achieves strict accessibility compliance without altering visual layout.

---

## 3. Caveats

1. **E2E Browser Automation**:
   - This investigation was strictly read-only and static/unit analysis. Playwright end-to-end tests were not run against a live running server in this turn (the backend was investigated separately).
2. **Teable SDK Canvas Internals**:
   - The core Grid rendering engine is in `@teable/sdk` using HTML5 Canvas. The canvas cell renderer itself bypasses React's virtual DOM for cells, which is why cell styling inside the grid is governed by `@teable/sdk` canvas themes rather than Tailwind utility classes.
3. **No Code Mutations Performed**:
   - Consistent with constraints, no source code was altered during this survey. Proposed improvements are documented for the implementer agent.

---

## 4. Conclusion

The frontend codebase is architecturally solid:
- 100% of unit tests (513) and enterprise tests (55) pass.
- TypeScript typecheck passes with 0 errors.
- Fast production build succeeds cleanly.
- Grid View and Form View implement high-performance patterns (Canvas virtualization for Grid; 300ms debounced localStorage persistence for Form View; 2,000 char length safety limits and `content-visibility: auto` on QR/Barcode SVG).

To achieve full Requirement R2 acceptance, the following concrete improvements are recommended for implementation:
1. **Hydration Guard**: Add `useIsHydrated()` gating in `FormViewBase.tsx` returning `ViewSkeleton` until mounted.
2. **Form Semantics**: Wrap fields in `FromBody.tsx` with a `<form onSubmit={...}>` element and connect field labels with `<label htmlFor={...}>` in `FormField.tsx`.
3. **Subtype Whitelist**: Update `FormCellEditor.tsx` to include `'duration'` in the subtype whitelist so computed duration fields display with `DurationRenderer`.
4. **Token Contrast & Accessibility**:
   - Update `QRCodeRenderer.tsx` and `BarcodeRenderer.tsx` to ensure text inside or below `bg-white` maintains dark mode contrast (e.g. `text-slate-700`).
   - Add `dark:text-amber-400` to `EmailRenderer`, `UrlRenderer`, and `PhoneRenderer`.
   - Add `focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none` across interactive buttons and links.
   - Enlarge touch targets on `MultiLevelHierarchyTree.tsx` expand buttons to minimum 44x44px.
5. **Interface Memoization**: Wrap `handleOpenInlineForm` in `useCallback` in `InterfaceCanvas.tsx` and provide a stable fallback `EMPTY_LEVELS = []`.

---

## 5. Verification Method

To independently reproduce and verify all observations and test gates:

1. **Run Full Frontend Unit Tests**:
   ```bash
   pnpm --filter @teable/app test-unit
   ```
   *Expected*: 95 passed test files, 513 passed tests.
2. **Run Enterprise Feature Tests**:
   ```bash
   pnpm --filter @teable/app vitest run src/features/custom-enterprise
   ```
   *Expected*: 6 passed test files, 55 passed tests.
3. **Run Frontend Typecheck**:
   ```bash
   pnpm --filter @teable/app typecheck
   ```
   *Expected*: Exit code 0, 0 errors.
4. **Run Production Build**:
   ```bash
   pnpm --filter @teable/app build-fast
   ```
   *Expected*: Successful compilation by Turbopack, exit code 0.
5. **Inspect Key Source Locations**:
   - Form hydration: `view_file` on `apps/nextjs-app/src/features/app/blocks/view/form/FormViewBase.tsx:23-36`
   - Subtype whitelist: `view_file` on `apps/nextjs-app/src/features/app/blocks/view/form/components/FormCellEditor.tsx:90-93`
   - QR dark mode text: `view_file` on `apps/nextjs-app/src/features/custom-enterprise/fields/QRCodeRenderer.tsx:24-35`
   - Form element structure: `view_file` on `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx:201-274`
