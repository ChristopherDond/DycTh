import { useState } from 'react';
import { useI18n } from '../i18n';
import { localizeTutorial } from '../i18n/content';
import type { TutorialDefinition } from '../tutorials/types';
import { Badge, Button, IconButton, Panel } from '../ui';

interface TutorialOverlayProps {
  tutorial: TutorialDefinition | null;
  stepIndex: number;
  stepSatisfied: boolean;
  onPrevStep: () => void;
  onNextStep: () => void;
  onSkipStep: () => void;
  onLoadStarterProject?: (projectId: string) => void;
  onClose: () => void;
}

export function TutorialOverlay({
  tutorial,
  stepIndex,
  stepSatisfied,
  onPrevStep,
  onNextStep,
  onSkipStep,
  onLoadStarterProject,
  onClose,
}: TutorialOverlayProps) {
  const { locale, tr } = useI18n();
  const [showHint, setShowHint] = useState(false);

  if (!tutorial) return null;
  const localized = localizeTutorial(tutorial, locale);
  const step = localized.steps[stepIndex];
  if (!step) return null;
  const isLast = stepIndex >= localized.steps.length - 1;

  return (
    <aside
      aria-label={tr('Tutorial guiado', 'Guided tutorial')}
      className="absolute bottom-14 left-3 z-20 w-[330px] max-w-[calc(100%-24px)]"
    >
      <Panel className="p-3 bg-surface-deep/95 border border-accent/70 shadow-xl gap-2 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10.5px] font-semibold text-accent uppercase">
              {localized.title} · {tr('Passo', 'Step')} {stepIndex + 1}/{localized.steps.length}
            </div>
            <div className="text-[13px] font-bold text-text-primary mt-0.5">{step.title}</div>
          </div>
          <IconButton
            variant="ghost"
            size="xs"
            onClick={onClose}
            aria-label={tr('Fechar tutorial', 'Close tutorial')}
            title={tr('Fechar tutorial', 'Close tutorial')}
          >
            ×
          </IconButton>
        </div>

        <p className="text-[11.5px] text-text-secondary m-0 leading-relaxed">{step.instruction}</p>

        <div className="flex items-center justify-between gap-2">
          <Badge tone={stepSatisfied ? 'success' : 'neutral'}>
            {stepSatisfied ? tr('Passo validado!', 'Step completed!') : tr('Aguardando ação...', 'Waiting for action...')}
          </Badge>
          <div className="flex gap-1">
            {localized.starterProjectId && onLoadStarterProject && (
              <Button
                size="xs"
                onClick={() => onLoadStarterProject(localized.starterProjectId!)}
                title={tr('Carregar circuito base deste tutorial', 'Load starter circuit for this tutorial')}
              >
                {tr('Base', 'Starter')}
              </Button>
            )}
            <Button size="xs" onClick={() => setShowHint((v) => !v)}>
              {showHint ? tr('Ocultar Dica', 'Hide Hint') : tr('Dica', 'Hint')}
            </Button>
          </div>
        </div>

        {showHint && (
          <div className="px-2 py-1.5 rounded bg-surface-base border border-border-subtle text-[11px] text-amber-200">
            {step.hint}
          </div>
        )}

        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-border-subtle">
          <Button size="xs" onClick={onPrevStep} disabled={stepIndex === 0}>
            {tr('Anterior', 'Previous')}
          </Button>
          <div className="flex gap-1.5">
            <Button size="xs" onClick={onSkipStep}>
              {tr('Pular', 'Skip')}
            </Button>
            <Button
              size="xs"
              variant={stepSatisfied ? 'success' : 'primary'}
              onClick={onNextStep}
            >
              {isLast ? tr('Concluir', 'Finish') : tr('Próximo', 'Next')}
            </Button>
          </div>
        </div>
      </Panel>
    </aside>
  );
}
