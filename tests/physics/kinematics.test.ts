import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RAMP_CONFIG,
  DEFAULT_FREE_FALL_CONFIG,
  DEFAULT_PROJECTILE_CONFIG,
  DEFAULT_VISUALIZATION_PREFERENCES,
  ExperimentConfigSchema,
  PHYSICAL_CONSTANTS,
  SUPPORTED_EXPERIMENT_CAPABILITIES,
  TutorScientificContextSchema,
  ValidatedGeminiActionSchema,
  applyExperimentPatch,
  computeBaselineMeasurementsStub,
  createComparisonConfig,
  evaluateExperimentAtTime,
  generateExperimentTrajectory,
  type ExperimentConfig,
  type SimulationMeasurements,
} from '../../src/shared/index.js';

function assertDeeplyFinite(value: unknown, path = 'root'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `Non-finite number at ${path}: ${String(value)}`).toBe(
      true,
    );
    expect(Object.is(value, -0), `Negative zero at ${path}`).toBe(false);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertDeeplyFinite(item, `${path}[${index}]`));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      assertDeeplyFinite(v, `${path}.${k}`);
    }
  }
}

describe('P0 Deterministic Projectile & Comparative Free-Fall Physics', () => {
  it('advertises all three runnable experiment families', () => {
    const proj = SUPPORTED_EXPERIMENT_CAPABILITIES.find(
      (c) => c.id === 'projectile_motion',
    );
    const fall = SUPPORTED_EXPERIMENT_CAPABILITIES.find(
      (c) => c.id === 'comparative_free_fall',
    );
    const incline = SUPPORTED_EXPERIMENT_CAPABILITIES.find(
      (c) => c.id === 'inclined_plane',
    );

    expect(proj?.status).toBe('implemented');
    expect(fall?.status).toBe('implemented');
    expect(incline?.status).toBe('implemented');
    expect(computeBaselineMeasurementsStub).toBe(evaluateExperimentAtTime);
  });

  it('holds at the static threshold and slides with kinetic friction above it', () => {
    const run = (angle: number, kinetic: number, t = 1) => evaluateExperimentAtTime({
      ...DEFAULT_RAMP_CONFIG,
      params: { ...DEFAULT_RAMP_CONFIG.params, inclineAngleDeg: angle, kineticFrictionCoeff: kinetic },
    }, t);
    const critical = Math.atan(0.5) * 180 / Math.PI;
    for (const angle of [20, critical]) {
      const held = run(angle, 0.2);
      expect(held.totalDurationSec).toBe(0);
      expect(held.objects[0]!.speedMpS).toBe(0);
      expect(held.vectors.find(v => v.category === 'friction_force')!.magnitude).toBeGreaterThan(0);
    }
    const sliding = run(30, 0.2);
    const a = 9.81 * (0.5 - 0.2 * Math.cos(Math.PI / 6));
    expect(sliding.objects[0]!.speedMpS).toBeCloseTo(a, 8);
    expect(sliding.totalDurationSec).toBeCloseTo(Math.sqrt(20 / a), 8);
    expect(run(30, 0.4).totalDurationSec).toBeGreaterThan(sliding.totalDurationSec);
    expect(run(30, 0.2, sliding.totalDurationSec).objects[0]!.positionM.y).toBeCloseTo(0);
  });

  it('computes exact analytical benchmark for 20 m/s launch at 45 deg under g = 9.81 m/s^2', () => {
    const result = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, 0);
    const summary = result.objectSummaries[0]!;
    const initialObj = result.objects[0]!;

    // R = v0^2 * sin(90 deg) / g = 400 / 9.81 = 40.7747196738... m
    expect(summary.horizontalRangeM).toBeCloseTo(400 / 9.81, 8);
    expect(summary.horizontalRangeM).toBeCloseTo(40.7747, 4);

    // y_max = (v0 * sin 45 deg)^2 / (2g) = 200 / 19.62 = 10.193679918... m
    expect(summary.maxHeightM).toBeCloseTo(200 / 19.62, 8);
    expect(summary.maxHeightM).toBeCloseTo(10.1937, 4);
    expect(summary.maxElevationAboveGroundM).toBeCloseTo(200 / 19.62, 8);

    // t_flight = 2 * v0 * sin 45 deg / g = 2.883208078... s (~2.88 s)
    const expectedFlightTime = (2 * 20 * Math.SQRT1_2) / 9.81;
    expect(summary.impactTimeSec).toBeCloseTo(expectedFlightTime, 9);
    expect(summary.impactTimeSec).toBeCloseTo(2.88, 2);
    expect(summary.apexTimeSec).toBeCloseTo(expectedFlightTime / 2, 9);

    // Weight = m * g = 2 * 9.81 = 19.62 N downward
    expect(summary.weightMagnitudeN).toBeCloseTo(19.62, 8);
    expect(initialObj.weightForceN).toEqual({ x: 0, y: -19.62 });
    expect(initialObj.netForceN).toEqual({ x: 0, y: -19.62 });
    expect(initialObj.accelerationMpS2).toEqual({ x: 0, y: -9.81 });
  });

  it('doubles range, peak height, and flight time when gravity is halved on level ground', () => {
    const earth = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, 0).objectSummaries[0]!;
    const halfGravityConfig = applyExperimentPatch(DEFAULT_PROJECTILE_CONFIG, {
      gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2 / 2, // 4.905 m/s^2
    });
    const halfG = evaluateExperimentAtTime(halfGravityConfig, 0).objectSummaries[0]!;

    expect(halfG.horizontalRangeM / earth.horizontalRangeM).toBeCloseTo(2, 10);
    expect(halfG.maxHeightM / earth.maxHeightM).toBeCloseTo(2, 10);
    expect(halfG.impactTimeSec / earth.impactTimeSec).toBeCloseTo(2, 10);
    expect(halfG.apexTimeSec / earth.apexTimeSec).toBeCloseTo(2, 10);
  });

  it('demonstrates Galilean mass equivalence in vacuum free fall while scaling weight and energy with mass', () => {
    const result = evaluateExperimentAtTime(DEFAULT_FREE_FALL_CONFIG, 0.8);
    expect(result.objects).toHaveLength(2);

    const [heavyState, lightState] = result.objects as [
      SimulationMeasurements['objects'][number],
      SimulationMeasurements['objects'][number],
    ];
    const [heavySum, lightSum] = result.objectSummaries as [
      SimulationMeasurements['objectSummaries'][number],
      SimulationMeasurements['objectSummaries'][number],
    ];

    // 5 kg vs 0.2 kg -> identical acceleration (0, -g), vertical position, velocity, and impact time
    expect(heavyState.massKg).toBe(5);
    expect(lightState.massKg).toBe(0.2);
    expect(heavyState.accelerationMpS2).toEqual({ x: 0, y: -9.81 });
    expect(lightState.accelerationMpS2).toEqual({ x: 0, y: -9.81 });
    expect(heavyState.positionM.y).toBeCloseTo(lightState.positionM.y, 12);
    expect(heavyState.velocityMpS.y).toBeCloseTo(lightState.velocityMpS.y, 12);

    const expectedDropTime = Math.sqrt((2 * 25) / 9.81);
    expect(heavySum.impactTimeSec).toBeCloseTo(expectedDropTime, 10);
    expect(lightSum.impactTimeSec).toBeCloseTo(expectedDropTime, 10);
    expect(heavySum.impactTimeSec).toBe(lightSum.impactTimeSec);
    expect(heavySum.impactSpeedMpS).toBe(lightSum.impactSpeedMpS);

    // Weight and mechanical energy scale by mass ratio 5 / 0.2 = 25
    expect(heavySum.weightMagnitudeN / lightSum.weightMagnitudeN).toBeCloseTo(25, 10);
    expect(heavyState.mechanicalEnergyJ / lightState.mechanicalEnergyJ).toBeCloseTo(25, 10);
  });

  it('has vy = 0 at apexTimeSec while vertical acceleration remains -g', () => {
    const initial = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, 0);
    const apexT = initial.objectSummaries[0]!.apexTimeSec;
    const atApex = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, apexT);
    const obj = atApex.objects[0]!;

    expect(obj.motionPhase).toBe('pre_impact');
    expect(obj.velocityMpS.y).toBe(0);
    expect(obj.velocityMpS.x).toBeCloseTo(20 * Math.SQRT1_2, 10);
    expect(obj.positionM.y).toBeCloseTo(initial.objectSummaries[0]!.maxHeightM, 10);
    expect(obj.accelerationMpS2).toEqual({ x: 0, y: -9.81 });
  });

  it('strictly conserves mechanical energy K + U referenced to groundHeightM across 0 <= t <= impactTimeSec', () => {
    const elevatedConfig: ExperimentConfig = {
      familyId: 'projectile_motion',
      title: 'Cliff Launch Above Non-Zero Ground Plane',
      params: {
        gravityMpS2: 9.81,
        groundHeightM: 12,
        dragRegime: 'vacuum',
        airDensityKgM3: 1.225,
        objects: [
          {
            id: 'cliff-ball',
            label: 'Cliff Projectile',
            colorToken: 'primary',
            massKg: 3.5,
            x0M: -5,
            y0M: 32, // 20 m above groundHeightM = 12 m
            launchSpeedMpS: 18,
            launchAngleDeg: 37,
          },
        ],
      },
    };

    const start = evaluateExperimentAtTime(elevatedConfig, 0);
    const summary = start.objectSummaries[0]!;
    const expectedE0 = 0.5 * 3.5 * 18 * 18 + 3.5 * 9.81 * (32 - 12);

    expect(summary.initialMechanicalEnergyJ).toBeCloseTo(expectedE0, 9);
    expect(summary.impactMechanicalEnergyJ).toBeCloseTo(expectedE0, 9);
    expect(summary.maxElevationAboveGroundM).toBeCloseTo(summary.maxHeightM - 12, 10);

    for (let i = 0; i <= 40; i += 1) {
      const t = (summary.impactTimeSec * i) / 40;
      const sample = evaluateExperimentAtTime(elevatedConfig, t);
      const obj = sample.objects[0]!;
      expect(obj.kineticEnergyJ + obj.potentialEnergyJ).toBeCloseTo(expectedE0, 8);
      expect(obj.mechanicalEnergyJ).toBeCloseTo(expectedE0, 8);
    }
  });

  it('cleanly distinguishes pre_impact, impact_instant, and landed_stopped phases', () => {
    const tImpact = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, 0)
      .objectSummaries[0]!.impactTimeSec;

    const midFlight = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, tImpact * 0.5);
    expect(midFlight.objects[0]!.motionPhase).toBe('pre_impact');
    expect(midFlight.objects[0]!.speedMpS).toBeGreaterThan(0);
    expect(midFlight.objects[0]!.accelerationMpS2.y).toBe(-9.81);

    const atImpact = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, tImpact);
    expect(atImpact.objects[0]!.motionPhase).toBe('impact_instant');
    expect(atImpact.objects[0]!.positionM.y).toBe(0);
    expect(atImpact.objects[0]!.speedMpS).toBeCloseTo(20, 9);
    expect(atImpact.objects[0]!.accelerationMpS2).toEqual({ x: 0, y: -9.81 });

    const afterLanding = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, tImpact + 0.25);
    const landedObj = afterLanding.objects[0]!;
    const landedSummary = afterLanding.objectSummaries[0]!;

    expect(landedObj.motionPhase).toBe('landed_stopped');
    expect(landedObj.effectiveTimeSec).toBeCloseTo(tImpact, 10);
    expect(landedObj.positionM.x).toBeCloseTo(landedSummary.impactPositionM.x, 10);
    expect(landedObj.positionM.y).toBe(0);
    expect(landedObj.velocityMpS).toEqual({ x: 0, y: 0 });
    expect(landedObj.speedMpS).toBe(0);
    expect(landedObj.accelerationMpS2).toEqual({ x: 0, y: 0 });
    expect(landedObj.netForceN).toEqual({ x: 0, y: 0 });
    // Pre-impact landing velocity remains preserved on ObjectFlightSummary
    expect(landedSummary.impactSpeedMpS).toBeCloseTo(20, 9);
    expect(landedSummary.impactVelocityMpS.y).toBeLessThan(0);
  });

  it('handles y0 == groundHeightM with vy0 <= 0 cleanly as impactTimeSec = 0', () => {
    const groundDownwardConfig: ExperimentConfig = {
      familyId: 'projectile_motion',
      title: 'Downward Velocity at Ground Level',
      params: {
        gravityMpS2: 9.81,
        groundHeightM: 5,
        dragRegime: 'vacuum',
        airDensityKgM3: 1.225,
        objects: [
          {
            id: 'proj-ground',
            label: 'Ground Contact',
            colorToken: 'primary',
            massKg: 1,
            x0M: 2,
            y0M: 5,
            launchSpeedMpS: 10,
            launchAngleDeg: -30,
          },
          {
            id: 'proj-rest',
            label: 'Stationary on Ground',
            colorToken: 'secondary',
            massKg: 1,
            x0M: 4,
            y0M: 5,
            launchSpeedMpS: 0,
            launchAngleDeg: 0,
          },
        ],
      },
    };

    const atZero = evaluateExperimentAtTime(groundDownwardConfig, 0);
    expect(atZero.objectSummaries[0]!.impactTimeSec).toBe(0);
    expect(atZero.objectSummaries[0]!.horizontalRangeM).toBe(0);
    expect(atZero.objectSummaries[1]!.impactTimeSec).toBe(0);
    expect(atZero.objects[1]!.motionPhase).toBe('landed_stopped');

    const later = evaluateExperimentAtTime(groundDownwardConfig, 0.1);
    expect(later.objects[0]!.motionPhase).toBe('landed_stopped');
    expect(later.objects[0]!.positionM).toEqual({ x: 2, y: 5 });
  });

  it('supports velocityMode="components", vertical 90 deg launch, and complementary 30/60 deg symmetry', () => {
    const componentsConfig: ExperimentConfig = {
      familyId: 'projectile_motion',
      title: 'Component Launch (vx0=12, vy0=16)',
      params: {
        gravityMpS2: 10,
        groundHeightM: 0,
        dragRegime: 'vacuum',
        airDensityKgM3: 1.225,
        objects: [
          {
            id: 'comp-proj',
            label: '3-4-5 Launch',
            colorToken: 'primary',
            massKg: 2,
            x0M: 0,
            y0M: 0,
            launchSpeedMpS: 0,
            launchAngleDeg: 0,
            velocityMode: 'components',
            vx0MpS: 12,
            vy0MpS: 16,
          },
          {
            id: 'vertical-proj',
            label: 'Vertical Launch',
            colorToken: 'secondary',
            massKg: 2,
            x0M: 5,
            y0M: 0,
            launchSpeedMpS: 20,
            launchAngleDeg: 90,
          },
        ],
      },
    };

    const res = evaluateExperimentAtTime(componentsConfig, 0);
    const compSum = res.objectSummaries[0]!;
    const vertSum = res.objectSummaries[1]!;

    // vx0=12, vy0=16, g=10 -> speed=20, t_impact=3.2 s, range=38.4 m, maxHeight=12.8 m
    expect(compSum.launchSpeedMpS).toBeCloseTo(20, 10);
    expect(compSum.impactTimeSec).toBeCloseTo(3.2, 10);
    expect(compSum.horizontalRangeM).toBeCloseTo(38.4, 10);
    expect(compSum.maxHeightM).toBeCloseTo(12.8, 10);

    // 90 deg launch -> exact 0 horizontal range
    expect(vertSum.horizontalRangeM).toBe(0);
    expect(vertSum.impactPositionM.x).toBe(5);
    expect(vertSum.maxHeightM).toBeCloseTo(20, 10);

    // 30 deg vs 60 deg complementary twin range check
    const twins = evaluateExperimentAtTime(
      createComparisonConfig('complementary_30_vs_60'),
      0,
    );
    expect(twins.objectSummaries[0]!.horizontalRangeM).toBeCloseTo(
      twins.objectSummaries[1]!.horizontalRangeM,
      12,
    );
    expect(twins.objectSummaries[1]!.maxHeightM).toBeGreaterThan(
      twins.objectSummaries[0]!.maxHeightM,
    );
  });

  it('models quadratic air drag via deterministic RK4 with reduced range, drag dissipation, and terminal velocity', () => {
    const vacuumProj = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, 0)
      .objectSummaries[0]!;
    const dragProjConfig = applyExperimentPatch(DEFAULT_PROJECTILE_CONFIG, {
      dragRegime: 'quadratic_air_drag',
    });
    const dragEval = evaluateExperimentAtTime(dragProjConfig, 0.5);
    const dragProj = dragEval.objectSummaries[0]!;

    expect(dragProj.horizontalRangeM).toBeLessThan(vacuumProj.horizontalRangeM);
    expect(dragProj.maxHeightM).toBeLessThan(vacuumProj.maxHeightM);
    expect(dragProj.impactMechanicalEnergyJ).toBeLessThan(dragProj.initialMechanicalEnergyJ);

    // Verify drag_force vector and quadratic_air_drag assumption are emitted
    expect(dragEval.vectors.some((v) => v.category === 'drag_force')).toBe(true);
    expect(dragEval.assumptions.some((a) => a.id === 'quadratic_air_drag')).toBe(true);

    // Heavy (5 kg) vs Light (0.2 kg) equal-radius spheres in air drag: heavy lands strictly earlier
    const dragFallConfig = createComparisonConfig('heavy_vs_light_air_drag');
    const dragFall = evaluateExperimentAtTime(dragFallConfig, 1.0);
    const heavySum = dragFall.objectSummaries[0]!;
    const lightSum = dragFall.objectSummaries[1]!;

    expect(heavySum.impactTimeSec).toBeLessThan(lightSum.impactTimeSec);
    expect(heavySum.impactSpeedMpS).toBeGreaterThan(lightSum.impactSpeedMpS);

    // High-altitude drop of light sphere approaches analytical terminal speed sqrt(2mg / (rho Cd A))
    const highDropConfig: ExperimentConfig = {
      familyId: 'comparative_free_fall',
      title: 'Terminal Speed Convergence',
      params: {
        gravityMpS2: 9.81,
        groundHeightM: 0,
        dragRegime: 'quadratic_air_drag',
        airDensityKgM3: 1.225,
        objects: [
          {
            id: 'light',
            label: 'Light Sphere',
            colorToken: 'primary',
            massKg: 0.05,
            x0M: -1,
            y0M: 300,
            vy0MpS: 0,
            radiusM: 0.1,
            dragCoeff: 0.47,
          },
          {
            id: 'heavy',
            label: 'Heavy Sphere',
            colorToken: 'secondary',
            massKg: 5,
            x0M: 1,
            y0M: 300,
            vy0MpS: 0,
            radiusM: 0.1,
            dragCoeff: 0.47,
          },
        ],
      },
    };
    const highDrop = evaluateExperimentAtTime(highDropConfig, 0);
    const area = Math.PI * 0.1 * 0.1;
    const expectedVt = Math.sqrt((2 * 0.05 * 9.81) / (1.225 * 0.47 * area));
    expect(highDrop.objectSummaries[0]!.impactSpeedMpS).toBeCloseTo(expectedVt, 3);
  });

  it('emits authoritative SI vectors with exact Euclidean magnitudes and trajectory samples', () => {
    const state = evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, 0.75);
    for (const vec of state.vectors) {
      expect(vec.magnitude).toBeCloseTo(
        Math.hypot(vec.components.x, vec.components.y),
        12,
      );
      expect(['m/s', 'm/s^2', 'N']).toContain(vec.unit);
    }

    const traj = generateExperimentTrajectory(DEFAULT_PROJECTILE_CONFIG, 80);
    expect(traj.samples.length).toBeGreaterThanOrEqual(80);
    expect(traj.samples[0]!.timeSec).toBe(0);
    expect(traj.samples[traj.samples.length - 1]!.timeSec).toBeCloseTo(
      traj.totalDurationSec,
      10,
    );
    assertDeeplyFinite(traj);
  });

  it('strictly rejects non-finite, negative mass/gravity, and below-ground configs in both schema and solver', () => {
    const baseObj = DEFAULT_PROJECTILE_CONFIG.params.objects[0]!;
    const invalidConfigs: unknown[] = [
      {
        ...DEFAULT_PROJECTILE_CONFIG,
        params: { ...DEFAULT_PROJECTILE_CONFIG.params, gravityMpS2: 0 },
      },
      {
        ...DEFAULT_PROJECTILE_CONFIG,
        params: { ...DEFAULT_PROJECTILE_CONFIG.params, gravityMpS2: -9.81 },
      },
      {
        ...DEFAULT_PROJECTILE_CONFIG,
        params: { ...DEFAULT_PROJECTILE_CONFIG.params, gravityMpS2: Number.NaN },
      },
      {
        ...DEFAULT_PROJECTILE_CONFIG,
        params: {
          ...DEFAULT_PROJECTILE_CONFIG.params,
          groundHeightM: 10,
          objects: [{ ...baseObj, y0M: 9.9 }], // below groundHeightM
        },
      },
      {
        ...DEFAULT_PROJECTILE_CONFIG,
        params: {
          ...DEFAULT_PROJECTILE_CONFIG.params,
          objects: [{ ...baseObj, massKg: 0 }],
        },
      },
      {
        ...DEFAULT_PROJECTILE_CONFIG,
        params: {
          ...DEFAULT_PROJECTILE_CONFIG.params,
          objects: [{ ...baseObj, launchSpeedMpS: Number.POSITIVE_INFINITY }],
        },
      },
      {
        ...DEFAULT_PROJECTILE_CONFIG,
        params: {
          ...DEFAULT_PROJECTILE_CONFIG.params,
          objects: [{ ...baseObj, launchAngleDeg: 95 }],
        },
      },
      {
        ...DEFAULT_PROJECTILE_CONFIG,
        params: {
          ...DEFAULT_PROJECTILE_CONFIG.params,
          objects: [{ ...baseObj, velocityMode: 'components', vx0MpS: 10 }], // missing vy0MpS
        },
      },
    ];

    for (const invalid of invalidConfigs) {
      expect(ExperimentConfigSchema.safeParse(invalid).success).toBe(false);
    }

    expect(() =>
      evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, Number.NaN),
    ).toThrow(RangeError);
    expect(() =>
      evaluateExperimentAtTime(DEFAULT_PROJECTILE_CONFIG, Number.POSITIVE_INFINITY),
    ).toThrow(RangeError);
    expect(() =>
      evaluateExperimentAtTime({
        ...DEFAULT_PROJECTILE_CONFIG,
        params: {
          ...DEFAULT_PROJECTILE_CONFIG.params,
          groundHeightM: 5,
          objects: [{ ...baseObj, y0M: 2 }],
        },
      }),
    ).toThrow(RangeError);
  });

  it('never emits NaN, Infinity, or -0 across extreme boundary property/grid sweeps in vacuum and drag', () => {
    const masses = [0.001, 1, 5000];
    const speeds = [0, 25, 250];
    const angles = [-90, -30, 0, 45, 90];
    const heights = [0, 1000];
    const gravities = [0.1, 9.81, 100];
    const regimes = ['vacuum', 'quadratic_air_drag'] as const;

    for (const dragRegime of regimes) {
      for (const massKg of masses) {
        for (const launchSpeedMpS of speeds) {
          for (const launchAngleDeg of angles) {
            const gravityMpS2 = gravities[(launchAngleDeg + 90) % gravities.length]!;
            const y0M = heights[launchSpeedMpS === 0 ? 1 : 0]!;
            const config: ExperimentConfig = {
              familyId: 'projectile_motion',
              title: 'Sweep Case',
              params: {
                gravityMpS2,
                groundHeightM: 0,
                dragRegime,
                airDensityKgM3: dragRegime === 'quadratic_air_drag' ? 20 : 1.225,
                objects: [
                  {
                    id: 'sweep-obj',
                    label: 'Sweep Object',
                    colorToken: 'primary',
                    massKg,
                    x0M: -50,
                    y0M,
                    launchSpeedMpS,
                    launchAngleDeg,
                    radiusM: massKg === 0.001 ? 5 : 0.05, // includes extreme high-drag corner case
                    dragCoeff: 2.5,
                  },
                ],
              },
            };

            expect(ExperimentConfigSchema.safeParse(config).success).toBe(true);
            const start = evaluateExperimentAtTime(config, 0);
            assertDeeplyFinite(start);

            const tMid = start.totalDurationSec * 0.5;
            assertDeeplyFinite(evaluateExperimentAtTime(config, tMid));
            assertDeeplyFinite(
              evaluateExperimentAtTime(config, start.totalDurationSec + 1),
            );
            assertDeeplyFinite(generateExperimentTrajectory(config, 16));

            // Ensure TutorScientificContextSchema and SEEK_TIME accept end-of-flight timestamps
            expect(
              TutorScientificContextSchema.safeParse({
                experimentRevision: 1,
                currentConfig: config,
                simulationTimeSec: start.totalDurationSec,
                visualization: DEFAULT_VISUALIZATION_PREFERENCES,
              }).success,
            ).toBe(true);
            expect(
              ValidatedGeminiActionSchema.safeParse({
                type: 'SEEK_TIME',
                timeSec: start.totalDurationSec,
              }).success,
            ).toBe(true);
          }
        }
      }
    }
  });

  it('maintains vertical continuity up to groundHeightM on long low-gravity drag flights and validates max durations', () => {
    const longDragConfig: ExperimentConfig = {
      familyId: 'projectile_motion',
      title: 'Long Low-Gravity Drag Flight',
      params: {
        gravityMpS2: 0.1,
        groundHeightM: -50,
        dragRegime: 'quadratic_air_drag',
        airDensityKgM3: 1.0,
        objects: [
          {
            id: 'a',
            label: 'A',
            colorToken: 'primary',
            massKg: 15,
            x0M: 0,
            y0M: 1000,
            launchSpeedMpS: 10,
            launchAngleDeg: 0,
            radiusM: 0.5,
            dragCoeff: 1.0,
          },
        ],
      },
    };

    expect(ExperimentConfigSchema.safeParse(longDragConfig).success).toBe(true);
    const initial = evaluateExperimentAtTime(longDragConfig, 0);
    const tImpact = initial.objectSummaries[0]!.impactTimeSec;

    // Flight time must exceed 500 s (~545 s) rather than truncating mid-air at 400 s
    expect(tImpact).toBeGreaterThan(530);
    expect(initial.objectSummaries[0]!.impactPositionM.y).toBe(-50);

    // Continuity just prior to impact (tImpact - 0.01 s): within a few centimeters of groundHeightM = -50 m
    const justBefore = evaluateExperimentAtTime(longDragConfig, tImpact - 0.01);
    const objBefore = justBefore.objects[0]!;
    expect(objBefore.motionPhase).toBe('pre_impact');
    expect(objBefore.positionM.y).toBeGreaterThan(-50);
    expect(objBefore.positionM.y - -50).toBeLessThan(0.05);

    const atImpact = evaluateExperimentAtTime(longDragConfig, tImpact);
    expect(atImpact.objects[0]!.positionM.y).toBe(-50);
    expect(
      Math.abs(objBefore.positionM.x - atImpact.objects[0]!.positionM.x),
    ).toBeLessThan(0.01);

    // Also verify worst-case vacuum duration (>5000 s) is accepted by TutorScientificContextSchema
    const maxVacuumConfig: ExperimentConfig = {
      familyId: 'projectile_motion',
      title: 'Worst-Case Vacuum Duration',
      params: {
        gravityMpS2: 0.1,
        groundHeightM: -50,
        dragRegime: 'vacuum',
        airDensityKgM3: 0,
        objects: [
          {
            id: 'v',
            label: 'Vertical Max',
            colorToken: 'primary',
            massKg: 1,
            x0M: 0,
            y0M: 1000,
            launchSpeedMpS: 250,
            launchAngleDeg: 90,
          },
        ],
      },
    };
    const maxVac = evaluateExperimentAtTime(maxVacuumConfig, 0);
    expect(maxVac.totalDurationSec).toBeGreaterThan(5000);
    expect(
      TutorScientificContextSchema.safeParse({
        experimentRevision: 2,
        currentConfig: maxVacuumConfig,
        simulationTimeSec: maxVac.totalDurationSec,
        visualization: DEFAULT_VISUALIZATION_PREFERENCES,
      }).success,
    ).toBe(true);
  });
});
