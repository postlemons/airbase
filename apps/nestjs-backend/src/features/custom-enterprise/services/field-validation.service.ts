import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { EnterpriseDbService } from '../database/enterprise-db.service';

export interface IFieldEnhancement {
  fieldId: string;
  tableId: string;
  subtype?: string;
  dynamicLinkFilter?: Record<string, unknown>;
  conditionalButtonRules?: Record<string, unknown>;
  aiAgentConfig?: Record<string, unknown>;
}

export function validateEmail(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const emailRegex =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(value.trim());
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

@Injectable()
export class FieldValidationService {
  private readonly logger = new Logger(FieldValidationService.name);

  constructor(private readonly enterpriseDb: EnterpriseDbService) {}

  async getTableFieldEnhancements(tableId: string): Promise<Map<string, string>> {
    const db = this.enterpriseDb.db;
    const rows = await db('custom_field_enhancements')
      .where({ table_id: tableId })
      .select('field_id', 'subtype');

    const map = new Map<string, string>();
    for (const row of rows) {
      if (row.subtype) {
        map.set(row.field_id, row.subtype);
      }
    }
    return map;
  }

  async setFieldSubtype(tableId: string, fieldId: string, subtype: string): Promise<void> {
    const db = this.enterpriseDb.db;
    await db('custom_field_enhancements')
      .insert({
        table_id: tableId,
        field_id: fieldId,
        subtype,
        updated_at: db.fn.now(),
      })
      .onConflict('field_id')
      .merge({
        subtype,
        updated_at: db.fn.now(),
      });
  }

  validateFieldValue(subtype: string, value: unknown, fieldNameOrId = 'Field'): void {
    if (value === null || value === undefined || value === '') {
      return; // Null/empty values are allowed unless required by schema
    }

    if (subtype === 'email') {
      if (!validateEmail(value)) {
        throw new BadRequestException(
          `Invalid email address for ${fieldNameOrId}: "${String(value)}"`
        );
      }
    } else if (subtype === 'url') {
      if (!validateUrl(value)) {
        throw new BadRequestException(
          `Invalid URL for ${fieldNameOrId}: "${String(value)}". Must include http:// or https:// protocol.`
        );
      }
    } else if (subtype === 'phone') {
      if (!validatePhone(value)) {
        throw new BadRequestException(
          `Invalid phone number for ${fieldNameOrId}: "${String(value)}". Must contain 7 to 15 digits.`
        );
      }
    }
  }
}
