import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '~/components/interface/button';
import { CopyButton } from '~/components/interface/copy-button';
import { FormActions } from '~/components/interface/form-actions';
import { FormCard } from '~/components/interface/form-card';
import { Input } from '~/components/interface/input';
import { Label } from '~/components/interface/label';
import { PageHeader } from '~/components/interface/page-header';
import { VStack } from '~/components/interface/stacks';
import { useCreateGitToken } from '~/queries/git-tokens';

export function meta() {
  return [{ title: 'Create Git token · slasha' }];
}

export default function NewGitToken() {
  const navigate = useNavigate();
  const createToken = useCreateGitToken();
  const [token, setToken] = useState<string | null>(null);

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    try {
      const response = await createToken.mutateAsync({
        name: formData.get('name') as string,
      });
      setToken(response.token);
    } catch (error: any) {
      toast.error(error.message || 'Failed to create the token.');
    }
  };

  if (token) {
    return (
      <div className="max-w-xl">
        <PageHeader
          title="Copy your Git token"
          description="Save it now, it won’t be shown again."
        />

        <div className="mt-6 space-y-4">
          <FormCard>
            <div className="flex items-center justify-between gap-4">
              <code className="break-all font-mono text-[13px] text-text">
                {token}
              </code>
              <CopyButton value={token} label="Copy token" />
            </div>
            <p className="text-[13px] text-text-secondary">
              When Git asks you to sign in, enter your email as the username and
              this token as the password.
            </p>
          </FormCard>
          <Button
            label="I’ve saved it"
            onClick={() => navigate('/settings/git-tokens')}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl">
      <PageHeader
        title="Create Git token"
        description="Use it instead of your password to push over HTTPS. It only works for Git."
      />

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <FormCard>
          <VStack space={2}>
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              name="name"
              required
              autoFocus
              placeholder="e.g. My laptop"
            />
          </VStack>
        </FormCard>
        <FormActions
          submitLabel="Create token"
          onCancel={() => navigate('/settings/git-tokens')}
          isPending={createToken.isPending}
        />
      </form>
    </div>
  );
}
