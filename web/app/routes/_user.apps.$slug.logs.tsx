import { useMemo } from 'react';
import { useParams } from 'react-router';
import { LogViewer } from '~/components/logs/log-viewer';
import {
  appLogEndpoints,
  useAppLogSources,
} from '~/components/logs/use-app-log-sources';

export function meta() {
  return [{ title: 'Logs · slasha' }];
}

export default function AppLogsPage() {
  const params = useParams();
  const slug = params.slug!;
  const endpoints = useMemo(() => appLogEndpoints(slug), [slug]);
  const { sources, sourceNames, markers, deployments } = useAppLogSources(slug);

  return (
    <div className="flex min-h-0 flex-1 flex-col px-8 py-6">
      <LogViewer
        endpoints={endpoints}
        sources={sources}
        deployments={deployments}
        sourceNames={sourceNames}
        markers={markers}
        urlState
      />
    </div>
  );
}
