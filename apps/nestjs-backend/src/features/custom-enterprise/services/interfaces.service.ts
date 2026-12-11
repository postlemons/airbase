import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import { parseJsonSafe } from '../utils/json.utils';

export function normalizeSlug(slug: string): string {
  const normalized = slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!normalized) {
    throw new BadRequestException('Interface slug must contain alphanumeric characters');
  }
  return normalized;
}

export interface IInterfaceElement {
  id: string;
  type: string;
  order?: number;
  config?: Record<string, any>;
  [key: string]: any;
}

export interface IInterfacePage {
  id: string;
  name: string;
  elements: IInterfaceElement[];
  [key: string]: any;
}

export interface IInterfaceSchema {
  pages: IInterfacePage[];
  theme?: Record<string, any>;
  [key: string]: any;
}

export interface IInterface {
  id: string;
  spaceId?: string | null;
  baseId: string;
  slug: string;
  name: string;
  description?: string | null;
  icon: string;
  draftSchema: IInterfaceSchema;
  publishedSchema: IInterfaceSchema;
  isPublished: boolean;
  publishedAt?: Date | null;
  createdBy?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class InterfacesService {
  constructor(private readonly enterpriseDb: EnterpriseDbService) {}

  async createInterface(data: {
    baseId: string;
    slug: string;
    name: string;
    description?: string;
    icon?: string;
    spaceId?: string;
    draftSchema?: Record<string, any>;
    createdBy?: string;
  }): Promise<IInterface> {
    const db = this.enterpriseDb.db;

    const cleanSlug = normalizeSlug(data.slug);

    // Check slug uniqueness
    const existing = await db('custom_interfaces').where({ slug: cleanSlug }).first();
    if (existing) {
      throw new ConflictException(`Interface with slug '${cleanSlug}' already exists`);
    }

    const draft = data.draftSchema || { pages: [] };
    const published = { pages: [] };

    try {
      const [row] = await db('custom_interfaces')
        .insert({
          base_id: data.baseId,
          space_id: data.spaceId || null,
          slug: cleanSlug,
          name: data.name,
          description: data.description || null,
          icon: data.icon || 'LayoutDashboard',
          draft_schema: JSON.stringify(draft),
          published_schema: JSON.stringify(published),
          is_published: false,
          created_by: data.createdBy || null,
        })
        .returning('*');

      return this.mapInterface(row);
    } catch (err: any) {
      if (err?.code === '23505' || err?.message?.includes('custom_interfaces_slug_key')) {
        throw new ConflictException(`Interface with slug '${cleanSlug}' already exists`);
      }
      throw err;
    }
  }

  async getInterfaceById(id: string): Promise<IInterface> {
    const db = this.enterpriseDb.db;
    const row = await db('custom_interfaces').where({ id }).first();
    if (!row) {
      throw new NotFoundException(`Interface with ID '${id}' not found`);
    }
    return this.mapInterface(row);
  }

  async getInterfaceBySlug(slug: string): Promise<IInterface> {
    const db = this.enterpriseDb.db;
    const cleanSlug = normalizeSlug(slug);
    const row = await db('custom_interfaces').where({ slug: cleanSlug }).first();
    if (!row) {
      throw new NotFoundException(`Interface with slug '${cleanSlug}' not found`);
    }
    return this.mapInterface(row);
  }

  async getPublishedInterfaceBySlug(slug: string): Promise<IInterface> {
    const db = this.enterpriseDb.db;
    const cleanSlug = normalizeSlug(slug);
    const row = await db('custom_interfaces').where({ slug: cleanSlug, is_published: true }).first();
    if (!row) {
      throw new NotFoundException(`Published interface with slug '${cleanSlug}' not found`);
    }
    return this.mapInterface(row);
  }

  async listInterfaces(baseId: string): Promise<IInterface[]> {
    const db = this.enterpriseDb.db;
    const rows = await db('custom_interfaces')
      .where({ base_id: baseId })
      .orderBy('created_at', 'desc');
    return rows.map((r) => this.mapInterface(r));
  }

  async updateInterface(
    id: string,
    updates: { name?: string; description?: string; icon?: string; slug?: string }
  ): Promise<IInterface> {
    const db = this.enterpriseDb.db;
    await this.getInterfaceById(id);

    let cleanSlug: string | undefined = undefined;
    if (updates.slug) {
      cleanSlug = normalizeSlug(updates.slug);
      const existing = await db('custom_interfaces')
        .where({ slug: cleanSlug })
        .andWhereNot({ id })
        .first();
      if (existing) {
        throw new ConflictException(`Interface with slug '${cleanSlug}' already exists`);
      }
    }

    try {
      const [row] = await db('custom_interfaces')
        .where({ id })
        .update({
          ...(updates.name !== undefined ? { name: updates.name } : {}),
          ...(updates.description !== undefined ? { description: updates.description } : {}),
          ...(updates.icon !== undefined ? { icon: updates.icon } : {}),
          ...(cleanSlug !== undefined ? { slug: cleanSlug } : {}),
          updated_at: new Date(),
        })
        .returning('*');

      return this.mapInterface(row);
    } catch (err: any) {
      if (err?.code === '23505' || err?.message?.includes('custom_interfaces_slug_key')) {
        throw new ConflictException(`Interface with slug '${cleanSlug}' already exists`);
      }
      throw err;
    }
  }

  async updateDraftSchema(id: string, draftSchema: Record<string, any>): Promise<IInterface> {
    const db = this.enterpriseDb.db;
    await this.getInterfaceById(id);

    const [row] = await db('custom_interfaces')
      .where({ id })
      .update({
        draft_schema: JSON.stringify(draftSchema),
        updated_at: new Date(),
      })
      .returning('*');

    return this.mapInterface(row);
  }

  async publishInterface(id: string): Promise<IInterface> {
    const db = this.enterpriseDb.db;
    const current = await this.getInterfaceById(id);

    const [row] = await db('custom_interfaces')
      .where({ id })
      .update({
        published_schema: JSON.stringify(current.draftSchema),
        is_published: true,
        published_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');

    return this.mapInterface(row);
  }

  async discardDraft(id: string): Promise<IInterface> {
    const db = this.enterpriseDb.db;
    const current = await this.getInterfaceById(id);

    const [row] = await db('custom_interfaces')
      .where({ id })
      .update({
        draft_schema: JSON.stringify(current.publishedSchema),
        updated_at: new Date(),
      })
      .returning('*');

    return this.mapInterface(row);
  }

  async deleteInterface(id: string): Promise<{ deleted: boolean }> {
    const db = this.enterpriseDb.db;
    const deleted = await db('custom_interfaces').where({ id }).del();
    if (!deleted) {
      throw new NotFoundException(`Interface with ID '${id}' not found`);
    }
    return { deleted: true };
  }

  private mapInterface(row: any): IInterface {
    return {
      id: row.id,
      spaceId: row.space_id,
      baseId: row.base_id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      icon: row.icon || 'LayoutDashboard',
      draftSchema: parseJsonSafe(row.draft_schema, { pages: [] }),
      publishedSchema: parseJsonSafe(row.published_schema, { pages: [] }),
      isPublished: Boolean(row.is_published),
      publishedAt: row.published_at ? new Date(row.published_at) : null,
      createdBy: row.created_by,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
