import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FREE_FALL_CONFIG,
  DEFAULT_PROJECTILE_CONFIG,
  DEFAULT_VISUALIZATION_PREFERENCES,
  ExperimentConfigSchema,
  TextTutorRequestSchema,
  evaluateExperimentAtTime,
  type ExperimentConfig,
  type TutorResponse,
} from '../../src/shared/index.js';
import { App } from '../../src/client/App';
import { deriveVoiceUiState } from '../../src/client/components/QuestionComposerBar';
import {
  guardAcquiredMediaStream,
  stopAllMediaStreamTracks,
} from '../../src/client/hooks/useVoiceRecorder';
import {
  MAX_CONVERSATION_HISTORY,
  computeChangedParameterSummary,
  createInitialLabState,
  labReducer,
  sanitizeExperimentConfig,
  shouldAcceptTutorResponse,
} from '../../src/client/state/labReducer';
import { EXPERIMENT_PRESETS } from '../../src/client/state/presets';
import {
  VECTOR_COLORS,
  buildRenderedVectorArrows,
  computeDistinctVectorScales,
  resolveNonOverlappingLabels,
} from '../../src/client/visualization/vectorScaling';
import { createWorldViewport } from '../../src/client/visualization/viewport';

function makeMockTutorResponse(
  overrides: Partial<TutorResponse> & Pick<TutorResponse, 'requestId' | 'baseRevision' | 'action'>,
  config: ExperimentConfig = DEFAULT_PROJECTILE_CONFIG,
): TutorResponse {
  return {
    requestId: overrides.requestId,
    baseRevision: overrides.baseRevision,
    explanation: overrides.explanation ?? 'Authoritative SI physics explanation.',
    keyInsight: overrides.keyInsight ?? 'Horizontal and vertical motions evolve independently.',
    suggestedPrompts: overrides.suggestedPrompts ?? ['What happens at the apex?'],
    action: overrides.action,
    authoritativeConfig: overrides.authoritativeConfig ?? config,
    authoritativeMeasurements:
      overrides.authoritativeMeasurements ?? evaluateExperimentAtTime(config, 0),
    simulationCoverage: overrides.simulationCoverage ?? 'simulated',
    ...(overrides.recognizedTranscript
      ? { recognizedTranscript: overrides.recognizedTranscript }
      : {}),
  };
}

describe('ThoughtLab Client State, Stale-Revision Guard & Action Reducer', () => {
  it('validates all quick-discovery presets against strict ExperimentConfigSchema', () => {
    expect(EXPERIMENT_PRESETS.length).toBeGreaterThanOrEqual(4);
    for (const preset of EXPERIMENT_PRESETS) {
      const parsed = ExperimentConfigSchema.safeParse(preset.config);
      expect(parsed.success).toBe(true);
    }
  });

  it('updates local preview without incrementing revision, and increments revision only on meaningful commit', () => {
    const initial = createInitialLabState(DEFAULT_PROJECTILE_CONFIG);
    expect(initial.experimentRevision).toBe(1);

    const previewedConfig: ExperimentConfig = {
      ...DEFAULT_PROJECTILE_CONFIG,
      params: {
        ...DEFAULT_PROJECTILE_CONFIG.params,
        objects: [
          {
            ...DEFAULT_PROJECTILE_CONFIG.params.objects[0]!,
            launchAngleDeg: 60,
          },
        ],
      },
    };

    const afterPreview = labReducer(initial, {
      type: 'PREVIEW_CONFIG',
      config: previewedConfig,
    });
    expect(afterPreview.experimentRevision).toBe(1);
    expect(afterPreview.committedConfig).toEqual(DEFAULT_PROJECTILE_CONFIG);
    expect(afterPreview.activeConfig).toEqual(previewedConfig);

    const afterCommit = labReducer(afterPreview, {
      type: 'COMMIT_CONFIG',
    });
    expect(afterCommit.experimentRevision).toBe(2);
    expect(afterCommit.previousCommittedConfig).toEqual(DEFAULT_PROJECTILE_CONFIG);
    expect(afterCommit.committedConfig).toEqual(previewedConfig);
    expect(afterCommit.changedParameterSummary).toContain('angle: 45 -> 60 deg');

    // Committing identical config is a no-op and does not bump revision
    const afterRedundantCommit = labReducer(afterCommit, {
      type: 'COMMIT_CONFIG',
    });
    expect(afterRedundantCommit.experimentRevision).toBe(2);
  });

  it('keeps the original run through live edits and commits until the learner replaces it', () => {
    const earth = createInitialLabState();
    const moon = { ...DEFAULT_PROJECTILE_CONFIG, params: { ...DEFAULT_PROJECTILE_CONFIG.params, gravityMpS2: 1.62 } };
    const mars = { ...moon, params: { ...moon.params, gravityMpS2: 3.72 } };
    const preview = labReducer(earth, { type: 'PREVIEW_CONFIG', config: moon });
    const committed = labReducer(preview, { type: 'COMMIT_CONFIG' });
    const edited = labReducer(committed, { type: 'COMMIT_CONFIG', config: mars });
    expect(preview.originalConfig).toBe(earth.activeConfig);
    expect(edited.originalConfig).toBe(earth.activeConfig);
    expect(edited.previousCommittedConfig?.params.gravityMpS2).toBe(1.62);
    const rebased = labReducer(edited, { type: 'SET_ORIGINAL' });
    expect(rebased.originalConfig).toBe(edited.activeConfig);
    expect(rebased.experimentRevision).toBe(edited.experimentRevision);
    const switched = labReducer(rebased, { type: 'SWITCH_FAMILY', familyId: 'comparative_free_fall' });
    expect(switched.originalConfig).toBe(switched.activeConfig);
  });

  it('rejects stale TutorResponses whose baseRevision is older than active committed revision', () => {
    expect(
      shouldAcceptTutorResponse({ requestId: 'req-1', baseRevision: 1 }, 2, 'req-2'),
    ).toBe(false);
    expect(
      shouldAcceptTutorResponse({ requestId: 'req-1', baseRevision: 2 }, 2, 'req-2'),
    ).toBe(false);
    expect(
      shouldAcceptTutorResponse({ requestId: 'req-2', baseRevision: 2 }, 2, 'req-2'),
    ).toBe(true);

    // Verify reducer ignores arriving stale response when user has already committed rev #2
    let state = createInitialLabState(DEFAULT_PROJECTILE_CONFIG);
    state = labReducer(state, {
      type: 'TUTOR_REQUEST_STARTED',
      requestId: 'req-old',
    });
    // User commits a new gravity value (Moon) -> advances revision to 2
    const moonConfig: ExperimentConfig = {
      ...DEFAULT_PROJECTILE_CONFIG,
      params: { ...DEFAULT_PROJECTILE_CONFIG.params, gravityMpS2: 1.62 },
    };
    state = labReducer(state, { type: 'COMMIT_CONFIG', config: moonConfig });
    expect(state.experimentRevision).toBe(2);

    const staleResponse = makeMockTutorResponse(
      {
        requestId: 'req-old',
        baseRevision: 1,
        explanation: 'Outdated Earth explanation',
        action: {
          type: 'UPDATE_EXPERIMENT',
          config: DEFAULT_PROJECTILE_CONFIG,
          changedFields: ['gravityMpS2'],
          resetPlayback: true,
        },
      },
      DEFAULT_PROJECTILE_CONFIG,
    );

    const afterStale = labReducer(state, {
      type: 'TUTOR_RESPONSE_RECEIVED',
      response: staleResponse,
      modality: 'text',
      trigger: 'parameter_change',
      timestampIso: '2026-12-05T12:00:00.000Z',
    });

    expect(afterStale.experimentRevision).toBe(2);
    expect(afterStale.activeConfig.params.gravityMpS2).toBe(1.62);
    expect(afterStale.feed.some((e) => e.text.includes('Outdated Earth'))).toBe(false);
  });

  it('handles CREATE_EXPERIMENT, UPDATE_EXPERIMENT, SET_VISUALIZATION, SEEK_TIME, and UNSUPPORTED_SIMULATION cleanly', () => {
    let state = createInitialLabState(DEFAULT_PROJECTILE_CONFIG);

    // 1. CREATE_EXPERIMENT switches to comparative_free_fall and resets playback
    state = labReducer(state, { type: 'TUTOR_REQUEST_STARTED', requestId: 'req-create' });
    state = labReducer(state, {
      type: 'TUTOR_RESPONSE_RECEIVED',
      modality: 'text',
      trigger: 'user_question',
      timestampIso: '2026-12-05T12:01:00.000Z',
      response: makeMockTutorResponse(
        {
          requestId: 'req-create',
          baseRevision: state.experimentRevision,
          action: {
            type: 'CREATE_EXPERIMENT',
            config: DEFAULT_FREE_FALL_CONFIG,
            resetPlayback: true,
          },
        },
        DEFAULT_FREE_FALL_CONFIG,
      ),
    });
    expect(state.activeConfig.familyId).toBe('comparative_free_fall');
    expect(state.experimentRevision).toBe(2);
    expect(state.isPlaying).toBe(true);
    expect(state.simulationTimeSec).toBe(0);

    // 2. UPDATE_EXPERIMENT switches dragRegime to quadratic_air_drag
    const dragFreeFall: ExperimentConfig = {
      ...DEFAULT_FREE_FALL_CONFIG,
      params: { ...DEFAULT_FREE_FALL_CONFIG.params, dragRegime: 'quadratic_air_drag' },
    };
    state = labReducer(state, { type: 'TUTOR_REQUEST_STARTED', requestId: 'req-update' });
    state = labReducer(state, {
      type: 'TUTOR_RESPONSE_RECEIVED',
      modality: 'text',
      trigger: 'followup_question',
      timestampIso: '2026-12-05T12:02:00.000Z',
      response: makeMockTutorResponse(
        {
          requestId: 'req-update',
          baseRevision: state.experimentRevision,
          action: {
            type: 'UPDATE_EXPERIMENT',
            config: dragFreeFall,
            changedFields: ['dragRegime: vacuum -> quadratic_air_drag'],
            resetPlayback: true,
          },
        },
        dragFreeFall,
      ),
    });
    expect(state.activeConfig.familyId).toBe('comparative_free_fall');
    if (state.activeConfig.familyId === 'comparative_free_fall') {
      expect(state.activeConfig.params.dragRegime).toBe('quadratic_air_drag');
    }
    expect(state.experimentRevision).toBe(3);
    expect(state.originalConfig).toEqual(DEFAULT_FREE_FALL_CONFIG);

    // 3. SET_VISUALIZATION updates activeGraph and vector toggles
    state = labReducer(state, { type: 'TUTOR_REQUEST_STARTED', requestId: 'req-vis' });
    state = labReducer(state, {
      type: 'TUTOR_RESPONSE_RECEIVED',
      modality: 'text',
      trigger: 'followup_question',
      timestampIso: '2026-12-05T12:03:00.000Z',
      response: makeMockTutorResponse(
        {
          requestId: 'req-vis',
          baseRevision: state.experimentRevision,
          action: {
            type: 'SET_VISUALIZATION',
            visualizationPatch: { activeGraph: 'energy_vs_time', showForceVectors: true },
          },
        },
        dragFreeFall,
      ),
    });
    expect(state.visualization.activeGraph).toBe('energy_vs_time');

    // 4. SEEK_TIME clamps playhead to [0, totalDurationSec]
    state = labReducer(state, { type: 'TUTOR_REQUEST_STARTED', requestId: 'req-seek' });
    state = labReducer(state, {
      type: 'TUTOR_RESPONSE_RECEIVED',
      modality: 'text',
      trigger: 'followup_question',
      timestampIso: '2026-12-05T12:04:00.000Z',
      response: makeMockTutorResponse(
        {
          requestId: 'req-seek',
          baseRevision: state.experimentRevision,
          action: {
            type: 'SEEK_TIME',
            timeSec: 1.25,
            autoPlay: false,
          },
        },
        dragFreeFall,
      ),
    });
    expect(state.simulationTimeSec).toBeCloseTo(1.25, 3);
    expect(state.isPlaying).toBe(false);

    // 5. UNSUPPORTED_SIMULATION preserves active simulation and marks conceptual_only
    const revBeforeUnsupported = state.experimentRevision;
    state = labReducer(state, { type: 'TUTOR_REQUEST_STARTED', requestId: 'req-unsup' });
    state = labReducer(state, {
      type: 'TUTOR_RESPONSE_RECEIVED',
      modality: 'voice',
      trigger: 'followup_question',
      timestampIso: '2026-12-05T12:05:00.000Z',
      response: makeMockTutorResponse(
        {
          requestId: 'req-unsup',
          baseRevision: state.experimentRevision,
          recognizedTranscript: 'Simulate quantum tunneling through a potential barrier',
          explanation: 'Quantum tunneling is governed by the Schrödinger wave equation.',
          simulationCoverage: 'conceptual_only',
          action: {
            type: 'UNSUPPORTED_SIMULATION',
            requestedTopic: 'Quantum Tunneling',
            reason: 'Wavefunction mechanics is outside P0 classical kinematics.',
            closestSupportedFamilyId: 'projectile_motion',
          },
        },
        dragFreeFall,
      ),
    });
    expect(state.experimentRevision).toBe(revBeforeUnsupported);
    expect(state.activeConfig).toEqual(dragFreeFall);
    const lastEntry = state.feed[state.feed.length - 1];
    expect(lastEntry?.simulationCoverage).toBe('conceptual_only');
    expect(lastEntry?.action?.type).toBe('UNSUPPORTED_SIMULATION');
    expect(state.history.length).toBeLessThanOrEqual(MAX_CONVERSATION_HISTORY);

    // 6. EXPLAIN & 7. CLARIFY preserve simulation state while appending grounded turns & bounding history <= 10
    for (let i = 0; i < 8; i += 1) {
      const reqId = `req-follow-${i}`;
      state = labReducer(state, {
        type: 'TUTOR_REQUEST_STARTED',
        requestId: reqId,
        userEntry: {
          text: `Follow-up physics question #${i}`,
          modality: 'text',
          trigger: 'followup_question',
          timestampIso: '2026-12-05T12:06:00.000Z',
        },
      });
      state = labReducer(state, {
        type: 'TUTOR_RESPONSE_RECEIVED',
        modality: 'text',
        trigger: 'followup_question',
        timestampIso: '2026-12-05T12:06:02.000Z',
        response: makeMockTutorResponse(
          {
            requestId: reqId,
            baseRevision: state.experimentRevision,
            explanation: i % 2 === 0 ? 'Grounded explanation.' : 'Let us clarify launch height.',
            action:
              i % 2 === 0
                ? { type: 'EXPLAIN' }
                : { type: 'CLARIFY', clarifyingQuestion: 'Which initial height y0 should we set?' },
          },
          dragFreeFall,
        ),
      });
    }

    expect(state.history.length).toBe(MAX_CONVERSATION_HISTORY);
    const validTurnEnvelope = TextTutorRequestSchema.safeParse({
      requestId: 'req-schema-verify-01',
      trigger: 'followup_question',
      message: 'Verify context & bounded history schema conformance',
      context: {
        experimentRevision: state.experimentRevision,
        currentConfig: state.activeConfig,
        previousCommittedConfig: state.previousCommittedConfig,
        changedParameterSummary: state.changedParameterSummary,
        selectedObjectId: state.selectedObjectId,
        simulationTimeSec: state.simulationTimeSec,
        visualization: state.visualization,
      },
      history: state.history,
    });
    expect(validTurnEnvelope.success).toBe(true);
  });

  it('sanitizes out-of-bounds or below-ground configs into valid schema-compliant configs', () => {
    const dirty: ExperimentConfig = {
      familyId: 'projectile_motion',
      title: 'Cliff Test',
      params: {
        gravityMpS2: 9.81,
        groundHeightM: 15,
        dragRegime: 'vacuum',
        airDensityKgM3: 1.225,
        objects: [
          {
            id: 'p1',
            label: 'Test',
            colorToken: 'primary',
            massKg: 2,
            x0M: 0,
            y0M: 5, // Below groundHeightM = 15!
            launchSpeedMpS: 20,
            launchAngleDeg: 45,
            velocityMode: 'components',
            vx0MpS: 220,
            vy0MpS: 220, // hypot > 250!
          },
        ],
      },
    };

    const sanitized = sanitizeExperimentConfig(dirty);
    expect(ExperimentConfigSchema.safeParse(sanitized).success).toBe(true);
    if (sanitized.familyId === 'projectile_motion') {
      expect(sanitized.params.objects[0]!.y0M).toBeGreaterThanOrEqual(15);
      expect(
        Math.hypot(
          sanitized.params.objects[0]!.vx0MpS ?? 0,
          sanitized.params.objects[0]!.vy0MpS ?? 0,
        ),
      ).toBeLessThanOrEqual(250);
    }
    expect(computeChangedParameterSummary(DEFAULT_PROJECTILE_CONFIG, sanitized).length).toBeGreaterThan(0);
  });
});

describe('Distinct Per-Quantity SI Vector Scaling & Isotropic Viewport', () => {
  it('maintains strictly independent scales for m/s, m/s^2, and N when mass changes', () => {
    const lightMeasurements = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, 0.5);
    const heavyConfig: ExperimentConfig = {
      ...DEFAULT_PROJECTILE_CONFIG,
      params: {
        ...DEFAULT_PROJECTILE_CONFIG.params,
        objects: [
          {
            ...DEFAULT_PROJECTILE_CONFIG.params.objects[0]!,
            massKg: 20, // 10x heavier mass
          },
        ],
      },
    };
    const heavyMeasurements = evaluateExperimentAtTime(heavyConfig, 0.5);

    const lightScales = computeDistinctVectorScales(lightMeasurements);
    const heavyScales = computeDistinctVectorScales(heavyMeasurements);

    // Vacuum kinematics velocity & acceleration scales remain completely unaffected by 10x mass change
    expect(heavyScales.velocityPxPerMpS).toBeCloseTo(lightScales.velocityPxPerMpS, 5);
    expect(heavyScales.accelerationPxPerMpS2).toBeCloseTo(lightScales.accelerationPxPerMpS2, 5);

    // Force scale (px/N) adapts specifically to the 10x larger gravitational weight F_g = mg
    expect(heavyScales.forcePxPerN).toBeCloseTo(lightScales.forcePxPerN / 10, 4);

    // Rendered arrows separate co-linear vertical vectors laterally and honor component toggles
    const arrowsWithComponents = buildRenderedVectorArrows(
      lightMeasurements.vectors,
      lightScales,
      DEFAULT_VISUALIZATION_PREFERENCES,
    );
    const arrowsWithoutComponents = buildRenderedVectorArrows(
      lightMeasurements.vectors,
      lightScales,
      { ...DEFAULT_VISUALIZATION_PREFERENCES, showVectorComponents: false },
    );

    expect(
      arrowsWithComponents.some((a) => a.vector.category === 'velocity_component_x'),
    ).toBe(true);
    expect(
      arrowsWithoutComponents.some((a) => a.vector.category === 'velocity_component_x'),
    ).toBe(false);

    const accelArrow = arrowsWithoutComponents.find(
      (a) => a.vector.category === 'acceleration',
    );
    const gravityArrow = arrowsWithoutComponents.find(
      (a) => a.vector.category === 'gravity_force',
    );
    const netForceArrow = arrowsWithoutComponents.find(
      (a) => a.vector.category === 'net_force',
    );
    expect(accelArrow?.lateralOffsetPx).not.toBe(gravityArrow?.lateralOffsetPx);
    expect(netForceArrow?.lateralOffsetPx).not.toBe(gravityArrow?.lateralOffsetPx);
  });

  it('maps +x right and +y up isotropically with accurate world <-> screen round-trips', () => {
    const measurements = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, 0);
    const vp = createWorldViewport(measurements.worldBounds, 920, 460);

    const originScreen = vp.worldToScreen(0, 0);
    const rightScreen = vp.worldToScreen(10, 0);
    const upScreen = vp.worldToScreen(0, 10);

    expect(rightScreen.u).toBeGreaterThan(originScreen.u);
    expect(upScreen.v).toBeLessThan(originScreen.v); // +y world points UP (smaller screen v)

    // Isotropic scale check: 10 m horizontal == 10 m vertical in pixel length
    expect(rightScreen.u - originScreen.u).toBeCloseTo(originScreen.v - upScreen.v, 5);

    const roundTrip = vp.screenToWorld(rightScreen.u, upScreen.v);
    expect(roundTrip.x).toBeCloseTo(10, 5);
    expect(roundTrip.y).toBeCloseTo(10, 5);
  });

  it('renders full ThoughtLab workstation SSR markup cleanly with real deterministic physics', () => {
    const html = renderToStaticMarkup(createElement(App));
    expect(html).toContain('ThoughtLab');
    expect(html).toContain('Projectile Motion');
    expect(html).toContain('Comparative Free Fall');
    expect(html).toContain('Independent SI scales');
    expect(html).toContain('FBD Inset');
    expect(html).not.toContain('SCHEMATIC FBD');
    expect(html).toContain('Trajectory legend');
    expect(html).toContain('Governing Equations');
    expect(html).toContain('Contextual Gemini Tutor');
    expect(html).toContain('Voice: idle');
  });

  it('encodes semantic colors + non-color stroke/marker shapes, zoom scaling, voice UI states, and collision-free labels', () => {
    const measurements = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, 0.4);
    const scales = computeDistinctVectorScales(measurements);
    const arrows = buildRenderedVectorArrows(
      measurements.vectors,
      scales,
      DEFAULT_VISUALIZATION_PREFERENCES,
    );

    const velArrow = arrows.find((a) => a.vector.category === 'velocity');
    const compArrow = arrows.find((a) => a.vector.category === 'velocity_component_x');
    const accArrow = arrows.find((a) => a.vector.category === 'acceleration');
    const gravArrow = arrows.find((a) => a.vector.category === 'gravity_force');

    expect(velArrow?.colorHex).toBe(VECTOR_COLORS.velocity);
    expect(velArrow?.markerShape).toBe('open_chevron');
    expect(velArrow?.strokePattern).toBe('solid');

    expect(compArrow?.strokePattern).toBe('dashed');
    expect(accArrow?.colorHex).toBe(VECTOR_COLORS.acceleration);
    expect(accArrow?.markerShape).toBe('diamond');
    expect(accArrow?.strokePattern).toBe('dash_dot');

    expect(gravArrow?.colorHex).toBe(VECTOR_COLORS.gravity_force);
    expect(gravArrow?.markerShape).toBe('filled_triangle');

    // Zoom doubles pxPerMeter isotropically
    const vp1 = createWorldViewport(measurements.worldBounds, 860, 446, 1);
    const vp2 = createWorldViewport(measurements.worldBounds, 860, 446, 2);
    expect(vp2.pxPerMeter).toBeCloseTo(vp1.pxPerMeter * 2, 5);

    // Non-overlapping label solver separates co-located candidates cleanly
    const placed = resolveNonOverlappingLabels(
      [
        { id: 'l1', text: 'F_g = 19.62 N', colorHex: '#FB7185', tipX: 200, tipY: 300, preferredDx: 8, preferredDy: 0 },
        { id: 'l2', text: 'a = 9.81 m/s²', colorHex: '#A855F7', tipX: 200, tipY: 300, preferredDx: 8, preferredDy: 0 },
      ],
      { minX: 50, maxX: 800, minY: 20, maxY: 400 },
    );
    expect(placed).toHaveLength(2);
    const [b1, b2] = placed;
    const intersects =
      b1!.x < b2!.x + b2!.width &&
      b1!.x + b1!.width > b2!.x &&
      b1!.y < b2!.y + b2!.height &&
      b1!.y + b1!.height > b2!.y;
    expect(intersects).toBe(false);

    // Voice UI state machine covers idle, listening, processing, speaking, error
    expect(
      deriveVoiceUiState({
        recorderStatus: 'idle',
        recorderError: null,
        tutorLoading: false,
        lastModality: 'text',
        speakingEntryId: null,
      }),
    ).toBe('idle');
    expect(
      deriveVoiceUiState({
        recorderStatus: 'recording',
        recorderError: null,
        tutorLoading: false,
        lastModality: 'voice',
        speakingEntryId: null,
      }),
    ).toBe('listening');
    expect(
      deriveVoiceUiState({
        recorderStatus: 'idle',
        recorderError: null,
        tutorLoading: true,
        lastModality: 'voice',
        speakingEntryId: null,
      }),
    ).toBe('processing');
    expect(
      deriveVoiceUiState({
        recorderStatus: 'idle',
        recorderError: null,
        tutorLoading: false,
        lastModality: 'text',
        speakingEntryId: 'tutor-1',
      }),
    ).toBe('speaking');
    expect(
      deriveVoiceUiState({
        recorderStatus: 'idle',
        recorderError: 'Mic denied',
        tutorLoading: false,
        lastModality: 'voice',
        speakingEntryId: null,
      }),
    ).toBe('error');
  });

  it('immediately stops all MediaStreamTracks when cancelled or unmounted during pending getUserMedia', async () => {
    let trackAStopped = 0;
    let trackBStopped = 0;
    const fakeStream = {
      getTracks: () =>
        [
          {
            stop: () => {
              trackAStopped += 1;
            },
          },
          {
            stop: () => {
              trackBStopped += 1;
            },
          },
        ] as unknown as MediaStreamTrack[],
    };

    // Simulate user cancelling while getUserMedia permission dialog is still pending
    let cancelled = false;
    const pendingPermission = new Promise<typeof fakeStream>((resolve) => {
      setTimeout(() => resolve(fakeStream), 5);
    });
    cancelled = true;
    const resolvedStream = await pendingPermission;
    const guarded = guardAcquiredMediaStream(resolvedStream, cancelled);

    expect(guarded).toBeNull();
    expect(trackAStopped).toBe(1);
    expect(trackBStopped).toBe(1);

    // Active (non-cancelled) acquisition retains stream without stopping tracks prematurely
    const activeGuarded = guardAcquiredMediaStream(fakeStream, false);
    expect(activeGuarded).toBe(fakeStream);
    expect(trackAStopped).toBe(1);

    // Explicit teardown stops all remaining tracks even if one throws
    const resilientStream = {
      getTracks: () =>
        [
          {
            stop: () => {
              throw new Error('synthetic track error');
            },
          },
          {
            stop: () => {
              trackBStopped += 1;
            },
          },
        ] as unknown as MediaStreamTrack[],
    };
    stopAllMediaStreamTracks(resilientStream);
    expect(trackBStopped).toBe(2);
  });
});
