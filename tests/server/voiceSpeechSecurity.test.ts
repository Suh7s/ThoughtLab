import type { GenerateContentParameters } from '@google/genai';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app.js';
import { loadServerConfig } from '../../src/server/config.js';
import type { TutorTelemetryEvent } from '../../src/server/middleware/security.js';
import { isAlreadyRiffWav } from '../../src/server/services/audioWav.js';
import type {
  GenAIClientResponse,
  GenAIModelsClient,
} from '../../src/server/services/genaiClient.js';
import {
  DEFAULT_PROJECTILE_CONFIG,
  DEFAULT_VISUALIZATION_PREFERENCES,
  type ApiErrorEnvelope,
  type AudioTutorRequest,
  type SpeechSynthesisResponse,
  type TutorResponse,
} from '../../src/shared/index.js';
import { sendHttpRequest } from './httpTestHarness.js';

const SAMPLE_AUDIO_BYTES = Buffer.from('524946462400000057415645666d74201000000001000100', 'hex');
const SAMPLE_AUDIO_BASE64 = SAMPLE_AUDIO_BYTES.toString('base64');

function createVoiceRequest(overrides: Partial<AudioTutorRequest> = {}): AudioTutorRequest {
  return {
    requestId: 'req-voice-001',
    trigger: 'user_question',
    audioBase64: SAMPLE_AUDIO_BASE64,
    mimeType: 'audio/webm',
    durationMs: 2400,
    context: {
      experimentRevision: 7,
      currentConfig: DEFAULT_PROJECTILE_CONFIG,
      simulationTimeSec: 0,
      visualization: DEFAULT_VISUALIZATION_PREFERENCES,
    },
    history: [],
    ...overrides,
  };
}

describe('Multimodal Voice, TTS WAV Synthesis & Security Hardening', () => {
  it('constructs inlineData multimodal part via createPartFromBase64 on POST /api/tutor/voice without leaking audio', async () => {
    const capturedCalls: GenerateContentParameters[] = [];
    const telemetryEvents: TutorTelemetryEvent[] = [];

    const mockClient: GenAIModelsClient = {
      async generateContent(params): Promise<GenAIClientResponse> {
        capturedCalls.push(params);
        return {
          text: JSON.stringify({
            actionType: 'EXPLAIN',
            recognizedTranscript: 'Why does vertical velocity vanish at the top of the arc?',
            explanation:
              'At the apex, gravity has decelerated v_y to 0 m/s while downward acceleration remains -9.81 m/s^2.',
            keyInsight: 'Zero vertical velocity does not mean zero acceleration.',
            suggestedPrompts: ['Seek to apex time and inspect the acceleration vector.'],
          }),
          usageMetadata: {
            promptTokenCount: 310,
            candidatesTokenCount: 70,
            totalTokenCount: 380,
          },
        };
      },
    };

    const app = createApp({
      config: loadServerConfig(
        { NODE_ENV: 'test', GEMINI_API_KEY: 'AIzaSyTestSecretKeyDoNotLeak987654321' },
        { dotEnvPath: false },
      ),
      genaiClient: mockClient,
      onTelemetryEvent: (ev) => telemetryEvents.push(ev),
    });

    const res = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/voice',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createVoiceRequest()),
    });

    expect(res.status).toBe(200);
    expect(capturedCalls).toHaveLength(1);

    // Verify multimodal inlineData part produced by createPartFromBase64
    const contents = capturedCalls[0]?.contents as Array<{
      parts?: Array<{ inlineData?: { data?: string; mimeType?: string }; text?: string }>;
    }>;
    const parts = contents[0]?.parts ?? [];
    expect(parts).toHaveLength(2);
    expect(parts[0]?.inlineData).toEqual({
      data: SAMPLE_AUDIO_BASE64,
      mimeType: 'audio/webm',
    });
    expect(parts[1]?.text).toContain('SCIENTIFIC WORKSPACE STATE');

    const body = res.json<TutorResponse>();
    expect(body.recognizedTranscript).toBe(
      'Why does vertical velocity vanish at the top of the arc?',
    );
    expect(body.baseRevision).toBe(7);

    // Ensure telemetry records token counts & action without raw audio or API key
    expect(telemetryEvents).toHaveLength(1);
    const serializedTelemetry = JSON.stringify(telemetryEvents);
    expect(serializedTelemetry).not.toContain(SAMPLE_AUDIO_BASE64);
    expect(serializedTelemetry).not.toContain('AIzaSyTestSecretKeyDoNotLeak987654321');
  });

  it('rejects unsupported MIME types and invalid base64 on POST /api/tutor/voice with 400', async () => {
    const app = createApp({
      config: loadServerConfig(
        { NODE_ENV: 'test', GEMINI_API_KEY: 'test-key' },
        { dotEnvPath: false },
      ),
    });

    const badMimeRes = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/voice',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...createVoiceRequest(),
        mimeType: 'audio/flac',
      }),
    });
    expect(badMimeRes.status).toBe(400);
    expect(badMimeRes.json<ApiErrorEnvelope>().error.code).toBe('VALIDATION_ERROR');

    // Valid regex chars ('AAAA===') that fail strict base64 padding check
    const badPaddingRes = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/voice',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...createVoiceRequest(),
        audioBase64: 'AAAAAAAAAAAAAAAAA===',
      }),
    });
    expect(badPaddingRes.status).toBe(400);
    expect(badPaddingRes.json<ApiErrorEnvelope>().error.code).toBe('VALIDATION_ERROR');
  });

  it('synthesizes RIFF WAV audio on POST /api/tutor/speech and falls back cleanly on TTS failure or missing key', async () => {
    const rawPcm = Buffer.alloc(120, 0x11);
    let shouldFailTts = false;

    const mockClient: GenAIModelsClient = {
      async generateContent(params): Promise<GenAIClientResponse> {
        if (shouldFailTts) {
          throw new Error('TTS quota exceeded for AIzaSySecretKey99999999999999999999');
        }
        expect(params.model).toBe('gemini-2.5-flash-preview-tts');
        return {
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  {
                    inlineData: {
                      data: rawPcm.toString('base64'),
                      mimeType: 'audio/L16;codec=pcm;rate=24000',
                    },
                  },
                ],
              },
            },
          ],
        };
      },
    };

    const configuredApp = createApp({
      config: loadServerConfig(
        { NODE_ENV: 'test', GEMINI_API_KEY: 'test-key' },
        { dotEnvPath: false },
      ),
      genaiClient: mockClient,
    });

    // 1. Successful PCM -> WAV synthesis
    const okRes = await sendHttpRequest(configuredApp, {
      method: 'POST',
      path: '/api/tutor/speech',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: 'req-speech-1',
        text: 'Horizontal velocity remains constant in ideal vacuum.',
      }),
    });
    expect(okRes.status).toBe(200);
    const speechPayload = okRes.json<SpeechSynthesisResponse>();
    expect(speechPayload.available).toBe(true);
    expect(speechPayload.fallbackToBrowserSpeech).toBe(false);
    expect(speechPayload.mimeType).toBe('audio/wav');
    expect(isAlreadyRiffWav(Buffer.from(speechPayload.audioBase64!, 'base64'))).toBe(true);

    // 2. Upstream TTS failure -> graceful HTTP 200 browser fallback without failing or leaking secret
    shouldFailTts = true;
    const failRes = await sendHttpRequest(configuredApp, {
      method: 'POST',
      path: '/api/tutor/speech',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: 'req-speech-2',
        text: 'Fallback test.',
      }),
    });
    expect(failRes.status).toBe(200);
    expect(failRes.rawBody).not.toContain('AIzaSySecretKey');
    expect(failRes.json<SpeechSynthesisResponse>()).toEqual({
      requestId: 'req-speech-2',
      available: false,
      fallbackToBrowserSpeech: true,
    });

    // 3. Unconfigured server -> graceful HTTP 200 browser fallback
    const unconfiguredApp = createApp({
      config: loadServerConfig({ NODE_ENV: 'test', GEMINI_API_KEY: '' }, { dotEnvPath: false }),
    });
    const noKeyRes = await sendHttpRequest(unconfiguredApp, {
      method: 'POST',
      path: '/api/tutor/speech',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: 'req-speech-3',
        text: 'Browser speech synthesis fallback.',
      }),
    });
    expect(noKeyRes.status).toBe(200);
    expect(noKeyRes.json<SpeechSynthesisResponse>()).toEqual({
      requestId: 'req-speech-3',
      available: false,
      fallbackToBrowserSpeech: true,
    });
  });

  it('enforces per-IP rate limits, concurrency caps, AbortController timeouts, and zero secret/stack leakage', async () => {
    const secretKey = 'AIzaSySuperSecretKeyValue1234567890';

    // A. Rate limit check (max 2 requests per window per IP)
    const rateLimitedApp = createApp({
      config: loadServerConfig(
        {
          NODE_ENV: 'production',
          GEMINI_API_KEY: '',
          RATE_LIMIT_MAX_REQUESTS: '2',
          RATE_LIMIT_WINDOW_MS: '60000',
        },
        { dotEnvPath: false },
      ),
    });

    const ipHeaders = {
      'Content-Type': 'application/json',
      'X-Forwarded-For': '203.0.113.42',
    };
    const r1 = await sendHttpRequest(rateLimitedApp, {
      method: 'POST',
      path: '/api/tutor/speech',
      headers: ipHeaders,
      body: JSON.stringify({ requestId: 'rl-1', text: 'One' }),
    });
    const r2 = await sendHttpRequest(rateLimitedApp, {
      method: 'POST',
      path: '/api/tutor/speech',
      headers: ipHeaders,
      body: JSON.stringify({ requestId: 'rl-2', text: 'Two' }),
    });
    const r3 = await sendHttpRequest(rateLimitedApp, {
      method: 'POST',
      path: '/api/tutor/speech',
      headers: ipHeaders,
      body: JSON.stringify({ requestId: 'rl-3', text: 'Three' }),
    });
    const otherIpRes = await sendHttpRequest(rateLimitedApp, {
      method: 'POST',
      path: '/api/tutor/speech',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.7' },
      body: JSON.stringify({ requestId: 'rl-other', text: 'Other IP' }),
    });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.json<ApiErrorEnvelope>().error.code).toBe('RATE_LIMITED');
    expect(otherIpRes.status).toBe(200);

    // B. Concurrency gate check (max 1 concurrent AI request)
    let releaseBlockedTurn: (() => void) | undefined;
    const concurrencyClient: GenAIModelsClient = {
      generateContent(): Promise<GenAIClientResponse> {
        return new Promise((resolve) => {
          releaseBlockedTurn = () =>
            resolve({
              text: JSON.stringify({
                actionType: 'EXPLAIN',
                explanation: 'Completed first turn.',
                suggestedPrompts: ['Next question'],
              }),
            });
        });
      },
    };

    const concurrencyApp = createApp({
      config: loadServerConfig(
        {
          NODE_ENV: 'production',
          GEMINI_API_KEY: secretKey,
          MAX_CONCURRENT_AI_REQUESTS: '1',
        },
        { dotEnvPath: false },
      ),
      genaiClient: concurrencyClient,
    });

    const baseBody = {
      requestId: 'req-conc-1',
      trigger: 'user_question',
      message: 'Explain range.',
      context: {
        experimentRevision: 1,
        currentConfig: DEFAULT_PROJECTILE_CONFIG,
        simulationTimeSec: 0,
        visualization: DEFAULT_VISUALIZATION_PREFERENCES,
      },
      history: [],
    };

    const inFlightPromise = sendHttpRequest(concurrencyApp, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(baseBody),
    });

    // Give the event loop a tick so the first request acquires the concurrency gate
    await new Promise((resolve) => setTimeout(resolve, 15));

    const secondRes = await sendHttpRequest(concurrencyApp, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...baseBody, requestId: 'req-conc-2' }),
    });
    expect(secondRes.status).toBe(429);
    expect(secondRes.json<ApiErrorEnvelope>().error.code).toBe('CONCURRENCY_LIMIT');

    releaseBlockedTurn?.();
    const firstDone = await inFlightPromise;
    expect(firstDone.status).toBe(200);

    // C. Upstream error & secret/stack-trace sanitization check
    const throwingClient: GenAIModelsClient = {
      async generateContent(): Promise<GenAIClientResponse> {
        throw new Error(`Upstream failed with key=${secretKey}\n    at secretFunction (/app/secret.ts:42:9)`);
      },
    };
    const errorApp = createApp({
      config: loadServerConfig(
        { NODE_ENV: 'production', GEMINI_API_KEY: secretKey },
        { dotEnvPath: false },
      ),
      genaiClient: throwingClient,
    });

    const upstreamErrRes = await sendHttpRequest(errorApp, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...baseBody, requestId: 'req-err-1' }),
    });
    expect(upstreamErrRes.status).toBe(502);
    expect(upstreamErrRes.json<ApiErrorEnvelope>().error.code).toBe('UPSTREAM_AI_ERROR');
    expect(upstreamErrRes.rawBody).not.toContain(secretKey);
    expect(upstreamErrRes.rawBody).not.toContain('secret.ts');
    expect(upstreamErrRes.rawBody).not.toContain('at ');

    // D. Upstream timeout AbortController check
    let sawAbortSignal = false;
    const hangingClient: GenAIModelsClient = {
      generateContent(params): Promise<GenAIClientResponse> {
        return new Promise((_resolve, reject) => {
          params.config?.abortSignal?.addEventListener('abort', () => {
            sawAbortSignal = true;
            reject(new Error('Aborted by controller'));
          });
        });
      },
    };
    const timeoutApp = createApp({
      config: loadServerConfig(
        {
          NODE_ENV: 'production',
          GEMINI_API_KEY: secretKey,
          UPSTREAM_TIMEOUT_MS: '500',
        },
        { dotEnvPath: false },
      ),
      genaiClient: hangingClient,
    });

    const timeoutRes = await sendHttpRequest(timeoutApp, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...baseBody, requestId: 'req-timeout-1' }),
    });
    expect(sawAbortSignal).toBe(true);
    expect(timeoutRes.status).toBe(502);
    expect(timeoutRes.json<ApiErrorEnvelope>().error.code).toBe('UPSTREAM_AI_ERROR');
  });
});
