import { configDefaults, defineConfig } from 'vitest/config';

// Separate from vite.config.ts: vitest@2 bundles its own vite, whose plugin types clash with the app's vite@6.
export default defineConfig({
  test: {
    // Playwright specs live in e2e/ and must not be picked up by Vitest.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
