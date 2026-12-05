import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadServerConfig } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = loadServerConfig();
// Compiled layout: dist/server/server/index.js -> client bundle at dist/client
const staticDir = path.resolve(__dirname, '../../client');

const app = createApp({ config, staticDir });

const server = app.listen(config.port, config.host, () => {
  console.log(
    JSON.stringify({
      level: 'info',
      event: 'server_started',
      host: config.host,
      port: config.port,
      nodeEnv: config.nodeEnv,
      geminiConfigured: Boolean(config.geminiApiKey),
      geminiModel: config.geminiModel,
    }),
  );
});

function shutdown(signal: string): void {
  console.log(JSON.stringify({ level: 'info', event: 'server_stopping', signal }));
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => {
    process.exit(1);
  }, 8_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
