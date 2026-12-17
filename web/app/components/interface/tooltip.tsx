import * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cn } from '~/utils/classname';

function TooltipProvider(
  componentProps: React.ComponentProps<typeof TooltipPrimitive.Provider>
) {
  const { delayDuration = 0, ...props } = componentProps;
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  );
}

function Tooltip(
  componentProps: React.ComponentProps<typeof TooltipPrimitive.Root>
) {
  const { ...props } = componentProps;
  return (
    <TooltipProvider>
      <TooltipPrimitive.Root data-slot="tooltip" {...props} />
    </TooltipProvider>
  );
}

function TooltipTrigger(
  componentProps: React.ComponentProps<typeof TooltipPrimitive.Trigger>
) {
  const { ...props } = componentProps;
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

function TooltipContent(
  componentProps: React.ComponentProps<typeof TooltipPrimitive.Content>
) {
  const { className, sideOffset = 0, children, ...props } = componentProps;
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          'border border-border bg-surface-raised text-text-secondary shadow-[0_10px_30px_-14px_rgb(0_0_0/60%)] duration-100 animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 w-fit origin-(--radix-tooltip-content-transform-origin) rounded-lg px-2.5 py-1 text-[12px] text-balance',
          className
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="z-50 fill-surface-raised" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
