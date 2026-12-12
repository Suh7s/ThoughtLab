import type { Curve } from './curves.js';

export type Control = Curve['x'];
export interface Setup {
  x: number;
  p: number;
  q: number;
}
export interface Timeline {
  end: number;
  unit: string;
  rate: number;
  hint: string;
  extra?: Control;
}
function clock(end: number, unit: string, rate: number, hint: string, extra?: Control): Timeline {
  return { end, unit, rate, hint, extra };
}
// The timebase for an illustration is distinct from a physical clock.
const sequence = (hint: string) => clock(100, '%', 16, hint);
export const timelines: Record<string, Timeline> = {
  Pendulum: clock(10, 's', 1, 'Lengthen the string and compare the time between swings.', [
    'Release angle (°)',
    1,
    12,
    8,
    0.1,
  ]),
  'Damped spring': clock(10, 's', 1, 'Set damping to zero to keep the spring moving.', [
    'Initial displacement (m)',
    0.04,
    0.3,
    0.2,
    0.01,
  ]),
  'Cart collision': clock(
    2.2,
    's',
    0.5,
    'At 1 s the carts meet. Set restitution to zero to make them stick.',
  ),
  'Circular motion': clock(10, 's', 1, 'The tangent shows velocity. The inward arrow shows acceleration.'),
  'Planetary orbit': clock(
    20,
    'yr',
    0.5,
    'Compare the same planet around two stars. Distance is shown on a compressed scale.',
  ),
  'Sound wave': clock(
    10,
    'ms',
    1,
    'The dots move along the direction of travel. Watch the pressure at the middle sensor.',
    ['Pressure amplitude (Pa)', 0.2, 2, 1, 0.1],
  ),
  Interference: clock(
    5,
    's',
    0.5,
    'Set the phase difference to 180° to cancel the two waves. The display uses 1 Hz waves.',
  ),
  Resonance: clock(
    12,
    's',
    1,
    'Tune the driver near 3 rad/s and lower the damping. Compare force and displacement.',
  ),
  'Doppler effect': clock(
    10,
    'ms',
    1,
    'Wavefronts spread from earlier source positions at 343 m/s. Negative speed moves the source away.',
  ),
  'DC circuit': clock(
    10,
    's',
    1,
    'Dots illustrate conventional current. Change resistance to vary the rate of charge transfer.',
  ),
  'Electric field': clock(
    4,
    's',
    0.5,
    'Release a positive probe from rest. Its charge-to-mass ratio is 0.1 C/kg. Motion stops at the 8 cm source boundary.',
  ),
  'Magnetic force': clock(
    1,
    's',
    0.2,
    'A 1 kg wire slides on frictionless rails. Rotate the field from parallel to into the page. Gravity is excluded.',
  ),
  'Converging lens': sequence(
    'Trace the refracted rays to the inverted image. Distances auto-fit the optical axis.',
  ),
  'Concave mirror': sequence(
    'Follow the reflected rays back toward the object. Distances auto-fit the optical axis.',
  ),
  Refraction: sequence('Trace a ray across the boundary. A higher index bends it toward the normal.'),
  'Single slit': sequence(
    'A narrower slit broadens the bright band. The wavefronts are schematic. Drag to sample the screen.',
  ),
  'Ideal gas': clock(
    10,
    's',
    1,
    'Move the piston. Particle speeds illustrate the temperature dependence. Pressure follows the gas law.',
  ),
  Cooling: clock(30, 'min', 3, 'Watch the cooling rate decrease as the liquid nears room temperature.', [
    'Starting temperature (°C)',
    50,
    98,
    90,
    1,
  ]),
  Entropy: sequence(
    'Compress or expand the gas at fixed temperature. The piston moves from the initial to the chosen volume.',
  ),
  'Photoelectric effect': sequence(
    'Photon arrivals and electron departures are shown in slow motion. Increase wavelength until emission stops.',
  ),
  'Quantum well': sequence(
    'Watch the real part oscillate while the probability density stays fixed. One cycle represents a phase change of 2π for n = 1.',
  ),
  'Time dilation': sequence(
    'Compare two clocks over the same trip. The lab clock advances farther as relative speed increases.',
  ),
  Derivatives: sequence(
    'Bring a second point toward the first. The secant approaches the tangent as the gap closes.',
  ),
  'Vector addition': sequence(
    'Slide the second arrow to the tip of the first without rotating it. The resultant connects the start and end.',
  ),
  'Differential equations': clock(
    10,
    's',
    1,
    'The area represents the amount. Change the sign of the rate to switch from growth to decay.',
    ['Initial amount', 0.25, 2, 1, 0.05],
  ),
};
export function defaults(m: Curve): Setup {
  return { x: m.x[3], p: m.p[3], q: timelines[m.name]!.extra?.[3] ?? 1 };
}
export function valueAt(m: Curve, x: number, p: number, q: number) {
  const base = m.value(x, p);
  switch (m.name) {
    case 'Pendulum':
      return (base * q) / 8;
    case 'Damped spring':
      return (base * q) / 0.2;
    case 'Cooling':
      return p + (q - p) * Math.exp(-0.1 * x);
    case 'Sound wave':
    case 'Differential equations':
      return base * q;
    default:
      return base;
  }
}
const { PI, sin, cos, sqrt, atan2 } = Math;
export const tau = 2 * PI;
export const rad = PI / 180;

// Velocity Verlet, shortened near the source where the inverse-square gradient is steep.
export function probe(start: number, charge: number, t: number) {
  let r = start,
    v = 0,
    elapsed = 0;
  const k = 0.1 * 8.988 * charge;
  while (elapsed < t && r > 0.08) {
    const h = Math.min(0.004, t - elapsed, 0.012 * sqrt(r ** 3 / (Math.abs(k) + 1e-10)));
    v += ((k / (r * r)) * h) / 2;
    r += v * h;
    if (r <= 0.08) return { r: 0.08, v: 0 };
    v += ((k / (r * r)) * h) / 2;
    elapsed += h;
  }
  return { r, v };
}

export function collision(mass: number, e: number, t: number) {
  const v1 = (2 * (1 - e * mass)) / (1 + mass);
  const v2 = (2 * (1 + e)) / (1 + mass);
  const after = Math.max(0, t - 1);
  return {
    left: 2 * Math.min(0, t - 1) + v1 * after,
    right: v2 * after,
    v1: t < 1 ? 2 : v1,
    v2: t < 1 ? 0 : v2,
  };
}
export function optics(d: number, f: number, mirror: boolean) {
  const image = (d * f) / (d - f);
  return { image, magnification: -image / d, sign: mirror ? -1 : 1 };
}
export function springSpeed(t: number, c: number, q: number) {
  const b = c / 2,
    w = sqrt(9 - b * b);
  return (-9 * q * Math.exp(-b * t) * sin(w * t)) / w;
}
export function oscillation(amplitude: number, frequency: number, damping: number, t: number) {
  const phase = atan2(damping * frequency, 9 - frequency ** 2);
  return { phase, displacement: amplitude * cos(frequency * t - phase), force: cos(frequency * t) };
}
export function orbitalAngle(period: number, t: number) {
  return (tau * t) / period;
}
export function superpose(phase: number, p: number, t: number) {
  const a = p * sin(tau * t),
    b = p * sin(tau * t + phase * rad);
  return { a, b, sum: a + b };
}
export function volumeRatio(target: number, fraction: number) {
  return target ** fraction;
}
export function photon(wavelength: number, work: number) {
  const energy = 1239.84 / wavelength;
  return { energy, emits: energy > work, speed: Math.sqrt(2 * Math.max(0, energy - work) * 1.75882e11) };
}
export function quantum(n: number, x: number, fraction: number) {
  return sqrt(2) * sin(n * PI * x) * cos(tau * n * n * fraction);
}
export function chord(x: number, a: number, fraction: number) {
  const gap = (1 - fraction) * 2 * (x > 3 ? -1 : 1);
  return { gap, slope: a * (2 * x + gap) };
}

type Reading = [name: string, value: number, unit: string];
export function frame(m: Curve, setup: Setup, time: number) {
  const timeline = timelines[m.name]!;
  const t = Math.max(0, Math.min(time, timeline.end));
  const u = t / timeline.end;
  const { p, q } = setup;
  const x = timeline.extra ? t : setup.x;
  const y = valueAt(m, x, p, q);
  function secondary(): Reading {
    switch (m.name) {
      case 'Pendulum':
        return ['Period', tau * sqrt(p / 9.81), 's'];
      case 'Damped spring':
        return ['Velocity', springSpeed(t, p, q), 'm/s'];
      case 'Cart collision':
        return ['Cart 2 velocity', collision(x, p, t).v2, 'm/s'];
      case 'Circular motion':
        return ['Distance', x * t, 'm'];
      case 'Planetary orbit':
        return ['Orbits', t / y, ''];
      case 'Sound wave':
        return ['Cycles', (t * p) / 1000, ''];
      case 'Interference':
        return ['Wave sum', superpose(x, p, t).sum, 'm'];
      case 'Resonance':
        return ['Displacement', oscillation(y, x, p, t).displacement, 'm'];
      case 'Doppler effect':
        return ['Source position', (x * t) / 1000, 'm'];
      case 'DC circuit':
        return ['Charge transferred', y * t, 'C'];
      case 'Electric field':
        return ['Probe distance', probe(x, p, t).r, 'm'];
      case 'Magnetic force':
        return ['Wire travel', (y * t * t) / 2, 'm'];
      case 'Converging lens':
      case 'Concave mirror':
        return ['Magnification', -y / x, '×'];
      case 'Refraction':
        return ['Change in direction', x - y, '°'];
      case 'Single slit':
        return ['First minimum', Math.asin(0.55 / p) / rad, '°'];
      case 'Ideal gas':
        return ['Molar volume', x, 'L/mol'];
      case 'Cooling':
        return ['Cooling rate', -0.1 * (y - p), '°C/min'];
      case 'Entropy':
        return ['Current ΔS', m.value(volumeRatio(x, u), p), 'J/K'];
      case 'Photoelectric effect':
        return ['Photon energy', photon(x, p).energy, 'eV'];
      case 'Quantum well':
        return ['Real part of ψ', quantum(p, x, u), 'nm⁻¹ᐟ²'];
      case 'Time dilation':
        return ['Moving clock', p * u, 's'];
      case 'Derivatives':
        return ['Secant slope', chord(x, p, u).slope, ''];
      case 'Vector addition':
        return ['Vertical part', p * sin(x * rad), 'm'];
      case 'Differential equations':
        return ['Rate of change', p * y, 's⁻¹'];
      default:
        throw Error('Unknown experiment');
    }
  }
  // Some graphs describe the final outcome. Use instantaneous readings in
  // the transport and run export while preserving the original curve.
  const live = m.name === 'Cart collision' ? collision(x, p, t).v1
    : m.name === 'Time dilation' ? y * u : y;
  return { m, x, p, q, t, u, y, live, reading: secondary() };
}
export type Frame = ReturnType<typeof frame>;
