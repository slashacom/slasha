import { PlusOutline18 } from '~/components/icons/nucleo/PlusOutline18';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { Page } from '~/components/global/page';
import { Button } from '~/components/interface/button';
import { AppList } from '~/components/apps/app-list';
import { getAppsOptions } from '~/queries/apps';
import { queryClient } from '~/utils/query-client';
import { PageHeader } from '~/components/interface/page-header';

export async function clientLoader() {
  await queryClient.query({ ...getAppsOptions(), staleTime: 'static' });
}

export default function AppsIndex() {
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(getAppsOptions());

  return (
    <Page>
      <PageHeader
        title="Apps"
        description="Apps running on this instance."
        actions={
          <Button
            label="New app"
            icon={<PlusOutline18 className="size-4" />}
            onClick={() => navigate('/apps/new')}
          />
        }
      />

      <div className="mt-6 flex flex-1 flex-col">
        <AppList apps={data.apps ?? []} />
      </div>
    </Page>
  );
}
