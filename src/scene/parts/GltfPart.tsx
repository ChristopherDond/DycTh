import { Component, type ReactNode, Suspense, useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import type * as THREE from 'three';

export type GltfLoadStatus = 'procedural' | 'loading' | 'glb' | 'error';

interface ErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
  onError?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class GltfErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

/** Disposes only per-instance cloned materials (never cached shared GLTF geometry/materials). */
export function disposeClonedGltfMaterials(root: THREE.Object3D): number {
  let disposed = 0;
  root.traverse((obj) => {
    if (obj.userData?.__clonedMat && 'material' in obj) {
      const mat = (obj as { material?: THREE.Material | THREE.Material[] }).material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          m.dispose();
          disposed += 1;
        });
      } else if (mat) {
        mat.dispose();
        disposed += 1;
      }
      delete obj.userData.__clonedMat;
    }
  });
  return disposed;
}

function LoadedGltf({
  url,
  scale = 1,
  offset = [0, 0, 0],
  onLoaded,
  onSceneReady,
}: {
  url: string;
  scale?: number;
  offset?: [number, number, number];
  onLoaded?: () => void;
  onSceneReady?: (scene: THREE.Object3D) => void;
}) {
  // Uses Draco/Meshopt decoders on demand when compressed .glb is provided; useGLTF caches per URL
  const { scene } = useGLTF(url, true);
  const cloned = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((obj) => {
      if ('castShadow' in obj) {
        (obj as { castShadow: boolean; receiveShadow: boolean }).castShadow = true;
        (obj as { castShadow: boolean; receiveShadow: boolean }).receiveShadow = true;
      }
    });
    return copy;
  }, [scene]);

  useEffect(() => {
    onSceneReady?.(cloned);
    onLoaded?.();
    return () => {
      disposeClonedGltfMaterials(cloned);
    };
  }, [cloned, onLoaded, onSceneReady]);

  return <primitive object={cloned} scale={scale} position={offset} />;
}

interface GltfPartProps {
  modelUrl?: string;
  modelScale?: number;
  modelOffset?: [number, number, number];
  fallback: ReactNode;
  onStatusChange?: (status: GltfLoadStatus) => void;
  onSceneReady?: (scene: THREE.Object3D) => void;
}

/**
 * Renders an optional Draco-compressed .glb model when configured in the catalog,
 * seamlessly falling back to the high-detail procedural PBR mesh on load or error.
 */
export function GltfPart({
  modelUrl,
  modelScale,
  modelOffset,
  fallback,
  onStatusChange,
  onSceneReady,
}: GltfPartProps) {
  useEffect(() => {
    onStatusChange?.(modelUrl ? 'loading' : 'procedural');
  }, [modelUrl, onStatusChange]);

  if (!modelUrl) return <>{fallback}</>;
  return (
    <GltfErrorBoundary
      key={modelUrl}
      fallback={fallback}
      onError={() => onStatusChange?.('error')}
    >
      <Suspense fallback={fallback}>
        <LoadedGltf
          url={modelUrl}
          scale={modelScale}
          offset={modelOffset}
          onLoaded={() => onStatusChange?.('glb')}
          onSceneReady={onSceneReady}
        />
      </Suspense>
    </GltfErrorBoundary>
  );
}
