import http from 'node:http';
import { Duplex } from 'node:stream';
import { describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../src/server/app.js';
import { loadServerConfig } from '../../src/server/config.js';

interface TestHttpResponse {
  status: number;
  headers: Record<string, string>;
  rawBody: string;
  json<T = unknown>(): T;
}

/**
 * Sends a real HTTP/1.1 wire request through Node's `http.Server` + Express
 * over an in-memory duplex socket pair (sandbox-safe, zero TCP sockets needed).
 */
async function sendHttpRequest(
  app: Express,
  options: {
    method?: string;
    path: string;
    headers?: Record<string, string>;
    body?: string;
  },
): Promise<TestHttpResponse> {
  const server = http.createServer(app);
  const method = options.method ?? 'GET';
  const bodyBuffer = options.body ? Buffer.from(options.body, 'utf8') : Buffer.alloc(0);

  const reqHeaders: Record<string, string> = {
    Host: 'localhost',
    Connection: 'close',
    ...(bodyBuffer.length > 0 ? { 'Content-Length': String(bodyBuffer.length) } : {}),
    ...options.headers,
  };

  const rawRequestHead =
    `${method} ${options.path} HTTP/1.1\r\n` +
    Object.entries(reqHeaders)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n') +
    '\r\n\r\n';

  const responseChunks: Buffer[] = [];

  await new Promise<void>((resolve, reject) => {
    let requestPushed = false;
    const mockSocket = new Duplex({
      read() {
        if (!requestPushed) {
          requestPushed = true;
          this.push(Buffer.concat([Buffer.from(rawRequestHead, 'utf8'), bodyBuffer]));
        }
      },
      write(chunk: Buffer, _encoding, callback) {
        responseChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        callback();
      },
      final(callback) {
        callback();
        resolve();
      },
    });

    Object.assign(mockSocket, {
      remoteAddress: '127.0.0.1',
      remotePort: 54321,
      encrypted: false,
      setTimeout: () => mockSocket,
      setNoDelay: () => mockSocket,
      setKeepAlive: () => mockSocket,
    });

    mockSocket.on('error', reject);
    mockSocket.on('finish', () => resolve());
    server.emit('connection', mockSocket);
  });

  const rawResponse = Buffer.concat(responseChunks).toString('utf8');
  const splitIdx = rawResponse.indexOf('\r\n\r\n');
  const headPart = splitIdx >= 0 ? rawResponse.slice(0, splitIdx) : rawResponse;
  const rawBody = splitIdx >= 0 ? rawResponse.slice(splitIdx + 4) : '';

  const [statusLine = '', ...headerLines] = headPart.split('\r\n');
  const statusMatch = statusLine.match(/^HTTP\/1\.[01]\s+(\d{3})/);
  const status = statusMatch ? Number.parseInt(statusMatch[1] ?? '500', 10) : 500;

  const headers: Record<string, string> = {};
  for (const line of headerLines) {
    const colon = line.indexOf(':');
    if (colon > 0) {
      headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
    }
  }

  return {
    status,
    headers,
    rawBody,
    json<T = unknown>(): T {
      return JSON.parse(rawBody) as T;
    },
  };
}

describe('Express Server Health, Capabilities & Security Middleware', () => {
  const app = createApp({
    config: loadServerConfig({
      NODE_ENV: 'production',
      PORT: '8080',
      GEMINI_API_KEY: '',
      GEMINI_MODEL: 'gemini-2.5-flash',
    }),
  });

  it('returns HTTP 200 and {"status":"ok"} on GET /healthz with security headers', async () => {
    const res = await sendHttpRequest(app, { path: '/healthz' });
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['permissions-policy']).toContain('microphone=(self)');
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('returns supported capabilities without exposing credentials on GET /api/capabilities', async () => {
    const res = await sendHttpRequest(app, { path: '/api/capabilities' });
    expect(res.status).toBe(200);
    const body = res.json<Record<string, unknown>>();
    expect(body.service).toBe('thoughtlab');
    expect(body.geminiConfigured).toBe(false);
    expect(res.rawBody).not.toContain('GEMINI_API_KEY');
    expect(Array.isArray(body.experiments)).toBe(true);
  });

  it('rejects invalid payloads on POST /api/tutor/turn with 400 VALIDATION_ERROR and no stack trace', async () => {
    const res = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '' }),
    });
    expect(res.status).toBe(400);
    const body = res.json<{ error?: { code?: string; message?: string } }>();
    expect(body.error?.code).toBe('VALIDATION_ERROR');
    expect(res.rawBody).not.toContain('at ');
  });

  it('returns 404 JSON envelope for unknown /api routes', async () => {
    const res = await sendHttpRequest(app, { path: '/api/does-not-exist' });
    expect(res.status).toBe(404);
    const body = res.json<{ error?: { code?: string } }>();
    expect(body.error?.code).toBe('NOT_FOUND');
  });
});
