import type { PhysicalVector, Vec2, VectorCategory } from '../contracts.js';

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;
export const ZERO_EPSILON = 1e-12;
export const IMPACT_TIME_EPSILON_SEC = 1e-9;

/** Normalizes tiny floating-point noise and `-0` to exact `0`. */
export function cleanZero(value: number, epsilon = ZERO_EPSILON): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Expected finite number, received ${String(value)}`);
  }
  return Math.abs(value) <= epsilon ? 0 : value === 0 ? 0 : value;
}

/** Asserts that a numeric quantity is strictly finite (not NaN, +Infinity, or -Infinity). */
export function assertFinite(value: number, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`Invalid non-finite parameter "${name}": ${String(value)}`);
  }
  return value;
}

/** Asserts that a numeric quantity is finite and strictly greater than `minExclusive`. */
export function assertStrictlyPositive(value: number, name: string): number {
  assertFinite(value, name);
  if (value <= 0) {
    throw new RangeError(`Parameter "${name}" must be > 0, received ${String(value)}`);
  }
  return value;
}

/** Asserts that a numeric quantity is finite and >= 0. */
export function assertNonNegative(value: number, name: string): number {
  assertFinite(value, name);
  if (value < 0) {
    throw new RangeError(`Parameter "${name}" must be >= 0, received ${String(value)}`);
  }
  return value;
}

export function degToRad(deg: number): number {
  return assertFinite(deg, 'angleDeg') * DEG_TO_RAD;
}

export function radToDeg(rad: number): number {
  return cleanZero(assertFinite(rad, 'angleRad') * RAD_TO_DEG);
}

/**
 * Exact cardinal & special-angle cosine in degrees so vertical launches (90/-90 deg)
 * have exact `vx0 = 0` and complementary launches (30/60 deg) preserve exact symmetry.
 */
export function cosDeg(deg: number): number {
  assertFinite(deg, 'angleDeg');
  const abs = Math.abs(deg);
  if (abs === 0) return 1;
  if (abs === 90) return 0;
  if (abs === 180) return -1;
  if (abs === 60) return 0.5;
  if (abs === 30) return Math.sqrt(3) / 2;
  if (abs === 45) return Math.SQRT1_2;
  return cleanZero(Math.cos(deg * DEG_TO_RAD), 1e-15);
}

/**
 * Exact cardinal & special-angle sine in degrees so horizontal launches (0 deg)
 * have exact `vy0 = 0` and complementary launches (30/60 deg) preserve exact symmetry.
 */
export function sinDeg(deg: number): number {
  assertFinite(deg, 'angleDeg');
  const sign = deg < 0 ? -1 : 1;
  const abs = Math.abs(deg);
  if (abs === 0 || abs === 180) return 0;
  if (abs === 90) return sign;
  if (abs === 30) return sign * 0.5;
  if (abs === 60) return sign * (Math.sqrt(3) / 2);
  if (abs === 45) return sign * Math.SQRT1_2;
  return cleanZero(Math.sin(deg * DEG_TO_RAD), 1e-15);
}

export function vec2(x: number, y: number): Vec2 {
  return {
    x: cleanZero(x),
    y: cleanZero(y),
  };
}

export function vecMagnitude(v: Vec2): number {
  return cleanZero(Math.hypot(v.x, v.y));
}

export function vecAngleDeg(v: Vec2): number {
  const mag = Math.hypot(v.x, v.y);
  if (mag <= ZERO_EPSILON) {
    return 0;
  }
  const angle = Math.atan2(v.y, v.x) * RAD_TO_DEG;
  return cleanZero(angle);
}

export function formatNum(value: number, decimals = 2): string {
  const cleaned = cleanZero(value, 1e-9);
  return cleaned.toFixed(decimals);
}

export function buildPhysicalVector(params: {
  id: string;
  objectId: string;
  category: VectorCategory;
  symbol: string;
  label: string;
  unit: 'm/s' | 'm/s^2' | 'N';
  origin: Vec2;
  components: Vec2;
}): PhysicalVector {
  const origin = vec2(params.origin.x, params.origin.y);
  const components = vec2(params.components.x, params.components.y);
  const magnitude = vecMagnitude(components);
  const angleDeg = vecAngleDeg(components);

  return {
    id: params.id,
    objectId: params.objectId,
    category: params.category,
    symbol: params.symbol,
    label: params.label,
    unit: params.unit,
    origin,
    components,
    magnitude,
    angleDeg,
  };
}
