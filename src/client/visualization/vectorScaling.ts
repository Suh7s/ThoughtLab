import type {
  ObjectColorToken,
  PhysicalVector,
  SimulationMeasurements,
  VectorCategory,
  VisualizationPreferences,
} from '../../shared/index.js';

export const OBJECT_COLOR_PALETTE: Record<
  ObjectColorToken,
  { readonly fill: string; readonly stroke: string; readonly trail: string; readonly badgeBg: string }
> = {
  primary: {
    fill: '#60A5FA',
    stroke: '#93C5FD',
    trail: '#3B82F6',
    badgeBg: 'rgba(59, 130, 246, 0.16)',
  },
  secondary: {
    fill: '#A78BFA',
    stroke: '#C4B5FD',
    trail: '#8B5CF6',
    badgeBg: 'rgba(139, 92, 246, 0.16)',
  },
  tertiary: {
    fill: '#2DD4BF',
    stroke: '#5EEAD4',
    trail: '#14B8A6',
    badgeBg: 'rgba(20, 184, 166, 0.16)',
  },
  quaternary: {
    fill: '#F472B6',
    stroke: '#F9A8D4',
    trail: '#EC4899',
    badgeBg: 'rgba(236, 72, 153, 0.16)',
  },
};

export const VECTOR_COLORS: Record<VectorCategory, string> = {
  velocity: '#38BDF8',
  velocity_component_x: '#38BDF8',
  velocity_component_y: '#38BDF8',
  acceleration: '#F59E0B',
  net_force: '#10B981',
  gravity_force: '#FB7185',
  drag_force: '#34D399',
  normal_force: '#A3E635',
  friction_force: '#FB923C',
};

/**
 * Distinct per-quantity visual scale factors.
 * Velocity (m/s), Acceleration (m/s^2), and Force (N) possess incompatible physical dimensions
 * and are NEVER normalized with a shared raw numeric scale.
 */
export interface DistinctVectorScales {
  readonly velocityPxPerMpS: number;
  readonly accelerationPxPerMpS2: number;
  readonly forcePxPerN: number;
  readonly referenceSpeedMpS: number;
  readonly referenceAccelerationMpS2: number;
  readonly referenceForceN: number;
  readonly maxArrowLengthPx: number;
  readonly disclosureSummary: string;
}

export interface RenderedVectorArrow {
  readonly vector: PhysicalVector;
  readonly colorHex: string;
  readonly dashed: boolean;
  /** Horizontal offset (px) separating parallel vertical vectors (a, F_g, F_net) so none occlude. */
  readonly lateralOffsetPx: number;
  /** Screen-space pixel delta (+du right, +dv down; so +y physical maps to negative dv). */
  readonly pixelDelta: { readonly du: number; readonly dv: number };
  readonly pixelLength: number;
  readonly isClamped: boolean;
  readonly formattedLabel: string;
}

const TARGET_VELOCITY_ARROW_PX = 76;
const TARGET_ACCELERATION_ARROW_PX = 54;
const TARGET_FORCE_ARROW_PX = 68;
const MAX_ARROW_LENGTH_PX = 116;
const MIN_VISIBLE_MAGNITUDE = 1e-3;

function formatUnitDisplay(unit: PhysicalVector['unit']): string {
  return unit === 'm/s^2' ? 'm/s²' : unit;
}

function formatMagnitude(val: number): string {
  if (!Number.isFinite(val)) return '0.00';
  if (Math.abs(val) >= 100) return val.toFixed(1);
  return val.toFixed(2);
}

/**
 * Computes three strictly separate pixel-per-SI-unit scales from authoritative measurements:
 *   1. Velocity scale: px / (m/s)
 *   2. Acceleration scale: px / (m/s^2)
 *   3. Force scale: px / N
 */
export function computeDistinctVectorScales(
  measurements: Pick<
    SimulationMeasurements,
    'gravityMpS2' | 'objects' | 'objectSummaries' | 'vectors'
  >,
): DistinctVectorScales {
  let maxSpeed = 0;
  for (const s of measurements.objectSummaries) {
    if (Number.isFinite(s.launchSpeedMpS)) maxSpeed = Math.max(maxSpeed, s.launchSpeedMpS);
    if (Number.isFinite(s.impactSpeedMpS)) maxSpeed = Math.max(maxSpeed, s.impactSpeedMpS);
  }
  for (const o of measurements.objects) {
    if (Number.isFinite(o.speedMpS)) maxSpeed = Math.max(maxSpeed, o.speedMpS);
  }
  for (const v of measurements.vectors) {
    if (v.unit === 'm/s' && Number.isFinite(v.magnitude)) {
      maxSpeed = Math.max(maxSpeed, v.magnitude);
    }
  }
  const referenceSpeedMpS = Math.max(1, maxSpeed || 20);

  let maxAccel = Number.isFinite(measurements.gravityMpS2) ? measurements.gravityMpS2 : 9.81;
  for (const v of measurements.vectors) {
    if (v.unit === 'm/s^2' && Number.isFinite(v.magnitude)) {
      maxAccel = Math.max(maxAccel, v.magnitude);
    }
  }
  const referenceAccelerationMpS2 = Math.max(0.5, maxAccel || 9.81);

  let maxForce = 0;
  for (const s of measurements.objectSummaries) {
    if (Number.isFinite(s.weightMagnitudeN)) maxForce = Math.max(maxForce, s.weightMagnitudeN);
  }
  for (const o of measurements.objects) {
    const wMag = Math.hypot(o.weightForceN.x, o.weightForceN.y);
    const netMag = Math.hypot(o.netForceN.x, o.netForceN.y);
    if (Number.isFinite(wMag)) maxForce = Math.max(maxForce, wMag);
    if (Number.isFinite(netMag)) maxForce = Math.max(maxForce, netMag);
  }
  for (const v of measurements.vectors) {
    if (v.unit === 'N' && Number.isFinite(v.magnitude)) {
      maxForce = Math.max(maxForce, v.magnitude);
    }
  }
  const referenceForceN = Math.max(1, maxForce || 19.62);

  const velocityPxPerMpS = TARGET_VELOCITY_ARROW_PX / referenceSpeedMpS;
  const accelerationPxPerMpS2 = TARGET_ACCELERATION_ARROW_PX / referenceAccelerationMpS2;
  const forcePxPerN = TARGET_FORCE_ARROW_PX / referenceForceN;

  const disclosureSummary =
    `Independent SI scales — v: ${velocityPxPerMpS.toFixed(2)} px/(m/s) · ` +
    `a: ${accelerationPxPerMpS2.toFixed(2)} px/(m/s²) · ` +
    `F: ${forcePxPerN.toFixed(2)} px/N`;

  return {
    velocityPxPerMpS,
    accelerationPxPerMpS2,
    forcePxPerN,
    referenceSpeedMpS,
    referenceAccelerationMpS2,
    referenceForceN,
    maxArrowLengthPx: MAX_ARROW_LENGTH_PX,
    disclosureSummary,
  };
}

export function isVectorCategoryVisible(
  category: VectorCategory,
  prefs: VisualizationPreferences,
): boolean {
  switch (category) {
    case 'velocity':
      return prefs.showVelocityVectors;
    case 'velocity_component_x':
    case 'velocity_component_y':
      return prefs.showVelocityVectors && prefs.showVectorComponents;
    case 'acceleration':
      return prefs.showAccelerationVectors;
    case 'net_force':
    case 'gravity_force':
    case 'drag_force':
    case 'normal_force':
    case 'friction_force':
      return prefs.showForceVectors;
  }
}

function getScaleForUnit(unit: PhysicalVector['unit'], scales: DistinctVectorScales): number {
  switch (unit) {
    case 'm/s':
      return scales.velocityPxPerMpS;
    case 'm/s^2':
      return scales.accelerationPxPerMpS2;
    case 'N':
      return scales.forcePxPerN;
  }
}

function getLateralOffsetPx(category: VectorCategory): number {
  // Separate co-linear vertical vectors so acceleration, gravity, and net force never overlap
  switch (category) {
    case 'acceleration':
      return -12;
    case 'gravity_force':
      return 0;
    case 'net_force':
      return 12;
    default:
      return 0;
  }
}

/**
 * Projects authoritative SI PhysicalVector entries into screen-space arrow descriptors
 * using strictly separate per-unit scales.
 */
export function buildRenderedVectorArrows(
  vectors: readonly PhysicalVector[],
  scales: DistinctVectorScales,
  prefs: VisualizationPreferences,
): readonly RenderedVectorArrow[] {
  const arrows: RenderedVectorArrow[] = [];

  for (const vector of vectors) {
    if (!isVectorCategoryVisible(vector.category, prefs)) continue;
    if (!Number.isFinite(vector.magnitude) || vector.magnitude < MIN_VISIBLE_MAGNITUDE) continue;
    if (!Number.isFinite(vector.components.x) || !Number.isFinite(vector.components.y)) continue;

    const unitScale = getScaleForUnit(vector.unit, scales);
    const rawDu = vector.components.x * unitScale;
    const rawDv = -vector.components.y * unitScale; // +y physical -> upward (-v screen)
    const rawLen = Math.hypot(rawDu, rawDv);
    if (rawLen < 2) continue;

    const isClamped = rawLen > scales.maxArrowLengthPx;
    const clampRatio = isClamped ? scales.maxArrowLengthPx / rawLen : 1;
    const du = rawDu * clampRatio;
    const dv = rawDv * clampRatio;
    const pixelLength = Math.hypot(du, dv);

    const dashed =
      vector.category === 'velocity_component_x' ||
      vector.category === 'velocity_component_y' ||
      vector.category === 'drag_force';

    const formattedLabel = `${vector.symbol} = ${formatMagnitude(vector.magnitude)} ${formatUnitDisplay(vector.unit)}`;

    arrows.push({
      vector,
      colorHex: VECTOR_COLORS[vector.category],
      dashed,
      lateralOffsetPx: getLateralOffsetPx(vector.category),
      pixelDelta: { du, dv },
      pixelLength,
      isClamped,
      formattedLabel,
    });
  }

  return arrows;
}
