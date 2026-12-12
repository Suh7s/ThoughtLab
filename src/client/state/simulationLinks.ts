import { curves } from '../../shared/physics/curves.js';
import { timelines, type Control } from '../../shared/physics/labMotion.js';

export type Shared = { index: number; x: number; p: number; t?: number; q?: number };
function within(axis: Control, n: number) {
  return Number.isFinite(n) && n >= axis[1] && n <= axis[2];
}
export function curveFromHash(hash: string): Shared | undefined {
  if (!hash.startsWith('#curve=') || hash.length > 150) return;
  const fields = hash.slice(7).split(',');
  if (![3, 5].includes(fields.length) || fields.some((s) => !s.trim())) return;
  const [index, x, p, t, q] = fields.map(Number) as [number, number, number, number?, number?];
  const m = curves[index];
  if (!m || !within(m.x, x) || !within(m.p, p) || (m.p[4] === 1 && !Number.isInteger(p))) return;
  if (t === undefined) return { index, x, p };
  const clock = timelines[m.name]!;
  if (
    !Number.isFinite(t) ||
    t < 0 ||
    t > clock.end ||
    q === undefined ||
    (clock.extra ? !within(clock.extra, q) : q !== 1)
  )
    return;
  return { index, x, p, t, q };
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
