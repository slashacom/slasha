import { BoxOutline18 } from '~/components/icons/nucleo/BoxOutline18';
import { PlusOutline18 } from '~/components/icons/nucleo/PlusOutline18';
import { AppCard } from './app-card';
import { EmptyPage } from '~/components/global/empty-page';
import { CardGrid } from '~/components/interface/card-grid';
import type { AppListItem } from '~/queries/apps';

type AppListProps = {
  apps: AppListItem[];
};

export function AppList(props: AppListProps) {
  const { apps } = props;
  if (apps.length === 0) {
    return (
      <EmptyPage
        icon={BoxOutline18}
        fill
        title="No apps yet."
        subtitle="Create one to deploy your first service."
        actionLabel="Create app"
        actionIcon={<PlusOutline18 className="size-3.5" />}
        actionTo="/apps/new"
      />
    );
  }

  return (
    <CardGrid>
      {apps.map((item) => (
        <AppCard key={item.app.id} item={item} />
      ))}
    </CardGrid>
  );
}
