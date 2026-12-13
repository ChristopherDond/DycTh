import { Component, type ReactNode, Suspense, useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';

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

function LoadedGltf({
  url,
  scale = 1,
  offset = [0, 0, 0],
  onLoaded,
}: {
  url: string;
  scale?: number;
  offset?: [number, number, number];
  onLoaded?: () => void;
}) {
  // Uses Draco decoder by default when compressed .glb is provided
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
    onLoaded?.();
  }, [cloned, onLoaded]);

  return <primitive object={cloned} scale={scale} position={offset} />;
}

interface GltfPartProps {
  modelUrl?: string;
  modelScale?: number;
  modelOffset?: [number, number, number];
  fallback: ReactNode;
  onStatusChange?: (status: GltfLoadStatus) => void;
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
        />
      </Suspense>
    </GltfErrorBoundary>
  );
}
