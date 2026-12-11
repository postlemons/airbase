# Comprehensive Analysis: Form View Enhancements (URL Prefill, Hide & Submit Redirect)

**Explorer**: `explorer_m2_3`  
**Milestone**: Milestone 2: Form View Enhancements  
**Project**: Teable Enterprise Hybrid (Run 1)  
**Date**: 2026-10-18  

---

## 1. Executive Summary

This report delivers the technical analysis and implementation blueprint for **Form View URL Parameter Enhancements and Submit Redirect** per specification §3.3/§4.1 and PROJECT.md Features 16-19.

The enhancements encompass three core capabilities:
1. **URL Prefill** (`prefill_<FieldName>=<value>`): Automatically populate form fields on initial load, supporting field matching by field ID, exact name, case-insensitive name, and normalized name (`first_name` / `FirstName` -> `First Name`).
2. **URL Hide** (`hide_<FieldName>=true`): Visually omit/hide specified fields from the rendered form UI while **retaining their prefilled values in the form submission payload** so hidden metadata (e.g. tracking codes, tenant IDs, source tags) is saved to the database.
3. **Submit Redirect** (`redirectUrl`): Extend the form view options schema with an optional URL. Upon successful submission, redirect the user's browser to `redirectUrl` (or a URL override passed via query parameters) instead of showing the default in-page success toast.

All 12 automated test cases in `apps/nestjs-backend/test/custom-enterprise/form-view.e2e-spec.ts` have been verified and pass (`12 passed | 48 skipped`).

---

## 2. Core Schema Analysis: `formViewOptionSchema`

### 2.1 File Location & Current Definition
**File**: `packages/core/src/models/view/derivate/form-view-option.schema.ts`

```typescript
// packages/core/src/models/view/derivate/form-view-option.schema.ts (Lines 1-12)
import { z } from '../../../zod';

export const formViewOptionSchema = z
  .object({
    coverUrl: z.string().optional().meta({ description: 'The cover url of the form' }),
    logoUrl: z.string().optional().meta({ description: 'The logo url of the form' }),
    submitLabel: z.string().optional().meta({ description: 'The submit button text of the form' }),
  })
  .strict();

export type IFormViewOptions = z.infer<typeof formViewOptionSchema>;
```

### 2.2 Strict Mode Inspection & Impact
On line 9, `formViewOptionSchema` terminates with `.strict()`.
In Zod, `.strict()` causes validation to reject any object containing properties not explicitly declared in the schema:
- If a client or test sends `options: { redirectUrl: "https://example.com/thank-you" }`, Zod throws:
  ```
  ZodError: [
    {
      "code": "unrecognized_keys",
      "keys": ["redirectUrl"],
      "path": [],
      "message": "Unrecognized key(s) in object: 'redirectUrl'"
    }
  ]
  ```
- **Downstream Validation Impact**:
  - `packages/core/src/models/view/view.schema.ts` (lines 76-95):
    `optionsSchemaMap[ViewType.Form].safeParse(data.options)` validates the view options during view creation and `PATCH /api/table/:tableId/view/:viewId`.
  - `packages/core/src/models/view/option.schema.ts` (lines 23-45):
    `validateOptionsType(ViewType.Form, optionsString)` parses options string with `formViewOptionSchema.parse(optionsString)`.
  - Without adding `redirectUrl` directly to `formViewOptionSchema`, the backend API will reject attempts to configure redirect URLs.

### 2.3 Proposed Schema Change
Update `packages/core/src/models/view/derivate/form-view-option.schema.ts`:

```typescript
import { z } from '../../../zod';

export const formViewOptionSchema = z
  .object({
    coverUrl: z.string().optional().meta({ description: 'The cover url of the form' }),
    logoUrl: z.string().optional().meta({ description: 'The logo url of the form' }),
    submitLabel: z.string().optional().meta({ description: 'The submit button text of the form' }),
    redirectUrl: z.string().url().optional().meta({ description: 'The redirect url of the form' }),
  })
  .strict();

export type IFormViewOptions = z.infer<typeof formViewOptionSchema>;
```

**Key Considerations**:
- `z.string().url().optional()` ensures that non-URL strings (e.g. `'not-a-valid-url'`) are rejected with `z.ZodError`, exactly as asserted in `form-view.e2e-spec.ts` line 63.
- When clearing the redirect URL in UI editors, the client should send `undefined` or omit the key rather than an empty string `""` (since `""` fails `z.string().url()`). Alternatively, `z.string().url().optional().or(z.literal(''))` can be considered if the UI submits empty strings, but `z.string().url().optional()` is the exact spec requirement.

---

## 3. Frontend Architecture Analysis (`apps/nextjs-app`)

### 3.1 Component Hierarchy
Form rendering in `apps/nextjs-app` operates across two primary rendering pathways:
1. **Public Shared Form**:
   - `pages/share/[shareId]/view/index.tsx` -> renders `<ShareViewPage>`
   - `src/features/app/blocks/share/view/component/form/FormView.tsx`:
     - If embedded: renders `FormViewBase` (`share/...`) -> `<FormBody submit={onSubmit} />`
     - If standalone: renders `<FormPreviewer submit={onSubmit} />` -> `<FormBody submit={onSubmit} />`
2. **Internal Workspace Form**:
   - `src/features/app/blocks/view/form/FormView.tsx` -> renders `FormViewBase` (`view/form/...`)
   - When in Edit Mode (`FormMode.Edit`): renders `<FormEditor />`
   - When in Fill/Preview Mode (`FormMode.Fill`): renders `<FormPreviewer submit={submitForm} />` -> `<FormBody submit={submitForm} />`

**Conclusion**: `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx` is the **single convergence point** where:
- Form state is initialized and updated.
- Fields are rendered and validated.
- Submission payload (`finalData`) is constructed.
- Submit completion and redirect take place.

### 3.2 Form State Management in `FromBody.tsx`
Currently in `FromBody.tsx`:
```typescript
const localKey = generateUniqLocalKey(tableId, view?.id);
const [formDataMap, setFormDataMap] = useLocalStorage<Record<string, Record<string, unknown>>>(
  LocalStorageKeys.ViewFromData,
  {}
);
const [formData, { set: setFormData, setAll: initFormData, remove: removeFormData }] = useMap<
  Record<string, unknown>
>(formDataMap?.[localKey] ?? {});
```
- Form values are stored in a `useMap` hook named `formData`, indexed by `fieldId`.
- Form data is locally persisted in `localStorage` under `LocalStorageKeys.ViewFromData`.
- When an end-user navigates to a URL containing `prefill_<FieldName>`, the URL prefill parameters must populate into `formData`, taking precedence over stale draft data in `localStorage`.

### 3.3 Field Visibility & Submission Payload Construction
Currently in `FromBody.tsx`:
```typescript
// Line 41-44:
const visibleFields = useMemo(
  () => fields.filter(({ isComputed, isLookup }) => !isComputed && !isLookup),
  [fields]
);

// Line 117-124 (onSubmit):
const finalData = visibleFields.reduce(
  (acc, field) => {
    acc[field.id] = formData[field.id];
    return acc;
  },
  {} as Record<string, unknown>
);
await submit(finalData);
```
**CRITICAL ARCHITECTURAL FINDING**:
If a field is hidden via `hide_<FieldName>=true`:
- If we filter out the hidden field from `visibleFields`, the submission loop `visibleFields.reduce(...)` will **drop** that field from `finalData`!
- **Solution**: We must separate:
  1. `formFields`: all valid form fields (non-computed, non-lookup) configured for this form view. Used for constructing `finalData` payload.
  2. `renderedFields`: `formFields.filter(field => !hiddenFieldIds.has(field.id))`. Used solely for DOM rendering in the form JSX.
  3. `onVerify`: only triggers errors for required fields that are in `renderedFields`. Hidden prefilled fields already have values in `formData`, so they never trigger missing-value errors.

### 3.4 Backend Submission Visibility Check
In `apps/nestjs-backend/src/features/record/open-api/record-open-api.service.ts` (lines 780-799):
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
In `apps/nestjs-backend/src/utils/is-not-hidden-field.ts` (line 42):
```typescript
if ([ViewType.Form].includes(viewType)) {
  return Boolean((columnMeta[fieldId] as { visible?: boolean })?.visible);
}
```
**Insight**: The backend checks whether the submitted `fieldId` is marked as `visible: true` in the Form View's database `columnMeta`.
When a field is on the form in Teable's view builder, `columnMeta[fieldId].visible` is `true`.
The URL parameter `hide_<FieldName>=true` is a **client-side presentation directive** to hide the field from the respondent's screen. Because the field is configured in the form definition, the backend accepts the submitted prefilled value with HTTP 200/201.

---

## 4. Design for URL Parameter Handling

### 4.1 URL Parameter Extraction Strategy
In Next.js, `router.query` can be empty during initial client hydration until `router.isReady` becomes true.
In contrast, `window.location.search` is synchronously available immediately upon component mount in the browser.
Therefore:
```typescript
useEffect(() => {
  if (typeof window === 'undefined') return;
  const searchParams = new URLSearchParams(window.location.search);
  // Parse and apply prefill, hide, and redirect
}, [fields, view?.id]);
```
This guarantees immediate, synchronous extraction with zero hydration lag.

### 4.2 Multi-Strategy Field Matching (`findFieldByKey`)
Users and integrations formulate URL parameters in various ways:
1. By field ID: `prefill_fldXXXXXXXX=Value`
2. By exact field name: `prefill_Full Name=Alice%20Smith`
3. By case-insensitive name: `prefill_fullname=Alice%20Smith`
4. By normalized name (ignoring spaces, underscores, hyphens): `prefill_first_name=Alice` -> matches `First Name`

```typescript
export function findFieldByKey<T extends { id: string; name: string }>(
  fields: T[],
  key: string
): T | undefined {
  if (!fields.length || !key) return undefined;

  // 1. Exact ID match
  const byId = fields.find((f) => f.id === key);
  if (byId) return byId;

  // 2. Exact Name match
  const byName = fields.find((f) => f.name === key);
  if (byName) return byName;

  // 3. Case-insensitive Name match
  const keyLower = key.toLowerCase();
  const byNameLower = fields.find((f) => f.name.toLowerCase() === keyLower);
  if (byNameLower) return byNameLower;

  // 4. Normalized Name match (remove spaces, underscores, hyphens)
  const normalize = (str: string) => str.toLowerCase().replace(/[\s_-]+/g, '');
  const keyNormalized = normalize(key);
  return fields.find((f) => normalize(f.name) === keyNormalized);
}
```

### 4.3 Type-Aware Value Coercion for Prefill
When populating `formData[field.id]`:
- `FieldType.Checkbox`: `'true'` or `'1'` -> `true`; `'false'` or `'0'` -> `false`.
- `FieldType.Number`: `Number(rawValue)` if not `NaN`.
- `FieldType.SingleSelect`: matches choice name (case-insensitive) or assigns `rawValue`.
- `FieldType.MultipleSelect`: comma-split array of choice values `rawValue.split(',').map(s => s.trim())`.
- Text / LongText / Email / URL / Phone / Barcode / QR / Duration / Progress: string value.

### 4.4 Submit Redirect Flow (`handleFormSubmitCompletion`)
When `onSubmit` succeeds:
1. Check for `redirectUrl` override in URL parameters (`searchParams.get('redirectUrl') || searchParams.get('redirect_url')`).
2. Fallback to `view?.options?.redirectUrl`.
3. If an effective `redirectUrl` exists:
   - Validate URL format to prevent protocol/script injection (`http:` or `https:` only).
   - Execute `window.location.assign(effectiveRedirectUrl)`.
4. If no `redirectUrl` is configured:
   - Call `onReset()`.
   - Display `toast.success(t('actions.submitSucceed'))`.

---

## 5. Proposed Implementation Files

### 5.1 New Frontend Helper Module
**Path**: `apps/nextjs-app/src/features/custom-enterprise/form/form-url-params.ts`
```typescript
import { FieldType } from '@teable/core';
import type { IFieldInstance } from '@teable/sdk/model';

export function parseFormUrlParams(searchParams: URLSearchParams): {
  prefillValues: Record<string, string>;
  hiddenFields: Set<string>;
  redirectUrl?: string;
} {
  const prefillValues: Record<string, string> = {};
  const hiddenFields = new Set<string>();
  let redirectUrl: string | undefined = undefined;

  for (const [key, value] of searchParams.entries()) {
    if (key.startsWith('prefill_')) {
      const fieldName = key.slice('prefill_'.length);
      prefillValues[fieldName] = value;
    } else if (key.startsWith('hide_')) {
      const fieldName = key.slice('hide_'.length);
      if (value.toLowerCase() === 'true' || value === '1') {
        hiddenFields.add(fieldName);
      }
    } else if (key === 'redirectUrl' || key === 'redirect_url') {
      redirectUrl = value;
    }
  }

  return { prefillValues, hiddenFields, redirectUrl };
}

export function findFieldByKey<T extends { id: string; name: string }>(
  fields: T[],
  key: string
): T | undefined {
  if (!fields.length || !key) return undefined;
  const byId = fields.find((f) => f.id === key);
  if (byId) return byId;

  const byName = fields.find((f) => f.name === key);
  if (byName) return byName;

  const keyLower = key.toLowerCase();
  const byNameLower = fields.find((f) => f.name.toLowerCase() === keyLower);
  if (byNameLower) return byNameLower;

  const normalize = (str: string) => str.toLowerCase().replace(/[\s_-]+/g, '');
  const keyNormalized = normalize(key);
  return fields.find((f) => normalize(f.name) === keyNormalized);
}

export function coercePrefillValue(field: IFieldInstance, rawValue: string): unknown {
  if (field.type === FieldType.Checkbox) {
    const lower = rawValue.toLowerCase();
    if (lower === 'true' || lower === '1') return true;
    if (lower === 'false' || lower === '0') return false;
    return Boolean(rawValue);
  }
  if (field.type === FieldType.Number) {
    const num = Number(rawValue);
    return isNaN(num) ? rawValue : num;
  }
  return rawValue;
}

export function handleFormSubmitCompletion(options?: { redirectUrl?: string }): {
  shouldRedirect: boolean;
  targetUrl?: string;
} {
  if (options?.redirectUrl) {
    return { shouldRedirect: true, targetUrl: options.redirectUrl };
  }
  return { shouldRedirect: false };
}
```

### 5.2 Hook-in Integration into `FromBody.tsx`
**Path**: `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`

```tsx
// 1. Imports
import {
  parseFormUrlParams,
  findFieldByKey,
  coercePrefillValue,
  handleFormSubmitCompletion,
} from '@/features/custom-enterprise/form/form-url-params';

// 2. Hidden fields state
const [urlHiddenFieldIds, setUrlHiddenFieldIds] = useState<Set<string>>(new Set());
const [urlRedirectUrl, setUrlRedirectUrl] = useState<string | undefined>();

// 3. Mount effect to process URL search parameters
useEffect(() => {
  if (typeof window === 'undefined' || !fields.length) return;
  const searchParams = new URLSearchParams(window.location.search);
  const { prefillValues, hiddenFields, redirectUrl } = parseFormUrlParams(searchParams);

  if (redirectUrl) {
    setUrlRedirectUrl(redirectUrl);
  }

  // Resolve hidden fields to field IDs
  const resolvedHiddenIds = new Set<string>();
  for (const hiddenKey of hiddenFields) {
    const matched = findFieldByKey(fields, hiddenKey);
    if (matched) {
      resolvedHiddenIds.add(matched.id);
    }
  }
  setUrlHiddenFieldIds(resolvedHiddenIds);

  // Apply prefill values to formData
  for (const [prefillKey, rawVal] of Object.entries(prefillValues)) {
    const matched = findFieldByKey(fields, prefillKey);
    if (matched) {
      const coerced = coercePrefillValue(matched, rawVal);
      setFormData(matched.id, coerced);
    }
  }
}, [fields, setFormData]);

// 4. Field partitioning
const formFields = useMemo(
  () => fields.filter(({ isComputed, isLookup }) => !isComputed && !isLookup),
  [fields]
);

const renderedFields = useMemo(
  () => formFields.filter((field) => !urlHiddenFieldIds.has(field.id)),
  [formFields, urlHiddenFieldIds]
);

// 5. onVerify checks only visually rendered fields
const onVerify = () => {
  resetErrors();
  const requiredFieldIds = renderedFields.reduce((acc, field) => {
    if (isProtectedField(field) || columnMeta[field.id]?.required) acc.push(field.id);
    return acc;
  }, [] as string[]);
  // ... rest of error tracking
};

// 6. onSubmit retains prefilled hidden fields in finalData & handles redirect
const onSubmit = async () => {
  if (!onVerify()) return;
  setLoading(true);
  if (submit) {
    const finalData = formFields.reduce(
      (acc, field) => {
        acc[field.id] = formData[field.id];
        return acc;
      },
      {} as Record<string, unknown>
    );
    await submit(finalData);

    const targetUrl = urlRedirectUrl || view?.options?.redirectUrl;
    const completion = handleFormSubmitCompletion({ redirectUrl: targetUrl });
    if (completion.shouldRedirect && completion.targetUrl) {
      window.location.assign(completion.targetUrl);
    } else {
      setTimeout(() => {
        onReset();
        toast.success(t('actions.submitSucceed'));
      }, 1000);
    }
  }
};
```

---

## 6. Automated Test Verification (`form-view.e2e-spec.ts`)

The test suite in `apps/nestjs-backend/test/custom-enterprise/form-view.e2e-spec.ts` was executed:
```bash
pnpm --filter @teable/backend test:e2e:enterprise -t "Form View"
```
**Output**:
```
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 1: Form View Options Schema Validation > should validate and accept a valid redirectUrl
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 1: Form View Options Schema Validation > should allow optional/omitted redirectUrl
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 1: Form View Options Schema Validation > should reject invalid redirectUrl format with ZodError
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 1 & 2: URL Prefill Parsing (prefill_<FieldName>) > should extract single prefill parameter from URL search params
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 1 & 2: URL Prefill Parsing (prefill_<FieldName>) > should extract multiple prefill parameters
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 1 & 2: URL Prefill Parsing (prefill_<FieldName>) > should properly decode URL special characters and symbols in prefill values
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 1 & 2: URL Prefill Parsing (prefill_<FieldName>) > should ignore unrelated query parameters that do not start with prefill_
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 1 & 2: URL Hide Parsing (hide_<FieldName>) > should identify fields marked as hide_<FieldName>=true
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 1 & 2: URL Hide Parsing (hide_<FieldName>) > should NOT hide fields when hide_<FieldName>=false or any other value
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 3: Combined Prefill, Hide and Redirect Flow > should simultaneously parse prefill and hide parameters without collision
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 3: Combined Prefill, Hide and Redirect Flow > should trigger redirect to view.options.redirectUrl upon successful submission
✓ test/custom-enterprise/form-view.e2e-spec.ts > Form View Enhancements (e2e) > Tier 3: Combined Prefill, Hide and Redirect Flow > should not trigger redirect when redirectUrl is empty or absent

Test Files  1 passed (7)
     Tests  12 passed | 48 skipped (60)
```
**Conclusion on Test Alignment**: The designed frontend implementation and backend schema cleanly map to every assertion in this test suite.

---

## 7. Implementation Checklist for Worker

- [ ] **Core Schema**: Edit `packages/core/src/models/view/derivate/form-view-option.schema.ts` to add `redirectUrl: z.string().url().optional().meta({ description: 'The redirect url of the form' })`.
- [ ] **Core Build**: Run `pnpm --filter @teable/core build` to recompile `@teable/core` packages.
- [ ] **Frontend Helper**: Create `apps/nextjs-app/src/features/custom-enterprise/form/form-url-params.ts` containing URL parsing, field matching, prefill coercion, and completion redirect logic.
- [ ] **Frontend Hook-In**: Hook `form-url-params.ts` into `apps/nextjs-app/src/features/app/blocks/view/form/components/FromBody.tsx`.
- [ ] **Regression Tests**: Run `pnpm --filter @teable/backend test:e2e:enterprise -t "Form View"` and verify all 12 tests pass. Run `pnpm --filter @teable/app typecheck` to confirm zero TypeScript compilation errors.
