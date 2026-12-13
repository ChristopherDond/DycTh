import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const useGLTFMock = vi.fn();

vi.mock('@react-three/drei', () => ({
  useGLTF: (...args: unknown[]) => useGLTFMock(...args),
}));

import { disposeClonedGltfMaterials, GltfErrorBoundary, GltfPart } from '../parts/GltfPart';

describe('GltfPart procedural fallback', () => {
  beforeEach(() => {
    useGLTFMock.mockReset();
  });

  it('renders procedural fallback immediately when modelUrl is not configured', () => {
    const html = renderToStaticMarkup(
      createElement(GltfPart, {
        fallback: createElement('div', { 'data-procedural': 'ok' }, 'Mesh procedural'),
      }),
    );
    expect(html).toContain('data-procedural="ok"');
    expect(html).toContain('Mesh procedural');
    expect(useGLTFMock).not.toHaveBeenCalled();
  });

  it('renders procedural fallback while .glb is loading (Suspense pending)', () => {
    useGLTFMock.mockImplementation(() => {
      throw new Promise(() => {});
    });

    const html = renderToStaticMarkup(
      createElement(GltfPart, {
        modelUrl: '/models/missing_part.glb',
        fallback: createElement('div', { 'data-procedural': 'pending-fallback' }, 'Fallback loading'),
      }),
    );

    expect(useGLTFMock).toHaveBeenCalledWith('/models/missing_part.glb', true);
    expect(html).toContain('data-procedural="pending-fallback"');
    expect(html).toContain('Fallback loading');
  });

  it('switches GltfErrorBoundary to procedural fallback when .glb loading fails (404/missing file)', () => {
    expect(GltfErrorBoundary.getDerivedStateFromError()).toEqual({ hasError: true });

    const onError = vi.fn();
    const boundary = new GltfErrorBoundary({
      fallback: createElement('div', { 'data-procedural': 'error-fallback' }, 'Fallback 404'),
      children: createElement('div', null, 'GLB mesh'),
      onError,
    });

    // Simulate React error boundary state transition after useGLTF rejects/throws
    boundary.state = GltfErrorBoundary.getDerivedStateFromError();
    boundary.componentDidCatch();

    const html = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(html).toContain('data-procedural="error-fallback"');
    expect(html).toContain('Fallback 404');
    expect(html).not.toContain('GLB mesh');
  });

  it('disposes only per-instance cloned materials while preserving shared cached GLTF materials', () => {
    const sharedMat = new THREE.MeshStandardMaterial({ color: '#ffffff' });
    const clonedMat = sharedMat.clone();
    const sharedDispose = vi.spyOn(sharedMat, 'dispose');
    const clonedDispose = vi.spyOn(clonedMat, 'dispose');

    const root = new THREE.Group();
    const sharedMesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), sharedMat);
    const clonedMesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), clonedMat);
    clonedMesh.userData.__clonedMat = true;
    root.add(sharedMesh, clonedMesh);

    expect(disposeClonedGltfMaterials(root)).toBe(1);
    expect(clonedDispose).toHaveBeenCalledTimes(1);
    expect(sharedDispose).not.toHaveBeenCalled();
    expect(clonedMesh.userData.__clonedMat).toBeUndefined();
  });
});
