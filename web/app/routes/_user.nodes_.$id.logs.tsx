import { useMemo } from 'react';
import { useParams } from 'react-router';
import { LogViewer } from '~/components/logs/log-viewer';

export default function NodeLogsTab() {
  const params = useParams<{ id: string }>();
  const id = params.id!;
  const endpoints = useMemo(
    () => ({
      list: `/api/nodes/${id}/logs`,
      volume: `/api/nodes/${id}/logs/volume`,
      context: `/api/nodes/${id}/logs/context`,
      stream: `/api/nodes/${id}/logs/stream`,
    }),
    [id]
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-8 py-6">
      <LogViewer endpoints={endpoints} />
    </div>
  );
}
