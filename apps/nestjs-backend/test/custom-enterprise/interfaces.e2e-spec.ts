import type { Knex } from 'knex';
import {
  getTestDb,
  ensureEnterpriseSchema,
} from './enterprise-test-helpers';
import { EnterpriseDbService } from '../../src/features/custom-enterprise/database/enterprise-db.service';
import { InterfacesService } from '../../src/features/custom-enterprise/services/interfaces.service';
import { EnterpriseInterfacesController } from '../../src/features/custom-enterprise/controllers/enterprise-interfaces.controller';
import { NotFoundException, ConflictException } from '@nestjs/common';

describe('Milestone 7: Baserow Interface Designer & Hierarchy Lists (e2e)', () => {
  let db: Knex;
  let enterpriseDb: EnterpriseDbService;
  let interfacesService: InterfacesService;
  let controller: EnterpriseInterfacesController;

  const testBaseId = `base_iface_${Date.now()}`;
  const testSlug = `ops-portal-${Date.now()}`;

  beforeAll(async () => {
    db = getTestDb();
    await ensureEnterpriseSchema(db);

    enterpriseDb = new EnterpriseDbService(db);
    interfacesService = new InterfacesService(enterpriseDb);
    controller = new EnterpriseInterfacesController(interfacesService);
  });

  afterAll(async () => {
    await db('custom_interfaces').where({ base_id: testBaseId }).del();
    await db.destroy();
  });

  describe('Tier 1: Interface Creation & Slug Lifecycle', () => {
    let createdId: string;

    it('creates a new interface with draft schema and unpublished state', async () => {
      const initialDraft = {
        pages: [
          {
            id: 'page_1',
            name: 'Overview',
            elements: [
              {
                id: 'el_header',
                type: 'heading',
                order: 0,
                config: { text: 'Executive Project Tracker', level: 1 },
              },
              {
                id: 'el_tree',
                type: 'multi_level_tree',
                order: 1,
                config: {
                  title: 'Programs & Tasks Hierarchy',
                  levels: [
                    { level: 0, label: 'Program', tableId: 'tbl_prog', primaryFieldName: 'Name', badgeFields: ['Status'] },
                    { level: 1, label: 'Project', tableId: 'tbl_proj', primaryFieldName: 'Title', badgeFields: ['Priority'], parentLinkFieldName: 'Program' },
                    { level: 2, label: 'Task', tableId: 'tbl_task', primaryFieldName: 'Summary', badgeFields: ['Assignee'], parentLinkFieldName: 'Project' },
                  ],
                },
              },
            ],
          },
        ],
      };

      const result = await controller.createInterface(
        {
          baseId: testBaseId,
          slug: testSlug,
          name: 'Executive Dashboard',
          description: 'Multi-level project tracker and interface',
          icon: 'LayoutDashboard',
          draftSchema: initialDraft,
        },
        { id: 'usr_admin', email: 'admin@company.com' }
      );

      expect(result).toBeDefined();
      expect(result.id).toBeDefined();
      createdId = result.id;
      expect(result.slug).toBe(testSlug);
      expect(result.name).toBe('Executive Dashboard');
      expect(result.isPublished).toBe(false);
      expect(result.publishedAt).toBeNull();
      expect(result.draftSchema.pages).toHaveLength(1);
      expect(result.publishedSchema).toEqual({ pages: [] });
    });

    it('enforces slug uniqueness with ConflictException', async () => {
      await expect(
        controller.createInterface(
          {
            baseId: testBaseId,
            slug: testSlug,
            name: 'Duplicate Slug Interface',
          },
          { id: 'usr_admin', email: 'admin@company.com' }
        )
      ).rejects.toThrow(ConflictException);
    });

    it('normalizes slugs with spaces, uppercase, and special symbols to kebab-case', async () => {
      const res = await controller.createInterface(
        {
          baseId: testBaseId,
          slug: '  My Executive Portal (2026)!  ',
          name: 'Portal 2026',
        },
        { id: 'usr_admin', email: 'admin@company.com' }
      );

      expect(res.slug).toBe('my-executive-portal-2026');
      await controller.deleteInterface(res.id);
    });

    it('lists interfaces by baseId', async () => {
      const list = await controller.listInterfaces(testBaseId);
      expect(list.length).toBeGreaterThanOrEqual(1);
      const found = list.find((i) => i.id === createdId);
      expect(found).toBeDefined();
      expect(found?.name).toBe('Executive Dashboard');
    });

    it('retrieves an interface by ID', async () => {
      const item = await controller.getInterface(createdId);
      expect(item.id).toBe(createdId);
      expect(item.name).toBe('Executive Dashboard');
      expect(item.draftSchema.pages[0].elements[1].type).toBe('multi_level_tree');
    });
  });

  describe('Tier 2: Draft Modifications, Publishing & Rollback', () => {
    let ifaceId: string;
    const ifaceSlug = `analytics-portal-${Date.now()}`;

    beforeAll(async () => {
      const res = await interfacesService.createInterface({
        baseId: testBaseId,
        slug: ifaceSlug,
        name: 'Analytics Portal',
        description: 'Drafting dashboard',
        draftSchema: {
          pages: [
            { id: 'p1', name: 'Home', elements: [{ id: 'e1', type: 'text', text: 'V1 Draft' }] },
          ],
        },
        createdBy: 'usr_admin',
      });
      ifaceId = res.id;
    });

    it('updates draft schema without altering published schema', async () => {
      const updatedDraft = {
        pages: [
          {
            id: 'p1',
            name: 'Home',
            elements: [
              { id: 'e1', type: 'text', text: 'V2 Draft with Chart' },
              { id: 'e2', type: 'chart', chartType: 'bar', metricField: 'Revenue' },
            ],
          },
        ],
      };

      const res = await controller.updateDraft(ifaceId, { draftSchema: updatedDraft });
      expect(res.draftSchema.pages[0].elements).toHaveLength(2);
      expect(res.publishedSchema).toEqual({ pages: [] });
      expect(res.isPublished).toBe(false);
    });

    it('publishes the interface and promotes draft to published schema', async () => {
      const published = await controller.publishInterface(ifaceId);
      expect(published.isPublished).toBe(true);
      expect(published.publishedAt).toBeDefined();
      expect(published.publishedSchema.pages[0].elements).toHaveLength(2);
      expect(published.publishedSchema.pages[0].elements[1].type).toBe('chart');
    });

    it('serves the published interface to public/app users via slug', async () => {
      const live = await controller.getPublishedBySlug(ifaceSlug);
      expect(live.slug).toBe(ifaceSlug);
      expect(live.isPublished).toBe(true);
      expect(live.publishedSchema.pages).toHaveLength(1);
      expect(live.publishedSchema.pages[0].elements[0].text).toBe('V2 Draft with Chart');
    });

    it('allows staging a new draft and discarding back to published state', async () => {
      // Step 1: Update draft to V3
      await controller.updateDraft(ifaceId, {
        draftSchema: {
          pages: [
            { id: 'p1', name: 'Experimental V3', elements: [{ id: 'e_exp', type: 'broken' }] },
          ],
        },
      });

      const beforeDiscard = await controller.getInterface(ifaceId);
      expect(beforeDiscard.draftSchema.pages[0].name).toBe('Experimental V3');

      // Step 2: Discard draft
      const afterDiscard = await controller.discardDraft(ifaceId);
      expect(afterDiscard.draftSchema).toEqual(afterDiscard.publishedSchema);
      expect(afterDiscard.draftSchema.pages[0].name).toBe('Home');
    });

    it('deletes an interface cleanly', async () => {
      const res = await controller.deleteInterface(ifaceId);
      expect(res.deleted).toBe(true);

      await expect(controller.getInterface(ifaceId)).rejects.toThrow(NotFoundException);
    });
  });
});
