import { ArrowRotateAnticlockwiseOutline18 } from '~/components/icons/nucleo/ArrowRotateAnticlockwiseOutline18';
import { CircleXmarkOutline18 } from '~/components/icons/nucleo/CircleXmarkOutline18';
import { DotsOutline18 } from '~/components/icons/nucleo/DotsOutline18';
import { HistoryOutline18 } from '~/components/icons/nucleo/HistoryOutline18';
import { MediaPlayOutline18 } from '~/components/icons/nucleo/MediaPlayOutline18';
import { MediaStopOutline18 } from '~/components/icons/nucleo/MediaStopOutline18';
import { TrashOutline18 } from '~/components/icons/nucleo/TrashOutline18';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { Deployment } from '~/models/deployment';
import {
  useStopDeployment,
  useCancelDeployment,
  useDeleteDeployment,
  useRestartDeployment,
  useRedeployDeployment,
  useRollbackDeployment,
} from '~/queries/deployments';
import { ConfirmationDialog } from '~/components/interface/confirmation-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/interface/dropdown-menu';
import { HStack, VStack } from '~/components/interface/stacks';
import { StatusBadge } from '~/components/interface/status-badge';
import { formatRelativeTime } from '~/utils/date';
import { toast } from 'sonner';

type DeploymentRowProps = {
  deployment: Deployment;
  appSlug: string;
  isCurrent?: boolean;
};

export function DeploymentRow(props: DeploymentRowProps) {
  const { deployment, appSlug, isCurrent = false } = props;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const stopDeployment = useStopDeployment();
  const cancelDeployment = useCancelDeployment();
  const deleteDeployment = useDeleteDeployment();
  const restartDeployment = useRestartDeployment();
  const redeployDeployment = useRedeployDeployment();
  const rollbackDeployment = useRollbackDeployment();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showStopConfirm, setShowStopConfirm] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showRollbackConfirm, setShowRollbackConfirm] = useState(false);

  const invalidate = () => {
    queryClient.invalidateQueries({
      queryKey: ['apps', appSlug, 'deployments'],
    });
  };

  const handleStop = async () => {
    try {
      await stopDeployment.mutateAsync({
        appSlug,
        deploymentId: deployment.id,
      });
      invalidate();
      setShowStopConfirm(false);
    } catch {}
  };

  const handleCancel = async () => {
    try {
      await cancelDeployment.mutateAsync({
        appSlug,
        deploymentId: deployment.id,
      });
      invalidate();
      setShowCancelConfirm(false);
      toast.success('Deployment cancelled');
    } catch (e) {
      toast.error('Failed to cancel deployment: ' + e);
    }
  };

  const handleRestart = async () => {
    try {
      await restartDeployment.mutateAsync({
        appSlug,
        deploymentId: deployment.id,
      });
      invalidate();
      toast.success('App restarted', {
        description:
          'Restarts keep the original env. Use Apply now for changes.',
      });
    } catch (e) {
      toast.error('Failed to restart app: ' + e);
    }
  };

  const handleRedeploy = async () => {
    try {
      await redeployDeployment.mutateAsync({
        appSlug,
        deploymentId: deployment.id,
      });
      invalidate();
      toast.success('Redeploy triggered');
    } catch (e) {
      toast.error('Failed to redeploy: ' + e);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteDeployment.mutateAsync({
        appSlug,
        deploymentId: deployment.id,
      });
      invalidate();
      setShowDeleteConfirm(false);
    } catch (e) {
      toast.error('Failed to delete deployment: ' + e);
    }
  };

  const handleRollback = async () => {
    try {
      const result = await rollbackDeployment.mutateAsync({
        appSlug,
        deploymentId: deployment.id,
      });
      invalidate();
      setShowRollbackConfirm(false);
      toast.success('Rollback triggered');
      navigate(`/apps/${appSlug}/deployments/${result.deployment.id}`);
    } catch (e) {
      toast.error('Failed to roll back: ' + e);
    }
  };

  const canCancel =
    deployment.status === 'Building' || deployment.status === 'Pending';
  const canStop = deployment.status === 'Running';
  const canRestart =
    deployment.status === 'Running' || deployment.status === 'Stopped';
  const canRedeploy =
    deployment.status === 'Running' ||
    deployment.status === 'Stopped' ||
    deployment.status === 'Failed';
  const canRollback = deployment.status === 'Stopped' && !isCurrent;
  const canDelete = deployment.status !== 'Building' && !isCurrent;

  return (
    <>
      <div
        onClick={() =>
          navigate(`/apps/${appSlug}/deployments/${deployment.id}`)
        }
        className="group grid cursor-pointer grid-cols-[1fr_auto] items-center gap-4 px-8 py-4 transition-colors hover:bg-white/[0.02]"
      >
        <VStack space={1.5}>
          <HStack space={3}>
            <span className="font-mono text-[12px] font-semibold text-text transition-colors group-hover:text-primary">
              {deployment.commit_sha.slice(0, 7)}
            </span>
            <StatusBadge status={deployment.status} />
            {isCurrent ? (
              <span className="rounded-[4px] bg-highlight px-1.5 py-px text-[12px] text-highlight-text">
                Current
              </span>
            ) : null}
            <span className="text-[11px] text-text-tertiary">
              {formatRelativeTime(deployment.created_at)}
            </span>
          </HStack>
          <p className="line-clamp-1 text-[13px] text-text-secondary">
            {deployment.commit_message}
          </p>
        </VStack>

        <div onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Deployment actions"
                className="flex size-7 items-center justify-center rounded-md text-text-tertiary opacity-60 transition-all hover:bg-hover hover:text-text group-hover:opacity-100 data-[state=open]:bg-white/5 data-[state=open]:text-text data-[state=open]:opacity-100"
              >
                <DotsOutline18 className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canCancel ? (
                <DropdownMenuItem onClick={() => setShowCancelConfirm(true)}>
                  <CircleXmarkOutline18 className="size-3.5" />
                  Cancel
                </DropdownMenuItem>
              ) : null}
              {canStop ? (
                <DropdownMenuItem onClick={() => setShowStopConfirm(true)}>
                  <MediaStopOutline18 className="size-3.5" />
                  Stop
                </DropdownMenuItem>
              ) : null}
              {canRestart ? (
                <DropdownMenuItem onClick={handleRestart}>
                  <MediaPlayOutline18 className="size-3.5" />
                  Restart
                </DropdownMenuItem>
              ) : null}
              {canRedeploy ? (
                <DropdownMenuItem onClick={handleRedeploy}>
                  <ArrowRotateAnticlockwiseOutline18 className="size-3.5" />
                  Redeploy
                </DropdownMenuItem>
              ) : null}
              {canRollback ? (
                <DropdownMenuItem onClick={() => setShowRollbackConfirm(true)}>
                  <HistoryOutline18 className="size-3.5" />
                  Rollback
                </DropdownMenuItem>
              ) : null}
              {canDelete ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setShowDeleteConfirm(true)}
                  >
                    <TrashOutline18 className="size-3.5" />
                    Delete
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <ConfirmationDialog
        open={showRollbackConfirm}
        onOpenChange={setShowRollbackConfirm}
        title="Rollback Deployment"
        description={`Roll back to commit ${deployment.commit_sha.slice(0, 7)}? A new deployment will be created.`}
        confirmLabel="Rollback"
        isDestructive={false}
        onConfirm={handleRollback}
      />

      <ConfirmationDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title="Delete Deployment"
        description="Removes its container and logs permanently."
        confirmLabel="Delete"
        onConfirm={handleDelete}
      />

      <ConfirmationDialog
        open={showStopConfirm}
        onOpenChange={setShowStopConfirm}
        title="Stop Deployment"
        description="The app goes offline until you restart or redeploy."
        confirmLabel="Stop"
        isDestructive={false}
        onConfirm={handleStop}
      />

      <ConfirmationDialog
        open={showCancelConfirm}
        onOpenChange={setShowCancelConfirm}
        title="Cancel Deployment"
        description="The build stops and the deployment is cancelled."
        confirmLabel="Cancel Deployment"
        onConfirm={handleCancel}
      />
    </>
  );
}
