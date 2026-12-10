import { useState } from 'react';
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
  const [showHint, setShowHint] = useState(false);

  if (!tutorial) return null;
  const step = tutorial.steps[stepIndex];
  if (!step) return null;
  const isLast = stepIndex >= tutorial.steps.length - 1;

  return (
    <aside
      aria-label="Tutorial guiado"
      className="absolute bottom-14 left-3 z-20 w-[330px] max-w-[calc(100%-24px)]"
    >
      <Panel className="p-3 bg-surface-deep/95 border border-accent/70 shadow-xl gap-2 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10.5px] font-semibold text-accent uppercase">
              {tutorial.title} · Passo {stepIndex + 1}/{tutorial.steps.length}
            </div>
            <div className="text-[13px] font-bold text-text-primary mt-0.5">{step.title}</div>
          </div>
          <IconButton
            variant="ghost"
            size="xs"
            onClick={onClose}
            aria-label="Fechar tutorial"
            title="Fechar tutorial"
          >
            ×
          </IconButton>
        </div>

        <p className="text-[11.5px] text-text-secondary m-0 leading-relaxed">{step.instruction}</p>

        <div className="flex items-center justify-between gap-2">
          <Badge tone={stepSatisfied ? 'success' : 'neutral'}>
            {stepSatisfied ? 'Passo validado!' : 'Aguardando ação...'}
          </Badge>
          <div className="flex gap-1">
            {tutorial.starterProjectId && onLoadStarterProject && (
              <Button
                size="xs"
                onClick={() => onLoadStarterProject(tutorial.starterProjectId!)}
                title="Carregar circuito base deste tutorial"
              >
                Base
              </Button>
            )}
            <Button size="xs" onClick={() => setShowHint((v) => !v)}>
              {showHint ? 'Ocultar Dica' : 'Dica'}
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
            Anterior
          </Button>
          <div className="flex gap-1.5">
            <Button size="xs" onClick={onSkipStep}>
              Pular
            </Button>
            <Button
              size="xs"
              variant={stepSatisfied ? 'success' : 'primary'}
              onClick={onNextStep}
            >
              {isLast ? 'Concluir' : 'Próximo'}
            </Button>
          </div>
        </div>
      </Panel>
    </aside>
  );
}
