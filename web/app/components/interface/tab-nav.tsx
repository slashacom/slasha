import { NavLink } from 'react-router';
import { cn } from '~/utils/classname';

export type TabNavItem = {
  label: string;
  to: string;
  end?: boolean;
};

type TabNavProps = {
  items: TabNavItem[];
  actions?: React.ReactNode;
  className?: string;
};

export function TabNav(props: TabNavProps) {
  const { items, actions, className } = props;
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 border-b border-border py-2',
        className
      )}
    >
      <nav className="-ml-2.5 flex gap-0.5" aria-label="Tabs">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'flex h-8 items-center whitespace-nowrap rounded-lg px-2.5 text-[13px] font-medium !no-underline transition-colors',
                isActive
                  ? 'bg-hover text-text'
                  : 'text-text-tertiary hover:bg-white/[0.03] hover:text-text-secondary'
              )
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      {actions}
    </div>
  );
}
