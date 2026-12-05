import type {
  ExperimentConfig,
  ExperimentTrajectoryData,
  InclinedPlaneParams,
  MotionPhase,
  ObjectFlightSummary,
  ObjectState,
  PhysicalVector,
  SimulationMeasurements,
  TrajectorySamplePoint,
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
  sinDeg,
  vec2,
  vecMagnitude,
} from './math.js';

/**
 * Deterministic inclined-plane solver ensuring `evaluateExperimentAtTime` and
 * `generateExperimentTrajectory` remain total, finite functions over the full
 * `ExperimentConfig` discriminated union.
 *
 * Ramp geometry: ramp bottom at `(0, groundHeightM)`, extending up and right at angle `alpha`
 * to `(L cos alpha, groundHeightM + L sin alpha)`; block starts at top of ramp (`s = 0` down-ramp)
 * when `initialSpeedAlongRampMpS >= 0` (positive down-ramp).
 */
function validateInclinedParams(p: InclinedPlaneParams): void {
  const angle = assertFinite(p.inclineAngleDeg, 'inclineAngleDeg');
  if (angle < 0 || angle > 85) {
    throw new RangeError(`inclineAngleDeg must be in [0, 85], received ${angle}`);
  }
  assertStrictlyPositive(p.rampLengthM, 'rampLengthM');
  assertFinite(p.groundHeightM, 'groundHeightM');
  assertStrictlyPositive(p.massKg, 'massKg');
  const muS = assertNonNegative(p.staticFrictionCoeff, 'staticFrictionCoeff');
  const muK = assertNonNegative(p.kineticFrictionCoeff, 'kineticFrictionCoeff');
  if (muK > muS + 1e-12) {
    throw new RangeError('kineticFrictionCoeff cannot exceed staticFrictionCoeff');
  }
  assertFinite(p.initialSpeedAlongRampMpS, 'initialSpeedAlongRampMpS');
  assertStrictlyPositive(p.gravityMpS2, 'gravityMpS2');
}

export function evaluateInclinedPlaneAtTime(
  config: Extract<ExperimentConfig, { familyId: 'inclined_plane' }>,
  sampleTimeSec = 0,
): SimulationMeasurements {
  const p = config.params;
  validateInclinedParams(p);
  const tReq = cleanZero(Math.max(0, assertFinite(sampleTimeSec, 'sampleTimeSec')));

  const cosA = cosDeg(p.inclineAngleDeg);
  const sinA = sinDeg(p.inclineAngleDeg);
  // Unit vector pointing down the ramp toward the origin (0, groundHeightM)
  const downRamp = vec2(-cosA, -sinA);
  const normalUnit = vec2(-sinA, cosA);

  const topPos = vec2(p.rampLengthM * cosA, p.groundHeightM + p.rampLengthM * sinA);
  const weightMag = p.massKg * p.gravityMpS2;
  const normalMag = weightMag * cosA;
  const gravityAlongDown = weightMag * sinA;
  const maxStaticFriction = p.staticFrictionCoeff * normalMag;
  const kineticFrictionMag = p.kineticFrictionCoeff * normalMag;

  const v0Down = p.initialSpeedAlongRampMpS;
  const heldByStatic = Math.abs(v0Down) <= 1e-12 && gravityAlongDown <= maxStaticFriction + 8 * Number.EPSILON * weightMag;

  let accelDown = 0;
  let totalDurationSec = 0;
  if (!heldByStatic) {
    const dir = v0Down >= 0 ? 1 : -1;
    accelDown = (gravityAlongDown - dir * kineticFrictionMag) / p.massKg;
    if (v0Down >= 0 && accelDown > 1e-12) {
      const disc = v0Down * v0Down + 2 * accelDown * p.rampLengthM;
      totalDurationSec = (-v0Down + Math.sqrt(disc)) / accelDown;
    } else if (v0Down > 0 && Math.abs(accelDown) <= 1e-12) {
      totalDurationSec = p.rampLengthM / v0Down;
    } else if (v0Down > 0 && accelDown < 0) {
      const stopTime = -v0Down / accelDown;
      const stopDist = v0Down * stopTime + 0.5 * accelDown * stopTime * stopTime;
      totalDurationSec =
        stopDist >= p.rampLengthM
          ? (-v0Down + Math.sqrt(Math.max(0, v0Down * v0Down + 2 * accelDown * p.rampLengthM))) /
            accelDown
          : stopTime;
    }
  }

  let motionPhase: MotionPhase = 'pre_impact';
  if (totalDurationSec === 0) {
    motionPhase = 'landed_stopped';
  } else if (tReq > totalDurationSec + IMPACT_TIME_EPSILON_SEC) {
    motionPhase = 'landed_stopped';
  } else if (Math.abs(tReq - totalDurationSec) <= IMPACT_TIME_EPSILON_SEC) {
    motionPhase = 'impact_instant';
  }

  const tEff = Math.min(tReq, totalDurationSec);
  const sDown = heldByStatic
    ? 0
    : Math.min(
        p.rampLengthM,
        Math.max(0, v0Down * tEff + 0.5 * accelDown * tEff * tEff),
      );
  const vDown =
    motionPhase === 'landed_stopped' || heldByStatic ? 0 : v0Down + accelDown * tEff;
  const aDown = motionPhase === 'landed_stopped' || heldByStatic ? 0 : accelDown;

  const positionM = vec2(topPos.x + downRamp.x * sDown, topPos.y + downRamp.y * sDown);
  const velocityMpS = vec2(downRamp.x * vDown, downRamp.y * vDown);
  const accelerationMpS2 = vec2(downRamp.x * aDown, downRamp.y * aDown);
  const weightForceN = vec2(0, -weightMag);
  const netForceN = vec2(p.massKg * accelerationMpS2.x, p.massKg * accelerationMpS2.y);

  const speedMpS = vecMagnitude(velocityMpS);
  const kineticEnergyJ = cleanZero(0.5 * p.massKg * speedMpS * speedMpS);
  const potentialEnergyJ = cleanZero(
    p.massKg * p.gravityMpS2 * Math.max(0, positionM.y - p.groundHeightM),
  );
  const mechanicalEnergyJ = cleanZero(kineticEnergyJ + potentialEnergyJ);

  const impactSpeed = heldByStatic ? 0 : Math.abs(v0Down + accelDown * totalDurationSec);
  const impactVel = vec2(downRamp.x * impactSpeed, downRamp.y * impactSpeed);
  const sEnd = heldByStatic
    ? 0
    : Math.min(
        p.rampLengthM,
        Math.max(0, v0Down * totalDurationSec + 0.5 * accelDown * totalDurationSec * totalDurationSec),
      );
  const endPos = vec2(topPos.x + downRamp.x * sEnd, topPos.y + downRamp.y * sEnd);

  const objState: ObjectState = {
    objectId: 'ramp-block',
    label: 'Block',
    colorToken: 'primary',
    massKg: p.massKg,
    radiusM: 0.2,
    motionPhase,
    effectiveTimeSec: cleanZero(tEff),
    positionM,
    velocityMpS,
    speedMpS,
    accelerationMpS2,
    weightForceN,
    dragForceN: vec2(0, 0),
    netForceN,
    kineticEnergyJ,
    potentialEnergyJ,
    mechanicalEnergyJ,
  };

  const summary: ObjectFlightSummary = {
    objectId: 'ramp-block',
    label: 'Block',
    massKg: p.massKg,
    initialPositionM: topPos,
    initialVelocityMpS: vec2(downRamp.x * v0Down, downRamp.y * v0Down),
    launchSpeedMpS: cleanZero(Math.abs(v0Down)),
    launchAngleDeg: cleanZero(-180 + p.inclineAngleDeg),
    weightMagnitudeN: cleanZero(weightMag),
    impactTimeSec: cleanZero(totalDurationSec),
    apexTimeSec: 0,
    maxHeightM: cleanZero(topPos.y),
    maxElevationAboveGroundM: cleanZero(topPos.y - p.groundHeightM),
    horizontalRangeM: cleanZero(endPos.x - topPos.x),
    impactPositionM: endPos,
    impactVelocityMpS: impactVel,
    impactSpeedMpS: vecMagnitude(impactVel),
    initialMechanicalEnergyJ: cleanZero(
      0.5 * p.massKg * v0Down * v0Down + p.massKg * p.gravityMpS2 * (topPos.y - p.groundHeightM),
    ),
    impactMechanicalEnergyJ: cleanZero(
      0.5 * p.massKg * impactSpeed * impactSpeed +
        p.massKg * p.gravityMpS2 * Math.max(0, endPos.y - p.groundHeightM),
    ),
  };

  const frictionAlongUp = heldByStatic ? gravityAlongDown : Math.sign(vDown || accelDown) * kineticFrictionMag;
  const vectors: PhysicalVector[] = [
    buildPhysicalVector({
      id: 'ramp-block:velocity',
      objectId: 'ramp-block',
      category: 'velocity',
      symbol: 'v',
      label: 'Block Velocity',
      unit: 'm/s',
      origin: positionM,
      components: velocityMpS,
    }),
    buildPhysicalVector({
      id: 'ramp-block:acceleration',
      objectId: 'ramp-block',
      category: 'acceleration',
      symbol: 'a',
      label: 'Block Acceleration',
      unit: 'm/s^2',
      origin: positionM,
      components: accelerationMpS2,
    }),
    buildPhysicalVector({
      id: 'ramp-block:gravity_force',
      objectId: 'ramp-block',
      category: 'gravity_force',
      symbol: 'F_g',
      label: 'Gravitational Weight',
      unit: 'N',
      origin: positionM,
      components: weightForceN,
    }),
    buildPhysicalVector({
      id: 'ramp-block:normal_force',
      objectId: 'ramp-block',
      category: 'normal_force',
      symbol: 'N',
      label: 'Normal Force',
      unit: 'N',
      origin: positionM,
      components: vec2(normalUnit.x * normalMag, normalUnit.y * normalMag),
    }),
    buildPhysicalVector({
      id: 'ramp-block:friction_force', objectId: 'ramp-block', category: 'friction_force',
      symbol: heldByStatic ? 'f_s' : 'f_k', label: heldByStatic ? 'Static friction' : 'Kinetic friction',
      unit: 'N', origin: positionM,
      components: vec2(-downRamp.x * frictionAlongUp, -downRamp.y * frictionAlongUp),
    }),
    buildPhysicalVector({
      id: 'ramp-block:net_force',
      objectId: 'ramp-block',
      category: 'net_force',
      symbol: 'F_{net}',
      label: 'Net Force',
      unit: 'N',
      origin: positionM,
      components: netForceN,
    }),
  ];

  return {
    familyId: 'inclined_plane',
    totalDurationSec: cleanZero(totalDurationSec),
    sampleTimeSec: tReq,
    gravityMpS2: p.gravityMpS2,
    groundHeightM: p.groundHeightM,
    dragRegime: 'vacuum',
    objects: [objState],
    objectSummaries: [summary],
    vectors,
    keyMetrics: [
      {
        key: 'normalForceN',
        label: 'Normal Force',
        symbol: 'N',
        value: cleanZero(normalMag),
        unit: 'N',
        objectId: 'ramp-block',
      },
      {
        key: 'impactTimeSec',
        label: 'Slide Duration',
        symbol: 't_{\\text{slide}}',
        value: cleanZero(totalDurationSec),
        unit: 's',
        objectId: 'ramp-block',
      },
    ],
    equations: [
      {
        id: 'ramp_normal_force',
        title: 'Normal Force',
        latex: 'N = m g \\cos\\alpha',
        plainText: 'N = m * g * cos(alpha)',
        substitutedText: `N = ${formatNum(normalMag)} N`,
      },
    ],
    assumptions: [
      {
        id: 'coulomb_friction',
        label: 'Rigid Ramp with Coulomb Friction',
        description: 'Dry static/kinetic friction along a planar incline.',
        isIdealization: true,
      },
    ],
    worldBounds: {
      minX: cleanZero(-2),
      maxX: cleanZero(Math.max(10, topPos.x + 2)),
      minY: cleanZero(p.groundHeightM - 1),
      maxY: cleanZero(Math.max(p.groundHeightM + 5, topPos.y + 2)),
      groundHeightM: cleanZero(p.groundHeightM),
    },
  };
}

export function generateInclinedPlaneTrajectory(
  config: Extract<ExperimentConfig, { familyId: 'inclined_plane' }>,
  sampleCount = 120,
): ExperimentTrajectoryData {
  const initial = evaluateInclinedPlaneAtTime(config, 0);
  const count = Math.max(2, Math.min(600, Math.floor(assertFinite(sampleCount, 'sampleCount'))));
  const samples: TrajectorySamplePoint[] = [];

  if (initial.totalDurationSec === 0) {
    samples.push({ timeSec: 0, objects: initial.objects });
  } else {
    for (let i = 0; i < count; i += 1) {
      const t = (initial.totalDurationSec * i) / (count - 1);
      samples.push({
        timeSec: cleanZero(t),
        objects: evaluateInclinedPlaneAtTime(config, t).objects,
      });
    }
  }

  return {
    config,
    totalDurationSec: initial.totalDurationSec,
    objectSummaries: initial.objectSummaries,
    worldBounds: initial.worldBounds,
    samples,
  };
}
