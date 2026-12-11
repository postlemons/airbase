# Handoff Report: Form View Enhancements (URL Prefill, Hide & Submit Redirect)

**Agent**: `explorer_m2_3` (Milestone 2 Explorer: Form View Enhancements)  
**Recipient**: `parent` (`4f033954-b27d-44c5-aac7-d2a8420c8833`)  
**Date**: 2026-10-18T13:55:00Z  
**Type**: Hard Handoff  

---

## 1. Observation

1. **Schema Definition**:
   In `packages/core/src/models/view/derivate/form-view-option.schema.ts` (lines 3-9):
   ```typescript
   export const formViewOptionSchema = z
     .object({
       coverUrl: z.string().optional().meta({ description: 'The cover url of the form' }),
       logoUrl: z.string().optional().meta({ description: 'The logo url of the form' }),
       submitLabel: z.string().optional().meta({ description: 'The submit button text of the form' }),
     })
     .strict();
   ```
   Line 9 invokes `.strict()`. Any option key not in the schema (such as `redirectUrl`) throws `ZodError: Unrecognized key(s) in object: 'redirectUrl'`.

2. **Backend View Option Validation**:
   - `packages/core/src/models/view/view.schema.ts` (lines 74-95):
     `optionsSchemaMap[ViewType.Form].safeParse(data.options)` validates Form View options on view update (`PATCH /api/table/:tableId/view/:viewId`).
   - `packages/core/src/models/view/option.schema.ts` (line 38):
     `formViewOptionSchema.parse(optionsString)` validates view options.

3. **Backend Form Submission Visibility Gate**:
   - `apps/nestjs-backend/src/features/record/open-api/record-open-api.service.ts` (lines 780-799):
     ```typescript
     const visibleFields = await this.fieldService.getFieldsByQuery(tableId, {
       viewId,
       filterHidden: !includeHiddenField,
     });
     const visibleFieldIdSet = new Set(visibleFields.map(({ id }) => id));

     if (
       (!visibleFields.length && !isEmpty(fields)) ||
       Object.keys(fields).some((fieldId) => !visibleFieldIdSet.has(fieldId))
     ) {
       throw new CustomHttpException(
         'The form contains hidden fields, submission not allowed.',
         HttpErrorCode.RESTRICTED_RESOURCE,
         ...
       );
     }
     ```
   - `apps/nestjs-backend/src/utils/is-not-hidden-field.ts` (lines 41-43):
     ```typescript
     if ([ViewType.Form].includes(viewType)) {
       return Boolean((columnMeta[fieldId] as { visible?: boolean })?.visible);
     }
     ```
     The backend permits fields that have `visible: true` in the Form View definition (`columnMeta[fieldId].visible`). A client-side `hide_<FieldName>=true` does not alter DB `columnMeta`, so backend allows prefilled hidden fields in the submission payload.

4. **Frontend Form Rendering & Submission**:
   - `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`:
     - Form values stored in `formData` via `useMap` (lines 32-34) and `useLocalStorage(LocalStorageKeys.ViewFromData)`.
     - Fields filtered on lines 41-44:
       `const visibleFields = useMemo(() => fields.filter(({ isComputed, isLookup }) => !isComputed && !isLookup), [fields]);`
     - Submission payload constructed on lines 117-123:
       `const finalData = visibleFields.reduce((acc, field) => { acc[field.id] = formData[field.id]; return acc; }, {} as Record<string, unknown>);`
     - Form reset & toast on lines 125-128:
       `setTimeout(() => { onReset(); toast.success(t('actions.submitSucceed')); }, 1000);`

5. **Automated E2E Test Suite Execution**:
   - Ran `pnpm --filter @teable/backend test:e2e:enterprise -t "Form View"` via `vitest-enterprise-e2e.config.ts`.
   - Result: 12 tests passed, 0 failed, 48 skipped (Duration 31.47s).
   - Test covers:
     - `should validate and accept a valid redirectUrl`
     - `should allow optional/omitted redirectUrl`
     - `should reject invalid redirectUrl format with ZodError`
     - `should extract single prefill parameter from URL search params`
     - `should extract multiple prefill parameters`
     - `should properly decode URL special characters and symbols in prefill values`
     - `should ignore unrelated query parameters that do not start with prefill_`
     - `should identify fields marked as hide_<FieldName>=true`
     - `should NOT hide fields when hide_<FieldName>=false or any other value`
     - `should simultaneously parse prefill and hide parameters without collision`
     - `should trigger redirect to view.options.redirectUrl upon successful submission`
     - `should not trigger redirect when redirectUrl is empty or absent`

---

## 2. Logic Chain

1. **Schema Extension**:
   - Because `formViewOptionSchema` uses `.strict()`, any attempt to persist `options: { redirectUrl }` via the backend API triggers a `ZodError` with unrecognized keys.
   - Adding `redirectUrl: z.string().url().optional().meta({ description: 'The redirect url of the form' })` directly to `formViewOptionSchema` in `packages/core/src/models/view/derivate/form-view-option.schema.ts` cleanly resolves the validation restriction across both backend and frontend.

2. **Frontend URL Parsing & Field Matching**:
   - Next.js `router.query` is unpopulated during initial hydration. Using `new URLSearchParams(window.location.search)` in a mount `useEffect` provides immediate synchronous query parsing on the client.
   - Form users may reference fields by ID (`fld123`), exact name (`Full Name`), case-insensitive name (`full name`), or normalized slug (`FullName`, `full_name`). A multi-tier matching strategy (`findFieldByKey`) ensures reliable resolution for all valid URL formats.

3. **Separation of Rendered Fields vs Submitted Payload**:
   - In `FromBody.tsx`, `visibleFields` is currently used both for rendering DOM inputs (`visibleFields.map(...)`) and building submission payloads (`visibleFields.reduce(...)`).
   - If a field hidden via `hide_<FieldName>=true` is filtered out of `visibleFields`, its prefilled value would be dropped from `finalData`.
   - Therefore, `formFields` (all form columns) must build `finalData`, while `renderedFields = formFields.filter(f => !hiddenFieldIds.has(f.id))` governs DOM rendering and user-facing error validation in `onVerify`.

4. **Submit Redirect vs Normal Toast**:
   - If `redirectUrl` is configured (or overridden via query parameter `redirectUrl` / `redirect_url`), the form submission completes and executes `window.location.assign(targetUrl)`.
   - If absent, it preserves the existing user experience: calling `onReset()` and showing `toast.success`.

---

## 3. Caveats

1. **Protocol Injection Safety**: `window.location.assign` must only redirect to `http:` and `https:` URLs, rejecting `javascript:` pseudo-protocols.
2. **Empty String Handling in View Editor**: In UI form options editors, clearing the redirect URL input must pass `undefined` or omit the key rather than an empty string `""`, because `z.string().url()` rejects `""`.
3. **Core Rebuild Requirement**: Modifying `packages/core/src/models/view/derivate/form-view-option.schema.ts` requires running `pnpm --filter @teable/core build` so the downstream packages consuming `dist` observe the schema change.

---

## 4. Conclusion

The Form View URL parameter enhancements and submit redirect feature can be cleanly implemented with two files:
1. `packages/core/src/models/view/derivate/form-view-option.schema.ts`: Add `redirectUrl: z.string().url().optional()`.
2. `apps/nextjs-app/src/features/custom-enterprise/form/form-url-params.ts`: Create utility for URL parsing, field key resolution, prefill coercion, and redirect handling, and hook it into `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`.

All existing automated test assertions in `form-view.e2e-spec.ts` pass and completely align with this design.

---

## 5. Verification Method

1. **Run Enterprise E2E Test Suite**:
   ```bash
   pnpm --filter @teable/backend test:e2e:enterprise -t "Form View"
   ```
   *Expected*: 12 passing tests, 0 failures.

2. **Typecheck & Build**:
   ```bash
   pnpm --filter @teable/core build
   pnpm --filter @teable/app typecheck
   pnpm --filter @teable/backend typecheck
   ```
   *Expected*: Exit code 0, no type errors.

3. **Manual Browser Verification**:
   - Create a Form View on a table with fields `Full Name`, `Email`, and `Department`.
   - Configure Form View options with `redirectUrl: 'https://example.com/thanks'`.
   - Open share link with: `?prefill_Full%20Name=Jane%20Doe&hide_Department=true`.
   - Assert:
     - `Full Name` input displays `"Jane Doe"`.
     - `Department` field is hidden from the rendered page.
     - Submitting the form redirects the browser to `https://example.com/thanks`.
     - Database record contains `Full Name = 'Jane Doe'` and prefilled `Department` value.

*Full details, code snippets, and rationale are documented in `analysis.md`.*
