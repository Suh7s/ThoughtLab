import type {
  ExperimentTrajectoryData,
  ObjectFlightSummary,
  SimulationMeasurements,
} from '../../shared/index.js';
import type { ViewportGeometry } from './viewport';

export interface ProjectedPoint {
  u: number;
  v: number;
  time: number;
}
export interface Trace {
  objectId: string;
  summary: ObjectFlightSummary;
  points: ProjectedPoint[];
}
export function projectMotion(trajectory: ExperimentTrajectoryData, view: ViewportGeometry): Trace[] {
  return trajectory.objectSummaries
    .map((summary, index) => {
      const points: ProjectedPoint[] = [];
      for (const sample of trajectory.samples) {
        if (sample.timeSec > summary.impactTimeSec + 1e-9) break;
        const object = sample.objects[index];
        if (!object) continue;
        const { x, y } = object.positionM;
        points.push({ ...view.worldToScreen(x, y), time: Math.min(sample.timeSec, summary.impactTimeSec) });
      }
      return { objectId: summary.objectId, summary, points };
    })
    .filter((trace) => trace.points.length > 1 && trace.summary.impactTimeSec > 0);
}

// Project onto each visible line segment, including vertical paths. When a body
// passes the same point twice, prefer the branch closest to the playhead.
export function timeOnTrace(trace: Trace, u: number, v: number, playhead: number): number {
  let best = Infinity,
    time = 0;
  const { points } = trace;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!;
    const dx = b.u - a.u,
      dy = b.v - a.v;
    const squared = dx * dx + dy * dy;
    const fraction = squared ? Math.min(1, Math.max(0, ((u - a.u) * dx + (v - a.v) * dy) / squared)) : 0;
    const dist = (a.u + dx * fraction - u) ** 2 + (a.v + dy * fraction - v) ** 2;
    const t = a.time + fraction * (b.time - a.time);
    if (
      dist < best - 1e-8 ||
      (Math.abs(dist - best) <= 1e-8 && Math.abs(t - playhead) < Math.abs(time - playhead))
    ) {
      time = t;
      best = dist;
    }
  }
  // Snap close clicks to the actual analytical events. Limit the window
  // so short, slow or overlapping paths still allow intermediate scrubbing.
  const { impactTimeSec, apexTimeSec } = trace.summary;
  for (const event of [0, apexTimeSec, impactTimeSec]) {
    if (Math.abs(event - time) > impactTimeSec * 0.035) continue;
    const p = points.find((q) => Math.abs(q.time - event) < 1e-7);
    if (p && Math.hypot(p.u - u, p.v - v) < 6) return event;
  }
  return Math.min(impactTimeSec, Math.max(0, time));
}

export interface Moment {
  label: string;
  time: number;
  id: string;
}
export function moments(m: SimulationMeasurements, s: ObjectFlightSummary): Moment[] {
  const t = s.impactTimeSec;
  const point = (label: string, time: number) => ({ label, time, id: s.objectId });
  if (m.familyId === 'inclined_plane') {
    if (t === 0) return [point('At rest', 0)];
    return [point('Release', 0), point('Half time', t / 2), point('Bottom', t)];
  }
  const release = point(m.familyId === 'projectile_motion' ? 'Launch' : 'Start', 0);
  if (m.familyId === 'comparative_free_fall') {
    const impacts = m.objectSummaries
      .filter((obj) => obj.impactTimeSec > 0)
      .sort((a, b) => a.impactTimeSec - b.impactTimeSec);
    const last = impacts.at(-1);
    if (!last) return [release];
    if (impacts.length === 2 && Math.abs(last.impactTimeSec - impacts[0]!.impactTimeSec) < 1e-7)
      return [release, point('Half time', last.impactTimeSec / 2), point('Both land', last.impactTimeSec)];
    return [
      release,
      ...impacts.map((obj) => ({ id: obj.objectId, time: obj.impactTimeSec, label: obj.label + ' lands' })),
    ];
  }
  if (t === 0) return [release];
  return [
    release,
    s.apexTimeSec > 0 && s.apexTimeSec < t ? point('Peak', s.apexTimeSec) : point('Half time', t / 2),
    point('Landing', t),
  ];
}

export function observation(m: SimulationMeasurements, s: ObjectFlightSummary, t: number) {
  const o = m.objects.find((obj) => obj.objectId === s.objectId)!;
  const precise = (n: number) => Number(n.toFixed(2)).toString();
  if (m.familyId === 'inclined_plane') {
    if (!m.totalDurationSec) return 'Static friction balances the pull down the ramp. The net force is zero.';
    if (t >= m.totalDurationSec)
      return 'The block reaches the bottom at ' + precise(s.impactSpeedMpS) + ' m/s.';
    return (
      'The net force along the slope is ' +
      precise(Math.hypot(o.netForceN.x, o.netForceN.y)) +
      ' N. It changes the speed of the block.'
    );
  }
  if (m.familyId === 'comparative_free_fall' && m.objectSummaries.length === 2) {
    const [a, b] = m.objectSummaries;
    const gap = a!.impactTimeSec - b!.impactTimeSec;
    if (Math.abs(gap) < 1e-7) {
      if (
        m.dragRegime === 'vacuum' &&
        a!.initialPositionM.y === b!.initialPositionM.y &&
        a!.initialVelocityMpS.y === b!.initialVelocityMpS.y
      ) {
        return 'Both land together. Without air resistance, mass makes no difference to their fall time.';
      }
      return 'Both reach the ground together in this setup.';
    }
    const first = gap < 0 ? a! : b!;
    return (
      first.label +
      ' lands ' +
      (Math.abs(gap) < 0.005 ? 'less than 0.01' : Math.abs(gap).toFixed(2)) +
      ' s earlier. Compare the two objects at the first landing.'
    );
  }
  if (t >= s.impactTimeSec)
    return (
      'Just before contact, the speed is ' +
      precise(s.impactSpeedMpS) +
      ' m/s. The model stops the object at the ground.'
    );
  if (s.apexTimeSec > 0 && Math.abs(t - s.apexTimeSec) < 1e-7) {
    const horizontal = Math.abs(o.velocityMpS.x);
    return (
      'At the peak, vertical speed is zero. ' +
      (horizontal > 0.005 ? 'Sideways speed is still ' + precise(horizontal) + ' m/s. ' : '') +
      'Gravity still pulls down.'
    );
  }
  const vy = Math.abs(o.velocityMpS.y);
  if (t === 0)
    return 'Launch speed splits into horizontal and vertical motion. Drag along the path to see how each changes.';
  return (
    (o.velocityMpS.y > 0 ? 'Rising at ' : 'Falling at ') +
    precise(vy) +
    ' m/s. ' +
    (m.dragRegime === 'vacuum'
      ? 'Gravity changes vertical speed while horizontal speed stays constant.'
      : 'Air resistance acts against the direction of motion.')
  );
}
