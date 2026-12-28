import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '~/components/interface/button';
import { CopyButton } from '~/components/interface/copy-button';
import { FormActions } from '~/components/interface/form-actions';
import { FormCard } from '~/components/interface/form-card';
import { Input } from '~/components/interface/input';
import { Label } from '~/components/interface/label';
import { PasswordInput } from '~/components/interface/password-input';
import { VStack } from '~/components/interface/stacks';
import {
  type TwoFactorSetupResponse,
  useDisableTwoFactor,
  useEnableTwoFactor,
  useSetupTwoFactor,
} from '~/queries/auth';

type TwoFactorSettingsProps = {
  isEnabled: boolean;
};

export function TwoFactorSettings(props: TwoFactorSettingsProps) {
  const { isEnabled } = props;
  const [enrollment, setEnrollment] = useState<TwoFactorSetupResponse | null>(
    null
  );
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  if (recoveryCodes) {
    return (
      <RecoveryCodes
        codes={recoveryCodes}
        onDone={() => setRecoveryCodes(null)}
      />
    );
  }

  if (isEnabled) {
    return <DisableForm />;
  }

  if (enrollment) {
    return (
      <EnableForm
        enrollment={enrollment}
        onCancel={() => setEnrollment(null)}
        onEnabled={(codes) => {
          setEnrollment(null);
          setRecoveryCodes(codes);
        }}
      />
    );
  }

  return <SetupForm onStarted={setEnrollment} />;
}

type SetupFormProps = {
  onStarted: (enrollment: TwoFactorSetupResponse) => void;
};

function SetupForm(props: SetupFormProps) {
  const { onStarted } = props;
  const setup = useSetupTwoFactor();

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    try {
      onStarted(
        await setup.mutateAsync({
          password: formData.get('twoFactorPassword') as string,
        })
      );
    } catch (error: any) {
      toast.error(error.message || 'Failed to start two-factor setup.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
      <FormCard
        title="Two-factor authentication"
        description="Ask for a code from your authenticator app when you sign in. Git over HTTPS then needs a Git token instead of your password."
      >
        <PasswordField label="Current password" />
      </FormCard>
      <FormActions submitLabel="Set up" isPending={setup.isPending} />
    </form>
  );
}

type EnableFormProps = {
  enrollment: TwoFactorSetupResponse;
  onCancel: () => void;
  onEnabled: (recoveryCodes: string[]) => void;
};

function EnableForm(props: EnableFormProps) {
  const { enrollment, onCancel, onEnabled } = props;
  const enable = useEnableTwoFactor();

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    try {
      const response = await enable.mutateAsync({
        code: formData.get('twoFactorCode') as string,
      });
      toast.success('Two-factor authentication is on');
      onEnabled(response.recovery_codes);
    } catch (error: any) {
      toast.error(error.message || 'Failed to turn on two-factor.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
      <FormCard
        title="Two-factor authentication"
        description="Scan this with your authenticator app, then enter the code it shows."
      >
        <img
          src={enrollment.qr_code}
          alt="QR code for your authenticator app"
          className="size-44 rounded-lg"
        />

        <VStack space={2}>
          <span className="text-[13px] text-text-secondary">
            Can’t scan it? Enter this key instead.
          </span>
          <div className="flex items-center gap-2">
            <code className="break-all font-mono text-[13px] text-text">
              {enrollment.secret}
            </code>
            <CopyButton value={enrollment.secret} label="Copy key" />
          </div>
        </VStack>

        <CodeField label="6-digit code" placeholder="123456" />
      </FormCard>
      <FormActions
        submitLabel="Turn on"
        onCancel={onCancel}
        isPending={enable.isPending}
      />
    </form>
  );
}

type RecoveryCodesProps = {
  codes: string[];
  onDone: () => void;
};

function RecoveryCodes(props: RecoveryCodesProps) {
  const { codes, onDone } = props;

  return (
    <div className="max-w-xl space-y-4">
      <FormCard
        title="Recovery codes"
        description="Save these now, they won’t be shown again. Each one signs you in once if you lose your authenticator app."
      >
        <div className="flex items-start justify-between gap-4">
          <ul className="grid flex-1 gap-x-6 gap-y-1.5 font-mono text-[13px] text-text sm:grid-cols-2">
            {codes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
          <CopyButton value={codes.join('\n')} label="Copy recovery codes" />
        </div>
      </FormCard>
      <Button label="I’ve saved them" onClick={onDone} />
    </div>
  );
}

function DisableForm() {
  const disable = useDisableTwoFactor();

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    try {
      await disable.mutateAsync({
        password: formData.get('twoFactorPassword') as string,
        code: formData.get('twoFactorCode') as string,
      });
      toast.success('Two-factor authentication is off');
    } catch (error: any) {
      toast.error(error.message || 'Failed to turn off two-factor.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
      <FormCard
        title="Two-factor authentication is on"
        description="To turn it off, enter your password and a code. This signs out your other sessions."
      >
        <PasswordField label="Current password" />
        <CodeField
          label="Two-factor code"
          placeholder="Code or recovery code"
        />
      </FormCard>
      <Button
        type="submit"
        color="error"
        label="Turn off"
        isLoading={disable.isPending}
        isDisabled={disable.isPending}
      />
    </form>
  );
}

type FieldProps = {
  label: string;
  placeholder?: string;
};

function PasswordField(props: FieldProps) {
  const { label } = props;

  return (
    <VStack space={2}>
      <Label htmlFor="twoFactorPassword">{label}</Label>
      <PasswordInput
        id="twoFactorPassword"
        name="twoFactorPassword"
        required
        autoComplete="current-password"
      />
    </VStack>
  );
}

function CodeField(props: FieldProps) {
  const { label, placeholder } = props;

  return (
    <VStack space={2}>
      <Label htmlFor="twoFactorCode">{label}</Label>
      <Input
        id="twoFactorCode"
        name="twoFactorCode"
        type="text"
        required
        autoComplete="one-time-code"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={placeholder}
        className="font-mono"
      />
    </VStack>
  );
}
