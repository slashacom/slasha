import type { IconComponent } from '~/components/icons/types';
import { BackButton } from '~/components/interface/back-button';
import { HStack, VStack } from '~/components/interface/stacks';
import { cn } from '~/utils/classname';

type SectionHeaderProps = {
  backTo?: string;
  icon?: IconComponent;
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
};

export function SectionHeader(props: SectionHeaderProps) {
  const { backTo, icon: Icon, title, description, actions, className } = props;
  return (
    <HStack
      justifyContent="between"
      alignItems="center"
      className={cn(
        'h-16 shrink-0 gap-4 border-b border-border px-8',
        className
      )}
    >
      <HStack
        space={2}
        alignItems={description ? 'start' : 'center'}
        className="min-w-0"
      >
        {backTo ? <BackButton to={backTo} /> : null}
        {Icon ? (
          <Icon
            className={cn('size-4 text-text-tertiary', description && 'mt-0.5')}
          />
        ) : null}
        <VStack space={0.5} className="min-w-0">
          {title ? (
            <h2 className="truncate text-[14px] font-medium text-text">
              {title}
            </h2>
          ) : null}
          {description ? (
            <p
              className="truncate text-[13px] text-text-tertiary"
              title={description}
            >
              {description}
            </p>
          ) : null}
        </VStack>
      </HStack>
      {actions ? (
        <HStack space={2} alignItems="center" className="shrink-0">
          {actions}
        </HStack>
      ) : null}
    </HStack>
  );
}
