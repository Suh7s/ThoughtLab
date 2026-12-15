import { z } from 'zod';
import {
  DEFAULT_FREE_FALL_CONFIG, DEFAULT_PROJECTILE_CONFIG, DEFAULT_RAMP_CONFIG,
  ExperimentConfigSchema, evaluateExperimentAtTime,
  type ExperimentConfig, type ExperimentTrajectoryData, type SimulationMeasurements,
} from '../../shared/index.js';

export const levels = {
  Explore: 'Use very short sentences, everyday words and a concrete analogy. Invite one observation.',
  Learn: 'Explain in steps and invite a prediction. Define each new symbol.',
  Advanced: 'Derive the relevant equation from physical laws. Include SI units and assumptions.',
  Research: 'Discuss the model, numerical limitations, uncertainty and an independent validation check. Never invent sources.',
};
export type Level = keyof typeof levels;
export const languages = ['Match my question', 'English', 'हिन्दी', 'తెలుగు', 'தமிழ்', 'ಕನ್ನಡ', 'বাংলা', 'മലയാളം', 'मराठी', 'Español', 'Français', 'Deutsch', '中文', '日本語', 'العربية'];
export const VERSION = 'ThoughtLab/1';
const configSchema = ExperimentConfigSchema.refine(c => {
  if (c.familyId === 'inclined_plane') return c.params.initialSpeedAlongRampMpS === 0;
  const ids = c.params.objects.map(o => o.id);
  return new Set(ids).size === ids.length;
});
const runSchema = z.object({
  version: z.literal(VERSION), config: configSchema,
  mode: z.enum(['Explore', 'Learn', 'Advanced', 'Research']),
  task: z.string().trim().max(240).default(''),
  original: configSchema.optional(),
}).refine(r => !r.original || r.original.familyId === r.config.familyId);
export type Run = z.infer<typeof runSchema>;
export interface Entry {run: Run; note: string; result: string; time: string; explanation?: string}
export function entry(run:Run,note='',explanation?:string): Entry {
  return {run,note,result:outcome(evaluateExperimentAtTime(run.config,0)),time:new Date().toISOString(),explanation};
}
export function parseRun(input: string): Run | undefined {
  if (input.length > 32000) return;
  try {
    return runSchema.parse(JSON.parse(input.startsWith('#lab=') ? decodeURIComponent(input.slice(5)) : input));
  } catch { return; }
}
export function runHash(run: Run) {
  return '#lab=' + encodeURIComponent(JSON.stringify(runSchema.parse(run)));
}
export function shareLink(run: Run) {
  return location.origin + location.pathname + runHash(run);
}
export function describe(config: ExperimentConfig, m: SimulationMeasurements, mode: Level) {
  const first = m.objectSummaries[0]!;
  const g = config.params.gravityMpS2;
  if (config.familyId === 'inclined_plane') {
    const { staticFrictionCoeff: s, inclineAngleDeg: a } = config.params;
    const limit = Math.atan(s) * 180 / Math.PI;
    if (mode === 'Explore') return m.totalDurationSec ? 'The slope is steep enough to make the block slip. Try a rougher surface.' : 'The surface grips the block. Tilt the ramp a little more and see when it slips.';
    if (mode === 'Learn') return 'At ' + a + '° the block ' + (m.totalDurationSec ? 'slides.' : 'stays still.') + ' Gravity wins above ' + limit.toFixed(2) + '°. Sliding friction then slows the descent.';
    return 'At release, mg sin θ > μₛmg cos θ gives θ > arctan μₛ ≈ ' + limit.toFixed(3) + '°. ' +
      (mode === 'Research' ? 'Rigid contact, constant coefficients and zero initial speed. Sweep θ across the threshold.' : 'Once sliding, a = g(sin θ − μₖ cos θ).');
  }
  const drop = config.familyId === 'comparative_free_fall';
  const air = m.dragRegime !== 'vacuum';
  if (mode === 'Explore') return air ? 'Air pushes against moving objects. Try turning it off and watch the paths change.' : drop ? 'Try dropping two balls of different weights from the same height. Watch which one lands first.' : 'Gravity bends the path down. Try the same throw on the Moon. How far will it go?';
  if (mode === 'Learn') return air ? 'Drag opposes motion. Double the speed and the drag force becomes four times as large for the same object.' :
    'Gravity changes upward speed by −' + g + ' m/s each second. ' + (drop ? 'Objects dropped together from the same height land together.' : 'Sideways speed stays constant throughout the flight.');
  if (mode === 'Research') return air ? 'Quadratic drag integrated by RK4. Check sensitivity to air density and sphere radius. No wind or lift.' : 'Closed-form motion at constant g. Check energy up to impact. No rotation, curvature or drag.';
  return air ? 'Combine F = ma with Fᵈ = −½ρCᵈA|v|v to integrate both velocity components.' :
    'Integrate aᵧ = −g to get vᵧ = v₀ᵧ − gt. Integrate again to get y = y₀ + v₀ᵧt − ½gt². First contact at ' + first.impactTimeSec.toFixed(3) + ' s for body 1.';
}
export function outcome(m: SimulationMeasurements) {
  return m.objectSummaries.map((s, i) => m.familyId === 'inclined_plane'
    ? (m.totalDurationSec ? 'Slides to the bottom in ' + m.totalDurationSec.toFixed(3) + ' s' : 'Holds at rest')
    : 'Body ' + (i+1) + ' · ' + s.impactTimeSec.toFixed(3) + ' s to ground · ' + s.horizontalRangeM.toFixed(3) + ' m horizontal · ' + s.impactSpeedMpS.toFixed(3) + ' m/s at impact').join('\n');
}
export function challenge(family: ExperimentConfig['familyId']) {
  if (family === 'inclined_plane') return {
    q: 'At 30° with static friction 0.50, will the block move?', options: ['Stay still', 'Slide'], correct: 1,
    why: 'The tipping point is about 26.57°. The downhill pull beats the grip at 30°.',
    before: DEFAULT_RAMP_CONFIG, after: { ...DEFAULT_RAMP_CONFIG, params: { ...DEFAULT_RAMP_CONFIG.params, inclineAngleDeg: 30 } },
  };
  if (family === 'comparative_free_fall') return {
    q: 'From 25 m without air, which ball lands first?', options: ['5 kg', 'Together', '0.2 kg'], correct: 1,
    why: 'Gravity speeds both up equally. Turn air resistance on to try a different race.',
    before: DEFAULT_FREE_FALL_CONFIG, after: DEFAULT_FREE_FALL_CONFIG,
  };
  return {
    q: 'Same 45° throw in a vacuum. How far will it go on the Moon compared with Earth?',
    options: ['Less far', 'Same distance', 'Farther'], correct: 2,
    why: 'Weaker gravity gives the ball more time to move sideways.',
    before: DEFAULT_PROJECTILE_CONFIG, after: { ...DEFAULT_PROJECTILE_CONFIG, title: 'A throw on the Moon', params: { ...DEFAULT_PROJECTILE_CONFIG.params, gravityMpS2: 1.62 } },
  };
}
export function download(file: string, data: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = 'thoughtlab-' + file;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
export function series(t: ExperimentTrajectoryData) {
  return t.samples.flatMap(s => s.objects.map((o, i) => ({
    time_s: s.timeSec, body: i+1, phase: o.motionPhase, x_m: o.positionM.x, y_m: o.positionM.y,
    vx_m_s: o.velocityMpS.x, vy_m_s: o.velocityMpS.y, ax_m_s2: o.accelerationMpS2.x, ay_m_s2: o.accelerationMpS2.y,
    net_fx_N: o.netForceN.x, net_fy_N: o.netForceN.y, kinetic_J: o.kineticEnergyJ, potential_J: o.potentialEnergyJ,
  })));
}
// Only controlled numeric data, motion phases and static headers are exported to spreadsheets.
export function csv(rows: Record<string,number|string>[]) {
  return [Object.keys(rows[0]!).join(','), ...rows.map(row => Object.values(row).join(','))].join('\n');
}
export function notebook(run: Run, t: ExperimentTrajectoryData) {
  const rows = series(t);
  return JSON.stringify({ nbformat: 4, nbformat_minor: 4, metadata: { thoughtlab: run },
    cells: [
      { cell_type: 'markdown', metadata: {}, source: ['# ThoughtLab · ' + run.config.familyId + '\nSI simulation samples. Configuration is in notebook metadata. Rows after impact may show stopped bodies.'] },
      { cell_type: 'code', execution_count: null, outputs: [], metadata: {}, source: [
        'import json\nimport matplotlib.pyplot as plt\n',
        'samples = json.loads(' + JSON.stringify(JSON.stringify(rows)) + ')\n',
        'for body in sorted({s["body"] for s in samples}):\n',
        '    group = [s for s in samples if s["body"] == body]\n',
        '    plt.plot([s["time_s"] for s in group], [s["y_m"] for s in group], label=str(body))\n',
        'plt.xlabel("Time (s)")\nplt.ylabel("Height (m)")\nplt.legend()\nplt.show()',
      ] },
    ] }, null, 2);
}

export function sweepBounds(c: ExperimentConfig) {
  switch(c.familyId) {
    case 'inclined_plane': return { name: 'Angle (°)', key: 'angle_deg', min: 0, max: 85 };
    case 'projectile_motion': return { name: 'Body 1 launch angle (°)', key: 'angle_deg', min: 0, max: 90 };
    case 'comparative_free_fall': return { name: 'Gravity (m/s²)', key: 'gravity_m_s2', min: 0.1, max: 30 };
  }
}
export function sweepConfig(c: ExperimentConfig, value: number): ExperimentConfig {
  if (c.familyId === 'inclined_plane') return {...c, params: {...c.params, inclineAngleDeg: value}};
  if (c.familyId === 'comparative_free_fall') return {...c, params: {...c.params, gravityMpS2: value}};
  return {...c, params: {...c.params, objects: c.params.objects.map((o,i) => i ? o : {
    ...o, launchAngleDeg: value, velocityMode: 'polar' as const,
    launchSpeedMpS: o.velocityMode === 'components' ? Math.hypot(o.vx0MpS!, o.vy0MpS!) : o.launchSpeedMpS,
  })}};
}
export function trial(c: ExperimentConfig, value: number) {
  const m = evaluateExperimentAtTime(sweepConfig(c, value), 0);
  const s = m.objectSummaries[0]!;
  return { [sweepBounds(c).key]: value, duration_s: s.impactTimeSec, range_m: s.horizontalRangeM,
    end_speed_m_s: s.impactSpeedMpS, ...(c.familyId === 'inclined_plane' ? {slides: Number(m.totalDurationSec > 0)} : {}) };
}
export function compareData(c: ExperimentConfig, input: string, body: number) {
  const lines = input.trim().split(/\r?\n/);
  if (/^time_s\s*,\s*y_m$/i.test(lines[0]!.trim())) lines.shift();
  if (lines.length > 500) throw Error('Use up to 500 samples.');
  const duration = evaluateExperimentAtTime(c, 0).objectSummaries[body]!.impactTimeSec;
  return lines.map((line, i) => {
    const pair = line.split(',');
    const [time, y] = pair.map(Number);
    if (pair.length !== 2 || pair.some(x => !x.trim() || !Number.isFinite(Number(x))) || time! < 0 || time! > duration + 1e-9 || Math.abs(y!) > 1e7)
      throw Error('Check sample ' + (i+1) + '. Use time in seconds within this motion and height in metres.');
    const predicted = evaluateExperimentAtTime(c, time!).objects[body]!.positionM.y;
    return {time_s: time!, y_m: y!, model_m: predicted, residual_m: y! - predicted};
  });
}
