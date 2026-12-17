import { createContext, useContext } from 'react';
import { HStack } from '~/components/interface/stacks';
import { cn } from '~/utils/classname';

type SettingsCardProps = {
  icon?: React.ComponentType<{ className?: string }>;
  title?: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  body?: React.ReactNode;
  className?: string;
};

const SettingsGroupContext = createContext(false);

type SettingsGroupProps = {
  children: React.ReactNode;
  className?: string;
};

export function SettingsGroup(props: SettingsGroupProps) {
  const { children, className } = props;

  return (
    <SettingsGroupContext.Provider value={true}>
      <div
        className={cn(
          'min-w-0 divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/60 bg-surface',
          className
        )}
      >
        {children}
      </div>
    </SettingsGroupContext.Provider>
  );
}

export function SettingsCard(props: SettingsCardProps) {
  const {
    icon: Icon,
    title,
    description,
    actions,
    children,
    body,
    className,
  } = props;
  const isRow = useContext(SettingsGroupContext);

  if (isRow) {
    return (
      <div className={cn('min-w-0', className)}>
        <div className="flex items-center justify-between gap-6 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-[14px] font-medium text-text">{title}</h3>
            {description ? (
              <p className="mt-0.5 text-pretty text-[13px] leading-5 text-text-tertiary">
                {description}
              </p>
            ) : null}
          </div>
          {children || actions ? (
            <div className="flex shrink-0 items-center gap-2">
              {children}
              {actions}
            </div>
          ) : null}
        </div>
        {body != null ? (
          <div className="min-w-0 border-t border-border/60">{body}</div>
        ) : null}
      </div>
    );
  }

  if (!title) {
    return (
      <div
        className={cn(
          'min-w-0 overflow-hidden rounded-2xl border border-border/60 bg-surface',
          className
        )}
      >
        {description || actions ? (
          <HStack
            justifyContent="between"
            alignItems="center"
            className="gap-4 border-b border-border/60 px-5 py-3"
          >
            <p className="min-w-0 text-[13px] text-text-tertiary">
              {description}
            </p>
            {actions ? <div className="shrink-0">{actions}</div> : null}
          </HStack>
        ) : null}
        {children ? <div className="px-5 py-4">{children}</div> : null}
        {body != null ? <div className="min-w-0">{body}</div> : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'min-w-0 overflow-hidden rounded-2xl border border-border/60 bg-surface',
        className
      )}
    >
      <HStack
        justifyContent="between"
        alignItems="start"
        className={cn(
          'gap-4 px-5 py-4',
          body != null && 'border-b border-border/60'
        )}
      >
        <HStack space={2} alignItems="start" className="min-w-0 gap-2.5">
          {Icon ? (
            <Icon className="mt-[3px] size-4 shrink-0 text-text-tertiary" />
          ) : null}
          <div className="min-w-0">
            <h3 className="text-balance text-[14px] font-medium text-text">
              {title}
            </h3>
            {description ? (
              <p className="mt-0.5 max-w-prose text-pretty text-[13px] leading-5 text-text-tertiary">
                {description}
              </p>
            ) : null}
            {children ? <div className="mt-4">{children}</div> : null}
          </div>
        </HStack>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </HStack>

      {body != null ? <div className="min-w-0">{body}</div> : null}
    </div>
  );
}
