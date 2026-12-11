import React, { useState, useMemo } from 'react';

export interface DocumentComment {
  id: string;
  documentId: string;
  userId: string;
  userEmail?: string;
  quotedText?: string;
  body: string;
  isResolved: boolean;
  createdAt: string;
  parentCommentId?: string;
}

export interface DocumentRevision {
  id: string;
  documentId: string;
  title: string;
  contentMarkdown: string;
  savedBy?: string;
  createdAt: string;
}

export interface EnterpriseDocumentEditorProps {
  documentId: string;
  baseId: string;
  initialTitle: string;
  initialMarkdown: string;
  initialIcon?: string;
  comments?: DocumentComment[];
  revisions?: DocumentRevision[];
  onSave?: (title: string, markdown: string) => Promise<void>;
  onAddComment?: (body: string, quotedText?: string, parentCommentId?: string) => Promise<void>;
  onResolveComment?: (commentId: string) => Promise<void>;
  onRestoreRevision?: (revisionId: string) => Promise<void>;
}

export const EnterpriseDocumentEditor: React.FC<EnterpriseDocumentEditorProps> = ({
  documentId,
  baseId,
  initialTitle,
  initialMarkdown,
  initialIcon = 'FileText',
  comments = [],
  revisions = [],
  onSave,
  onAddComment,
  onResolveComment,
  onRestoreRevision,
}) => {
  const [title, setTitle] = useState(initialTitle);
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [activeTab, setActiveTab] = useState<'editor' | 'comments' | 'revisions'>('editor');
  const [newCommentText, setNewCommentText] = useState('');
  const [selectedQuote, setSelectedQuote] = useState('');

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setMarkdown(e.target.value);
    setHasUnsavedChanges(true);
  };

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setTitle(e.target.value);
    setHasUnsavedChanges(true);
  };

  const handleSave = async () => {
    if (!onSave) return;
    setIsSaving(true);
    try {
      await onSave(title, markdown);
      setHasUnsavedChanges(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSelection = () => {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (sel && sel.toString().trim().length > 0) {
      setSelectedQuote(sel.toString().trim());
    }
  };

  const handleAddCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentText.trim() || !onAddComment) return;
    await onAddComment(newCommentText, selectedQuote || undefined);
    setNewCommentText('');
    setSelectedQuote('');
  };

  const { rootComments, repliesByParentId } = useMemo(() => {
    const roots: DocumentComment[] = [];
    const replies = new Map<string, DocumentComment[]>();
    for (const c of comments) {
      if (!c.parentCommentId) {
        roots.push(c);
      } else {
        const existing = replies.get(c.parentCommentId);
        if (existing) {
          existing.push(c);
        } else {
          replies.set(c.parentCommentId, [c]);
        }
      }
    }
    return { rootComments: roots, repliesByParentId: replies };
  }, [comments]);

  const getReplies = (parentId: string) => repliesByParentId.get(parentId) || [];

  return (
    <div className="flex flex-col h-full min-h-[600px] bg-card rounded-lg border border-border shadow-sm overflow-hidden text-card-foreground">
      {/* Top Header */}
      <header className="px-6 py-3.5 border-b border-border bg-muted/40 flex items-center justify-between">
        <div className="flex items-center gap-3 flex-1 mr-4">
          <span className="text-xl">📄</span>
          <input
            type="text"
            value={title}
            onChange={handleTitleChange}
            placeholder="Untitled Document..."
            className="text-base font-bold text-foreground bg-transparent border-none focus:outline-none focus:ring-1 focus:ring-ring rounded px-1 flex-1"
          />
        </div>

        <div className="flex items-center gap-3">
          {hasUnsavedChanges && (
            <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">Unsaved changes</span>
          )}

          <div className="flex rounded-lg border border-border bg-background p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('editor')}
              className={`text-xs px-3 py-1 rounded-md font-medium transition-colors ${
                activeTab === 'editor' ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Editor
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('comments')}
              className={`text-xs px-3 py-1 rounded-md font-medium flex items-center gap-1 transition-colors ${
                activeTab === 'comments' ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Comments ({comments.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('revisions')}
              className={`text-xs px-3 py-1 rounded-md font-medium flex items-center gap-1 transition-colors ${
                activeTab === 'revisions' ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              History ({revisions.length})
            </button>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !hasUnsavedChanges}
            className="text-xs px-3.5 py-1.5 rounded-md bg-primary text-primary-foreground font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors shadow-sm"
          >
            {isSaving ? 'Saving...' : 'Save Snapshot'}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Editor Main Canvas */}
        <div
          className={`flex-1 flex flex-col p-6 overflow-y-auto ${
            activeTab !== 'editor' ? 'hidden md:flex' : 'flex'
          }`}
          onMouseUp={handleSelection}
        >
          <textarea
            value={markdown}
            onChange={handleTextChange}
            placeholder="Start typing markdown content here... Tip: Highlight text to attach an inline comment."
            className="flex-1 w-full p-4 font-mono text-sm leading-relaxed border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-none min-h-[400px]"
          />
        </div>

        {/* Comments Sidebar */}
        {activeTab === 'comments' && (
          <aside className="w-full md:w-80 border-l border-border bg-muted/30 flex flex-col p-4">
            <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3">
              Inline Comments
            </h3>

            {/* Selected quote notice */}
            {selectedQuote && (
              <div className="mb-3 p-2 bg-muted border border-border rounded text-xs text-foreground">
                <span className="font-semibold text-primary">Quoting:</span> &ldquo;{selectedQuote}&rdquo;
                <button
                  type="button"
                  onClick={() => setSelectedQuote('')}
                  className="ml-2 text-muted-foreground hover:text-foreground text-xs"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Comment composer */}
            <form onSubmit={handleAddCommentSubmit} className="mb-4">
              <textarea
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="w-full p-2 text-xs border border-input rounded-md bg-background text-foreground focus:ring-1 focus:ring-ring focus:outline-none"
                rows={2}
              />
              <button
                type="submit"
                disabled={!newCommentText.trim()}
                className="mt-1.5 w-full text-xs py-1.5 bg-primary text-primary-foreground rounded-md font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors shadow-sm"
              >
                Post Comment
              </button>
            </form>

            {/* Comments List */}
            <div className="flex-1 overflow-y-auto space-y-3">
              {rootComments.length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-foreground">
                  No comments yet. Select text in document to comment.
                </div>
              ) : (
                rootComments.map((c) => (
                  <div
                    key={c.id}
                    className={`p-3 bg-card rounded-md border text-xs shadow-sm ${
                      c.isResolved ? 'opacity-60 border-border' : 'border-border'
                    }`}
                  >
                    {c.quotedText && (
                      <div className="mb-1.5 pl-2 border-l-2 border-primary text-muted-foreground italic text-[11px]">
                        &ldquo;{c.quotedText}&rdquo;
                      </div>
                    )}
                    <p className="text-foreground">{c.body}</p>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{c.userEmail || c.userId}</span>
                      {!c.isResolved && onResolveComment && (
                        <button
                          type="button"
                          onClick={() => onResolveComment(c.id)}
                          className="text-primary hover:underline"
                        >
                          Resolve
                        </button>
                      )}
                      {c.isResolved && <span className="text-emerald-600 dark:text-emerald-400 font-medium">✓ Resolved</span>}
                    </div>

                    {/* Replies */}
                    {getReplies(c.id).map((r) => (
                      <div
                        key={r.id}
                        className="mt-2 pl-3 border-l border-border text-[11px] space-y-0.5 text-muted-foreground"
                      >
                        <p className="text-foreground">{r.body}</p>
                        <span className="text-[10px] text-muted-foreground">{r.userEmail || r.userId}</span>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
          </aside>
        )}

        {/* Revisions Sidebar */}
        {activeTab === 'revisions' && (
          <aside className="w-full md:w-80 border-l border-border bg-muted/30 flex flex-col p-4">
            <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3">
              Version History
            </h3>
            <div className="flex-1 overflow-y-auto space-y-2.5">
              {revisions.length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-foreground">
                  No historical revisions. Save document to create a version snapshot.
                </div>
              ) : (
                revisions.map((rev, idx) => (
                  <div
                    key={rev.id}
                    className="p-3 bg-card rounded-md border border-border shadow-sm text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">
                        Revision #{revisions.length - idx}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-mono">
                        {new Date(rev.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-muted-foreground text-[11px] line-clamp-2">
                      {rev.contentMarkdown || '(Empty content)'}
                    </p>
                    <div className="pt-1 flex justify-end">
                      {onRestoreRevision && (
                        <button
                          type="button"
                          onClick={() => onRestoreRevision(rev.id)}
                          className="text-[11px] text-primary font-medium hover:underline"
                        >
                          Restore This Version
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
