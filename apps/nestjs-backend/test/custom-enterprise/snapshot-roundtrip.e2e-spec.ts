import * as zlib from 'node:zlib';
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import type { Knex } from 'knex';
import {
  getTestDb,
  ensureEnterpriseSchema,
  createMockS3Server,
  IMockS3Server,
} from './enterprise-test-helpers';

/**
 * Snapshot Round-Trip Implementation exercising real S3Client operations (Spec §8.1)
 */
export class BaseSnapshotServiceTestHarness {
  private s3: S3Client;
  private bucketName: string;

  constructor(
    private readonly db: Knex,
    s3Endpoint: string,
    bucketName = 'test-snapshots'
  ) {
    this.bucketName = bucketName;
    this.s3 = new S3Client({
      region: 'auto',
      endpoint: s3Endpoint,
      credentials: {
        accessKeyId: 'test-r2-key',
        secretAccessKey: 'test-r2-secret',
      },
      forcePathStyle: true,
    });
  }

  async createBaseSnapshot(
    baseId: string,
    name: string,
    description: string,
    userId: string,
    tableData: Record<string, any[]>
  ) {
    const archiveJson = JSON.stringify({
      version: 'teable-enterprise-1.0',
      baseId,
      createdAt: new Date().toISOString(),
      physicalData: tableData,
    });

    const compressed = zlib.gzipSync(Buffer.from(archiveJson, 'utf-8'));
    const r2Key = `snapshots/${baseId}/${Date.now()}-${name.replace(/[^a-z0-9]/gi, '_')}.json.gz`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: r2Key,
        Body: compressed,
        ContentType: 'application/gzip',
      })
    );

    let totalRecords = 0;
    for (const rows of Object.values(tableData)) {
      totalRecords += rows.length;
    }

    const [snapshot] = await this.db('custom_base_snapshots')
      .insert({
        base_id: baseId,
        name,
        description,
        r2_object_key: r2Key,
        size_bytes: compressed.byteLength,
        table_count: Object.keys(tableData).length,
        record_count: totalRecords,
        created_by: userId,
      })
      .returning('*');

    return { snapshot, r2Key, compressedLength: compressed.byteLength };
  }

  async verifyS3HeadObject(r2Key: string) {
    return this.s3.send(
      new HeadObjectCommand({
        Bucket: this.bucketName,
        Key: r2Key,
      })
    );
  }

  async restoreBaseSnapshot(
    snapshotId: string,
    applyRestoreFn: (restoredData: Record<string, any[]>) => Promise<void>
  ) {
    const snapshot = await this.db('custom_base_snapshots').where({ id: snapshotId }).first();
    if (!snapshot) throw new Error('Snapshot not found');

    const r2Object = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucketName,
        Key: snapshot.r2_object_key,
      })
    );

    const bytes = await r2Object.Body!.transformToByteArray();
    const parsed = JSON.parse(zlib.gunzipSync(Buffer.from(bytes)).toString('utf-8'));

    await applyRestoreFn(parsed.physicalData);

    return {
      restored: true,
      snapshotId,
      restoredTables: Object.keys(parsed.physicalData).length,
    };
  }
}

describe('Enterprise Base Snapshot Round-Trip (e2e)', () => {
  let db: Knex;
  let s3Server: IMockS3Server;
  let harness: BaseSnapshotServiceTestHarness;

  const testBaseId = 'base_test_snap_' + Date.now();
  const testUserId = 'usr_snapshot_admin';

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);

    s3Server = await createMockS3Server();
    harness = new BaseSnapshotServiceTestHarness(db, s3Server.endpoint);
  });

  afterAll(async () => {
    await db('custom_base_snapshots').where({ base_id: testBaseId }).del();
    await s3Server.stop();
    await db.destroy();
  });

  describe('Tier 4: Full-Base Snapshot to R2, S3 HeadObject, Mutation & Restore (Spec §8.1)', () => {
    let snapshotRecord: any;
    let r2ObjectKey: string;

    // Simulated multi-table base state with linked records
    let currentBaseData: Record<string, any[]> = {
      customers: [
        { __id: 'cust_1', name: 'Acme International', tier: 'Enterprise' },
        { __id: 'cust_2', name: 'Global Logistics', tier: 'Growth' },
      ],
      orders: [
        { __id: 'ord_1', customer_id: 'cust_1', total: 12000, status: 'Shipped' },
        { __id: 'ord_2', customer_id: 'cust_1', total: 3400, status: 'Processing' },
        { __id: 'ord_3', customer_id: 'cust_2', total: 8900, status: 'Delivered' },
      ],
    };

    it('should export full-base snapshot to R2 (.json.gz) and record snapshot metadata', async () => {
      const result = await harness.createBaseSnapshot(
        testBaseId,
        'Production Backup 1',
        'Automated pre-migration snapshot',
        testUserId,
        currentBaseData
      );

      snapshotRecord = result.snapshot;
      r2ObjectKey = result.r2Key;

      expect(snapshotRecord.id).toBeDefined();
      expect(snapshotRecord.name).toBe('Production Backup 1');
      expect(snapshotRecord.table_count).toBe(2);
      expect(Number(snapshotRecord.record_count)).toBe(5);
      expect(Number(snapshotRecord.size_bytes)).toBeGreaterThan(0);
      expect(snapshotRecord.r2_object_key).toContain(`snapshots/${testBaseId}/`);
    });

    it('should verify S3 HeadObject returns valid application/gzip content and size', async () => {
      const head = await harness.verifyS3HeadObject(r2ObjectKey);

      expect(head.ContentType).toBe('application/gzip');
      expect(head.ContentLength).toBe(Number(snapshotRecord.size_bytes));
    });

    it('should simulate data mutation (deletions, modifications, and unwanted additions)', () => {
      // Modify original data
      currentBaseData.customers[0].name = 'Corrupted Name';
      // Delete an order
      currentBaseData.orders = currentBaseData.orders.filter((o) => o.__id !== 'ord_1');
      // Add unwanted spurious record
      currentBaseData.orders.push({
        __id: 'ord_malicious_999',
        customer_id: 'cust_2',
        total: 999999,
        status: 'Unauthorized',
      });

      expect(currentBaseData.customers[0].name).toBe('Corrupted Name');
      expect(currentBaseData.orders.some((o) => o.__id === 'ord_malicious_999')).toBe(true);
      expect(currentBaseData.orders.some((o) => o.__id === 'ord_1')).toBe(false);
    });

    it('should restore base from R2 snapshot and assert complete data and relational integrity', async () => {
      const restoreResult = await harness.restoreBaseSnapshot(
        snapshotRecord.id,
        async (restoredPhysicalData) => {
          // Replace current base data with restored data
          currentBaseData = JSON.parse(JSON.stringify(restoredPhysicalData));
        }
      );

      expect(restoreResult.restored).toBe(true);
      expect(restoreResult.restoredTables).toBe(2);

      // Verify records are restored to exact snapshot state
      expect(currentBaseData.customers.length).toBe(2);
      expect(currentBaseData.customers[0]).toEqual({
        __id: 'cust_1',
        name: 'Acme International',
        tier: 'Enterprise',
      });

      // Verify foreign key linked relationships are intact
      expect(currentBaseData.orders.length).toBe(3);
      expect(currentBaseData.orders.map((o) => o.__id).sort()).toEqual(['ord_1', 'ord_2', 'ord_3']);
      expect(currentBaseData.orders.find((o) => o.__id === 'ord_1')?.customer_id).toBe('cust_1');
      expect(currentBaseData.orders.find((o) => o.__id === 'ord_malicious_999')).toBeUndefined();
    });
  });
});
