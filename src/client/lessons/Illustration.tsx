import { memo, useMemo } from 'react';
import {
  evaluateExperimentAtTime,
  generateExperimentTrajectory,
  type ExperimentConfig,
} from '../../shared/index.js';
import { frame } from '../../shared/physics/labMotion.js';
import { Scene } from '../components/SimulationStage';
import { ball, blue, gold, mint, muted, label, line, list } from '../components/scenes/Drawing';
import type { Lesson } from './catalog';
import { format, type Trial } from './models';

const gx = 65,
  gy = 286,
  scale = 13;
const X = (x: number) => gx + scale * x,
  Y = (y: number) => gy - scale * y;
const grid = '#273748';

function Flight({ config, t, color }: { config: ExperimentConfig; t: number; color: string }) {
  const samples = useMemo(
    () =>
      generateExperimentTrajectory(config, 85).samples.map((s) => {
        const { x, y } = s.objects[0]!.positionM;
        return { x: X(x), y: Y(y), t: s.timeSec };
      }),
    [config],
  );
  const { x, y } = evaluateExperimentAtTime(config, t).objects[0]!.positionM;
  const point = { x: X(x), y: Y(y) };
  const trail = samples.filter((p) => p.t < t);
  const last = samples.at(-1)!;
  const points = (path: ReadonlyArray<{ x: number; y: number }>) =>
    path.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
  return (
    <g>
      <polyline
        points={points(samples)}
        stroke={color}
        strokeWidth="2.3"
        strokeDasharray="3 7"
        strokeLinecap="round"
        opacity=".75"
        fill="none"
      />
      <polyline points={points([...trail, point])} stroke={color} strokeWidth="3" fill="none" />
      {trail
        .filter((_, i) => i % 7 === 0)
        .map((p) => (
          <circle key={p.t} cx={p.x} cy={p.y} r="3.4" fill={color} />
        ))}
      {line(last.x - 5, gy - 5, last.x + 5, gy + 5, color, 2)}
      {line(last.x - 5, gy + 5, last.x + 5, gy - 5, color, 2)}
      {ball(point.x, point.y, 10, color)}
    </g>
  );
}

function ThrowGrid({ target }: { target: boolean }) {
  return (
    <>
      {list(5).map((i) => (
        <g key={i}>
          {line(gx, Y(5 * i), 625, Y(5 * i), grid, 1)}
          {line(X(10 * i), 22, X(10 * i), gy, grid, 1)}
          {i !== 0 && label(gx - 12, Y(5 * i), 5 * i + ' m', muted, 'end')}
          {label(X(10 * i), gy + 24, 10 * i + ' m', target && i === 3 ? mint : muted)}
        </g>
      ))}
      {line(44, gy, 628, gy, '#57718a')}
      {target && (
        <g>
          <rect x={X(29.5)} y={gy - 68} width={scale} height="74" fill={mint} opacity=".12" />
          {line(X(30), gy, X(30), gy - 68, mint, 2)}
          <path d={'M' + X(30) + ' ' + (gy - 68) + 'l31 10-31 10z'} fill={mint} />
          {line(X(29.5), gy, X(30.5), gy, mint, 5)}
        </g>
      )}
    </>
  );
}

function Fall({ config, t }: { config: ExperimentConfig; t: number }) {
  const { objects } = evaluateExperimentAtTime(config, t);
  return (
    <>
      {list(6).map((i) => (
        <g key={i}>
          {line(97, 290 - i * 45, 590, 290 - i * 45, i === 0 ? '#7291ab' : grid)}
          {label(83, 290 - i * 45, 5 * i + ' m', muted, 'end')}
        </g>
      ))}
      {objects.map((o, i) => {
        const x = i ? 460 : 224,
          y = 290 - 9 * o.positionM.y,
          c = i ? blue : gold;
        return (
          <g key={o.objectId}>
            {label(x, 30, (i ? 'B' : 'A') + '  ·  ' + format(o.massKg, 'kg'), c)}
            {line(x, 65, x, 290, c, 1, '3 8')}
            {line(x, 65, x, y, c, 3)}
            {ball(x, y, 13, c)}
            {label(x, 316, format(o.effectiveTimeSec, 's'), c)}
          </g>
        );
      })}
    </>
  );
}

function Incline({ config, t }: { config: ExperimentConfig; t: number }) {
  if (config.familyId !== 'inclined_plane') return null;
  const m = evaluateExperimentAtTime(config, t);
  const top = m.objectSummaries[0]!.initialPositionM;
  const block = m.objects[0]!;
  const factor = Math.min(46, 226 / top.y);
  const left = (660 - factor * top.x) / 2,
    bottom = 273;
  const right = left + factor * top.x,
    peak = bottom - factor * top.y;
  const angle = config.params.inclineAngleDeg;
  return (
    <>
      {line(50, bottom, 610, bottom, '#75869f')}
      <path
        d={'M' + left + ' ' + bottom + 'L' + right + ' ' + peak + 'V' + bottom + 'Z'}
        fill={blue}
        opacity=".085"
      />
      {line(right, bottom, right, peak, '#7898b6', 1, '4 6')}
      {line(left, bottom, right, peak, blue, 3)}
      <g transform={'translate(' + left + ' ' + bottom + ') rotate(' + -angle + ')'}>
        {list(11).map((i) => (
          <g key={i}>{line(factor * i, 0, factor * i, 6, blue, 1)}</g>
        ))}
        <g transform={'translate(' + factor * Math.hypot(block.positionM.x, block.positionM.y) + ' 0)'}>
          <rect x="-24" y="-43" width="48" height="41" rx="4" fill="#efb26b" stroke={gold} strokeWidth="2" />
          <path
            d="M-17 -36H17V-9H-17ZM-16 -35L16 -10M-16 -10L16 -35"
            fill="none"
            stroke="#986336"
            strokeWidth="2"
          />
        </g>
      </g>
      {label(left, bottom + 27, angle + '°', blue)}
      {label(330, bottom + 27, '10 m ramp', muted)}
      {label(
        right,
        bottom + 27,
        m.totalDurationSec ? (t >= m.totalDurationSec ? 'At bottom' : 'Sliding') : 'Held',
        gold,
      )}
    </>
  );
}

export function duration(trial: Trial, reference?: Trial) {
  return Math.max(trial.end, reference?.end ?? 0);
}
export function Illustration({
  trial,
  reference,
  progress,
  target = false,
  mini = false,
}: {
  trial: Trial;
  reference?: Trial;
  progress: number;
  target?: boolean;
  mini?: boolean;
}) {
  const { subject } = trial;
  const t = duration(trial, reference) * progress;
  let view;
  if (subject.family === 'scene') {
    view = <Scene {...frame(subject.model, subject.setup, Math.min(t, trial.end))} vectors trails />;
  } else if (subject.config.familyId === 'projectile_motion') {
    view = (
      <>
        <ThrowGrid target={target} />
        {reference?.subject.family === 'motion' && (
          <Flight config={reference.subject.config} t={t} color={gold} />
        )}
        <Flight config={subject.config} t={t} color={blue} />
      </>
    );
  } else if (subject.config.familyId === 'comparative_free_fall') {
    view = <Fall config={subject.config} t={t} />;
  } else {
    view = <Incline config={subject.config} t={t} />;
  }
  return (
    <svg className={'guided-svg' + (mini ? ' mini' : '')} viewBox="0 0 660 340" aria-hidden="true">
      {view}
    </svg>
  );
}

export const Preview = memo(function Preview({ lesson }: { lesson: Lesson }) {
  const trial = lesson.model.run(lesson.to);
  const dual = lesson.id === 'two-throws';
  const point = dual ? 0.39 : trial.unit === '%' ? 0.92 : 0.56;
  return (
    <Illustration
      trial={trial}
      reference={dual ? lesson.model.run(lesson.from) : undefined}
      progress={point}
      mini
    />
  );
});
