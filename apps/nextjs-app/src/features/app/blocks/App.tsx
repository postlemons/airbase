import { Badge, Button } from '@teable/ui-lib/shadcn';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import { LayoutDashboard, Plus, Sparkles } from 'lucide-react';

export function AppPage() {
  const { t } = useTranslation('common');
  const router = useRouter();
  const baseId = router.query.baseId as string;

  return (
    <div className="flex h-full flex-col">
      <Head>
        <title>{t('noun.app')}</title>
      </Head>
      <div className="flex shrink-0 items-center justify-between border-b px-8 py-5">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Application Builder</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Build custom interfaces, pages, and interactive dashboards powered by your tables.
          </p>
        </div>
        <Badge variant="outline" className="flex items-center gap-1.5 border-primary/30 bg-primary/10 text-primary">
          <Sparkles className="size-3.5" />
          Enterprise Builder Active
        </Badge>
      </div>

      <div className="flex flex-1 items-center justify-center p-8">
        <div className="flex max-w-md flex-col items-center text-center">
          <div className="mb-4 rounded-full bg-primary/10 p-4 text-primary">
            <LayoutDashboard className="size-8" />
          </div>
          <h3 className="text-lg font-semibold text-foreground">Custom Interfaces & Dashboards</h3>
          <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
            Create multi-page applications, custom detail views, form landing pages, and interactive
            reporting dashboards bound directly to your Supabase PostgreSQL tables.
          </p>
          <div className="mt-6 flex gap-3">
            <Button size="sm" asChild>
              <Link href={baseId ? `/base/${baseId}/design` : '/space'}>
                <Plus className="me-1.5 size-4" />
                Create New Interface
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
