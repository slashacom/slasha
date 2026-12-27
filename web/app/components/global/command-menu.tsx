import { ArrowDoorOutOutline18 } from '~/components/icons/nucleo/ArrowDoorOutOutline18';
import { BellOutline18 } from '~/components/icons/nucleo/BellOutline18';
import { BoxOutline18 } from '~/components/icons/nucleo/BoxOutline18';
import { ChartActivityOutline18 } from '~/components/icons/nucleo/ChartActivityOutline18';
import { ClockOutline18 } from '~/components/icons/nucleo/ClockOutline18';
import { CloudOutline18 } from '~/components/icons/nucleo/CloudOutline18';
import { DatabaseOutline18 } from '~/components/icons/nucleo/DatabaseOutline18';
import { FileContentOutline18 } from '~/components/icons/nucleo/FileContentOutline18';
import { GaugeOutline18 } from '~/components/icons/nucleo/GaugeOutline18';
import { GearOutline18 } from '~/components/icons/nucleo/GearOutline18';
import { Grid2Outline18 } from '~/components/icons/nucleo/Grid2Outline18';
import { HistoryOutline18 } from '~/components/icons/nucleo/HistoryOutline18';
import { KeyOutline18 } from '~/components/icons/nucleo/KeyOutline18';
import { LayersOutline18 } from '~/components/icons/nucleo/LayersOutline18';
import { PlusOutline18 } from '~/components/icons/nucleo/PlusOutline18';
import { ServerOutline18 } from '~/components/icons/nucleo/ServerOutline18';
import { UserOutline18 } from '~/components/icons/nucleo/UserOutline18';
import { UsersOutline18 } from '~/components/icons/nucleo/UsersOutline18';
import { WebhookOutline18 } from '~/components/icons/nucleo/WebhookOutline18';
import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '~/components/interface/command';
import {
  getAlertChannelsOptions,
  getAlertRulesOptions,
} from '~/queries/alerts';
import { getAppsOptions } from '~/queries/apps';
import { getAuthMeOptions } from '~/queries/auth';
import { getNodesOptions } from '~/queries/nodes';
import { getUsersOptions } from '~/queries/users';
import { removeAuthToken } from '~/utils/jwt';

type CommandMenuProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CommandMenu(props: CommandMenuProps) {
  const { open, onOpenChange } = props;
  const navigate = useNavigate();
  const params = useParams();
  const { data: me } = useSuspenseQuery(getAuthMeOptions());
  const isAdmin = me.user?.role === 'Admin';
  const appSlug = params.slug;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'k' || !(event.metaKey || event.ctrlKey)) {
        return;
      }

      event.preventDefault();
      onOpenChange(!open);
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onOpenChange]);

  const { data: appsData } = useQuery({ ...getAppsOptions(), enabled: open });
  const { data: nodesData } = useQuery({
    ...getNodesOptions(),
    enabled: open && isAdmin,
  });
  const { data: rulesData } = useQuery({
    ...getAlertRulesOptions(),
    enabled: open && isAdmin,
  });
  const { data: channelsData } = useQuery({
    ...getAlertChannelsOptions(),
    enabled: open && isAdmin,
  });
  const { data: usersData } = useQuery({
    ...getUsersOptions(),
    enabled: open && isAdmin,
  });

  const run = (action: () => void) => {
    onOpenChange(false);
    action();
  };

  const go = (to: string) => {
    run(() => navigate(to));
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Command menu"
      description="Pages, apps and actions."
    >
      <CommandInput placeholder="Search pages, apps and actions..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        {appSlug ? (
          <CommandGroup heading="This app">
            <CommandItem
              value={`Deployments ${appSlug}`}
              onSelect={() => go(`/apps/${appSlug}/deployments`)}
            >
              <HistoryOutline18 />
              Deployments
            </CommandItem>
            <CommandItem
              value={`Scaling ${appSlug}`}
              onSelect={() => go(`/apps/${appSlug}/scaling`)}
            >
              <LayersOutline18 />
              Scaling
            </CommandItem>
            <CommandItem
              value={`Services ${appSlug}`}
              onSelect={() => go(`/apps/${appSlug}/services`)}
            >
              <DatabaseOutline18 />
              Services
            </CommandItem>
            <CommandItem
              value={`Crons ${appSlug}`}
              onSelect={() => go(`/apps/${appSlug}/crons`)}
            >
              <ClockOutline18 />
              Crons
            </CommandItem>
            <CommandItem
              value={`Metrics ${appSlug}`}
              onSelect={() => go(`/apps/${appSlug}/metrics`)}
            >
              <ChartActivityOutline18 />
              Metrics
            </CommandItem>
            <CommandItem
              value={`Files ${appSlug}`}
              onSelect={() => go(`/apps/${appSlug}/files`)}
            >
              <FileContentOutline18 />
              Files
            </CommandItem>
            <CommandItem
              value={`App settings ${appSlug}`}
              onSelect={() => go(`/apps/${appSlug}/settings`)}
            >
              <GearOutline18 />
              App settings
            </CommandItem>
            <CommandItem
              value={`New cron job ${appSlug}`}
              onSelect={() => go(`/apps/${appSlug}/crons/new`)}
            >
              <PlusOutline18 />
              New cron job
            </CommandItem>
          </CommandGroup>
        ) : null}

        <CommandGroup heading="Go to">
          <CommandItem onSelect={() => go('/apps')}>
            <Grid2Outline18 />
            Apps
          </CommandItem>
          {isAdmin ? (
            <CommandItem onSelect={() => go('/nodes')}>
              <ServerOutline18 />
              Nodes
            </CommandItem>
          ) : null}
          {isAdmin ? (
            <CommandItem onSelect={() => go('/alerts')}>
              <BellOutline18 />
              Alerts
            </CommandItem>
          ) : null}
          {isAdmin ? (
            <CommandItem onSelect={() => go('/users')}>
              <UsersOutline18 />
              UsersOutline18
            </CommandItem>
          ) : null}
          {isAdmin ? (
            <CommandItem onSelect={() => go('/settings/s3-storages')}>
              <CloudOutline18 />
              S3 Storages
            </CommandItem>
          ) : null}
          <CommandItem onSelect={() => go('/settings/account')}>
            <GearOutline18 />
            GearOutline18
          </CommandItem>
        </CommandGroup>

        {appsData?.apps.length ? (
          <CommandGroup heading="Apps">
            {appsData.apps.map((item) => (
              <CommandItem
                key={item.app.id}
                value={`${item.app.name} ${item.app.slug}`}
                onSelect={() => go(`/apps/${item.app.slug}`)}
              >
                <BoxOutline18 />
                {item.app.name}
                <CommandShortcut>{item.app.slug}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {nodesData?.nodes.length ? (
          <CommandGroup heading="Nodes">
            {nodesData.nodes.map((node) => (
              <CommandItem
                key={node.id}
                value={`${node.name} node ${node.id}`}
                onSelect={() => go(`/nodes/${node.id}`)}
              >
                <ServerOutline18 />
                {node.name}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {rulesData?.rules.length ? (
          <CommandGroup heading="Alert rules">
            {rulesData.rules.map((rule) => (
              <CommandItem
                key={rule.id}
                value={`${rule.name} rule ${rule.id}`}
                onSelect={() => go(`/alerts/rules/${rule.id}/edit`)}
              >
                <GaugeOutline18 />
                {rule.name}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {channelsData?.channels.length ? (
          <CommandGroup heading="Channels">
            {channelsData.channels.map((channel) => (
              <CommandItem
                key={channel.id}
                value={`${channel.name} channel ${channel.id}`}
                onSelect={() => go(`/alerts/channels/${channel.id}/edit`)}
              >
                <WebhookOutline18 />
                {channel.name}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {usersData?.users.length ? (
          <CommandGroup heading="Users">
            {usersData.users.map((user) => (
              <CommandItem
                key={user.id}
                value={`${user.email} user ${user.id}`}
                onSelect={() => go(`/users/${user.id}/edit`)}
              >
                <UserOutline18 />
                {user.email}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        <CommandGroup heading="Create">
          <CommandItem onSelect={() => go('/apps/new')}>
            <PlusOutline18 />
            New app
          </CommandItem>
          {isAdmin ? (
            <CommandItem onSelect={() => go('/nodes/new')}>
              <PlusOutline18 />
              Connect node
            </CommandItem>
          ) : null}
          {isAdmin ? (
            <CommandItem onSelect={() => go('/alerts/rules/new')}>
              <PlusOutline18 />
              New alert rule
            </CommandItem>
          ) : null}
          {isAdmin ? (
            <CommandItem onSelect={() => go('/alerts/channels/new')}>
              <PlusOutline18 />
              New channel
            </CommandItem>
          ) : null}
          {isAdmin ? (
            <CommandItem onSelect={() => go('/users/new')}>
              <PlusOutline18 />
              Add user
            </CommandItem>
          ) : null}
          {isAdmin ? (
            <CommandItem onSelect={() => go('/settings/s3-storages/new')}>
              <PlusOutline18 />
              Add S3 storage
            </CommandItem>
          ) : null}
          <CommandItem onSelect={() => go('/settings/git-tokens/new')}>
            <PlusOutline18 />
            Create Git token
          </CommandItem>
          <CommandItem onSelect={() => go('/settings/ssh-keys/new')}>
            <KeyOutline18 />
            Add SSH key
          </CommandItem>
        </CommandGroup>

        <CommandGroup heading="Account">
          <CommandItem
            value="Log out sign out"
            onSelect={() =>
              run(() => {
                removeAuthToken();
                navigate('/login');
              })
            }
          >
            <ArrowDoorOutOutline18 />
            Log out
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
