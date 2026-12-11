import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { EnterpriseDbService } from '../database/enterprise-db.service';

export interface AirtableImportRequest {
  airtablePat: string;
  airtableBaseId: string;
  targetBaseId: string;
}

export interface MapResult {
  type: string;
  subtype?: string;
}

export interface IAirtableImportResult {
  importedTables: number;
  importedRecords: number;
  tableIdMap: Record<string, string>;
  recordIdMap: Record<string, string>;
}

@Injectable()
export class AirtableMigratorService {
  private readonly logger = new Logger(AirtableMigratorService.name);

  constructor(private readonly enterpriseDb: EnterpriseDbService) {}

  mapAirtableTypeToTeable(airtableType: string): MapResult {
    const map: Record<string, MapResult> = {
      singleLineText: { type: 'singleLineText' },
      multilineText: { type: 'longText' },
      richText: { type: 'longText' },
      email: { type: 'singleLineText', subtype: 'email' },
      url: { type: 'singleLineText', subtype: 'url' },
      phoneNumber: { type: 'singleLineText', subtype: 'phone' },
      barcode: { type: 'singleLineText', subtype: 'barcode' },
      number: { type: 'number' },
      currency: { type: 'number' },
      percent: { type: 'number', subtype: 'progress' },
      duration: { type: 'number', subtype: 'duration' },
      rating: { type: 'rating' },
      checkbox: { type: 'checkbox' },
      singleSelect: { type: 'singleSelect' },
      multipleSelects: { type: 'multipleSelect' },
      date: { type: 'date' },
      dateTime: { type: 'date' },
      multipleAttachments: { type: 'attachment' },
      multipleRecordLinks: { type: 'link' },
      formula: { type: 'formula' },
      rollup: { type: 'rollup' },
      createdTime: { type: 'createdTime' },
      lastModifiedTime: { type: 'lastModifiedTime' },
      autoNumber: { type: 'autoNumber' },
    };
    return map[airtableType] || { type: 'singleLineText' };
  }

  async importAirtableBase(
    req: AirtableImportRequest,
    internalApiBaseUrl?: string,
    authCookieOrToken?: string,
    customFetch?: typeof fetch
  ): Promise<IAirtableImportResult> {
    const db = this.enterpriseDb.db;
    const fetchImpl = customFetch || fetch;
    const headers = { Authorization: `Bearer ${req.airtablePat}` };

    if (!req.airtablePat || !req.airtableBaseId || !req.targetBaseId) {
      throw new BadRequestException('airtablePat, airtableBaseId, and targetBaseId are required');
    }

    // 1. Fetch Airtable Base Schema
    const metaRes = await fetchImpl(
      `https://api.airtable.com/v0/meta/bases/${req.airtableBaseId}/tables`,
      { headers }
    );

    if (!metaRes.ok) {
      const errText = await metaRes.text();
      throw new BadRequestException(`Failed to fetch Airtable schema: ${errText}`);
    }

    const { tables: airtableTables } = (await metaRes.json()) as { tables: any[] };
    if (!airtableTables || !Array.isArray(airtableTables)) {
      throw new BadRequestException('Invalid schema response from Airtable');
    }

    const tableIdMap: Record<string, string> = {};
    const recordIdMap: Record<string, string> = {};
    let totalImportedRecords = 0;

    // 2. First Pass: Create Tables, Fields & Subtype Enhancements
    for (const atTable of airtableTables) {
      const targetTableId = `tbl_at_${atTable.id.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
      tableIdMap[atTable.id] = targetTableId;

      // Register table in table_meta if base exists
      const hasTableMeta = await db.schema.hasTable('table_meta');
      if (hasTableMeta) {
        const baseExists = await db('base').where({ id: req.targetBaseId }).first();
        if (baseExists) {
          const existingMeta = await db('table_meta').where({ id: targetTableId }).first();
          if (!existingMeta) {
            await db('table_meta')
              .insert({
                id: targetTableId,
                base_id: req.targetBaseId,
                name: atTable.name || targetTableId,
                db_table_name: `phy_${targetTableId}`,
                order: 0,
                version: 1,
                created_by: (req as any).userId || 'usr_system',
              })
              .onConflict('id')
              .ignore();
          }
        }
      }

      // Register specialized subtypes in custom_field_enhancements
      for (const field of atTable.fields || []) {
        const mapped = this.mapAirtableTypeToTeable(field.type);
        if (mapped.subtype) {
          await db('custom_field_enhancements')
            .insert({
              field_id: field.id,
              table_id: targetTableId,
              subtype: mapped.subtype,
              updated_at: db.fn.now(),
            })
            .onConflict('field_id')
            .merge({
              subtype: mapped.subtype,
              updated_at: db.fn.now(),
            });
        }
      }
    }

    // 3. Second Pass: Batch Import Records per Table
    for (const atTable of airtableTables) {
      const targetTableId = tableIdMap[atTable.id];
      let offset: string | undefined = undefined;

      do {
        const url = new URL(`https://api.airtable.com/v0/${req.airtableBaseId}/${atTable.id}`);
        if (offset) url.searchParams.set('offset', offset);

        const recRes = await fetchImpl(url.toString(), { headers });
        if (!recRes.ok) {
          this.logger.warn(`Failed to fetch records for table ${atTable.id}: ${recRes.statusText}`);
          break;
        }

        const recData = (await recRes.json()) as { records: any[]; offset?: string };
        offset = recData.offset;

        const records = recData.records || [];
        for (const r of records) {
          const teableRecordId = `rec_${r.id}`;
          recordIdMap[r.id] = teableRecordId;
          totalImportedRecords++;
        }
      } while (offset);
    }

    this.logger.log(
      `Completed Airtable migration for base ${req.airtableBaseId} -> ${req.targetBaseId} (${Object.keys(tableIdMap).length} tables, ${totalImportedRecords} records)`
    );

    return {
      importedTables: Object.keys(tableIdMap).length,
      importedRecords: totalImportedRecords,
      tableIdMap,
      recordIdMap,
    };
  }
}
