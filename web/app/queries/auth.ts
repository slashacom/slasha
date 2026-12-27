import { queryOptions, useMutation } from '@tanstack/react-query';
import { httpGet, httpPost } from '~/utils/http';
import { queryClient } from '~/utils/query-client';
import { setAuthToken } from '~/utils/jwt';
import type { User } from '~/models/user';

export type AuthStatusResponse = {
  has_admin: boolean;
  setup_token_required?: boolean;
};

export type AuthMeResponse = {
  user: User;
};

export type AuthTokenResponse = {
  token: string;
  user: User;
};

export type LoginResponse =
  | (AuthTokenResponse & { two_factor_required?: false })
  | { two_factor_required: true };

export type TwoFactorSetupResponse = {
  secret: string;
  url: string;
  qr_code: string;
};

export type TwoFactorEnableResponse = AuthTokenResponse & {
  recovery_codes: string[];
};

function applySession(data: AuthTokenResponse) {
  setAuthToken(data.token);
  queryClient.invalidateQueries({
    queryKey: getAuthMeOptions().queryKey,
  });
  queryClient.setQueryData(getAuthMeOptions().queryKey, {
    user: data.user,
  });
}

export function getAuthStatusOptions() {
  return queryOptions({
    queryKey: ['auth-status'],
    queryFn: () => httpGet<AuthStatusResponse>('auth/status', undefined),
  });
}

export function getAuthMeOptions() {
  return queryOptions({
    queryKey: ['auth-me'],
    queryFn: () =>
      httpGet<AuthMeResponse>('auth/me', undefined, {
        handleUnauthorized: true,
      }),
    retry: false,
  });
}

export function useSignup() {
  return useMutation(
    {
      mutationKey: ['signup'],
      mutationFn: (body: Record<string, any>) =>
        httpPost<AuthTokenResponse>('auth/signup', body),
      onSuccess: (data) => {
        setAuthToken(data.token);
        queryClient.invalidateQueries({
          queryKey: getAuthStatusOptions().queryKey,
        });
        queryClient.invalidateQueries({
          queryKey: getAuthMeOptions().queryKey,
        });
        queryClient.setQueryData(getAuthMeOptions().queryKey, {
          user: data.user,
        });
      },
    },
    queryClient
  );
}

export function useLogin() {
  return useMutation(
    {
      mutationKey: ['login'],
      mutationFn: (body: Record<string, any>) =>
        httpPost<LoginResponse>('auth/login', body),
      onSuccess: (data) => {
        if (data.two_factor_required) {
          return;
        }

        applySession(data);
      },
    },
    queryClient
  );
}

export function useUpdateProfile() {
  return useMutation(
    {
      mutationKey: ['update-profile'],
      mutationFn: (body: Record<string, any>) =>
        httpPost<AuthTokenResponse>('auth/update', body),
      onSuccess: applySession,
    },
    queryClient
  );
}

export function useSetupTwoFactor() {
  return useMutation(
    {
      mutationKey: ['setup-two-factor'],
      mutationFn: (body: { password: string }) =>
        httpPost<TwoFactorSetupResponse>('auth/2fa/setup', body),
    },
    queryClient
  );
}

export function useEnableTwoFactor() {
  return useMutation(
    {
      mutationKey: ['enable-two-factor'],
      mutationFn: (body: { code: string }) =>
        httpPost<TwoFactorEnableResponse>('auth/2fa/enable', body),
      onSuccess: applySession,
    },
    queryClient
  );
}

export function useDisableTwoFactor() {
  return useMutation(
    {
      mutationKey: ['disable-two-factor'],
      mutationFn: (body: { password: string; code: string }) =>
        httpPost<AuthTokenResponse>('auth/2fa/disable', body),
      onSuccess: applySession,
    },
    queryClient
  );
}
