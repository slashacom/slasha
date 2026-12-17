import { cn } from '~/utils/classname';

function Skeleton(componentProps: React.ComponentProps<'div'>) {
  const { className, ...props } = componentProps;
  return (
    <div
      data-slot="skeleton"
      className={cn('animate-pulse bg-white/[0.05] rounded-lg', className)}
      {...props}
    />
  );
}

export { Skeleton };
