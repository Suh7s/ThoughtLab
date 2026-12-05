import type {
  ObjectColorToken,
  PhysicalVector,
  SimulationMeasurements,
  VectorCategory,
  VisualizationPreferences,
} from '../../shared/index.js';

/**
 * Active trajectory & multi-body visual palette:
 * Primary trajectory is Electric Blue (#3B82F6), with distinct stroke patterns
 * for multi-body comparison so curves are distinguishable even without color.
 */
export const OBJECT_COLOR_PALETTE: Record<
  ObjectColorToken,
  {
    readonly fill: string;
    readonly stroke: string;
    readonly trail: string;
    readonly trailDash?: string;
    readonly badgeBg: string;
  }
> = {
  primary: {
    fill: '#3B82F6',
    stroke: '#93C5FD',
    trail: '#3B82F6',
    badgeBg: 'rgba(59, 130, 246, 0.16)',
  },
  secondary: {
    fill: '#38BDF8',
    stroke: '#BAE6FD',
    trail: '#38BDF8',
    trailDash: '8 3',
    badgeBg: 'rgba(56, 189, 248, 0.16)',
  },
  tertiary: {
    fill: '#818CF8',
    stroke: '#C7D2FE',
    trail: '#818CF8',
    trailDash: '4 2',
    badgeBg: 'rgba(129, 140, 248, 0.16)',
  },
  quaternary: {
    fill: '#FBBF24',
    stroke: '#FDE68A',
    trail: '#FBBF24',
    trailDash: '2 2',
    badgeBg: 'rgba(251, 191, 36, 0.16)',
  },
};

export const REFERENCE_TRAJECTORY_COLOR = '#64748B';

/**
 * Authoritative Section 6 Semantic Vector Palette:
 * - Forces (F_g, F_net, F_d): Coral / Red (#FB7185 / #F87171)
 * - Velocity (v, v_x, v_y): Green (#22C55E / #34D399)
 * - Acceleration (a): Distinct Purple (#A855F7 / #C084FC)
 */
export const VECTOR_COLORS: Record<VectorCategory, string> = {
  velocity: '#22C55E',
  velocity_component_x: '#34D399',
  velocity_component_y: '#34D399',
  acceleration: '#A855F7',
  net_force: '#F87171',
  gravity_force: '#FB7185',
  drag_force: '#FCA5A5',
  normal_force: '#FDA4AF',
  friction_force: '#FB7185',
};

export type VectorStrokePattern = 'solid' | 'dashed' | 'dash_dot' | 'dotted';
export type VectorMarkerShape = 'filled_triangle' | 'open_chevron' | 'diamond';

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
  readonly strokePattern: VectorStrokePattern;
  readonly strokeDasharray?: string;
  readonly markerShape: VectorMarkerShape;
  readonly semanticTag: 'v' | 'a' | 'F';
  /** Horizontal offset (px) separating parallel vertical vectors (a, F_g, F_net) so none occlude. */
  readonly lateralOffsetPx: number;
  /** Screen-space pixel delta (+du right, +dv down; so +y physical maps to negative dv). */
  readonly pixelDelta: { readonly du: number; readonly dv: number };
  readonly pixelLength: number;
  readonly isClamped: boolean;
  readonly formattedLabel: string;
}

export interface PlacedLabelBox {
  readonly id: string;
  readonly text: string;
  readonly colorHex: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly anchorX: number;
  readonly anchorY: number;
}

const TARGET_VELOCITY_ARROW_PX = 68;
const TARGET_ACCELERATION_ARROW_PX = 50;
const TARGET_FORCE_ARROW_PX = 60;
const MAX_ARROW_LENGTH_PX = 104;
const MIN_VISIBLE_MAGNITUDE = 1e-3;

function formatUnitDisplay(unit: PhysicalVector['unit']): string {
  return unit === 'm/s^2' ? 'm/s²' : unit;
}

function formatSymbolDisplay(symbol: string): string {
  return symbol.replace(/[{}]/g, '');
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
    `Independent SI scales — v: ${velocityPxPerMpS.toFixed(1)} px/(m/s) · ` +
    `a: ${accelerationPxPerMpS2.toFixed(1)} px/(m/s²) · ` +
    `F: ${forcePxPerN.toFixed(1)} px/N`;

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
      return -18;
    case 'gravity_force':
      return 0;
    case 'net_force':
      return 18;
    default:
      return 0;
  }
}

function getVisualEncoding(category: VectorCategory): {
  readonly strokePattern: VectorStrokePattern;
  readonly strokeDasharray?: string;
  readonly markerShape: VectorMarkerShape;
  readonly semanticTag: 'v' | 'a' | 'F';
} {
  switch (category) {
    case 'velocity':
      return {
        strokePattern: 'solid',
        markerShape: 'open_chevron',
        semanticTag: 'v',
      };
    case 'velocity_component_x':
    case 'velocity_component_y':
      return {
        strokePattern: 'dashed',
        strokeDasharray: '5 3',
        markerShape: 'open_chevron',
        semanticTag: 'v',
      };
    case 'acceleration':
      return {
        strokePattern: 'dash_dot',
        strokeDasharray: '6 3 1.8 3',
        markerShape: 'diamond',
        semanticTag: 'a',
      };
    case 'drag_force':
      return {
        strokePattern: 'dotted',
        strokeDasharray: '2.5 2.5',
        markerShape: 'filled_triangle',
        semanticTag: 'F',
      };
    case 'net_force':
    case 'gravity_force':
    case 'normal_force':
    case 'friction_force':
      return {
        strokePattern: 'solid',
        markerShape: 'filled_triangle',
        semanticTag: 'F',
      };
  }
}

/**
 * Projects authoritative SI PhysicalVector entries into screen-space arrow descriptors
 * using strictly separate per-unit scales and non-color line/marker encodings.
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

    const encoding = getVisualEncoding(vector.category);
    const dashed = encoding.strokePattern !== 'solid';
    const formattedLabel = `${formatSymbolDisplay(vector.symbol)} = ${formatMagnitude(vector.magnitude)} ${formatUnitDisplay(vector.unit)}`;

    arrows.push({
      vector,
      colorHex: VECTOR_COLORS[vector.category],
      dashed,
      strokePattern: encoding.strokePattern,
      strokeDasharray: encoding.strokeDasharray,
      markerShape: encoding.markerShape,
      semanticTag: encoding.semanticTag,
      lateralOffsetPx: getLateralOffsetPx(vector.category),
      pixelDelta: { du, dv },
      pixelLength,
      isClamped,
      formattedLabel,
    });
  }

  return arrows;
}

/**
 * Deterministic collision-free label placer inside plot bounds.
 * Ensures vector, apex, and object callout pills never overlap on screen.
 */
export function resolveNonOverlappingLabels(
  candidates: readonly {
    readonly id: string;
    readonly text: string;
    readonly colorHex: string;
    readonly tipX: number;
    readonly tipY: number;
    readonly preferredDx: number;
    readonly preferredDy: number;
  }[],
  bounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
  },
  occupiedBoxes: readonly {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[] = [],
): readonly PlacedLabelBox[] {
  const placed: PlacedLabelBox[] = [];

  const overlapsAny = (x: number, y: number, w: number, h: number): boolean => {
    const pad = 3;
    for (const b of occupiedBoxes) {
      if (
        x < b.x + b.width + pad &&
        x + w + pad > b.x &&
        y < b.y + b.height + pad &&
        y + h + pad > b.y
      ) {
        return true;
      }
    }
    for (const p of placed) {
      if (
        x < p.x + p.width + pad &&
        x + w + pad > p.x &&
        y < p.y + p.height + pad &&
        y + h + pad > p.y
      ) {
        return true;
      }
    }
    return false;
  };

  const clampX = (x: number, w: number) =>
    Math.max(bounds.minX + 4, Math.min(bounds.maxX - w - 4, x));
  const clampY = (y: number, h: number) =>
    Math.max(bounds.minY + 4, Math.min(bounds.maxY - h - 4, y));

  const fallbackOffsets: readonly [number, number][] = [
    [0, 0],
    [0, -20],
    [0, 20],
    [-20, -22],
    [20, -22],
    [-24, 20],
    [24, 20],
    [-36, -12],
    [36, -12],
    [0, -38],
    [0, 38],
    [-48, -28],
    [48, -28],
    [56, 0],
    [-56, 0],
  ];

  for (const c of candidates) {
    const width = Math.ceil(c.text.length * 5.9 + 10);
    const height = 16;

    const baseLeft = c.preferredDx < 0 ? c.tipX - width + c.preferredDx : c.tipX + c.preferredDx;
    const baseTop = c.tipY + c.preferredDy - height / 2;

    let chosenX = clampX(baseLeft, width);
    let chosenY = clampY(baseTop, height);

    for (const [ox, oy] of fallbackOffsets) {
      const tryX = clampX(baseLeft + ox, width);
      const tryY = clampY(baseTop + oy, height);
      if (!overlapsAny(tryX, tryY, width, height)) {
        chosenX = tryX;
        chosenY = tryY;
        break;
      }
    }

    placed.push({
      id: c.id,
      text: c.text,
      colorHex: c.colorHex,
      x: chosenX,
      y: chosenY,
      width,
      height,
      anchorX: c.tipX,
      anchorY: c.tipY,
    });
  }

  return placed;
}
