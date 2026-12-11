import { Badge, ScrollArea } from '@teable/ui-lib/shadcn';
import Head from 'next/head';
import { useTranslation } from 'next-i18next';
import { Check, ShieldCheck, Lock } from 'lucide-react';

const PERMISSION_ROWS = [
  { category: 'Base & Workspace', name: 'Base Settings & Rename', owner: true, creator: true, editor: false, commenter: false, viewer: false },
  { category: 'Base & Workspace', name: 'Collaborator Management', owner: true, creator: false, editor: false, commenter: false, viewer: false },
  { category: 'Base & Workspace', name: 'Full-Base Snapshot & Restore', owner: true, creator: true, editor: false, commenter: false, viewer: false },
  { category: 'Tables & Schemas', name: 'Create & Delete Tables', owner: true, creator: true, editor: false, commenter: false, viewer: false },
  { category: 'Tables & Schemas', name: 'Add & Modify Field Schema', owner: true, creator: true, editor: false, commenter: false, viewer: false },
  { category: 'Tables & Schemas', name: 'Row-Level Security (RLS) Rules', owner: true, creator: true, editor: false, commenter: false, viewer: false },
  { category: 'Records & Data', name: 'Insert & Update Records', owner: true, creator: true, editor: true, commenter: false, viewer: false },
  { category: 'Records & Data', name: 'Delete & Archive Records', owner: true, creator: true, editor: true, commenter: false, viewer: false },
  { category: 'Records & Data', name: 'Add Comments & Mentions', owner: true, creator: true, editor: true, commenter: true, viewer: false },
  { category: 'Views & Sharing', name: 'Create Personal Views', owner: true, creator: true, editor: true, commenter: true, viewer: true },
  { category: 'Views & Sharing', name: 'Export Data (CSV / JSON)', owner: true, creator: true, editor: true, commenter: false, viewer: false },
  { category: 'Views & Sharing', name: 'Public Share Links & Embeds', owner: true, creator: true, editor: false, commenter: false, viewer: false },
];

export function AuthorityMatrixPage() {
  const { t } = useTranslation('common');

  return (
    <div className="flex h-full flex-col">
      <Head>
        <title>{t('noun.authorityMatrix')}</title>
      </Head>
      <div className="flex shrink-0 items-center justify-between border-b px-8 py-5">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t('noun.authorityMatrix')}</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Enterprise role-based access control and granular permission governance.
          </p>
        </div>
        <Badge variant="outline" className="flex items-center gap-1.5 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <ShieldCheck className="size-3.5" />
          Enterprise RLS Enforced
        </Badge>
      </div>

      <ScrollArea className="flex-1 p-8">
        <div className="mx-auto max-w-5xl rounded-lg border border-border bg-card">
          <div className="border-b border-border p-4">
            <h3 className="text-sm font-semibold text-foreground">Role Permissions Matrix</h3>
            <p className="text-xs text-muted-foreground">
              Overview of effective capabilities granted to workspace collaborators by role level.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Operation</th>
                  <th className="px-4 py-3 font-medium text-center">Owner</th>
                  <th className="px-4 py-3 font-medium text-center">Creator</th>
                  <th className="px-4 py-3 font-medium text-center">Editor</th>
                  <th className="px-4 py-3 font-medium text-center">Commenter</th>
                  <th className="px-4 py-3 font-medium text-center">Viewer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {PERMISSION_ROWS.map((row, idx) => (
                  <tr key={idx} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
                        {row.category}
                      </span>
                      {row.name}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {row.owner ? <Check className="mx-auto size-4 text-emerald-600 dark:text-emerald-400" /> : <Lock className="mx-auto size-3 text-muted-foreground/40" />}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {row.creator ? <Check className="mx-auto size-4 text-emerald-600 dark:text-emerald-400" /> : <Lock className="mx-auto size-3 text-muted-foreground/40" />}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {row.editor ? <Check className="mx-auto size-4 text-emerald-600 dark:text-emerald-400" /> : <Lock className="mx-auto size-3 text-muted-foreground/40" />}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {row.commenter ? <Check className="mx-auto size-4 text-emerald-600 dark:text-emerald-400" /> : <Lock className="mx-auto size-3 text-muted-foreground/40" />}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {row.viewer ? <Check className="mx-auto size-4 text-emerald-600 dark:text-emerald-400" /> : <Lock className="mx-auto size-3 text-muted-foreground/40" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
