import { Injectable, NotFoundException } from '@nestjs/common';
import { EnterpriseDbService } from '../database/enterprise-db.service';
import { parseJsonSafe } from '../utils/json.utils';

export interface IDocument {
  id: string;
  baseId: string;
  folderId?: string | null;
  title: string;
  icon: string;
  coverImageUrl?: string | null;
  contentJson: Record<string, any>;
  contentMarkdown: string;
  sizeBytes: number;
  updatedBy?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IDocumentRevision {
  id: string;
  documentId: string;
  title: string;
  contentJson: Record<string, any>;
  contentMarkdown: string;
  savedBy?: string | null;
  createdAt: Date;
}

export interface IDocumentComment {
  id: string;
  documentId: string;
  inlineSelectionId?: string | null;
  quotedText?: string | null;
  parentCommentId?: string | null;
  userId: string;
  userEmail?: string | null;
  body: string;
  reactions: Record<string, any>;
  isResolved: boolean;
  resolvedBy?: string | null;
  resolvedAt?: Date | null;
  createdAt: Date;
}

@Injectable()
export class DocumentsService {
  constructor(private readonly enterpriseDb: EnterpriseDbService) {}

  async createDocument(data: {
    baseId: string;
    title: string;
    folderId?: string;
    icon?: string;
    coverImageUrl?: string;
    contentJson?: Record<string, any>;
    contentMarkdown?: string;
    userId?: string;
  }): Promise<IDocument> {
    const db = this.enterpriseDb.db;
    const contentJson = data.contentJson || { type: 'doc', content: [] };
    const contentMarkdown = data.contentMarkdown || '';
    const sizeBytes = Buffer.byteLength(contentMarkdown + JSON.stringify(contentJson), 'utf8');

    const [row] = await db('custom_documents')
      .insert({
        base_id: data.baseId,
        folder_id: data.folderId || null,
        title: data.title,
        icon: data.icon || 'FileText',
        cover_image_url: data.coverImageUrl || null,
        content_json: JSON.stringify(contentJson),
        content_markdown: contentMarkdown,
        size_bytes: sizeBytes,
        updated_by: data.userId || null,
      })
      .returning('*');

    return this.mapDocument(row);
  }

  async getDocumentById(id: string): Promise<IDocument> {
    const db = this.enterpriseDb.db;
    const row = await db('custom_documents').where({ id }).first();
    if (!row) {
      throw new NotFoundException(`Document with ID '${id}' not found`);
    }
    return this.mapDocument(row);
  }

  async listDocuments(baseId: string, folderId?: string): Promise<IDocument[]> {
    const db = this.enterpriseDb.db;
    let query = db('custom_documents').where({ base_id: baseId });
    if (folderId !== undefined) {
      query = query.andWhere({ folder_id: folderId });
    }
    const rows = await query.orderBy('updated_at', 'desc');
    return rows.map((r) => this.mapDocument(r));
  }

  async updateDocument(
    id: string,
    updates: {
      title?: string;
      folderId?: string;
      icon?: string;
      coverImageUrl?: string;
      contentJson?: Record<string, any>;
      contentMarkdown?: string;
    },
    userId?: string
  ): Promise<IDocument> {
    const db = this.enterpriseDb.db;
    const current = await this.getDocumentById(id);

    // Snapshot existing state before updating
    await db('custom_document_revisions').insert({
      document_id: current.id,
      title: current.title,
      content_json: JSON.stringify(current.contentJson),
      content_markdown: current.contentMarkdown,
      saved_by: current.updatedBy || userId || null,
    });

    const newContentJson = updates.contentJson !== undefined ? updates.contentJson : current.contentJson;
    const newContentMarkdown =
      updates.contentMarkdown !== undefined ? updates.contentMarkdown : current.contentMarkdown;
    const sizeBytes = Buffer.byteLength(
      newContentMarkdown + JSON.stringify(newContentJson),
      'utf8'
    );

    const [row] = await db('custom_documents')
      .where({ id })
      .update({
        ...(updates.title !== undefined ? { title: updates.title } : {}),
        ...(updates.folderId !== undefined ? { folder_id: updates.folderId } : {}),
        ...(updates.icon !== undefined ? { icon: updates.icon } : {}),
        ...(updates.coverImageUrl !== undefined ? { cover_image_url: updates.coverImageUrl } : {}),
        content_json: JSON.stringify(newContentJson),
        content_markdown: newContentMarkdown,
        size_bytes: sizeBytes,
        updated_by: userId || current.updatedBy,
        updated_at: new Date(),
      })
      .returning('*');

    return this.mapDocument(row);
  }

  async deleteDocument(id: string): Promise<{ deleted: boolean }> {
    const db = this.enterpriseDb.db;
    const deleted = await db('custom_documents').where({ id }).del();
    if (!deleted) {
      throw new NotFoundException(`Document with ID '${id}' not found`);
    }
    return { deleted: true };
  }

  async listRevisions(documentId: string): Promise<IDocumentRevision[]> {
    const db = this.enterpriseDb.db;
    const rows = await db('custom_document_revisions')
      .where({ document_id: documentId })
      .orderBy('created_at', 'desc');

    return rows.map((r) => ({
      id: r.id,
      documentId: r.document_id,
      title: r.title,
      contentJson: parseJsonSafe(r.content_json, { type: 'doc', content: [] }),
      contentMarkdown: r.content_markdown || '',
      savedBy: r.saved_by,
      createdAt: new Date(r.created_at),
    }));
  }

  async revertRevision(documentId: string, revisionId: string, userId?: string): Promise<IDocument> {
    const db = this.enterpriseDb.db;
    const rev = await db('custom_document_revisions')
      .where({ id: revisionId, document_id: documentId })
      .first();

    if (!rev) {
      throw new NotFoundException(`Revision with ID '${revisionId}' not found`);
    }

    return this.updateDocument(
      documentId,
      {
        title: rev.title,
        contentJson: parseJsonSafe(rev.content_json, { type: 'doc', content: [] }),
        contentMarkdown: rev.content_markdown,
      },
      userId
    );
  }

  async addComment(
    documentId: string,
    data: {
      body: string;
      inlineSelectionId?: string;
      quotedText?: string;
      parentCommentId?: string;
    },
    userId: string,
    userEmail?: string
  ): Promise<IDocumentComment> {
    const db = this.enterpriseDb.db;
    await this.getDocumentById(documentId);

    const [row] = await db('custom_document_comments')
      .insert({
        document_id: documentId,
        inline_selection_id: data.inlineSelectionId || null,
        quoted_text: data.quotedText || null,
        parent_comment_id: data.parentCommentId || null,
        user_id: userId,
        user_email: userEmail || null,
        body: data.body,
        reactions: JSON.stringify({}),
        is_resolved: false,
      })
      .returning('*');

    return this.mapComment(row);
  }

  async listComments(documentId: string): Promise<IDocumentComment[]> {
    const db = this.enterpriseDb.db;
    const rows = await db('custom_document_comments')
      .where({ document_id: documentId })
      .orderBy('created_at', 'asc');

    return rows.map((r) => this.mapComment(r));
  }

  async resolveComment(commentId: string, userId: string): Promise<IDocumentComment> {
    const db = this.enterpriseDb.db;
    const [row] = await db('custom_document_comments')
      .where({ id: commentId })
      .update({
        is_resolved: true,
        resolved_by: userId,
        resolved_at: new Date(),
      })
      .returning('*');

    if (!row) {
      throw new NotFoundException(`Comment with ID '${commentId}' not found`);
    }
    return this.mapComment(row);
  }

  private mapDocument(row: any): IDocument {
    return {
      id: row.id,
      baseId: row.base_id,
      folderId: row.folder_id,
      title: row.title,
      icon: row.icon || 'FileText',
      coverImageUrl: row.cover_image_url,
      contentJson: parseJsonSafe(row.content_json, { type: 'doc', content: [] }),
      contentMarkdown: row.content_markdown || '',
      sizeBytes: Number(row.size_bytes || 0),
      updatedBy: row.updated_by,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  private mapComment(row: any): IDocumentComment {
    return {
      id: row.id,
      documentId: row.document_id,
      inlineSelectionId: row.inline_selection_id,
      quotedText: row.quoted_text,
      parentCommentId: row.parent_comment_id,
      userId: row.user_id,
      userEmail: row.user_email,
      body: row.body,
      reactions: parseJsonSafe(row.reactions, {}),
      isResolved: Boolean(row.is_resolved),
      resolvedBy: row.resolved_by,
      resolvedAt: row.resolved_at ? new Date(row.resolved_at) : null,
      createdAt: new Date(row.created_at),
    };
  }
}
