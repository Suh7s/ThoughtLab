import { describe, expect, it } from 'vitest';
import {
  AudioTutorRequestSchema,
  COORDINATE_CONVENTION,
  DEFAULT_FREE_FALL_CONFIG,
  DEFAULT_PROJECTILE_CONFIG,
  DEFAULT_VISUALIZATION_PREFERENCES,
  ExperimentConfigSchema,
  InclinedPlaneParamsSchema,
  TextTutorRequestSchema,
} from '../../src/shared/index.js';

describe('Shared Scientific Contracts & Validation', () => {
  it('enforces right-handed 2D SI coordinate conventions', () => {
    expect(COORDINATE_CONVENTION.unitSystem).toBe('SI');
    expect(COORDINATE_CONVENTION.xAxisDirection).toBe('right_positive_m');
    expect(COORDINATE_CONVENTION.yAxisDirection).toBe('up_positive_m');
    expect(COORDINATE_CONVENTION.defaultGroundPlaneY).toBe(0);
  });

  it('accepts valid P0 projectile and comparative free-fall configurations', () => {
    expect(ExperimentConfigSchema.safeParse(DEFAULT_PROJECTILE_CONFIG).success).toBe(true);
    expect(ExperimentConfigSchema.safeParse(DEFAULT_FREE_FALL_CONFIG).success).toBe(true);
  });

  it('rejects non-finite and out-of-bounds physical parameters', () => {
    const firstObj = DEFAULT_PROJECTILE_CONFIG.params.objects[0]!;
    const nanConfig = {
      ...DEFAULT_PROJECTILE_CONFIG,
      params: {
        ...DEFAULT_PROJECTILE_CONFIG.params,
        objects: [{ ...firstObj, launchSpeedMpS: Number.NaN }],
      },
    };
    const infConfig = {
      ...DEFAULT_PROJECTILE_CONFIG,
      params: { ...DEFAULT_PROJECTILE_CONFIG.params, gravityMpS2: Number.POSITIVE_INFINITY },
    };
    const negativeMassConfig = {
      ...DEFAULT_PROJECTILE_CONFIG,
      params: {
        ...DEFAULT_PROJECTILE_CONFIG.params,
        objects: [{ ...firstObj, massKg: -5 }],
      },
    };

    expect(ExperimentConfigSchema.safeParse(nanConfig).success).toBe(false);
    expect(ExperimentConfigSchema.safeParse(infConfig).success).toBe(false);
    expect(ExperimentConfigSchema.safeParse(negativeMassConfig).success).toBe(false);
  });

  it('enforces kinetic friction <= static friction on inclined plane', () => {
    const invalidFriction = InclinedPlaneParamsSchema.safeParse({
      inclineAngleDeg: 30,
      rampLengthM: 10,
      groundHeightM: 0,
      massKg: 2,
      staticFrictionCoeff: 0.3,
      kineticFrictionCoeff: 0.5,
      initialSpeedAlongRampMpS: 0,
      gravityMpS2: 9.81,
    });
    expect(invalidFriction.success).toBe(false);
  });

  it('validates tutor text and audio requests strictly', () => {
    const validText = TextTutorRequestSchema.safeParse({
      requestId: 'req_0001',
      trigger: 'user_question',
      message: 'Why do heavy and light balls land together in vacuum?',
      context: {
        experimentRevision: 1,
        currentConfig: DEFAULT_FREE_FALL_CONFIG,
        simulationTimeSec: 0,
        visualization: DEFAULT_VISUALIZATION_PREFERENCES,
      },
      history: [],
    });
    expect(validText.success).toBe(true);

    const disallowedAudioMime = AudioTutorRequestSchema.safeParse({
      requestId: 'req_0002',
      trigger: 'user_question',
      audioBase64: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEA',
      mimeType: 'application/x-executable',
      context: {
        experimentRevision: 1,
        currentConfig: DEFAULT_PROJECTILE_CONFIG,
        simulationTimeSec: 0,
        visualization: DEFAULT_VISUALIZATION_PREFERENCES,
      },
      history: [],
    });
    expect(disallowedAudioMime.success).toBe(false);
  });
});
