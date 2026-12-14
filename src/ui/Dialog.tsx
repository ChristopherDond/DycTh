import { type ReactNode, useEffect, useId } from 'react';
import { useI18n } from '../i18n';
import { cn } from './cn';
import { IconButton } from './IconButton';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}

export function Dialog({ open, onClose, title, children, className }: DialogProps) {
  const { tr } = useI18n();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'w-full max-h-[85vh] overflow-y-auto rounded-xl border border-border-strong bg-surface-base p-4 shadow-2xl text-text-primary',
          !/\bmax-w-/.test(className ?? '') && 'max-w-lg',
          className,
        )}
      >
        <div className="mb-3 flex items-center justify-between border-b border-border-subtle pb-2">
          <h2 id={titleId} className="m-0 text-sm font-semibold text-accent">
            {title}
          </h2>
          <IconButton aria-label={tr('Fechar janela', 'Close dialog')} onClick={onClose}>
            ✕
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  );
}
