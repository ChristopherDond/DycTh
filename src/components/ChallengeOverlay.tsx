import { useI18n } from '../i18n';
import type { ChallengeDefinition, ChallengeEvaluation } from '../tutorials/challenge';
import { Badge, Button, IconButton, Panel, cn } from '../ui';

interface ChallengeOverlayProps {
  challenge: ChallengeDefinition | null;
  evaluation: ChallengeEvaluation | null;
  onExportResult: () => void;
  onClose: () => void;
}

export function ChallengeOverlay({
  challenge,
  evaluation,
  onExportResult,
  onClose,
}: ChallengeOverlayProps) {
  const { tr } = useI18n();
  if (!challenge || !evaluation) return null;

  return (
    <aside
      aria-label={tr('Modo Desafio', 'Challenge Mode')}
      className="absolute bottom-14 right-3 z-20 w-[330px] max-w-[calc(100%-24px)]"
    >
      <Panel className="p-3 bg-surface-deep/95 border border-warning/70 shadow-xl gap-2 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10.5px] font-semibold text-warning uppercase">
              {tr('Modo Desafio', 'Challenge Mode')} · {evaluation.passedCount}/{evaluation.totalCount}{' '}
              {tr('critérios', 'criteria')}
            </div>
            <div className="text-[13px] font-bold text-text-primary mt-0.5">{challenge.title}</div>
          </div>
          <IconButton
            variant="ghost"
            size="xs"
            onClick={onClose}
            aria-label={tr('Fechar desafio', 'Close challenge')}
            title={tr('Fechar desafio', 'Close challenge')}
          >
            ×
          </IconButton>
        </div>

        <p className="text-[11.5px] text-text-secondary m-0 leading-relaxed">{challenge.statement}</p>

        <ul className="list-none p-0 m-0 flex flex-col gap-1">
          {evaluation.results.map((r) => (
            <li
              key={r.id}
              className={cn(
                'flex items-center justify-between gap-2 px-2 py-1 rounded border text-[11px]',
                r.passed
                  ? 'bg-green-950/60 border-green-600/60 text-green-200'
                  : 'bg-surface-base border-border-subtle text-text-muted',
              )}
            >
              <span>{r.label}</span>
              <Badge tone={r.passed ? 'success' : 'neutral'}>{r.passed ? 'OK' : '...'}</Badge>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border-subtle">
          <Badge tone={evaluation.allPassed ? 'success' : 'warning'}>
            {evaluation.allPassed ? tr('Desafio Completo!', 'Challenge Complete!') : tr('Em progresso', 'In progress')}
          </Badge>
          <Button size="xs" variant="primary" onClick={onExportResult}>
            {tr('Exportar Resultado (.json)', 'Export Result (.json)')}
          </Button>
        </div>
      </Panel>
    </aside>
  );
}
