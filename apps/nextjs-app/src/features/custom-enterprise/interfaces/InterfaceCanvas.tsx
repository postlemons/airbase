import React, { useState, useCallback } from 'react';
import { MultiLevelHierarchyTree, HierarchyLevel } from './MultiLevelHierarchyTree';

const EMPTY_LEVELS: HierarchyLevel[] = [];
const NOOP_RECORD_SELECT = () => {};

export interface InterfaceElementConfig {
  id: string;
  type: 'heading' | 'text' | 'multi_level_tree' | 'stat_card' | 'button' | 'view_embed' | string;
  order?: number;
  colSpan?: number; // 1-12 in grid
  title?: string;
  text?: string;
  level?: number;
  value?: string | number;
  change?: string;
  buttonText?: string;
  actionType?: 'open_form' | 'navigate' | 'webhook';
  actionPayload?: Record<string, any>;
  levels?: HierarchyLevel[];
  tableId?: string;
  viewId?: string;
  [key: string]: any;
}

export interface InterfacePageConfig {
  id: string;
  name: string;
  elements: InterfaceElementConfig[];
}

export interface InterfaceSchema {
  pages: InterfacePageConfig[];
  theme?: {
    primaryColor?: string;
    backgroundColor?: string;
  };
}

export interface InterfaceCanvasProps {
  interfaceId: string;
  title: string;
  slug: string;
  isPublished: boolean;
  draftSchema: InterfaceSchema;
  publishedSchema: InterfaceSchema;
  mode?: 'edit' | 'preview' | 'live';
  onSaveDraft?: (draftSchema: InterfaceSchema) => Promise<void>;
  onPublish?: () => Promise<void>;
  onDiscardDraft?: () => Promise<void>;
  onSelectRecord?: (tableId: string, recordId: string) => void;
}

export const InterfaceCanvas: React.FC<InterfaceCanvasProps> = ({
  interfaceId,
  title,
  slug,
  isPublished,
  draftSchema,
  publishedSchema,
  mode = 'edit',
  onSaveDraft,
  onPublish,
  onDiscardDraft,
  onSelectRecord,
}) => {
  const [currentMode, setCurrentMode] = useState<'edit' | 'preview' | 'live'>(mode);
  const activeSchema = currentMode === 'live' ? publishedSchema : draftSchema;
  const pages = activeSchema.pages || [];
  const [activePageId, setActivePageId] = useState<string>(pages[0]?.id || '');

  // Inline Form Modal State
  const [inlineFormState, setInlineFormState] = useState<{
    isOpen: boolean;
    tableId: string;
    formViewId?: string;
    prefill?: Record<string, any>;
  }>({
    isOpen: false,
    tableId: '',
  });

  const activePage = pages.find((p) => p.id === activePageId) || pages[0];

  const handleOpenInlineForm = useCallback(
    (
      tableId: string,
      formViewId?: string,
      prefill?: Record<string, any>
    ) => {
      setInlineFormState({
        isOpen: true,
        tableId,
        formViewId,
        prefill,
      });
    },
    []
  );

  const handleCloseInlineForm = () => {
    setInlineFormState({
      isOpen: false,
      tableId: '',
    });
  };

  const renderElement = (el: InterfaceElementConfig) => {
    switch (el.type) {
      case 'heading': {
        const lvl = Math.min(Math.max(el.level || 1, 1), 6);
        const headingContent = el.title || el.text;
        return (
          <div key={el.id} className="py-2">
            {lvl === 1 && (
              <h1 className="text-2xl font-bold text-foreground tracking-tight">{headingContent}</h1>
            )}
            {lvl === 2 && (
              <h2 className="text-xl font-bold text-foreground tracking-tight">{headingContent}</h2>
            )}
            {lvl === 3 && (
              <h3 className="text-lg font-bold text-foreground tracking-tight">{headingContent}</h3>
            )}
            {lvl >= 4 && (
              <h4 className="text-base font-semibold text-foreground tracking-tight">
                {headingContent}
              </h4>
            )}
          </div>
        );
      }

      case 'text':
        return (
          <div key={el.id} className="py-2 text-sm text-muted-foreground leading-relaxed">
            {el.text}
          </div>
        );

      case 'stat_card':
        return (
          <div
            key={el.id}
            className="p-4 bg-card rounded-lg border border-border shadow-sm flex flex-col justify-between"
          >
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              {el.title}
            </span>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-foreground">{el.value ?? '—'}</span>
              {el.change && (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  {el.change}
                </span>
              )}
            </div>
          </div>
        );

      case 'button':
        return (
          <div key={el.id} className="py-2">
            <button
              type="button"
              onClick={() => {
                if (el.actionType === 'open_form' && el.tableId) {
                  handleOpenInlineForm(el.tableId, el.viewId, el.actionPayload);
                }
              }}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm font-medium hover:bg-primary/90 shadow-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {el.buttonText || el.title || 'Action'}
            </button>
          </div>
        );

      case 'multi_level_tree':
        return (
          <div key={el.id} className="min-h-[360px] my-2">
            <MultiLevelHierarchyTree
              title={el.title || 'Hierarchical Explorer'}
              levels={el.levels || EMPTY_LEVELS}
              onSelectRecord={onSelectRecord || NOOP_RECORD_SELECT}
              onOpenInlineForm={handleOpenInlineForm}
            />
          </div>
        );

      case 'view_embed':
        return (
          <div
            key={el.id}
            className="my-2 p-4 bg-card rounded-lg border border-border shadow-sm"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h4 className="text-sm font-semibold text-foreground">{el.title || 'Embedded View'}</h4>
              <span className="text-xs text-muted-foreground font-mono">Table: {el.tableId}</span>
            </div>
            <div className="py-8 text-center text-xs text-muted-foreground bg-muted/40 mt-3 rounded-md border border-dashed border-border">
              [Teable View Embed: {el.tableId} / {el.viewId || 'default'}]
            </div>
          </div>
        );

      default:
        return (
          <div key={el.id} className="p-3 bg-muted border border-border rounded text-xs text-muted-foreground">
            [Unsupported element: {el.type}]
          </div>
        );
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground">
      {/* Top Navigation Bar */}
      <header className="px-6 py-3.5 bg-card border-b border-border flex items-center justify-between shadow-sm sticky top-0 z-20">
        <div className="flex items-center gap-4">
          <h1 className="text-base font-bold text-foreground">{title}</h1>
          <span className="text-xs px-2 py-0.5 rounded font-mono bg-muted text-muted-foreground">
            /{slug}
          </span>
          <span
            className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
              isPublished
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
            }`}
          >
            {isPublished ? 'Published' : 'Draft Only'}
          </span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-3">
          {mode !== 'live' && (
            <div className="flex items-center rounded-lg border border-border bg-muted/60 p-0.5">
              <button
                type="button"
                onClick={() => setCurrentMode('edit')}
                className={`text-xs px-3 py-1 rounded-md font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                  currentMode === 'edit'
                    ? 'bg-background shadow-sm text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Editor
              </button>
              <button
                type="button"
                onClick={() => setCurrentMode('preview')}
                className={`text-xs px-3 py-1 rounded-md font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                  currentMode === 'preview'
                    ? 'bg-background shadow-sm text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Preview
              </button>
            </div>
          )}

          {currentMode === 'edit' && onDiscardDraft && (
            <button
              type="button"
              onClick={onDiscardDraft}
              className="text-xs px-3 py-1.5 rounded-md border border-input text-foreground hover:bg-accent font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Discard Draft
            </button>
          )}

          {currentMode === 'edit' && onPublish && (
            <button
              type="button"
              onClick={onPublish}
              className="text-xs px-3.5 py-1.5 rounded-md bg-primary text-primary-foreground font-medium hover:bg-primary/90 shadow-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Publish Interface
            </button>
          )}
        </div>
      </header>

      {/* Page Tabs */}
      {pages.length > 1 && (
        <nav className="px-6 bg-card border-b border-border flex items-center gap-2">
          {pages.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActivePageId(p.id)}
              className={`text-xs font-medium py-2.5 px-3 border-b-2 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                activePage?.id === p.id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {p.name}
            </button>
          ))}
        </nav>
      )}

      {/* Canvas Body */}
      <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-4">
        {!activePage ? (
          <div className="p-12 text-center text-muted-foreground">No pages configured in interface</div>
        ) : (
          <div className="space-y-4">
            {activePage.elements.map((el) => renderElement(el))}
          </div>
        )}
      </main>

      {/* Inline Form Modal */}
      {inlineFormState.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inline-form-title"
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        >
          <div className="bg-card text-card-foreground rounded-xl shadow-2xl max-w-lg w-full overflow-hidden border border-border">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/40">
              <h3 id="inline-form-title" className="text-sm font-bold text-foreground">
                New Record: {inlineFormState.tableId}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={handleCloseInlineForm}
                className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-accent text-muted-foreground text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-muted-foreground">
                Submitting into table <span className="font-mono text-foreground">{inlineFormState.tableId}</span>
              </p>
              {inlineFormState.prefill && Object.keys(inlineFormState.prefill).length > 0 && (
                <div className="p-3 bg-muted/50 border border-border rounded-lg text-xs text-foreground">
                  <span className="font-semibold text-primary">Linked Context:</span>
                  <pre className="mt-1 font-mono text-[11px] text-muted-foreground">
                    {JSON.stringify(inlineFormState.prefill, null, 2)}
                  </pre>
                </div>
              )}
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCloseInlineForm}
                  className="px-3 py-1.5 text-xs rounded-md border border-input text-foreground hover:bg-accent font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCloseInlineForm}
                  className="px-4 py-1.5 text-xs rounded-md bg-primary text-primary-foreground font-medium hover:bg-primary/90 shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  Submit Record
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
