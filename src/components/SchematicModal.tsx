import { useCallback, useMemo, useState } from 'react';
import type { PlacedComponent, WireConnection } from '../catalog/components';
import { useI18n } from '../i18n';
import { buildSchematic2D, renderSchematicSvg } from '../projects/schematic2d';
import { Button, Dialog } from '../ui';

export interface SchematicModalProps {
  open: boolean;
  onClose: () => void;
  components: PlacedComponent[];
  wires: WireConnection[];
  projectName: string;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.25;

function toFileSlug(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'circuit';
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SchematicModal({
  open,
  onClose,
  components,
  wires,
  projectName,
}: SchematicModalProps) {
  const { tr } = useI18n();
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [zoom, setZoom] = useState<number>(1);
  const [exportingPng, setExportingPng] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const diagram = useMemo(() => buildSchematic2D(components, wires), [components, wires]);

  const svgMarkup = useMemo(
    () =>
      renderSchematicSvg(diagram, {
        title: projectName || tr('Esquemático 2D', '2D Schematic'),
        theme,
      }),
    [diagram, projectName, theme, tr],
  );

  const slug = useMemo(() => toFileSlug(projectName), [projectName]);

  const handleExportSvg = useCallback(() => {
    setExportError(null);
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `${slug}-schematic.svg`);
  }, [svgMarkup, slug]);

  const handleExportPng = useCallback(() => {
    setExportError(null);
    setExportingPng(true);
    const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    const img = new Image();

    img.onload = () => {
      try {
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(diagram.width * scale));
        canvas.height = Math.max(1, Math.round(diagram.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas 2D context unavailable');
        }
        ctx.fillStyle = theme === 'dark' ? '#0f172a' : '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, diagram.width, diagram.height);

        canvas.toBlob((pngBlob) => {
          URL.revokeObjectURL(svgUrl);
          setExportingPng(false);
          if (!pngBlob) {
            setExportError(
              tr(
                'Não foi possível gerar o PNG neste navegador. Use Exportar SVG.',
                'Could not generate PNG in this browser. Please use Export SVG.',
              ),
            );
            return;
          }
          triggerDownload(pngBlob, `${slug}-schematic.png`);
        }, 'image/png');
      } catch {
        URL.revokeObjectURL(svgUrl);
        setExportingPng(false);
        setExportError(
          tr(
            'Falha ao exportar PNG. Tente exportar em SVG.',
            'Failed to export PNG. Try exporting as SVG.',
          ),
        );
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(svgUrl);
      setExportingPng(false);
      setExportError(
        tr(
          'Falha ao renderizar o SVG para PNG. Tente exportar em SVG.',
          'Failed to render SVG to PNG. Try exporting as SVG.',
        ),
      );
    };

    img.src = svgUrl;
  }, [svgMarkup, diagram.width, diagram.height, theme, slug, tr]);

  const scaledWidth = Math.round(diagram.width * zoom);
  const scaledHeight = Math.round(diagram.height * zoom);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={tr('Esquemático 2D Sincronizado', 'Synchronized 2D Schematic')}
      className="max-w-5xl w-[92vw] max-h-[90vh] flex flex-col"
    >
      <div className="flex flex-col gap-3 min-h-0 flex-1">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border-subtle">
          <div className="flex flex-wrap items-center gap-2">
            {/* Theme toggle */}
            <div
              role="group"
              aria-label={tr('Tema do esquemático', 'Schematic theme')}
              className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-surface-deep p-0.5"
            >
              <Button
                size="xs"
                variant={theme === 'light' ? 'primary' : 'ghost'}
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
              >
                {tr('Claro (Impressão)', 'Light (Print)')}
              </Button>
              <Button
                size="xs"
                variant={theme === 'dark' ? 'primary' : 'ghost'}
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
              >
                {tr('Escuro', 'Dark')}
              </Button>
            </div>

            {/* Zoom controls */}
            <div
              role="group"
              aria-label={tr('Controles de zoom', 'Zoom controls')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border-strong bg-surface-deep px-1 py-0.5"
            >
              <Button
                size="xs"
                onClick={() => setZoom((z) => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)))}
                disabled={zoom <= MIN_ZOOM}
                aria-label={tr('Diminuir zoom', 'Zoom out')}
                title={tr('Diminuir zoom', 'Zoom out')}
                className="min-w-[24px]"
              >
                -
              </Button>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setZoom(1)}
                aria-label={tr('Redefinir zoom para 100%', 'Reset zoom to 100%')}
                title={tr('Redefinir para 100%', 'Reset to 100%')}
                className="min-w-[52px] font-mono tabular-nums"
              >
                {Math.round(zoom * 100)}%
              </Button>
              <Button
                size="xs"
                onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))}
                disabled={zoom >= MAX_ZOOM}
                aria-label={tr('Aumentar zoom', 'Zoom in')}
                title={tr('Aumentar zoom', 'Zoom in')}
                className="min-w-[24px]"
              >
                +
              </Button>
            </div>

            <span className="text-[11px] text-text-secondary">
              {tr(
                `${diagram.nodes.length} nós · ${diagram.routes.length} malhas`,
                `${diagram.nodes.length} nodes · ${diagram.routes.length} nets`,
              )}
            </span>
          </div>

          {/* Export actions */}
          <div className="flex items-center gap-1.5">
            <Button variant="primary" onClick={handleExportSvg}>
              {tr('Exportar SVG', 'Export SVG')}
            </Button>
            <Button onClick={handleExportPng} disabled={exportingPng}>
              {exportingPng
                ? tr('Exportando...', 'Exporting...')
                : tr('Exportar PNG', 'Export PNG')}
            </Button>
          </div>
        </div>

        {exportError && (
          <div
            role="alert"
            className="rounded-md border border-danger bg-red-900/80 px-3 py-1.5 text-xs text-red-50"
          >
            {exportError}
          </div>
        )}

        {diagram.nodes.length === 0 ? (
          <div className="flex flex-1 min-h-[260px] items-center justify-center rounded-lg border border-dashed border-border-strong bg-surface-deep/50 p-6 text-center text-xs text-text-secondary">
            {tr(
              'A bancada está vazia. Adicione componentes e fios na Bancada 3D para visualizar o esquemático 2D automaticamente.',
              'The workbench is empty. Add components and wires on the 3D Workbench to view the 2D schematic automatically.',
            )}
          </div>
        ) : (
          <div
            className={
              theme === 'light'
                ? 'flex-1 min-h-[320px] max-h-[68vh] overflow-auto rounded-lg border border-border-strong bg-slate-100 p-4'
                : 'flex-1 min-h-[320px] max-h-[68vh] overflow-auto rounded-lg border border-border-strong bg-slate-950 p-4'
            }
          >
            <div
              role="img"
              aria-label={tr(
                `Esquemático 2D de ${projectName || 'projeto atual'} com ${diagram.nodes.length} componentes e ${diagram.routes.length} malhas elétricas`,
                `2D schematic of ${projectName || 'current project'} with ${diagram.nodes.length} components and ${diagram.routes.length} electrical nets`,
              )}
              className="mx-auto shadow-md rounded overflow-hidden"
              style={{ width: scaledWidth, height: scaledHeight }}
            >
              <div
                style={{
                  width: diagram.width,
                  height: diagram.height,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
                dangerouslySetInnerHTML={{ __html: svgMarkup }}
              />
            </div>
          </div>
        )}

        <p className="m-0 text-[11px] text-text-muted">
          {tr(
            'Visualização sincronizada em tempo real com a Bancada 3D (malhas da protoboard consolidadas automaticamente).',
            'Synchronized in real time with the 3D Workbench (breadboard rails and strips collapsed automatically).',
          )}
        </p>
      </div>
    </Dialog>
  );
}
