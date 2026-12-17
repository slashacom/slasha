import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { GitBranch, Link as LinkIcon } from 'lucide-react';
import { Page } from '~/components/global/page';
import { Github } from '~/components/icons/github';
import { Button } from '~/components/interface/button';
import { FormCard } from '~/components/interface/form-card';
import { FormActions } from '~/components/interface/form-actions';
import { Input } from '~/components/interface/input';
import { Label } from '~/components/interface/label';
import { getCheckSlugOptions, useCreateApp } from '~/queries/apps';
import { getNodesOptions } from '~/queries/nodes';
import { RepositorySelect } from '~/components/apps/repository-select';
import { BranchSelect } from '~/components/apps/branch-select';
import { Select } from '~/components/interface/select';
import {
  getGithubRepositoriesOptions,
  getGithubStatusOptions,
  useInstallGithub,
  useGetRemoteBranchesQuery,
  useGetGithubBranchesQuery,
} from '~/queries/connections';
import { queryClient } from '~/utils/query-client';
import { cn } from '~/utils/classname';
import { useDebounce } from '~/hooks/use-debounce';
import type { AppSource } from '~/models/app';
import { PageHeader } from '~/components/interface/page-header';

export function meta() {
  return [{ title: 'New app · slasha' }];
}

export async function clientLoader() {
  await Promise.all([
    queryClient.query({ ...getGithubStatusOptions(), staleTime: 'static' }),
    queryClient.query({ ...getNodesOptions(), staleTime: 'static' }),
  ]);
}

const SOURCE_OPTIONS: Array<{
  id: 'local' | 'github' | 'git';
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'local', label: 'Slasha Git' },
  { id: 'github', label: 'GitHub', icon: Github },
  { id: 'git', label: 'Git URL', icon: GitBranch },
];

export default function NewApp() {
  const navigate = useNavigate();
  const createApp = useCreateApp();
  const installGithub = useInstallGithub();

  const [name, setName] = useState('');
  const [source, setSource] = useState<AppSource>('local');
  const [selectedRepository, setSelectedRepository] = useState<string>('');
  const [gitUrl, setGitUrl] = useState('');
  const [gitBranch, setGitBranch] = useState('');
  const [githubBranch, setGithubBranch] = useState('');

  const { data: nodesData } = useSuspenseQuery(getNodesOptions());
  const readyNodes =
    nodesData?.nodes?.filter((n) => n.status === 'Ready') ?? [];
  const defaultNode = readyNodes.find((n) => n.id === 'local') || readyNodes[0];
  const [nodeId, setNodeId] = useState(defaultNode?.id || 'local');

  const debouncedName = useDebounce(name, 300);
  const debouncedGitUrl = useDebounce(gitUrl, 500);

  const { data: remoteBranches, isFetching: branchesLoading } =
    useGetRemoteBranchesQuery(debouncedGitUrl);

  useEffect(() => {
    if (remoteBranches?.default_branch && !gitBranch) {
      setGitBranch(remoteBranches.default_branch);
    }
  }, [remoteBranches, gitBranch]);

  const { data: slugCheck, isFetching: slugChecking } = useQuery({
    ...getCheckSlugOptions(debouncedName),
    enabled: debouncedName.trim().length > 0,
  });

  const { data: githubStatus } = useSuspenseQuery(getGithubStatusOptions());
  const { data: reposData, isLoading: reposLoading } = useQuery({
    ...getGithubRepositoriesOptions(),
    enabled: githubStatus?.enabled === true && source === 'github',
  });

  const selectedRepoObj = reposData?.repositories?.find(
    (r) => r.id.toString() === selectedRepository
  );

  const { data: githubBranches, isFetching: githubBranchesLoading } =
    useGetGithubBranchesQuery(
      selectedRepoObj?.installation_id,
      selectedRepoObj?.id
    );

  useEffect(() => {
    if (githubBranches?.default_branch && !githubBranch) {
      setGithubBranch(githubBranches.default_branch);
    }
  }, [githubBranches, githubBranch]);

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (source === 'github' && !selectedRepository) {
      toast.error('Please select a GitHub repository');
      return;
    }

    const repositories = reposData?.repositories || [];
    // selectedRepoObj is defined above

    if (source === 'github' && !selectedRepoObj) {
      toast.error('The selected GitHub repository is no longer available');
      return;
    }

    const payload =
      source === 'github'
        ? {
            name,
            source,
            node_id: nodeId,
            installation_id: selectedRepoObj!.installation_id,
            repository_id: selectedRepoObj!.id,
            ...(githubBranch.trim() ? { branch: githubBranch.trim() } : {}),
          }
        : source === 'git'
          ? {
              name,
              source,
              node_id: nodeId,
              url: gitUrl.trim(),
              ...(gitBranch.trim() ? { branch: gitBranch.trim() } : {}),
            }
          : { name, source, node_id: nodeId };
    const promise = createApp.mutateAsync(payload);

    toast.promise(promise, {
      loading: 'Creating application...',
      success: `Successfully created ${name}`,
      error: (err) => err.message || 'Failed to create application.',
    });

    try {
      const data = await promise;
      void queryClient.invalidateQueries({ queryKey: ['apps'] });
      navigate(`/apps/${data.app.slug}`);
    } catch {}
  };

  const handleConnectGithub = async () => {
    try {
      const data = await installGithub.mutateAsync({
        redirect_to: window.location.pathname,
      });
      window.location.href = data.url;
    } catch (err: any) {
      toast.error(err.message || 'Failed to connect to GitHub');
    }
  };

  const installations = reposData?.installations || [];
  const repositories = reposData?.repositories || [];

  return (
    <Page>
      <PageHeader
        title="New app"
        description="Give your application a name and choose how to deploy it."
      />

      <div className="mt-6">
        <form onSubmit={handleSubmit} className="w-full max-w-xl space-y-7">
          <FormCard title="App">
            <div className="space-y-1.5">
              <Label
                htmlFor="name"
                className="text-[13px] font-medium text-text-secondary"
              >
                Application name
              </Label>
              <Input
                id="name"
                name="name"
                type="text"
                required
                placeholder="my-awesome-app"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <div className="min-h-5">
                {createApp.isPending ? null : name.trim() === '' ? (
                  <p className="text-xs text-text-tertiary">
                    Used to generate the slug and git repository name.
                  </p>
                ) : slugChecking || debouncedName !== name ? (
                  <p className="text-xs text-text-tertiary animate-pulse">
                    Checking availability...
                  </p>
                ) : slugCheck ? (
                  <p className="text-xs text-text-tertiary">
                    URL:{' '}
                    <span className="font-mono text-text-secondary">
                      {slugCheck.slug}
                    </span>
                    {!slugCheck.available && (
                      <span className="ml-2 text-amber-500/90">
                        (Name taken, using suggested unique name)
                      </span>
                    )}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="node_id"
                className="text-[13px] font-medium text-text-secondary"
              >
                Target Node
              </Label>
              <Select
                id="node_id"
                value={nodeId}
                onChange={(e) => setNodeId(e.target.value)}
                className="w-full"
              >
                {readyNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} {n.id === 'local' ? '(Local)' : `(${n.host})`}
                  </option>
                ))}
              </Select>
              <p className="text-xs text-text-tertiary">
                Select the server node where the application will be deployed.
              </p>
            </div>
          </FormCard>

          <FormCard
            title="Source"
            description="Where Slasha pulls the code to build and deploy."
          >
            <div className="grid grid-cols-3 rounded-lg bg-surface-strong p-0.5">
              {SOURCE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const isDisabled =
                  option.id === 'github' && !githubStatus?.enabled;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => setSource(option.id)}
                    className={cn(
                      'flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                      source === option.id
                        ? 'bg-surface text-text shadow-[0_1px_2px_rgb(0_0_0/25%),0_0_0_1px_var(--color-border)]'
                        : 'text-text-tertiary hover:text-text-secondary'
                    )}
                  >
                    {Icon ? <Icon className="size-3.5" /> : null}
                    {option.label}
                  </button>
                );
              })}
            </div>

            {source === 'github' && (
              <div className="space-y-4">
                {reposLoading ? (
                  <p className="text-sm text-text-tertiary">
                    Loading repositories...
                  </p>
                ) : installations.length === 0 ? (
                  <div className="text-center">
                    <p className="mb-4 text-balance text-sm text-text-secondary">
                      You haven't connected any GitHub accounts yet.
                    </p>
                    <Button
                      type="button"
                      color="neutral"
                      label="Connect GitHub Account"
                      onClick={handleConnectGithub}
                      isLoading={installGithub.isPending}
                    />
                  </div>
                ) : repositories.length === 0 ? (
                  <div className="text-center py-4">
                    <p className="mb-4 text-balance text-sm text-text-secondary">
                      No repositories found in your connected installations.
                    </p>
                    <button
                      type="button"
                      onClick={handleConnectGithub}
                      className="text-sm font-medium text-text-secondary hover:text-text hover:underline"
                      disabled={installGithub.isPending}
                    >
                      Connect another account
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-[13px] font-medium text-text-secondary">
                          Repository
                        </Label>
                        <button
                          type="button"
                          onClick={handleConnectGithub}
                          className="text-[12px] font-medium text-text-secondary hover:text-text hover:underline"
                          disabled={installGithub.isPending}
                        >
                          Connect another account
                        </button>
                      </div>
                      <RepositorySelect
                        repositories={repositories}
                        value={selectedRepository}
                        onChange={setSelectedRepository}
                      />
                      {selectedRepository && (
                        <div className="pt-2 space-y-1.5">
                          <Label className="block text-[12px] font-medium text-text-tertiary">
                            Branch
                          </Label>
                          <div className="relative">
                            {githubBranches || githubBranchesLoading ? (
                              <BranchSelect
                                branches={githubBranches?.branches || []}
                                value={githubBranch}
                                onChange={setGithubBranch}
                                isLoading={githubBranchesLoading}
                              />
                            ) : (
                              <>
                                <GitBranch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary" />
                                <Input
                                  value={githubBranch}
                                  onChange={(event) =>
                                    setGithubBranch(event.target.value)
                                  }
                                  placeholder="Remote default branch"
                                  className="pl-9 font-mono text-[13px]"
                                />
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {source === 'local' && (
              <div>
                <p className="text-[13px] leading-relaxed text-text-tertiary">
                  Slasha will host a Git repository for this app. Push to it
                  over HTTPS or SSH with Git to trigger deployments.
                </p>
              </div>
            )}

            {source === 'git' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="git-url"
                    className="text-[13px] font-medium text-text-secondary"
                  >
                    Repository URL
                  </Label>
                  <div className="relative">
                    <LinkIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary" />
                    <Input
                      id="git-url"
                      type="url"
                      required
                      value={gitUrl}
                      onChange={(event) => setGitUrl(event.target.value)}
                      placeholder="https://example.com/team/repository.git"
                      className="pl-9 font-mono text-[13px]"
                    />
                  </div>
                  <p className="text-xs text-text-tertiary">
                    Public HTTP(S) repositories only.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label
                    htmlFor="git-branch"
                    className="text-[13px] font-medium text-text-secondary"
                  >
                    Branch
                  </Label>
                  <div className="relative">
                    {remoteBranches || branchesLoading ? (
                      <BranchSelect
                        branches={remoteBranches?.branches || []}
                        value={gitBranch}
                        onChange={setGitBranch}
                        isLoading={branchesLoading}
                      />
                    ) : (
                      <>
                        <GitBranch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary" />
                        <Input
                          id="git-branch"
                          value={gitBranch}
                          onChange={(event) => setGitBranch(event.target.value)}
                          placeholder="Remote default branch"
                          className="pl-9 font-mono text-[13px]"
                        />
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </FormCard>

          <FormActions
            submitLabel="Create app"
            onCancel={() => navigate('/apps')}
            isPending={createApp.isPending}
            isDisabled={
              debouncedName !== name ||
              slugChecking ||
              (source === 'github' && !selectedRepository) ||
              (source === 'git' && !gitUrl.trim())
            }
            className="pt-0"
          />
        </form>
      </div>
    </Page>
  );
}
