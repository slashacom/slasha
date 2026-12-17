import { cn } from '~/utils/classname';

type Option = {
  id: string;
  value: string;
};

type ButtonSwitchProps = {
  options: Option[];
  selectedOption: string;
  onSelect: (optionId: string) => void;
  className?: string;
};

export function ButtonSwitch(props: ButtonSwitchProps) {
  const { options, selectedOption, onSelect, className } = props;
  return (
    <div
      className={cn(
        'inline-flex items-center rounded-lg bg-surface-strong p-0.5',
        className
      )}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onSelect(option.id)}
          className={cn(
            'h-7 cursor-pointer rounded-md px-3 text-[13px] transition-colors',
            selectedOption === option.id
              ? 'bg-surface text-text shadow-[0_1px_2px_rgb(0_0_0/25%),0_0_0_1px_var(--color-border)]'
              : 'text-text-tertiary hover:text-text-secondary'
          )}
        >
          {option.value}
        </button>
      ))}
    </div>
  );
}
