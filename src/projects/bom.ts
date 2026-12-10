import { COMPONENT_CATALOG, type PlacedComponent } from '../catalog/components';

export interface BomRow {
  type: PlacedComponent['type'];
  name: string;
  quantity: number;
  details: string;
  isBoard: boolean;
}

function summarizeProps(comp: PlacedComponent): string {
  const p = comp.props;
  if (!p) return '-';
  const parts: string[] = [];
  if (typeof p.resistanceOhm === 'number') parts.push(`${p.resistanceOhm} Ω`);
  if (p.color) parts.push(`Cor ${p.color}`);
  if (typeof p.batteryVoltage === 'number') parts.push(`${p.batteryVoltage} V`);
  if (p.chassisDrive) parts.push(p.chassisDrive.toUpperCase());
  if (p.firmwarePresetId) parts.push(`Preset: ${p.firmwarePresetId}`);
  return parts.length > 0 ? parts.join(', ') : '-';
}

export function buildBomRows(components: PlacedComponent[]): BomRow[] {
  const groups = new Map<string, BomRow>();
  for (const comp of components) {
    const def = COMPONENT_CATALOG[comp.type];
    const details = summarizeProps(comp);
    const key = `${comp.type}\x1f${details}`;
    const existing = groups.get(key);
    if (existing) {
      existing.quantity += 1;
    } else {
      groups.set(key, {
        type: comp.type,
        name: def.name,
        quantity: 1,
        details,
        isBoard: Boolean(def.isMcu),
      });
    }
  }
  return Array.from(groups.values()).sort((a, b) => {
    if (a.isBoard !== b.isBoard) return a.isBoard ? -1 : 1;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function bomToCsv(rows: BomRow[]): string {
  const header = ['Componente', 'Tipo', 'Quantidade', 'Placa', 'Detalhes'];
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push(
      [
        escapeCsvCell(r.name),
        escapeCsvCell(r.type),
        escapeCsvCell(r.quantity),
        escapeCsvCell(r.isBoard ? 'Sim' : 'Não'),
        escapeCsvCell(r.details),
      ].join(','),
    );
  }
  return lines.join('\n');
}
