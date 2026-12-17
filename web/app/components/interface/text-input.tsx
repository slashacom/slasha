import { CheckOutline18 } from '~/components/icons/nucleo/CheckOutline18';
import { LoaderOutline18 } from '~/components/icons/nucleo/LoaderOutline18';
import { XmarkOutline18 } from '~/components/icons/nucleo/XmarkOutline18';
import type { ComponentProps } from 'react';
import { cn } from '~/utils/classname';

type TextInputProps = Omit<ComponentProps<'input'>, 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
  isLoading?: boolean;
  isValid?: boolean;
  isInvalid?: boolean;
  prefix?: string;
  wrapperClassName?: string;
};

export function TextInput(props: TextInputProps) {
  const {
    value,
    onChange,
    className = '',
    isLoading,
    isValid,
    isInvalid,
    prefix,
    wrapperClassName,
    ...rest
  } = props;

  const showIcon = isLoading || isValid || isInvalid;

  return (
    <div className={cn('relative', wrapperClassName)}>
      <label
        className={cn(
          'flex h-9 w-full cursor-text items-center rounded-lg border border-border bg-bg px-3 text-[14px] text-text transition-colors hover:border-border-strong/70 focus-within:border-border-strong focus-within:bg-[#1d1c1c]',
          className
        )}
      >
        {prefix && (
          <span className="mr-px select-none text-text-tertiary">{prefix}</span>
        )}
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 bg-transparent outline-none placeholder:text-text-tertiary"
          {...rest}
        />
      </label>
      {showIcon && (
        <div className="absolute top-1/2 right-3 -translate-y-1/2">
          {isLoading && (
            <LoaderOutline18 className="size-4 animate-spin text-text-tertiary" />
          )}
          {isValid && <CheckOutline18 className="size-4 text-green-500" />}
          {isInvalid && <XmarkOutline18 className="size-4 text-red-500" />}
        </div>
      )}
    </div>
  );
}
