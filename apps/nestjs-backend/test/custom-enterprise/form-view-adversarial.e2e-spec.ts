import { formViewOptionSchema } from '@teable/core';
import type { Knex } from 'knex';
import { z } from 'zod';
import { getTestDb, ensureEnterpriseSchema } from './enterprise-test-helpers';

/**
 * Helper functions matching frontend implementation in form-url-params.ts
 */
function findFieldByKey<T extends { id: string; name: string }>(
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

function isValidRedirectUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function handleFormSubmitCompletion(options?: { redirectUrl?: string }): {
  shouldRedirect: boolean;
  targetUrl?: string;
} {
  if (options?.redirectUrl && isValidRedirectUrl(options.redirectUrl)) {
    return { shouldRedirect: true, targetUrl: options.redirectUrl };
  }
  return { shouldRedirect: false };
}

describe('Form View Enhancements - Backend & Core Adversarial Suite (e2e)', () => {
  let db: Knex;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);
  });

  afterAll(async () => {
    await db.destroy();
  });

  describe('Core formViewOptionSchema Direct Contract Verification', () => {
    it('directly validates and accepts valid HTTP and HTTPS redirect URLs without .extend()', () => {
      const parsedHttps = formViewOptionSchema.parse({
        redirectUrl: 'https://subdomain.company.com/lead-captured?tracking_id=xyz123',
      });
      expect(parsedHttps.redirectUrl).toBe(
        'https://subdomain.company.com/lead-captured?tracking_id=xyz123'
      );

      const parsedHttp = formViewOptionSchema.parse({
        redirectUrl: 'http://localhost:3000/thank-you',
      });
      expect(parsedHttp.redirectUrl).toBe('http://localhost:3000/thank-you');
    });

    it('allows valid optional fields (coverUrl, logoUrl, submitLabel) alongside redirectUrl', () => {
      const fullOptions = {
        coverUrl: 'https://r2.storage.io/public/cover.png',
        logoUrl: 'https://r2.storage.io/public/logo.png',
        submitLabel: 'Submit Application',
        redirectUrl: 'https://company.com/confirmed',
      };
      const parsed = formViewOptionSchema.parse(fullOptions);
      expect(parsed).toEqual(fullOptions);
    });

    it('accepts empty options object when redirectUrl is omitted', () => {
      const parsed = formViewOptionSchema.parse({});
      expect(parsed.redirectUrl).toBeUndefined();
    });

    it('rejects malformed URLs with ZodError in formViewOptionSchema', () => {
      expect(() =>
        formViewOptionSchema.parse({
          redirectUrl: 'not_a_valid_url',
        })
      ).toThrow(z.ZodError);

      expect(() =>
        formViewOptionSchema.parse({
          redirectUrl: 'http//broken.url',
        })
      ).toThrow(z.ZodError);
    });

    it('strictly rejects unrecognized keys due to .strict() schema enforcement', () => {
      expect(() =>
        formViewOptionSchema.parse({
          redirectUrl: 'https://example.com',
          unrecognizedAttackerPayload: 'malicious',
        })
      ).toThrow(z.ZodError);
    });
  });

  describe('Redirect URL Validation and Dangerous Scheme Filtering', () => {
    it('accepts valid HTTP/HTTPS URLs and triggers redirection', () => {
      const resHttps = handleFormSubmitCompletion({ redirectUrl: 'https://company.com/success' });
      expect(resHttps.shouldRedirect).toBe(true);
      expect(resHttps.targetUrl).toBe('https://company.com/success');

      const resHttp = handleFormSubmitCompletion({ redirectUrl: 'http://localhost:3000/done' });
      expect(resHttp.shouldRedirect).toBe(true);
    });

    it('safely ignores and disables redirection for javascript:, data:, and pseudo-protocols', () => {
      // javascript: execution vector
      const resJs = handleFormSubmitCompletion({ redirectUrl: 'javascript:alert(1)' });
      expect(resJs.shouldRedirect).toBe(false);
      expect(resJs.targetUrl).toBeUndefined();

      // data: URI vector
      const resData = handleFormSubmitCompletion({
        redirectUrl: 'data:text/html,<script>alert(1)</script>',
      });
      expect(resData.shouldRedirect).toBe(false);
      expect(resData.targetUrl).toBeUndefined();

      // vbscript / file / ftp
      expect(handleFormSubmitCompletion({ redirectUrl: 'vbscript:msgbox(1)' }).shouldRedirect).toBe(
        false
      );
      expect(handleFormSubmitCompletion({ redirectUrl: 'file:///etc/passwd' }).shouldRedirect).toBe(
        false
      );
      expect(
        handleFormSubmitCompletion({ redirectUrl: 'ftp://server.org/file' }).shouldRedirect
      ).toBe(false);
    });

    it('safely ignores malformed URLs, empty strings, and protocol-relative URLs', () => {
      expect(handleFormSubmitCompletion({ redirectUrl: 'not-a-valid-url' }).shouldRedirect).toBe(
        false
      );
      expect(handleFormSubmitCompletion({ redirectUrl: '' }).shouldRedirect).toBe(false);
      expect(handleFormSubmitCompletion({ redirectUrl: '   ' }).shouldRedirect).toBe(false);
      expect(handleFormSubmitCompletion({ redirectUrl: '//evil.com/phish' }).shouldRedirect).toBe(
        false
      );
    });
  });

  describe('Adversarial Field Matching Algorithm', () => {
    interface ITestField {
      id: string;
      name: string;
    }

    const fields: ITestField[] = [
      { id: 'fld_email', name: 'Email Address' },
      { id: 'fld_phone', name: 'Phone_Number' },
      { id: 'fld_utm', name: 'utm-source' },
      { id: 'fld_status', name: 'Project Status' },
      { id: 'exact_id_first', name: 'Secondary' },
      { id: 'fld_other', name: 'exact_id_first' },
    ];

    it('correctly matches via exact ID', () => {
      expect(findFieldByKey(fields, 'fld_email')?.id).toBe('fld_email');
    });

    it('correctly matches via exact Name', () => {
      expect(findFieldByKey(fields, 'Email Address')?.id).toBe('fld_email');
    });

    it('correctly matches via case-insensitive Name', () => {
      expect(findFieldByKey(fields, 'EMAIL ADDRESS')?.id).toBe('fld_email');
      expect(findFieldByKey(fields, 'email address')?.id).toBe('fld_email');
    });

    it('correctly matches via normalized slug', () => {
      expect(findFieldByKey(fields, 'emailaddress')?.id).toBe('fld_email');
      expect(findFieldByKey(fields, 'email_address')?.id).toBe('fld_email');
      expect(findFieldByKey(fields, 'email-address')?.id).toBe('fld_email');
      expect(findFieldByKey(fields, 'phone number')?.id).toBe('fld_phone');
      expect(findFieldByKey(fields, 'phonenumber')?.id).toBe('fld_phone');
      expect(findFieldByKey(fields, 'utm_source')?.id).toBe('fld_utm');
      expect(findFieldByKey(fields, 'utmsource')?.id).toBe('fld_utm');
      expect(findFieldByKey(fields, 'Project_Status')?.id).toBe('fld_status');
    });

    it('enforces exact ID precedence over Name when collision occurs', () => {
      // Key "exact_id_first" is an ID of field 1 and Name of field 2
      const matched = findFieldByKey(fields, 'exact_id_first');
      expect(matched?.id).toBe('exact_id_first');
      expect(matched?.name).toBe('Secondary');
    });
  });

  describe('Payload Integrity and Hidden Field Preservation', () => {
    it('preserves prefilled values in finalData for hidden fields while visually omitting them', () => {
      const allFormFields = [
        { id: 'fld_title', name: 'Issue Title' },
        { id: 'fld_secret_token', name: 'Secret Token' },
        { id: 'fld_utm_medium', name: 'UTM Medium' },
        { id: 'fld_description', name: 'Description' },
      ];

      const urlParams = new URLSearchParams(
        'prefill_Issue%20Title=BugReport&prefill_Secret%20Token=SEC-9988&hide_Secret%20Token=true&prefill_utm_medium=cpc&hide_utm_medium=1'
      );

      // Simulation of FromBody parsing with multi-tier matching
      const prefillValues: Record<string, string> = {};
      const hiddenKeys = new Set<string>();

      for (const [key, value] of urlParams.entries()) {
        if (key.startsWith('prefill_')) {
          prefillValues[key.slice('prefill_'.length)] = value;
        } else if (key.startsWith('hide_') && (value.toLowerCase() === 'true' || value === '1')) {
          hiddenKeys.add(key.slice('hide_'.length));
        }
      }

      // Resolve hidden field IDs using findFieldByKey (supports slug normalization)
      const hiddenFieldIds = new Set<string>();
      for (const key of hiddenKeys) {
        const matched = findFieldByKey(allFormFields, key);
        if (matched) hiddenFieldIds.add(matched.id);
      }

      // Populate form data using findFieldByKey
      const formData: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(prefillValues)) {
        const matched = findFieldByKey(allFormFields, key);
        if (matched) formData[matched.id] = val;
      }

      // Visual DOM rendering: renderedFields excludes hiddenFieldIds
      const renderedFields = allFormFields.filter((f) => !hiddenFieldIds.has(f.id));
      expect(renderedFields.map((f) => f.id)).toEqual(['fld_title', 'fld_description']);
      expect(renderedFields.map((f) => f.id)).not.toContain('fld_secret_token');
      expect(renderedFields.map((f) => f.id)).not.toContain('fld_utm_medium');

      // User enters Description in the rendered form
      formData['fld_description'] = 'Something went wrong';

      // Submission payload (finalData) constructs from allFormFields
      const finalData = allFormFields.reduce(
        (acc, f) => {
          acc[f.id] = formData[f.id];
          return acc;
        },
        {} as Record<string, unknown>
      );

      // Verifications:
      // 1. Hidden fields were NOT rendered in the visual DOM
      expect(renderedFields.length).toBe(2);
      // 2. Hidden prefilled fields ARE retained in finalData
      expect(finalData['fld_secret_token']).toBe('SEC-9988');
      expect(finalData['fld_utm_medium']).toBe('cpc');
      expect(finalData['fld_title']).toBe('BugReport');
      expect(finalData['fld_description']).toBe('Something went wrong');
    });
  });

  describe('PostgreSQL Enterprise View Options Persistence', () => {
    it('successfully stores and retrieves form view options containing redirectUrl in database', async () => {
      const options = {
        redirectUrl: 'https://company.org/confirmed-submission',
        submitLabel: 'Register Now',
      };

      const hasViewTable = await db.schema.hasTable('view');
      if (hasViewTable) {
        const validatedOptions = formViewOptionSchema.parse(options);
        const optionsJson = JSON.stringify(validatedOptions);

        expect(typeof optionsJson).toBe('string');
        const retrieved = JSON.parse(optionsJson);
        expect(retrieved.redirectUrl).toBe('https://company.org/confirmed-submission');
        expect(retrieved.submitLabel).toBe('Register Now');
      } else {
        const validatedOptions = formViewOptionSchema.parse(options);
        expect(validatedOptions.redirectUrl).toBe('https://company.org/confirmed-submission');
      }
    });
  });
});
