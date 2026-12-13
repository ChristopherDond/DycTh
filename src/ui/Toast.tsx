import { useI18n } from '../i18n';
import { Button } from './Button';
import { cn } from './cn';

export type ToastTone = 'error' | 'warning' | 'info' | 'success';

export interface ToastProps {
  tone?: ToastTone;
  title: string;
  details?: string[];
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  className?: string;
}

const TONE_CLASSES: Record<ToastTone, string> = {
  error: 'bg-red-950/95 border-red-500 text-red-100',
  warning: 'bg-amber-950/95 border-amber-500 text-amber-100',
  info: 'bg-sky-950/95 border-sky-500 text-sky-100',
  success: 'bg-green-950/95 border-green-500 text-green-100',
};

export function Toast({
  tone = 'error',
  title,
  details,
  actionLabel,
  onAction,
  onDismiss,
  className,
}: ToastProps) {
  const { tr } = useI18n();
  const role = tone === 'error' ? 'alert' : 'status';
  return (
    <div
      role={role}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      className={cn(
        'border-b px-3.5 py-2 text-xs flex items-start justify-between gap-3',
        TONE_CLASSES[tone],
        className,
      )}
    >
      <div>
        <strong className="font-semibold">{title}</strong>
        {details && details.length > 0 && (
          <ul className="mt-1 mb-0 ml-4 list-disc p-0">
            {details.map((msg, i) => (
              <li key={i}>{msg}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex shrink-0 gap-1.5">
        {actionLabel && onAction && (
          <Button size="xs" variant="danger" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
        {onDismiss && (
          <Button size="xs" variant="default" aria-label={tr('Fechar aviso', 'Dismiss notification')} onClick={onDismiss}>
            {tr('Fechar', 'Close')}
          </Button>
        )}
      </div>
    </div>
  );
}
