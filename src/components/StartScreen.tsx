import type { SimProject } from '../projects/projectStore';
import { TUTORIALS } from '../tutorials/tutorials';
import type { TutorialDefinition } from '../tutorials/types';
import { Badge, Button, IconButton, Panel } from '../ui';

interface StartScreenProps {
  open: boolean;
  starterProjects: SimProject[];
  savedProjects: SimProject[];
  completedTutorialIds: string[];
  onClose: () => void;
  onOpenExample: (project: SimProject) => void;
  onBlankWorkbench: () => void;
  onStartTutorial: (tutorial: TutorialDefinition) => void;
}

export function StartScreen({
  open,
  starterProjects,
  savedProjects,
  completedTutorialIds,
  onClose,
  onOpenExample,
  onBlankWorkbench,
  onStartTutorial,
}: StartScreenProps) {
  if (!open) return null;

  return (
    <div
      role="region"
      aria-label="Tela inicial DycTh 3D"
      className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4"
    >
      <Panel className="pointer-events-auto w-full max-w-[680px] p-5 bg-surface-deep/95 border border-accent/60 shadow-2xl gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-text-primary m-0">Começar no Simulador</h2>
            <p className="text-xs text-text-muted mt-1 mb-0">
              Escolha como deseja começar seu circuito 3D ou retome um projeto recente.
            </p>
          </div>
          <IconButton
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Fechar tela inicial"
            title="Fechar tela inicial"
          >
            ×
          </IconButton>
        </div>

        {/* 3 main paths */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="p-3 rounded-lg bg-surface-base border border-border-subtle flex flex-col justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-accent">Abrir um exemplo</div>
              <p className="text-[11px] text-text-muted mt-1 mb-0">
                Explore circuitos prontos com Arduino, Pico, ESP32 e robôs.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => onOpenExample(starterProjects[0])}
            >
              Abrir Exemplo 1
            </Button>
          </div>

          <div className="p-3 rounded-lg bg-surface-base border border-border-subtle flex flex-col justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-accent">Montar do zero</div>
              <p className="text-[11px] text-text-muted mt-1 mb-0">
                Inicie com uma bancada limpa e adicione placas, sensores e fios.
              </p>
            </div>
            <Button size="sm" onClick={onBlankWorkbench}>
              Nova Bancada Vazia
            </Button>
          </div>

          <div className="p-3 rounded-lg bg-surface-base border border-border-subtle flex flex-col justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-accent">Seguir um tutorial</div>
              <p className="text-[11px] text-text-muted mt-1 mb-0">
                Passo a passo interativo com validação automática na bancada 3D.
              </p>
            </div>
            <Button
              variant="success"
              size="sm"
              onClick={() => onStartTutorial(TUTORIALS[0])}
            >
              Iniciar Tutorial 1
            </Button>
          </div>
        </div>

        {/* Guided tutorials quick list */}
        <div className="flex flex-col gap-1.5">
          <div className="text-[11px] font-semibold text-text-secondary uppercase">
            Tutoriais Guiados ({completedTutorialIds.length}/{TUTORIALS.length} concluídos)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TUTORIALS.map((tut) => {
              const done = completedTutorialIds.includes(tut.id);
              return (
                <button
                  key={tut.id}
                  type="button"
                  onClick={() => onStartTutorial(tut)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-base border border-border-strong hover:border-accent text-[11px] text-text-primary cursor-pointer"
                >
                  <span>{tut.title}</span>
                  {done && <Badge tone="success">OK</Badge>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Recent saved projects */}
        <div className="flex flex-col gap-1.5">
          <div className="text-[11px] font-semibold text-text-secondary uppercase">
            Projetos Recentes
          </div>
          {savedProjects.length === 0 ? (
            <div className="text-[11.5px] text-text-muted px-2 py-2 rounded bg-surface-base border border-border-subtle">
              Nenhum projeto salvo ainda. Clique em Salvar no topo para guardar suas criações.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {savedProjects.slice(0, 4).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenExample(p)}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-surface-base border border-border-subtle hover:border-accent text-left text-xs text-text-primary cursor-pointer"
                >
                  <span className="truncate">{p.name}</span>
                  <span className="text-[10px] text-text-muted shrink-0 ml-2">
                    {p.components.length} peças
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}
