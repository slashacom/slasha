import { Outlet, useLocation } from 'react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { TabActionsProvider } from '~/components/interface/tab-actions';
import {
  SettingsHeader,
  SettingsLayout,
  SettingsNav,
  type SettingsNavItem,
} from '~/components/global/settings-layout';
import { UserOutline18 } from '~/components/icons/nucleo/UserOutline18';
import { PlugOutline18 } from '~/components/icons/nucleo/PlugOutline18';
import { KeyOutline18 } from '~/components/icons/nucleo/KeyOutline18';
import { CloudOutline18 } from '~/components/icons/nucleo/CloudOutline18';
import { getAuthMeOptions } from '~/queries/auth';

export default function SettingsLayoutRoute() {
  const location = useLocation();
  const { data: me } = useSuspenseQuery(getAuthMeOptions());
  const isAdmin = me.user?.role === 'Admin';

  const items: SettingsNavItem[] = [
    {
      id: 'account',
      label: 'Account',
      to: '/settings/account',
      icon: UserOutline18,
      description: 'Your profile and sign-in credentials.',
    },
    {
      id: 'connections',
      label: 'Connections',
      to: '/settings/connections',
      icon: PlugOutline18,
      description: 'Integrations with external services like GitHub.',
    },
    {
      id: 'ssh-keys',
      label: 'SSH keys',
      to: '/settings/ssh-keys',
      icon: KeyOutline18,
      description: 'Public keys that can reach your applications over Git.',
    },
    ...(isAdmin
      ? [
          {
            id: 's3-storages',
            label: 'S3 storages',
            to: '/settings/s3-storages',
            icon: CloudOutline18,
            description:
              'S3-compatible buckets for offsite database backups and snapshots.',
          },
        ]
      : []),
  ];

  const active =
    items.find(
      (item) =>
        location.pathname === item.to ||
        location.pathname.startsWith(`${item.to}/`)
    ) ?? items[0];
  const isSectionRoot = location.pathname === active.to;

  return (
    <TabActionsProvider>
      {(slot) => (
        <SettingsLayout
          nav={
            <SettingsNav title="Settings" items={items} activeId={active.id} />
          }
        >
          {isSectionRoot ? (
            <div className="mb-6">
              <SettingsHeader
                title={active.label}
                description={active.description}
                actions={slot}
              />
            </div>
          ) : null}
          <Outlet />
        </SettingsLayout>
      )}
    </TabActionsProvider>
  );
}
