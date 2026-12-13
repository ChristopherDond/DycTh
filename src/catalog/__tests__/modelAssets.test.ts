import { describe, expect, it } from 'vitest';
import { COMPONENT_CATALOG, type ComponentType } from '../components';
import {
  getCatalogModelMapping,
  getDefaultModelUrl,
  listCatalogModelMappings,
  normalizeModelUrl,
  resolveComponentByModelUrl,
} from '../modelAssets';

describe('modelAssets — modelUrl -> component mapping', () => {
  it('generates canonical /models/<type>.glb URLs for every component in the catalog', () => {
    const types = Object.keys(COMPONENT_CATALOG) as ComponentType[];
    const mappings = listCatalogModelMappings();

    expect(mappings).toHaveLength(types.length);
    for (const type of types) {
      const expected = `/models/${type}.glb`;
      expect(getDefaultModelUrl(type)).toBe(expected);
      expect(getCatalogModelMapping(type)).toMatchObject({
        type,
        name: COMPONENT_CATALOG[type].name,
        expectedModelUrl: expected,
        modelScale: COMPONENT_CATALOG[type].modelScale ?? 1,
        modelOffset: COMPONENT_CATALOG[type].modelOffset ?? [0, 0, 0],
      });
      expect(resolveComponentByModelUrl(expected)?.type).toBe(type);
    }
  });

  it('normalizes relative, query-tagged, and absolute URLs when resolving components', () => {
    expect(normalizeModelUrl('models/arduino_uno.glb?v=2#mesh')).toBe('/models/arduino_uno.glb');
    expect(normalizeModelUrl('./models/led.glb')).toBe('/models/led.glb');
    expect(normalizeModelUrl('https://dycth.vercel.app/models/esp32_devkit.glb?cache=1')).toBe(
      '/models/esp32_devkit.glb',
    );

    expect(resolveComponentByModelUrl('./models/arduino_uno.glb?v=3')?.type).toBe('arduino_uno');
    expect(resolveComponentByModelUrl('https://cdn.example.com/models/robot_arm_3dof.glb')?.type).toBe(
      'robot_arm_3dof',
    );
  });

  it('returns null for unknown, empty, or non-glb model URLs', () => {
    expect(resolveComponentByModelUrl('')).toBeNull();
    expect(resolveComponentByModelUrl('   ')).toBeNull();
    expect(resolveComponentByModelUrl('/models/unknown_part.glb')).toBeNull();
    expect(resolveComponentByModelUrl('/models/arduino_uno.obj')).toBeNull();
  });

  it('prefers explicit ComponentDefinition.modelUrl overrides when configured', () => {
    const uno = COMPONENT_CATALOG.arduino_uno;
    const prevUrl = uno.modelUrl;
    try {
      uno.modelUrl = '/models/custom/uno_rev3.glb';
      expect(resolveComponentByModelUrl('/models/custom/uno_rev3.glb')?.type).toBe('arduino_uno');
      expect(getCatalogModelMapping('arduino_uno').configuredModelUrl).toBe('/models/custom/uno_rev3.glb');
    } finally {
      uno.modelUrl = prevUrl;
    }
  });
});
