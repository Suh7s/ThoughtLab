import { describe, expect, it } from 'vitest';
import { curves } from '../../src/shared/physics/curves.js';
import {
  collision,
  defaults,
  frame,
  oscillation,
  photon,
  probe,
  quantum,
  superpose,
  timelines,
  volumeRatio,
} from '../../src/shared/physics/labMotion.js';

describe('Simulation timeline and measurements', () => {
  it('gives each graph a simulation and two controls', () => {
    expect(curves).toHaveLength(25);
    expect(Object.keys(timelines).sort()).toEqual(curves.map((c) => c.name).sort());
  });
  it.each(curves.map((m) => [m.name, m] as const))(
    '%s retains original results and survives the control limits',
    (_, m) => {
      const timer = timelines[m.name]!;
      const original = defaults(m);
      const at = frame(m, original, original.x);
      expect(at.y).toBeCloseTo(m.value(original.x, original.p), 8);
      for (const x of [m.x[1], m.x[2]]) {
        for (const p of [m.p[1], m.p[2]]) {
          for (const q of [timer.extra?.[1] ?? 1, timer.extra?.[2] ?? 1]) {
            for (const t of [0, timer.end * 0.47, timer.end]) {
              const result = frame(m, { x, p, q }, t);
              expect(Number.isFinite(result.y)).toBe(true);
            expect(Number.isFinite(result.live)).toBe(true);
              expect(Number.isFinite(result.reading[1])).toBe(true);
              expect(result.u).toBeCloseTo(t / timer.end);
            }
          }
        }
      }
    },
  );
  it('conserves cart momentum across contact and respects restitution', () => {
    for (const mass of [0.1, 1, 2, 6])
      for (const e of [0, 0.5, 1]) {
        const before = collision(mass, e, 0.5),
          after = collision(mass, e, 1.5);
        expect(before.v1).toBe(2);
        expect(before.v2).toBe(0);
        expect(after.v1 + mass * after.v2).toBeCloseTo(2);
        expect(after.v2 - after.v1).toBeCloseTo(e * 2);
        expect(after.left).toBeCloseTo(after.v1 * 0.5);
        if (e === 0) expect(after.left).toBeCloseTo(after.right);
        if (e === 1) expect(after.v1 ** 2 + mass * after.v2 ** 2).toBeCloseTo(4);
      }
  });
  it('integrates a positive probe with the right force direction and energy', () => {
    expect(probe(1, 0, 3).r).toBe(1);
    expect(probe(1, -1, 4).r).toBeCloseTo(0.08);
    const out = probe(1, 1, 1);
    expect(out.r).toBeGreaterThan(1);
    expect(0.5 * out.v ** 2 + 0.8988 / out.r).toBeCloseTo(0.8988, 4);
  });
  it('cancels equal opposing waves and reproduces the resonance phase lag', () => {
    for (const t of [0.15, 0.4, 1.38, 2.5]) expect(superpose(180, 1, t).sum).toBeCloseTo(0);
    expect(oscillation(1, 3, 1, 0).phase).toBeCloseTo(Math.PI / 2);
  });
  it('preserves quantum nodes, photoelectric threshold and volume endpoints', () => {
    expect(quantum(2, 0.5, 0.43)).toBeCloseTo(0);
    expect(photon(700, 3).speed).toBe(0);
    expect(photon(250, 3).speed).toBeGreaterThan(0);
    expect(volumeRatio(0.2, 0)).toBe(1);
    expect(volumeRatio(0.2, 1)).toBe(0.2);
  });
});
