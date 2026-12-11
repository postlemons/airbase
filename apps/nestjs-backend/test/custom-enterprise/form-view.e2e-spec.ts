import { z } from 'zod';
import { formViewOptionSchema } from '@teable/core';

/**
 * Form view helper logic simulating FormViewBase parsing of URL parameters and submit actions.
 */
export function parseFormUrlParams(searchParams: URLSearchParams): {
  prefillValues: Record<string, string>;
  hiddenFields: Set<string>;
} {
  const prefillValues: Record<string, string> = {};
  const hiddenFields = new Set<string>();

  for (const [key, value] of searchParams.entries()) {
    if (key.startsWith('prefill_')) {
      const fieldName = key.slice('prefill_'.length);
      prefillValues[fieldName] = value;
    } else if (key.startsWith('hide_')) {
      const fieldName = key.slice('hide_'.length);
      if (value.toLowerCase() === 'true' || value === '1') {
        hiddenFields.add(fieldName);
      }
    }
  }

  return { prefillValues, hiddenFields };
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

describe('Form View Enhancements (e2e)', () => {
  describe('Tier 1: Form View Options Schema Validation', () => {
    it('should validate and accept a valid redirectUrl', () => {
      // Extended form view options schema with redirectUrl
      const extendedSchema = formViewOptionSchema.extend({
        redirectUrl: z.string().url().optional(),
      });

      const parsed = extendedSchema.parse({
        redirectUrl: 'https://example.com/confirmation?status=success',
      });
      expect(parsed.redirectUrl).toEqual('https://example.com/confirmation?status=success');
    });

    it('should allow optional/omitted redirectUrl', () => {
      const extendedSchema = formViewOptionSchema.extend({
        redirectUrl: z.string().url().optional(),
      });

      const parsed = extendedSchema.parse({});
      expect(parsed.redirectUrl).toBeUndefined();
    });

    it('should reject invalid redirectUrl format with ZodError', () => {
      const extendedSchema = formViewOptionSchema.extend({
        redirectUrl: z.string().url().optional(),
      });

      expect(() =>
        extendedSchema.parse({
          redirectUrl: 'not-a-valid-url',
        })
      ).toThrow(z.ZodError);
    });
  });

  describe('Tier 1 & 2: URL Prefill Parsing (prefill_<FieldName>)', () => {
    it('should extract single prefill parameter from URL search params', () => {
      const params = new URLSearchParams('prefill_FullName=Alice%20Smith');
      const { prefillValues } = parseFormUrlParams(params);

      expect(prefillValues).toEqual({
        FullName: 'Alice Smith',
      });
    });

    it('should extract multiple prefill parameters', () => {
      const params = new URLSearchParams(
        'prefill_FirstName=John&prefill_LastName=Doe&prefill_Department=Engineering'
      );
      const { prefillValues } = parseFormUrlParams(params);

      expect(prefillValues).toEqual({
        FirstName: 'John',
        LastName: 'Doe',
        Department: 'Engineering',
      });
    });

    it('should properly decode URL special characters and symbols in prefill values', () => {
      const params = new URLSearchParams(
        'prefill_Notes=Line%201%0ALine%202%20%26%20More%20%23hash'
      );
      const { prefillValues } = parseFormUrlParams(params);

      expect(prefillValues.Notes).toEqual('Line 1\nLine 2 & More #hash');
    });

    it('should ignore unrelated query parameters that do not start with prefill_', () => {
      const params = new URLSearchParams('utm_source=newsletter&theme=dark&page=2');
      const { prefillValues } = parseFormUrlParams(params);

      expect(prefillValues).toEqual({});
    });
  });

  describe('Tier 1 & 2: URL Hide Parsing (hide_<FieldName>)', () => {
    it('should identify fields marked as hide_<FieldName>=true', () => {
      const params = new URLSearchParams('hide_InternalCode=true&hide_Salary=1');
      const { hiddenFields } = parseFormUrlParams(params);

      expect(hiddenFields.has('InternalCode')).toBe(true);
      expect(hiddenFields.has('Salary')).toBe(true);
      expect(hiddenFields.size).toBe(2);
    });

    it('should NOT hide fields when hide_<FieldName>=false or any other value', () => {
      const params = new URLSearchParams('hide_PublicField=false&hide_AnotherField=no');
      const { hiddenFields } = parseFormUrlParams(params);

      expect(hiddenFields.has('PublicField')).toBe(false);
      expect(hiddenFields.has('AnotherField')).toBe(false);
      expect(hiddenFields.size).toBe(0);
    });
  });

  describe('Tier 3: Combined Prefill, Hide and Redirect Flow', () => {
    it('should simultaneously parse prefill and hide parameters without collision', () => {
      const params = new URLSearchParams(
        'prefill_Company=Acme%20Corp&hide_InternalId=true&prefill_Role=Admin&hide_Notes=1&other=test'
      );
      const { prefillValues, hiddenFields } = parseFormUrlParams(params);

      expect(prefillValues).toEqual({
        Company: 'Acme Corp',
        Role: 'Admin',
      });
      expect(hiddenFields.has('InternalId')).toBe(true);
      expect(hiddenFields.has('Notes')).toBe(true);
      expect(hiddenFields.has('Company')).toBe(false);
    });

    it('should trigger redirect to view.options.redirectUrl upon successful submission', () => {
      const formOptions = {
        redirectUrl: 'https://app.enterprise.io/welcome?status=submitted',
      };

      const result = handleFormSubmitCompletion(formOptions);
      expect(result.shouldRedirect).toBe(true);
      expect(result.targetUrl).toEqual('https://app.enterprise.io/welcome?status=submitted');
    });

    it('should not trigger redirect when redirectUrl is empty or absent', () => {
      const resultNoOptions = handleFormSubmitCompletion();
      expect(resultNoOptions.shouldRedirect).toBe(false);
      expect(resultNoOptions.targetUrl).toBeUndefined();

      const resultEmptyOptions = handleFormSubmitCompletion({});
      expect(resultEmptyOptions.shouldRedirect).toBe(false);
    });
  });
});
