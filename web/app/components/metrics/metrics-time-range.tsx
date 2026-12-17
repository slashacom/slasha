import { HStack } from '~/components/interface/stacks';
import { type TimeRange, TIME_RANGES } from '~/utils/metrics-utils';
import { cn } from '~/utils/classname';

type MetricsTimeRangeProps = {
  value: TimeRange;
  onChange: (range: TimeRange) => void;
  isLoading?: boolean;
};

export function MetricsTimeRange(props: MetricsTimeRangeProps) {
  const { value, onChange, isLoading } = props;

  return (
    <HStack space={0.5} className="rounded-lg bg-surface-strong p-0.5">
      {TIME_RANGES.map((range) => (
        <button
          key={range.hours}
          type="button"
          onClick={() => onChange(range)}
          className={cn(
            'h-7 rounded-md px-3 text-[12px] transition-colors',
            value.hours === range.hours
              ? 'bg-surface text-text shadow-[0_1px_2px_rgb(0_0_0/25%),0_0_0_1px_var(--color-border)]'
              : 'text-text-tertiary hover:text-text-secondary',
            isLoading && 'opacity-70'
          )}
        >
          {range.label}
        </button>
      ))}
    </HStack>
  );
}
