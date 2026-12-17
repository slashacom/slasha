import type { ComponentPropsWithRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '~/utils/classname';

export function Select(props: ComponentPropsWithRef<'select'>) {
  const { className, children, ...rest } = props;
  return (
    <div className="relative">
      <select
        {...rest}
        className={cn(
          'flex h-8 cursor-pointer appearance-none w-full rounded-lg border border-border bg-bg px-2.5 text-[14px] text-text outline-none transition-[border-color,box-shadow] placeholder:text-text-tertiary/80 focus:border-border-strong focus:ring-[3px] focus:ring-white/[0.04] disabled:cursor-not-allowed disabled:opacity-60 pr-9',
          className
        )}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-text-tertiary" />
    </div>
  );
}
