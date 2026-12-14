import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { lessons, findLesson, forModel } from '../../src/client/lessons/catalog';
import {
  correctPrediction,
  feedback,
  formatValue,
  isSolved,
  nextLesson,
  parseProgress,
} from '../../src/client/lessons/investigation';
import { quantize, openScene } from '../../src/client/lessons/models';
import { Illustration } from '../../src/client/lessons/Illustration';
import { curveFromHash } from '../../src/client/state/simulationLinks';
import { curves } from '../../src/shared/physics/curves.js';
import { evaluateExperimentAtTime } from '../../src/shared/index.js';

// Independent worked examples. Input, observed effect (-1, 0, 1), expected solution output.
const examples: Record<string, readonly [number, number, number]> = {
  'two-throws': [66, 0, 30.3],
  'falling-through-air': [0.5, 1, 2.51],
  'first-slip': [27, 1, 6.74],
  'cart-swap': [1, -1, 0],
  'turning-fast': [8, 1, 12.8],
  'another-year': [1.59, 1, 2.005],
  'swing-time': [2.24, 1, 3.002],
  'soft-landing': [1.2, -1, 0.103],
  'count-the-beats': [700, 1, 7],
  silence: [180, -1, 0],
  resonance: [2.6, 1, 0.386],
  'passing-siren': [-34, 1, 400.32],
  'bend-light': [2.07, -1, 19.98],
  camera: [30, 1, 15],
  mirror: [15, 1, 1],
  diffraction: [21, -1, 1.5],
  circuit: [15, 1, 1.5],
  field: [3, -1, 0.999],
  'magnetic-push': [30, 1, 0.5],
  compress: [25, 1, 99.768],
  cooling: [27, 1, 50.176],
  entropy: [2, 1, 5.763],
  photoelectric: [354, 1, 1.502],
  quantum: [0.125, -1, 1],
  clocks: [0.866, 1, 20],
  vectors: [120, -1, 1],
  slope: [-1.5, 1, -3],
  growth: [0.14, 1, 2.014],
};

describe('Guided investigations', () => {
  it('has exactly one lesson per simulation with a stable unique link', () => {
    expect(lessons).toHaveLength(curves.length + 3);
    expect(new Set(lessons.map((l) => l.id)).size).toBe(lessons.length);
    for (const m of curves) expect(forModel(m.name)).toBeDefined();
    for (const l of lessons) {
      expect(l.id).toMatch(/^[a-z0-9-]+$/);
      expect(findLesson(l.id)).toBe(l);
      expect(l.choices).toHaveLength(3);
      expect(new Set(l.choices).size).toBe(3);
    }
  });
  it.each(lessons.map((l) => [l.id, l] as const))(
    '%s uses a reachable target and measured prediction',
    (slug, l) => {
      const [solution, sign, expected] = examples[slug]!;
      const { dial, run } = l.model;
      const before = run(l.from),
        after = run(l.to),
        answer = run(solution);
      expect(correctPrediction(before, after)).toBe(sign + 1);
      expect(isSolved(l, after)).toBe(false);
      expect(feedback(l, after)).toBeTruthy();
      expect(isSolved(l, answer)).toBe(true);
      expect(Math.abs(answer.value - expected)).toBeLessThan(0.01);
      for (const value of [l.from, l.to, solution, dial.min, dial.max]) {
        expect(quantize(dial, value)).toBe(value);
        const trial = run(value);
        expect(Number.isFinite(trial.value)).toBe(true);
        expect(Number.isFinite(trial.end)).toBe(true);
        expect(trial.end).toBeGreaterThanOrEqual(0);
        const markup = renderToStaticMarkup(
          createElement(Illustration, { trial, progress: 0.773, target: true }),
        );
        expect(markup).not.toMatch(/NaN|Infinity|undefined/);
        if (trial.subject.family === 'motion') {
          expect(evaluateExperimentAtTime(trial.subject.config, 0).totalDurationSec).toBe(trial.end);
        } else {
          const scene = openScene(trial, 1);
          expect(
            curveFromHash('#curve=' + [scene.index, scene.x, scene.p, scene.t, scene.q].join(',')),
          ).toEqual(scene);
          expect(curves[scene.index]?.name).toBe(l.model.name);
        }
      }
    },
  );
  it('distinguishes incorrect trials from all valid solutions', () => {
    const launch = findLesson('two-throws')!;
    for (const angle of [24, 66]) expect(isSolved(launch, launch.model.run(angle))).toBe(true);
    for (const angle of [23, 25, 65, 67]) expect(isSolved(launch, launch.model.run(angle))).toBe(false);
    const ramp = findLesson('first-slip')!;
    expect(formatValue(ramp, ramp.model.run(26))).toBe('Held');
    for (const angle of [1, 26, 28, 60]) expect(isSolved(ramp, ramp.model.run(angle))).toBe(false);
    const resonance = findLesson('resonance')!;
    expect(isSolved(resonance, resonance.model.run(3.3))).toBe(false);
  });
  it('discards unknown, off-step, impossible and malicious saved values', () => {
    const valid = { 'two-throws': { input: 24, answer: 2 } };
    for (const raw of [
      null,
      'bad value',
      'null',
      '[]',
      '[1,2]',
      'x'.repeat(15000),
      '{"__proto__":{"input":2,"answer":0}}',
    ])
      expect(parseProgress(raw)).toEqual({});
    expect(
      parseProgress(
        JSON.stringify({
          ...valid,
          'first-slip': { input: 28, answer: 0 },
          'swing-time': { input: 2.235, answer: 0 },
          unknown: { input: 15, answer: 1 },
          circuit: { input: 15, answer: 3 },
          quantum: { input: '0.125', answer: 0 },
        }),
      ),
    ).toEqual(valid);
    expect(nextLesson(lessons.at(-1)!, parseProgress(JSON.stringify(valid)))).toBe(lessons[1]);
    const all = Object.fromEntries(lessons.map((l) => [l.id, { input: examples[l.id]![0], answer: 0 }]));
    const progress = parseProgress(JSON.stringify(all));
    expect(progress).toEqual(all);
    expect(nextLesson(lessons[0]!, progress)).toBeUndefined();
  });
});
