import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ApiErrorEnvelope } from '../../shared/index.js';

/** Applies baseline HTTP security headers suitable for single-origin Cloud Run deployment. */
export function securityHeadersMiddleware(isProduction: boolean): RequestHandler {
  return (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    // Allow microphone only for same-origin push-to-talk capture.
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');

    if (isProduction) {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "media-src 'self' data: blob:",
          "connect-src 'self'",
          "font-src 'self' data:",
          "object-src 'none'",
          "base-uri 'self'",
          "frame-ancestors 'none'",
        ].join('; '),
      );
    }

    next();
  };
}

/** Lightweight bounded in-memory per-IP sliding-window rate limiter. */
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
}): RequestHandler {
  const buckets = new Map<string, number[]>();
  const maxTrackedClients = 5_000;

  return (req, res, next) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';

    if (buckets.size > maxTrackedClients && !buckets.has(clientKey)) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== undefined) {
        buckets.delete(oldestKey);
      }
    }

    const existing = buckets.get(clientKey) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= options.maxRequests) {
      const body: ApiErrorEnvelope = {
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait briefly before asking another question.',
        },
      };
      res.status(429).json(body);
      return;
    }

    active.push(now);
    buckets.set(clientKey, active);
    next();
  };
}

/** Bounded semaphore preventing unbounded concurrent upstream Gemini calls. */
export class ConcurrencyGate {
  private active = 0;
  constructor(private readonly maxConcurrent: number) {}

  tryAcquire(): boolean {
    if (this.active >= this.maxConcurrent) {
      return false;
    }
    this.active += 1;
    return true;
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
  }

  get inFlight(): number {
    return this.active;
  }
}

/** Global error handler ensuring stack traces and secrets are never exposed to clients. */
export const safeErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) {
    return;
  }

  const errObj = err as { type?: string; status?: number; statusCode?: number };

  if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
    const payloadError: ApiErrorEnvelope = {
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds allowed size bounds.',
      },
    };
    res.status(413).json(payloadError);
    return;
  }

  if (errObj?.type === 'entity.parse.failed' || errObj?.status === 400) {
    const parseError: ApiErrorEnvelope = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Malformed JSON request body.',
      },
    };
    res.status(400).json(parseError);
    return;
  }

  const fallback: ApiErrorEnvelope = {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred.',
    },
  };
  res.status(500).json(fallback);
};
