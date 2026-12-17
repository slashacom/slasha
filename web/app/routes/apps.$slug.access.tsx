import { ArrowDoorInOutline18 } from '~/components/icons/nucleo/ArrowDoorInOutline18';
import { ArrowRightOutline18 } from '~/components/icons/nucleo/ArrowRightOutline18';
import { HouseOutline18 } from '~/components/icons/nucleo/HouseOutline18';
import { KeyOutline18 } from '~/components/icons/nucleo/KeyOutline18';
import { LoaderOutline18 } from '~/components/icons/nucleo/LoaderOutline18';
import { LockOutline18 } from '~/components/icons/nucleo/LockOutline18';
import { TriangleWarningOutline18 } from '~/components/icons/nucleo/TriangleWarningOutline18';
import { UserXmarkOutline18 } from '~/components/icons/nucleo/UserXmarkOutline18';
import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useVerifyAppAccess } from '~/queries/apps';
import { Button } from '~/components/interface/button';
import { PasswordInput } from '~/components/interface/password-input';
import { Label } from '~/components/interface/label';
import { VStack } from '~/components/interface/stacks';
import { SlashaLogo } from '~/components/icons/slasha-logo';

type Props = {
  params: { slug: string };
};

export function meta() {
  return [{ title: 'Access Required · Slasha' }];
}

export default function AppAccessPage(props: Props) {
  const { slug } = props.params;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const returnTo = searchParams.get('return_to') || '/';

  const verifyAccess = useVerifyAppAccess();
  const [password, setPassword] = useState('');
  const [forbiddenReason, setForbiddenReason] = useState<string | null>(null);
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [checking, setChecking] = useState(true);

  const performVerify = async (pwd?: string) => {
    try {
      const result = await verifyAccess.mutateAsync({
        appSlug: slug,
        password: pwd,
      });

      // The access cookie must be set at the target application's origin (not the dashboard domain)
      // so that the cookie is host-scoped correctly when redirected back to the app.
      const appOrigin = new URL(returnTo, window.location.origin).origin;

      const callbackUrl = `${appOrigin}/_slasha/app-access/callback?ticket=${encodeURIComponent(result.ticket)}&return_to=${encodeURIComponent(returnTo)}`;
      window.location.href = callbackUrl;
    } catch (e: any) {
      setChecking(false);
      const msg = e?.message || '';
      const status = e?.status;

      if (status === 401) {
        setUnauthenticated(true);
      } else if (status === 403) {
        setForbiddenReason(msg || 'You are not a member of this application.');
      } else if (msg.toLowerCase().includes('password')) {
        if (pwd !== undefined) {
          toast.error(msg || 'Incorrect password.');
        }
      } else {
        setErrorReason(msg || 'Unable to verify application access.');
      }
    }
  };

  useEffect(() => {
    performVerify();
  }, [slug]);

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setForbiddenReason(null);
    setUnauthenticated(false);
    performVerify(password);
  };

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-bg px-4 py-12">
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 size-[450px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-tr from-white/[0.02] to-white/[0.06] blur-3xl"
        aria-hidden="true"
      />

      <div className="relative flex w-full max-w-[400px] flex-col items-center">
        <div className="mb-8 flex items-center justify-center">
          <SlashaLogo className="h-7 w-auto text-text" />
        </div>

        <div className="w-full rounded-2xl border border-border bg-surface/80 p-8 shadow-2xl backdrop-blur-xl">
          {checking ? (
            <div className="flex flex-col items-center py-6 text-center">
              <LoaderOutline18 className="mb-3 size-8 animate-spin text-text-secondary" />
              <p className="text-sm font-medium text-text">Verifying access…</p>
            </div>
          ) : unauthenticated ? (
            <div className="flex flex-col items-center text-center">
              <div className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-amber-500/20 bg-amber-500/10 text-amber-400 shadow-inner">
                <LockOutline18 className="size-5" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-text">
                Authentication Required
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-text-tertiary">
                This application is private. You must log into Slasha to access
                it.
              </p>

              <VStack space={2} className="mt-6 w-full">
                <Button
                  onClick={() =>
                    navigate(
                      `/login?return_to=${encodeURIComponent(window.location.href)}`
                    )
                  }
                  label="Log In to Slasha"
                  icon={<ArrowDoorInOutline18 className="size-4" />}
                  className="h-11 w-full justify-center bg-white text-bg font-medium hover:bg-white/90 focus:ring-0 focus:ring-offset-0"
                />
              </VStack>
            </div>
          ) : forbiddenReason ? (
            <div className="flex flex-col items-center text-center">
              <div className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-red-500/20 bg-red-500/10 text-red-400 shadow-inner">
                <UserXmarkOutline18 className="size-5" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-text">
                Access Denied
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-text-tertiary">
                {forbiddenReason} Please ask the owner or administrator to add
                you to this application.
              </p>

              <VStack space={2} className="mt-6 w-full">
                <Button
                  onClick={() => navigate('/apps')}
                  label="Go to Dashboard"
                  icon={<HouseOutline18 className="size-4" />}
                  className="h-11 w-full justify-center bg-white text-bg font-medium hover:bg-white/90 focus:ring-0 focus:ring-offset-0"
                />
              </VStack>
            </div>
          ) : errorReason ? (
            <div className="flex flex-col items-center text-center">
              <div className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-amber-500/20 bg-amber-500/10 text-amber-400 shadow-inner">
                <TriangleWarningOutline18 className="size-5" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-text">
                Invalid Verification Request
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-text-tertiary">
                {errorReason}
              </p>
              <VStack space={2} className="mt-6 w-full">
                <Button
                  onClick={() => navigate('/apps')}
                  label="Go to Dashboard"
                  icon={<HouseOutline18 className="size-4" />}
                  className="h-11 w-full justify-center bg-white text-bg font-medium hover:bg-white/90 focus:ring-0 focus:ring-offset-0"
                />
              </VStack>
            </div>
          ) : (
            <>
              <div className="mb-6 flex flex-col items-center text-center">
                <div className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-border/80 bg-bg/60 text-text shadow-inner">
                  <LockOutline18 className="size-5 text-text-secondary" />
                </div>
                <h1 className="text-xl font-semibold tracking-tight text-text">
                  Access Required
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-text-tertiary">
                  This application is password protected. Enter the password
                  below to continue.
                </p>
              </div>

              <form onSubmit={handleSubmit}>
                <VStack space={4}>
                  <VStack space={2}>
                    <Label
                      htmlFor="app-password"
                      className="text-[13px] font-medium text-text-secondary"
                    >
                      Password
                    </Label>
                    <div className="relative">
                      <KeyOutline18 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary" />
                      <PasswordInput
                        id="app-password"
                        placeholder="Enter password…"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="h-11 border-border bg-bg/50 pl-9 text-text placeholder:text-text-tertiary transition-all focus-visible:border-text-secondary focus-visible:ring-0 text-[13px]"
                        autoFocus
                        required
                      />
                    </div>
                  </VStack>

                  <Button
                    type="submit"
                    label={verifyAccess.isPending ? 'Verifying…' : 'Continue'}
                    icon={<ArrowRightOutline18 className="size-4" />}
                    isLoading={verifyAccess.isPending}
                    isDisabled={verifyAccess.isPending}
                    className="mt-1 h-11 w-full justify-center bg-white text-bg font-medium hover:bg-white/90 focus:ring-0 focus:ring-offset-0"
                  />
                </VStack>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
