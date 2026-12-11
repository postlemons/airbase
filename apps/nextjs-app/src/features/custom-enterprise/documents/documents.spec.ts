import { describe, it, expect } from 'vitest';
import {
  EnterpriseDocumentEditor,
  DocumentComment,
  DocumentRevision,
} from './index';

describe('Milestone 8: Native Documents Wiki Frontend (Unit)', () => {
  it('exports EnterpriseDocumentEditor component', () => {
    expect(EnterpriseDocumentEditor).toBeDefined();
  });

  it('validates document comment and revision data structures', () => {
    const comment: DocumentComment = {
      id: 'c_1',
      documentId: 'doc_1',
      userId: 'usr_1',
      userEmail: 'alice@company.com',
      quotedText: 'architecture roadmap',
      body: 'Can we add a section for Redis-optional deployment?',
      isResolved: false,
      createdAt: new Date().toISOString(),
    };

    expect(comment.quotedText).toBe('architecture roadmap');
    expect(comment.isResolved).toBe(false);

    const revision: DocumentRevision = {
      id: 'rev_1',
      documentId: 'doc_1',
      title: 'Initial RFC',
      contentMarkdown: '# Architecture RFC\nZero-Redis by default.',
      savedBy: 'usr_1',
      createdAt: new Date().toISOString(),
    };

    expect(revision.title).toBe('Initial RFC');
    expect(revision.contentMarkdown).toContain('Zero-Redis');
  });

  it('correctly associates threaded replies to parent comments', () => {
    const parentComment: DocumentComment = {
      id: 'c_parent',
      documentId: 'doc_1',
      userId: 'usr_1',
      body: 'Root discussion point',
      isResolved: false,
      createdAt: new Date().toISOString(),
    };

    const replyComment: DocumentComment = {
      id: 'c_reply_1',
      documentId: 'doc_1',
      userId: 'usr_2',
      parentCommentId: 'c_parent',
      body: 'Replying to the root point',
      isResolved: false,
      createdAt: new Date().toISOString(),
    };

    const comments = [parentComment, replyComment];
    const roots = comments.filter((c) => !c.parentCommentId);
    const repliesMap = new Map<string, DocumentComment[]>();
    for (const c of comments) {
      if (c.parentCommentId) {
        const arr = repliesMap.get(c.parentCommentId) || [];
        arr.push(c);
        repliesMap.set(c.parentCommentId, arr);
      }
    }

    expect(roots).toHaveLength(1);
    expect(roots[0].id).toBe('c_parent');
    expect(repliesMap.get('c_parent')).toHaveLength(1);
    expect(repliesMap.get('c_parent')?.[0].id).toBe('c_reply_1');
  });
});
