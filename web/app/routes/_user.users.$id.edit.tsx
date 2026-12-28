import { useState } from 'react';
import { useNavigate, useParams, redirect } from 'react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { queryClient } from '~/utils/query-client';
import { getAuthMeOptions } from '~/queries/auth';
import { getUserOptions, useUpdateUser } from '~/queries/users';
import { Page } from '~/components/global/page';
import { Button } from '~/components/interface/button';
import { ConfirmationDialog } from '~/components/interface/confirmation-dialog';
import { SettingsCard } from '~/components/interface/settings-card';
import { UserForm } from '~/components/users/user-form';
import { PageHeader } from '~/components/interface/page-header';

export async function clientLoader(args: { params: { id: string } }) {
  const { params } = args;
  const me = await queryClient.query({
    ...getAuthMeOptions(),
    staleTime: 'static',
  });
  if (me.user.role !== 'Admin') {
    return redirect('/apps');
  }
  await queryClient.query({
    ...getUserOptions(params.id),
    staleTime: 'static',
  });
  return null;
}

export function meta() {
  return [{ title: 'Edit user · slasha' }];
}

export default function EditUser() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: userData } = useSuspenseQuery(getUserOptions(id!));
  const { data: me } = useSuspenseQuery(getAuthMeOptions());
  const [isResetOpen, setIsResetOpen] = useState(false);
  const updateUser = useUpdateUser(id!);

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const email = formData.get('email') as string;
    const role = formData.get('role') as string;
    const password = formData.get('password') as string;

    const payload: Record<string, any> = {
      email,
      role,
    };
    if (password && password.trim().length > 0) {
      payload.password = password;
    }

    const promise = updateUser.mutateAsync(payload);

    toast.promise(promise, {
      loading: 'Updating user...',
      success: () => {
        queryClient.invalidateQueries({ queryKey: ['users'] });
        navigate('/users');
        return `User updated successfully`;
      },
      error: (err) => err.message || 'Failed to update user.',
    });
  };

  const { user } = userData;
  const canResetTwoFactor = user.two_factor_enabled && user.id !== me.user.id;

  const handleResetTwoFactor = () => {
    const promise = updateUser.mutateAsync({ reset_two_factor: true });

    toast.promise(promise, {
      loading: 'Resetting two-factor...',
      success: () => {
        queryClient.invalidateQueries({ queryKey: ['users'] });
        return 'Two-factor authentication reset';
      },
      error: (err) => err.message || 'Failed to reset two-factor.',
    });

    setIsResetOpen(false);
  };

  return (
    <Page>
      <PageHeader
        title="Edit user"
        description={
          <>
            Update details for <span className="text-text">{user.email}</span>.
          </>
        }
      />

      <div className="mt-6">
        <UserForm
          initialData={user}
          onSubmit={handleSubmit}
          onCancel={() => navigate('/users')}
          isPending={updateUser.isPending}
          submitLabel="Save changes"
        />
      </div>

      {canResetTwoFactor ? (
        <SettingsCard
          className="mt-8 max-w-xl"
          title="Two-factor authentication"
          description="Reset it if they lost their authenticator app and recovery codes."
          actions={
            <Button
              color="neutral"
              label="Reset"
              onClick={() => setIsResetOpen(true)}
            />
          }
        />
      ) : null}

      <ConfirmationDialog
        open={isResetOpen}
        onOpenChange={setIsResetOpen}
        title="Reset two-factor authentication"
        description={`${user.email} will sign in with only a password until they set it up again. This also signs them out.`}
        confirmLabel="Reset"
        onConfirm={handleResetTwoFactor}
      />
    </Page>
  );
}
