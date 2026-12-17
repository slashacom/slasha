import { LoaderOutline18 } from '~/components/icons/nucleo/LoaderOutline18';
import { forwardRef } from 'react';
import { Link } from 'react-router';
import { cn } from '~/utils/classname';

export type ButtonColor = 'neutral' | 'primary' | 'success' | 'error';

export const primaryButtonClasses =
  'border border-[#004ea8] bg-[linear-gradient(#0874e6,#005fce)] !text-white !no-underline shadow-[inset_0_1px_0_rgb(255_255_255/35%),0_1px_2px_rgb(0_0_0/25%)] hover:bg-[linear-gradient(#1a80ec,#0868d6)] active:bg-[linear-gradient(#006bdb,#0058bd)] disabled:!border-border disabled:!bg-none disabled:!bg-surface-raised disabled:!text-text-tertiary disabled:!shadow-none disabled:opacity-100';

export const neutralButtonClasses =
  'border border-border bg-[linear-gradient(#323030,#211f1f)] !text-text !no-underline shadow-[inset_0_1px_0_rgb(255_255_255/5%),0_1px_2px_rgb(0_0_0/25%)] hover:bg-[linear-gradient(#393737,#262424)] active:bg-[linear-gradient(#2b2929,#211f1f)] disabled:!border-border disabled:!bg-none disabled:!bg-surface-raised disabled:!text-text-tertiary disabled:!shadow-none disabled:opacity-100';

export const dangerButtonClasses =
  'border border-[#8f3f35] bg-[linear-gradient(#d8625a,#bd4c44)] !text-white !no-underline shadow-[inset_0_1px_0_rgb(255_255_255/25%),0_1px_2px_rgb(0_0_0/25%)] hover:bg-[linear-gradient(#df6c64,#c4544c)] active:bg-[linear-gradient(#c4544c,#ad433c)] disabled:!border-border disabled:!bg-none disabled:!bg-surface-raised disabled:!text-text-tertiary disabled:!shadow-none disabled:opacity-100';

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  to?: string;
  label?: string;
  icon?: React.ReactNode;
  color?: ButtonColor;
  variant?: 'default' | 'link' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  isDisabled?: boolean;
  isInteractable?: boolean;
  target?: string;
  noOutline?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (props, ref) => {
    const {
      label,
      noOutline = false,
      to = '',
      icon,
      color = 'primary',
      variant = 'default',
      size = 'md',
      isLoading = false,
      isDisabled = false,
      isInteractable = true,
      onClick,
      type = 'button',
      className,
      target,
      ...rest
    } = props;

    const classes = cn(
      'inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-3 text-[13px] font-medium outline-none transition-[background,color,box-shadow] focus-visible:ring-2 focus-visible:ring-[#eac16b]/50 disabled:cursor-not-allowed disabled:opacity-50',
      color === 'primary' && variant === 'default' && primaryButtonClasses,
      color === 'neutral' && variant === 'default' && neutralButtonClasses,
      color === 'success' &&
        variant === 'default' &&
        'border border-[#2f8a57] bg-[linear-gradient(#4cb87b,#379d64)] !text-white shadow-[inset_0_1px_0_rgb(255_255_255/25%),0_1px_2px_rgb(0_0_0/25%)] hover:brightness-110',
      color === 'error' && variant === 'default' && dangerButtonClasses,
      variant === 'ghost' &&
        'bg-transparent text-text-secondary hover:bg-hover hover:text-text',
      variant === 'ghost' &&
        color === 'error' &&
        'text-danger hover:bg-red-500/10 hover:text-danger',
      variant === 'link' &&
        'h-auto bg-transparent px-0 py-0 text-text-secondary hover:text-text',
      variant === 'link' && color === 'success' && 'text-success',
      variant === 'link' && color === 'error' && 'text-danger',
      !isInteractable && 'pointer-events-none',
      !label && 'p-1.5',
      size === 'sm' && 'h-7 rounded-lg px-2.5 text-[12px]',
      size === 'md' && 'h-8',
      size === 'lg' && 'h-9 px-4 text-[14px]',
      noOutline && 'focus:ring-0 focus:ring-offset-0',
      className
    );

    const loaderClasses = cn(
      'size-4 animate-spin',
      size === 'sm' && 'size-3',
      size === 'lg' && 'size-5'
    );

    if (to) {
      return (
        <Link to={to} className={classes} target={target}>
          {isLoading && <LoaderOutline18 className={loaderClasses} />}
          {!isLoading && (
            <>
              {icon}
              {label && label}
            </>
          )}
        </Link>
      );
    }

    return (
      <button
        ref={ref}
        type={type}
        onClick={onClick}
        disabled={isDisabled}
        className={classes}
        {...rest}
      >
        {isLoading && <LoaderOutline18 className={loaderClasses} />}
        {!isLoading && (
          <>
            {icon}
            {label && label}
          </>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
