import { ChevronDownOutline18 } from '~/components/icons/nucleo/ChevronDownOutline18';
import type { ComponentPropsWithRef } from 'react';
import { cn } from '~/utils/classname';

export function Select(props: ComponentPropsWithRef<'select'>) {
  const { className, children, ...rest } = props;
  return (
    <div className="relative">
      <select
        {...rest}
        className={cn(
          'flex h-9 cursor-pointer appearance-none w-full rounded-lg border border-border bg-bg px-3 text-[14px] text-text outline-none transition-colors hover:border-border-strong/70 focus:border-border-strong focus:bg-[#1d1c1c] placeholder:text-text-tertiary/80 disabled:cursor-not-allowed disabled:opacity-60 pr-9',
          className
        )}
      >
        {children}
      </select>
      <ChevronDownOutline18 className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary" />
    </div>
  );
}
