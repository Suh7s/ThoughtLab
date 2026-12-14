import {
  DEFAULT_PROJECTILE_CONFIG,
  DEFAULT_FREE_FALL_CONFIG,
  DEFAULT_RAMP_CONFIG,
  evaluateExperimentAtTime,
  type ExperimentConfig,
} from '../../shared/index.js';
import { curves, type Curve } from '../../shared/physics/curves.js';
import { defaults, frame, timelines, type Setup, type Frame } from '../../shared/physics/labMotion.js';
import type { Shared } from '../state/simulationLinks';

// A guided trial varies one input. Both the illustration and the assessment use
// the regular lab model, including its units, approximations and bounds.
export interface Dial {
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
}
export interface Motion {
  family: 'motion';
  focusId: string;
  config: ExperimentConfig;
}
export interface Scene {
  family: 'scene';
  model: Curve;
  setup: Setup;
}
export type Subject = Motion | Scene;

export interface Trial {
  input: number;
  subject: Subject;
  end: number;
  unit: string;
  value: number;
}
export interface Model {
  name: string;
  dial: Dial;
  measure: string;
  unit: string;
  equation: string;
  assumption: string;
  run: (input: number) => Trial;
}
export function quantize(dial: Dial, value: number) {
  const safe = Math.min(dial.max, Math.max(dial.min, value));
  return Number((dial.min + Math.round((safe - dial.min) / dial.step) * dial.step).toFixed(6));
}
export function format(value: number, unit: string, digits = 2) {
  const n = Number(value.toFixed(digits));
  return String(n) + (unit && !['°', '%', '×'].includes(unit) ? ' ' : '') + unit;
}

function motion(
  config: ExperimentConfig,
  input: number,
  index: number,
  field: 'horizontalRangeM' | 'impactTimeSec' | 'impactSpeedMpS',
): Trial {
  const m = evaluateExperimentAtTime(config, 0);
  return {
    input,
    subject: { family: 'motion', config, focusId: m.objectSummaries[index]!.objectId },
    end: m.totalDurationSec,
    unit: 's',
    value: m.objectSummaries[index]![field],
  };
}

export const launch: Model = {
  name: 'Projectile motion',
  dial: { label: 'Launch angle', unit: '°', min: 5, max: 85, step: 1 },
  measure: 'Landing distance',
  unit: 'm',
  equation: 'R = v₀² sin(2θ) / g',
  assumption: 'Same launch and landing height, no air drag. Launch speed is 20 m/s and gravity is 9.81 m/s².',
  run(angle) {
    const base = DEFAULT_PROJECTILE_CONFIG;
    return motion(
      {
        ...base,
        params: {
          ...base.params,
          objects: base.params.objects.map((o) => ({ ...o, launchAngleDeg: angle })),
        },
      },
      angle,
      0,
      'horizontalRangeM',
    );
  },
};
export const drop: Model = {
  name: 'Free fall',
  dial: { label: 'Mass of ball B', unit: 'kg', min: 0.1, max: 5, step: 0.05 },
  measure: 'Fall time',
  unit: 's',
  equation: 'Fᵈ = ½ρCᵈAv²    ·    aᵈ = Fᵈ / m',
  assumption:
    'Both balls start from rest at 25 m. Same radius and drag coefficient, still air. Ball A is always 5 kg.',
  run(mass) {
    const base = DEFAULT_FREE_FALL_CONFIG;
    return motion(
      {
        ...base,
        title: 'A race through air',
        params: {
          ...base.params,
          dragRegime: 'quadratic_air_drag',
          objects: base.params.objects.map((o, i) => ({
            ...o,
            label: i ? 'Ball B' : 'Ball A',
            massKg: i ? mass : 5,
          })),
        },
      },
      mass,
      1,
      'impactTimeSec',
    );
  },
};
export const ramp: Model = {
  name: 'Friction ramp',
  dial: { label: 'Ramp angle', unit: '°', min: 1, max: 60, step: 1 },
  measure: 'Speed at bottom',
  unit: 'm/s',
  equation: 'tan θ > μₛ    ·    a = g (sin θ − μₖ cos θ)',
  assumption:
    'A block starts from rest on a 10 m ramp. Static friction coefficient 0.50, kinetic coefficient 0.25. A held block never reaches the bottom.',
  run(angle) {
    const base = DEFAULT_RAMP_CONFIG;
    return motion(
      { ...base, params: { ...base.params, inclineAngleDeg: angle } },
      angle,
      0,
      'impactSpeedMpS',
    );
  },
};

interface Options {
  fixed?: Partial<Setup>;
  end?: number;
  output?: (f: Frame) => number;
  equation?: string;
  min?: number;
  max?: number;
  step?: number;
}
export function scene(
  name: string,
  axis: 'x' | 'p',
  measure: string,
  unit: string,
  options: Options = {},
): Model {
  const model = curves.find((m) => m.name === name);
  if (!model) throw Error('Missing model for ' + name);
  const timeline = timelines[name]!;
  const control = model[axis];
  const parts = /^(.+?) \(([^()]+)\)$/.exec(control[0]);
  const setup = { ...defaults(model), ...options.fixed };
  const end = options.end ?? timeline.end;
  return {
    name,
    measure,
    unit,
    dial: {
      label: parts?.[1] ?? control[0],
      unit: parts?.[2] ?? '',
      min: options.min ?? control[1],
      max: options.max ?? control[2],
      step: options.step ?? control[4],
    },
    equation: options.equation ?? model.equation,
    assumption: model.scope,
    run(input: number): Trial {
      const next = { ...setup, [axis]: input };
      const f = frame(model, next, end);
      return {
        input,
        subject: { family: 'scene', model, setup: next },
        end,
        unit: timeline.unit,
        value: options.output ? options.output(f) : f.live,
      };
    },
  };
}

export function openScene(trial: Trial, progress: number): Shared {
  const subject = trial.subject;
  if (subject.family !== 'scene') throw Error('Expected a library simulation');
  const t = trial.end * progress;
  const { x, p, q } = frame(subject.model, subject.setup, t);
  return { index: curves.indexOf(subject.model), x, p, q, t };
}
