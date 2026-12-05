import type {
  ComparativeFreeFallParams,
  DragRegime,
  ExperimentConfig,
  FreeFallBodyConfig,
  GoverningEquation,
  MotionPhase,
  ObjectColorToken,
  ObjectFlightSummary,
  ObjectState,
  PhysicalAssumption,
  PhysicalVector,
  ProjectileBodyConfig,
  ProjectileMotionParams,
  ScalarMeasurement,
  SimulationMeasurements,
  TrajectorySamplePoint,
  Vec2,
  WorldBounds,
} from '../contracts.js';
import {
  IMPACT_TIME_EPSILON_SEC,
  assertFinite,
  assertNonNegative,
  assertStrictlyPositive,
  buildPhysicalVector,
  cleanZero,
  cosDeg,
  formatNum,
  radToDeg,
  sinDeg,
  vec2,
  vecMagnitude,
} from './math.js';

export interface NormalizedBallisticBody {
  readonly id: string;
  readonly label: string;
  readonly colorToken: ObjectColorToken;
  readonly massKg: number;
  readonly x0M: number;
  readonly y0M: number;
  readonly vx0MpS: number;
  readonly vy0MpS: number;
  readonly launchSpeedMpS: number;
  readonly launchAngleDeg: number;
  readonly radiusM: number;
  readonly dragCoeff: number;
  /** Quadratic drag factor k = 0.5 * rho * C_d * pi * r^2 (kg/m). 0 in vacuum. */
  readonly dragFactorKgPerM: number;
}

interface Rk4Knot {
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly asymptoticTerminal?: boolean;
}

export interface PreparedBodySolver {
  readonly body: NormalizedBallisticBody;
  readonly summary: ObjectFlightSummary;
  readonly minX: number;
  readonly maxX: number;
  evaluateAt(sampleTimeSec: number): ObjectState;
}

export interface PreparedBallisticExperiment {
  readonly familyId: 'projectile_motion' | 'comparative_free_fall';
  readonly gravityMpS2: number;
  readonly groundHeightM: number;
  readonly dragRegime: DragRegime;
  readonly airDensityKgM3: number;
  readonly totalDurationSec: number;
  readonly solvers: readonly PreparedBodySolver[];
  readonly objectSummaries: readonly ObjectFlightSummary[];
  readonly worldBounds: WorldBounds;
  readonly assumptions: readonly PhysicalAssumption[];
}

const DEFAULT_RADIUS_M = 0.1;
const DEFAULT_DRAG_COEFF = 0.47;
const BASE_RK4_DT_SEC = 0.002;
const BISECTION_ITERATIONS = 52;

/**
 * Resolves initial velocity components `(vx0MpS, vy0MpS)` and polar `(launchSpeedMpS, launchAngleDeg)`
 * from a `ProjectileBodyConfig`, validating finite bounds.
 */
export function resolveProjectileInitialVelocity(body: ProjectileBodyConfig): {
  vx0MpS: number;
  vy0MpS: number;
  launchSpeedMpS: number;
  launchAngleDeg: number;
} {
  const speedPolar = assertNonNegative(body.launchSpeedMpS, `${body.id}.launchSpeedMpS`);
  const anglePolar = assertFinite(body.launchAngleDeg, `${body.id}.launchAngleDeg`);
  if (anglePolar < -90 || anglePolar > 90) {
    throw new RangeError(
      `Parameter "${body.id}.launchAngleDeg" must be in [-90, 90], received ${String(anglePolar)}`,
    );
  }

  const polarVx0 = speedPolar * cosDeg(anglePolar);
  const polarVy0 = speedPolar * sinDeg(anglePolar);

  if (body.velocityMode === 'components') {
    const vx0 =
      body.vx0MpS !== undefined
        ? assertFinite(body.vx0MpS, `${body.id}.vx0MpS`)
        : polarVx0;
    const vy0 =
      body.vy0MpS !== undefined
        ? assertFinite(body.vy0MpS, `${body.id}.vy0MpS`)
        : polarVy0;
    const derivedSpeed = Math.hypot(vx0, vy0);
    const derivedAngle = derivedSpeed > 1e-12 ? radToDeg(Math.atan2(vy0, vx0)) : 0;
    return {
      vx0MpS: cleanZero(vx0),
      vy0MpS: cleanZero(vy0),
      launchSpeedMpS: cleanZero(derivedSpeed),
      launchAngleDeg: cleanZero(derivedAngle),
    };
  }

  return {
    vx0MpS: cleanZero(polarVx0),
    vy0MpS: cleanZero(polarVy0),
    launchSpeedMpS: cleanZero(speedPolar),
    launchAngleDeg: cleanZero(anglePolar),
  };
}

function normalizeProjectileBodies(
  params: ProjectileMotionParams,
): NormalizedBallisticBody[] {
  const g = assertStrictlyPositive(params.gravityMpS2, 'gravityMpS2');
  void g;
  const groundHeightM = assertFinite(params.groundHeightM, 'groundHeightM');
  const airDensity = assertNonNegative(params.airDensityKgM3, 'airDensityKgM3');

  if (!Array.isArray(params.objects) || params.objects.length === 0) {
    throw new RangeError('Projectile experiment requires at least 1 object');
  }

  return params.objects.map((obj) => {
    if (!obj.id || typeof obj.id !== 'string') {
      throw new RangeError('Projectile object id must be a non-empty string');
    }
    const massKg = assertStrictlyPositive(obj.massKg, `${obj.id}.massKg`);
    const x0M = assertFinite(obj.x0M, `${obj.id}.x0M`);
    const y0M = assertFinite(obj.y0M, `${obj.id}.y0M`);
    if (y0M < groundHeightM) {
      throw new RangeError(
        `Initial height "${obj.id}.y0M" (${y0M} m) must be >= groundHeightM (${groundHeightM} m)`,
      );
    }
    const radiusM =
      obj.radiusM !== undefined
        ? assertStrictlyPositive(obj.radiusM, `${obj.id}.radiusM`)
        : DEFAULT_RADIUS_M;
    const dragCoeff =
      obj.dragCoeff !== undefined
        ? assertNonNegative(obj.dragCoeff, `${obj.id}.dragCoeff`)
        : DEFAULT_DRAG_COEFF;

    const vel = resolveProjectileInitialVelocity(obj);
    const areaM2 = Math.PI * radiusM * radiusM;
    const dragFactorKgPerM =
      params.dragRegime === 'quadratic_air_drag' ? 0.5 * airDensity * dragCoeff * areaM2 : 0;

    return {
      id: obj.id,
      label: obj.label,
      colorToken: obj.colorToken,
      massKg,
      x0M,
      y0M,
      vx0MpS: vel.vx0MpS,
      vy0MpS: vel.vy0MpS,
      launchSpeedMpS: vel.launchSpeedMpS,
      launchAngleDeg: vel.launchAngleDeg,
      radiusM,
      dragCoeff,
      dragFactorKgPerM,
    };
  });
}

function normalizeFreeFallBodies(
  params: ComparativeFreeFallParams,
): NormalizedBallisticBody[] {
  const groundHeightM = assertFinite(params.groundHeightM, 'groundHeightM');
  const airDensity = assertNonNegative(params.airDensityKgM3, 'airDensityKgM3');

  if (!Array.isArray(params.objects) || params.objects.length < 2) {
    throw new RangeError('Comparative free-fall experiment requires at least 2 objects');
  }

  return params.objects.map((obj: FreeFallBodyConfig) => {
    if (!obj.id || typeof obj.id !== 'string') {
      throw new RangeError('Free-fall object id must be a non-empty string');
    }
    const massKg = assertStrictlyPositive(obj.massKg, `${obj.id}.massKg`);
    const x0M = assertFinite(obj.x0M, `${obj.id}.x0M`);
    const y0M = assertFinite(obj.y0M, `${obj.id}.y0M`);
    if (y0M < groundHeightM) {
      throw new RangeError(
        `Initial height "${obj.id}.y0M" (${y0M} m) must be >= groundHeightM (${groundHeightM} m)`,
      );
    }
    const vx0MpS =
      obj.vx0MpS !== undefined ? assertFinite(obj.vx0MpS, `${obj.id}.vx0MpS`) : 0;
    const vy0MpS = assertFinite(obj.vy0MpS, `${obj.id}.vy0MpS`);
    const radiusM = assertStrictlyPositive(obj.radiusM, `${obj.id}.radiusM`);
    const dragCoeff = assertNonNegative(obj.dragCoeff, `${obj.id}.dragCoeff`);

    const launchSpeedMpS = Math.hypot(vx0MpS, vy0MpS);
    const launchAngleDeg =
      launchSpeedMpS > 1e-12 ? radToDeg(Math.atan2(vy0MpS, vx0MpS)) : -90;
    const areaM2 = Math.PI * radiusM * radiusM;
    const dragFactorKgPerM =
      params.dragRegime === 'quadratic_air_drag' ? 0.5 * airDensity * dragCoeff * areaM2 : 0;

    return {
      id: obj.id,
      label: obj.label,
      colorToken: obj.colorToken,
      massKg,
      x0M,
      y0M,
      vx0MpS: cleanZero(vx0MpS),
      vy0MpS: cleanZero(vy0MpS),
      launchSpeedMpS: cleanZero(launchSpeedMpS),
      launchAngleDeg: cleanZero(launchAngleDeg),
      radiusM,
      dragCoeff,
      dragFactorKgPerM,
    };
  });
}

/**
 * Exact analytical vacuum ballistic solver under uniform downward gravity `(0, -g)`.
 */
function buildVacuumBodySolver(
  body: NormalizedBallisticBody,
  gravityMpS2: number,
  groundHeightM: number,
): PreparedBodySolver {
  const { massKg, x0M, y0M, vx0MpS, vy0MpS } = body;
  const h0 = Math.max(0, y0M - groundHeightM);

  // Exact non-negative impact time root of y0 + vy0*t - 0.5*g*t^2 = groundHeightM
  let impactTimeSec: number;
  if (h0 === 0 && vy0MpS <= 0) {
    impactTimeSec = 0;
  } else if (h0 === 0) {
    impactTimeSec = (2 * vy0MpS) / gravityMpS2;
  } else {
    const discriminant = vy0MpS * vy0MpS + 2 * gravityMpS2 * h0;
    const sqrtDisc = Math.sqrt(discriminant);
    if (vy0MpS >= 0) {
      impactTimeSec = (vy0MpS + sqrtDisc) / gravityMpS2;
    } else {
      // Numerically stable conjugate form avoiding cancellation for large downward speeds
      impactTimeSec = (2 * h0) / (sqrtDisc - vy0MpS);
    }
  }

  const apexTimeSec =
    impactTimeSec === 0 || vy0MpS <= 0 ? 0 : Math.min(impactTimeSec, vy0MpS / gravityMpS2);
  const maxHeightM =
    apexTimeSec > 0 ? y0M + (vy0MpS * vy0MpS) / (2 * gravityMpS2) : y0M;
  const maxElevationAboveGroundM = Math.max(0, maxHeightM - groundHeightM);

  const impactX = x0M + vx0MpS * impactTimeSec;
  const impactPositionM = vec2(impactX, groundHeightM);
  const horizontalRangeM = cleanZero(impactX - x0M);

  const impactVx = vx0MpS;
  const impactVy = vy0MpS - gravityMpS2 * impactTimeSec;
  const impactVelocityMpS = vec2(impactVx, impactVy);
  const impactSpeedMpS = vecMagnitude(impactVelocityMpS);

  const weightMagnitudeN = cleanZero(massKg * gravityMpS2);
  const weightForceN = vec2(0, -weightMagnitudeN);
  const zeroVec = vec2(0, 0);

  const initialKineticJ = 0.5 * massKg * (vx0MpS * vx0MpS + vy0MpS * vy0MpS);
  const initialPotentialJ = massKg * gravityMpS2 * h0;
  const initialMechanicalEnergyJ = cleanZero(initialKineticJ + initialPotentialJ);

  const impactKineticJ = 0.5 * massKg * (impactVx * impactVx + impactVy * impactVy);
  const impactMechanicalEnergyJ = cleanZero(impactKineticJ);

  const summary: ObjectFlightSummary = {
    objectId: body.id,
    label: body.label,
    massKg,
    initialPositionM: vec2(x0M, y0M),
    initialVelocityMpS: vec2(vx0MpS, vy0MpS),
    launchSpeedMpS: body.launchSpeedMpS,
    launchAngleDeg: body.launchAngleDeg,
    weightMagnitudeN,
    impactTimeSec: cleanZero(impactTimeSec),
    apexTimeSec: cleanZero(apexTimeSec),
    maxHeightM: cleanZero(maxHeightM),
    maxElevationAboveGroundM: cleanZero(maxElevationAboveGroundM),
    horizontalRangeM,
    impactPositionM,
    impactVelocityMpS,
    impactSpeedMpS,
    initialMechanicalEnergyJ,
    impactMechanicalEnergyJ,
  };

  const evaluateAt = (sampleTimeSec: number): ObjectState => {
    const tReq = Math.max(0, assertFinite(sampleTimeSec, 'sampleTimeSec'));

    let motionPhase: MotionPhase;
    if (impactTimeSec === 0) {
      if (tReq <= IMPACT_TIME_EPSILON_SEC && (vx0MpS !== 0 || vy0MpS !== 0)) {
        motionPhase = 'impact_instant';
      } else {
        motionPhase = 'landed_stopped';
      }
    } else if (tReq < impactTimeSec - IMPACT_TIME_EPSILON_SEC) {
      motionPhase = 'pre_impact';
    } else if (tReq <= impactTimeSec + IMPACT_TIME_EPSILON_SEC) {
      motionPhase = 'impact_instant';
    } else {
      motionPhase = 'landed_stopped';
    }

    if (motionPhase === 'landed_stopped') {
      return {
        objectId: body.id,
        label: body.label,
        colorToken: body.colorToken,
        massKg,
        radiusM: body.radiusM,
        motionPhase: 'landed_stopped',
        effectiveTimeSec: summary.impactTimeSec,
        positionM: impactPositionM,
        velocityMpS: zeroVec,
        speedMpS: 0,
        accelerationMpS2: zeroVec,
        weightForceN,
        dragForceN: zeroVec,
        netForceN: zeroVec,
        kineticEnergyJ: 0,
        potentialEnergyJ: 0,
        mechanicalEnergyJ: 0,
      };
    }

    const tEff = motionPhase === 'impact_instant' ? impactTimeSec : tReq;
    const x = x0M + vx0MpS * tEff;
    const rawY =
      motionPhase === 'impact_instant'
        ? groundHeightM
        : Math.max(
            groundHeightM,
            y0M + vy0MpS * tEff - 0.5 * gravityMpS2 * tEff * tEff,
          );
    const vx = vx0MpS;
    const vy =
      Math.abs(tEff - apexTimeSec) <= 1e-14 && vy0MpS > 0
        ? 0
        : vy0MpS - gravityMpS2 * tEff;

    const positionM = vec2(x, rawY);
    const velocityMpS = vec2(vx, vy);
    const speedMpS = vecMagnitude(velocityMpS);
    const accelerationMpS2 = vec2(0, -gravityMpS2);

    const kineticEnergyJ = cleanZero(0.5 * massKg * (vx * vx + vy * vy));
    const potentialEnergyJ = cleanZero(
      massKg * gravityMpS2 * Math.max(0, rawY - groundHeightM),
    );
    const mechanicalEnergyJ = cleanZero(kineticEnergyJ + potentialEnergyJ);

    return {
      objectId: body.id,
      label: body.label,
      colorToken: body.colorToken,
      massKg,
      radiusM: body.radiusM,
      motionPhase,
      effectiveTimeSec: cleanZero(tEff),
      positionM,
      velocityMpS,
      speedMpS,
      accelerationMpS2,
      weightForceN,
      dragForceN: zeroVec,
      netForceN: weightForceN,
      kineticEnergyJ,
      potentialEnergyJ,
      mechanicalEnergyJ,
    };
  };

  return {
    body,
    summary,
    minX: Math.min(x0M, impactX),
    maxX: Math.max(x0M, impactX),
    evaluateAt,
  };
}

/**
 * Deterministic 4th-order Runge-Kutta (RK4) ballistic solver with quadratic air drag
 * `F_drag = -0.5 * rho * C_d * pi * r^2 * |v| * v`, stability-bounded substepping,
 * and bisection refinement for both apex (`vy = 0`) and ground contact (`y = groundHeightM`).
 */
function buildQuadraticDragBodySolver(
  body: NormalizedBallisticBody,
  gravityMpS2: number,
  groundHeightM: number,
): PreparedBodySolver {
  const kDrag = body.dragFactorKgPerM;
  if (kDrag <= 0) {
    return buildVacuumBodySolver(body, gravityMpS2, groundHeightM);
  }

  const { massKg, x0M, y0M, vx0MpS, vy0MpS } = body;
  const beta = kDrag / massKg; // 1/m
  const terminalSpeedMpS = Math.sqrt(gravityMpS2 / beta);
  const h0 = Math.max(0, y0M - groundHeightM);

  const weightMagnitudeN = cleanZero(massKg * gravityMpS2);
  const weightForceN = vec2(0, -weightMagnitudeN);
  const zeroVec = vec2(0, 0);

  const accelAt = (vx: number, vy: number): { ax: number; ay: number } => {
    const speed = Math.hypot(vx, vy);
    return {
      ax: -beta * speed * vx,
      ay: -gravityMpS2 - beta * speed * vy,
    };
  };

  const singleRk4Step = (s: Rk4Knot, dt: number): Rk4Knot => {
    if (dt === 0) return s;
    const a1 = accelAt(s.vx, s.vy);
    const k1x = s.vx;
    const k1y = s.vy;
    const k1vx = a1.ax;
    const k1vy = a1.ay;

    const halfDt = 0.5 * dt;
    const vx2 = s.vx + halfDt * k1vx;
    const vy2 = s.vy + halfDt * k1vy;
    const a2 = accelAt(vx2, vy2);
    const k2x = vx2;
    const k2y = vy2;
    const k2vx = a2.ax;
    const k2vy = a2.ay;

    const vx3 = s.vx + halfDt * k2vx;
    const vy3 = s.vy + halfDt * k2vy;
    const a3 = accelAt(vx3, vy3);
    const k3x = vx3;
    const k3y = vy3;
    const k3vx = a3.ax;
    const k3vy = a3.ay;

    const vx4 = s.vx + dt * k3vx;
    const vy4 = s.vy + dt * k3vy;
    const a4 = accelAt(vx4, vy4);
    const k4x = vx4;
    const k4y = vy4;
    const k4vx = a4.ax;
    const k4vy = a4.ay;

    const sixthDt = dt / 6;
    return {
      t: s.t + dt,
      x: s.x + sixthDt * (k1x + 2 * k2x + 2 * k3x + k4x),
      y: s.y + sixthDt * (k1y + 2 * k2y + 2 * k3y + k4y),
      vx: s.vx + sixthDt * (k1vx + 2 * k2vx + 2 * k3vx + k4vx),
      vy: s.vy + sixthDt * (k1vy + 2 * k2vy + 2 * k3vy + k4vy),
    };
  };

  const vacuumTimeScaleSec =
    (Math.abs(vy0MpS) + Math.sqrt(vy0MpS * vy0MpS + 2 * gravityMpS2 * Math.max(1, h0))) /
    gravityMpS2;
  const baseDtSec = Math.min(2.0, Math.max(BASE_RK4_DT_SEC, vacuumTimeScaleSec / 3000));

  const chooseStepLimitSec = (vx: number, vy: number, postApex: boolean): number => {
    const speed = Math.max(Math.hypot(vx, vy), terminalSpeedMpS, 1e-6);
    const dragAccuracyDt = 0.05 / (beta * speed);
    if (postApex && vy <= -0.5 * terminalSpeedMpS) {
      return Math.min(2.0, dragAccuracyDt);
    }
    return Math.min(baseDtSec, dragAccuracyDt);
  };

  // Stability-safe substepping for intervals [0, dt] even under extreme drag stiffness
  const advanceStableRk4 = (start: Rk4Knot, dt: number, postApex: boolean): Rk4Knot => {
    if (dt <= 0) return start;
    let cur = start;
    let remaining = dt;
    let guard = 0;
    while (remaining > 0 && guard < 4096) {
      guard += 1;
      const h = Math.min(remaining, chooseStepLimitSec(cur.vx, cur.vy, postApex));
      cur = singleRk4Step(cur, h);
      remaining -= h;
    }
    if (remaining > 0) {
      cur = singleRk4Step(cur, remaining);
    }
    return cur;
  };

  const knots: Rk4Knot[] = [
    { t: 0, x: x0M, y: y0M, vx: vx0MpS, vy: vy0MpS },
  ];

  let minX = x0M;
  let maxX = x0M;
  let apexTimeSec = 0;
  let maxHeightM = y0M;
  let apexFound = vy0MpS <= 0;

  if (h0 > 0 || vy0MpS > 0) {
    let cur = knots[0]!;
    const maxSteps = 200_000;

    for (let step = 0; step < maxSteps; step += 1) {
      const speed = Math.max(Math.hypot(cur.vx, cur.vy), terminalSpeedMpS, 1e-6);
      let dt = chooseStepLimitSec(cur.vx, cur.vy, apexFound);
      if (step === 0 && h0 === 0 && vy0MpS > 0) {
        // Ensure initial upward launch from y = groundHeightM steps strictly into y > groundHeightM
        dt = Math.min(dt, vy0MpS / (4 * (gravityMpS2 + beta * speed * vy0MpS)));
      }

      // Asymptotic vertical terminal-velocity continuation once both vx and (vy + v_t) have decayed
      if (
        apexFound &&
        cur.vy < 0 &&
        Math.hypot(cur.vx, cur.vy + terminalSpeedMpS) <= 1e-8 * terminalSpeedMpS
      ) {
        const remainingHeight = Math.max(0, cur.y - groundHeightM);
        const dtTerminal = remainingHeight / terminalSpeedMpS;
        const lambdaX = gravityMpS2 / terminalSpeedMpS;
        const driftX =
          lambdaX > 0
            ? (cur.vx / lambdaX) * (1 - Math.exp(-lambdaX * dtTerminal))
            : cur.vx * dtTerminal;
        const impactKnot: Rk4Knot = {
          t: cur.t + dtTerminal,
          x: cur.x + driftX,
          y: groundHeightM,
          vx: cur.vx * Math.exp(-lambdaX * dtTerminal),
          vy: -terminalSpeedMpS,
          asymptoticTerminal: true,
        };
        knots.push(impactKnot);
        minX = Math.min(minX, impactKnot.x);
        maxX = Math.max(maxX, impactKnot.x);
        break;
      }

      const next = singleRk4Step(cur, dt);

      // Refine exact apex (vy = 0) via bisection
      if (!apexFound && cur.vy > 0 && next.vy <= 0) {
        let lo = 0;
        let hi = dt;
        for (let i = 0; i < BISECTION_ITERATIONS; i += 1) {
          const mid = 0.5 * (lo + hi);
          const sMid = singleRk4Step(cur, mid);
          if (sMid.vy > 0) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        const hApex = 0.5 * (lo + hi);
        const apexKnotRaw = singleRk4Step(cur, hApex);
        const apexKnot: Rk4Knot = {
          ...apexKnotRaw,
          vy: 0,
        };
        apexTimeSec = apexKnot.t;
        maxHeightM = Math.max(maxHeightM, apexKnot.y);
        apexFound = true;
        if (apexKnot.t > cur.t && apexKnot.t < next.t) {
          knots.push(apexKnot);
          minX = Math.min(minX, apexKnot.x);
          maxX = Math.max(maxX, apexKnot.x);
        }
      }

      // Check ground contact (y <= groundHeightM after t > 0)
      if (next.t > 0 && next.y <= groundHeightM) {
        let lo = 0;
        let hi = dt;
        for (let i = 0; i < BISECTION_ITERATIONS; i += 1) {
          const mid = 0.5 * (lo + hi);
          const sMid = singleRk4Step(cur, mid);
          if (sMid.y > groundHeightM) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        const hHit = 0.5 * (lo + hi);
        const hitRaw = singleRk4Step(cur, hHit);
        const hitKnot: Rk4Knot = {
          ...hitRaw,
          y: groundHeightM,
        };
        if (knots[knots.length - 1]!.t > hitKnot.t) {
          // Apex coincided right at ground (only possible at zero elevation)
          knots.pop();
        }
        knots.push(hitKnot);
        minX = Math.min(minX, hitKnot.x);
        maxX = Math.max(maxX, hitKnot.x);
        maxHeightM = Math.max(maxHeightM, hitKnot.y);
        break;
      }

      knots.push(next);
      minX = Math.min(minX, next.x);
      maxX = Math.max(maxX, next.x);
      maxHeightM = Math.max(maxHeightM, next.y);
      cur = next;
    }

    // Defensive guarantee: never leave a trajectory suspended above groundHeightM
    const tail = knots[knots.length - 1]!;
    if (knots.length > 1 && tail.y > groundHeightM) {
      const remainingHeight = tail.y - groundHeightM;
      const descentSpeed = Math.max(Math.abs(tail.vy), terminalSpeedMpS);
      const dtTerminal = remainingHeight / descentSpeed;
      const lambdaX = gravityMpS2 / terminalSpeedMpS;
      const driftX =
        lambdaX > 0
          ? (tail.vx / lambdaX) * (1 - Math.exp(-lambdaX * dtTerminal))
          : tail.vx * dtTerminal;
      const fallbackImpact: Rk4Knot = {
        t: tail.t + dtTerminal,
        x: tail.x + driftX,
        y: groundHeightM,
        vx: tail.vx * Math.exp(-lambdaX * dtTerminal),
        vy: -descentSpeed,
        asymptoticTerminal: true,
      };
      knots.push(fallbackImpact);
      minX = Math.min(minX, fallbackImpact.x);
      maxX = Math.max(maxX, fallbackImpact.x);
    }
  }

  const finalKnot = knots[knots.length - 1]!;
  const impactTimeSec = knots.length > 1 ? finalKnot.t : 0;
  const impactPositionM = vec2(finalKnot.x, groundHeightM);
  const impactVelocityMpS = vec2(finalKnot.vx, finalKnot.vy);
  const impactSpeedMpS = vecMagnitude(impactVelocityMpS);
  const horizontalRangeM = cleanZero(finalKnot.x - x0M);
  const maxElevationAboveGroundM = Math.max(0, maxHeightM - groundHeightM);

  const initialKineticJ = 0.5 * massKg * (vx0MpS * vx0MpS + vy0MpS * vy0MpS);
  const initialPotentialJ = massKg * gravityMpS2 * h0;
  const initialMechanicalEnergyJ = cleanZero(initialKineticJ + initialPotentialJ);

  const impactKineticJ =
    0.5 * massKg * (finalKnot.vx * finalKnot.vx + finalKnot.vy * finalKnot.vy);
  const impactMechanicalEnergyJ = cleanZero(impactKineticJ);

  const summary: ObjectFlightSummary = {
    objectId: body.id,
    label: body.label,
    massKg,
    initialPositionM: vec2(x0M, y0M),
    initialVelocityMpS: vec2(vx0MpS, vy0MpS),
    launchSpeedMpS: body.launchSpeedMpS,
    launchAngleDeg: body.launchAngleDeg,
    weightMagnitudeN,
    impactTimeSec: cleanZero(impactTimeSec),
    apexTimeSec: cleanZero(apexTimeSec),
    maxHeightM: cleanZero(maxHeightM),
    maxElevationAboveGroundM: cleanZero(maxElevationAboveGroundM),
    horizontalRangeM,
    impactPositionM,
    impactVelocityMpS,
    impactSpeedMpS,
    initialMechanicalEnergyJ,
    impactMechanicalEnergyJ,
  };

  const interpolateAt = (tEff: number): Rk4Knot => {
    if (tEff <= 0) return knots[0]!;
    if (tEff >= impactTimeSec) return finalKnot;

    // Binary search largest knot with knot.t <= tEff
    let lo = 0;
    let hi = knots.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (knots[mid]!.t <= tEff) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const base = knots[lo]!;
    const next = knots[hi]!;
    const dt = tEff - base.t;
    if (dt <= 1e-14) return base;
    if (Math.abs(tEff - next.t) <= 1e-14) return next;

    // If bridging an asymptotic terminal-velocity segment, advance analytically with linearized vx decay
    if (next.asymptoticTerminal) {
      const lambdaX = gravityMpS2 / terminalSpeedMpS;
      const driftX =
        lambdaX > 0
          ? (base.vx / lambdaX) * (1 - Math.exp(-lambdaX * dt))
          : base.vx * dt;
      return {
        t: tEff,
        x: base.x + driftX,
        y: Math.max(groundHeightM, base.y - terminalSpeedMpS * dt),
        vx: base.vx * Math.exp(-lambdaX * dt),
        vy: -terminalSpeedMpS,
      };
    }

    return advanceStableRk4(base, dt, base.t >= apexTimeSec);
  };

  const evaluateAt = (sampleTimeSec: number): ObjectState => {
    const tReq = Math.max(0, assertFinite(sampleTimeSec, 'sampleTimeSec'));

    let motionPhase: MotionPhase;
    if (impactTimeSec === 0) {
      if (tReq <= IMPACT_TIME_EPSILON_SEC && (vx0MpS !== 0 || vy0MpS !== 0)) {
        motionPhase = 'impact_instant';
      } else {
        motionPhase = 'landed_stopped';
      }
    } else if (tReq < impactTimeSec - IMPACT_TIME_EPSILON_SEC) {
      motionPhase = 'pre_impact';
    } else if (tReq <= impactTimeSec + IMPACT_TIME_EPSILON_SEC) {
      motionPhase = 'impact_instant';
    } else {
      motionPhase = 'landed_stopped';
    }

    if (motionPhase === 'landed_stopped') {
      return {
        objectId: body.id,
        label: body.label,
        colorToken: body.colorToken,
        massKg,
        radiusM: body.radiusM,
        motionPhase: 'landed_stopped',
        effectiveTimeSec: summary.impactTimeSec,
        positionM: impactPositionM,
        velocityMpS: zeroVec,
        speedMpS: 0,
        accelerationMpS2: zeroVec,
        weightForceN,
        dragForceN: zeroVec,
        netForceN: zeroVec,
        kineticEnergyJ: 0,
        potentialEnergyJ: 0,
        mechanicalEnergyJ: 0,
      };
    }

    const tEff = motionPhase === 'impact_instant' ? impactTimeSec : tReq;
    const s = motionPhase === 'impact_instant' ? finalKnot : interpolateAt(tEff);

    const clampedY = motionPhase === 'impact_instant' ? groundHeightM : Math.max(groundHeightM, s.y);
    const vyClean =
      Math.abs(tEff - apexTimeSec) <= 1e-12 && vy0MpS > 0 ? 0 : s.vy;
    const positionM = vec2(s.x, clampedY);
    const velocityMpS = vec2(s.vx, vyClean);
    const speedMpS = vecMagnitude(velocityMpS);

    const dragForceN = vec2(-kDrag * speedMpS * velocityMpS.x, -kDrag * speedMpS * velocityMpS.y);
    const netForceN = vec2(dragForceN.x, dragForceN.y - weightMagnitudeN);
    const accelerationMpS2 = vec2(netForceN.x / massKg, netForceN.y / massKg);

    const kineticEnergyJ = cleanZero(
      0.5 * massKg * (velocityMpS.x * velocityMpS.x + velocityMpS.y * velocityMpS.y),
    );
    const potentialEnergyJ = cleanZero(
      massKg * gravityMpS2 * Math.max(0, clampedY - groundHeightM),
    );
    const mechanicalEnergyJ = cleanZero(kineticEnergyJ + potentialEnergyJ);

    return {
      objectId: body.id,
      label: body.label,
      colorToken: body.colorToken,
      massKg,
      radiusM: body.radiusM,
      motionPhase,
      effectiveTimeSec: cleanZero(tEff),
      positionM,
      velocityMpS,
      speedMpS,
      accelerationMpS2,
      weightForceN,
      dragForceN,
      netForceN,
      kineticEnergyJ,
      potentialEnergyJ,
      mechanicalEnergyJ,
    };
  };

  return {
    body,
    summary,
    minX,
    maxX,
    evaluateAt,
  };
}

function buildWorldBounds(
  solvers: readonly PreparedBodySolver[],
  groundHeightM: number,
): WorldBounds {
  let rawMinX = Number.POSITIVE_INFINITY;
  let rawMaxX = Number.NEGATIVE_INFINITY;
  let rawMaxY = groundHeightM;

  for (const solver of solvers) {
    rawMinX = Math.min(rawMinX, solver.minX);
    rawMaxX = Math.max(rawMaxX, solver.maxX);
    rawMaxY = Math.max(rawMaxY, solver.summary.maxHeightM);
  }

  if (!Number.isFinite(rawMinX) || !Number.isFinite(rawMaxX)) {
    rawMinX = -5;
    rawMaxX = 25;
  }

  const spanX = Math.max(8, rawMaxX - rawMinX);
  const spanY = Math.max(5, rawMaxY - groundHeightM);
  const padX = Math.max(1.5, spanX * 0.12);
  const padYTop = Math.max(1.5, spanY * 0.15);
  const padYBottom = Math.max(0.75, spanY * 0.08);

  const centerIfNarrow = 0.5 * (rawMinX + rawMaxX);
  const minX =
    rawMaxX - rawMinX < 8 ? centerIfNarrow - 4 - padX : rawMinX - padX;
  const maxX =
    rawMaxX - rawMinX < 8 ? centerIfNarrow + 4 + padX : rawMaxX + padX;

  return {
    minX: cleanZero(minX),
    maxX: cleanZero(maxX),
    minY: cleanZero(groundHeightM - padYBottom),
    maxY: cleanZero(groundHeightM + spanY + padYTop),
    groundHeightM: cleanZero(groundHeightM),
  };
}

function buildAssumptions(
  gravityMpS2: number,
  groundHeightM: number,
  dragRegime: DragRegime,
  airDensityKgM3: number,
  objectCount: number,
): PhysicalAssumption[] {
  const assumptions: PhysicalAssumption[] = [
    {
      id: 'si_inertial_frame',
      label: 'Inertial 2D Cartesian Frame (SI)',
      mathematicalForm: '+x \\text{ right (m)},\\; +y \\text{ up (m)},\\; U(y_{\\text{ground}}) = 0\\text{ J}',
      description: `Right-handed 2D frame with horizontal ground plane at y = ${formatNum(groundHeightM)} m and gravitational potential energy referenced to groundHeightM.`,
      isIdealization: true,
    },
    {
      id: 'uniform_gravity',
      label: 'Uniform Downward Gravity',
      mathematicalForm: `\\vec{g} = (0, -${formatNum(gravityMpS2)})\\text{ m/s}^2`,
      description:
        'Gravitational field is constant in magnitude and vertical direction, neglecting planetary curvature, altitude variation, and Coriolis effects.',
      isIdealization: true,
    },
  ];

  if (dragRegime === 'vacuum' || airDensityKgM3 === 0) {
    assumptions.push({
      id: 'ideal_vacuum',
      label: 'Zero Aerodynamic Drag (Ideal Vacuum)',
      mathematicalForm: '\\vec{F}_d = \\vec{0}\\text{ N} \\implies \\vec{a} = \\vec{g}',
      description:
        'Air resistance and buoyancy are zero, so translational kinematics are independent of mass while weight (mg) and energy (K + U) scale linearly with mass.',
      isIdealization: true,
    });
  } else {
    assumptions.push({
      id: 'quadratic_air_drag',
      label: 'Quadratic Sphere Air Drag (RK4)',
      mathematicalForm: '\\vec{F}_d = -\\tfrac{1}{2}\\rho C_d \\pi r^2 |\\vec{v}|\\vec{v}',
      description: `Stationary air of density rho = ${formatNum(airDensityKgM3, 3)} kg/m^3 opposes instantaneous velocity; integrated deterministically via 4th-order Runge-Kutta (RK4) with bisection ground-crossing refinement. Neglects Magnus spin lift.`,
      isIdealization: true,
    });
  }

  assumptions.push({
    id: 'non_rebounding_ground',
    label: 'Non-Rebounding Ground Contact',
    mathematicalForm: 'y(t) \\ge y_{\\text{ground}}',
    description:
      'Active flight equations govern 0 <= t <= t_impact; for t > t_impact the body rests at its landing coordinate while pre-impact landing velocity is preserved in flight summary.',
    isIdealization: true,
  });

  if (objectCount >= 2) {
    assumptions.push({
      id: 'independent_bodies',
      label: 'Non-Interacting Comparison Bodies',
      description:
        'Simultaneous bodies evolve independently under shared gravity and medium without inter-body collisions or wake coupling.',
      isIdealization: true,
    });
  }

  return assumptions;
}

export function buildBallisticVectors(
  objects: readonly ObjectState[],
  dragRegime: DragRegime,
): PhysicalVector[] {
  const vectors: PhysicalVector[] = [];

  for (let idx = 0; idx < objects.length; idx += 1) {
    const obj = objects[idx]!;
    const idPrefix = objects.filter((o) => o.objectId === obj.objectId).length > 1
      ? `${obj.objectId}#${idx}`
      : obj.objectId;

    vectors.push(
      buildPhysicalVector({
        id: `${idPrefix}:velocity`,
        objectId: obj.objectId,
        category: 'velocity',
        symbol: 'v',
        label: `${obj.label} Velocity`,
        unit: 'm/s',
        origin: obj.positionM,
        components: obj.velocityMpS,
      }),
      buildPhysicalVector({
        id: `${idPrefix}:velocity_component_x`,
        objectId: obj.objectId,
        category: 'velocity_component_x',
        symbol: 'v_x',
        label: `${obj.label} Horizontal Velocity`,
        unit: 'm/s',
        origin: obj.positionM,
        components: { x: obj.velocityMpS.x, y: 0 },
      }),
      buildPhysicalVector({
        id: `${idPrefix}:velocity_component_y`,
        objectId: obj.objectId,
        category: 'velocity_component_y',
        symbol: 'v_y',
        label: `${obj.label} Vertical Velocity`,
        unit: 'm/s',
        origin: obj.positionM,
        components: { x: 0, y: obj.velocityMpS.y },
      }),
      buildPhysicalVector({
        id: `${idPrefix}:acceleration`,
        objectId: obj.objectId,
        category: 'acceleration',
        symbol: 'a',
        label: `${obj.label} Acceleration`,
        unit: 'm/s^2',
        origin: obj.positionM,
        components: obj.accelerationMpS2,
      }),
      buildPhysicalVector({
        id: `${idPrefix}:gravity_force`,
        objectId: obj.objectId,
        category: 'gravity_force',
        symbol: 'F_g',
        label: `${obj.label} Gravitational Weight`,
        unit: 'N',
        origin: obj.positionM,
        components: obj.weightForceN,
      }),
    );

    if (dragRegime === 'quadratic_air_drag') {
      vectors.push(
        buildPhysicalVector({
          id: `${idPrefix}:drag_force`,
          objectId: obj.objectId,
          category: 'drag_force',
          symbol: 'F_d',
          label: `${obj.label} Air Drag Force`,
          unit: 'N',
          origin: obj.positionM,
          components: obj.dragForceN,
        }),
      );
    }

    vectors.push(
      buildPhysicalVector({
        id: `${idPrefix}:net_force`,
        objectId: obj.objectId,
        category: 'net_force',
        symbol: 'F_{net}',
        label: `${obj.label} Net Force`,
        unit: 'N',
        origin: obj.positionM,
        components: obj.netForceN,
      }),
    );
  }

  return vectors;
}

function buildBallisticEquations(
  solvers: readonly PreparedBodySolver[],
  objects: readonly ObjectState[],
  gravityMpS2: number,
  groundHeightM: number,
  dragRegime: DragRegime,
  airDensityKgM3: number,
): GoverningEquation[] {
  const primarySolver = solvers[0]!;
  const primaryState = objects[0]!;
  const b = primarySolver.body;
  const tEff = primaryState.effectiveTimeSec;
  const phaseSuffix =
    primaryState.motionPhase === 'landed_stopped' ? ' (at rest after landing)' : '';

  if (dragRegime === 'vacuum' || airDensityKgM3 === 0) {
    return [
      {
        id: 'horizontal_position',
        title: 'Horizontal Kinematics',
        latex: 'x(t) = x_0 + v_{x0} t',
        plainText: 'x(t) = x0 + vx0 * t',
        substitutedText: `x(${formatNum(tEff)} s) = ${formatNum(b.x0M)} + (${formatNum(b.vx0MpS)})(${formatNum(tEff)}) = ${formatNum(primaryState.positionM.x)} m`,
      },
      {
        id: 'vertical_position',
        title: 'Vertical Kinematics',
        latex: 'y(t) = y_0 + v_{y0} t - \\tfrac{1}{2} g t^2',
        plainText: 'y(t) = y0 + vy0 * t - 0.5 * g * t^2',
        substitutedText: `y(${formatNum(tEff)} s) = ${formatNum(b.y0M)} + (${formatNum(b.vy0MpS)})(${formatNum(tEff)}) - 0.5(${formatNum(gravityMpS2)})(${formatNum(tEff)})^2 = ${formatNum(primaryState.positionM.y)} m`,
      },
      {
        id: 'vertical_velocity',
        title: 'Vertical Velocity',
        latex: 'v_y(t) = v_{y0} - g t',
        plainText: 'vy(t) = vy0 - g * t',
        substitutedText:
          primaryState.motionPhase === 'landed_stopped'
            ? `vy = 0.00 m/s${phaseSuffix}; pre-impact vy(${formatNum(tEff)} s) = ${formatNum(primarySolver.summary.impactVelocityMpS.y)} m/s`
            : `vy(${formatNum(tEff)} s) = ${formatNum(b.vy0MpS)} - (${formatNum(gravityMpS2)})(${formatNum(tEff)}) = ${formatNum(primaryState.velocityMpS.y)} m/s`,
      },
      {
        id: 'gravitational_weight',
        title: 'Gravitational Weight',
        latex: '\\vec{F}_g = (0, -m g), \\quad F_g = m g',
        plainText: 'F_g = m * g',
        substitutedText: `F_g = ${formatNum(b.massKg)} kg * ${formatNum(gravityMpS2)} m/s^2 = ${formatNum(primarySolver.summary.weightMagnitudeN)} N`,
      },
      {
        id: 'mechanical_energy',
        title: 'Mechanical Energy Conservation',
        latex: 'E = K + U = \\tfrac{1}{2} m v^2 + m g (y - y_{\\text{ground}})',
        plainText: 'E = K + U = 0.5 * m * v^2 + m * g * (y - groundHeightM)',
        substitutedText:
          primaryState.motionPhase === 'landed_stopped'
            ? `Pre-impact E = ${formatNum(primarySolver.summary.initialMechanicalEnergyJ)} J (ground y = ${formatNum(groundHeightM)} m)${phaseSuffix}`
            : `E = ${formatNum(primaryState.kineticEnergyJ)} J + ${formatNum(primaryState.potentialEnergyJ)} J = ${formatNum(primaryState.mechanicalEnergyJ)} J`,
      },
    ];
  }

  const areaM2 = Math.PI * b.radiusM * b.radiusM;
  const dragMagN = vecMagnitude(primaryState.dragForceN);
  const netMagN = vecMagnitude(primaryState.netForceN);
  const terminalSpeedMpS =
    b.dragFactorKgPerM > 0
      ? Math.sqrt((b.massKg * gravityMpS2) / b.dragFactorKgPerM)
      : 0;

  return [
    {
      id: 'newton_second_law_drag',
      title: "Newton's Second Law with Drag",
      latex: 'm\\vec{a} = \\vec{F}_{\\text{net}} = m\\vec{g} + \\vec{F}_d',
      plainText: 'm * a = F_net = m * g_vec + F_d',
      substitutedText: `|F_net| = ${formatNum(netMagN)} N, |a| = ${formatNum(vecMagnitude(primaryState.accelerationMpS2))} m/s^2${phaseSuffix}`,
    },
    {
      id: 'quadratic_drag_law',
      title: 'Quadratic Aerodynamic Drag',
      latex: '\\vec{F}_d = -\\tfrac{1}{2}\\rho C_d A |\\vec{v}|\\vec{v}, \\quad A = \\pi r^2',
      plainText: 'F_d = -0.5 * rho * C_d * pi * r^2 * |v| * v',
      substitutedText: `|F_d| = 0.5 * ${formatNum(airDensityKgM3, 3)} * ${formatNum(b.dragCoeff)} * ${formatNum(areaM2, 4)} * (${formatNum(primaryState.speedMpS)})^2 = ${formatNum(dragMagN)} N`,
    },
    {
      id: 'gravitational_weight',
      title: 'Gravitational Weight',
      latex: '\\vec{F}_g = (0, -m g), \\quad F_g = m g',
      plainText: 'F_g = m * g',
      substitutedText: `F_g = ${formatNum(b.massKg)} kg * ${formatNum(gravityMpS2)} m/s^2 = ${formatNum(primarySolver.summary.weightMagnitudeN)} N`,
    },
    {
      id: 'terminal_speed',
      title: 'Vertical Terminal Speed',
      latex: 'v_t = \\sqrt{\\frac{2 m g}{\\rho C_d A}}',
      plainText: 'v_t = sqrt((2 * m * g) / (rho * C_d * A))',
      substitutedText: `v_t = ${formatNum(terminalSpeedMpS)} m/s (${b.label})`,
    },
    {
      id: 'mechanical_energy',
      title: 'Mechanical Energy & Drag Dissipation',
      latex: 'E(t) = K(t) + U(t) = \\tfrac{1}{2} m v^2 + m g (y - y_{\\text{ground}})',
      plainText: 'E(t) = 0.5 * m * v^2 + m * g * (y - groundHeightM)',
      substitutedText:
        primaryState.motionPhase === 'landed_stopped'
          ? `E_0 = ${formatNum(primarySolver.summary.initialMechanicalEnergyJ)} J -> E_impact = ${formatNum(primarySolver.summary.impactMechanicalEnergyJ)} J`
          : `E(${formatNum(tEff)} s) = ${formatNum(primaryState.kineticEnergyJ)} J + ${formatNum(primaryState.potentialEnergyJ)} J = ${formatNum(primaryState.mechanicalEnergyJ)} J`,
    },
  ];
}

function buildKeyMetrics(
  solvers: readonly PreparedBodySolver[],
  objects: readonly ObjectState[],
  gravityMpS2: number,
  totalDurationSec: number,
  dragRegime: DragRegime,
): ScalarMeasurement[] {
  const metrics: ScalarMeasurement[] = [
    {
      key: 'gravityMpS2',
      label: 'Gravity',
      symbol: 'g',
      value: cleanZero(gravityMpS2),
      unit: 'm/s^2',
    },
    {
      key: 'totalDurationSec',
      label: 'Total Flight Duration',
      symbol: 't_{\\text{max}}',
      value: cleanZero(totalDurationSec),
      unit: 's',
    },
  ];

  for (let i = 0; i < solvers.length; i += 1) {
    const solver = solvers[i]!;
    const state = objects[i]!;
    const sum = solver.summary;
    const prefix = solvers.length > 1 ? `${sum.label} ` : '';

    metrics.push(
      {
        key: 'impactTimeSec',
        label: `${prefix}Flight Time`,
        symbol: 't_{\\text{impact}}',
        value: sum.impactTimeSec,
        unit: 's',
        objectId: sum.objectId,
      },
      {
        key: 'maxHeightM',
        label: `${prefix}Peak Height`,
        symbol: 'y_{\\max}',
        value: sum.maxHeightM,
        unit: 'm',
        objectId: sum.objectId,
      },
      {
        key: 'maxElevationAboveGroundM',
        label: `${prefix}Max Elevation`,
        symbol: 'h_{\\max}',
        value: sum.maxElevationAboveGroundM,
        unit: 'm',
        objectId: sum.objectId,
      },
      {
        key: 'horizontalRangeM',
        label: `${prefix}Horizontal Range`,
        symbol: 'R',
        value: sum.horizontalRangeM,
        unit: 'm',
        objectId: sum.objectId,
      },
      {
        key: 'impactSpeedMpS',
        label: `${prefix}Impact Speed`,
        symbol: 'v_{\\text{impact}}',
        value: sum.impactSpeedMpS,
        unit: 'm/s',
        objectId: sum.objectId,
      },
      {
        key: 'weightMagnitudeN',
        label: `${prefix}Weight`,
        symbol: 'F_g',
        value: sum.weightMagnitudeN,
        unit: 'N',
        objectId: sum.objectId,
      },
      {
        key: 'speedMpS',
        label: `${prefix}Current Speed`,
        symbol: '|\\vec{v}|',
        value: state.speedMpS,
        unit: 'm/s',
        objectId: sum.objectId,
      },
      {
        key: 'mechanicalEnergyJ',
        label: `${prefix}Mechanical Energy`,
        symbol: 'E',
        value: state.mechanicalEnergyJ,
        unit: 'J',
        objectId: sum.objectId,
      },
    );

    if (dragRegime === 'quadratic_air_drag' && solver.body.dragFactorKgPerM > 0) {
      const vt = Math.sqrt(
        (solver.body.massKg * gravityMpS2) / solver.body.dragFactorKgPerM,
      );
      metrics.push({
        key: 'terminalSpeedMpS',
        label: `${prefix}Terminal Speed`,
        symbol: 'v_t',
        value: cleanZero(vt),
        unit: 'm/s',
        objectId: sum.objectId,
      });
    }
  }

  return metrics;
}

export function prepareBallisticExperiment(
  config: Extract<
    ExperimentConfig,
    { familyId: 'projectile_motion' | 'comparative_free_fall' }
  >,
): PreparedBallisticExperiment {
  const gravityMpS2 = assertStrictlyPositive(config.params.gravityMpS2, 'gravityMpS2');
  const groundHeightM = assertFinite(config.params.groundHeightM, 'groundHeightM');
  const dragRegime = config.params.dragRegime;
  const airDensityKgM3 = assertNonNegative(
    config.params.airDensityKgM3,
    'airDensityKgM3',
  );

  const normalizedBodies =
    config.familyId === 'projectile_motion'
      ? normalizeProjectileBodies(config.params)
      : normalizeFreeFallBodies(config.params);

  const solvers = normalizedBodies.map((body) =>
    dragRegime === 'quadratic_air_drag' && airDensityKgM3 > 0
      ? buildQuadraticDragBodySolver(body, gravityMpS2, groundHeightM)
      : buildVacuumBodySolver(body, gravityMpS2, groundHeightM),
  );

  const objectSummaries = solvers.map((s) => s.summary);
  const totalDurationSec = cleanZero(
    Math.max(0, ...objectSummaries.map((s) => s.impactTimeSec)),
  );
  const worldBounds = buildWorldBounds(solvers, groundHeightM);
  const assumptions = buildAssumptions(
    gravityMpS2,
    groundHeightM,
    dragRegime,
    airDensityKgM3,
    solvers.length,
  );

  return {
    familyId: config.familyId,
    gravityMpS2,
    groundHeightM,
    dragRegime,
    airDensityKgM3,
    totalDurationSec,
    solvers,
    objectSummaries,
    worldBounds,
    assumptions,
  };
}

export function evaluatePreparedBallisticAtTime(
  prepared: PreparedBallisticExperiment,
  sampleTimeSec: number,
): SimulationMeasurements {
  const clampedTime = cleanZero(Math.max(0, assertFinite(sampleTimeSec, 'sampleTimeSec')));
  const objects = prepared.solvers.map((solver) => solver.evaluateAt(clampedTime));
  const vectors = buildBallisticVectors(objects, prepared.dragRegime);
  const keyMetrics = buildKeyMetrics(
    prepared.solvers,
    objects,
    prepared.gravityMpS2,
    prepared.totalDurationSec,
    prepared.dragRegime,
  );
  const equations = buildBallisticEquations(
    prepared.solvers,
    objects,
    prepared.gravityMpS2,
    prepared.groundHeightM,
    prepared.dragRegime,
    prepared.airDensityKgM3,
  );

  return {
    familyId: prepared.familyId,
    totalDurationSec: prepared.totalDurationSec,
    sampleTimeSec: clampedTime,
    gravityMpS2: prepared.gravityMpS2,
    groundHeightM: prepared.groundHeightM,
    dragRegime: prepared.dragRegime,
    objects,
    objectSummaries: prepared.objectSummaries,
    vectors,
    keyMetrics,
    equations,
    assumptions: prepared.assumptions,
    worldBounds: prepared.worldBounds,
  };
}

export function samplePreparedBallisticTrajectory(
  prepared: PreparedBallisticExperiment,
  sampleCount: number,
): TrajectorySamplePoint[] {
  const count = Math.max(2, Math.min(600, Math.floor(assertFinite(sampleCount, 'sampleCount'))));
  const duration = prepared.totalDurationSec;

  if (duration === 0) {
    return [{ timeSec: 0, objects: prepared.solvers.map((s) => s.evaluateAt(0)) }];
  }

  const candidateTimes: number[] = [0, duration];
  for (let i = 1; i < count - 1; i += 1) {
    candidateTimes.push((duration * i) / (count - 1));
  }

  // Include exact apex and impact instants so spatial trails and plots capture exact extrema
  for (const summary of prepared.objectSummaries) {
    if (summary.apexTimeSec > 0 && summary.apexTimeSec < duration) {
      candidateTimes.push(summary.apexTimeSec);
    }
    if (summary.impactTimeSec > 0 && summary.impactTimeSec <= duration) {
      candidateTimes.push(summary.impactTimeSec);
      const postImpact = summary.impactTimeSec + 1e-6;
      if (postImpact < duration) {
        candidateTimes.push(postImpact);
      }
    }
  }

  candidateTimes.sort((a, b) => a - b);

  const uniqueTimes: number[] = [];
  for (const t of candidateTimes) {
    if (uniqueTimes.length === 0 || t - uniqueTimes[uniqueTimes.length - 1]! > 1e-7) {
      uniqueTimes.push(t);
    }
  }
  if (uniqueTimes[uniqueTimes.length - 1] !== duration) {
    uniqueTimes.push(duration);
  }

  return uniqueTimes.map((t) => ({
    timeSec: cleanZero(t),
    objects: prepared.solvers.map((s) => s.evaluateAt(t)),
  }));
}

export type { Vec2 };
