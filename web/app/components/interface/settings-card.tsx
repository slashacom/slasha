import { HStack } from '~/components/interface/stacks';
import { cn } from '~/utils/classname';

type SettingsCardProps = {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  body?: React.ReactNode;
  className?: string;
};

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
          <Icon className="mt-[3px] size-4 shrink-0 text-text-tertiary" />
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
