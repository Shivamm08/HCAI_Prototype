import { defineConfig } from 'tsup';

// Bundles the server into dist/index.js. The shared workspace package is TypeScript
// source, so it is bundled in; production dependencies (express, ws, zod, the
// Anthropic SDK) stay external and are installed in the runtime image.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  splitting: false,
  noExternal: ['@fairvoyage/shared'],
});
