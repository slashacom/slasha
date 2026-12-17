import type { IconComponent } from '~/components/icons/types';
import { CircleCheckOutline18 } from '~/components/icons/nucleo/CircleCheckOutline18';
import { CircleDashedOutline18 } from '~/components/icons/nucleo/CircleDashedOutline18';
import { CircleWarningOutline18 } from '~/components/icons/nucleo/CircleWarningOutline18';
import { CircleXmarkOutline18 } from '~/components/icons/nucleo/CircleXmarkOutline18';
import { ClockOutline18 } from '~/components/icons/nucleo/ClockOutline18';
import type { NodeStatus } from '~/models/node';
import type { NodeConnectionStatus } from '~/queries/nodes';
import { cn } from '~/utils/classname';

export type StatusKind =
  | 'Pending'
  | 'Building'
  | 'Provisioning'
  | 'Running'
  | 'Failed'
  | 'Stopped'
  | 'Restoring'
  | 'Backing up'
  | 'Restarting'
  | 'Stopping'
  | 'Deleting'
  | string;

type StatusConfig = {
  icon: IconComponent;
  color: string;
  bg: string;
  spin?: boolean;
  label: string;
};

const STATUS_CONFIG: Record<string, StatusConfig> = {
  pending: {
    icon: ClockOutline18,
    color: 'text-text-tertiary',
    bg: 'bg-white/[0.06]',
    label: 'Pending',
  },
  building: {
    icon: CircleDashedOutline18,
    color: 'text-sky-400',
    bg: 'bg-sky-400/10',
    spin: true,
    label: 'Building',
  },
  provisioning: {
    icon: CircleDashedOutline18,
    color: 'text-sky-400',
    bg: 'bg-sky-400/10',
    spin: true,
    label: 'Provisioning',
  },
  running: {
    icon: CircleCheckOutline18,
    color: 'text-emerald-400',
    bg: 'bg-emerald-400/10',
    label: 'Running',
  },
  failed: {
    icon: CircleXmarkOutline18,
    color: 'text-red-400',
    bg: 'bg-red-400/10',
    label: 'Failed',
  },
  stopped: {
    icon: CircleWarningOutline18,
    color: 'text-text-tertiary',
    bg: 'bg-white/5',
    label: 'Stopped',
  },
  restoring: {
    icon: CircleDashedOutline18,
    color: 'text-amber-400',
    bg: 'bg-amber-400/10',
    spin: true,
    label: 'Restoring',
  },
  'backing up': {
    icon: CircleDashedOutline18,
    color: 'text-sky-400',
    bg: 'bg-sky-400/10',
    spin: true,
    label: 'Backing up',
  },
  restarting: {
    icon: CircleDashedOutline18,
    color: 'text-sky-400',
    bg: 'bg-sky-400/10',
    spin: true,
    label: 'Restarting',
  },
  stopping: {
    icon: CircleDashedOutline18,
    color: 'text-text-tertiary',
    bg: 'bg-white/5',
    spin: true,
    label: 'Stopping',
  },
  deleting: {
    icon: CircleDashedOutline18,
    color: 'text-red-400',
    bg: 'bg-red-400/10',
    spin: true,
    label: 'Deleting',
  },
};

type StatusBadgeProps = {
  status: StatusKind;
};

export function StatusBadge(props: StatusBadgeProps) {
  const { status } = props;
  const normalizedKey = status.toLowerCase();
  const config = STATUS_CONFIG[normalizedKey] ?? {
    icon: CircleWarningOutline18,
    color: 'text-text-secondary',
    bg: 'bg-white/5',
    label: status,
  };
  const Icon = config.icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-1.5 py-px text-[12px] font-medium capitalize',
        config.color,
        config.bg
      )}
    >
      <Icon className={cn('size-3', config.spin && 'animate-spin')} />
      {config.label}
    </span>
  );
}

type NodeStatusBadgeProps = {
  status: NodeStatus;
  connectionStatus: NodeConnectionStatus;
};

export function NodeStatusBadge(props: NodeStatusBadgeProps) {
  const { status, connectionStatus } = props;

  if (status === 'Ready') {
    if (connectionStatus === 'online') {
      return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-emerald-400/10 px-1.5 py-px text-[12px] font-medium text-emerald-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          Online
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-red-400/10 px-1.5 py-px text-[12px] font-medium text-red-400">
        <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
        Offline
      </span>
    );
  }

  if (status === 'SettingUp') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-amber-400/10 px-1.5 py-px text-[12px] font-medium text-amber-400">
        <CircleDashedOutline18 className="size-3 animate-spin" />
        Setting Up
      </span>
    );
  }

  if (status === 'Deleting') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-red-400/10 px-1.5 py-px text-[12px] font-medium text-red-400">
        <CircleDashedOutline18 className="size-3 animate-spin" />
        Deleting
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-red-400/10 px-1.5 py-px text-[12px] font-medium text-red-400">
      <CircleWarningOutline18 className="size-3" />
      Error
    </span>
  );
}
