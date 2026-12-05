import express, { Router, type Response } from 'express';
import {
  AudioTutorRequestSchema,
  COORDINATE_CONVENTION,
  SUPPORTED_EXPERIMENT_CAPABILITIES,
  SpeechSynthesisRequestSchema,
  TextTutorRequestSchema,
  type ApiErrorEnvelope,
  type CapabilitiesResponse,
  type SpeechSynthesisResponse,
} from '../../shared/index.js';
import type { ServerConfig } from '../config.js';
import {
  ConcurrencyGate,
  createRateLimiter,
  redactSensitiveText,
  type TutorTelemetryEvent,
} from '../middleware/security.js';
import { validateIncomingAudioBase64 } from '../services/audioWav.js';
import {
  createOfficialGenAIClient,
  type GenAIModelsClient,
} from '../services/genaiClient.js';
import { handleSpeechSynthesisRequest } from '../services/speechService.js';
import { TutorService } from '../services/tutorService.js';

export interface ApiRouterDependencies {
  readonly genaiClient?: GenAIModelsClient;
  readonly onTelemetryEvent?: (event: TutorTelemetryEvent) => void;
}

async function runWithAbortTimeout<T>(
  timeoutMs: number,
  res: Response,
  work: (abortSignal: AbortSignal) => Promise<T>,
): Promise<{ readonly result: T } | { readonly aborted: true }> {
  const abortController = new AbortController();
  const timeoutHandle = setTimeout(() => {
    abortController.abort(new Error('UPSTREAM_TIMEOUT'));
  }, timeoutMs);

  const onResponseClose = () => {
    if (!res.writableEnded) {
      abortController.abort(new Error('CLIENT_DISCONNECTED'));
    }
  };
  res.on('close', onResponseClose);

  try {
    const result = await work(abortController.signal);
    return { result };
  } catch (err) {
    if (abortController.signal.aborted) {
      return { aborted: true };
    }
    throw err;
  } finally {
    clearTimeout(timeoutHandle);
    res.off('close', onResponseClose);
  }
}

export function createApiRouter(
  config: ServerConfig,
  deps: ApiRouterDependencies = {},
): Router {
  const router = Router();
  const textJsonParser = express.json({ limit: '256kb' });
  const audioJsonParser = express.json({ limit: '6mb' });

  const tutorRateLimiter = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMaxRequests,
  });
  const aiGate = new ConcurrencyGate(config.maxConcurrentAiRequests);

  const genaiClient: GenAIModelsClient | undefined =
    deps.genaiClient ??
    (config.geminiApiKey ? createOfficialGenAIClient(config.geminiApiKey) : undefined);

  const tutorService = genaiClient ? new TutorService(genaiClient, config) : undefined;
  const isAiAvailable = Boolean(tutorService && (config.geminiApiKey || deps.genaiClient));

  const recordTelemetry = (event: TutorTelemetryEvent): void => {
    if (deps.onTelemetryEvent) {
      deps.onTelemetryEvent(event);
      return;
    }
    if (config.nodeEnv !== 'test' && !process.env.VITEST) {
      console.log(JSON.stringify({ level: 'info', ...event }));
    }
  };

  router.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  router.get('/capabilities', (_req, res) => {
    const payload: CapabilitiesResponse = {
      service: 'thoughtlab',
      version: '0.1.0',
      coordinateConvention: COORDINATE_CONVENTION,
      geminiConfigured: isAiAvailable,
      configuredModel: config.geminiModel,
      speechSynthesisMode: isAiAvailable ? 'gemini_or_browser' : 'browser_only',
      experiments: SUPPORTED_EXPERIMENT_CAPABILITIES,
    };
    res.status(200).json(payload);
  });

  router.post('/tutor/turn', tutorRateLimiter, textJsonParser, async (req, res) => {
    const startedAt = Date.now();
    const parsed = TextTutorRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const safeMessage = redactSensitiveText(
        firstIssue?.message ?? 'Invalid tutor request payload.',
        config.geminiApiKey,
      );
      const errorBody: ApiErrorEnvelope = {
        error: {
          code: 'VALIDATION_ERROR',
          message: safeMessage,
        },
      };
      res.status(400).json(errorBody);
      return;
    }

    const request = parsed.data;

    if (!tutorService || !isAiAvailable) {
      const unconfigured: ApiErrorEnvelope = {
        error: {
          code: 'AI_UNCONFIGURED',
          message:
            'GEMINI_API_KEY is not configured on the server. Deterministic local simulation remains available.',
          requestId: request.requestId,
        },
      };
      res.status(503).json(unconfigured);
      return;
    }

    if (!aiGate.tryAcquire()) {
      const busy: ApiErrorEnvelope = {
        error: {
          code: 'CONCURRENCY_LIMIT',
          message: 'Tutor is processing maximum concurrent requests. Please retry shortly.',
          requestId: request.requestId,
        },
      };
      res.status(429).json(busy);
      return;
    }

    try {
      const outcome = await runWithAbortTimeout(config.upstreamTimeoutMs, res, (abortSignal) =>
        tutorService.handleTextTurn(request, abortSignal),
      );

      if ('aborted' in outcome) {
        if (!res.headersSent) {
          const timedOut: ApiErrorEnvelope = {
            error: {
              code: 'UPSTREAM_AI_ERROR',
              message:
                'The AI tutor request timed out before completing. Your local physics simulation remains active.',
              requestId: request.requestId,
            },
          };
          res.status(502).json(timedOut);
        }
        recordTelemetry({
          event: 'tutor_turn_failed',
          requestId: request.requestId,
          route: '/api/tutor/turn',
          durationMs: Date.now() - startedAt,
          status: 502,
          errorCode: 'UPSTREAM_AI_ERROR',
        });
        return;
      }

      const tutorResponse = outcome.result;
      res.status(200).json(tutorResponse);
      recordTelemetry({
        event: 'tutor_turn_completed',
        requestId: request.requestId,
        route: '/api/tutor/turn',
        durationMs: Date.now() - startedAt,
        status: 200,
        actionType: tutorResponse.action.type,
        simulationCoverage: tutorResponse.simulationCoverage,
        model: tutorResponse.tokenUsage?.model ?? config.geminiModel,
        promptTokens: tutorResponse.tokenUsage?.promptTokens,
        candidateTokens: tutorResponse.tokenUsage?.candidateTokens,
        totalTokens: tutorResponse.tokenUsage?.totalTokens,
      });
    } catch {
      if (!res.headersSent) {
        const upstreamError: ApiErrorEnvelope = {
          error: {
            code: 'UPSTREAM_AI_ERROR',
            message:
              'The AI tutor encountered an upstream service error. Your local physics simulation remains active.',
            requestId: request.requestId,
          },
        };
        res.status(502).json(upstreamError);
      }
      recordTelemetry({
        event: 'tutor_turn_failed',
        requestId: request.requestId,
        route: '/api/tutor/turn',
        durationMs: Date.now() - startedAt,
        status: 502,
        errorCode: 'UPSTREAM_AI_ERROR',
      });
    } finally {
      aiGate.release();
    }
  });

  router.post('/tutor/voice', tutorRateLimiter, audioJsonParser, async (req, res) => {
    const startedAt = Date.now();
    const parsed = AudioTutorRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const safeMessage = redactSensitiveText(
        firstIssue?.message ?? 'Invalid voice tutor payload.',
        config.geminiApiKey,
      );
      const errorBody: ApiErrorEnvelope = {
        error: {
          code: 'VALIDATION_ERROR',
          message: safeMessage,
        },
      };
      res.status(400).json(errorBody);
      return;
    }

    const request = parsed.data;
    const audioValidation = validateIncomingAudioBase64(request.audioBase64);
    if (!audioValidation.ok) {
      const invalidAudio: ApiErrorEnvelope = {
        error: {
          code: 'VALIDATION_ERROR',
          message: audioValidation.reason,
          requestId: request.requestId,
        },
      };
      res.status(400).json(invalidAudio);
      return;
    }

    if (!tutorService || !isAiAvailable) {
      const unconfigured: ApiErrorEnvelope = {
        error: {
          code: 'AI_UNCONFIGURED',
          message:
            'GEMINI_API_KEY is not configured on the server for multimodal voice input.',
          requestId: request.requestId,
        },
      };
      res.status(503).json(unconfigured);
      return;
    }

    if (!aiGate.tryAcquire()) {
      const busy: ApiErrorEnvelope = {
        error: {
          code: 'CONCURRENCY_LIMIT',
          message: 'Tutor is processing maximum concurrent requests. Please retry shortly.',
          requestId: request.requestId,
        },
      };
      res.status(429).json(busy);
      return;
    }

    try {
      const outcome = await runWithAbortTimeout(config.upstreamTimeoutMs, res, (abortSignal) =>
        tutorService.handleVoiceTurn(request, audioValidation.cleanBase64, abortSignal),
      );

      if ('aborted' in outcome) {
        if (!res.headersSent) {
          const timedOut: ApiErrorEnvelope = {
            error: {
              code: 'UPSTREAM_AI_ERROR',
              message:
                'Multimodal voice processing timed out before completing. Your local physics simulation remains active.',
              requestId: request.requestId,
            },
          };
          res.status(502).json(timedOut);
        }
        recordTelemetry({
          event: 'tutor_turn_failed',
          requestId: request.requestId,
          route: '/api/tutor/voice',
          durationMs: Date.now() - startedAt,
          status: 502,
          errorCode: 'UPSTREAM_AI_ERROR',
        });
        return;
      }

      const tutorResponse = outcome.result;
      res.status(200).json(tutorResponse);
      recordTelemetry({
        event: 'tutor_turn_completed',
        requestId: request.requestId,
        route: '/api/tutor/voice',
        durationMs: Date.now() - startedAt,
        status: 200,
        actionType: tutorResponse.action.type,
        simulationCoverage: tutorResponse.simulationCoverage,
        model: tutorResponse.tokenUsage?.model ?? config.geminiModel,
        promptTokens: tutorResponse.tokenUsage?.promptTokens,
        candidateTokens: tutorResponse.tokenUsage?.candidateTokens,
        totalTokens: tutorResponse.tokenUsage?.totalTokens,
      });
    } catch {
      if (!res.headersSent) {
        const upstreamError: ApiErrorEnvelope = {
          error: {
            code: 'UPSTREAM_AI_ERROR',
            message:
              'Multimodal voice inference encountered an upstream service error. Your local physics simulation remains active.',
            requestId: request.requestId,
          },
        };
        res.status(502).json(upstreamError);
      }
      recordTelemetry({
        event: 'tutor_turn_failed',
        requestId: request.requestId,
        route: '/api/tutor/voice',
        durationMs: Date.now() - startedAt,
        status: 502,
        errorCode: 'UPSTREAM_AI_ERROR',
      });
    } finally {
      aiGate.release();
    }
  });

  router.post('/tutor/speech', tutorRateLimiter, textJsonParser, async (req, res) => {
    const startedAt = Date.now();
    const parsed = SpeechSynthesisRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const safeMessage = redactSensitiveText(
        firstIssue?.message ?? 'Invalid speech synthesis payload.',
        config.geminiApiKey,
      );
      const errorBody: ApiErrorEnvelope = {
        error: {
          code: 'VALIDATION_ERROR',
          message: safeMessage,
        },
      };
      res.status(400).json(errorBody);
      return;
    }

    const { requestId, text } = parsed.data;
    const browserFallback: SpeechSynthesisResponse = {
      requestId,
      available: false,
      fallbackToBrowserSpeech: true,
    };

    if (!genaiClient || !isAiAvailable || !aiGate.tryAcquire()) {
      res.status(200).json(browserFallback);
      recordTelemetry({
        event: 'tutor_speech_completed',
        requestId,
        route: '/api/tutor/speech',
        durationMs: Date.now() - startedAt,
        status: 200,
        fallbackToBrowserSpeech: true,
      });
      return;
    }

    try {
      const ttsTimeoutMs = Math.min(config.upstreamTimeoutMs, 15_000);

      const outcome = await runWithAbortTimeout(ttsTimeoutMs, res, (abortSignal) =>
        handleSpeechSynthesisRequest({
          requestId,
          text,
          genaiClient,
          config,
          abortSignal,
        }),
      );

      if ('aborted' in outcome) {
        if (!res.headersSent) {
          res.status(200).json(browserFallback);
        }
        recordTelemetry({
          event: 'tutor_speech_completed',
          requestId,
          route: '/api/tutor/speech',
          durationMs: Date.now() - startedAt,
          status: 200,
          fallbackToBrowserSpeech: true,
        });
        return;
      }

      res.status(200).json(outcome.result);
      recordTelemetry({
        event: 'tutor_speech_completed',
        requestId,
        route: '/api/tutor/speech',
        durationMs: Date.now() - startedAt,
        status: 200,
        fallbackToBrowserSpeech: outcome.result.fallbackToBrowserSpeech,
      });
    } catch {
      if (!res.headersSent) {
        res.status(200).json(browserFallback);
      }
      recordTelemetry({
        event: 'tutor_speech_completed',
        requestId,
        route: '/api/tutor/speech',
        durationMs: Date.now() - startedAt,
        status: 200,
        fallbackToBrowserSpeech: true,
      });
    } finally {
      aiGate.release();
    }
  });

  router.use((_req, res) => {
    const notFound: ApiErrorEnvelope = {
      error: {
        code: 'NOT_FOUND',
        message: 'API route not found.',
      },
    };
    res.status(404).json(notFound);
  });

  return router;
}
