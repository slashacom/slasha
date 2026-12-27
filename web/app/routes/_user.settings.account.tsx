import { EnvelopeOutline18 } from '~/components/icons/nucleo/EnvelopeOutline18';
import { KeyOutline18 } from '~/components/icons/nucleo/KeyOutline18';
import { useSuspenseQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { TwoFactorSettings } from '~/components/account/two-factor-settings';
import { FormCard } from '~/components/interface/form-card';
import { FormActions } from '~/components/interface/form-actions';
import { Input } from '~/components/interface/input';
import { PasswordInput } from '~/components/interface/password-input';
import { Label } from '~/components/interface/label';
import { VStack } from '~/components/interface/stacks';
import { getAuthMeOptions, useUpdateProfile } from '~/queries/auth';
import { queryClient } from '~/utils/query-client';

export function meta() {
  return [{ title: 'Account Settings · slasha' }];
}

export async function clientLoader() {
  await queryClient.query({ ...getAuthMeOptions(), staleTime: 'static' });
  return null;
}

export default function AccountSettings() {
  const { data } = useSuspenseQuery(getAuthMeOptions());
  const updateProfile = useUpdateProfile();

  const user = data.user;

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);
    const email = formData.get('email') as string;
    const currentPassword = formData.get('currentPassword') as string;
    const newPassword = formData.get('newPassword') as string;
    const confirmNewPassword = formData.get('confirmNewPassword') as string;

    const payload: Record<string, any> = {};

    if (email && email !== user.email) {
      payload.email = email;
    }

    if (newPassword) {
      payload.new_password = newPassword;
      payload.confirm_new_password = confirmNewPassword;
    }

    if (Object.keys(payload).length === 0) {
      toast.info('No changes to save');
      return;
    }

    payload.current_password = currentPassword;

    const promise = updateProfile.mutateAsync(payload);

    toast.promise(promise, {
      loading: 'Saving changes...',
      success: () => {
        form.reset();
        return 'Account settings updated successfully';
      },
      error: (err) => err.message || 'Failed to update settings.',
    });
  };

  return (
    <div className="flex flex-1 flex-col space-y-6">
      <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
        <FormCard>
          <VStack space={2}>
            <Label htmlFor="email">Email address</Label>
            <div className="relative">
              <EnvelopeOutline18 className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-text-tertiary" />
              <Input
                id="email"
                name="email"
                type="email"
                required
                key={user.email || ''}
                defaultValue={user.email || ''}
                className="pl-9"
                placeholder="admin@slasha.app"
                autoComplete="email"
              />
            </div>
          </VStack>

          <VStack space={2}>
            <Label htmlFor="newPassword">New Password</Label>
            <div className="relative">
              <KeyOutline18 className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-text-tertiary" />
              <PasswordInput
                id="newPassword"
                name="newPassword"
                pattern=".{12,}"
                title="12 characters minimum"
                className="pl-9"
                placeholder="New password"
                autoComplete="new-password"
              />
            </div>
            <p className="text-[12px] text-text-tertiary">
              Must be at least 12 characters. Changing it signs out your other
              sessions.
            </p>
          </VStack>

          <VStack space={2}>
            <Label htmlFor="confirmNewPassword">Confirm New Password</Label>
            <div className="relative">
              <KeyOutline18 className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-text-tertiary" />
              <PasswordInput
                id="confirmNewPassword"
                name="confirmNewPassword"
                className="pl-9"
                placeholder="Confirm new password"
                autoComplete="new-password"
              />
            </div>
          </VStack>

          <hr className="border-border my-2" />

          <VStack space={2}>
            <Label htmlFor="currentPassword">Current Password</Label>
            <div className="relative">
              <KeyOutline18 className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-text-tertiary" />
              <PasswordInput
                id="currentPassword"
                name="currentPassword"
                required
                className="pl-9"
                placeholder="Required to save changes"
                autoComplete="current-password"
              />
            </div>
          </VStack>
        </FormCard>

        <FormActions
          submitLabel="Save changes"
          isPending={updateProfile.isPending}
        />
      </form>

      <TwoFactorSettings isEnabled={user.two_factor_enabled} />
    </div>
  );
}
