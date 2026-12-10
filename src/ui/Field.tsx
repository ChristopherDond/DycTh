import type { ReactNode } from 'react';
import { cn } from './cn';

export interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}

export function Field({ label, htmlFor, hint, className, children }: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1 text-xs', className)}>
      <label htmlFor={htmlFor} className="text-[11px] font-medium text-text-secondary">
        {label}
      </label>
      {children}
      {hint && <span className="text-[10.5px] text-text-muted">{hint}</span>}
    </div>
  );
}
