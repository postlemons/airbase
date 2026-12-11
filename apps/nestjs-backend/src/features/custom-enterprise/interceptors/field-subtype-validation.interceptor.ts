import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import { FieldValidationService } from '../services/field-validation.service';

@Injectable()
export class FieldSubtypeValidationInterceptor implements NestInterceptor {
  private readonly logger = new Logger(FieldSubtypeValidationInterceptor.name);

  constructor(
    private readonly enterpriseDb: EnterpriseDbService,
    private readonly validationService: FieldValidationService
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const method = req.method?.toUpperCase();

    // Only intercept mutating write requests
    if (!['POST', 'PATCH', 'PUT'].includes(method)) {
      return next.handle();
    }

    const tableId = req.params?.tableId;
    if (!tableId) {
      return next.handle();
    }

    // Check if the path is a record write path
    const url = req.url || '';
    if (!url.includes('/record')) {
      return next.handle();
    }

    try {
      await this.validateRequestPayload(tableId, req.body);
    } catch (err) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      this.logger.error('Error during field subtype validation:', err);
    }

    return next.handle();
  }

  private async validateRequestPayload(tableId: string, body: any): Promise<void> {
    if (!body || typeof body !== 'object') {
      return;
    }

    const db = this.enterpriseDb.db;
    const subtypeMap = await this.validationService.getTableFieldEnhancements(tableId);
    if (subtypeMap.size === 0) {
      return; // No specialized subtypes configured for this table
    }

    // Build field ID and field Name mappings
    const fields = await db('field').where({ table_id: tableId, deleted_time: null }).select('id', 'name');
    const nameToId = new Map<string, string>();
    const idToName = new Map<string, string>();
    for (const f of fields) {
      nameToId.set(f.name, f.id);
      idToName.set(f.id, f.name);
    }

    // Extract all field sets from request body
    const fieldSetsToValidate: Array<Record<string, unknown>> = [];

    if (body.fields && typeof body.fields === 'object') {
      fieldSetsToValidate.push(body.fields);
    }
    if (body.record?.fields && typeof body.record.fields === 'object') {
      fieldSetsToValidate.push(body.record.fields);
    }
    if (Array.isArray(body.records)) {
      for (const r of body.records) {
        if (r?.fields && typeof r.fields === 'object') {
          fieldSetsToValidate.push(r.fields);
        }
      }
    }

    for (const fieldSet of fieldSetsToValidate) {
      for (const [key, value] of Object.entries(fieldSet)) {
        // Resolve field ID whether key is fieldId or fieldName
        const resolvedFieldId = nameToId.get(key) || (idToName.has(key) ? key : null);
        if (!resolvedFieldId) continue;

        const subtype = subtypeMap.get(resolvedFieldId);
        if (subtype) {
          const displayName = idToName.get(resolvedFieldId) || resolvedFieldId;
          this.validationService.validateFieldValue(subtype, value, displayName);
        }
      }
    }
  }
}
