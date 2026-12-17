import type { IconComponent } from '~/components/icons/types';
import { ChartActivityOutline18 } from '~/components/icons/nucleo/ChartActivityOutline18';
import { CircleCheckOutline18 } from '~/components/icons/nucleo/CircleCheckOutline18';
import { CircleDashedOutline18 } from '~/components/icons/nucleo/CircleDashedOutline18';
import { CircleXmarkOutline18 } from '~/components/icons/nucleo/CircleXmarkOutline18';
import { DatabaseOutline18 } from '~/components/icons/nucleo/DatabaseOutline18';
import { LoaderOutline18 } from '~/components/icons/nucleo/LoaderOutline18';
import { RefreshClockwiseOutline18 } from '~/components/icons/nucleo/RefreshClockwiseOutline18';
import { TrashOutline18 } from '~/components/icons/nucleo/TrashOutline18';
import type { AppRuntimeStatus } from '~/queries/apps';
import { cn } from '~/utils/classname';

type AppRuntimeBadgeProps = {
  status: AppRuntimeStatus;
};

const STATUS_STYLES: Record<
  AppRuntimeStatus,
  { label: string; icon: IconComponent; className: string; spin?: boolean }
> = {
  running: {
    label: 'Live',
    icon: CircleCheckOutline18,
    className: 'bg-emerald-400/10 text-emerald-400',
  },
  deploying: {
    label: 'Deploying',
    icon: LoaderOutline18,
    className: 'bg-sky-400/10 text-sky-400',
    spin: true,
  },
  failed: {
    label: 'Failed',
    icon: CircleXmarkOutline18,
    className: 'bg-red-400/10 text-red-400',
  },
  idle: {
    label: 'Idle',
    icon: CircleDashedOutline18,
    className: 'bg-white/[0.06] text-text-tertiary',
  },
  migrating: {
    label: 'Migrating',
    icon: DatabaseOutline18,
    className: 'bg-purple-400/10 text-purple-400',
    spin: false,
  },
  scaling: {
    label: 'Scaling',
    icon: ChartActivityOutline18,
    className: 'bg-indigo-400/10 text-indigo-400',
    spin: false,
  },
  syncing: {
    label: 'Syncing',
    icon: RefreshClockwiseOutline18,
    className: 'bg-amber-400/10 text-amber-400',
    spin: true,
  },
  purging: {
    label: 'Purging',
    icon: TrashOutline18,
    className: 'bg-rose-400/10 text-rose-400',
    spin: false,
  },
};

export function AppRuntimeBadge(props: AppRuntimeBadgeProps) {
  const { status } = props;
  const style = STATUS_STYLES[status] || STATUS_STYLES.idle;
  const Icon = style.icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-px text-[12px] font-medium',
        style.className
      )}
    >
      <Icon
        className={cn(
          'size-3',
          style.spin && 'animate-spin',
          !style.spin &&
            ['deploying', 'migrating', 'scaling', 'purging'].includes(status) &&
            'animate-pulse'
        )}
      />
      {style.label}
    </span>
  );
}
