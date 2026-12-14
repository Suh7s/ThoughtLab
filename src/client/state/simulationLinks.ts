import { curves } from '../../shared/physics/curves.js';
import { timelines, type Control, type Setup } from '../../shared/physics/labMotion.js';

export type Shared = { index: number; x: number; p: number; t?: number; q?: number; original?: Setup };
function within(axis: Control, n: number) {
  return Number.isFinite(n) && n >= axis[1] && n <= axis[2];
}
// Preserve old three- and five-field links. The optional last three fields
// restore the original setup used for comparison, without sharing any notes.
export function curveHash(index: number, setup: Setup, time: number, original?: Setup) {
  const values = [index, setup.x, setup.p, time, setup.q];
  if (original) values.push(original.x, original.p, original.q);
  return '#curve=' + values.join(',');
}
export function curveFromHash(hash: string): Shared | undefined {
  if (!hash.startsWith('#curve=') || hash.length > 200) return;
  const fields = hash.slice(7).split(',');
  if (![3, 5, 8].includes(fields.length) || fields.some((s) => !s.trim())) return;
  const numbers = fields.map(Number);
  const [index, x, p] = numbers as [number, number, number];
  const m = curves[index];
  if (!m) return;
  const clock = timelines[m.name]!;
  const valid = (a: number, b: number) =>
    within(m.x, a) && within(m.p, b) && (m.p[4] !== 1 || Number.isInteger(b));
  const extra = (n: number) => (clock.extra ? within(clock.extra, n) : n === 1);
  if (!valid(x, p)) return;
  if (fields.length === 3) return { index, x, p };
  const t = numbers[3]!,
    q = numbers[4]!;
  if (!Number.isFinite(t) || t < 0 || t > clock.end || !extra(q)) return;
  if (fields.length === 5) return { index, x, p, t, q };
  const original = { x: numbers[5]!, p: numbers[6]!, q: numbers[7]! };
  if (!valid(original.x, original.p) || !extra(original.q)) return;
  return { index, x, p, t, q, original };
}

// Local commands open named experiments. Leave general tutor questions alone.
export function findSimulation(message: string): Shared | undefined {
  const name = message
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/^(?:please )?(?:open|show(?: me)?|run|simulate|start|try) +/, '')
    .replace(/^(?:the|an?|simple) +/, '')
    .replace(/ (?:lab|simulation|experiment|demo)$/, '');
  const aliases: Record<string, string> = {
    spring: 'damped spring',
    collision: 'cart collision',
    orbit: 'planetary orbit',
    circuit: 'dc circuit',
    lens: 'converging lens',
    mirror: 'concave mirror',
    doppler: 'doppler effect',
    diffraction: 'single slit',
    'vectors addition': 'vector addition',
  };
  const i = curves.findIndex((c) => c.name.toLowerCase() === (aliases[name] ?? name));
  const m = curves[i];
  if (m) return { index: i, x: m.x[3], p: m.p[3], t: 0 };
}
