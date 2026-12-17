import { Link } from 'react-router';
import { cn } from '~/utils/classname';

export type SettingsNavItem = {
  id: string;
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  description?: string;
};

type SettingsNavProps = {
  title: string;
  items: SettingsNavItem[];
  activeId: string;
};

export function SettingsNav(props: SettingsNavProps) {
  const { title, items, activeId } = props;

  return (
    <aside className="custom-scrollbar w-[220px] shrink-0 overflow-y-auto border-r border-border/60 px-3 py-5">
      <p className="px-2.5 pb-2 text-[12px] font-medium text-text-tertiary">
        {title}
      </p>
      <div className="flex flex-col gap-px">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === activeId;
          return (
            <Link
              key={item.id}
              to={item.to}
              className={cn(
                'flex h-[34px] items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium no-underline transition-colors',
                isActive
                  ? 'bg-hover text-text'
                  : 'text-text-secondary hover:bg-white/[0.03] hover:text-text'
              )}
            >
              <Icon
                className={cn(
                  'size-4 shrink-0',
                  isActive ? 'text-text' : 'text-text-tertiary'
                )}
              />
              {item.label}
            </Link>
          );
        })}
      </div>
    </aside>
  );
}

type SettingsHeaderProps = {
  title: string;
  description?: string;
  actions?: React.ReactNode;
};

export function SettingsHeader(props: SettingsHeaderProps) {
  const { title, description, actions } = props;

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[20px] font-medium leading-7 tracking-[-0.015em] text-text">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 max-w-prose text-pretty text-[14px] text-text-tertiary">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="shrink-0">{actions}</div> : null}
    </div>
  );
}

type SettingsLayoutProps = {
  nav: React.ReactNode;
  children: React.ReactNode;
  className?: string;
};

export function SettingsLayout(props: SettingsLayoutProps) {
  const { nav, children, className } = props;

  return (
    <div className="flex min-h-0 flex-1">
      {nav}
      <div className="custom-scrollbar flex min-w-0 flex-1 flex-col overflow-y-auto">
        <div
          className={cn(
            'flex w-full max-w-3xl flex-1 flex-col px-10 py-8',
            className
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
