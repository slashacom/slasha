import { cn } from '~/utils/classname';
import { type TextareaHTMLAttributes, forwardRef } from 'react';

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (componentProps, ref) => {
    const { className, ...props } = componentProps;
    return (
      <textarea
        className={cn(
          'flex min-h-[80px] w-full rounded-lg border border-border bg-bg px-3 py-2 text-[14px] text-text outline-none transition-colors hover:border-border-strong/70 focus:border-border-strong focus:bg-[#1d1c1c] placeholder:text-text-tertiary/80 disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
