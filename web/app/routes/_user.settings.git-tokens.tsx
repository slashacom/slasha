import { PlusOutline18 } from '~/components/icons/nucleo/PlusOutline18';
import { useState } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '~/components/interface/button';
import { ConfirmationDialog } from '~/components/interface/confirmation-dialog';
import { TabActions } from '~/components/interface/tab-actions';
import { GitTokenList } from '~/components/settings/git-token-list';
import type { GitToken } from '~/models/git-token';
import { getGitTokensOptions, useDeleteGitToken } from '~/queries/git-tokens';
import { queryClient } from '~/utils/query-client';

export function meta() {
  return [{ title: 'Git tokens · slasha' }];
}

export async function clientLoader() {
  await queryClient.query({ ...getGitTokensOptions(), staleTime: 'static' });
}

export default function GitTokens() {
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(getGitTokensOptions());
  const deleteToken = useDeleteGitToken();

  const [pendingDelete, setPendingDelete] = useState<GitToken | null>(null);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) {
      return;
    }

    const promise = deleteToken.mutateAsync(pendingDelete.id);

    toast.promise(promise, {
      loading: 'Revoking token...',
      success: 'Git token revoked',
      error: (err) => err.message || 'Failed to revoke the token.',
    });

    try {
      await promise;
      setPendingDelete(null);
    } catch {}
  };

  return (
    <div className="flex flex-1 flex-col space-y-6">
      <TabActions>
        <Button
          label="Create token"
          size="sm"
          icon={<PlusOutline18 className="size-3.5" />}
          onClick={() => navigate('/settings/git-tokens/new')}
        />
      </TabActions>

      <GitTokenList
        tokens={data.tokens}
        onDelete={setPendingDelete}
        onAddFirst={() => navigate('/settings/git-tokens/new')}
      />

      <ConfirmationDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Revoke Git token"
        description={`Anything that pushes or pulls with "${
          pendingDelete?.name ?? ''
        }" will stop working right away.`}
        confirmLabel="Revoke"
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
