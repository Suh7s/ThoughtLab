import { displayMeasurements } from '../visualization/bodyNames';
import {
  DEFAULT_FREE_FALL_CONFIG,
  DEFAULT_PROJECTILE_CONFIG,
  DEFAULT_RAMP_CONFIG,
  evaluateExperimentAtTime,
  ExperimentConfigSchema,
  type ExperimentConfig,
  type TutorResponse,
  type TutorScientificContext,
  type SimulationMeasurements,
} from '../../shared/index.js';
import { EXPERIMENT_PRESETS, GRAVITY_PRESETS, STARTER_CURIOSITY_PROMPTS } from './presets';
import { describe, outcome, type Level } from './discovery';

function withGravity(config: ExperimentConfig, gravityMpS2: number) {
  return { ...config, params: { ...config.params, gravityMpS2 } } as ExperimentConfig;
}

// Only explicit commands can edit the experiment. A question about the physics
// should leave the selected object, medium, planet and clock alone.
function command(q: string, ctx: TutorScientificContext): ExperimentConfig | undefined {
  const c = ctx.currentConfig;
  if (
    q === STARTER_CURIOSITY_PROMPTS[0]!.toLowerCase().replace(/[.?!]+$/, '') ||
    /^(?:compare )?30°.*60°/.test(q)
  )
    return EXPERIMENT_PRESETS[1]!.config;
  if (q === STARTER_CURIOSITY_PROMPTS[2]!.toLowerCase().replace(/[.?!]+$/, '')) {
    const b = DEFAULT_FREE_FALL_CONFIG;
    return {
      ...b,
      title: 'Drop from 35 m in air',
      params: {
        ...b.params,
        dragRegime: 'quadratic_air_drag',
        objects: b.params.objects.map((o) => ({ ...o, y0M: 35 })),
      },
    };
  }
  if (q === STARTER_CURIOSITY_PROMPTS[4]!.toLowerCase().replace(/[.?!]+$/, '')) {
    const b = DEFAULT_PROJECTILE_CONFIG;
    return {
      ...b,
      title: 'Moon cliff launch',
      params: {
        ...b.params,
        gravityMpS2: 1.62,
        objects: b.params.objects.map((o) => ({ ...o, y0M: 15, launchSpeedMpS: 25 })),
      },
    };
  }
  if (
    q === STARTER_CURIOSITY_PROMPTS[3]!.toLowerCase().replace(/[.?!]+$/, '') ||
    /^(?:halve (?:the )?gravity|half gravity|gravity halved)$/.test(q)
  )
    return withGravity(c, c.params.gravityMpS2 / 2);
  if (/^(?:free fall|drop two spheres)$/.test(q)) return DEFAULT_FREE_FALL_CONFIG;
  if (/^(?:ramp|friction ramp|inclined plane)$/.test(q)) return DEFAULT_RAMP_CONFIG;
  if (/^(?:projectile|projectile motion)$/.test(q)) return DEFAULT_PROJECTILE_CONFIG;
  const planet = GRAVITY_PRESETS.find((g) =>
    new RegExp(
      '^(?:(?:set|change|switch|use|try|simulate|launch|run|show me|what if we (?:were|launched)) (?:it )?(?:the )?(?:gravity )?(?:to |on )?(?:the )?)?(?:on )?(?:the )?' +
        g.id +
        '(?: gravity)?$',
    ).test(q),
  );
  if (planet) return withGravity(c, planet.valueMpS2);
  if (c.familyId !== 'inclined_plane') {
    const air = /^(?:(?:turn on|enable|add|use|with) )?(?:air drag|drag|air resistance)(?: on)?$/.test(q);
    if (
      air ||
      /^(?:vacuum|no air|(?:use |in )?(?:a )?vacuum|(?:turn off|disable|remove|without|no) (?:drag|air drag|air resistance)|(?:air )?drag off)$/.test(
        q,
      )
    )
      return {
        ...c,
        params: { ...c.params, dragRegime: air ? 'quadratic_air_drag' : 'vacuum' },
      } as ExperimentConfig;
  }
  const change =
    /^(?:(?:set|increase|change|decrease|tilt) (?:the )?)?(ramp(?: angle)?|incline|angle|launch angle|launch speed|speed|gravity|static friction|kinetic friction|height|mass) (?:to |at )?(-?(?:\d+\.?\d*|\.\d+))\s*(°|degrees?|m\/s²|m\/s|kg|m)?$/.exec(
      q,
    );
  if (!change) return;
  const [, key, raw, unit] = change;
  const value = Number(raw);
  const units: Record<string, RegExp> = {
    gravity: /^m\/s²$/,
    speed: /^m\/s$/,
    'launch speed': /^m\/s$/,
    mass: /^kg$/,
    height: /^m$/,
  };
  if (unit && !(units[key!] ?? (/friction/.test(key!) ? /^$/ : /^(?:°|degrees?)$/)).test(unit)) return;
  if (key === 'gravity') return withGravity(c, value);
  if (
    /^(ramp|incline|static|kinetic)/.test(key!) ||
    (c.familyId === 'inclined_plane' && (key === 'angle' || key === 'mass'))
  ) {
    const base = c.familyId === 'inclined_plane' ? c : DEFAULT_RAMP_CONFIG;
    const field =
      key === 'static friction'
        ? 'staticFrictionCoeff'
        : key === 'kinetic friction'
          ? 'kineticFrictionCoeff'
          : key === 'mass'
            ? 'massKg'
            : 'inclineAngleDeg';
    return { ...base, params: { ...base.params, [field]: value } };
  }
  if (c.familyId === 'inclined_plane') return;
  const id = c.params.objects.find((b) => b.id === ctx.selectedObjectId)?.id ?? c.params.objects[0]!.id;
  if (key === 'height' || key === 'mass') {
    const field = key === 'height' ? 'y0M' : 'massKg';
    return {
      ...c,
      params: {
        ...c.params,
        objects: c.params.objects.map((o) => (o.id === id ? { ...o, [field]: value } : o)),
      },
    } as ExperimentConfig;
  }
  if (c.familyId !== 'projectile_motion') return;
  const initial = evaluateExperimentAtTime(c, 0).objectSummaries;
  return {
    ...c,
    params: {
      ...c.params,
      objects: c.params.objects.map((o, i) =>
        o.id !== id
          ? o
          : {
              ...o,
              velocityMode: 'polar',
              launchAngleDeg: key?.includes('angle') ? value : initial[i]!.launchAngleDeg,
              launchSpeedMpS: key?.includes('speed') ? value : initial[i]!.launchSpeedMpS,
            },
      ),
    },
  };
}

const fmt = (v: number) => String(Number(v.toFixed(3)));

function answer(q: string, ctx: TutorScientificContext, m: SimulationMeasurements, level: Level) {
  const c = ctx.currentConfig;
  const s = m.objectSummaries.find((o) => o.objectId === ctx.selectedObjectId) ?? m.objectSummaries[0]!;
  const o = m.objects.find((o) => o.objectId === s.objectId)!;
  const air = m.dragRegime !== 'vacuum',
    g = m.gravityMpS2;
  const now = 'At ' + fmt(m.sampleTimeSec) + ' s, ' + o.label;
  const detail = level === 'Research' || level === 'Advanced';
  if (/moon/.test(q) && /earth/.test(q)) {
    return (
      [GRAVITY_PRESETS[0], GRAVITY_PRESETS[1]]
        .map((p) => p.label + ' · ' + outcome(evaluateExperimentAtTime(withGravity(c, p.valueMpS2), 0)))
        .join('\n') + '\nOnly gravity changes in this comparison.'
    );
  }
  if (/mass/.test(q) && /double|cancel/.test(q)) {
    return 'Doubling mass doubles weight (mg) and kinetic energy at the same speed (½mv²). In vacuum the acceleration is still g because mass cancels in mg/m. With drag, a heavier ball of the same size loses less speed to air resistance.';
  }
  if (/energy/.test(q)) {
    return (
      now +
      ' has ' +
      fmt(o.kineticEnergyJ) +
      ' J of motion energy and ' +
      fmt(o.potentialEnergyJ) +
      ' J of gravitational potential energy above the ground. ' +
      (c.familyId === 'inclined_plane'
        ? 'Sliding friction transfers mechanical energy into heat.'
        : air
          ? 'Drag transfers some mechanical energy to the surroundings.'
          : 'Their sum stays constant during flight until impact.') +
      (detail ? ' K = ½mv² and U = mg(y − y_ground).' : '')
    );
  }
  if (/force|vector|arrow|weight/.test(q)) {
    return (
      now +
      ' weighs ' +
      fmt(s.weightMagnitudeN) +
      ' N. The net force is (' +
      fmt(o.netForceN.x) +
      ', ' +
      fmt(o.netForceN.y) +
      ') N. The velocity arrow shows motion. The net force points along the acceleration, which tells you how velocity changes.'
    );
  }
  if (c.familyId === 'inclined_plane') {
    const { inclineAngleDeg: a, staticFrictionCoeff: mu, kineticFrictionCoeff: k } = c.params;
    const limit = (Math.atan(mu) * 180) / Math.PI;
    const acc = g * (Math.sin((a * Math.PI) / 180) - k * Math.cos((a * Math.PI) / 180));
    return (
      'At ' +
      a +
      '° the block ' +
      (m.totalDurationSec
        ? 'slides. Kinetic friction opposes the motion, leaving ' +
          fmt(acc) +
          ' m/s² downhill. It reaches the bottom in ' +
          fmt(m.totalDurationSec) +
          ' s.'
        : 'stays still. Static friction balances the downhill pull.') +
      ' Sliding starts above ' +
      limit.toFixed(2) +
      '° for this surface.' +
      (detail ? ' The threshold is arctan(μₛ). While sliding, a = g(sin θ − μₖ cos θ).' : '')
    );
  }
  if (/terminal (?:velocity|speed)/.test(q)) {
    const b = c.params.objects.find((b) => b.id === s.objectId)!;
    const resistance = c.params.airDensityKgM3 * (b.dragCoeff ?? 0.47) * Math.PI * o.radiusM ** 2;
    if (!air || !resistance)
      return 'There is no terminal speed in this setup. Gravity keeps accelerating a falling object until impact. Enable air drag to see drag oppose the fall.';
    return (
      'In a long vertical fall, upward drag grows until it balances weight. The predicted terminal speed for ' +
      o.label +
      ' is ' +
      fmt(Math.sqrt((2 * o.massKg * g) / resistance)) +
      ' m/s. The ground may arrive first.' +
      (detail ? ' vₜ = √(2mg/(ρCᵈA)).' : '')
    );
  }
  if (/apex|peak|highest|how high|top of/.test(q)) {
    const height = fmt(s.maxElevationAboveGroundM) + ' m above ground';
    if (s.apexTimeSec <= 0)
      return 'The highest point is the start, ' + height + '. There is no upward part of this flight.';
    return (
      o.label +
      ' peaks at ' +
      height +
      ' after ' +
      fmt(s.apexTimeSec) +
      ' s. Its vertical velocity is zero for an instant, but gravity still accelerates it downward at ' +
      fmt(g) +
      ' m/s².' +
      (air ? ' At the peak, the vertical part of drag is zero.' : '')
    );
  }
  if (/land|hit the ground|time of flight|flight time|how long|fall first|faster|which .*first/.test(q)) {
    return (
      m.objectSummaries
        .map(
          (b) => b.label + ' lands at ' + fmt(b.impactTimeSec) + ' s at ' + fmt(b.impactSpeedMpS) + ' m/s.',
        )
        .join('\n') +
      (c.familyId === 'comparative_free_fall'
        ? air
          ? ' With the same shape, size and speed, drag slows a lighter ball more.'
          : ' In a vacuum, equal heights and starting vertical speeds give the same fall time, regardless of mass.'
        : '')
    );
  }
  if (/range|how far|distance|launch angle/.test(q)) {
    return (
      'Horizontal displacement is ' +
      fmt(s.horizontalRangeM) +
      ' m. ' +
      (air
        ? 'Air drag reduces sideways speed as the object travels.'
        : 'Sideways speed stays constant, so multiply ' +
          fmt(s.initialVelocityMpS.x) +
          ' m/s by ' +
          fmt(s.impactTimeSec) +
          ' s of flight.') +
      (detail && !air ? ' For equal launch and landing heights, R = v₀² sin(2θ)/g.' : '')
    );
  }
  if (/mass|heav|light(er)?\b|drag|air resistance/.test(q)) {
    return (
      'In a vacuum, doubling mass doubles the pull of gravity and the resistance to acceleration. They cancel in a = F/m. With air drag, the same drag force slows a lighter object more.' +
      (detail ? ' For fixed area and drag coefficient, drag grows as speed squared.' : '')
    );
  }
  if (/velocity|speed|acceleration|momentum|position/.test(q)) {
    return (
      now +
      ' moves at ' +
      fmt(o.speedMpS) +
      ' m/s. Its velocity is (' +
      fmt(o.velocityMpS.x) +
      ', ' +
      fmt(o.velocityMpS.y) +
      ') m/s and its acceleration is (' +
      fmt(o.accelerationMpS2.x) +
      ', ' +
      fmt(o.accelerationMpS2.y) +
      ') m/s².' +
      (/momentum/.test(q)
        ? ' Momentum magnitude is ' + fmt(o.massKg * o.speedMpS) + ' kg·m/s.'
        : ' Horizontal is first, then vertical.')
    );
  }
  if (
    /what changed|compare.*before|before and after/.test(q) &&
    ctx.previousCommittedConfig?.familyId === c.familyId
  )
    return (
      'Before · ' +
      outcome(evaluateExperimentAtTime(ctx.previousCommittedConfig, 0)) +
      '\nNow · ' +
      outcome(m)
    );
  if (/gravity|moon|mars|jupiter|earth|explain|formula|equation|why|hint|show|what changed/.test(q))
    return describe(c, m, /formula|equation/.test(q) ? 'Advanced' : level) + '\n' + outcome(m);
}

export function localTurn(
  requestId: string,
  message: string,
  ctx: TutorScientificContext,
  level: Level,
  automatic: boolean,
): TutorResponse {
  const current = ctx.currentConfig;
  const q = message
    .toLowerCase()
    .trim()
    .replace(/^please +/, '')
    .replace(/[.?!]+$/, '');
  const candidate = automatic ? undefined : command(q, ctx);
  const parsed = candidate && ExperimentConfigSchema.safeParse(candidate);
  const next = parsed?.success ? parsed.data : current;
  const changed = next !== current;
  const m = evaluateExperimentAtTime(next, changed ? 0 : ctx.simulationTimeSec);
  const previous = automatic ? ctx.previousCommittedConfig : current;
  const before =
    previous && previous.familyId === next.familyId && previous !== next
      ? outcome(evaluateExperimentAtTime(previous, 0))
      : '';
  let explanation: string | undefined;
  if (changed || automatic) {
    const why =
      candidate === EXPERIMENT_PRESETS[1]!.config
        ? 'The steeper throw goes higher and stays up longer, but moves sideways more slowly. Both cover the same horizontal distance.'
        : describe(next, m, level);
    explanation = [why, before && 'Before · ' + before, 'Now · ' + outcome(m)].filter(Boolean).join('\n\n');
  } else if (!parsed) explanation = answer(q, ctx, displayMeasurements(m), level);
  const invalid = parsed && !parsed.success;
  const overlay = /^(show|hide) (?:the )?(grid|trails?|vectors?)$/.exec(q);
  const visible = overlay?.[1] === 'show';
  if (overlay) explanation = (visible ? 'Showing ' : 'Hiding ') + overlay[2] + '.';
  const prompts =
    next.familyId === 'inclined_plane'
      ? ['Ramp 20 degrees', 'Ramp 35 degrees', 'Why does it slide?']
      : next.familyId === 'comparative_free_fall'
        ? ['Which lands first?', m.dragRegime === 'vacuum' ? 'Turn on air drag' : 'Vacuum', 'Moon']
        : ['How far does it go?', 'Moon', 'Show vectors'];
  return {
    requestId,
    baseRevision: ctx.experimentRevision,
    authoritativeConfig: next,
    authoritativeMeasurements: m,
    action: changed
      ? next.familyId === current.familyId &&
        ctx.selectedObjectId &&
        next.familyId !== 'inclined_plane' &&
        next.params.objects.some((b) => b.id === ctx.selectedObjectId)
        ? { type: 'UPDATE_EXPERIMENT', config: next, resetPlayback: true, changedFields: [] }
        : { type: 'CREATE_EXPERIMENT', config: next, resetPlayback: true }
      : invalid
        ? { type: 'CLARIFY', clarifyingQuestion: 'Try a value within the slider limits.' }
        : overlay
          ? {
              type: 'SET_VISUALIZATION',
              visualizationPatch:
                overlay[2] === 'grid'
                  ? { showGrid: visible }
                  : overlay[2]?.startsWith('trail')
                    ? { showTrajectoryTrail: visible }
                    : {
                        showVelocityVectors: visible,
                        showForceVectors: visible,
                        showAccelerationVectors: visible,
                      },
            }
          : { type: 'EXPLAIN' },
    explanation: invalid
      ? candidate?.familyId === 'inclined_plane' &&
        candidate.params.kineticFrictionCoeff > candidate.params.staticFrictionCoeff
        ? 'That setting is outside the model limits. Kinetic friction must stay at or below static friction.'
        : 'That setting is outside the model limits. Your experiment is unchanged.'
      : (explanation ??
        'I can help with this experiment’s motion, forces and energy. Try a question below, or type “open pendulum” to explore another lab.'),
    simulationCoverage: explanation || invalid ? 'simulated' : 'conceptual_only',
    suggestedPrompts: prompts,
  };
}
