import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { arduinoCompilerPlugin } from './server/compilerMiddleware';

export default defineConfig({
  plugins: [react(), arduinoCompilerPlugin()],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@dimforge/rapier3d-compat'],
  },
});
