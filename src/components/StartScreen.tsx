import { type ChangeEvent, type FormEvent, useMemo, useRef, useState } from 'react';
import { type Locale, useI18n } from '../i18n';
import { getLocalizedProjectMeta, localizeTutorial } from '../i18n/content';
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

const editedAtFormatters: Record<Locale, Intl.DateTimeFormat> = {
  'pt-BR': new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
  en: new Intl.DateTimeFormat('en-US', { dateStyle: 'short', timeStyle: 'short' }),
};

function formatEditedAt(updatedAt: number, locale: Locale): string {
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) {
    return locale === 'en' ? 'No date' : 'Sem data';
  }
  return editedAtFormatters[locale].format(new Date(updatedAt));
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
  const { locale, isEn, toggleLocale, tr } = useI18n();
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
        a.project.name.localeCompare(b.project.name, locale, { sensitivity: 'base' }),
      );
    }
    return [...matched].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [savedEntries, normalizedQuery, sortOrder, locale]);

  const exampleItems = useMemo(() => {
    const combined = [
      ...starterProjects.map((project) => ({
        project,
        meta: getLocalizedProjectMeta(project, locale),
        isAdvanced: false,
      })),
      ...advancedProjects.map((project) => ({
        project,
        meta: getLocalizedProjectMeta(project, locale),
        isAdvanced: true,
      })),
    ];
    const matched = normalizedQuery
      ? combined.filter(
          ({ project, meta }) =>
            normalizeSearch(meta.name).includes(normalizedQuery) ||
            normalizeSearch(project.name).includes(normalizedQuery),
        )
      : combined;
    if (sortOrder === 'name') {
      return [...matched].sort((a, b) =>
        a.meta.name.localeCompare(b.meta.name, locale, { sensitivity: 'base' }),
      );
    }
    return matched;
  }, [starterProjects, advancedProjects, normalizedQuery, sortOrder, locale]);

  const filteredTutorials = useMemo(() => {
    const localizedList = TUTORIALS.map((tut) => localizeTutorial(tut, locale));
    const matched = normalizedQuery
      ? localizedList.filter(
          (tut) =>
            normalizeSearch(tut.title).includes(normalizedQuery) ||
            normalizeSearch(tut.description).includes(normalizedQuery),
        )
      : localizedList;
    if (sortOrder === 'name') {
      return [...matched].sort((a, b) =>
        a.title.localeCompare(b.title, locale, { sensitivity: 'base' }),
      );
    }
    return matched;
  }, [normalizedQuery, sortOrder, locale]);

  const placeholderById = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of savedEntries) {
      if (!entry.thumbnail) {
        map.set(entry.project.id, createProjectPlaceholderThumbnail(entry.project, locale));
      }
    }
    for (const p of starterProjects) {
      map.set(p.id, createProjectPlaceholderThumbnail(p, locale));
    }
    for (const p of advancedProjects) {
      map.set(p.id, createProjectPlaceholderThumbnail(p, locale));
    }
    return map;
  }, [savedEntries, starterProjects, advancedProjects, locale]);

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
          <h1 className="m-0 text-sm sm:text-base font-semibold text-text-primary">
            {tr('Meus projetos', 'My projects')}
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {hasActiveBench && (
            <Button
              variant="primary"
              onClick={onReturnToBench}
              title={tr(
                `Voltar para a bancada atual: ${activeProjectName}`,
                `Return to current workbench: ${activeProjectName}`,
              )}
            >
              {tr('Voltar à bancada', 'Return to workbench')}
            </Button>
          )}
          <Button
            onClick={onExportAllBackup}
            disabled={savedEntries.length === 0}
            title={
              savedEntries.length === 0
                ? tr(
                    'Salve ao menos um projeto para exportar o backup completo',
                    'Save at least one project to export a full backup',
                  )
                : tr(
                    'Exportar todos os projetos e miniaturas em um único arquivo .json',
                    'Export all projects and thumbnails as a single .json file',
                  )
            }
          >
            {tr('Exportar todos', 'Export all')}
          </Button>
          <Button
            onClick={() => backupInputRef.current?.click()}
            title={tr(
              'Restaurar projetos e miniaturas de um arquivo de backup .json',
              'Restore projects and thumbnails from a .json backup file',
            )}
          >
            {tr('Importar backup', 'Import backup')}
          </Button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            aria-label={tr('Selecionar arquivo de backup', 'Select backup file')}
            onChange={handleBackupFileChange}
            tabIndex={-1}
            className="sr-only"
          />
          <Button
            onClick={onOpenInspector}
            aria-label={tr(
              'Abrir modo de inspeção 3D de modelos e pinos',
              'Open 3D model and pin inspection mode',
            )}
            title={tr('Inspeção 3D de modelos e pinos (?inspect=1)', '3D model & pin inspector (?inspect=1)')}
          >
            {tr('Inspeção 3D', '3D Inspector')}
          </Button>
          <Button
            onClick={toggleLocale}
            aria-label={tr('Switch language to English', 'Mudar idioma para Português')}
            title={tr('Switch to English (EN)', 'Mudar para Português (PT-BR)')}
          >
            {isEn ? 'PT' : 'EN'}
          </Button>
          <Button
            onClick={onToggleTheme}
            aria-label={tr('Alternar tema claro ou escuro', 'Toggle light or dark theme')}
            title={tr('Alternar tema (Claro / Escuro)', 'Toggle theme (Light / Dark)')}
          >
            {theme === 'dark' ? tr('Claro', 'Light') : tr('Escuro', 'Dark')}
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
                ? tr(
                    `Seu último backup foi há ${daysSinceTimestamp(lastBackupExportAt)} dias. Faça backup para evitar perder projetos salvos localmente.`,
                    `Your last backup was ${daysSinceTimestamp(lastBackupExportAt)} days ago. Back up your projects to avoid losing local data.`,
                  )
                : tr(
                    'Seus projetos ficam salvos apenas neste navegador há mais de 30 dias. Faça backup em arquivo .json.',
                    'Your projects are stored only in this browser for over 30 days. Export a .json backup.',
                  )}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="xs" variant="primary" onClick={onExportAllBackup}>
              {tr('Exportar todos', 'Export all')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setReminderDismissed(true)}
              aria-label={tr('Dispensar lembrete de backup', 'Dismiss backup reminder')}
            >
              {tr('Agora não', 'Not now')}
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
                  aria-label={tr('Buscar projetos por nome', 'Search projects by name')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr('Buscar por nome...', 'Search by name...')}
                  className="w-full rounded-md border border-border-strong bg-surface-base px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted"
                />
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="home-sort-select" className="text-xs text-text-secondary whitespace-nowrap">
                  {tr('Ordenar por', 'Sort by')}
                </label>
                <select
                  id="home-sort-select"
                  aria-label={tr('Ordenar projetos', 'Sort projects')}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as ProjectSortOrder)}
                  className="rounded-md border border-border-strong bg-surface-base px-2.5 py-1.5 text-xs text-text-primary"
                >
                  <option value="recent">{tr('Editado recentemente', 'Recently edited')}</option>
                  <option value="name">{tr('Nome (A–Z)', 'Name (A–Z)')}</option>
                </select>
              </div>
            </div>

            <Button variant="primary" size="md" onClick={onNewProject}>
              {tr('+ Novo projeto', '+ New project')}
            </Button>
          </div>

          {/* Section 1: My Projects */}
          <section aria-labelledby="heading-my-projects" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="heading-my-projects" className="m-0 text-sm font-bold text-text-primary flex items-center gap-2">
                <span>{tr('Meus projetos', 'My projects')}</span>
                <Badge tone="neutral">{filteredSaved.length}</Badge>
              </h2>
            </div>

            {savedEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-strong bg-surface-panel/70 p-6 text-center flex flex-col items-center gap-3">
                <p className="m-0 text-xs text-text-secondary max-w-md">
                  {tr(
                    'Você ainda não salvou nenhum projeto neste navegador. Crie um novo circuito do zero, abra um exemplo ou importe um backup.',
                    'You have not saved any projects in this browser yet. Create a new circuit from scratch, open an example, or import a backup.',
                  )}
                </p>
                <div className="flex items-center gap-2 flex-wrap justify-center">
                  <Button variant="primary" onClick={onNewProject}>
                    {tr('Criar primeiro projeto', 'Create first project')}
                  </Button>
                  <Button onClick={() => backupInputRef.current?.click()}>
                    {tr('Importar backup', 'Import backup')}
                  </Button>
                </div>
              </div>
            ) : filteredSaved.length === 0 ? (
              <div className="rounded-xl border border-border-subtle bg-surface-panel p-5 flex items-center justify-between gap-3 flex-wrap">
                <p className="m-0 text-xs text-text-secondary">
                  {tr(
                    `Nenhum projeto salvo encontrado para “${searchQuery.trim()}”.`,
                    `No saved projects found for “${searchQuery.trim()}”.`,
                  )}
                </p>
                <Button size="sm" onClick={() => setSearchQuery('')}>
                  {tr('Limpar busca', 'Clear search')}
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredSaved.map((entry) => {
                  const p = entry.project;
                  const board = getPrimaryBoardInfo(p, locale);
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
                        aria-label={tr(`Abrir projeto ${p.name}`, `Open project ${p.name}`)}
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
                              {isEn
                                ? `${p.components.length} ${p.components.length === 1 ? 'part' : 'parts'}`
                                : `${p.components.length} ${p.components.length === 1 ? 'peça' : 'peças'}`}
                            </span>
                          </div>
                          <div className="text-[11px] text-text-muted">
                            {tr('Editado em', 'Edited')} {formatEditedAt(entry.updatedAt, locale)}
                          </div>
                        </div>
                      </button>

                      <div className="mt-auto px-3 py-2 border-t border-border-subtle/80 flex flex-wrap items-center gap-1.5 bg-surface-base/40">
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() => onOpenProject(p)}
                          aria-label={tr(`Abrir ${p.name}`, `Open ${p.name}`)}
                        >
                          {tr('Abrir', 'Open')}
                        </Button>
                        <Button
                          size="xs"
                          onClick={() => openRename(p)}
                          aria-label={tr(`Renomear ${p.name}`, `Rename ${p.name}`)}
                        >
                          {tr('Renomear', 'Rename')}
                        </Button>
                        <Button
                          size="xs"
                          onClick={() => void onDuplicateSavedProject(p.id)}
                          aria-label={tr(`Duplicar ${p.name}`, `Duplicate ${p.name}`)}
                        >
                          {tr('Duplicar', 'Duplicate')}
                        </Button>
                        <Button
                          size="xs"
                          onClick={() => onExportProject(p)}
                          aria-label={tr(`Exportar ${p.name}`, `Export ${p.name}`)}
                        >
                          {tr('Exportar', 'Export')}
                        </Button>
                        <Button
                          size="xs"
                          variant="danger"
                          onClick={() => setDeleteTarget(p)}
                          aria-label={tr(`Excluir ${p.name}`, `Delete ${p.name}`)}
                        >
                          {tr('Excluir', 'Delete')}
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
              <span>{tr('Exemplos', 'Examples')}</span>
              <Badge tone="neutral">{exampleItems.length}</Badge>
            </h2>

            {exampleItems.length === 0 ? (
              <div className="rounded-xl border border-border-subtle bg-surface-panel p-5 flex items-center justify-between gap-3 flex-wrap">
                <p className="m-0 text-xs text-text-secondary">
                  {tr(
                    `Nenhum exemplo encontrado para “${searchQuery.trim()}”.`,
                    `No examples found for “${searchQuery.trim()}”.`,
                  )}
                </p>
                <Button size="sm" onClick={() => setSearchQuery('')}>
                  {tr('Limpar busca', 'Clear search')}
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {exampleItems.map(({ project: p, meta, isAdvanced }) => {
                  const board = getPrimaryBoardInfo(p, locale);
                  const thumbSrc = placeholderById.get(p.id) ?? '';
                  const tierLabel = isAdvanced ? tr('Avançado', 'Advanced') : tr('Inicial', 'Starter');
                  return (
                    <article
                      key={p.id}
                      aria-label={meta.name}
                      className="rounded-xl bg-surface-panel border border-border-subtle hover:border-accent/70 transition-colors overflow-hidden flex flex-col shadow-sm"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProject(p)}
                        aria-label={tr(`Abrir exemplo ${meta.name}`, `Open example ${meta.name}`)}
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
                            title={meta.name}
                          >
                            {meta.name}
                          </h3>
                          <p className="m-0 text-[11.5px] text-text-muted line-clamp-2 leading-snug">
                            {meta.description}
                          </p>
                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            <Badge tone="info">{board.label}</Badge>
                            <Badge tone={isAdvanced ? 'warning' : 'neutral'}>{tierLabel}</Badge>
                          </div>
                        </div>
                      </button>

                      <div className="mt-auto px-3 py-2 border-t border-border-subtle/80 flex items-center justify-between gap-2 bg-surface-base/40">
                        <span className="text-[11px] text-text-muted">
                          {p.components.length} {tr('peças', 'parts')}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="xs"
                            variant="primary"
                            onClick={() => onOpenProject(p)}
                            aria-label={tr(`Abrir ${meta.name}`, `Open ${meta.name}`)}
                          >
                            {tr('Abrir', 'Open')}
                          </Button>
                          <Button
                            size="xs"
                            onClick={() => onExportProject(p)}
                            aria-label={tr(`Exportar exemplo ${meta.name}`, `Export example ${meta.name}`)}
                          >
                            {tr('Exportar', 'Export')}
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
              <span>{tr('Tutoriais', 'Tutorials')}</span>
              <Badge tone="success">
                {completedTutorialIds.length}/{TUTORIALS.length} {tr('concluídos', 'completed')}
              </Badge>
            </h2>

            {filteredTutorials.length === 0 ? (
              <div className="rounded-xl border border-border-subtle bg-surface-panel p-5 flex items-center justify-between gap-3 flex-wrap">
                <p className="m-0 text-xs text-text-secondary">
                  {tr(
                    `Nenhum tutorial encontrado para “${searchQuery.trim()}”.`,
                    `No tutorials found for “${searchQuery.trim()}”.`,
                  )}
                </p>
                <Button size="sm" onClick={() => setSearchQuery('')}>
                  {tr('Limpar busca', 'Clear search')}
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredTutorials.map((tut) => {
                  const done = completedTutorialIds.includes(tut.id);
                  const savedStep = tutorialStepById[tut.id] ?? 0;
                  const started = !done && savedStep > 0;
                  const ctaLabel = done
                    ? tr('Refazer tutorial', 'Restart tutorial')
                    : started
                      ? tr('Continuar tutorial', 'Continue tutorial')
                      : tr('Iniciar tutorial', 'Start tutorial');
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
                            <Badge tone="success">{tr('Concluído', 'Completed')}</Badge>
                          ) : (
                            <Badge tone="neutral">
                              {tut.difficulty === 'iniciante'
                                ? tr('Iniciante', 'Beginner')
                                : tr('Intermediário', 'Intermediate')}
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
                            ? `${tut.steps.length}/${tut.steps.length} ${tr('passos', 'steps')}`
                            : started
                              ? tr(
                                  `Passo ${Math.min(savedStep + 1, tut.steps.length)} de ${tut.steps.length}`,
                                  `Step ${Math.min(savedStep + 1, tut.steps.length)} of ${tut.steps.length}`,
                                )
                              : `${tut.steps.length} ${tr('passos', 'steps')}`}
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

      {/* Discreet Author Credits Footer */}
      <footer className="shrink-0 bg-surface-deep border-t border-border-subtle px-4 sm:px-6 py-1.5 text-[11px] text-text-muted flex items-center justify-end gap-2.5 flex-wrap">
        <span>
          {tr('Feito por', 'Built by')}{' '}
          <strong className="font-medium text-text-secondary">Christopher Dondici</strong>
        </span>
        <span aria-hidden="true" className="text-border-strong">·</span>
        <a
          href="https://github.com/ChristopherDond"
          target="_blank"
          rel="noopener noreferrer"
          className="text-text-secondary hover:text-accent underline underline-offset-2"
        >
          GitHub
        </a>
        <a
          href="https://www.linkedin.com/in/christopherdondici/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-text-secondary hover:text-accent underline underline-offset-2"
        >
          LinkedIn
        </a>
      </footer>

      {/* Rename Project Dialog */}
      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title={tr('Renomear projeto', 'Rename project')}
      >
        {renameTarget && (
          <form onSubmit={submitRename} className="flex flex-col gap-3 text-xs">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="rename-project-input" className="font-medium text-text-secondary">
                {tr('Novo nome', 'New name')}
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
              <Button onClick={() => setRenameTarget(null)}>{tr('Cancelar', 'Cancel')}</Button>
              <Button type="submit" variant="primary" disabled={!renameValue.trim()}>
                {tr('Salvar nome', 'Save name')}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Delete Project Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={tr('Excluir projeto?', 'Delete project?')}
      >
        {deleteTarget && (
          <div className="flex flex-col gap-3 text-xs">
            <p className="m-0 text-text-secondary">
              {isEn ? (
                <>
                  Are you sure you want to delete <strong>{deleteTarget.name}</strong>? The project and its thumbnail will be removed from this browser.
                </>
              ) : (
                <>
                  Tem certeza que deseja excluir <strong>{deleteTarget.name}</strong>? O projeto e sua miniatura serão removidos deste navegador.
                </>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setDeleteTarget(null)}>{tr('Cancelar', 'Cancel')}</Button>
              <Button variant="danger" onClick={() => void confirmDelete()}>
                {tr('Confirmar exclusão', 'Confirm delete')}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
