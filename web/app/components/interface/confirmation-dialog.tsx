import { LoaderOutline18 } from '~/components/icons/nucleo/LoaderOutline18';
import { useEffect, useState } from 'react';
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import { Input } from '~/components/interface/input';
import {
  dangerButtonClasses,
  neutralButtonClasses,
  primaryButtonClasses,
} from '~/components/interface/button';
import { cn } from '~/utils/classname';

type ConfirmationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  isDestructive?: boolean;
  isPending?: boolean;
  confirmText?: string;
  onConfirm: () => void;
};

export function ConfirmationDialog(props: ConfirmationDialogProps) {
  const {
    open,
    onOpenChange,
    title,
    description,
    confirmLabel = 'Confirm',
    isDestructive = true,
    isPending = false,
    confirmText,
    onConfirm,
  } = props;
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (open) {
      return;
    }

    setTyped('');
  }, [open]);

  const isConfirmable = !confirmText || typed.trim() === confirmText;

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <AlertDialogPrimitive.Content className="fixed top-1/2 left-1/2 z-50 w-full max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-surface p-6 shadow-[0_24px_60px_-20px_rgb(0_0_0/70%)] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <AlertDialogPrimitive.Title className="text-[16px] font-medium tracking-[-0.01em] text-text">
            {title}
          </AlertDialogPrimitive.Title>
          <AlertDialogPrimitive.Description className="mt-2 text-[13px] leading-relaxed text-text-secondary">
            {description}
          </AlertDialogPrimitive.Description>

          {confirmText ? (
            <div className="mt-4">
              <label
                htmlFor="confirmation-input"
                className="text-[12px] text-text-tertiary"
              >
                Type <span className="font-mono text-text">{confirmText}</span>{' '}
                to confirm
              </label>
              <Input
                id="confirmation-input"
                value={typed}
                autoComplete="off"
                className="mt-1.5"
                onChange={(event) => setTyped(event.target.value)}
              />
            </div>
          ) : null}

          <div className="mt-5 flex justify-end gap-2">
            <AlertDialogPrimitive.Cancel
              disabled={isPending}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center rounded-[9px] px-3 text-[13px] font-medium outline-none disabled:cursor-not-allowed disabled:opacity-50',
                neutralButtonClasses
              )}
            >
              Cancel
            </AlertDialogPrimitive.Cancel>
            <button
              type="button"
              disabled={isPending || !isConfirmable}
              onClick={onConfirm}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[9px] px-3 text-[13px] font-medium outline-none disabled:cursor-not-allowed disabled:opacity-50',
                isDestructive ? dangerButtonClasses : primaryButtonClasses
              )}
            >
              {isPending ? (
                <LoaderOutline18 className="size-3.5 animate-spin" />
              ) : null}
              {confirmLabel}
            </button>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}
