# Empirical Challenge Report & Handoff — M2 Frontend Form View

**Challenger**: M2 Frontend Challenger 1 (`challenger_m2_1`)  
**Parent Agent**: Orchestrator (`f21d8388-7db0-4842-afa1-c206284ff0d6`)  
**Working Directory**: `/home/postlemons/Documents/GitHub/airbase/.agents/teamwork/challenger_m2_1/`  
**Verdict**: **APPROVE**  
**Date**: 2026-10-21  

---

## 1. Observation

Direct empirical observations, file inspections, and execution results across frontend form view components:

1. **Hydration Gating in `FormViewBase.tsx`**:
   - Location: `apps/nextjs-app/src/features/app/blocks/view/form/FormViewBase.tsx:1-44`
   - Verbatim code:
     ```tsx
     export const FormViewBase = () => {
       const isHydrated = useIsHydrated();
       const tableId = useTableId();
       const activeViewId = useViewId();
       const { modeMap } = useFormModeStore();
       const isMobile = useIsMobile();
       const permission = useTablePermission();

       const { mutateAsync: createRecords } = useMutation({
         mutationFn: (fields: Record<string, unknown>) =>
           formSubmit(tableId!, {
             viewId: activeViewId!,
             fields,
           }),
       });

       if (!isHydrated) {
         return <ViewSkeleton />;
       }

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
     };
     ```
   - Observation: All React hooks (`useIsHydrated`, `useTableId`, `useViewId`, `useFormModeStore`, `useIsMobile`, `useTablePermission`, `useMutation`) are invoked unconditionally at the top of the component in strict accordance with the Rules of Hooks. The early return `if (!isHydrated) return <ViewSkeleton />;` precedes all conditional layout evaluation (`isEditMode && !isMobile`). During SSR and initial client render passes before mounting effects run, both desktop and mobile viewports render strictly `<ViewSkeleton />`.

2. **Semantic Form Landmarks & Submission in `FromBody.tsx`**:
   - Location: `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx:244-277`
   - Verbatim code:
     ```tsx
     {Boolean(renderedFields.length) && (
       <form
         onSubmit={(e) => {
           e.preventDefault();
           onSubmit();
         }}
         className="w-full px-6 sm:px-12"
       >
         {renderedFields.map((field) => {
           const { id: fieldId } = field;
           return (
             <FormField
               key={fieldId}
               field={field}
               value={formData[fieldId] ?? null}
               errors={errors}
               onChange={(value) => onChange(fieldId, value)}
             />
           );
         })}

         <div className="mb-12 mt-8 flex w-full justify-center sm:mb-0 sm:px-12">
           <Button
             type="submit"
             className="w-full text-base sm:w-56"
             size={'lg'}
             disabled={loading || !submit}
           >
             {loading && <Loader2 className="size-4 animate-spin" />}
             {submitLabel || t('common:actions.submit')}
           </Button>
         </div>
       </form>
     )}
     ```
   - Observation: Form fields and submit button are wrapped in a semantic `<form>` element. `e.preventDefault()` prevents default page navigation/reload. The submit `<Button>` specifies `type="submit"` without an `onClick` callback, preventing double-firing of submission events.

3. **Subtype Whitelist in `FormCellEditor.tsx`**:
   - Location: `apps/nextjs-app/src/features/app/blocks/view/form/components/FormCellEditor.tsx:90-97`
   - Verbatim code:
     ```tsx
     const subtype = (options as any)?.subtype;
     if (
       subtype &&
       ['qrcode', 'barcode', 'progress', 'duration'].includes(subtype) &&
       (field.isComputed || (options as any)?.readOnly)
     ) {
       return <SpecializedFieldRenderer subtype={subtype} value={cellValue} className={className} />;
     }

     return (
       <CellEditor cellValue={cellValue} field={field} onChange={onChange} className={className} />
     );
     ```
   - Observation: `'duration'` is present in the subtype whitelist alongside `'qrcode'`, `'barcode'`, and `'progress'`. For computed duration fields (`field.isComputed === true`) or read-only fields (`readOnly: true`), `FormCellEditor` returns `<SpecializedFieldRenderer subtype={subtype} value={cellValue} className={className} />`, which renders `DurationRenderer` formatted as `HH:MM:SS`.

4. **Empirical Test Suite Execution Results**:
   - `pnpm --filter @teable/app vitest run src/features/app/blocks/view/form`:
     ```
     ✓ src/features/app/blocks/view/form/components/FromBody.issue-t7731.spec.tsx (8 tests)
     ✓ src/features/app/blocks/view/form/FormViewHydrationAndSubmission.spec.tsx (15 tests)
     Test Files  2 passed (2)
          Tests  23 passed (23)
       Duration  17.14s
     ```
   - `pnpm --filter @teable/app vitest run src/features/custom-enterprise/form/form-url-params.spec.ts`:
     ```
     ✓ src/features/custom-enterprise/form/form-url-params.spec.ts (31 tests)
     Test Files  1 passed (1)
          Tests  31 passed (31)
       Duration  12.29s
     ```
   - `pnpm --filter @teable/app vitest run src/features/custom-enterprise/form/form-cell-editor.spec.tsx`:
     ```
     ✓ src/features/custom-enterprise/form/form-cell-editor.spec.tsx (2 tests)
     Test Files  1 passed (1)
          Tests  2 passed (2)
       Duration  15.83s
     ```
   - `NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @teable/app typecheck`:
     ```
     $ tsc --project ./tsconfig.json --noEmit
     Exit code: 0 (0 diagnostic errors)
     ```

---

## 2. Logic Chain

1. **Hydration Determinism**:
   - Observation 1 demonstrates that `FormViewBase` returns `<ViewSkeleton />` when `!isHydrated`.
   - On the server (SSR), `useIsHydrated()` returns `false`.
   - On the client during the initial paint prior to `useEffect` resolution, `useIsHydrated()` returns `false`.
   - The adversarial test `produces identical DOM structure on SSR/initial hydration regardless of isMobile` empirically proved that the HTML string generated with `isMobile = false` is character-for-character identical to the HTML string generated with `isMobile = true`.
   - Because the rendered DOM matches between server and client on initial mount, React hydration cannot throw mismatch errors on any device screen width.
   - Once hydration completes (`isHydrated === true`), desktop viewports render `<FormEditor />` and mobile viewports render `<FormPreviewer />`.

2. **Submission Mechanics & Double-Fire Prevention**:
   - Observation 2 confirms that fields and submit controls are encapsulated within `<form onSubmit={...}>`.
   - Pressing the Enter key in an active input triggers the browser's form `submit` event.
   - The handler invokes `e.preventDefault()`, which prevents full browser navigation/reload (verified by `invokes submit callback and calls e.preventDefault() on form submit event`).
   - Clicking `<Button type="submit">` emits a native form submit event. Because `onClick` was removed from the button, exactly one submission event occurs (verified by `triggers form submit exactly once when clicking button type="submit" (no double-fire)`).
   - During submission, `loading` sets the button to `disabled={true}` and renders `Loader2`, preventing concurrent submissions.

3. **Duration Subtype Routing**:
   - Observation 3 shows that `FormCellEditor` checks `['qrcode', 'barcode', 'progress', 'duration'].includes(subtype)`.
   - When a field has `options.subtype === 'duration'` and is computed or read-only, it renders `SpecializedFieldRenderer` -> `DurationRenderer`.
   - In `FormViewHydrationAndSubmission.spec.tsx`, a cell value of `3665` seconds rendered as `01:01:05`, `7200` rendered as `02:00:00`, `0` rendered as `00:00:00`, and `null` cleanly rendered as `-`.

---

## 3. Caveats

1. **Shared Form Subtype Routing (`shareId` in query)**:
   - When `router.query.shareId` is present (such as public anonymous forms at `/share/:shareId/view`), `FormCellEditor` enters `if (shareId)` which branches on `FieldType.Link`, `FieldType.Attachment`, and `FieldType.User`, with `default:` returning `<CellEditor />`.
   - Consequently, in public share view, if a field has `subtype: 'duration'`, it would fall back to `CellEditor` (rendering raw numbers) rather than `DurationRenderer`.
   - **Impact Assessment**: In standard form operation, `FromBody.tsx` explicitly filters out `isComputed` and `isLookup` fields (`formFields = fields.filter(({ isComputed, isLookup }) => !isComputed && !isLookup)`), as form submissions cannot write to computed fields. Therefore, computed duration fields are not rendered on submission forms. Inside the authenticated workspace (where `shareId` is undefined), `FormCellEditor` correctly dispatches computed duration fields to `DurationRenderer`.

---

## 4. Conclusion

**Verdict: APPROVE**

All three audited areas meet production quality, stability, and correctness requirements:
1. `FormViewBase.tsx` safely renders `ViewSkeleton` before client hydration, producing identical SSR/client initial DOM and eliminating screen-size hydration mismatches.
2. `FromBody.tsx` encapsulates fields in a semantic `<form>` with `e.preventDefault()`, supporting Enter key submissions without double firing or page reloads.
3. `FormCellEditor.tsx` includes `'duration'` in its subtype whitelist, properly routing computed and read-only duration cells to `DurationRenderer`.

---

## 5. Verification Method

To independently reproduce the complete empirical verification:

1. **Run Form View Test Suite (including new adversarial tests)**:
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app vitest run src/features/app/blocks/view/form
   ```
   *Expected*: 2 test files passed, 23 passed, exit code 0.

2. **Run Form URL Params Test Suite**:
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app vitest run src/features/custom-enterprise/form/form-url-params.spec.ts
   ```
   *Expected*: 1 test file passed, 31 passed, exit code 0.

3. **Run Form Cell Editor Unit Tests**:
   ```bash
   PATH="$HOME/.local/bin:$PATH" pnpm --filter @teable/app vitest run src/features/custom-enterprise/form/form-cell-editor.spec.tsx
   ```
   *Expected*: 1 test file passed, 2 passed, exit code 0.

4. **Run Frontend TypeScript Typecheck**:
   ```bash
   PATH="$HOME/.local/bin:$PATH" NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @teable/app typecheck
   ```
   *Expected*: Exit code 0, 0 diagnostic errors.
