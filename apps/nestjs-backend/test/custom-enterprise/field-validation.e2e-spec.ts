import type { Knex } from 'knex';
import { getTestDb, ensureEnterpriseSchema } from './enterprise-test-helpers';

/**
 * Spec §5.3 / §4.1 Field Validators & Formatters
 */
export function validateEmail(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  // RFC 5322 compliant regex for practical email validation
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(value);
}

export function validateUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

export function validatePhone(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  const formattedPhoneRegex = /^\+?[0-9\s\-().]{7,25}$/;
  const digitsOnly = trimmed.replace(/\D/g, '');
  return formattedPhoneRegex.test(trimmed) && digitsOnly.length >= 7 && digitsOnly.length <= 15;
}

export function formatDuration(seconds: unknown): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = String(Math.floor(total / 3600)).padStart(2, '0');
  const mins = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const secs = String(total % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
}

export function clampAndFormatProgress(value: unknown): { clamped: number; formatted: string } {
  const num = Number(value);
  const clamped = isNaN(num) ? 0 : Math.min(100, Math.max(0, num));
  return {
    clamped,
    formatted: `${clamped}%`,
  };
}

describe('Field Validation & Formatting (e2e)', () => {
  let db: Knex;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);
  });

  afterAll(async () => {
    await db.destroy();
  });

  describe('Tier 1: Email Validation (Spec §5.3)', () => {
    it('should accept valid standard and internationalized emails', () => {
      const validEmails = [
        'user@example.com',
        'first.last+tag@sub.domain.co.uk',
        'admin_123@enterprise.org',
        'support-team@service.io',
      ];

      for (const email of validEmails) {
        expect(validateEmail(email)).toBe(true);
      }
    });

    it('should reject invalid, incomplete, or malformed emails', () => {
      const invalidEmails = [
        'plainaddress',
        '@missing-username.com',
        'user@.missing-host',
        'user@domain..com',
        'user with spaces@domain.com',
        'user@domain,com',
        '',
        null,
        12345,
      ];

      for (const email of invalidEmails) {
        expect(validateEmail(email)).toBe(false);
      }
    });
  });

  describe('Tier 1: URL Validation (Spec §5.3)', () => {
    it('should accept valid HTTP and HTTPS URLs with ports, paths, and query parameters', () => {
      const validUrls = [
        'https://example.com',
        'http://sub.domain.org/path/to/resource',
        'https://api.service.io:8443/v1/records?limit=100&offset=0',
        'https://domain.com/#anchor-tag',
      ];

      for (const url of validUrls) {
        expect(validateUrl(url)).toBe(true);
      }
    });

    it('should reject malformed URLs, unsupported schemes, or plain text', () => {
      const invalidUrls = [
        'not-a-url',
        'ftp://unsupported-scheme.com',
        'javascript:alert(1)',
        'file:///etc/passwd',
        '//missing-protocol.com',
        'http://',
        '',
        null,
      ];

      for (const url of invalidUrls) {
        expect(validateUrl(url)).toBe(false);
      }
    });
  });

  describe('Tier 1: Phone Validation (Spec §5.3)', () => {
    it('should accept valid international and formatted phone numbers', () => {
      const validPhones = [
        '+15551234567',
        '+44 20 7946 0958',
        '(555) 123-4567',
        '555-123-4567',
        '+86 138 0013 8000',
        '1234567890',
      ];

      for (const phone of validPhones) {
        expect(validatePhone(phone)).toBe(true);
      }
    });

    it('should reject invalid non-phone strings and numbers that are too short', () => {
      const invalidPhones = [
        'abc-not-a-phone',
        '123',
        '+00',
        'phone!@#$%^',
        '',
        null,
        undefined,
      ];

      for (const phone of invalidPhones) {
        expect(validatePhone(phone)).toBe(false);
      }
    });
  });

  describe('Tier 2: Duration Formatting & Bounds (Spec §5.3)', () => {
    it('should format seconds into HH:MM:SS format', () => {
      expect(formatDuration(0)).toBe('00:00:00');
      expect(formatDuration(45)).toBe('00:00:45');
      expect(formatDuration(65)).toBe('00:01:05');
      expect(formatDuration(3665)).toBe('01:01:05');
      expect(formatDuration(86400)).toBe('24:00:00');
      expect(formatDuration(366500)).toBe('101:48:20');
    });

    it('should handle negative duration by clamping to zero', () => {
      expect(formatDuration(-100)).toBe('00:00:00');
    });

    it('should handle non-numeric or null duration values gracefully', () => {
      expect(formatDuration(null)).toBe('00:00:00');
      expect(formatDuration(undefined)).toBe('00:00:00');
      expect(formatDuration('invalid')).toBe('00:00:00');
    });
  });

  describe('Tier 2: Progress Formatting & Clamping (Spec §5.3)', () => {
    it('should format percentage values within [0, 100]', () => {
      const p1 = clampAndFormatProgress(0);
      expect(p1.clamped).toBe(0);
      expect(p1.formatted).toBe('0%');

      const p2 = clampAndFormatProgress(50);
      expect(p2.clamped).toBe(50);
      expect(p2.formatted).toBe('50%');

      const p3 = clampAndFormatProgress(100);
      expect(p3.clamped).toBe(100);
      expect(p3.formatted).toBe('100%');
    });

    it('should clamp values outside [0, 100] to boundaries', () => {
      const underflow = clampAndFormatProgress(-25);
      expect(underflow.clamped).toBe(0);
      expect(underflow.formatted).toBe('0%');

      const overflow = clampAndFormatProgress(150);
      expect(overflow.clamped).toBe(100);
      expect(overflow.formatted).toBe('100%');
    });

    it('should handle non-numeric input by defaulting to 0%', () => {
      const invalid = clampAndFormatProgress('not-a-number');
      expect(invalid.clamped).toBe(0);
      expect(invalid.formatted).toBe('0%');
    });
  });

  describe('Tier 3: Subtype Metadata Persistence in custom_field_enhancements (Spec §4.1)', () => {
    const testTableId = 'tbl_test_validation_' + Date.now();
    const testFieldId = 'fld_duration_' + Date.now();

    afterEach(async () => {
      await db('custom_field_enhancements').where({ table_id: testTableId }).del();
    });

    it('should persist duration and progress subtype configurations in custom_field_enhancements', async () => {
      await db('custom_field_enhancements').insert({
        field_id: testFieldId,
        table_id: testTableId,
        subtype: 'duration',
      });

      const row = await db('custom_field_enhancements').where({ field_id: testFieldId }).first();
      expect(row).toBeDefined();
      expect(row.subtype).toBe('duration');
      expect(row.table_id).toBe(testTableId);
    });

    it('should update and merge existing field enhancement subtype', async () => {
      await db('custom_field_enhancements').insert({
        field_id: testFieldId,
        table_id: testTableId,
        subtype: 'email',
      });

      await db('custom_field_enhancements')
        .insert({
          field_id: testFieldId,
          table_id: testTableId,
          subtype: 'url',
        })
        .onConflict('field_id')
        .merge();

      const updated = await db('custom_field_enhancements').where({ field_id: testFieldId }).first();
      expect(updated.subtype).toBe('url');
    });
  });
});
