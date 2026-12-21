import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { getCronsOptions } from '~/queries/crons';
import { getDeploymentsOptions } from '~/queries/deployments';
import { getAppServicesOptions } from '~/queries/services';
import { formatRelativeTime } from '~/utils/date';
import type { FilterOption } from './log-filter-bar';
import type { LogEndpoints, LogMarker, LogSourceOption } from './log-utils';

export function appLogEndpoints(slug: string): LogEndpoints {
  const base = `/api/apps/${slug}/logs`;
  return {
    list: base,
    volume: `${base}/volume`,
    context: `${base}/context`,
    stream: `${base}/stream`,
  };
}

export function useAppLogSources(slug: string) {
  const services = useQuery(getAppServicesOptions(slug));
  const crons = useQuery(getCronsOptions(slug));
  const deployments = useQuery(getDeploymentsOptions(slug));

  return useMemo(() => {
    const serviceItems = services.data?.services ?? [];
    const cronItems = crons.data?.crons ?? [];

    const sources: LogSourceOption[] = [
      { value: 'web', label: 'Web' },
      { value: 'worker', label: 'Worker' },
      { value: 'build', label: 'Build and deploy' },
      ...serviceItems.map((item) => ({
        value: `service:${item.service.id}`,
        label: item.service.name,
      })),
      ...cronItems.map((cron) => ({
        value: `cron:${cron.id}`,
        label: `Cron · ${cron.name}`,
      })),
    ];

    const sourceNames: Record<string, string> = {};
    for (const item of serviceItems) {
      sourceNames[item.service.id] = item.service.name;
    }

    const deploymentItems = deployments.data?.deployments ?? [];
    const deploymentOptions: FilterOption[] = deploymentItems.map(
      (deployment) => ({
        value: deployment.id,
        label:
          deployment.commit_message.split('\n')[0] ||
          deployment.commit_sha.slice(0, 7),
        hint: `${deployment.commit_sha.slice(0, 7)} · ${formatRelativeTime(deployment.created_at)}`,
      })
    );

    const markers: LogMarker[] = deploymentItems.map((deployment) => ({
      at: deployment.created_at,
      label: `Deploy ${deployment.commit_sha.slice(0, 7)}`,
    }));

    return {
      sources,
      sourceNames,
      markers,
      deployments: deploymentOptions,
    };
  }, [services.data, crons.data, deployments.data]);
}
