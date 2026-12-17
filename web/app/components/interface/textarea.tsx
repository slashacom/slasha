import { cn } from '~/utils/classname';
import { type TextareaHTMLAttributes, forwardRef } from 'react';

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (componentProps, ref) => {
    const { className, ...props } = componentProps;
    return (
      <textarea
        className={cn(
          'flex min-h-[80px] w-full rounded-lg border border-border bg-bg px-2.5 py-2 text-[14px] text-text outline-none transition-[border-color,box-shadow] placeholder:text-text-tertiary/80 focus:border-border-strong focus:ring-[3px] focus:ring-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
