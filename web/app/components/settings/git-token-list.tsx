import { CodeBranchOutline18 } from '~/components/icons/nucleo/CodeBranchOutline18';
import type { GitToken } from '~/models/git-token';
import { GitTokenRow } from './git-token-row';
import { EmptyPage } from '~/components/global/empty-page';
import { Table } from '~/components/interface/table';

type GitTokenListProps = {
  tokens: GitToken[];
  onDelete: (token: GitToken) => void;
  onAddFirst: () => void;
};

export function GitTokenList(props: GitTokenListProps) {
  const { tokens, onDelete, onAddFirst } = props;
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-x-auto">
      {tokens.length === 0 ? (
        <EmptyPage
          icon={CodeBranchOutline18}
          fill
          title="No Git tokens yet."
          subtitle="Create one to push over HTTPS."
          actionLabel="Create your first token"
          onAction={onAddFirst}
        />
      ) : (
        <Table
          columns={[
            'Name',
            'Last used',
            'Created',
            { label: '', align: 'right' },
          ]}
        >
          {tokens.map((token) => (
            <GitTokenRow key={token.id} gitToken={token} onDelete={onDelete} />
          ))}
        </Table>
      )}
    </div>
  );
}
