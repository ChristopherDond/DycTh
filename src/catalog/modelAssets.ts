import { COMPONENT_CATALOG, type ComponentDefinition, type ComponentType } from './components';

export const MODEL_URL_PREFIX = '/models/';
export const MAX_RECOMMENDED_GLB_BYTES = 300 * 1024;

export interface CatalogModelMapping {
  type: ComponentType;
  name: string;
  expectedModelUrl: string;
  configuredModelUrl: string | undefined;
  modelScale: number;
  modelOffset: [number, number, number];
}

/**
 * Returns the canonical public path expected for a component's .glb asset.
 */
export function getDefaultModelUrl(type: ComponentType): string {
  return `${MODEL_URL_PREFIX}${type}.glb`;
}

/**
 * Strips origin, leading dot-slash, query string, and hash from a model URL
 * so relative, absolute, and versioned URLs resolve consistently.
 */
export function normalizeModelUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  let pathOnly = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathOnly = new URL(trimmed).pathname;
    } catch {
      pathOnly = trimmed;
    }
  }
  pathOnly = pathOnly.split(/[?#]/)[0] ?? '';
  if (pathOnly.startsWith('./')) {
    pathOnly = pathOnly.slice(1);
  }
  if (!pathOnly.startsWith('/')) {
    pathOnly = `/${pathOnly}`;
  }
  return pathOnly;
}

/**
 * Resolves a modelUrl (configured override or canonical /models/<type>.glb)
 * back to its catalog ComponentDefinition, or null if no component matches.
 */
export function resolveComponentByModelUrl(modelUrl: string): ComponentDefinition | null {
  const normalized = normalizeModelUrl(modelUrl);
  if (!normalized) return null;

  const entries = Object.values(COMPONENT_CATALOG);
  const explicitMatch = entries.find(
    (def) => def.modelUrl && normalizeModelUrl(def.modelUrl) === normalized,
  );
  if (explicitMatch) return explicitMatch;

  const fileName = normalized.slice(normalized.lastIndexOf('/') + 1);
  if (!fileName.toLowerCase().endsWith('.glb')) return null;

  const candidateType = fileName.slice(0, -4) as ComponentType;
  if (Object.prototype.hasOwnProperty.call(COMPONENT_CATALOG, candidateType)) {
    return COMPONENT_CATALOG[candidateType];
  }
  return null;
}

/**
 * Returns the model mapping metadata for one component type in the catalog.
 */
export function getCatalogModelMapping(type: ComponentType): CatalogModelMapping {
  const def = COMPONENT_CATALOG[type];
  return {
    type,
    name: def.name,
    expectedModelUrl: getDefaultModelUrl(type),
    configuredModelUrl: def.modelUrl,
    modelScale: def.modelScale ?? 1,
    modelOffset: def.modelOffset ?? [0, 0, 0],
  };
}

/**
 * Lists modelUrl mappings for every component defined in COMPONENT_CATALOG.
 */
export function listCatalogModelMappings(): CatalogModelMapping[] {
  return (Object.keys(COMPONENT_CATALOG) as ComponentType[]).map(getCatalogModelMapping);
}
