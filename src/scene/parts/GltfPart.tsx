import { Component, type ReactNode, Suspense, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';

interface ErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class GltfErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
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
}: {
  url: string;
  scale?: number;
  offset?: [number, number, number];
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

  return <primitive object={cloned} scale={scale} position={offset} />;
}

interface GltfPartProps {
  modelUrl?: string;
  modelScale?: number;
  modelOffset?: [number, number, number];
  fallback: ReactNode;
}

/**
 * Renders an optional Draco-compressed .glb model when configured in the catalog,
 * seamlessly falling back to the high-detail procedural PBR mesh on load or error.
 */
export function GltfPart({ modelUrl, modelScale, modelOffset, fallback }: GltfPartProps) {
  if (!modelUrl) return <>{fallback}</>;
  return (
    <GltfErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <LoadedGltf url={modelUrl} scale={modelScale} offset={modelOffset} />
      </Suspense>
    </GltfErrorBoundary>
  );
}
