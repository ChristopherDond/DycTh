import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export interface PanelProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export function Panel({ className, children, ...rest }: PanelProps) {
  return (
    <div
      className={cn(
        'rounded-lg border border-border-subtle bg-surface-panel p-2.5 flex flex-col gap-2',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
