import { CheckOutline18 } from '~/components/icons/nucleo/CheckOutline18';
import { CopyOutline18 } from '~/components/icons/nucleo/CopyOutline18';
import { TerminalOutline18 } from '~/components/icons/nucleo/TerminalOutline18';
import { useState } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getDeploymentOptions } from '~/queries/deployments';
import { getAppOptions } from '~/queries/apps';
import { HStack, VStack } from '~/components/interface/stacks';
import { StatusBadge } from '~/components/interface/status-badge';
import { LogStream } from '~/components/global/log-stream';
import { formatRelativeTime, parseUTC } from '~/utils/date';
import { queryClient } from '~/utils/query-client';

type CommitButtonProps = {
  sha: string;
};

function CommitButton(props: CommitButtonProps) {
  const { sha } = props;
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(sha);
      setCopied(true);
      toast.success('Commit SHA copied');
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy ${sha}`}
      className="group inline-flex items-center gap-1.5 rounded font-mono text-[12px] text-text-tertiary transition-colors hover:text-text"
    >
      {sha.slice(0, 7)}
      {copied ? (
        <CheckOutline18 className="size-3 text-emerald-400" />
      ) : (
        <CopyOutline18 className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
      )}
    </button>
  );
}

export async function clientLoader(args: {
  params: { slug: string; id: string };
}) {
  const { params } = args;
  await Promise.all([
    queryClient.query({ ...getAppOptions(params.slug), staleTime: 'static' }),
    queryClient.query({
      ...getDeploymentOptions(params.slug, params.id),
      staleTime: 'static',
    }),
  ]);
}

function formatDuration(start: string, end: string): string {
  const ms = parseUTC(end).getTime() - parseUTC(start).getTime();
  if (ms < 0) {
    return '—';
  }
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `${minutes}m ${rem}s`;
}

type MetaItemProps = {
  label: string;
  children: React.ReactNode;
};

function MetaItem(props: MetaItemProps) {
  const { label, children } = props;
  return (
    <VStack space={1}>
      <span className="text-[12px] text-text-tertiary">{label}</span>
      <div className="text-[13px] text-text">{children}</div>
    </VStack>
  );
}

export default function DeploymentDetailPage() {
  const { slug, id } = useParams();

  const { data: deploymentData } = useQuery({
    ...getDeploymentOptions(slug!, id!),
    refetchInterval: (query) => {
      const status = query.state.data?.deployment.status;
      return status === 'Pending' || status === 'Building' ? 2000 : false;
    },
  });

  const deployment = deploymentData?.deployment;
  if (!deployment) {
    return null;
  }
  const isTerminal =
    deployment.status === 'Running' ||
    deployment.status === 'Failed' ||
    deployment.status === 'Stopped';

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-bg">
      <div className="flex min-h-0 flex-1 flex-col gap-6 px-8 py-6">
        <div className="grid grid-cols-2 gap-6 rounded-lg border border-border bg-surface/30 p-6 sm:grid-cols-4">
          <MetaItem label="Commit">
            <CommitButton sha={deployment.commit_sha} />
          </MetaItem>
          <MetaItem label="Status">
            <StatusBadge status={deployment.status} />
          </MetaItem>
          <MetaItem label="Created">
            {formatRelativeTime(deployment.created_at)}
          </MetaItem>
          <MetaItem label="Duration">
            {isTerminal
              ? formatDuration(deployment.created_at, deployment.updated_at)
              : 'In progress…'}
          </MetaItem>
          <div className="col-span-2 sm:col-span-4">
            <MetaItem label="Message">
              <span className="text-text-secondary">
                {deployment.commit_message || '—'}
              </span>
            </MetaItem>
          </div>
        </div>

        <VStack space={3} className="flex min-h-0 flex-1 flex-col mt-4">
          <LogStream
            url={`/api/apps/${slug}/deployments/${id}`}
            title="Logs"
            resourceKind="deployment"
            live={
              deployment.status !== 'Failed' && deployment.status !== 'Stopped'
            }
            className="min-h-0 flex-1"
          />
        </VStack>
      </div>
    </div>
  );
}
