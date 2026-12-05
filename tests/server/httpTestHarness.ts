import http from 'node:http';
import { Duplex } from 'node:stream';
import type { Express } from 'express';

export interface TestHttpResponse {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly rawBody: string;
  json<T = unknown>(): T;
}

/**
 * Sandbox-safe HTTP/1.1 wire helper driving Express over an in-memory Duplex stream
 * without binding or connecting TCP sockets.
 */
export async function sendHttpRequest(
  app: Express,
  options: {
    readonly method?: string;
    readonly path: string;
    readonly headers?: Record<string, string>;
    readonly body?: string;
    readonly remoteAddress?: string;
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
      remoteAddress: options.remoteAddress ?? '127.0.0.1',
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
