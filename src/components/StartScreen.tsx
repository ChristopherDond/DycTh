import { type ChangeEvent, type FormEvent, useMemo, useRef, useState } from 'react';
import { daysSinceTimestamp, shouldShowBackupReminder } from '../projects/backup';
import type { SavedProjectEntry } from '../projects/projectRepository';
import type { SimProject } from '../projects/projectStore';
import { createProjectPlaceholderThumbnail, getPrimaryBoardInfo } from '../projects/thumbnail';
import { TUTORIALS } from '../tutorials/tutorials';
import type { TutorialDefinition } from '../tutorials/types';
import { Badge, Button, Dialog } from '../ui';

export type ProjectSortOrder = 'recent' | 'name';

interface StartScreenProps {
  savedEntries: SavedProjectEntry[];
  starterProjects: SimProject[];
  advancedProjects: SimProject[];
  completedTutorialIds: string[];
  tutorialStepById: Record<string, number>;
  hasActiveBench: boolean;
  activeProjectName: string;
  lastBackupExportAt: number | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenInspector: () => void;
  onReturnToBench: () => void;
  onNewProject: () => void;
  onOpenProject: (project: SimProject) => void;
  onRenameSavedProject: (id: string, nextName: string) => Promise<boolean>;
  onDuplicateSavedProject: (id: string) => Promise<SimProject | null>;
  onDeleteSavedProject: (id: string) => Promise<void>;
  onExportProject: (project: SimProject) => void;
  onExportAllBackup: () => void;
  onImportBackupFile: (file: File) => Promise<void>;
  onStartTutorial: (tutorial: TutorialDefinition) => void;
}

const editedAtFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

function formatEditedAt(updatedAt: number): string {
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) return 'Sem data';
  return editedAtFormatter.format(new Date(updatedAt));
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function StartScreen({
  savedEntries,
  starterProjects,
  advancedProjects,
  completedTutorialIds,
  tutorialStepById,
  hasActiveBench,
  activeProjectName,
  lastBackupExportAt,
  theme,
  onToggleTheme,
  onOpenInspector,
  onReturnToBench,
  onNewProject,
  onOpenProject,
  onRenameSavedProject,
  onDuplicateSavedProject,
  onDeleteSavedProject,
  onExportProject,
  onExportAllBackup,
  onImportBackupFile,
  onStartTutorial,
}: StartScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<ProjectSortOrder>('recent');
  const [reminderDismissed, setReminderDismissed] = useState(false);
  const [renameTarget, setRenameTarget] = useState<SimProject | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SimProject | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedQuery = useMemo(() => normalizeSearch(searchQuery), [searchQuery]);

  const oldestSavedAt = useMemo(() => {
    let oldest: number | null = null;
    for (const entry of savedEntries) {
      if (entry.updatedAt > 0 && (oldest === null || entry.updatedAt < oldest)) {
        oldest = entry.updatedAt;
      }
    }
    return oldest;
  }, [savedEntries]);

  const showBackupReminder =
    !reminderDismissed &&
    shouldShowBackupReminder(savedEntries.length, lastBackupExportAt, Date.now(), oldestSavedAt);

  const filteredSaved = useMemo(() => {
    const matched = normalizedQuery
      ? savedEntries.filter((e) => normalizeSearch(e.project.name).includes(normalizedQuery))
      : savedEntries;
    if (sortOrder === 'name') {
      return [...matched].sort((a, b) =>
        a.project.name.localeCompare(b.project.name, 'pt-BR', { sensitivity: 'base' }),
      );
    }
    return [...matched].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [savedEntries, normalizedQuery, sortOrder]);

  const exampleItems = useMemo(() => {
    const combined = [
      ...starterProjects.map((project) => ({ project, tier: 'Inicial' as const })),
      ...advancedProjects.map((project) => ({ project, tier: 'Avançado' as const })),
    ];
    const matched = normalizedQuery
      ? combined.filter(({ project }) => normalizeSearch(project.name).includes(normalizedQuery))
      : combined;
    if (sortOrder === 'name') {
      return [...matched].sort((a, b) =>
        a.project.name.localeCompare(b.project.name, 'pt-BR', { sensitivity: 'base' }),
      );
    }
    return matched;
  }, [starterProjects, advancedProjects, normalizedQuery, sortOrder]);

  const filteredTutorials = useMemo(() => {
    const matched = normalizedQuery
      ? TUTORIALS.filter(
          (tut) =>
            normalizeSearch(tut.title).includes(normalizedQuery) ||
            normalizeSearch(tut.description).includes(normalizedQuery),
        )
      : [...TUTORIALS];
    if (sortOrder === 'name') {
      return [...matched].sort((a, b) =>
        a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' }),
      );
    }
    return matched;
  }, [normalizedQuery, sortOrder]);

  const placeholderById = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of savedEntries) {
      if (!entry.thumbnail) {
        map.set(entry.project.id, createProjectPlaceholderThumbnail(entry.project));
      }
    }
    for (const p of starterProjects) {
      map.set(p.id, createProjectPlaceholderThumbnail(p));
    }
    for (const p of advancedProjects) {
      map.set(p.id, createProjectPlaceholderThumbnail(p));
    }
    return map;
  }, [savedEntries, starterProjects, advancedProjects]);

  const handleBackupFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onImportBackupFile(file);
  };

  const openRename = (project: SimProject) => {
    setRenameTarget(project);
    setRenameValue(project.name);
  };

  const submitRename = async (e: FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const ok = await onRenameSavedProject(renameTarget.id, renameValue);
    if (ok) setRenameTarget(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setDeleteTarget(null);
    await onDeleteSavedProject(targetId);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-surface-base text-text-primary">
      {/* Home Header */}
      <header className="min-h-14 bg-surface-deep border-b border-border-subtle px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <span className="text-base font-bold text-accent tracking-tight">DycTh 3D</span>
          <span aria-hidden="true" className="text-border-strong">/</span>
          <h1 className="m-0 text-sm sm:text-base font-semibold text-text-primary">Meus projetos</h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {hasActiveBench && (
            <Button
              variant="primary"
              onClick={onReturnToBench}
              title={`Voltar para a bancada atual: ${activeProjectName}`}
            >
              Voltar à bancada
            </Button>
          )}
          <Button
            onClick={onExportAllBackup}
            disabled={savedEntries.length === 0}
            title={
              savedEntries.length === 0
                ? 'Salve ao menos um projeto para exportar o backup completo'
                : 'Exportar todos os projetos e miniaturas em um único arquivo .json'
            }
          >
            Exportar todos
          </Button>
          <Button
            onClick={() => backupInputRef.current?.click()}
            title="Restaurar projetos e miniaturas de um arquivo de backup .json"
          >
            Importar backup
          </Button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            aria-label="Selecionar arquivo de backup"
            onChange={handleBackupFileChange}
            tabIndex={-1}
            className="sr-only"
          />
          <Button
            onClick={onOpenInspector}
            aria-label="Abrir modo de inspeção 3D de modelos e pinos"
            title="Inspeção 3D de modelos e pinos (?inspect=1)"
          >
            Inspeção 3D
          </Button>
          <Button
            onClick={onToggleTheme}
            aria-label="Alternar tema claro ou escuro"
            title="Alternar tema (Claro / Escuro)"
          >
            {theme === 'dark' ? 'Claro' : 'Escuro'}
          </Button>
        </div>
      </header>

      {/* Discreet 30-day backup reminder */}
      {showBackupReminder && (
        <div
          role="status"
          aria-live="polite"
          className="bg-surface-elevated border-b border-warning/60 px-4 sm:px-6 py-2 text-xs text-text-primary flex items-center justify-between gap-3 flex-wrap"
        >
          <div className="flex items-center gap-2">
            <Badge tone="warning">Backup</Badge>
            <span>
              {lastBackupExportAt !== null
                ? `Seu último backup foi há ${daysSinceTimestamp(lastBackupExportAt)} dias. Faça backup para evitar perder projetos salvos localmente.`
                : 'Seus projetos ficam salvos apenas neste navegador há mais de 30 dias. Faça backup em arquivo .json.'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="xs" variant="primary" onClick={onExportAllBackup}>
              Exportar todos
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setReminderDismissed(true)}
              aria-label="Dispensar lembrete de backup"
            >
              Agora não
            </Button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="mx-auto max-w-7xl flex flex-col gap-8">
          {/* Search, Sort & New Project Toolbar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-xl bg-surface-panel border border-border-subtle p-3">
            <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1 max-w-md">
                <input
                  type="search"
                  aria-label="Buscar projetos por nome"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nome..."
                  className="w-full rounded-md border border-border-strong bg-surface-base px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted"
                />
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="home-sort-select" className="text-xs text-text-secondary whitespace-nowrap">
                  Ordenar por
                </label>
                <select
                  id="home-sort-select"
                  aria-label="Ordenar projetos"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as ProjectSortOrder)}
                  className="rounded-md border border-border-strong bg-surface-base px-2.5 py-1.5 text-xs text-text-primary"
                >
                  <option value="recent">Editado recentemente</option>
                  <option value="name">Nome (A–Z)</option>
                </select>
              </div>
            </div>

            <Button variant="primary" size="md" onClick={onNewProject}>
              + Novo projeto
            </Button>
          </div>

          {/* Section 1: My Projects */}
          <section aria-labelledby="heading-my-projects" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="heading-my-projects" className="m-0 text-sm font-bold text-text-primary flex items-center gap-2">
                <span>Meus projetos</span>
                <Badge tone="neutral">{filteredSaved.length}</Badge>
              </h2>
            </div>

            {savedEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-strong bg-surface-panel/70 p-6 text-center flex flex-col items-center gap-3">
                <p className="m-0 text-xs text-text-secondary max-w-md">
                  Você ainda não salvou nenhum projeto neste navegador. Crie um novo circuito do zero, abra um exemplo ou importe um backup.
                </p>
                <div className="flex items-center gap-2 flex-wrap justify-center">
                  <Button variant="primary" onClick={onNewProject}>
                    Criar primeiro projeto
                  </Button>
                  <Button onClick={() => backupInputRef.current?.click()}>Importar backup</Button>
                </div>
              </div>
            ) : filteredSaved.length === 0 ? (
              <div className="rounded-xl border border-border-subtle bg-surface-panel p-5 flex items-center justify-between gap-3 flex-wrap">
                <p className="m-0 text-xs text-text-secondary">
                  Nenhum projeto salvo encontrado para &ldquo;{searchQuery.trim()}&rdquo;.
                </p>
                <Button size="sm" onClick={() => setSearchQuery('')}>
                  Limpar busca
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredSaved.map((entry) => {
                  const p = entry.project;
                  const board = getPrimaryBoardInfo(p);
                  const thumbSrc = entry.thumbnail ?? placeholderById.get(p.id) ?? '';
                  return (
                    <article
                      key={p.id}
                      aria-label={p.name}
                      className="rounded-xl bg-surface-panel border border-border-subtle hover:border-accent/70 transition-colors overflow-hidden flex flex-col shadow-sm"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProject(p)}
                        aria-label={`Abrir projeto ${p.name}`}
                        className="group text-left flex flex-col bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                      >
                        <div className="aspect-[16/10] w-full bg-surface-canvas overflow-hidden border-b border-border-subtle">
                          <img
                            src={thumbSrc}
                            alt=""
                            width={320}
                            height={200}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                          />
                        </div>
                        <div className="p-3 flex flex-col gap-1.5">
                          <h3
                            className="m-0 text-sm font-semibold text-text-primary truncate"
                            title={p.name}
                          >
                            {p.name}
                          </h3>
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <Badge tone="info">{board.label}</Badge>
                            <span className="text-[11px] text-text-muted">
                              {p.components.length} {p.components.length === 1 ? 'peça' : 'peças'}
                            </span>
                          </div>
                          <div className="text-[11px] text-text-muted">
                            Editado em {formatEditedAt(entry.updatedAt)}
                          </div>
                        </div>
                      </button>

                      <div className="mt-auto px-3 py-2 border-t border-border-subtle/80 flex flex-wrap items-center gap-1.5 bg-surface-base/40">
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() => onOpenProject(p)}
                          aria-label={`Abrir ${p.name}`}
                        >
                          Abrir
                        </Button>
                        <Button
                          size="xs"
                          onClick={() => openRename(p)}
                          aria-label={`Renomear ${p.name}`}
                        >
                          Renomear
                        </Button>
                        <Button
                          size="xs"
                          onClick={() => void onDuplicateSavedProject(p.id)}
                          aria-label={`Duplicar ${p.name}`}
                        >
                          Duplicar
                        </Button>
                        <Button
                          size="xs"
                          onClick={() => onExportProject(p)}
                          aria-label={`Exportar ${p.name}`}
                        >
                          Exportar
                        </Button>
                        <Button
                          size="xs"
                          variant="danger"
                          onClick={() => setDeleteTarget(p)}
                          aria-label={`Excluir ${p.name}`}
                        >
                          Excluir
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section 2: Examples (STARTER + ADVANCED) */}
          <section aria-labelledby="heading-examples" className="flex flex-col gap-3">
            <h2 id="heading-examples" className="m-0 text-sm font-bold text-text-primary flex items-center gap-2">
              <span>Exemplos</span>
              <Badge tone="neutral">{exampleItems.length}</Badge>
            </h2>

            {exampleItems.length === 0 ? (
              <div className="rounded-xl border border-border-subtle bg-surface-panel p-5 flex items-center justify-between gap-3 flex-wrap">
                <p className="m-0 text-xs text-text-secondary">
                  Nenhum exemplo encontrado para &ldquo;{searchQuery.trim()}&rdquo;.
                </p>
                <Button size="sm" onClick={() => setSearchQuery('')}>
                  Limpar busca
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {exampleItems.map(({ project: p, tier }) => {
                  const board = getPrimaryBoardInfo(p);
                  const thumbSrc = placeholderById.get(p.id) ?? '';
                  return (
                    <article
                      key={p.id}
                      aria-label={p.name}
                      className="rounded-xl bg-surface-panel border border-border-subtle hover:border-accent/70 transition-colors overflow-hidden flex flex-col shadow-sm"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProject(p)}
                        aria-label={`Abrir exemplo ${p.name}`}
                        className="group text-left flex flex-col bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                      >
                        <div className="aspect-[16/10] w-full bg-surface-canvas overflow-hidden border-b border-border-subtle">
                          <img
                            src={thumbSrc}
                            alt=""
                            width={320}
                            height={200}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                          />
                        </div>
                        <div className="p-3 flex flex-col gap-1.5">
                          <h3
                            className="m-0 text-sm font-semibold text-text-primary truncate"
                            title={p.name}
                          >
                            {p.name}
                          </h3>
                          <p className="m-0 text-[11.5px] text-text-muted line-clamp-2 leading-snug">
                            {p.description}
                          </p>
                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            <Badge tone="info">{board.label}</Badge>
                            <Badge tone={tier === 'Avançado' ? 'warning' : 'neutral'}>{tier}</Badge>
                          </div>
                        </div>
                      </button>

                      <div className="mt-auto px-3 py-2 border-t border-border-subtle/80 flex items-center justify-between gap-2 bg-surface-base/40">
                        <span className="text-[11px] text-text-muted">
                          {p.components.length} peças
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="xs"
                            variant="primary"
                            onClick={() => onOpenProject(p)}
                            aria-label={`Abrir ${p.name}`}
                          >
                            Abrir
                          </Button>
                          <Button
                            size="xs"
                            onClick={() => onExportProject(p)}
                            aria-label={`Exportar exemplo ${p.name}`}
                          >
                            Exportar
                          </Button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section 3: Guided Tutorials (Phase 7 engine) */}
          <section aria-labelledby="heading-tutorials" className="flex flex-col gap-3 pb-4">
            <h2 id="heading-tutorials" className="m-0 text-sm font-bold text-text-primary flex items-center gap-2">
              <span>Tutoriais</span>
              <Badge tone="success">
                {completedTutorialIds.length}/{TUTORIALS.length} concluídos
              </Badge>
            </h2>

            {filteredTutorials.length === 0 ? (
              <div className="rounded-xl border border-border-subtle bg-surface-panel p-5 flex items-center justify-between gap-3 flex-wrap">
                <p className="m-0 text-xs text-text-secondary">
                  Nenhum tutorial encontrado para &ldquo;{searchQuery.trim()}&rdquo;.
                </p>
                <Button size="sm" onClick={() => setSearchQuery('')}>
                  Limpar busca
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredTutorials.map((tut) => {
                  const done = completedTutorialIds.includes(tut.id);
                  const savedStep = tutorialStepById[tut.id] ?? 0;
                  const started = !done && savedStep > 0;
                  const ctaLabel = done
                    ? 'Refazer tutorial'
                    : started
                      ? 'Continuar tutorial'
                      : 'Iniciar tutorial';
                  return (
                    <article
                      key={tut.id}
                      aria-label={tut.title}
                      className="rounded-xl bg-surface-panel border border-border-subtle p-4 flex flex-col justify-between gap-3 shadow-sm"
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="m-0 text-sm font-semibold text-text-primary">
                            {tut.title}
                          </h3>
                          {done ? (
                            <Badge tone="success">Concluído</Badge>
                          ) : (
                            <Badge tone="neutral">
                              {tut.difficulty === 'iniciante' ? 'Iniciante' : 'Intermediário'}
                            </Badge>
                          )}
                        </div>
                        <p className="m-0 text-xs text-text-secondary leading-relaxed">
                          {tut.description}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle/80">
                        <span className="text-[11px] text-text-muted">
                          {done
                            ? `${tut.steps.length}/${tut.steps.length} passos`
                            : started
                              ? `Passo ${Math.min(savedStep + 1, tut.steps.length)} de ${tut.steps.length}`
                              : `${tut.steps.length} passos`}
                        </span>
                        <Button
                          size="sm"
                          variant={done ? 'default' : 'success'}
                          onClick={() => onStartTutorial(tut)}
                          aria-label={`${ctaLabel}: ${tut.title}`}
                        >
                          {ctaLabel}
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Rename Project Dialog */}
      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Renomear projeto"
      >
        {renameTarget && (
          <form onSubmit={submitRename} className="flex flex-col gap-3 text-xs">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="rename-project-input" className="font-medium text-text-secondary">
                Novo nome
              </label>
              <input
                id="rename-project-input"
                type="text"
                autoFocus
                maxLength={120}
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="rounded-md border border-border-strong bg-surface-deep px-2.5 py-1.5 text-xs text-text-primary"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setRenameTarget(null)}>Cancelar</Button>
              <Button type="submit" variant="primary" disabled={!renameValue.trim()}>
                Salvar nome
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Delete Project Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Excluir projeto?"
      >
        {deleteTarget && (
          <div className="flex flex-col gap-3 text-xs">
            <p className="m-0 text-text-secondary">
              Tem certeza que deseja excluir <strong>{deleteTarget.name}</strong>? O projeto e sua miniatura serão removidos deste navegador.
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setDeleteTarget(null)}>Cancelar</Button>
              <Button variant="danger" onClick={() => void confirmDelete()}>
                Confirmar exclusão
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
