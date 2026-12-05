import {
  PHYSICAL_CONSTANTS,
  type ExperimentCapability,
  type ExperimentConfig,
  type ExperimentTrajectoryData,
  type SimulationMeasurements,
  type VisualizationPreferences,
} from '../contracts.js';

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
    status: 'scaffolded',
    summary:
      '2D ballistic trajectory under uniform gravity with live velocity, acceleration, and gravitational force vectors.',
    supportedPhenomena: [
      'Parabolic 2D kinematics and independence of horizontal and vertical motion',
      'Launch angle optimization, apex height, horizontal range, and flight time',
      'Mass independence of vacuum kinematics vs. mass dependence of weight and mechanical energy',
      'Side-by-side multi-projectile comparison',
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
        min: -45,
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
        description: 'Initial vertical position y_0',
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
    status: 'scaffolded',
    summary:
      'Simultaneous drop or vertical projection of two or more independent bodies under uniform gravity.',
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
    status: 'planned',
    summary:
      'Block dynamics on an angled ramp with static/kinetic friction and orthogonal force decomposition.',
    supportedPhenomena: [
      'Angle of repose and static vs. kinetic friction transition',
      'Normal force N = mg cos(alpha) and parallel gravity component mg sin(alpha)',
    ],
    modelLimitations: [
      'Planned for P1 after complete P0 vertical slice passes verification',
    ],
    parameters: [],
  },
] as const;

/**
 * Canonical shared physics entrypoints.
 * `@physics` replaces these scaffold stubs with full deterministic analytical solvers
 * and exports them from `src/shared/physics/registry.ts` (re-exported via `src/shared/index.ts`).
 * Both `@intelligence` and `@experience` call `evaluateExperimentAtTime` and
 * `generateExperimentTrajectory` directly.
 */
export function evaluateExperimentAtTime(
  config: ExperimentConfig,
  sampleTimeSec = 0,
): SimulationMeasurements {
  const clampedTime = Math.max(0, Number.isFinite(sampleTimeSec) ? sampleTimeSec : 0);
  const gravityMpS2 = config.params.gravityMpS2;
  const groundHeightM = config.params.groundHeightM;
  const dragRegime =
    config.familyId === 'inclined_plane' ? 'vacuum' : config.params.dragRegime;

  return {
    familyId: config.familyId,
    totalDurationSec: 0,
    sampleTimeSec: clampedTime,
    gravityMpS2,
    groundHeightM,
    dragRegime,
    objects: [],
    objectSummaries: [],
    vectors: [],
    keyMetrics: [],
    equations: [],
    assumptions: [
      {
        id: 'si_inertial_frame',
        label: 'Inertial Cartesian Frame (SI)',
        description: 'Right-handed 2D frame (+x right, +y up) with reference ground y = groundHeightM.',
        isIdealization: true,
      },
    ],
    worldBounds: {
      minX: -5,
      maxX: 45,
      minY: groundHeightM,
      maxY: groundHeightM + 25,
      groundHeightM,
    },
  };
}

export function generateExperimentTrajectory(
  config: ExperimentConfig,
  sampleCount = 120,
): ExperimentTrajectoryData {
  const initial = evaluateExperimentAtTime(config, 0);
  const count = Math.max(2, Math.min(600, Math.floor(sampleCount)));
  void count;
  return {
    config,
    totalDurationSec: initial.totalDurationSec,
    objectSummaries: initial.objectSummaries,
    worldBounds: initial.worldBounds,
    samples: [{ timeSec: 0, objects: initial.objects }],
  };
}

/** Backwards-compatible alias for scaffold routes until @intelligence wires full tutor pipeline. */
export const computeBaselineMeasurementsStub = evaluateExperimentAtTime;
