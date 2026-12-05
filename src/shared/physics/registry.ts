import {
  PHYSICAL_CONSTANTS,
  type ExperimentCapability,
  type ExperimentConfig,
  type SimulationMeasurements,
  type VisualizationPreferences,
} from '../contracts.js';

export const DEFAULT_VISUALIZATION_PREFERENCES: VisualizationPreferences = {
  showVelocityVectors: true,
  showAccelerationVectors: true,
  showForceVectors: true,
  showVectorComponents: false,
  showTrajectoryTrail: true,
  showComparisonGhost: false,
  playbackRate: 1,
};

export const DEFAULT_PROJECTILE_CONFIG: Extract<
  ExperimentConfig,
  { familyId: 'projectile_motion' }
> = {
  familyId: 'projectile_motion',
  title: 'Projectile Launch in Uniform Gravity',
  params: {
    launchSpeedMpS: 20,
    launchAngleDeg: 45,
    initialHeightM: 0,
    massKg: 2,
    gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
  },
};

export const DEFAULT_FREE_FALL_CONFIG: Extract<
  ExperimentConfig,
  { familyId: 'comparative_free_fall' }
> = {
  familyId: 'comparative_free_fall',
  title: 'Comparative Free Fall: Heavy Sphere vs. Light Sphere',
  params: {
    initialHeightM: 25,
    gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
    dragRegime: 'vacuum',
    airDensityKgM3: PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
    objectAMassKg: 5,
    objectARadiusM: 0.1,
    objectADragCoeff: 0.47,
    objectAInitialVyMpS: 0,
    objectBMassKg: 0.2,
    objectBRadiusM: 0.1,
    objectBDragCoeff: 0.47,
    objectBInitialVyMpS: 0,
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
      'Mass independence of vacuum kinematics vs. mass dependence of force and energy',
    ],
    modelLimitations: [
      'Neglects aerodynamic drag, Magnus lift, Coriolis effects, and planetary curvature',
      'Treats projectile as a point mass impacting a flat ground plane at y = 0 m',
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
        key: 'initialHeightM',
        label: 'Launch Height',
        symbol: 'y_0',
        unit: 'm',
        min: 0,
        max: 100,
        step: 0.5,
        defaultValue: 0,
        description: 'Initial vertical elevation above y = 0 m ground plane',
      },
      {
        key: 'massKg',
        label: 'Projectile Mass',
        symbol: 'm',
        unit: 'kg',
        min: 0.1,
        max: 100,
        step: 0.1,
        defaultValue: 2,
        description: 'Body mass scaling gravitational force and mechanical energy',
      },
      {
        key: 'gravityMpS2',
        label: 'Gravitational Field',
        symbol: 'g',
        unit: 'm/s^2',
        min: 0.5,
        max: 30,
        step: 0.01,
        defaultValue: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
        description: 'Downward gravitational field magnitude',
      },
    ],
  },
  {
    id: 'comparative_free_fall',
    title: 'Comparative Free Fall',
    tier: 'P0',
    status: 'scaffolded',
    summary:
      'Side-by-side vertical drop of two customizable bodies comparing vacuum equivalence against quadratic aerodynamic drag.',
    supportedPhenomena: [
      'Galilean universality of free fall in vacuum regardless of mass',
      'Terminal velocity and drag deceleration when quadratic air drag is enabled',
      'Force balance between downward weight mg and upward drag',
    ],
    modelLimitations: [
      '1D vertical motion only (no crosswind or tumbling)',
      'Constant air density and constant drag coefficient (high-Reynolds approximation)',
    ],
    parameters: [
      {
        key: 'initialHeightM',
        label: 'Drop Height',
        symbol: 'h_0',
        unit: 'm',
        min: 1,
        max: 200,
        step: 1,
        defaultValue: 25,
        description: 'Shared starting elevation of both objects above y = 0 m',
      },
      {
        key: 'gravityMpS2',
        label: 'Gravitational Field',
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
      'Block dynamics on an angled ramp with static friction threshold, kinetic friction dissipation, and normal/parallel force decomposition.',
    supportedPhenomena: [
      'Angle of repose and static vs. kinetic friction transition',
      'Normal force N = mg cos(alpha) and parallel gravity component mg sin(alpha)',
    ],
    modelLimitations: [
      'Rigid non-rolling block treated as point contact without tipping torque',
      'Coulomb dry friction model independent of sliding speed',
    ],
    parameters: [],
  },
] as const;

/**
 * Scaffold placeholder entrypoint to be implemented with full analytical & RK4
 * solvers by the `physics-engine` worker in Phase 1.
 */
export function computeBaselineMeasurementsStub(
  config: ExperimentConfig,
  sampleTimeSec = 0,
): SimulationMeasurements {
  const clampedTime = Math.max(0, Number.isFinite(sampleTimeSec) ? sampleTimeSec : 0);
  return {
    familyId: config.familyId,
    totalDurationSec: 0,
    sampleTimeSec: clampedTime,
    objects: [],
    vectors: [],
    keyMetrics: [],
    equations: [],
    assumptions: [
      {
        id: 'si_inertial_frame',
        label: 'Inertial Cartesian Frame (SI)',
        description: 'Right-handed 2D frame (+x right, +y up) with ground at y = 0 m.',
        isIdealization: true,
      },
    ],
    worldBounds: {
      minX: 0,
      maxX: 50,
      minY: 0,
      maxY: 30,
    },
  };
}
