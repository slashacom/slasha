import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { cn } from '~/utils/classname';
import { getAuthMeOptions } from '~/queries/auth';
import { getHealthOptions } from '~/queries/health';
import { getAppsOptions, type AppRuntimeStatus } from '~/queries/apps';
import { removeAuthToken } from '~/utils/jwt';
import { SlashaWordmark } from '~/components/icons/slasha-wordmark';
import { MagnifierOutline18 } from '~/components/icons/nucleo/MagnifierOutline18';
import { Grid2Outline18 } from '~/components/icons/nucleo/Grid2Outline18';
import { ServerOutline18 } from '~/components/icons/nucleo/ServerOutline18';
import { BellOutline18 } from '~/components/icons/nucleo/BellOutline18';
import { UsersOutline18 } from '~/components/icons/nucleo/UsersOutline18';
import { GearOutline18 } from '~/components/icons/nucleo/GearOutline18';
import { PlusOutline18 } from '~/components/icons/nucleo/PlusOutline18';
import { ChevronExpandYOutline18 } from '~/components/icons/nucleo/ChevronExpandYOutline18';
import { MsgOutline18 } from '~/components/icons/nucleo/MsgOutline18';
import { ArrowDoorOutOutline18 } from '~/components/icons/nucleo/ArrowDoorOutOutline18';
import { ArrowUpRightOutline18 } from '~/components/icons/nucleo/ArrowUpRightOutline18';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/interface/dropdown-menu';

export const SIDEBAR_WIDTH = 248;

const MAX_SIDEBAR_APPS = 8;

const navItemClasses =
  'flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[14px] font-medium !no-underline transition-colors';

const STATUS_DOT: Record<AppRuntimeStatus, string> = {
  running: 'bg-success shadow-[0_0_0_3px_rgb(98_205_144/0.18)]',
  deploying: 'bg-info animate-pulse',
  failed: 'bg-danger shadow-[0_0_0_3px_rgb(255_151_133/0.18)]',
  idle: 'border border-text-tertiary/70 bg-transparent',
  migrating: 'bg-accent animate-pulse',
  scaling: 'bg-info animate-pulse',
  syncing: 'bg-warning animate-pulse',
  purging: 'bg-danger animate-pulse',
};

type SidebarItemProps = {
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  exact?: boolean;
};

function SidebarItem(props: SidebarItemProps) {
  const { to, icon: Icon, label, exact = false } = props;
  const location = useLocation();
  const isActive = exact
    ? location.pathname === to
    : location.pathname === to || location.pathname.startsWith(`${to}/`);

  return (
    <NavLink
      to={to}
      className={cn(
        navItemClasses,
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
      {label}
    </NavLink>
  );
}

function SidebarApps() {
  const location = useLocation();
  const { data } = useQuery(getAppsOptions());
  const apps = (data?.apps ?? []).slice(0, MAX_SIDEBAR_APPS);

  return (
    <div className="mt-6">
      <div className="flex h-7 items-center justify-between pr-1 pl-2.5">
        <span className="text-[12px] font-medium text-text-tertiary">Apps</span>
        <Link
          to="/apps/new"
          aria-label="New app"
          title="New app"
          className="flex size-6 items-center justify-center rounded-md text-text-tertiary !no-underline transition-colors hover:bg-hover hover:text-text"
        >
          <PlusOutline18 className="size-3.5" />
        </Link>
      </div>

      {apps.length === 0 ? (
        <p className="px-2.5 pt-1 text-[13px] text-text-tertiary">
          No apps yet.
        </p>
      ) : (
        <div className="mt-0.5 flex flex-col gap-px">
          {apps.map((item) => {
            const to = `/apps/${item.app.slug}`;
            const isActive =
              location.pathname === to ||
              location.pathname.startsWith(`${to}/`);
            const isIdle =
              !item.runtime_status || item.runtime_status === 'idle';

            return (
              <NavLink
                key={item.app.id}
                to={to}
                className={cn(
                  'flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[14px] !no-underline transition-colors',
                  isActive && 'bg-hover text-text',
                  !isActive &&
                    isIdle &&
                    'text-text-tertiary hover:bg-white/[0.03] hover:text-text-secondary',
                  !isActive &&
                    !isIdle &&
                    'text-text-secondary hover:bg-white/[0.03] hover:text-text'
                )}
              >
                <span className="flex size-4 shrink-0 items-center justify-center">
                  <span
                    className={cn(
                      'size-[7px] rounded-full',
                      STATUS_DOT[item.runtime_status] ?? STATUS_DOT.idle
                    )}
                  />
                </span>
                <span className="truncate">{item.app.name}</span>
              </NavLink>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SidebarSummary() {
  const { data: apps } = useQuery(getAppsOptions());
  const { data: health } = useQuery(getHealthOptions());
  const total = apps?.apps?.length ?? 0;
  const live = (apps?.apps ?? []).filter(
    (item) => item.runtime_status === 'running'
  ).length;

  return (
    <Link
      to="/apps"
      className="flex h-10 items-center justify-between rounded-xl bg-surface-raised px-3 text-[13px] text-text-secondary no-underline transition-colors hover:bg-hover"
    >
      <span className="flex items-center gap-2">
        <span
          className={cn(
            'size-1.5 rounded-full',
            live > 0 ? 'bg-success' : 'bg-text-tertiary/50'
          )}
        />
        <span className="tabular-nums">
          {live}
          <span className="text-text-tertiary">/{total}</span> live
        </span>
      </span>
      {health?.version ? (
        <span className="font-mono text-[11px] text-text-tertiary">
          v{health.version}
        </span>
      ) : null}
    </Link>
  );
}

function SidebarUser() {
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(getAuthMeOptions());
  const email = data.user?.email ?? '';
  const initial = email.slice(0, 1).toUpperCase();

  const handleLogout = () => {
    removeAuthToken();
    navigate('/login');
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left outline-none transition-colors hover:bg-hover data-[state=open]:bg-hover"
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-[11px] font-medium text-text-secondary">
            {initial}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-text-secondary">
            {email}
          </span>
          <ChevronExpandYOutline18 className="size-3.5 shrink-0 text-text-tertiary" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-[224px]">
        <DropdownMenuLabel className="truncate">{email}</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link to="/settings/account" className="!no-underline">
            <GearOutline18 />
            Account settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a
            href="https://github.com/slashacom/slasha/issues/new/choose"
            target="_blank"
            rel="noopener noreferrer"
            className="!text-text-secondary !no-underline"
          >
            <MsgOutline18 />
            Send feedback
            <ArrowUpRightOutline18 className="ml-auto !size-3" />
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={handleLogout}>
          <ArrowDoorOutOutline18 />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type SidebarProps = {
  onSearch: () => void;
};

export function Sidebar(props: SidebarProps) {
  const { onSearch } = props;
  const { data } = useSuspenseQuery(getAuthMeOptions());
  const isAdmin = data.user?.role === 'Admin';

  return (
    <aside
      style={{ width: SIDEBAR_WIDTH }}
      className="fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-sidebar"
    >
      <div className="flex h-12 shrink-0 items-center px-4">
        <NavLink
          to="/apps"
          aria-label="Slasha"
          className="flex items-center text-text !no-underline"
        >
          <SlashaWordmark className="h-[18px] w-auto" />
        </NavLink>
      </div>

      <nav className="custom-scrollbar flex-1 overflow-y-auto px-2 pt-1.5">
        <button
          type="button"
          onClick={onSearch}
          aria-keyshortcuts="Meta+K"
          className={cn(
            navItemClasses,
            'text-text-secondary hover:bg-white/[0.03] hover:text-text'
          )}
        >
          <MagnifierOutline18 className="size-4 shrink-0 text-text-tertiary" />
          Search
          <kbd className="ml-auto font-sans text-[11px] tracking-wide text-text-tertiary">
            ⌘ K
          </kbd>
        </button>
        <SidebarItem to="/apps" icon={Grid2Outline18} label="Apps" exact />
        {isAdmin ? (
          <SidebarItem to="/nodes" icon={ServerOutline18} label="Nodes" />
        ) : null}
        {isAdmin ? (
          <SidebarItem to="/alerts" icon={BellOutline18} label="Alerts" />
        ) : null}
        {isAdmin ? (
          <SidebarItem to="/users" icon={UsersOutline18} label="Users" />
        ) : null}
        <SidebarItem to="/settings" icon={GearOutline18} label="Settings" />

        <SidebarApps />
      </nav>

      <div className="flex flex-col gap-1.5 px-2 pb-2">
        <SidebarSummary />
        <SidebarUser />
      </div>
    </aside>
  );
}
