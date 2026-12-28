import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { httpGet, httpPost, httpDelete } from '~/utils/http';
import type { GitToken } from '~/models/git-token';

type CreateGitTokenPayload = { name: string };

export type CreateGitTokenResponse = { token: string; git_token: GitToken };

export function getGitTokensOptions() {
  return queryOptions({
    queryKey: ['git-tokens'],
    queryFn: () => httpGet<{ tokens: GitToken[] }>('git-tokens'),
  });
}

export function useCreateGitToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateGitTokenPayload) =>
      httpPost<CreateGitTokenResponse>('git-tokens', payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['git-tokens'] });
    },
  });
}

export function useDeleteGitToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      httpDelete<{ status: string }>(`git-tokens/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['git-tokens'] });
    },
  });
}
