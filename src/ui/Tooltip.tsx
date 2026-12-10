import type { ReactNode } from 'react';
import { cn } from './cn';

export interface TooltipProps {
  text: string;
  className?: string;
  children: ReactNode;
}

export function Tooltip({ text, className, children }: TooltipProps) {
  return (
    <span title={text} className={cn('inline-flex items-center', className)}>
      {children}
    </span>
  );
}
