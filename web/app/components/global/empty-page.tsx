import type { ComponentType } from 'react';
import { Button, type ButtonColor } from '~/components/interface/button';
import { HStack, VStack } from '~/components/interface/stacks';
import { cn } from '~/utils/classname';

type EmptyPageSize = 'sm' | 'md' | 'lg';

type EmptyPageProps = {
  icon: ComponentType<{ className?: string }>;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  actionIcon?: React.ReactNode;
  actionColor?: ButtonColor;
  actionTo?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  secondaryTo?: string;
  onSecondaryAction?: () => void;
  size?: EmptyPageSize;
  bordered?: boolean;
  fill?: boolean;
  children?: React.ReactNode;
  className?: string;
};

const sizeClasses: Record<EmptyPageSize, string> = {
  sm: 'px-6 py-10',
  md: 'px-6 py-14',
  lg: 'px-6 py-20',
};

export function EmptyPage(props: EmptyPageProps) {
  const {
    icon: Icon,
    title,
    subtitle,
    actionLabel,
    actionIcon,
    actionColor = 'primary',
    actionTo,
    onAction,
    secondaryLabel,
    secondaryTo,
    onSecondaryAction,
    size = 'md',
    bordered = true,
    fill = false,
    children,
    className,
  } = props;

  const hasAction = Boolean(actionLabel) && Boolean(actionTo || onAction);
  const hasSecondary =
    Boolean(secondaryLabel) && Boolean(secondaryTo || onSecondaryAction);

  return (
    <VStack
      alignItems="center"
      space={5}
      className={cn(
        'relative w-full justify-center overflow-hidden text-center',
        sizeClasses[fill ? 'lg' : size],
        fill && 'min-h-[360px] flex-1',
        bordered && 'rounded-2xl bg-surface',
        className
      )}
    >
      <VStack alignItems="center" space={3} className="relative">
        <Icon className="size-5 text-text-tertiary" />

        <VStack alignItems="center" space={1.5}>
          <p
            className={cn(
              'text-balance text-text',
              fill || size === 'lg'
                ? 'text-[20px] font-medium leading-7 tracking-[-0.015em]'
                : 'text-[15px] font-medium'
            )}
          >
            {title}
          </p>
          {subtitle ? (
            <p className="max-w-[420px] text-balance text-[14px] leading-relaxed text-text-tertiary">
              {subtitle}
            </p>
          ) : null}
        </VStack>
      </VStack>

      {children ? <div className="relative">{children}</div> : null}

      {hasAction || hasSecondary ? (
        <HStack space={2} className="relative">
          {hasAction ? (
            <Button
              to={actionTo}
              label={actionLabel}
              icon={actionIcon}
              color={actionColor}
              size="sm"
              onClick={onAction}
            />
          ) : null}
          {hasSecondary ? (
            <Button
              to={secondaryTo}
              label={secondaryLabel}
              color="neutral"
              size="sm"
              onClick={onSecondaryAction}
            />
          ) : null}
        </HStack>
      ) : null}
    </VStack>
  );
}
