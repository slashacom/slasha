import { cn } from '~/utils/classname';

type AlertStatusBadgeProps = {
  children: React.ReactNode;
  state: 'ok' | 'warn' | 'muted';
};

const stateClasses = {
  ok: 'bg-emerald-400/10 text-emerald-400',
  warn: 'bg-red-400/10 text-red-400',
  muted: 'bg-white/[0.06] text-text-tertiary',
} as const;

export function AlertStatusBadge(props: AlertStatusBadgeProps) {
  const { children, state } = props;

  return (
    <span
      className={cn(
        'inline-flex rounded-md px-1.5 py-px text-[12px] font-medium',
        stateClasses[state]
      )}
    >
      {children}
    </span>
  );
}
