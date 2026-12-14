import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_PROJECTILE_CONFIG as projectile,
  DEFAULT_FREE_FALL_CONFIG as fall,
  DEFAULT_RAMP_CONFIG as ramp,
  DEFAULT_VISUALIZATION_PREFERENCES,
  generateExperimentTrajectory,
  evaluateExperimentAtTime,
} from '../../src/shared/index.js';
import {
  moments,
  observation,
  projectMotion,
  timeOnTrace,
} from '../../src/client/visualization/pathInspection';
import { createWorldViewport } from '../../src/client/visualization/viewport';
import { bodyName, displayMeasurements } from '../../src/client/visualization/bodyNames';
import { curveFromHash, curveHash } from '../../src/client/state/simulationLinks';
import { SimulationLibrary } from '../../src/client/components/SimulationLibrary';
import { VectorReadings } from '../../src/client/components/VectorReadings';
import { TelemetryAndPlots } from '../../src/client/components/TelemetryAndPlots';
import { findLesson, lessons } from '../../src/client/lessons/catalog';
import { openScene } from '../../src/client/lessons/models';

describe('Direct motion inspection', () => {
  it.each([0.5, 1, 2.6])('finds exact launch, apex and impact times at %sx zoom', (zoom) => {
    const data = generateExperimentTrajectory(projectile, 160);
    const [trace] = projectMotion(data, createWorldViewport(data.worldBounds, 334, 258, zoom));
    const events = moments(evaluateExperimentAtTime(projectile), trace!.summary);
    expect(events.map((e) => e.label)).toEqual(['Launch', 'Peak', 'Landing']);
    for (const e of events) {
      const p = trace!.points.find((p) => p.time === e.time)!;
      expect(timeOnTrace(trace!, p.u, p.v, 0)).toBeCloseTo(e.time, 8);
    }
    const apex = events[1]!;
    const peak = evaluateExperimentAtTime(projectile, apex.time);
    expect(peak.objects[0]!.velocityMpS.y).toBeCloseTo(0);
    expect(peak.objects[0]!.accelerationMpS2.y).toBeCloseTo(-9.81);
    expect(observation(peak, trace!.summary, apex.time)).toContain('14.14 m/s');
  });
  it('selects the temporal branch nearest the playhead on a vertical launch', () => {
    const data = generateExperimentTrajectory(
      {
        ...projectile,
        params: {
          ...projectile.params,
          objects: projectile.params.objects.map((o) => ({ ...o, launchAngleDeg: 90 })),
        },
      },
      160,
    );
    const [t] = projectMotion(data, createWorldViewport(data.worldBounds));
    const p = t!.points[40]!;
    const up = timeOnTrace(t!, p.u, p.v, 0);
    const down = timeOnTrace(t!, p.u, p.v, data.totalDurationSec);
    expect(up).toBeLessThan(t!.summary.apexTimeSec);
    expect(down).toBeGreaterThan(t!.summary.apexTimeSec);
    expect(up + down).toBeCloseTo(data.totalDurationSec, 3);
  });
  it('interpolates between samples without changing the underlying time series', () => {
    const data = generateExperimentTrajectory(fall, 100);
    const [t] = projectMotion(data, createWorldViewport(data.worldBounds));
    const a = t!.points[57]!,
      b = t!.points[58]!;
    expect(timeOnTrace(t!, (a.u + b.u) / 2, (a.v + b.v) / 2, 0)).toBeCloseTo((a.time + b.time) / 2, 7);
    const held = generateExperimentTrajectory(ramp);
    expect(projectMotion(held, createWorldViewport(held.worldBounds))).toHaveLength(0);
    const m = evaluateExperimentAtTime(ramp);
    expect(moments(m, m.objectSummaries[0]!)[0]?.label).toBe('At rest');
  });
  it('combines ties but preserves both distinct arrival times in air', () => {
    const m = evaluateExperimentAtTime(fall);
    expect(moments(m, m.objectSummaries[0]!).at(-1)?.label).toBe('Both land');
    const air = generateExperimentTrajectory({
      ...fall,
      params: { ...fall.params, dragRegime: 'quadratic_air_drag' },
    });
    const measured = evaluateExperimentAtTime(air.config);
    const times = moments(measured, air.objectSummaries[0]!)
      .slice(1)
      .map((e) => e.time);
    expect(times[0]).toBeLessThan(times[1]!);
    const paths = projectMotion(air, createWorldViewport(air.worldBounds));
    for (const t of paths) expect(t.points.at(-1)?.time).toBeCloseTo(t.summary.impactTimeSec, 6);
  });
  it('keeps current mass labels on preset objects without modifying custom names or saved data', () => {
    const m = evaluateExperimentAtTime({
      ...fall,
      params: { ...fall.params, objects: fall.params.objects.map((o) => ({ ...o, massKg: 3 })) },
    });
    const display = displayMeasurements(m);
    expect(display.objects[0]!.label).toEqual('Ball A (3 kg)');
    expect(display.objects[1]!.label).toEqual('Ball B (3 kg)');
    expect(m.objects[0]!.label).toBe(fall.params.objects[0]!.label);
    expect(bodyName({ label: 'My ball', massKg: 7 }, 0)).toBe('My ball');
    expect(bodyName({ label: 'Low Arc (30°)', massKg: 7, launchAngleDeg: 47 }, 0)).toBe('Arc A (47°)');
  });
  it('keeps the SI values and signs of components readable in the compact key and expanded analysis', () => {
    const m = evaluateExperimentAtTime(projectile, 2);
    const key = renderToStaticMarkup(
      createElement(VectorReadings, {
        measurements: m,
        visualization: { ...DEFAULT_VISUALIZATION_PREFERENCES, showVectorComponents: true },
        arrows: [],
        selected: m.objects[0]!.objectId,
        select: () => {},
      }),
    );
    expect(key).toContain(m.objects[0]!.velocityMpS.y.toFixed(2) + ' m/s');
    expect(key).toContain('9.81 m/s²');
    const html = renderToStaticMarkup(
      createElement(TelemetryAndPlots, {
        measurements: m,
        simulationTimeSec: 2,
        trajectory: generateExperimentTrajectory(projectile),
        selectedObjectId: m.objects[0]!.objectId,
        activeGraph: 'height_vs_time',
        onScrubTime: () => {},
        onSelectGraph: () => {},
        onSelectObject: () => {},
      }),
    );
    expect(html).toContain('Governing Equations');
    expect(html).toContain('SI Telemetry');
    expect(html).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe('Reproducible lab handoff', () => {
  it('focuses on the ball whose mass the learner adjusted', () => {
    const trial = findLesson('falling-through-air')!.model.run(0.5);
    expect(trial.subject.family === 'motion' && trial.subject.focusId).toBe(fall.params.objects[1]!.id);
  });
  it('round trips the current and reference values of every guided scene, including clocks', () => {
    for (const lesson of lessons) {
      const before = lesson.model.run(lesson.from),
        after = lesson.model.run(lesson.to);
      if (before.subject.family !== 'scene' || after.subject.family !== 'scene') continue;
      const { index, x, p, q, t } = openScene(after, 0.56);
      const original = before.subject.setup;
      const link = curveHash(index, { x, p, q: q! }, t!, original);
      const parsed = curveFromHash(link);
      expect(parsed).toEqual({ index, x, p, q, t, original });
      const html = renderToStaticMarkup(createElement(SimulationLibrary, { initial: parsed }));
      expect(html).toContain('Original');
      expect(html).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  it('rejects an impossible or partial comparison even if the first trial is valid', () => {
    for (const hash of [
      '#curve=0,1,2,1,11,1,100,8',
      '#curve=0,1,2,1,11,-2,1,8',
      '#curve=0,1,2,1,11,1,1,0',
      '#curve=0,1,2,1,11,1,1',
      '#curve=0,1,2,1,11,1,1,Infinity',
    ])
      expect(curveFromHash(hash)).toBeUndefined();
  });
});
