import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import { loadServerConfig, type ServerConfig } from './config.js';
import {
  safeErrorHandler,
  securityHeadersMiddleware,
  type TutorTelemetryEvent,
} from './middleware/security.js';
import { createApiRouter } from './routes/api.js';
import { createHealthRouter } from './routes/health.js';
import type { GenAIModelsClient } from './services/genaiClient.js';

export interface CreateAppOptions {
  readonly config?: ServerConfig;
  /** Optional directory containing built Vite static assets (`dist/client`). */
  readonly staticDir?: string;
  /** Optional injected `@google/genai` models client for deterministic integration tests. */
  readonly genaiClient?: GenAIModelsClient;
  /** Optional structured telemetry sink. */
  readonly onTelemetryEvent?: (event: TutorTelemetryEvent) => void;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const config = options.config ?? loadServerConfig();
  const app = express();

  app.disable('x-powered-by');
  // Trust Cloud Run reverse proxy hop for accurate client IP rate-limiting.
  app.set('trust proxy', 1);

  app.use(securityHeadersMiddleware(config.isProduction));
  app.use(createHealthRouter());
  app.use(
    '/api',
    createApiRouter(config, {
      genaiClient: options.genaiClient,
      onTelemetryEvent: options.onTelemetryEvent,
    }),
  );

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
