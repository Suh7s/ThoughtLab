import { memo, useEffect, useRef, useState } from 'react';
import type { ExperimentTrajectoryData } from '../../shared/index.js';
import { Icon } from './LabIcons';

type Run = ExperimentTrajectoryData;
const current = '#91c4ff',
  previous = '#efcb92';
function PreviewGraph({ run, original, index }: { run: Run; original?: Run; index: number }) {
  const family = run.config.familyId;
  const now = run.objectSummaries[index]!;
  const old = original?.objectSummaries.find((s) => s.objectId === now.objectId);
  if (family === 'comparative_free_fall') {
    const longest = Math.max(run.totalDurationSec, original?.totalDurationSec ?? 0, 0.001);
    return (
      <svg viewBox="0 0 152 68" aria-hidden="true">
        {run.objectSummaries.map((s, i) => {
          const y = ((i + 0.5) * 60) / run.objectSummaries.length + 4;
          const was = original?.objectSummaries.find((a) => a.objectId === s.objectId);
          return (
            <g key={s.objectId}>
              <text x={2} y={y + 4} fontSize="12" fill={i === index ? current : '#d1d9e6'}>
                {String.fromCharCode(65 + i)}
              </text>
              {was && (
                <line
                  x1={20}
                  y1={y - 4}
                  x2={20 + (125 * was.impactTimeSec) / longest}
                  y2={y - 4}
                  stroke={previous}
                  strokeDasharray="4 3"
                  strokeWidth={2}
                />
              )}
              <line
                x1={20}
                y1={y + 2}
                x2={20 + (125 * s.impactTimeSec) / longest}
                y2={y + 2}
                stroke={i === index ? current : '#acbdcc'}
                strokeWidth={3}
                strokeLinecap="round"
              />
            </g>
          );
        })}
      </svg>
    );
  }
  const ramps = family === 'inclined_plane';
  const series: { run: Run; index: number; color: string }[] = [{ run, index, color: current }];
  if (old && original)
    series.unshift({ run: original, index: original.objectSummaries.indexOf(old), color: previous });
  const paths = series.map((s) => {
    const height = s.run.worldBounds.groundHeightM;
    if (ramps) {
      const p = s.run.objectSummaries[s.index]!.initialPositionM;
      return [
        { x: 0, y: 0 },
        { x: p.x, y: p.y - height },
      ];
    }
    return s.run.samples.map((sample) => {
      const p = sample.objects[s.index]!.positionM;
      return { x: p.x, y: p.y - height };
    });
  });
  const pts = paths.flat();
  const left = Math.min(...pts.map((p) => p.x)),
    right = Math.max(...pts.map((p) => p.x));
  const scale = Math.min(134 / Math.max(1, right - left), 52 / Math.max(1, ...pts.map((p) => p.y)));
  return (
    <svg viewBox="0 0 152 68" aria-hidden="true">
      <path d="M2 60h148" stroke="#57708a" strokeWidth="1.3" />
      {paths.map((path, i) => {
        const color = series[i]!.color;
        const coords = path.map((p) => [76 + (p.x - (right + left) / 2) * scale, 60 - p.y * scale] as const);
        const last = coords.at(-1)!;
        return (
          <g key={color}>
            <polyline
              points={coords.map((c) => c.join(',')).join(' ')}
              stroke={color}
              fill="none"
              strokeDasharray={color === previous ? '4 4' : undefined}
              strokeWidth={2.2}
            />
            <circle cx={last[0]} cy={last[1]} r={3.5} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}

// Bring the outcome to a learner who has scrolled past the simulation to edit
// the sliders. No second clock or physics model is used.
export const MobilePreview = memo(function MobilePreview({
  run,
  original,
  selected,
}: {
  run: Run;
  original?: Run;
  selected: string;
}) {
  const marker = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    const panel = marker.current?.parentElement;
    const stage = panel?.closest('.workbench-three-col')?.querySelector('.svg-stage-container');
    if (!panel || !stage) return;
    const phone = window.matchMedia('(max-width:815px)');
    let tick = 0;
    function check() {
      tick = 0;
      const inView = phone.matches && stage!.getBoundingClientRect().bottom < 24;
      const bounds = inView ? panel!.getBoundingClientRect() : undefined;
      setVisible(!!bounds && bounds.top < window.innerHeight * 0.7 && bounds.bottom > 140);
      if (!inView) setDismissed(false);
    }
    function queue() {
      if (!tick && phone.matches) tick = requestAnimationFrame(check);
    }
    const observer = new ResizeObserver(queue);
    observer.observe(panel);
    observer.observe(stage);
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', check);
    check();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(tick);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', check);
    };
  }, []);
  const index = Math.max(
    0,
    run.objectSummaries.findIndex((s) => s.objectId === selected),
  );
  const chosen = run.objectSummaries[index]!;
  const family = run.config.familyId;
  const label =
    family === 'inclined_plane'
      ? 'Time to bottom'
      : family === 'comparative_free_fall'
        ? 'Fall time · ' + String.fromCharCode(65 + index)
        : 'Range';
  function value(source: Run) {
    const obj = source.objectSummaries.find((s) => s.objectId === chosen.objectId);
    if (!obj) return '';
    if (family === 'inclined_plane' && source.totalDurationSec === 0) return 'Held';
    return family === 'projectile_motion'
      ? obj.horizontalRangeM.toFixed(2) + ' m'
      : obj.impactTimeSec.toFixed(2) + ' s';
  }
  const before = original && value(original);
  return (
    <div ref={marker} className="preview-marker">
      {visible && !dismissed && (
        <div className="mobile-preview">
          <button
            aria-label="Back to simulation"
            className="return-sim"
            onClick={() => {
              const stage = document.querySelector<HTMLElement>('.stage-card');
              stage?.scrollIntoView({
                block: 'start',
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
              });
              stage?.querySelector<HTMLElement>('.moment-toggle')?.focus({ preventScroll: true });
            }}
          >
            <PreviewGraph run={run} original={original} index={index} />
            <div>
              <small>{label}</small>
              <strong>{value(run)}</strong>
              {before && <span>Was {before}</span>}
            </div>
            <Icon name="send" size={17} />
          </button>
          <button onClick={() => setDismissed(true)} aria-label="Hide live preview">
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
    </div>
  );
});
