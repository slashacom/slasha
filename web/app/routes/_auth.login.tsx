import { EnvelopeOutline18 } from '~/components/icons/nucleo/EnvelopeOutline18';
import { KeyOutline18 } from '~/components/icons/nucleo/KeyOutline18';
import { useState } from 'react';
import { redirect, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '~/components/interface/button';
import { Input } from '~/components/interface/input';
import { PasswordInput } from '~/components/interface/password-input';
import { Label } from '~/components/interface/label';
import { VStack } from '~/components/interface/stacks';
import { getAuthStatusOptions, useLogin } from '~/queries/auth';
import { queryClient } from '~/utils/query-client';

export async function clientLoader() {
  const status = await queryClient.query({
    ...getAuthStatusOptions(),
    staleTime: 'static',
  });
  if (!status.has_admin) {
    throw redirect('/signup');
  }

  return null;
}

export function meta() {
  return [{ title: 'Login to Slasha' }];
}

type Credentials = {
  email: string;
  password: string;
};

export default function Login() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const login = useLogin();

  const [credentials, setCredentials] = useState<Credentials | null>(null);

  const returnTo = searchParams.get('return_to');

  const openDashboard = () => {
    if (!returnTo) {
      navigate('/apps');
      return;
    }

    if (returnTo.startsWith('http://') || returnTo.startsWith('https://')) {
      window.location.href = returnTo;
      return;
    }

    navigate(returnTo);
  };

  const signIn = async (payload: Credentials & { code?: string }) => {
    const toastId = toast.loading('Signing in...');

    try {
      const response = await login.mutateAsync(payload);

      if (response.two_factor_required) {
        toast.dismiss(toastId);
        setCredentials({ email: payload.email, password: payload.password });
        return;
      }

      toast.success(`Welcome back, ${payload.email}`, { id: toastId });
      openDashboard();
    } catch (error: any) {
      toast.error(
        error.message || 'Failed to sign in. Please check your credentials.',
        { id: toastId }
      );
    }
  };

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    signIn({
      email: formData.get('email') as string,
      password: formData.get('password') as string,
    });
  };

  if (credentials) {
    return (
      <TwoFactorStep
        isPending={login.isPending}
        onBack={() => setCredentials(null)}
        onSubmit={(code) => signIn({ ...credentials, code })}
      />
    );
  }

  return (
    <div className="flex w-full flex-col gap-8 py-10">
      <div className="flex flex-col items-start gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-text">
          Welcome back
        </h1>
        <p className="text-sm text-text-secondary">
          Sign in to your Slasha instance.
        </p>
      </div>

      <form onSubmit={handleSubmit}>
        <VStack space={4}>
          <VStack space={2}>
            <Label
              htmlFor="email"
              className="text-[13px] font-medium text-text-secondary"
            >
              Email address
            </Label>
            <div className="relative">
              <EnvelopeOutline18 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary" />
              <Input
                id="email"
                name="email"
                type="email"
                required
                className="h-11 border-border bg-surface pl-9 text-text placeholder:text-text-tertiary transition-all focus-visible:border-text-secondary focus-visible:ring-0"
                placeholder="admin@slasha.app"
                autoComplete="email"
              />
            </div>
          </VStack>

          <VStack space={2}>
            <Label
              htmlFor="password"
              className="text-[13px] font-medium text-text-secondary"
            >
              Password
            </Label>
            <div className="relative">
              <KeyOutline18 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary" />
              <PasswordInput
                id="password"
                name="password"
                required
                className="h-11 border-border bg-surface pl-9 text-text placeholder:text-text-tertiary transition-all focus-visible:border-text-secondary focus-visible:ring-0"
                placeholder="••••••••"
                autoComplete="current-password"
              />
            </div>
          </VStack>

          <Button
            type="submit"
            isLoading={login.isPending}
            isDisabled={login.isPending}
            label={login.isPending ? 'Signing in…' : 'Sign in'}
            className="mt-2 h-11 w-full justify-center bg-white text-bg hover:bg-white/90 focus:ring-0 focus:ring-offset-0"
          />
        </VStack>
      </form>
    </div>
  );
}

type TwoFactorStepProps = {
  isPending: boolean;
  onBack: () => void;
  onSubmit: (code: string) => void;
};

function TwoFactorStep(props: TwoFactorStepProps) {
  const { isPending, onBack, onSubmit } = props;

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    onSubmit((formData.get('code') as string).trim());
  };

  return (
    <div className="flex w-full flex-col gap-8 py-10">
      <div className="flex flex-col items-start gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-text">
          Enter your code
        </h1>
        <p className="text-sm text-text-secondary">
          Use the 6-digit code from your authenticator app, or one of your
          recovery codes.
        </p>
      </div>

      <form onSubmit={handleSubmit}>
        <VStack space={4}>
          <VStack space={2}>
            <Label
              htmlFor="code"
              className="text-[13px] font-medium text-text-secondary"
            >
              Two-factor code
            </Label>
            <Input
              id="code"
              name="code"
              type="text"
              required
              autoFocus
              autoComplete="one-time-code"
              autoCapitalize="none"
              spellCheck={false}
              className="h-11 border-border bg-surface font-mono text-text placeholder:text-text-tertiary transition-all focus-visible:border-text-secondary focus-visible:ring-0"
              placeholder="123456"
            />
          </VStack>

          <Button
            type="submit"
            isLoading={isPending}
            isDisabled={isPending}
            label={isPending ? 'Signing in…' : 'Sign in'}
            className="mt-2 h-11 w-full justify-center bg-white text-bg hover:bg-white/90 focus:ring-0 focus:ring-offset-0"
          />
          <Button
            variant="link"
            label="Use a different account"
            onClick={onBack}
            isDisabled={isPending}
          />
        </VStack>
      </form>
    </div>
  );
}
