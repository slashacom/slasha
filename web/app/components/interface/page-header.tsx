import { HStack, VStack } from '~/components/interface/stacks';
import { cn } from '~/utils/classname';

type PageHeaderProps = {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
};

export function PageHeader(props: PageHeaderProps) {
  const { title, description, actions, className } = props;

  return (
    <HStack
      justifyContent="between"
      alignItems="start"
      className={cn('gap-4', className)}
    >
      <VStack space={1} className="min-w-0">
        <h1 className="text-balance text-[20px] font-medium leading-7 tracking-[-0.015em] text-text">
          {title}
        </h1>
        {description ? (
          <p className="max-w-prose text-pretty text-[14px] text-text-tertiary">
            {description}
          </p>
        ) : null}
      </VStack>
      {actions ? (
        <HStack space={2} alignItems="center" className="shrink-0">
          {actions}
        </HStack>
      ) : null}
    </HStack>
  );
}
