import * as util from 'util';
import * as zlib from 'zlib';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { EnterpriseDbService } from '../database/enterprise-db.service';

const gzipAsync = util.promisify(zlib.gzip);
const gunzipAsync = util.promisify(zlib.gunzip);

export interface IBaseSnapshot {
  id: string;
  baseId: string;
  name: string;
  description?: string;
  r2ObjectKey: string;
  sizeBytes: number;
  tableCount: number;
  recordCount: number;
  createdBy?: string;
  createdAt: string;
}

@Injectable()
export class BaseSnapshotService {
  private readonly logger = new Logger(BaseSnapshotService.name);
  private s3Client?: S3Client;
  private bucketName: string;

  constructor(private readonly enterpriseDb: EnterpriseDbService) {
    this.bucketName =
      process.env.BACKEND_STORAGE_S3_BUCKET_PRIVATE ||
      process.env.BACKEND_STORAGE_PRIVATE_BUCKET ||
      'teable-private-attachments';
  }

  get s3(): S3Client {
    if (!this.s3Client) {
      this.s3Client = new S3Client({
        region: process.env.BACKEND_STORAGE_S3_REGION || 'auto',
        endpoint: process.env.BACKEND_STORAGE_S3_ENDPOINT,
        credentials: {
          accessKeyId: process.env.BACKEND_STORAGE_S3_ACCESS_KEY || 'minioadmin',
          secretAccessKey: process.env.BACKEND_STORAGE_S3_SECRET_KEY || 'minioadmin',
        },
        forcePathStyle: true,
      });
    }
    return this.s3Client;
  }

  setS3Client(client: S3Client, bucketName?: string): void {
    this.s3Client = client;
    if (bucketName) {
      this.bucketName = bucketName;
    }
  }

  async createBaseSnapshot(
    baseId: string,
    name: string,
    description?: string,
    userId?: string,
    overrideTableData?: Record<string, any[]>
  ): Promise<IBaseSnapshot> {
    const db = this.enterpriseDb.db;

    // 1. Gather Teable Metadata
    const tables = await db('table_meta').where({ base_id: baseId, deleted_time: null });
    const tableIds = tables.map((t) => t.id);

    const fields =
      tableIds.length > 0
        ? await db('field').whereIn('table_id', tableIds).andWhere({ deleted_time: null })
        : [];
    const views =
      tableIds.length > 0
        ? await db('view').whereIn('table_id', tableIds).andWhere({ deleted_time: null })
        : [];

    // 2. Dump Physical Rows in Chunks (Prevent Node.js OOM on large tables)
    const physicalData: Record<string, any[]> = overrideTableData ? { ...overrideTableData } : {};
    let totalRecords = 0;

    if (!overrideTableData) {
      const CHUNK_SIZE = 2000;
      for (const tbl of tables) {
        if (tbl.db_table_name) {
          const exists = await db.schema.hasTable(tbl.db_table_name);
          if (exists) {
            let offset = 0;
            const rows: any[] = [];
            while (true) {
              const chunk = await db(tbl.db_table_name)
                .select('*')
                .limit(CHUNK_SIZE)
                .offset(offset);
              if (!chunk || chunk.length === 0) break;
              rows.push(...chunk);
              offset += chunk.length;
              if (chunk.length < CHUNK_SIZE) break;
            }
            physicalData[tbl.db_table_name] = rows;
            totalRecords += rows.length;
          }
        }
      }
    } else {
      for (const rows of Object.values(physicalData)) {
        totalRecords += (rows || []).length;
      }
    }

    // 3. Compress Archive Asynchronously
    const archivePayload = JSON.stringify({
      version: 'teable-enterprise-1.0',
      baseId,
      createdAt: new Date().toISOString(),
      meta: { tables, fields, views },
      physicalData,
    });

    const compressed = await gzipAsync(Buffer.from(archivePayload, 'utf-8'));
    const safeName = name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
    const r2Key = `snapshots/${baseId}/${Date.now()}-${safeName}.json.gz`;

    // 4. Upload to Cloudflare R2 / S3
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: r2Key,
        Body: compressed,
        ContentType: 'application/gzip',
      })
    );

    // 5. Store Metadata in Database
    const [snapshot] = await db('custom_base_snapshots')
      .insert({
        base_id: baseId,
        name,
        description: description || null,
        r2_object_key: r2Key,
        size_bytes: compressed.byteLength,
        table_count: tables.length,
        record_count: totalRecords,
        created_by: userId || null,
      })
      .returning('*');

    this.logger.log(`Created base snapshot "${name}" (${r2Key}) for base ${baseId}`);
    return this.mapSnapshot(snapshot);
  }

  async listSnapshots(baseId: string): Promise<IBaseSnapshot[]> {
    const db = this.enterpriseDb.db;
    const rows = await db('custom_base_snapshots')
      .where({ base_id: baseId })
      .orderBy('created_at', 'desc');
    return rows.map((r) => this.mapSnapshot(r));
  }

  async getSnapshotById(snapshotId: string): Promise<IBaseSnapshot> {
    const db = this.enterpriseDb.db;
    const row = await db('custom_base_snapshots').where({ id: snapshotId }).first();
    if (!row) {
      throw new NotFoundException(`Snapshot ${snapshotId} not found`);
    }
    return this.mapSnapshot(row);
  }

  async verifySnapshotObject(snapshotId: string): Promise<{ exists: boolean; sizeBytes: number }> {
    const snapshot = await this.getSnapshotById(snapshotId);
    try {
      const headRes = await this.s3.send(
        new HeadObjectCommand({
          Bucket: this.bucketName,
          Key: snapshot.r2ObjectKey,
        })
      );
      return {
        exists: true,
        sizeBytes: Number(headRes.ContentLength || snapshot.sizeBytes),
      };
    } catch (err: any) {
      if (
        err.name === 'NotFound' ||
        err.name === 'NoSuchKey' ||
        err.$metadata?.httpStatusCode === 404 ||
        err.statusCode === 404 ||
        err.message?.includes('404') ||
        err.message?.includes('Not Found')
      ) {
        return {
          exists: false,
          sizeBytes: 0,
        };
      }
      throw err;
    }
  }

  async restoreBaseSnapshot(snapshotId: string): Promise<{
    restored: boolean;
    snapshotId: string;
    restoredTables: number;
    restoredRecords: number;
  }> {
    const snapshot = await this.getSnapshotById(snapshotId);
    const db = this.enterpriseDb.db;

    // 1. Download Archive from Cloudflare R2 / S3
    const getRes = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucketName,
        Key: snapshot.r2ObjectKey,
      })
    );

    const bodyBytes = await getRes.Body!.transformToByteArray();
    let decompressed: string;
    let parsed: any;
    try {
      const decompressedBuffer = await gunzipAsync(Buffer.from(bodyBytes));
      decompressed = decompressedBuffer.toString('utf-8');
      parsed = JSON.parse(decompressed);
    } catch (err: any) {
      throw new BadRequestException(
        `Failed to decompress or parse snapshot archive: ${err.message}`
      );
    }

    let restoredRecordsCount = 0;
    const physicalTables = Object.keys(parsed.physicalData || {});

    // 2. Transactional Restore with deferred/replica replication role
    await db.transaction(async (trx) => {
      // Wrap the base restore in a PostgreSQL transactional advisory lock
      await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [snapshot.baseId]);

      // Temporarily disable foreign key triggers to handle circular/inter-table links cleanly
      try {
        await trx.raw('SET LOCAL session_replication_role = "replica"');
      } catch {
        // Fallback for managed cloud Postgres (Supabase/RDS) without superuser permission
        try {
          await trx.raw('SET CONSTRAINTS ALL DEFERRED');
        } catch {
          // Fallback if deferred constraints not supported
        }
      }

      // Restore metadata (table_meta, field, view) if available
      if (parsed.meta) {
        if (
          parsed.meta.tables &&
          Array.isArray(parsed.meta.tables) &&
          parsed.meta.tables.length > 0
        ) {
          for (const tbl of parsed.meta.tables) {
            await trx('table_meta').insert(tbl).onConflict('id').merge();
          }
        }
        if (
          parsed.meta.fields &&
          Array.isArray(parsed.meta.fields) &&
          parsed.meta.fields.length > 0
        ) {
          for (const fld of parsed.meta.fields) {
            await trx('field').insert(fld).onConflict('id').merge();
          }
        }
        if (parsed.meta.views && Array.isArray(parsed.meta.views) && parsed.meta.views.length > 0) {
          for (const vw of parsed.meta.views) {
            await trx('view').insert(vw).onConflict('id').merge();
          }
        }
      }

      // Restore physical table data
      for (const [dbTableName, rows] of Object.entries<any[]>(parsed.physicalData || {})) {
        let exists = await trx.schema.hasTable(dbTableName);
        if (!exists && rows && rows.length > 0) {
          await trx.schema.createTable(dbTableName, (t) => {
            t.string('__id').primary();
            for (const col of Object.keys(rows[0])) {
              if (col !== '__id') t.text(col).nullable();
            }
          });
          exists = true;
        }
        if (exists) {
          await trx(dbTableName).del();
          if (rows && rows.length > 0) {
            // Inspect current physical table columns to gracefully handle schema drift
            const colInfo = await trx(dbTableName).columnInfo();
            const validCols = new Set(Object.keys(colInfo));

            const filteredRows = rows.map((r) => {
              const cleanRow: Record<string, any> = {};
              for (const [k, v] of Object.entries(r)) {
                if (validCols.has(k)) {
                  cleanRow[k] = v;
                }
              }
              return cleanRow;
            });

            await trx.batchInsert(dbTableName, filteredRows, 500);
            restoredRecordsCount += filteredRows.length;
          }
        }
      }
    });

    this.logger.log(
      `Restored base snapshot ${snapshotId} across ${physicalTables.length} tables (${restoredRecordsCount} rows)`
    );

    return {
      restored: true,
      snapshotId,
      restoredTables: physicalTables.length,
      restoredRecords: restoredRecordsCount,
    };
  }

  private mapSnapshot(row: any): IBaseSnapshot {
    return {
      id: row.id,
      baseId: row.base_id,
      name: row.name,
      description: row.description,
      r2ObjectKey: row.r2_object_key,
      sizeBytes: Number(row.size_bytes || 0),
      tableCount: Number(row.table_count || 0),
      recordCount: Number(row.record_count || 0),
      createdBy: row.created_by,
      createdAt: row.created_at,
    };
  }
}
