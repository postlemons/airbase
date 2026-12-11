import React, { useState, useEffect } from 'react';

export interface HierarchyLevel {
  level: number;
  label: string;
  tableId: string;
  formViewId?: string;
  primaryFieldName: string;
  badgeFields: string[];
  parentLinkFieldName?: string;
}

export interface MultiLevelHierarchyTreeProps {
  title: string;
  levels: HierarchyLevel[];
  onSelectRecord: (tableId: string, recordId: string) => void;
  onOpenInlineForm: (tableId: string, formViewId?: string, prefill?: Record<string, any>) => void;
  initialRecordsFetcher?: (
    tableId: string,
    parentField?: string,
    parentValue?: string
  ) => Promise<any[]>;
}

export const MultiLevelHierarchyTree: React.FC<MultiLevelHierarchyTreeProps> = React.memo(
  ({
    title,
    levels,
    onSelectRecord,
    onOpenInlineForm,
    initialRecordsFetcher,
  }) => {
    const [rootRows, setRootRows] = useState<any[]>([]);
    const [childrenByParentKey, setChildrenByParentKey] = useState<Record<string, any[]>>({});
    const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
    const [isLoading, setIsLoading] = useState<boolean>(false);

    const fetchRecords = async (tableId: string, parentField?: string, parentValue?: string) => {
      if (initialRecordsFetcher) {
        return initialRecordsFetcher(tableId, parentField, parentValue);
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const url = new URL(`/api/table/${tableId}/record`, origin || 'http://localhost:3000');
      url.searchParams.set('fieldKeyType', 'name');
      if (parentField && parentValue) {
        url.searchParams.set(
          'filter',
          JSON.stringify({
            conjunction: 'and',
            filterSet: [{ fieldId: parentField, operator: 'is', value: parentValue }],
          })
        );
      }
      try {
        const res = await fetch(url.toString(), { credentials: 'same-origin' });
        if (!res.ok) return [];
        const data = await res.json();
        return data.records || [];
      } catch {
        return [];
      }
    };

    useEffect(() => {
      if (levels[0]) {
        setIsLoading(true);
        fetchRecords(levels[0].tableId)
          .then(setRootRows)
          .finally(() => setIsLoading(false));
      }
    }, [levels]);

    const toggleNode = async (levelIdx: number, record: any) => {
      const key = `${levelIdx}:${record.id}`;
      const nextState = !expandedKeys[key];
      setExpandedKeys((prev) => ({ ...prev, [key]: nextState }));

      if (nextState && !childrenByParentKey[key] && levels[levelIdx + 1]) {
        const nextLvl = levels[levelIdx + 1];
        const childRecords = await fetchRecords(
          nextLvl.tableId,
          nextLvl.parentLinkFieldName,
          record.fields?.[levels[levelIdx].primaryFieldName] || record.id
        );
        setChildrenByParentKey((prev) => ({ ...prev, [key]: childRecords }));
      }
    };

    const renderLevel = (levelIdx: number, rows: any[]) => {
      const cfg = levels[levelIdx];
      if (!cfg) return null;

      return (
        <div
          className={
            levelIdx > 0
              ? 'pl-6 border-l border-border ml-3 divide-y divide-border'
              : 'divide-y divide-border'
          }
        >
        {rows.map((row) => {
          const key = `${levelIdx}:${row.id}`;
          const isExpanded = !!expandedKeys[key];
          const hasNextLevel = levelIdx + 1 < levels.length;

          return (
            <div
              key={row.id}
              className="bg-card"
              style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 44px' }}
            >
              <div className="flex items-center justify-between px-4 py-2.5 hover:bg-accent/50 transition-colors">
                <div className="flex items-center gap-2.5">
                  {hasNextLevel && (
                    <button
                      type="button"
                      aria-label={isExpanded ? 'Collapse node' : 'Expand node'}
                      onClick={() => toggleNode(levelIdx, row)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded hover:bg-accent text-xs text-muted-foreground transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {isExpanded ? '▼' : '▶'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectRecord(cfg.tableId, row.id)}
                    className="font-medium text-foreground hover:text-primary transition-colors text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none rounded"
                  >
                    {row.fields?.[cfg.primaryFieldName] || row.name || row.id}
                  </button>
                  {cfg.badgeFields.map((bf) =>
                    row.fields?.[bf] ? (
                      <span
                        key={bf}
                        className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border"
                      >
                        {String(row.fields[bf])}
                      </span>
                    ) : null
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {hasNextLevel && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenInlineForm(
                          levels[levelIdx + 1].tableId,
                          levels[levelIdx + 1].formViewId,
                          {
                            [levels[levelIdx + 1].parentLinkFieldName || 'parent']: row.id,
                          }
                        )
                      }
                      className="text-xs text-primary hover:underline px-2 py-1 font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none rounded"
                    >
                      + Add {levels[levelIdx + 1].label}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectRecord(cfg.tableId, row.id)}
                    className="text-xs px-2.5 py-1 rounded-md border border-input text-foreground hover:bg-accent transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    Expand
                  </button>
                </div>
              </div>

              {hasNextLevel && isExpanded && renderLevel(levelIdx + 1, childrenByParentKey[key] || [])}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-card rounded-lg border border-border shadow-sm overflow-hidden text-card-foreground">
      <div className="px-4 py-3 border-b border-border bg-muted/40 flex items-center justify-between">
        <h3 className="font-semibold text-foreground text-sm">{title}</h3>
        {levels[0] && (
          <button
            type="button"
            onClick={() => onOpenInlineForm(levels[0].tableId, levels[0].formViewId)}
            className="text-xs bg-primary text-primary-foreground px-3 py-1.5 rounded-md font-medium hover:bg-primary/90 transition-colors shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            + New {levels[0].label}
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="p-4 text-center text-xs text-muted-foreground">Loading records...</div>
        ) : rootRows.length === 0 ? (
          <div className="p-4 text-center text-xs text-muted-foreground">No records found</div>
        ) : (
          renderLevel(0, rootRows)
        )}
      </div>
    </div>
  );
});
