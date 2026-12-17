import type { ComponentPropsWithRef } from 'react';
import { cn } from '~/utils/classname';

export function Input(props: ComponentPropsWithRef<'input'>) {
  const { className, ...rest } = props;
  return (
    <input
      type="text"
      {...rest}
      className={cn(
        'flex h-8 w-full rounded-lg border border-border bg-bg px-2.5 text-[14px] text-text outline-none placeholder:text-text-tertiary/80 disabled:cursor-not-allowed disabled:opacity-60 file:border-0 file:bg-transparent file:text-sm file:font-medium',
        className
      )}
    />
  );
}
