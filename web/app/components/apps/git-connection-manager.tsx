import { CheckOutline18 } from '~/components/icons/nucleo/CheckOutline18';
import { CodeBranchOutline18 } from '~/components/icons/nucleo/CodeBranchOutline18';
import { ExternalLinkOutline18 } from '~/components/icons/nucleo/ExternalLinkOutline18';
import { LinkOutline18 } from '~/components/icons/nucleo/LinkOutline18';
import { PencilOutline18 } from '~/components/icons/nucleo/PencilOutline18';
import { RefreshClockwiseOutline18 } from '~/components/icons/nucleo/RefreshClockwiseOutline18';
import { XmarkOutline18 } from '~/components/icons/nucleo/XmarkOutline18';
import { useState } from 'react';
import type { App } from '~/models/app';
import type { GitAppConnection } from '~/queries/apps';
import {
  useGetRemoteBranchesQuery,
  useUpdateConnectionBranch,
} from '~/queries/connections';
import { useSyncApp } from '~/queries/apps';
import { BranchSelect } from './branch-select';
import { Button } from '~/components/interface/button';
import { Input } from '~/components/interface/input';
import { toast } from 'sonner';
import { SettingsCard } from '~/components/interface/settings-card';

type Props = {
  app: App;
  connection?: GitAppConnection;
};

export function GitConnectionManager(props: Props) {
  const { app, connection } = props;
  const [isEditingBranch, setIsEditingBranch] = useState(false);
  const [branchValue, setBranchValue] = useState(app.default_branch);

  const { data: remoteBranches, isFetching: branchesLoading } =
    useGetRemoteBranchesQuery(connection?.clone_url || '');

  const updateBranch = useUpdateConnectionBranch(app.slug);
  const syncApp = useSyncApp();

  if (app.source !== 'git' || !connection) {
    return null;
  }

  const handleSaveBranch = async () => {
    if (!branchValue.trim()) {
      return;
    }
    try {
      await updateBranch.mutateAsync(branchValue.trim());
      setIsEditingBranch(false);
      toast.success('Successfully updated default branch');
    } catch (err: any) {
      toast.error(err.message || 'Failed to update branch');
    }
  };

  const handleSync = async () => {
    const promise = syncApp.mutateAsync(app.slug);

    toast.promise(promise, {
      loading: 'Syncing repository...',
      success: 'Repository synced successfully',
      error: 'Failed to sync repository',
    });
  };

  const body = (
    <div className="p-6">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[12px] text-text-tertiary">
            <LinkOutline18 className="size-3.5" />
            Repository
          </div>
          <a
            href={connection.clone_url}
            target="_blank"
            rel="noreferrer"
            className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-text hover:underline"
          >
            <span className="truncate">{connection.clone_url}</span>
            <ExternalLinkOutline18 className="size-3.5 shrink-0 text-text-tertiary" />
          </a>
        </div>
        <div>
          <div className="flex items-center gap-2 text-[12px] text-text-tertiary">
            <CodeBranchOutline18 className="size-3.5" />
            Branch
          </div>
          {isEditingBranch ? (
            <div className="mt-1.5 flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                {remoteBranches || branchesLoading ? (
                  <BranchSelect
                    branches={remoteBranches?.branches || []}
                    value={branchValue}
                    onChange={setBranchValue}
                    isLoading={branchesLoading}
                  />
                ) : (
                  <Input
                    value={branchValue}
                    onChange={(e) => setBranchValue(e.target.value)}
                    className="h-8 text-[13px]"
                  />
                )}
              </div>
              <Button
                color="primary"
                size="sm"
                variant="ghost"
                icon={<CheckOutline18 className="size-4" />}
                onClick={handleSaveBranch}
                isLoading={updateBranch.isPending}
              />
              <Button
                color="neutral"
                size="sm"
                variant="ghost"
                icon={<XmarkOutline18 className="size-4" />}
                onClick={() => {
                  setIsEditingBranch(false);
                  setBranchValue(app.default_branch);
                }}
                isDisabled={updateBranch.isPending}
              />
            </div>
          ) : (
            <div className="mt-1.5 flex items-center gap-2">
              <p className="font-mono text-[13px] font-medium text-text">
                {app.default_branch}
              </p>
              <Button
                color="neutral"
                size="sm"
                variant="ghost"
                icon={<PencilOutline18 className="size-3.5" />}
                onClick={() => setIsEditingBranch(true)}
                title="Edit Branch"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <SettingsCard
      icon={CodeBranchOutline18}
      title="Repository"
      actions={
        <Button
          variant="ghost"
          icon={<RefreshClockwiseOutline18 className="size-4" />}
          onClick={handleSync}
          isDisabled={syncApp.isPending}
          title="Sync"
        />
      }
      body={body}
    />
  );
}
