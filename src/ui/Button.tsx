import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export type ButtonVariant = 'default' | 'primary' | 'danger' | 'success' | 'warning' | 'ghost';
export type ButtonSize = 'xs' | 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default: 'bg-surface-elevated border-border-strong text-text-primary hover:bg-border-strong',
  primary: 'bg-accent-solid border-sky-500 text-white hover:bg-sky-800',
  danger: 'bg-red-700 border-red-500 text-white hover:bg-red-600',
  success: 'bg-green-700 border-green-500 text-white hover:bg-green-600',
  warning: 'bg-amber-800 border-amber-500 text-amber-100 hover:bg-amber-700',
  ghost: 'bg-transparent border-transparent text-text-secondary hover:bg-surface-elevated',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'px-1.5 py-0.5 text-[10.5px] rounded',
  sm: 'px-2 py-1 text-[11px] rounded-[5px]',
  md: 'px-3 py-2 text-xs rounded-md font-semibold',
};

export function Button({
  variant = 'default',
  size = 'sm',
  type = 'button',
  className,
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center gap-1 border whitespace-nowrap transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
