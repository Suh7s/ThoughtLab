import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import { loadServerConfig, type ServerConfig } from './config.js';
import { safeErrorHandler, securityHeadersMiddleware } from './middleware/security.js';
import { createApiRouter } from './routes/api.js';
import { createHealthRouter } from './routes/health.js';

export interface CreateAppOptions {
  readonly config?: ServerConfig;
  /** Optional directory containing built Vite static assets (`dist/client`). */
  readonly staticDir?: string;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const config = options.config ?? loadServerConfig();
  const app = express();

  app.disable('x-powered-by');
  // Trust Cloud Run reverse proxy hop for accurate client IP rate-limiting.
  app.set('trust proxy', 1);

  app.use(securityHeadersMiddleware(config.isProduction));
  app.use(createHealthRouter());
  app.use('/api', createApiRouter(config));

  if (options.staticDir && fs.existsSync(options.staticDir)) {
    const resolvedStaticDir = path.resolve(options.staticDir);
    const indexHtmlPath = path.join(resolvedStaticDir, 'index.html');

    app.use(
      express.static(resolvedStaticDir, {
        index: false,
        maxAge: '1h',
      }),
    );

    // Express 5 compatible SPA fallback for GET/HEAD navigations.
    app.use((req, res, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(indexHtmlPath, (err) => {
        if (err) {
          next(err);
        }
      });
    });
  }

  app.use(safeErrorHandler);

  return app;
}
