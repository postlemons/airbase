import { FieldType } from '@teable/core';
import type { IFieldInstance } from '@teable/sdk/model';
import { describe, it, expect } from 'vitest';
import {
  parseFormUrlParams,
  findFieldByKey,
  coercePrefillValue,
  isValidRedirectUrl,
  isSafeRelativeUrl,
  handleFormSubmitCompletion,
  buildFormPrefillUrl,
} from './form-url-params';
import { useFormSettingsStore } from '@/features/app/blocks/view/form/store/useFormSettingsStore';


describe('Form View Enhancements - Standalone Adversarial Test Suite', () => {
  // Sample test field definitions
  const mockFields = [
    { id: 'fldTitle001', name: 'Title', type: FieldType.SingleLineText },
    { id: 'fldFullName002', name: 'Full Name', type: FieldType.SingleLineText },
    { id: 'fldUserEmail003', name: 'User_Email', type: FieldType.SingleLineText },
    { id: 'fldDept004', name: 'Department-Code', type: FieldType.SingleLineText },
    { id: 'fldNotes005', name: 'Special Notes & Details', type: FieldType.LongText },
    { id: 'fldActive006', name: 'Is Active', type: FieldType.Checkbox },
    { id: 'fldQuantity007', name: 'Item Quantity', type: FieldType.Number },
    { id: 'fldSlugCollision', name: 'first-name', type: FieldType.SingleLineText },
    { id: 'fldExactCollision', name: 'First Name', type: FieldType.SingleLineText },
    { id: 'fldIdCollision', name: 'CustomField', type: FieldType.SingleLineText },
  ] as unknown as IFieldInstance[];

  describe('1. Field Matching Hierarchy (findFieldByKey)', () => {
    it('Tier 1: matches strictly by exact Field ID', () => {
      const matched = findFieldByKey(mockFields, 'fldTitle001');
      expect(matched).toBeDefined();
      expect(matched?.id).toBe('fldTitle001');
      expect(matched?.name).toBe('Title');
    });

    it('Tier 2: matches strictly by exact Field Name', () => {
      const matched = findFieldByKey(mockFields, 'Full Name');
      expect(matched).toBeDefined();
      expect(matched?.id).toBe('fldFullName002');
    });

    it('Tier 3: matches case-insensitively by Field Name', () => {
      const upper = findFieldByKey(mockFields, 'FULL NAME');
      expect(upper?.id).toBe('fldFullName002');

      const lower = findFieldByKey(mockFields, 'full name');
      expect(lower?.id).toBe('fldFullName002');

      const mixed = findFieldByKey(mockFields, 'fUlL nAmE');
      expect(mixed?.id).toBe('fldFullName002');
    });

    it('Tier 4: matches normalized slug (stripping spaces, underscores, and hyphens)', () => {
      // "User_Email" matched by "useremail", "user-email", "user email"
      expect(findFieldByKey(mockFields, 'useremail')?.id).toBe('fldUserEmail003');
      expect(findFieldByKey(mockFields, 'user-email')?.id).toBe('fldUserEmail003');
      expect(findFieldByKey(mockFields, 'user email')?.id).toBe('fldUserEmail003');
      expect(findFieldByKey(mockFields, 'USER_EMAIL')?.id).toBe('fldUserEmail003');

      // "Department-Code" matched by "departmentcode", "department_code", "Department Code"
      expect(findFieldByKey(mockFields, 'departmentcode')?.id).toBe('fldDept004');
      expect(findFieldByKey(mockFields, 'department_code')?.id).toBe('fldDept004');
      expect(findFieldByKey(mockFields, 'Department Code')?.id).toBe('fldDept004');

      // Multiple underscores and hyphens in search query
      expect(findFieldByKey(mockFields, 'item__quantity')?.id).toBe('fldQuantity007');
      expect(findFieldByKey(mockFields, 'item--quantity')?.id).toBe('fldQuantity007');
      expect(findFieldByKey(mockFields, '  item  quantity  ')?.id).toBe('fldQuantity007');
    });

    it('Precedence Order: Exact ID takes precedence over Name match', () => {
      const fieldsWithIdCollision = [
        { id: 'Title', name: 'Something Else', type: FieldType.SingleLineText },
        { id: 'fldOther', name: 'Title', type: FieldType.SingleLineText },
      ] as unknown as IFieldInstance[];

      // Key "Title" matches id: 'Title' first (Tier 1)
      const matched = findFieldByKey(fieldsWithIdCollision, 'Title');
      expect(matched?.id).toBe('Title');
    });

    it('Precedence Order: Exact Name takes precedence over case-insensitive match', () => {
      const fieldsWithCase = [
        { id: 'fldLower', name: 'code', type: FieldType.SingleLineText },
        { id: 'fldUpper', name: 'CODE', type: FieldType.SingleLineText },
      ] as unknown as IFieldInstance[];

      expect(findFieldByKey(fieldsWithCase, 'code')?.id).toBe('fldLower');
      expect(findFieldByKey(fieldsWithCase, 'CODE')?.id).toBe('fldUpper');
    });

    it('Precedence Order: Exact Name takes precedence over normalized slug match', () => {
      // mockFields has both 'first-name' and 'First Name'
      const matchedExact = findFieldByKey(mockFields, 'First Name');
      expect(matchedExact?.id).toBe('fldExactCollision');

      const matchedHyphen = findFieldByKey(mockFields, 'first-name');
      expect(matchedHyphen?.id).toBe('fldSlugCollision');
    });

    it('Edge cases: handles empty strings, null, non-existent keys gracefully', () => {
      expect(findFieldByKey(mockFields, '')).toBeUndefined();
      expect(findFieldByKey([], 'fldTitle001')).toBeUndefined();
      expect(findFieldByKey(mockFields, 'non_existent_field_key_12345')).toBeUndefined();
    });
  });

  describe('2. URL Parameter Parsing (parseFormUrlParams)', () => {
    it('parses prefill parameters with standard and special characters', () => {
      const params = new URLSearchParams(
        'prefill_Title=Senior%20Software%20Engineer&prefill_Item_Quantity=50&prefill_Is_Active=true'
      );
      const { prefillValues } = parseFormUrlParams(params);

      expect(prefillValues['Title']).toBe('Senior Software Engineer');
      expect(prefillValues['Item_Quantity']).toBe('50');
      expect(prefillValues['Is_Active']).toBe('true');
    });

    it('parses hide parameters with true, 1, and case variations', () => {
      const params = new URLSearchParams(
        'hide_Title=true&hide_FullName=1&hide_Department=TRUE&hide_UserEmail=True&hide_Notes=false&hide_Quantity=0&hide_Other=random'
      );
      const { hiddenFields } = parseFormUrlParams(params);

      expect(hiddenFields.has('Title')).toBe(true);
      expect(hiddenFields.has('FullName')).toBe(true);
      expect(hiddenFields.has('Department')).toBe(true);
      expect(hiddenFields.has('UserEmail')).toBe(true);
      expect(hiddenFields.has('Notes')).toBe(false);
      expect(hiddenFields.has('Quantity')).toBe(false);
      expect(hiddenFields.has('Other')).toBe(false);
      expect(hiddenFields.size).toBe(4);
    });

    it('parses redirectUrl from query parameters (both redirectUrl and redirect_url)', () => {
      const paramsCamel = new URLSearchParams('redirectUrl=https%3A%2F%2Fcompany.com%2Fthankyou');
      expect(parseFormUrlParams(paramsCamel).redirectUrl).toBe('https://company.com/thankyou');

      const paramsSnake = new URLSearchParams('redirect_url=https%3A%2F%2Fcompany.com%2Fdone');
      expect(parseFormUrlParams(paramsSnake).redirectUrl).toBe('https://company.com/done');
    });

    it('ignores unrelated query parameters and parameter prefixes', () => {
      const params = new URLSearchParams(
        'utm_source=email&utm_campaign=winter&pref=123&hideme=true&theme=dark'
      );
      const { prefillValues, hiddenFields, redirectUrl } = parseFormUrlParams(params);

      expect(Object.keys(prefillValues).length).toBe(0);
      expect(hiddenFields.size).toBe(0);
      expect(redirectUrl).toBeUndefined();
    });
  });

  describe('3. Prefill Value Coercion (coercePrefillValue)', () => {
    it('coerces Checkbox field values properly', () => {
      const checkboxField = mockFields.find((f) => f.type === FieldType.Checkbox)!;

      expect(coercePrefillValue(checkboxField, 'true')).toBe(true);
      expect(coercePrefillValue(checkboxField, 'TRUE')).toBe(true);
      expect(coercePrefillValue(checkboxField, '1')).toBe(true);
      expect(coercePrefillValue(checkboxField, 'false')).toBe(false);
      expect(coercePrefillValue(checkboxField, 'FALSE')).toBe(false);
      expect(coercePrefillValue(checkboxField, '0')).toBe(false);
      expect(coercePrefillValue(checkboxField, '')).toBe(false);
    });

    it('coerces Number field values properly', () => {
      const numberField = mockFields.find((f) => f.type === FieldType.Number)!;

      expect(coercePrefillValue(numberField, '42')).toBe(42);
      expect(coercePrefillValue(numberField, '-15.75')).toBe(-15.75);
      expect(coercePrefillValue(numberField, '0')).toBe(0);
      // Non-numeric strings should fall back to raw string without throwing
      expect(coercePrefillValue(numberField, 'not-a-number')).toBe('not-a-number');
    });

    it('preserves text and other field values as strings', () => {
      const textField = mockFields.find((f) => f.type === FieldType.SingleLineText)!;
      expect(coercePrefillValue(textField, 'Hello World')).toBe('Hello World');
      expect(coercePrefillValue(textField, 'true')).toBe('true');
      expect(coercePrefillValue(textField, '123')).toBe('123');
    });
  });

  describe('4. Redirect URL Validation & Security (isValidRedirectUrl)', () => {
    it('accepts valid HTTP and HTTPS URLs', () => {
      expect(isValidRedirectUrl('https://example.com')).toBe(true);
      expect(isValidRedirectUrl('https://example.com/confirmation?status=ok#done')).toBe(true);
      expect(isValidRedirectUrl('http://localhost:3000/thank-you')).toBe(true);
      expect(isValidRedirectUrl('http://192.168.1.100:8080/callback')).toBe(true);
    });

    it('rejects XSS and malicious pseudo-protocols', () => {
      // JavaScript execution vectors
      expect(isValidRedirectUrl('javascript:alert(document.cookie)')).toBe(false);
      expect(isValidRedirectUrl('javascript://alert(1)')).toBe(false);
      expect(isValidRedirectUrl('JAVASCRIPT:alert(1)')).toBe(false);

      // Data URI injection vectors
      expect(isValidRedirectUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
      expect(isValidRedirectUrl('data:application/json;base64,eyJhIjoxfQ==')).toBe(false);

      // VBScript / File / FTP protocols
      expect(isValidRedirectUrl('vbscript:msgbox("test")')).toBe(false);
      expect(isValidRedirectUrl('file:///etc/passwd')).toBe(false);
      expect(isValidRedirectUrl('ftp://ftp.server.com/upload')).toBe(false);
    });

    it('rejects malformed URLs, empty strings, and protocol-relative URLs', () => {
      expect(isValidRedirectUrl('not-a-url')).toBe(false);
      expect(isValidRedirectUrl('')).toBe(false);
      expect(isValidRedirectUrl('   ')).toBe(false);
      expect(isValidRedirectUrl('//evil.com/phish')).toBe(false);
      expect(isValidRedirectUrl('/\\evil.com')).toBe(false);
      expect(isValidRedirectUrl('/relative/path/only', false)).toBe(false);
    });

    it('identifies safe relative URLs and blocks protocol-relative escapes', () => {
      expect(isSafeRelativeUrl('/submitted')).toBe(true);
      expect(isSafeRelativeUrl('/dashboard?status=done#top')).toBe(true);
      expect(isSafeRelativeUrl('//evil.com')).toBe(false);
      expect(isSafeRelativeUrl('/\\evil.com')).toBe(false);
      expect(isSafeRelativeUrl('https://evil.com')).toBe(false);
      expect(isSafeRelativeUrl('')).toBe(false);
    });

    it('accepts safe relative URLs when allowRelative is true', () => {
      expect(isValidRedirectUrl('/submitted', true)).toBe(true);
      expect(isValidRedirectUrl('/app/base123', true)).toBe(true);
      expect(isValidRedirectUrl('//evil.com', true)).toBe(false);
    });
  });

  describe('5. Form Submit Completion Flow (handleFormSubmitCompletion)', () => {
    it('signals redirection when a valid HTTP/HTTPS URL is supplied', () => {
      const result = handleFormSubmitCompletion({
        redirectUrl: 'https://company.org/success?id=123',
      });
      expect(result.shouldRedirect).toBe(true);
      expect(result.targetUrl).toBe('https://company.org/success?id=123');
    });

    it('signals redirection when a safe relative URL is supplied', () => {
      const result = handleFormSubmitCompletion({
        redirectUrl: '/submitted?status=success',
      });
      expect(result.shouldRedirect).toBe(true);
      expect(result.targetUrl).toBe('/submitted?status=success');
    });

    it('safely disables redirection when a malicious URL is supplied', () => {
      const result = handleFormSubmitCompletion({
        redirectUrl: 'javascript:alert(1)',
      });
      expect(result.shouldRedirect).toBe(false);
      expect(result.targetUrl).toBeUndefined();
    });

    it('safely disables redirection when redirectUrl is missing or empty', () => {
      expect(handleFormSubmitCompletion(undefined).shouldRedirect).toBe(false);
      expect(handleFormSubmitCompletion({}).shouldRedirect).toBe(false);
      expect(handleFormSubmitCompletion({ redirectUrl: '' }).shouldRedirect).toBe(false);
    });
  });

  describe('6. Payload Integrity & Visual Hiding Simulation (FromBody Flow)', () => {
    /**
     * Simulates the exact state machine in FromBody.tsx:
     * - fields parsed from URL params
     * - urlHiddenFieldIds excluded from renderedFields
     * - finalData aggregated from formFields (all editable fields)
     */
    it('visually excludes hide_<FieldName>=true fields while submitting their prefilled values in finalData', () => {
      const fields = [
        {
          id: 'fld_title',
          name: 'Lead Title',
          type: FieldType.SingleLineText,
          isComputed: false,
          isLookup: false,
        },
        {
          id: 'fld_campaign',
          name: 'UTM Campaign',
          type: FieldType.SingleLineText,
          isComputed: false,
          isLookup: false,
        },
        {
          id: 'fld_source',
          name: 'Lead Source',
          type: FieldType.SingleLineText,
          isComputed: false,
          isLookup: false,
        },
        {
          id: 'fld_budget',
          name: 'Estimated Budget',
          type: FieldType.Number,
          isComputed: false,
          isLookup: false,
        },
      ] as unknown as IFieldInstance[];

      // URL parameters:
      // - Lead Title: visible, prefilled
      // - UTM Campaign: HIDDEN, prefilled via slug "utm_campaign"
      // - Lead Source: HIDDEN, prefilled via exact name "Lead Source"
      // - Estimated Budget: visible, not prefilled
      const searchParams = new URLSearchParams(
        'prefill_lead_title=Acme%20Deal&prefill_utm_campaign=Fall2026&hide_utm_campaign=true&prefill_Lead%20Source=PartnerReferral&hide_Lead%20Source=true'
      );

      const { prefillValues, hiddenFields } = parseFormUrlParams(searchParams);

      // 1. Resolve hidden IDs (mirrors FromBody.tsx line 59-66)
      const resolvedHiddenIds = new Set<string>();
      for (const hiddenKey of hiddenFields) {
        const matched = findFieldByKey(fields, hiddenKey);
        if (matched) {
          resolvedHiddenIds.add(matched.id);
        }
      }

      expect(resolvedHiddenIds.has('fld_campaign')).toBe(true);
      expect(resolvedHiddenIds.has('fld_source')).toBe(true);
      expect(resolvedHiddenIds.has('fld_title')).toBe(false);
      expect(resolvedHiddenIds.has('fld_budget')).toBe(false);

      // 2. Populate formData with coerced prefill values (mirrors FromBody.tsx line 68-74)
      const formData: Record<string, unknown> = {};
      for (const [prefillKey, rawVal] of Object.entries(prefillValues)) {
        const matched = findFieldByKey(fields, prefillKey);
        if (matched) {
          formData[matched.id] = coercePrefillValue(matched, rawVal);
        }
      }

      expect(formData['fld_title']).toBe('Acme Deal');
      expect(formData['fld_campaign']).toBe('Fall2026');
      expect(formData['fld_source']).toBe('PartnerReferral');

      // 3. Compute formFields and renderedFields (mirrors FromBody.tsx line 77-85)
      const formFields = fields.filter(({ isComputed, isLookup }) => !isComputed && !isLookup);
      const renderedFields = formFields.filter((field) => !resolvedHiddenIds.has(field.id));

      // Visual verification: Rendered inputs in the DOM omit the hidden fields!
      const renderedFieldIds = renderedFields.map((f) => f.id);
      expect(renderedFieldIds).toContain('fld_title');
      expect(renderedFieldIds).toContain('fld_budget');
      expect(renderedFieldIds).not.toContain('fld_campaign');
      expect(renderedFieldIds).not.toContain('fld_source');
      expect(renderedFields.length).toBe(2);

      // User interacts with rendered inputs and fills budget
      formData['fld_budget'] = 50000;

      // 4. Submission payload construction (mirrors FromBody.tsx line 158-164)
      const finalData = formFields.reduce(
        (acc, field) => {
          acc[field.id] = formData[field.id];
          return acc;
        },
        {} as Record<string, unknown>
      );

      // Payload Integrity Verification:
      // Even though fld_campaign and fld_source were visually omitted from the DOM,
      // their prefilled values ARE preserved and submitted to the backend!
      expect(finalData).toEqual({
        fld_title: 'Acme Deal',
        fld_campaign: 'Fall2026',
        fld_source: 'PartnerReferral',
        fld_budget: 50000,
      });
    });

    it('ensures hidden fields that are required in columnMeta do not block form verification', () => {
      const fields = [
        {
          id: 'fld_req_hidden',
          name: 'System Secret',
          type: FieldType.SingleLineText,
          isComputed: false,
          isLookup: false,
        },
        {
          id: 'fld_req_visible',
          name: 'User Notes',
          type: FieldType.SingleLineText,
          isComputed: false,
          isLookup: false,
        },
      ] as unknown as IFieldInstance[];

      const columnMeta: Record<string, { required?: boolean }> = {
        fld_req_hidden: { required: true },
        fld_req_visible: { required: true },
      };

      const searchParams = new URLSearchParams('hide_System%20Secret=true');
      const { hiddenFields } = parseFormUrlParams(searchParams);

      const resolvedHiddenIds = new Set<string>();
      for (const hiddenKey of hiddenFields) {
        const matched = findFieldByKey(fields, hiddenKey);
        if (matched) resolvedHiddenIds.add(matched.id);
      }

      const formFields = fields.filter(({ isComputed, isLookup }) => !isComputed && !isLookup);
      const renderedFields = formFields.filter((field) => !resolvedHiddenIds.has(field.id));

      // onVerify in FromBody.tsx evaluates requiredFieldIds ONLY on renderedFields:
      const requiredFieldIds = renderedFields.reduce((acc, field) => {
        if (columnMeta[field.id]?.required) acc.push(field.id);
        return acc;
      }, [] as string[]);

      // fld_req_hidden is NOT in requiredFieldIds, so it will not cause client-side validation errors
      expect(requiredFieldIds).toEqual(['fld_req_visible']);
    });
  });

  describe('6. Airtable-Style URL Prefill Builder (buildFormPrefillUrl)', () => {
    it('constructs a share URL with single prefill parameter', () => {
      const url = buildFormPrefillUrl('https://app.teable.io/share/v100', [
        { fieldKey: 'Email', value: 'alice@example.com' },
      ]);
      expect(url).toContain('prefill_Email=alice%40example.com');
    });

    it('constructs a share URL with multiple parameters and hide flags', () => {
      const url = buildFormPrefillUrl('https://app.teable.io/share/v100', [
        { fieldKey: 'First Name', value: 'Alice' },
        { fieldKey: 'Role', value: 'Admin', hide: true },
      ]);
      expect(url).toContain('prefill_First+Name=Alice');
      expect(url).toContain('prefill_Role=Admin');
      expect(url).toContain('hide_Role=true');
    });

    it('handles relative base paths gracefully', () => {
      const url = buildFormPrefillUrl('/share/abc', [
        { fieldKey: 'Status', value: 'Approved' },
      ]);
      expect(url).toContain('prefill_Status=Approved');
    });
  });

  describe('7. Form Settings Side Panel Store (useFormSettingsStore)', () => {
    it('manages side panel open/close state', () => {
      const { setOpen, toggleOpen } = useFormSettingsStore.getState();
      setOpen(true);
      expect(useFormSettingsStore.getState().isOpen).toBe(true);
      toggleOpen();
      expect(useFormSettingsStore.getState().isOpen).toBe(false);
      toggleOpen();
      expect(useFormSettingsStore.getState().isOpen).toBe(true);
    });

    it('switches to field inspector tab when field is selected', () => {
      const { setSelectedFieldId, setActiveTab } = useFormSettingsStore.getState();
      setActiveTab('form');
      expect(useFormSettingsStore.getState().activeTab).toBe('form');

      setSelectedFieldId('fld_test_123');
      expect(useFormSettingsStore.getState().selectedFieldId).toBe('fld_test_123');
      expect(useFormSettingsStore.getState().activeTab).toBe('field');

      setSelectedFieldId(null);
      expect(useFormSettingsStore.getState().selectedFieldId).toBeNull();
      expect(useFormSettingsStore.getState().activeTab).toBe('form');
    });
  });
});

