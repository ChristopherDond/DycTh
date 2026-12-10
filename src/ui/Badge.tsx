import type { ReactNode } from 'react';
import { cn } from './cn';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface BadgeProps {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-elevated text-text-secondary border-border-strong',
  info: 'bg-sky-950 text-sky-300 border-sky-700',
  success: 'bg-green-950 text-green-300 border-green-600',
  warning: 'bg-amber-950 text-amber-200 border-amber-500',
  danger: 'bg-red-950 text-red-200 border-red-500',
};

export function Badge({ tone = 'neutral', className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
