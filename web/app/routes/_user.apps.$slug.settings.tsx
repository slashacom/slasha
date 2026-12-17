import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  getAppDomainsOptions,
  getAppConnectionOptions,
  getAppEnvSuggestionsOptions,
  getAppEnvVarsOptions,
  getAppMembersOptions,
  getAppOptions,
  useDeleteApp,
  getAppDirectoriesOptions,
} from '~/queries/apps';
import { getNodesOptions } from '~/queries/nodes';
import { AppEnvEditor } from '~/components/apps/app-env-editor';
import { AppMembersManager } from '~/components/apps/app-members-manager';
import { AppNameManager } from '~/components/apps/app-name-manager';
import { AppRootDirManager } from '~/components/apps/app-root-dir-manager';
import { AppNodeManager } from '~/components/apps/app-node-manager';
import { AutoDeployManager } from '~/components/apps/auto-deploy-manager';
import { HealthCheckManager } from '~/components/apps/health-check-manager';
import { GithubConnectionManager } from '~/components/apps/github-connection-manager';
import { GitConnectionManager } from '~/components/apps/git-connection-manager';
import { BackupManager } from '~/components/apps/backup-manager';
import { DomainManager } from '~/components/apps/domain-manager';
import { StorageManager } from '~/components/apps/storage-manager';
import { ConfirmationDialog } from '~/components/interface/confirmation-dialog';
import { getBackupOptions, getVolumesOptions } from '~/queries/storage';
import { queryClient } from '~/utils/query-client';
import { getGithubStatusOptions } from '~/queries/connections';
import { getAuthMeOptions } from '~/queries/auth';
import { getUsersOptions } from '~/queries/users';
import { PageHeader } from '~/components/interface/page-header';
import { DangerZone } from '~/components/global/danger-zone';
import { AppTransferOwnershipDialog } from '~/components/apps/app-transfer-ownership-dialog';
import { AppVisibilityManager } from '~/components/apps/app-visibility-manager';
import { SettingsGroup } from '~/components/interface/settings-card';
import { TabActionsProvider } from '~/components/interface/tab-actions';
import {
  SettingsHeader,
  SettingsLayout,
  SettingsNav,
  type SettingsNavItem,
} from '~/components/global/settings-layout';
import { GearOutline18 } from '~/components/icons/nucleo/GearOutline18';
import { HeartPulseOutline18 } from '~/components/icons/nucleo/HeartPulseOutline18';
import { BracketsCurlyOutline18 } from '~/components/icons/nucleo/BracketsCurlyOutline18';
import { GlobeOutline18 } from '~/components/icons/nucleo/GlobeOutline18';
import { HardDriveOutline18 } from '~/components/icons/nucleo/HardDriveOutline18';
import { UsersOutline18 } from '~/components/icons/nucleo/UsersOutline18';
import { TriangleWarningOutline18 } from '~/components/icons/nucleo/TriangleWarningOutline18';

export async function clientLoader(args: { params: { slug: string } }) {
  const { params } = args;

  const [appData, authData] = await Promise.all([
    queryClient.query({ ...getAppOptions(params.slug), staleTime: 'static' }),
    queryClient.query({ ...getAuthMeOptions(), staleTime: 'static' }),
    queryClient.query({
      ...getAppConnectionOptions(params.slug),
      staleTime: 'static',
    }),
  ]);

  const isAdmin = authData.user.role === 'Admin';
  const isOwner = isAdmin || !!appData.membership?.is_owner;
  const canManageSettings =
    isAdmin || isOwner || !!appData.membership?.can_manage_settings;
  const canManageMembers =
    isAdmin || isOwner || !!appData.membership?.can_manage_members;

  if (canManageSettings) {
    void queryClient.query(getGithubStatusOptions()).catch(() => {});
    void queryClient.query(getAppEnvVarsOptions(params.slug)).catch(() => {});
    void queryClient
      .query(getAppEnvSuggestionsOptions(params.slug))
      .catch(() => {});
    void queryClient.query(getAppDomainsOptions(params.slug)).catch(() => {});
    void queryClient.query(getVolumesOptions(params.slug)).catch(() => {});
    void queryClient.query(getBackupOptions(params.slug)).catch(() => {});
    void queryClient.query(getNodesOptions()).catch(() => {});
    void queryClient
      .query(getAppDirectoriesOptions(params.slug))
      .catch(() => {});
  }

  if (canManageMembers) {
    void queryClient.query(getAppMembersOptions(params.slug)).catch(() => {});
    void queryClient.query(getUsersOptions()).catch(() => {});
  }
}

export default function AppSettingsPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const deleteApp = useDeleteApp();
  const { data: authData } = useSuspenseQuery(getAuthMeOptions());
  const { data } = useSuspenseQuery(getAppOptions(slug!));
  const { data: connectionData } = useSuspenseQuery(
    getAppConnectionOptions(slug!)
  );
  const app = data.app;
  const user = authData.user;
  const membership = data.membership;
  const [searchParams] = useSearchParams();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showTransferConfirm, setShowTransferConfirm] = useState(false);

  const isAdmin = user.role === 'Admin';
  const isOwner = isAdmin || !!membership?.is_owner;
  const canManageSettings =
    isAdmin || isOwner || !!membership?.can_manage_settings;
  const canManageMembers =
    isAdmin || isOwner || !!membership?.can_manage_members;

  if (!app) {
    return null;
  }

  const sectionTo = (id: string) => `/apps/${slug}/settings?section=${id}`;
  const sections: SettingsNavItem[] = [
    ...(canManageSettings
      ? [
          {
            id: 'general',
            label: 'General',
            to: sectionTo('general'),
            icon: GearOutline18,
            description: 'Name, source, node and deploys.',
          },
          {
            id: 'health',
            label: 'Health check',
            to: sectionTo('health'),
            icon: HeartPulseOutline18,
            description: 'Traffic switches once this passes.',
          },
          {
            id: 'environment',
            label: 'Environment',
            to: sectionTo('environment'),
            icon: BracketsCurlyOutline18,
            description: 'Applied on the next deploy.',
          },
          {
            id: 'domains',
            label: 'Domains',
            to: sectionTo('domains'),
            icon: GlobeOutline18,
            description: 'HTTPS is set up automatically.',
          },
          {
            id: 'storage',
            label: 'Storage',
            to: sectionTo('storage'),
            icon: HardDriveOutline18,
            description: 'Volumes and database backups.',
          },
        ]
      : []),
    ...(canManageMembers
      ? [
          {
            id: 'members',
            label: 'Members',
            to: sectionTo('members'),
            icon: UsersOutline18,
            description: 'Who can access this app.',
          },
        ]
      : []),
    ...(isOwner
      ? [
          {
            id: 'danger',
            label: 'Danger zone',
            to: sectionTo('danger'),
            icon: TriangleWarningOutline18,
            description: 'Transfer or delete this app.',
          },
        ]
      : []),
  ];
  const activeSection =
    sections.find((item) => item.id === searchParams.get('section')) ??
    sections[0];

  if (!canManageSettings && !canManageMembers) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto px-8 py-6">
          <PageHeader
            title="Access Denied"
            description="You don't have access to this app's settings."
          />
        </div>
      </div>
    );
  }

  const connection = connectionData.connection;

  return (
    <TabActionsProvider>
      {(slot) => (
        <SettingsLayout
          nav={
            <SettingsNav
              title="App settings"
              items={sections}
              activeId={activeSection?.id ?? ''}
            />
          }
        >
          {activeSection ? (
            <div className="mb-6">
              <SettingsHeader
                title={activeSection.label}
                description={activeSection.description}
                actions={slot}
              />
            </div>
          ) : null}

          <div className="space-y-6">
            {activeSection?.id === 'general' ? (
              <>
                <SettingsGroup>
                  <AppNameManager app={app} />
                  <AppRootDirManager app={app} />
                  <AppNodeManager app={app} />
                  <AutoDeployManager app={app} />
                </SettingsGroup>
                {app.source === 'github' ? (
                  <GithubConnectionManager
                    app={app}
                    connection={
                      connection && 'repository' in connection
                        ? connection
                        : undefined
                    }
                  />
                ) : null}
                {app.source === 'git' ? (
                  <GitConnectionManager
                    app={app}
                    connection={
                      connection && 'clone_url' in connection
                        ? connection
                        : undefined
                    }
                  />
                ) : null}
                <AppVisibilityManager app={app} />
              </>
            ) : null}

            {activeSection?.id === 'health' ? (
              <HealthCheckManager appSlug={slug!} />
            ) : null}

            {activeSection?.id === 'environment' ? (
              <AppEnvEditor appSlug={slug!} />
            ) : null}

            {activeSection?.id === 'domains' ? (
              <DomainManager appSlug={slug!} />
            ) : null}

            {activeSection?.id === 'storage' ? (
              <>
                <StorageManager appSlug={slug!} />
                <BackupManager appSlug={slug!} />
              </>
            ) : null}

            {activeSection?.id === 'members' ? (
              <AppMembersManager appSlug={slug!} appName={app.name} />
            ) : null}

            {activeSection?.id === 'danger' ? (
              <DangerZone
                showHeading={false}
                description="Actions with significant impact on your application."
                items={[
                  {
                    title: 'Transfer ownership',
                    description: 'Give this app to another user.',
                    label: 'Transfer ownership',
                    color: 'neutral',
                    onAction: () => setShowTransferConfirm(true),
                  },
                  {
                    title: 'Delete app',
                    description: 'Permanent. Cannot be undone.',
                    label: 'Delete app',
                    color: 'error',
                    onAction: () => setShowDeleteConfirm(true),
                  },
                ]}
              />
            ) : null}
          </div>

          <AppTransferOwnershipDialog
            open={showTransferConfirm}
            onOpenChange={setShowTransferConfirm}
            appSlug={app.slug}
            appName={app.name}
          />

          <ConfirmationDialog
            open={showDeleteConfirm}
            onOpenChange={setShowDeleteConfirm}
            title="Delete Application"
            description={`Deleting ${app.name} is permanent. Its containers, deployments, services and volumes go with it.`}
            confirmLabel="Delete application"
            confirmText={app.slug}
            isPending={deleteApp.isPending}
            onConfirm={async () => {
              try {
                await deleteApp.mutateAsync(app.slug);
                toast.success('Application deleted successfully');
                queryClient.invalidateQueries({ queryKey: ['apps'] });
                setShowDeleteConfirm(false);
                navigate('/apps');
              } catch (err: any) {
                toast.error(err?.message || 'Failed to delete application');
                setShowDeleteConfirm(false);
              }
            }}
          />
        </SettingsLayout>
      )}
    </TabActionsProvider>
  );
}
