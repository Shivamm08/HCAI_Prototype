import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type ProxyOptions } from 'vite';

// In development the API server runs on its own port (npm run dev starts both).
// Vite serves the web app and forwards /api and the /ws WebSocket to that server.
//
// Ports come from the environment so parallel developers can run separate copies:
//   VITE_PORT        Vite's port (default 5173)
//   VITE_API_TARGET  where the API runs (default http://localhost:<PORT>, else :8787)
// Shell variables win over the repository's .env files.

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

/** Drops an inline "# comment" that may be left over from .env.example. */
function clean(value: string | undefined): string | undefined {
  const trimmed = value?.replace(/\s+#.*$/, '').trim();
  return trimmed ? trimmed : undefined;
}

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, repoRoot, ['VITE_', 'PORT']);
  const read = (key: string): string | undefined => clean(process.env[key]) ?? clean(fileEnv[key]);

  const requestedPort = read('VITE_PORT');
  const port = Number(requestedPort ?? 5173);
  // The server listens on PORT when it is set (also in `npm run dev`), otherwise on 8787.
  const apiTarget = read('VITE_API_TARGET') ?? `http://localhost:${read('PORT') ?? 8787}`;

  const proxy: Record<string, ProxyOptions> = {
    '/api': { target: apiTarget },
    '/ws': { target: apiTarget, ws: true },
  };

  return {
    plugins: [react()],
    server: {
      port,
      // An explicitly requested port must not silently move to the next free one.
      strictPort: requestedPort !== undefined,
      proxy,
    },
    preview: {
      port,
      strictPort: requestedPort !== undefined,
      proxy,
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      target: 'es2022',
      rollupOptions: {
        output: {
          // React and the router change rarely, so they get their own long-cached file.
          manualChunks: { react: ['react', 'react-dom', 'react-router-dom'] },
        },
      },
    },
  };
});
