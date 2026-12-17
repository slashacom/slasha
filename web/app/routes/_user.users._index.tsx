import { useState } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Pencil, PlusIcon, Trash2, Users } from 'lucide-react';
import { Page } from '~/components/global/page';
import { Button } from '~/components/interface/button';
import { ConfirmationDialog } from '~/components/interface/confirmation-dialog';
import { EmptyPage } from '~/components/global/empty-page';
import { HStack } from '~/components/interface/stacks';
import { Table, TableRow } from '~/components/interface/table';
import { redirect } from 'react-router';
import { queryClient } from '~/utils/query-client';
import { getAuthMeOptions } from '~/queries/auth';
import { getUsersOptions, useDeleteUser } from '~/queries/users';
import type { User } from '~/models/user';
import { PageHeader } from '~/components/interface/page-header';
import { formatDate } from '~/utils/date';
import { TableRowActions } from '~/components/interface/table-row-actions';

export async function clientLoader() {
  const me = await queryClient.query({
    ...getAuthMeOptions(),
    staleTime: 'static',
  });
  if (me.user.role !== 'Admin') {
    return redirect('/apps');
  }
  await queryClient.query({ ...getUsersOptions(), staleTime: 'static' });
  return null;
}

export default function UsersPage() {
  const navigate = useNavigate();
  const { data: usersData } = useSuspenseQuery(getUsersOptions());
  const { data: me } = useSuspenseQuery(getAuthMeOptions());
  const deleteUser = useDeleteUser();
  const [pendingDelete, setPendingDelete] = useState<User | null>(null);

  const handleConfirmDelete = () => {
    if (!pendingDelete) {
      return;
    }
    const { id, email } = pendingDelete;

    const promise = deleteUser.mutateAsync(id);

    toast.promise(promise, {
      loading: 'Deleting user...',
      success: () => {
        queryClient.invalidateQueries({ queryKey: ['users'] });
        return `User ${email} deleted successfully`;
      },
      error: (err) => err.message || 'Failed to delete user.',
    });

    setPendingDelete(null);
  };

  return (
    <Page>
      <PageHeader
        title="Users"
        description="Manage who has access to this instance."
        actions={
          <Button
            label="Add user"
            icon={<PlusIcon className="size-4" />}
            onClick={() => navigate('/users/new')}
          />
        }
      />

      <div
        className={
          usersData.users.length === 0
            ? 'mt-6 flex flex-1 flex-col'
            : '-mx-8 mt-6 overflow-x-auto'
        }
      >
        {usersData.users.length === 0 ? (
          <EmptyPage
            icon={Users}
            fill
            title="No users yet."
            subtitle="Invite teammates so they can deploy apps and respond to alerts alongside you."
            actionLabel="Add user"
            actionIcon={<PlusIcon className="size-3.5" />}
            actionTo="/users/new"
          />
        ) : (
          <Table
            columns={[
              'Email',
              'Role',
              'Created',
              { label: '', align: 'right' },
            ]}
          >
            {usersData.users.map((user: User) => (
              <TableRow key={user.id} to={`/users/${user.id}/edit`}>
                <td className="py-3 pr-4 font-medium text-text">
                  <HStack space={2}>
                    <span>{user.email}</span>
                    {user.id === me.user?.id ? (
                      <span className="rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-text-tertiary">
                        You
                      </span>
                    ) : null}
                  </HStack>
                </td>
                <td className="py-3 pr-4 text-text-secondary capitalize">
                  {user.role}
                </td>
                <td className="py-3 pr-4 text-text-secondary">
                  {formatDate(user.created_at)}
                </td>
                <td className="py-3 text-right">
                  <TableRowActions
                    actions={[
                      {
                        label: 'Edit user',
                        icon: Pencil,
                        to: `/users/${user.id}/edit`,
                      },
                      ...(user.id === me.user?.id
                        ? []
                        : [
                            {
                              label: 'Delete user',
                              icon: Trash2,
                              isDestructive: true,
                              isDisabled: deleteUser.isPending,
                              onClick: () => setPendingDelete(user),
                            },
                          ]),
                    ]}
                  />
                </td>
              </TableRow>
            ))}
          </Table>
        )}
      </div>

      <ConfirmationDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Delete user"
        description={
          pendingDelete
            ? `Are you sure you want to delete ${pendingDelete.email}? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
      />
    </Page>
  );
}
