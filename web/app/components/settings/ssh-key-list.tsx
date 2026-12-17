import { KeyOutline18 } from '~/components/icons/nucleo/KeyOutline18';
import type { SshKey } from '~/models/ssh-key';
import { SshKeyRow } from './ssh-key-row';
import { EmptyPage } from '~/components/global/empty-page';
import { Table } from '~/components/interface/table';

type SshKeyListProps = {
  keys: SshKey[];
  onDelete: (key: SshKey) => void;
  onAddFirst: () => void;
};

export function SshKeyList(props: SshKeyListProps) {
  const { keys, onDelete, onAddFirst } = props;
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-x-auto">
      {keys.length === 0 ? (
        <EmptyPage
          icon={KeyOutline18}
          fill
          title="No SSH keys yet."
          subtitle="Add one to push over SSH."
          actionLabel="Add your first key"
          onAction={onAddFirst}
        />
      ) : (
        <Table
          columns={[
            'Name',
            'Public Key',
            'Created',
            { label: '', align: 'right' },
          ]}
        >
          {keys.map((key) => (
            <SshKeyRow key={key.id} sshKey={key} onDelete={onDelete} />
          ))}
        </Table>
      )}
    </div>
  );
}
