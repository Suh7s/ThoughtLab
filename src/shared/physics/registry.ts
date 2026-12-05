import {
  PHYSICAL_CONSTANTS,
  type ExperimentCapability,
  type ExperimentConfig,
  type ExperimentTrajectoryData,
  type SimulationMeasurements,
  type VisualizationPreferences,
} from '../contracts.js';
import {
  type PreparedBallisticExperiment,
  evaluatePreparedBallisticAtTime,
  prepareBallisticExperiment,
  resolveProjectileInitialVelocity,
  samplePreparedBallisticTrajectory,
} from './ballistics.js';
import {
  evaluateInclinedPlaneAtTime,
  generateInclinedPlaneTrajectory,
} from './inclinedPlane.js';
import {
  assertFinite,
  cleanZero,
  cosDeg,
  degToRad,
  radToDeg,
  sinDeg,
} from './math.js';
import {
  type ComparisonPresetId,
  type ExperimentPatchInput,
  applyExperimentPatch,
  createComparisonConfig,
} from './presets.js';

export const DEFAULT_VISUALIZATION_PREFERENCES: VisualizationPreferences = {
  showVelocityVectors: true,
  showAccelerationVectors: true,
  showForceVectors: true,
  showVectorComponents: true,
  showTrajectoryTrail: true,
  showGrid: true,
  playbackRate: 1,
  activeGraph: 'height_vs_time',
};

export const DEFAULT_RAMP_CONFIG: Extract<ExperimentConfig, { familyId: 'inclined_plane' }> = {
  familyId: 'inclined_plane',
  title: 'Friction on a ramp',
  params: {
    inclineAngleDeg: 20, staticFrictionCoeff: 0.5, kineticFrictionCoeff: 0.25,
    initialSpeedAlongRampMpS: 0, rampLengthM: 10, massKg: 2,
    gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2, groundHeightM: 0,
  },
};

export const RAMP_CONTROLS = [
  { key: 'inclineAngleDeg', label: 'Ramp angle', symbol: 'θ', unit: '°', min: 0, max: 85, step: 0.1, defaultValue: 20, description: 'Inclination above horizontal' },
  { key: 'staticFrictionCoeff', label: 'Static friction', symbol: 'μₛ', unit: '', min: 0, max: 2, step: 0.01, defaultValue: 0.5, description: 'Limits friction before motion begins' },
  { key: 'kineticFrictionCoeff', label: 'Kinetic friction', symbol: 'μₖ', unit: '', min: 0, max: 2, step: 0.01, defaultValue: 0.25, description: 'Friction coefficient during sliding' },
] as const;

export const DEFAULT_PROJECTILE_CONFIG: Extract<
  ExperimentConfig,
  { familyId: 'projectile_motion' }
> = {
  familyId: 'projectile_motion',
  title: 'Projectile Launch in Uniform Gravity',
  params: {
    gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
    groundHeightM: 0,
    dragRegime: 'vacuum',
    airDensityKgM3: PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
    objects: [
      {
        id: 'projectile-a',
        label: 'Projectile A',
        colorToken: 'primary',
        massKg: 2,
        x0M: 0,
        y0M: 0,
        launchSpeedMpS: 20,
        launchAngleDeg: 45,
        velocityMode: 'polar',
        radiusM: 0.1,
        dragCoeff: 0.47,
      },
    ],
  },
};

export const DEFAULT_FREE_FALL_CONFIG: Extract<
  ExperimentConfig,
  { familyId: 'comparative_free_fall' }
> = {
  familyId: 'comparative_free_fall',
  title: 'Comparative Free Fall: Heavy Sphere vs. Light Sphere',
  params: {
    gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
    groundHeightM: 0,
    dragRegime: 'vacuum',
    airDensityKgM3: PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
    objects: [
      {
        id: 'body-a',
        label: 'Heavy Sphere (5 kg)',
        colorToken: 'primary',
        massKg: 5,
        x0M: -2,
        y0M: 25,
        vx0MpS: 0,
        vy0MpS: 0,
        radiusM: 0.12,
        dragCoeff: 0.47,
      },
      {
        id: 'body-b',
        label: 'Light Sphere (0.2 kg)',
        colorToken: 'secondary',
        massKg: 0.2,
        x0M: 2,
        y0M: 25,
        vx0MpS: 0,
        vy0MpS: 0,
        radiusM: 0.12,
        dragCoeff: 0.47,
      },
    ],
  },
};

export const SUPPORTED_EXPERIMENT_CAPABILITIES: readonly ExperimentCapability[] = [
  {
    id: 'projectile_motion',
    title: 'Projectile Motion',
    tier: 'P0',
    status: 'implemented',
    summary:
      '2D ballistic trajectory under uniform gravity with live velocity, acceleration, gravitational weight, and optional quadratic air-drag vectors.',
    supportedPhenomena: [
      'Parabolic 2D kinematics and independence of horizontal and vertical motion',
      'Launch angle optimization, apex height, horizontal range, and flight time',
      'Mass independence of vacuum kinematics vs. mass dependence of weight and mechanical energy',
      'Side-by-side multi-projectile comparison and optional quadratic aerodynamic drag',
    ],
    modelLimitations: [
      'Ideal vacuum neglects aerodynamic drag unless quadratic air drag is explicitly enabled',
      'Neglects Magnus spin lift, Coriolis acceleration, and planetary curvature',
    ],
    parameters: [
      {
        key: 'launchSpeedMpS',
        label: 'Launch Speed',
        symbol: 'v_0',
        unit: 'm/s',
        min: 0,
        max: 120,
        step: 0.5,
        defaultValue: 20,
        description: 'Initial speed magnitude at t = 0 s',
      },
      {
        key: 'launchAngleDeg',
        label: 'Launch Angle',
        symbol: '\\theta',
        unit: 'deg',
        min: -90,
        max: 90,
        step: 1,
        defaultValue: 45,
        description: 'Launch angle measured counterclockwise from +x horizontal',
      },
      {
        key: 'y0M',
        label: 'Initial Height',
        symbol: 'y_0',
        unit: 'm',
        min: 0,
        max: 100,
        step: 0.5,
        defaultValue: 0,
        description: 'Initial vertical position y_0 at or above groundHeightM',
      },
      {
        key: 'massKg',
        label: 'Mass',
        symbol: 'm',
        unit: 'kg',
        min: 0.1,
        max: 100,
        step: 0.1,
        defaultValue: 2,
        description: 'Body mass scaling gravitational weight mg and mechanical energy',
      },
      {
        key: 'gravityMpS2',
        label: 'Gravitational Acceleration',
        symbol: 'g',
        unit: 'm/s^2',
        min: 0.5,
        max: 30,
        step: 0.01,
        defaultValue: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
        description: 'Downward gravitational acceleration magnitude',
      },
    ],
  },
  {
    id: 'comparative_free_fall',
    title: 'Comparative Free Fall',
    tier: 'P0',
    status: 'implemented',
    summary:
      'Simultaneous drop or vertical projection of two or more independent bodies under uniform gravity with optional quadratic air drag.',
    supportedPhenomena: [
      'Galilean equivalence of free-fall acceleration and impact time across different masses',
      'Optional quadratic air drag illustrating terminal velocity and mass-to-area effects',
    ],
    modelLimitations: [
      'Treats bodies as non-colliding spheres over a flat horizontal ground plane',
    ],
    parameters: [
      {
        key: 'y0M',
        label: 'Drop Height',
        symbol: 'y_0',
        unit: 'm',
        min: 1,
        max: 200,
        step: 1,
        defaultValue: 25,
        description: 'Initial vertical coordinate above groundHeightM',
      },
      {
        key: 'gravityMpS2',
        label: 'Gravitational Acceleration',
        symbol: 'g',
        unit: 'm/s^2',
        min: 0.5,
        max: 30,
        step: 0.01,
        defaultValue: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
        description: 'Downward gravitational acceleration magnitude',
      },
    ],
  },
  {
    id: 'inclined_plane',
    title: 'Inclined Plane & Friction',
    tier: 'P1',
    status: 'implemented',
    summary:
      'Block dynamics on an angled ramp with static/kinetic friction and orthogonal force decomposition.',
    supportedPhenomena: [
      'Release from rest at the top of the ramp. Static friction holds until tan(angle) exceeds the static coefficient.',
      'Normal force N = mg cos(alpha) and parallel gravity component mg sin(alpha)',
    ],
    modelLimitations: [
      'Release from rest only. The run ends at the foot of the ramp.',
    ],
    parameters: RAMP_CONTROLS,
  },
] as const;

const PREPARED_CACHE_LIMIT = 16;
const preparedBallisticCache = new Map<string, PreparedBallisticExperiment>();

function assertBoundedBallisticInput(
  config: Extract<
    ExperimentConfig,
    { familyId: 'projectile_motion' | 'comparative_free_fall' }
  >,
): void {
  const { gravityMpS2, groundHeightM, airDensityKgM3 } = config.params;
  if (!Number.isFinite(gravityMpS2) || gravityMpS2 < 0.01 || gravityMpS2 > 1000) {
    throw new RangeError(`gravityMpS2 out of supported bounds: ${String(gravityMpS2)}`);
  }
  if (!Number.isFinite(groundHeightM) || groundHeightM < -1000 || groundHeightM > 10_000) {
    throw new RangeError(`groundHeightM out of supported bounds: ${String(groundHeightM)}`);
  }
  if (!Number.isFinite(airDensityKgM3) || airDensityKgM3 < 0 || airDensityKgM3 > 100) {
    throw new RangeError(`airDensityKgM3 out of supported bounds: ${String(airDensityKgM3)}`);
  }
  if (
    config.params.dragRegime !== 'vacuum' &&
    config.params.dragRegime !== 'quadratic_air_drag'
  ) {
    throw new RangeError(`Unsupported dragRegime: ${String(config.params.dragRegime)}`);
  }

  const minObjects = config.familyId === 'comparative_free_fall' ? 2 : 1;
  if (
    !Array.isArray(config.params.objects) ||
    config.params.objects.length < minObjects ||
    config.params.objects.length > 4
  ) {
    throw new RangeError(
      `Experiment "${config.familyId}" requires ${minObjects}..4 objects`,
    );
  }

  for (const obj of config.params.objects) {
    if (!Number.isFinite(obj.massKg) || obj.massKg <= 0 || obj.massKg > 100_000) {
      throw new RangeError(`Object "${obj.id}" massKg out of bounds: ${String(obj.massKg)}`);
    }
    if (!Number.isFinite(obj.x0M) || Math.abs(obj.x0M) > 100_000) {
      throw new RangeError(`Object "${obj.id}" x0M out of bounds: ${String(obj.x0M)}`);
    }
    if (!Number.isFinite(obj.y0M) || obj.y0M < groundHeightM || obj.y0M > 100_000) {
      throw new RangeError(`Object "${obj.id}" y0M out of bounds: ${String(obj.y0M)}`);
    }
    if (
      obj.radiusM !== undefined &&
      (!Number.isFinite(obj.radiusM) || obj.radiusM <= 0 || obj.radiusM > 100)
    ) {
      throw new RangeError(`Object "${obj.id}" radiusM out of bounds: ${String(obj.radiusM)}`);
    }
    if (
      obj.dragCoeff !== undefined &&
      (!Number.isFinite(obj.dragCoeff) || obj.dragCoeff < 0 || obj.dragCoeff > 20)
    ) {
      throw new RangeError(`Object "${obj.id}" dragCoeff out of bounds: ${String(obj.dragCoeff)}`);
    }
    if (
      obj.vx0MpS !== undefined &&
      (!Number.isFinite(obj.vx0MpS) || Math.abs(obj.vx0MpS) > 10_000)
    ) {
      throw new RangeError(`Object "${obj.id}" vx0MpS out of bounds: ${String(obj.vx0MpS)}`);
    }
    if (
      obj.vy0MpS !== undefined &&
      (!Number.isFinite(obj.vy0MpS) || Math.abs(obj.vy0MpS) > 10_000)
    ) {
      throw new RangeError(`Object "${obj.id}" vy0MpS out of bounds: ${String(obj.vy0MpS)}`);
    }
    if ('launchSpeedMpS' in obj) {
      if (
        !Number.isFinite(obj.launchSpeedMpS) ||
        obj.launchSpeedMpS < 0 ||
        obj.launchSpeedMpS > 10_000
      ) {
        throw new RangeError(
          `Object "${obj.id}" launchSpeedMpS out of bounds: ${String(obj.launchSpeedMpS)}`,
        );
      }
      if (
        !Number.isFinite(obj.launchAngleDeg) ||
        obj.launchAngleDeg < -90 ||
        obj.launchAngleDeg > 90
      ) {
        throw new RangeError(
          `Object "${obj.id}" launchAngleDeg out of bounds: ${String(obj.launchAngleDeg)}`,
        );
      }
    }
  }
}

function getPreparedBallisticExperiment(
  config: Extract<
    ExperimentConfig,
    { familyId: 'projectile_motion' | 'comparative_free_fall' }
  >,
): PreparedBallisticExperiment {
  assertBoundedBallisticInput(config);
  const cacheKey = JSON.stringify(config);
  const existing = preparedBallisticCache.get(cacheKey);
  if (existing !== undefined) {
    return existing;
  }

  const prepared = prepareBallisticExperiment(config);
  if (preparedBallisticCache.size >= PREPARED_CACHE_LIMIT) {
    const oldestKey = preparedBallisticCache.keys().next().value;
    if (oldestKey !== undefined) {
      preparedBallisticCache.delete(oldestKey);
    }
  }
  preparedBallisticCache.set(cacheKey, prepared);
  return prepared;
}

/**
 * Computes authoritative instantaneous kinematics, SI vectors, governing equations,
 * assumptions, and whole-flight summaries at `sampleTimeSec`.
 */
export function evaluateExperimentAtTime(
  config: ExperimentConfig,
  sampleTimeSec = 0,
): SimulationMeasurements {
  assertFinite(sampleTimeSec, 'sampleTimeSec');
  if (!config || typeof config !== 'object' || !('familyId' in config)) {
    throw new RangeError('ExperimentConfig must be a valid discriminated config object');
  }

  if (config.familyId === 'inclined_plane') {
    return evaluateInclinedPlaneAtTime(config, sampleTimeSec);
  }

  if (
    config.familyId === 'projectile_motion' ||
    config.familyId === 'comparative_free_fall'
  ) {
    const prepared = getPreparedBallisticExperiment(config);
    return evaluatePreparedBallisticAtTime(prepared, sampleTimeSec);
  }

  throw new RangeError(
    `Unsupported experiment family: ${String((config as { familyId?: unknown }).familyId)}`,
  );
}

/**
 * Generates deterministic trajectory samples across `[0, totalDurationSec]`
 * including exact apex and impact instants for smooth spatial trails and scientific plots.
 */
export function generateExperimentTrajectory(
  config: ExperimentConfig,
  sampleCount = 120,
): ExperimentTrajectoryData {
  assertFinite(sampleCount, 'sampleCount');
  if (!config || typeof config !== 'object' || !('familyId' in config)) {
    throw new RangeError('ExperimentConfig must be a valid discriminated config object');
  }

  if (config.familyId === 'inclined_plane') {
    return generateInclinedPlaneTrajectory(config, sampleCount);
  }

  if (
    config.familyId === 'projectile_motion' ||
    config.familyId === 'comparative_free_fall'
  ) {
    const prepared = getPreparedBallisticExperiment(config);
    const samples = samplePreparedBallisticTrajectory(prepared, sampleCount);
    return {
      config,
      totalDurationSec: prepared.totalDurationSec,
      objectSummaries: prepared.objectSummaries,
      worldBounds: prepared.worldBounds,
      samples,
    };
  }

  throw new RangeError(
    `Unsupported experiment family: ${String((config as { familyId?: unknown }).familyId)}`,
  );
}

/** Backwards-compatible alias kept for server/client integration. */
export const computeBaselineMeasurementsStub = evaluateExperimentAtTime;

export {
  applyExperimentPatch,
  cleanZero,
  cosDeg,
  createComparisonConfig,
  degToRad,
  radToDeg,
  resolveProjectileInitialVelocity,
  sinDeg,
  type ComparisonPresetId,
  type ExperimentPatchInput,
};
