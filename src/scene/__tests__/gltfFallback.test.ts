import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { GltfPart } from '../parts/GltfPart';

describe('GltfPart procedural fallback', () => {
  it('renders procedural fallback immediately when modelUrl is not configured', () => {
    const html = renderToStaticMarkup(
      createElement(GltfPart, {
        fallback: createElement('div', { 'data-procedural': 'ok' }, 'Mesh procedural'),
      }),
    );
    expect(html).toContain('data-procedural="ok"');
    expect(html).toContain('Mesh procedural');
  });
});
