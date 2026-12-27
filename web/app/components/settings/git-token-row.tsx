import { CodeBranchOutline18 } from '~/components/icons/nucleo/CodeBranchOutline18';
import { TrashOutline18 } from '~/components/icons/nucleo/TrashOutline18';
import type { GitToken } from '~/models/git-token';
import { formatDate, formatRelativeTime } from '~/utils/date';
import { TableRowActions } from '~/components/interface/table-row-actions';

type GitTokenRowProps = {
  gitToken: GitToken;
  onDelete: (token: GitToken) => void;
};

export function GitTokenRow(props: GitTokenRowProps) {
  const { gitToken, onDelete } = props;
  return (
    <tr className="group transition-colors hover:bg-white/[0.01]">
      <td className="py-4 pr-4 align-top">
        <div className="flex items-center gap-2.5">
          <CodeBranchOutline18 className="size-3.5 text-text-tertiary" />
          <span className="font-medium text-text">{gitToken.name}</span>
        </div>
      </td>
      <td className="py-4 pr-4 align-top text-text-tertiary">
        {gitToken.last_used_at
          ? formatRelativeTime(gitToken.last_used_at)
          : 'Never'}
      </td>
      <td className="py-4 pr-4 align-top text-text-tertiary">
        {formatDate(gitToken.created_at)}
      </td>
      <td className="py-4 text-right align-top">
        <TableRowActions
          actions={[
            {
              label: 'Revoke token',
              icon: TrashOutline18,
              isDestructive: true,
              onClick: () => onDelete(gitToken),
            },
          ]}
        />
      </td>
    </tr>
  );
}
