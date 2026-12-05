import express, { Router } from 'express';
import {
  AudioTutorRequestSchema,
  COORDINATE_CONVENTION,
  SUPPORTED_EXPERIMENT_CAPABILITIES,
  SpeechSynthesisRequestSchema,
  TextTutorRequestSchema,
  computeBaselineMeasurementsStub,
  type ApiErrorEnvelope,
  type CapabilitiesResponse,
  type SpeechSynthesisResponse,
  type TutorResponse,
} from '../../shared/index.js';
import type { ServerConfig } from '../config.js';
import { ConcurrencyGate, createRateLimiter } from '../middleware/security.js';

export function createApiRouter(config: ServerConfig): Router {
  const router = Router();
  const textJsonParser = express.json({ limit: '256kb' });
  const audioJsonParser = express.json({ limit: '5mb' });
  const tutorRateLimiter = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMaxRequests,
  });
  const aiGate = new ConcurrencyGate(config.maxConcurrentAiRequests);

  router.get('/capabilities', (_req, res) => {
    const payload: CapabilitiesResponse = {
      service: 'thoughtlab',
      version: '0.1.0',
      coordinateConvention: COORDINATE_CONVENTION,
      geminiConfigured: Boolean(config.geminiApiKey),
      configuredModel: config.geminiModel,
      speechSynthesisMode: config.geminiApiKey ? 'gemini_or_browser' : 'browser_only',
      experiments: SUPPORTED_EXPERIMENT_CAPABILITIES,
    };
    res.status(200).json(payload);
  });

  router.post('/tutor/turn', tutorRateLimiter, textJsonParser, (req, res) => {
    const parsed = TextTutorRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const errorBody: ApiErrorEnvelope = {
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Invalid tutor request payload.',
        },
      };
      res.status(400).json(errorBody);
      return;
    }

    const request = parsed.data;

    if (!config.geminiApiKey) {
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
      // Scaffold response: Phase 1 `backend-gemini` worker replaces this with
      // `@google/genai` structured action + authoritative physics recomputation.
      const authoritativeMeasurements = computeBaselineMeasurementsStub(
        request.context.currentConfig,
        request.context.simulationTimeSec,
      );
      const scaffoldResponse: TutorResponse = {
        requestId: request.requestId,
        baseRevision: request.context.experimentRevision,
        explanation:
          'Tutor backend scaffold is online. Live Gemini reasoning will be connected in Phase 1.',
        suggestedPrompts: [
          'Launch a projectile at 45 degrees and compare range at 30 and 60 degrees.',
          'Drop a heavy sphere and a light sphere in vacuum versus air drag.',
        ],
        action: {
          type: 'explain_only',
          isUnsupportedSimulationTopic: false,
        },
        authoritativeConfig: request.context.currentConfig,
        authoritativeMeasurements,
        simulationCoverage: 'simulated',
      };
      res.status(200).json(scaffoldResponse);
    } finally {
      aiGate.release();
    }
  });

  router.post('/tutor/voice', tutorRateLimiter, audioJsonParser, (req, res) => {
    const parsed = AudioTutorRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const errorBody: ApiErrorEnvelope = {
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Invalid voice tutor payload.',
        },
      };
      res.status(400).json(errorBody);
      return;
    }

    if (!config.geminiApiKey) {
      const unconfigured: ApiErrorEnvelope = {
        error: {
          code: 'AI_UNCONFIGURED',
          message: 'GEMINI_API_KEY is not configured on the server for multimodal voice input.',
          requestId: parsed.data.requestId,
        },
      };
      res.status(503).json(unconfigured);
      return;
    }

    const unimplemented: ApiErrorEnvelope = {
      error: {
        code: 'UPSTREAM_AI_ERROR',
        message: 'Multimodal voice pipeline scaffolded; awaiting Phase 1 Gemini worker.',
        requestId: parsed.data.requestId,
      },
    };
    res.status(501).json(unimplemented);
  });

  router.post('/tutor/speech', tutorRateLimiter, textJsonParser, (req, res) => {
    const parsed = SpeechSynthesisRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const errorBody: ApiErrorEnvelope = {
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Invalid speech synthesis payload.',
        },
      };
      res.status(400).json(errorBody);
      return;
    }

    const fallback: SpeechSynthesisResponse = {
      requestId: parsed.data.requestId,
      available: false,
      fallbackToBrowserSpeech: true,
    };
    res.status(200).json(fallback);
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
