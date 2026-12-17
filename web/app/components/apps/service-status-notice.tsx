import { CircleDashedOutline18 } from '~/components/icons/nucleo/CircleDashedOutline18';
import { CircleWarningOutline18 } from '~/components/icons/nucleo/CircleWarningOutline18';
import { CircleXmarkOutline18 } from '~/components/icons/nucleo/CircleXmarkOutline18';
import { toast } from 'sonner';
import type { Service } from '~/models/service';
import {
  type ServiceRuntimeStatus,
  useRedeployService,
  useRestartService,
} from '~/queries/services';
import { Button } from '~/components/interface/button';
import { HStack, VStack } from '~/components/interface/stacks';

type ServiceStatusNoticeProps = {
  appSlug: string;
  service: Service;
  runtimeStatus?: ServiceRuntimeStatus;
};

export function ServiceStatusNotice(props: ServiceStatusNoticeProps) {
  const { appSlug, service, runtimeStatus } = props;
  const redeployService = useRedeployService();
  const restartService = useRestartService();

  const status = (runtimeStatus || service.status).toLowerCase();

  const handleRedeploy = async () => {
    try {
      await redeployService.mutateAsync({ appSlug, serviceId: service.id });
      toast.success('Service redeploy started.');
    } catch (err) {
      toast.error('Failed to redeploy service: ' + err);
    }
  };

  const handleRestart = async () => {
    try {
      await restartService.mutateAsync({ appSlug, serviceId: service.id });
      toast.success('Service restart triggered.');
    } catch (err) {
      toast.error('Failed to restart service: ' + err);
    }
  };

  if (status === 'restoring') {
    return (
      <HStack
        space={3}
        alignItems="start"
        className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-4 py-3"
      >
        <CircleDashedOutline18 className="mt-0.5 size-4 shrink-0 animate-spin text-amber-400" />
        <VStack space={1}>
          <span className="text-[13px] font-medium text-text">
            Restoring database snapshot
          </span>
          <span className="text-[12px] leading-5 text-text-tertiary">
            A snapshot is currently being restored into this service. The
            container will restart automatically once the restore finishes.
          </span>
        </VStack>
      </HStack>
    );
  }

  if (status === 'backing up') {
    return (
      <HStack
        space={3}
        alignItems="start"
        className="rounded-xl border border-sky-400/20 bg-sky-400/[0.06] px-4 py-3"
      >
        <CircleDashedOutline18 className="mt-0.5 size-4 shrink-0 animate-spin text-sky-400" />
        <VStack space={1}>
          <span className="text-[13px] font-medium text-text">
            Generating database snapshot
          </span>
          <span className="text-[12px] leading-5 text-text-tertiary">
            A database snapshot is currently being captured and stored.
          </span>
        </VStack>
      </HStack>
    );
  }

  if (status === 'provisioning') {
    return (
      <HStack
        space={3}
        alignItems="start"
        className="rounded-xl border border-sky-400/20 bg-sky-400/[0.06] px-4 py-3"
      >
        <CircleDashedOutline18 className="mt-0.5 size-4 shrink-0 animate-spin text-sky-400" />
        <VStack space={1}>
          <span className="text-[13px] font-medium text-text">
            Provisioning
          </span>
          <span className="text-[12px] leading-5 text-text-tertiary">
            Pulling the {service.kind} {service.version} image and starting the
            container. This page refreshes on its own; the logs below stream the
            container&apos;s startup output.
          </span>
        </VStack>
      </HStack>
    );
  }

  if (service.status === 'Failed') {
    return (
      <HStack
        space={3}
        alignItems="start"
        className="rounded-xl border border-red-400/20 bg-red-400/[0.06] px-4 py-3"
      >
        <CircleXmarkOutline18 className="mt-0.5 size-4 shrink-0 text-red-400" />
        <VStack space={1} className="min-w-0 flex-1">
          <span className="text-[13px] font-medium text-text">
            Failed to start
          </span>
          <span className="text-[12px] leading-5 text-text-tertiary">
            The container exited before it became healthy. The logs below hold
            its last output. The usual causes are a bad variable, an unsupported
            version, or the node running out of memory. Fix the cause, then
            redeploy to recreate the container.
          </span>
        </VStack>
        <Button
          label="Redeploy"
          color="neutral"
          size="sm"
          onClick={handleRedeploy}
          isLoading={redeployService.isPending}
          isDisabled={redeployService.isPending}
        />
      </HStack>
    );
  }

  if (service.status === 'Stopped') {
    return (
      <HStack
        space={3}
        alignItems="start"
        className="rounded-xl border border-border bg-surface/50 px-4 py-3"
      >
        <CircleWarningOutline18 className="mt-0.5 size-4 shrink-0 text-text-tertiary" />
        <VStack space={1} className="min-w-0 flex-1">
          <span className="text-[13px] font-medium text-text">Stopped</span>
          <span className="text-[12px] leading-5 text-text-tertiary">
            Its data volume is intact, but apps referencing its variables cannot
            connect until it is running again.
          </span>
        </VStack>
        <Button
          label="Restart"
          color="neutral"
          size="sm"
          onClick={handleRestart}
          isLoading={restartService.isPending}
          isDisabled={restartService.isPending}
        />
      </HStack>
    );
  }

  return null;
}
