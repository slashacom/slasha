import { queryOptions, useMutation } from '@tanstack/react-query';
import {
  httpDelete,
  httpGet,
  httpPatch,
  httpPost,
  httpPut,
} from '~/utils/http';
import type {
  App,
  AppDomain,
  AppMember,
  AppMemberPermissions,
  AppMemberWithUser,
  AppSource,
  AppVisibility,
} from '~/models/app';
import type { AppScale } from '~/models/app-scale';
import type { DomainHealth } from '~/models/domain-health';

import type { AppMetrics } from '~/models/app-metrics';
import type { GitConnection } from '~/models/connection';

export type AppRuntimeStatus =
  | 'idle'
  | 'deploying'
  | 'running'
  | 'failed'
  | 'migrating'
  | 'scaling'
  | 'syncing'
  | 'purging';

export function isAppTransitional(status: string): boolean {
  return ['deploying', 'scaling', 'purging', 'syncing', 'migrating'].includes(
    status
  );
}

export type AppListItem = {
  app: App;
  url: string;
  runtime_status: AppRuntimeStatus;
};

type CreateAppPayload<Source extends AppSource = AppSource> = {
  name: string;
  source: Source;
  node_id?: string;
} & (Source extends 'github'
  ? { installation_id: number; repository_id: number }
  : Source extends 'git'
    ? { url: string; branch?: string }
    : Record<never, never>);

export type GitAppConnection = Pick<GitConnection, 'clone_url'>;

export type GithubConnectionRepository = {
  full_name: string;
  html_url: string;
  default_branch: string;
};

export type GithubAppConnection = {
  installation_id: number;
  repository_id: number;
  repository: GithubConnectionRepository | null;
};

export type AppConnection = GitAppConnection | GithubAppConnection;

type UpdateAppEnvVarsPayload = {
  appSlug: string;
  vars: Record<string, string>;
};

type AddAppDomainPayload = { appSlug: string; domain: string };

type DeleteAppDomainPayload = { appSlug: string; domainId: string };

type UpdateAppSettingsPayload = {
  appSlug: string;
  name?: string;
  auto_deploy?: boolean;
  root_dir?: string;
};

export function getAppsOptions() {
  return queryOptions({
    queryKey: ['apps'],
    queryFn: () => httpGet<{ apps: AppListItem[] }>('apps'),
    refetchInterval: (query) => {
      const apps = query.state.data?.apps;
      if (!apps) return false;
      const isTransitional = apps.some((item) =>
        isAppTransitional(item.runtime_status)
      );
      return isTransitional ? 2000 : false;
    },
  });
}

export function getCheckSlugOptions(name: string) {
  return queryOptions({
    queryKey: ['check-slug', name],
    queryFn: () =>
      httpGet<{ slug: string; available: boolean }>(
        `apps/check-slug?name=${encodeURIComponent(name)}`
      ),
  });
}

export function getAppOptions(slug: string) {
  return queryOptions({
    queryKey: ['apps', slug],
    queryFn: () =>
      httpGet<{
        app: App;
        url: string;
        runtime_status: string;
        membership?: AppMember | null;
      }>(`apps/${slug}`),
    refetchInterval: (query) => {
      const status = query.state.data?.runtime_status;
      const isTransitional = status && isAppTransitional(status);
      return isTransitional ? 2000 : false;
    },
  });
}

export function getAppConnectionOptions(slug: string) {
  return queryOptions({
    queryKey: ['apps', slug, 'connection'],
    queryFn: () =>
      httpGet<{ connection?: AppConnection }>(`apps/${slug}/connection`),
  });
}

export function getAppDirectoriesOptions(slug: string) {
  return queryOptions({
    queryKey: ['apps', slug, 'directories'],
    queryFn: () =>
      httpGet<{ directories: string[] }>(`apps/${slug}/files/directories`),
  });
}

export function useCreateApp() {
  return useMutation({
    mutationFn: (data: CreateAppPayload) =>
      httpPost<{ app: App }>('apps', data),
  });
}

export function useDeleteApp() {
  return useMutation({
    mutationFn: (slug: string) => httpDelete<void>(`apps/${slug}`),
  });
}

export function getAppEnvVarsOptions(appSlug: string) {
  return queryOptions({
    queryKey: ['apps', appSlug, 'env-vars'],
    queryFn: () =>
      httpGet<{ env_vars: Record<string, string> }>(`apps/${appSlug}/env`),
  });
}

export type EnvSuggestionService = {
  name: string;
  env_keys: string[];
};

export function getAppEnvSuggestionsOptions(appSlug: string) {
  return queryOptions({
    queryKey: ['apps', appSlug, 'env-suggestions'],
    queryFn: () =>
      httpGet<{ services: EnvSuggestionService[] }>(
        `apps/${appSlug}/env/suggestions`
      ),
  });
}

export function useUpdateAppEnvVars() {
  return useMutation({
    mutationFn: (data: UpdateAppEnvVarsPayload) =>
      httpPut<{ env_vars: Record<string, string> }>(
        `apps/${data.appSlug}/env`,
        {
          vars: data.vars,
        }
      ),
  });
}

export function getScalesOptions(appSlug: string) {
  return queryOptions({
    queryKey: ['apps', appSlug, 'scales'],
    queryFn: () => httpGet<{ scales: AppScale[] }>(`apps/${appSlug}/scales`),
  });
}

export function getAppDomainsOptions(appSlug: string) {
  return queryOptions({
    queryKey: ['apps', appSlug, 'domains'],
    queryFn: () => httpGet<{ domains: AppDomain[] }>(`apps/${appSlug}/domains`),
  });
}

export function getAppDomainsHealthOptions(appSlug: string) {
  return queryOptions({
    queryKey: ['apps', appSlug, 'domains', 'health'],
    queryFn: () =>
      httpGet<{ health: DomainHealth[] }>(`apps/${appSlug}/domains/health`),
  });
}

export function useAddAppDomain() {
  return useMutation({
    mutationFn: (data: AddAppDomainPayload) =>
      httpPost<{ domain: AppDomain }>(`apps/${data.appSlug}/domains`, {
        domain: data.domain,
      }),
  });
}

export function useDeleteAppDomain() {
  return useMutation({
    mutationFn: (data: DeleteAppDomainPayload) =>
      httpDelete(`apps/${data.appSlug}/domains/${data.domainId}`),
  });
}

const METRICS_REFRESH_INTERVAL = 10000;

export function getAppMetricsOptions(appSlug: string, hours: number) {
  return queryOptions({
    queryKey: ['apps', appSlug, 'metrics', hours],
    queryFn: () => {
      const end = new Date();
      const start = new Date(end.getTime() - hours * 3600 * 1000);
      const queryParams = new URLSearchParams({
        start: start.toISOString(),
        end: end.toISOString(),
      });
      return httpGet<{ metrics: AppMetrics[] }>(
        `apps/${appSlug}/metrics?${queryParams.toString()}`
      );
    },
    staleTime: METRICS_REFRESH_INTERVAL,
    refetchInterval: METRICS_REFRESH_INTERVAL,
  });
}

export function getLatestAppMetricOptions(appSlug: string) {
  return queryOptions({
    queryKey: ['apps', appSlug, 'metrics', 'latest'],
    queryFn: () =>
      httpGet<{ metric: AppMetrics | null }>(`apps/${appSlug}/metrics/latest`),
    staleTime: METRICS_REFRESH_INTERVAL,
    refetchInterval: METRICS_REFRESH_INTERVAL,
  });
}

export function useUpdateAppSettings() {
  return useMutation({
    mutationFn: (data: UpdateAppSettingsPayload) =>
      httpPut<{ success: boolean }>(`apps/${data.appSlug}/settings`, {
        name: data.name,
        auto_deploy: data.auto_deploy,
        root_dir: data.root_dir,
      }),
  });
}

export function useReconnectGithub() {
  return useMutation({
    mutationFn: (data: {
      appSlug: string;
      installation_id: number;
      repository_id: number;
    }) =>
      httpPut<void>(`apps/${data.appSlug}/connection/github`, {
        installation_id: data.installation_id,
        repository_id: data.repository_id,
      }),
  });
}

export function useDisconnectGithub() {
  return useMutation({
    mutationFn: (appSlug: string) =>
      httpDelete<void>(`apps/${appSlug}/connection/github`),
  });
}

export function useSyncApp() {
  return useMutation({
    mutationFn: (appSlug: string) => httpPost<void>(`apps/${appSlug}/sync`, {}),
  });
}

export function useMoveAppNode() {
  return useMutation({
    mutationFn: (data: { appSlug: string; node_id: string }) =>
      httpPut<{ app: App }>(`apps/${data.appSlug}/node`, {
        node_id: data.node_id,
      }),
  });
}

export function getAppMembersOptions(appSlug: string) {
  return queryOptions({
    queryKey: ['apps', appSlug, 'members'],
    queryFn: () =>
      httpGet<{ members: AppMemberWithUser[] }>(`apps/${appSlug}/members`),
  });
}

export function useAddAppMember() {
  return useMutation({
    mutationFn: (data: {
      appSlug: string;
      user_id: string;
      permissions: AppMemberPermissions;
    }) =>
      httpPost<{ member: AppMember }>(`apps/${data.appSlug}/members`, {
        user_id: data.user_id,
        ...data.permissions,
      }),
  });
}

export function useUpdateAppMember() {
  return useMutation({
    mutationFn: (data: {
      appSlug: string;
      user_id: string;
      permissions: AppMemberPermissions;
    }) =>
      httpPut<{ member: AppMember }>(
        `apps/${data.appSlug}/members/${data.user_id}`,
        data.permissions
      ),
  });
}

export function useRemoveAppMember() {
  return useMutation({
    mutationFn: (data: { appSlug: string; user_id: string }) =>
      httpDelete<void>(`apps/${data.appSlug}/members/${data.user_id}`),
  });
}

export function useTransferAppOwnership() {
  return useMutation({
    mutationFn: (data: { appSlug: string; user_id: string }) =>
      httpPost<{ member: AppMember }>(
        `apps/${data.appSlug}/transfer-ownership`,
        {
          user_id: data.user_id,
        }
      ),
  });
}

export function useUpdateAppVisibility() {
  return useMutation({
    mutationFn: (data: {
      appSlug: string;
      visibility: AppVisibility;
      password?: string;
    }) =>
      httpPatch<{ success: boolean }>(`apps/${data.appSlug}/visibility`, {
        visibility: data.visibility,
        password: data.password,
      }),
  });
}

export function useVerifyAppAccess() {
  return useMutation({
    mutationFn: (data: {
      appSlug: string;
      password?: string;
      returnTo: string;
    }) =>
      httpPost<{ app_id: string; redirect_url: string }>(
        `/_slasha/app-access/${data.appSlug}/verify`,
        { password: data.password, return_to: data.returnTo },
        { handleUnauthorized: false }
      ),
  });
}
