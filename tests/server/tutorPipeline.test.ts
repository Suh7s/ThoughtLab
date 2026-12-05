import type { GenerateContentParameters } from '@google/genai';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app.js';
import { loadServerConfig } from '../../src/server/config.js';
import type {
  GenAIClientResponse,
  GenAIModelsClient,
} from '../../src/server/services/genaiClient.js';
import {
  DEFAULT_PROJECTILE_CONFIG,
  DEFAULT_VISUALIZATION_PREFERENCES,
  ValidatedGeminiActionSchema,
  type ConversationTurn,
  type TextTutorRequest,
  type TutorResponse,
} from '../../src/shared/index.js';
import { sendHttpRequest } from './httpTestHarness.js';

function createBaseTextRequest(overrides: Partial<TextTutorRequest> = {}): TextTutorRequest {
  return {
    requestId: 'req-tutor-001',
    trigger: 'user_question',
    message: 'What happens if we launch at 60 degrees?',
    context: {
      experimentRevision: 3,
      currentConfig: DEFAULT_PROJECTILE_CONFIG,
      simulationTimeSec: 0.5,
      visualization: DEFAULT_VISUALIZATION_PREFERENCES,
    },
    history: [],
    ...overrides,
  };
}

function extractPromptTextFromCall(call: GenerateContentParameters): string {
  const contents = Array.isArray(call.contents) ? call.contents : [call.contents];
  const first = contents[0] as { parts?: Array<{ text?: string }> } | undefined;
  return first?.parts?.map((p) => p.text ?? '').join('\n') ?? '';
}

describe('Gemini Tutor Pipeline, Two-Step Grounding & All 7 Actions', () => {
  it('runs two-step authoritative recomputation & grounding (maxOutputTokens <= 700) on CREATE_EXPERIMENT', async () => {
    const calls: GenerateContentParameters[] = [];
    const mockClient: GenAIModelsClient = {
      async generateContent(params): Promise<GenAIClientResponse> {
        calls.push(params);
        if (calls.length === 1) {
          return {
            text: JSON.stringify({
              actionType: 'CREATE_EXPERIMENT',
              explanation: 'Initial ungrounded draft before physics solver.',
              suggestedPrompts: ['Draft prompt'],
              resetPlayback: true,
              proposedExperiment: {
                familyId: 'comparative_free_fall',
                title: 'Galileo Drop: 10 kg vs 0.5 kg',
                params: {
                  gravityMpS2: 9.81,
                  groundHeightM: 0,
                  dragRegime: 'vacuum',
                  airDensityKgM3: 1.225,
                  objects: [
                    {
                      id: 'heavy',
                      label: '10 kg Iron Ball',
                      colorToken: 'primary',
                      massKg: 10,
                      x0M: -2,
                      y0M: 45,
                      vy0MpS: 0,
                      radiusM: 0.15,
                      dragCoeff: 0.47,
                    },
                    {
                      id: 'light',
                      label: '0.5 kg Wood Sphere',
                      colorToken: 'secondary',
                      massKg: 0.5,
                      x0M: 2,
                      y0M: 45,
                      vy0MpS: 0,
                      radiusM: 0.15,
                      dragCoeff: 0.47,
                    },
                  ],
                },
              },
            }),
            usageMetadata: {
              promptTokenCount: 220,
              candidatesTokenCount: 95,
              totalTokenCount: 315,
            },
          };
        }

        return {
          text: JSON.stringify({
            explanation:
              'Grounded in authoritative SI results: both the 10 kg and 0.5 kg spheres accelerate at -9.81 m/s^2 in vacuum from y0 = 45 m.',
            keyInsight: 'Vacuum gravitational acceleration is independent of mass, while weight F_g = mg scales 20x.',
            suggestedPrompts: [
              'Switch dragRegime to quadratic_air_drag to see mass-to-area divergence.',
              'Lower gravity to Moon (1.62 m/s^2).',
            ],
          }),
          usageMetadata: {
            promptTokenCount: 180,
            candidatesTokenCount: 60,
            totalTokenCount: 240,
          },
        };
      },
    };

    const app = createApp({
      config: loadServerConfig(
        { NODE_ENV: 'test', GEMINI_API_KEY: 'test-key-not-logged' },
        { dotEnvPath: false },
      ),
      genaiClient: mockClient,
    });

    const reqPayload = createBaseTextRequest({
      message: 'Set up a Galileo free-fall drop comparing a 10 kg iron ball and 0.5 kg sphere from 45 m.',
    });

    const res = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqPayload),
    });

    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.config?.responseMimeType).toBe('application/json');
    expect(calls[1]?.config?.responseMimeType).toBe('application/json');
    expect(calls[1]?.config?.maxOutputTokens).toBeLessThanOrEqual(700);

    // Verify Call #2 received the authoritative server-computed measurements for comparative_free_fall
    const groundingPrompt = extractPromptTextFromCall(calls[1]!);
    expect(groundingPrompt).toContain('"familyId":"comparative_free_fall"');
    expect(groundingPrompt).toContain('"authoritativeMeasurements"');

    const body = res.json<TutorResponse>();
    expect(ValidatedGeminiActionSchema.safeParse(body.action).success).toBe(true);
    expect(body.baseRevision).toBe(3);
    expect(body.simulationCoverage).toBe('simulated');
    expect(body.action.type).toBe('CREATE_EXPERIMENT');
    if (body.action.type === 'CREATE_EXPERIMENT') {
      expect(body.action.resetPlayback).toBe(true);
      expect(body.action.config.familyId).toBe('comparative_free_fall');
    }
    expect(body.authoritativeConfig.familyId).toBe('comparative_free_fall');
    expect(body.authoritativeMeasurements.familyId).toBe('comparative_free_fall');
    // Both 10 kg and 0.5 kg spheres dropped from 45 m in vacuum have identical impactTimeSec = sqrt(2*45/9.81) ~= 3.0289 s
    expect(body.authoritativeMeasurements.objectSummaries).toHaveLength(2);
    expect(body.authoritativeMeasurements.objectSummaries[0]?.impactTimeSec).toBeCloseTo(
      Math.sqrt(90 / 9.81),
      3,
    );
    expect(body.authoritativeMeasurements.objectSummaries[1]?.impactTimeSec).toBeCloseTo(
      Math.sqrt(90 / 9.81),
      3,
    );
    expect(body.explanation).toContain('Grounded in authoritative SI results');
    expect(body.keyInsight).toContain('independent of mass');
    // Token usage summed across Call #1 and Call #2
    expect(body.tokenUsage).toEqual({
      promptTokens: 400,
      candidateTokens: 155,
      totalTokens: 555,
      model: 'gemini-2.5-flash',
    });
  });

  it('runs two-step recomputation & computes changedFields on UPDATE_EXPERIMENT', async () => {
    const calls: GenerateContentParameters[] = [];
    const mockClient: GenAIModelsClient = {
      async generateContent(params): Promise<GenAIClientResponse> {
        calls.push(params);
        if (calls.length === 1) {
          return {
            text: JSON.stringify({
              actionType: 'UPDATE_EXPERIMENT',
              explanation: 'Updating gravity and launch angle...',
              suggestedPrompts: ['Try Mars gravity'],
              resetPlayback: true,
              proposedExperiment: {
                params: {
                  gravityMpS2: 1.62,
                  objects: [{ id: 'projectile-a', launchAngleDeg: 60 }],
                },
              },
            }),
          };
        }

        return {
          text: JSON.stringify({
            explanation: 'Under Moon gravity (1.62 m/s^2) at 60 degrees, flight time and apex increase dramatically.',
            keyInsight: 'Halving or reducing g stretches both apex height and flight duration inversely with g.',
            suggestedPrompts: ['Compare 30 degrees and 60 degrees on the Moon.'],
          }),
        };
      },
    };

    const app = createApp({
      config: loadServerConfig(
        { NODE_ENV: 'test', GEMINI_API_KEY: 'test-key' },
        { dotEnvPath: false },
      ),
      genaiClient: mockClient,
    });

    const res = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        createBaseTextRequest({ message: 'Switch to Moon gravity and launch at 60 degrees.' }),
      ),
    });

    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.config?.maxOutputTokens).toBeLessThanOrEqual(700);

    const body = res.json<TutorResponse>();
    expect(body.action.type).toBe('UPDATE_EXPERIMENT');
    if (body.action.type === 'UPDATE_EXPERIMENT') {
      expect(body.action.changedFields).toContain('params.gravityMpS2');
      expect(body.action.changedFields).toContain('params.objects[0].launchAngleDeg');
      expect(body.action.config.params.gravityMpS2).toBe(1.62);
    }
    expect(body.authoritativeMeasurements.gravityMpS2).toBe(1.62);
    expect(body.explanation).toContain('Moon gravity (1.62 m/s^2)');
  });

  it('preserves explicit launch inputs when the model returns defaults and an oversized title', async () => {
    const app = createApp({
      config: loadServerConfig({ NODE_ENV: 'test', GEMINI_API_KEY: 'test-key' }, { dotEnvPath: false }),
      genaiClient: {
        async generateContent() {
          return { text: JSON.stringify({
            actionType: 'UPDATE_EXPERIMENT', explanation: 'Configuring the launch.',
            proposedExperiment: {
              title: 'Long title '.repeat(20),
              params: { dragRegime: 'vacuum', objects: [{ launchSpeedMpS: 20, y0M: 12 }] },
            },
          }) };
        },
      },
    });
    const res = await sendHttpRequest(app, {
      method: 'POST', path: '/api/tutor/turn', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createBaseTextRequest({ message: 'Launch a ball at 37 m/s from 12 m with air drag enabled.' })),
    });
    const body = res.json<TutorResponse>();
    expect(body.action.type).toBe('UPDATE_EXPERIMENT');
    expect(body.authoritativeConfig.title.length).toBeLessThanOrEqual(120);
    expect(body.authoritativeMeasurements.dragRegime).toBe('quadratic_air_drag');
    expect(body.authoritativeMeasurements.objectSummaries[0]?.launchSpeedMpS).toBeCloseTo(37);
  });

  it('uses a single Gemini call for EXPLAIN and parameter_change (including before/after diff)', async () => {
    const calls: GenerateContentParameters[] = [];
    const mockClient: GenAIModelsClient = {
      async generateContent(params): Promise<GenAIClientResponse> {
        calls.push(params);
        return {
          text: JSON.stringify({
            actionType: 'EXPLAIN',
            explanation:
              'Doubling mass from 2 kg to 4 kg doubles gravitational weight F_g = mg and kinetic energy while keeping vacuum flight time unchanged.',
            keyInsight: 'Gravitational and inertial mass cancel in F = ma = mg.',
            suggestedPrompts: ['Turn on quadratic air drag to break mass cancellation.'],
          }),
        };
      },
    };

    const app = createApp({
      config: loadServerConfig(
        { NODE_ENV: 'test', GEMINI_API_KEY: 'test-key' },
        { dotEnvPath: false },
      ),
      genaiClient: mockClient,
    });

    const heavierConfig: typeof DEFAULT_PROJECTILE_CONFIG = {
      ...DEFAULT_PROJECTILE_CONFIG,
      params: {
        ...DEFAULT_PROJECTILE_CONFIG.params,
        objects: [
          {
            ...DEFAULT_PROJECTILE_CONFIG.params.objects[0]!,
            massKg: 4,
          },
        ],
      },
    };

    // Bounded history check: pass 12 turns, verify only last 10 are sent to Gemini
    const twelveTurns: ConversationTurn[] = Array.from({ length: 12 }, (_, idx) => ({
      role: idx % 2 === 0 ? 'user' : 'tutor',
      text: `History turn #${idx + 1}`,
      modality: 'text',
      experimentRevision: idx,
      timestampIso: '2026-12-05T03:50:00Z',
    }));

    const res = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        createBaseTextRequest({
          trigger: 'parameter_change',
          message: 'Committed parameter change: massKg 2 -> 4',
          history: twelveTurns,
          context: {
            experimentRevision: 4,
            currentConfig: heavierConfig,
            previousCommittedConfig: DEFAULT_PROJECTILE_CONFIG,
            changedParameterSummary: ['massKg: 2 kg -> 4 kg'],
            simulationTimeSec: 1.0,
            visualization: DEFAULT_VISUALIZATION_PREFERENCES,
          },
        }),
      ),
    });

    expect(res.status).toBe(200);
    // Single-call guarantee!
    expect(calls).toHaveLength(1);

    const promptSent = extractPromptTextFromCall(calls[0]!);
    expect(promptSent).toContain('"parameterChangeContext"');
    expect(promptSent).toContain('"previousAuthoritativeMeasurements"');
    // Authoritative 20 m/s @ 45 deg benchmark metrics (~40.7747 m range, ~10.1937 m apex, ~2.8832 s flight)
    expect(promptSent).toContain('40.7747');
    expect(promptSent).toContain('10.1937');
    expect(promptSent).toContain('2.8832');
    expect(promptSent).toContain('massKg: 2 -> 4');
    // History bounded to last 10 turns (turns #1 and #2 dropped, #3 through #12 kept)
    expect(promptSent).not.toContain('History turn #1"');
    expect(promptSent).not.toContain('History turn #2"');
    expect(promptSent).toContain('History turn #3"');
    expect(promptSent).toContain('History turn #12"');

    const body = res.json<TutorResponse>();
    expect(body.action).toEqual({ type: 'EXPLAIN' });
    expect(body.baseRevision).toBe(4);
  });

  it('supports single-call SET_VISUALIZATION, SEEK_TIME, CLARIFY, and UNSUPPORTED_SIMULATION', async () => {
    let mode: 'vis' | 'seek' | 'clarify' | 'unsupported' | 'unimplemented_family' = 'vis';
    let callCount = 0;

    const mockClient: GenAIModelsClient = {
      async generateContent(): Promise<GenAIClientResponse> {
        callCount += 1;
        if (mode === 'vis') {
          return {
            text: JSON.stringify({
              actionType: 'SET_VISUALIZATION',
              explanation: 'Switched to the mechanical energy plot and enabled force vectors.',
              suggestedPrompts: ['Step through apex'],
              visualizationPatch: {
                showForceVectors: true,
                activeGraph: 'energy_vs_time',
              },
            }),
          };
        }
        if (mode === 'seek') {
          return {
            text: JSON.stringify({
              actionType: 'SEEK_TIME',
              explanation: 'Jumped to t = 1.44 s near trajectory apex where v_y crosses zero.',
              suggestedPrompts: ['Inspect vertical acceleration at apex'],
              seekTimeSec: 1.44,
              autoPlay: false,
            }),
          };
        }
        if (mode === 'clarify') {
          return {
            text: JSON.stringify({
              actionType: 'CLARIFY',
              explanation: 'Which planet would you like to simulate?',
              clarifyingQuestion: 'Would you like Moon (1.62 m/s^2), Mars (3.72 m/s^2), or Jupiter (24.79 m/s^2)?',
              suggestedPrompts: ['Moon gravity', 'Mars gravity'],
            }),
          };
        }
        if (mode === 'unsupported') {
          return {
            text: JSON.stringify({
              actionType: 'UNSUPPORTED_SIMULATION',
              explanation:
                'Quantum tunneling describes wavefunction penetration through a potential barrier. Note: ThoughtLab currently simulates classical ballistic and free-fall mechanics, so your canvas simulation was not changed.',
              suggestedPrompts: ['Explore energy conservation in projectile motion'],
              unsupportedSimulation: {
                requestedTopic: 'Quantum tunneling through a 1D barrier',
                reason: 'Quantum wave mechanics is outside classical Newtonian kinematics.',
                closestSupportedFamilyId: 'projectile_motion',
              },
            }),
          };
        }
        // 'unimplemented_family': model tries to create 'inclined_plane' before P1 is implemented
        return {
          text: JSON.stringify({
            actionType: 'CREATE_EXPERIMENT',
            explanation: 'On an inclined plane, acceleration along the ramp is g(sin(alpha) - mu_k cos(alpha)).',
            suggestedPrompts: ['Try projectile launch angle comparison instead'],
            proposedExperiment: {
              familyId: 'inclined_plane',
              title: 'Block on 30-Degree Ramp',
              params: {
                inclineAngleDeg: 30,
                rampLengthM: 10,
                groundHeightM: 0,
                massKg: 2,
                staticFrictionCoeff: 0.4,
                kineticFrictionCoeff: 0.3,
                initialSpeedAlongRampMpS: 0,
                gravityMpS2: 9.81,
              },
            },
          }),
        };
      },
    };

    const app = createApp({
      config: loadServerConfig(
        { NODE_ENV: 'test', GEMINI_API_KEY: 'test-key' },
        { dotEnvPath: false },
      ),
      genaiClient: mockClient,
    });

    // 1. SET_VISUALIZATION
    mode = 'vis';
    callCount = 0;
    const visRes = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createBaseTextRequest({ message: 'Show the energy graph.' })),
    });
    expect(visRes.status).toBe(200);
    expect(callCount).toBe(1);
    expect(visRes.json<TutorResponse>().action).toEqual({
      type: 'SET_VISUALIZATION',
      visualizationPatch: { showForceVectors: true, activeGraph: 'energy_vs_time' },
    });

    // 2. SEEK_TIME
    mode = 'seek';
    callCount = 0;
    const seekRes = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createBaseTextRequest({ message: 'Pause at apex.' })),
    });
    expect(seekRes.status).toBe(200);
    expect(callCount).toBe(1);
    const seekBody = seekRes.json<TutorResponse>();
    expect(seekBody.action).toEqual({
      type: 'SEEK_TIME',
      timeSec: expect.any(Number),
      autoPlay: false,
    });

    // 3. CLARIFY
    mode = 'clarify';
    callCount = 0;
    const clarifyRes = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createBaseTextRequest({ message: 'Change to another planet.' })),
    });
    expect(clarifyRes.status).toBe(200);
    expect(callCount).toBe(1);
    expect(clarifyRes.json<TutorResponse>().action.type).toBe('CLARIFY');

    // 4. Explicit UNSUPPORTED_SIMULATION
    mode = 'unsupported';
    callCount = 0;
    const unsupRes = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createBaseTextRequest({ message: 'Simulate quantum tunneling.' })),
    });
    expect(unsupRes.status).toBe(200);
    expect(callCount).toBe(1);
    const unsupBody = unsupRes.json<TutorResponse>();
    expect(unsupBody.simulationCoverage).toBe('conceptual_only');
    expect(unsupBody.action).toEqual({
      type: 'UNSUPPORTED_SIMULATION',
      requestedTopic: 'Quantum tunneling through a 1D barrier',
      reason: 'Quantum wave mechanics is outside classical Newtonian kinematics.',
      closestSupportedFamilyId: 'projectile_motion',
    });
    expect(unsupBody.authoritativeConfig).toEqual(DEFAULT_PROJECTILE_CONFIG);

    // 5. Unimplemented P1 family ('inclined_plane' when status !== 'implemented') transparently degrades
    mode = 'unimplemented_family';
    callCount = 0;
    const unimpRes = await sendHttpRequest(app, {
      method: 'POST',
      path: '/api/tutor/turn',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createBaseTextRequest({ message: 'Simulate a block on a 30 deg ramp.' })),
    });
    expect(unimpRes.status).toBe(200);
    const unimpBody = unimpRes.json<TutorResponse>();
    if (unimpBody.action.type === 'UNSUPPORTED_SIMULATION') {
      expect(unimpBody.simulationCoverage).toBe('conceptual_only');
      expect(unimpBody.authoritativeConfig).toEqual(DEFAULT_PROJECTILE_CONFIG);
      expect(callCount).toBe(1);
    } else {
      // If @physics later promotes inclined_plane to status === 'implemented', it validly creates it
      expect(unimpBody.action.type).toBe('CREATE_EXPERIMENT');
    }
  });

  it('safely rejects hallucinated model JSON and out-of-range physics patches without crashing or mutating state', async () => {
    const payloads = [
      // 1. Truncated/malformed JSON
      '{not valid json',
      // 2. Hallucinated action / arbitrary code field rejected by .strict()
      JSON.stringify({
        actionType: 'EXPLAIN',
        explanation: 'Injected extra key',
        suggestedPrompts: [],
        evalCode: 'window.alert(1)',
      }),
      // 3. Out-of-range physics patch (launchSpeedMpS > 250 and negative massKg)
      JSON.stringify({
        actionType: 'UPDATE_EXPERIMENT',
        explanation: 'Setting supersonic negative mass!',
        suggestedPrompts: [],
        proposedExperiment: {
          params: {
            objects: [{ id: 'projectile-a', launchSpeedMpS: 99999, massKg: -10 }],
          },
        },
      }),
      // 4. Object below groundHeightM (y0M = -5 when groundHeightM = 0)
      JSON.stringify({
        actionType: 'CREATE_EXPERIMENT',
        explanation: 'Subterranean launch!',
        suggestedPrompts: [],
        proposedExperiment: {
          familyId: 'projectile_motion',
          title: 'Underground Launch',
          params: {
            groundHeightM: 0,
            objects: [{ id: 'p1', label: 'P1', colorToken: 'primary', y0M: -5, launchSpeedMpS: 20, launchAngleDeg: 45, massKg: 1 }],
          },
        },
      }),
    ];

    let idx = 0;
    const mockClient: GenAIModelsClient = {
      async generateContent(): Promise<GenAIClientResponse> {
        const text = payloads[idx] ?? '{}';
        idx += 1;
        return { text };
      },
    };

    const app = createApp({
      config: loadServerConfig(
        { NODE_ENV: 'test', GEMINI_API_KEY: 'test-key' },
        { dotEnvPath: false },
      ),
      genaiClient: mockClient,
    });

    for (let i = 0; i < payloads.length; i += 1) {
      const res = await sendHttpRequest(app, {
        method: 'POST',
        path: '/api/tutor/turn',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(createBaseTextRequest({ requestId: `req-invalid-${i}` })),
      });

      expect(res.status).toBe(200);
      const body = res.json<TutorResponse>();
      expect(body.action.type).toBe('CLARIFY');
      // Original config is strictly preserved untouched!
      expect(body.authoritativeConfig).toEqual(DEFAULT_PROJECTILE_CONFIG);
      expect(res.rawBody).not.toContain('window.alert');
    }
  });
});
