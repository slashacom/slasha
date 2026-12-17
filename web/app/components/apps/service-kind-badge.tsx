import type { IconComponent } from '~/components/icons/types';
import { BoltOutline18 } from '~/components/icons/nucleo/BoltOutline18';
import { DatabaseOutline18 } from '~/components/icons/nucleo/DatabaseOutline18';
import { LayersOutline18 } from '~/components/icons/nucleo/LayersOutline18';
import type { Service, ServiceKind } from '~/models/service';
import { cn } from '~/utils/classname';

const KIND_ICONS: Record<ServiceKind, IconComponent> = {
  PostgreSQL: DatabaseOutline18,
  MySQL: DatabaseOutline18,
  MongoDB: LayersOutline18,
  Redis: BoltOutline18,
};

type ServiceKindBadgeProps = {
  service: Service;
};

export function ServiceKindBadge(props: ServiceKindBadgeProps) {
  const { service } = props;
  const Icon = KIND_ICONS[service.kind];

  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-white/[0.06] px-1.5 py-px text-[12px] text-text-secondary">
      <Icon className="size-3 text-text-tertiary" />
      {service.kind} {service.version}
    </span>
  );
}

type ServiceKindIconProps = {
  kind: ServiceKind;
  className?: string;
};

export function ServiceKindIcon(props: ServiceKindIconProps) {
  const { kind, className } = props;
  const Icon = KIND_ICONS[kind];

  return (
    <span
      aria-hidden
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary',
        className
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}
