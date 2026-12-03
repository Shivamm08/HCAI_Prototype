import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import { errorHandler, notFound } from './http';
import { personaMiddleware } from './persona';
import { adminRouter } from './routes/admin';
import { aiRouter } from './routes/ai';
import { conflictsRouter } from './routes/conflicts';
import { demoRouter } from './routes/demo';
import { ideasRouter } from './routes/ideas';
import { messagesRouter } from './routes/messages';
import { plansRouter } from './routes/plans';
import { pollsRouter } from './routes/polls';
import { profileRouter } from './routes/profile';
import { tripsRouter } from './routes/trips';
import { wishesRouter } from './routes/wishes';
import { rejectCrossSiteWrites, securityHeaders } from './security';

export interface AppOptions {
  /** Folder of the built web app. When it has an index.html, it is served with an SPA fallback. */
  webDist?: string;
}

/** The Express app: JSON API under /api and, in production, the web app. (/ws is attached in index.ts.) */
export function createApp(options: AppOptions = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use('/api', rejectCrossSiteWrites);

  // Imports may be up to 2 MB; everything else up to 1 MB.
  app.use('/api/trips/import', express.json({ limit: '2mb' }));
  app.use('/api', express.json({ limit: '1mb' }));
  app.use('/api', personaMiddleware);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.use(
    '/api',
    tripsRouter,
    messagesRouter,
    ideasRouter,
    wishesRouter,
    conflictsRouter,
    pollsRouter,
    plansRouter,
    profileRouter,
    aiRouter,
    adminRouter,
    demoRouter,
  );
  app.use('/api', (_req, _res, next) => next(notFound('There is no such API endpoint.', 'no_endpoint')));

  mountWebApp(app, options.webDist);
  app.use(errorHandler);
  return app;
}

function mountWebApp(app: Express, webDist: string | undefined): void {
  const indexFile = webDist ? path.join(webDist, 'index.html') : undefined;
  if (!webDist || !indexFile || !existsSync(indexFile)) {
    app.get('/', (_req, res) => {
      res
        .type('text/plain')
        .send('FairVoyage API is running. In development the web app runs on Vite (npm run dev); after npm run build it is served here.');
    });
    return;
  }
  app.use(
    express.static(webDist, {
      index: false,
      setHeaders(res, filePath) {
        // Vite puts content-hashed files in assets/, so they never change.
        if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    }),
  );
  // Client-side routes (/trips/japan/chat …) all get index.html; missing files stay 404.
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path === '/ws' || path.extname(req.path) !== '') {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });
}
