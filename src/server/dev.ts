import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { createApp } from './app.js';
import { loadServerConfig } from './config.js';
import { safeErrorHandler } from './middleware/security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '../..');

async function startDevServer(): Promise<void> {
  const config = loadServerConfig({
    ...process.env,
    NODE_ENV: process.env.NODE_ENV || 'development',
  });

  const app = createApp({ config });

  const vite = await createViteServer({
    root: projectRoot,
    server: { middlewareMode: true },
    appType: 'custom',
  });

  app.use(vite.middlewares);

  app.use(async (req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api')) {
      next();
      return;
    }
    try {
      const rawHtml = await fs.readFile(path.join(projectRoot, 'index.html'), 'utf-8');
      const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
      res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
    } catch (err) {
      vite.ssrFixStacktrace(err as Error);
      next(err);
    }
  });

  app.use(safeErrorHandler);

  const server = app.listen(config.port, config.host, () => {
    console.log(
      `[ThoughtLab dev] Single-origin workstation listening at http://localhost:${config.port} (GEMINI_API_KEY configured: ${Boolean(config.geminiApiKey)})`,
    );
  });

  const closeAll = async () => {
    server.close();
    await vite.close();
    process.exit(0);
  };

  process.on('SIGTERM', () => void closeAll());
  process.on('SIGINT', () => void closeAll());
}

void startDevServer();
