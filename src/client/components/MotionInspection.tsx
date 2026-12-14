import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  evaluateExperimentAtTime,
  type ExperimentTrajectoryData,
  type ObjectFlightSummary,
  type SimulationMeasurements,
} from '../../shared/index.js';
import type { ViewportGeometry } from '../visualization/viewport';
import {
  moments,
  observation,
  projectMotion,
  timeOnTrace,
  type Trace,
} from '../visualization/pathInspection';
import { Icon } from './LabIcons';

interface ScrubProps {
  time: number;
  selected: string;
  onSeek: (id: string, t: number) => void;
}
interface PathProps extends ScrubProps {
  trajectory: ExperimentTrajectoryData;
  view: ViewportGeometry;
  playing: boolean;
}
interface Marker {
  trace: Trace;
  time: number;
}

export function PathScrubber({ trajectory, view, time, selected, playing, onSeek }: PathProps) {
  const traces = useMemo(() => projectMotion(trajectory, view), [trajectory, view]);
  const lines = useMemo(
    () =>
      traces.map((trace) => ({
        trace,
        points: trace.points.map((p) => p.u.toFixed(2) + ',' + p.v.toFixed(2)).join(' '),
      })),
    [traces],
  );
  const target = useRef<SVGGElement>(null);
  // Chrome can hand an SVG stroke gesture back to the page even with touch-action.
  // Only intercept a single touch that began on a path. Empty canvas still scrolls.
  useEffect(() => {
    const group = target.current;
    const keepDrag = (e: TouchEvent) => {
      if (e.touches.length === 1 && e.cancelable) e.preventDefault();
    };
    group?.addEventListener('touchstart', keepDrag, { passive: false });
    return () => group?.removeEventListener('touchstart', keepDrag);
  }, []);
  const pointer = useRef<number | null>(null);
  const [mark, setMark] = useState<Marker>();
  function inspect(event: PointerEvent<SVGPolylineElement>, trace: Trace, seek: boolean) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const t = timeOnTrace(trace, position.x, position.y, time);
    setMark({ trace, time: t });
    if (seek) onSeek(trace.objectId, t);
  }
  function release() {
    pointer.current = null;
    setMark(undefined);
  }
  const show = !playing && mark && traces.includes(mark.trace);
  const sample = show
    ? evaluateExperimentAtTime(trajectory.config, mark.time).objects.find(
        (o) => o.objectId === mark.trace.objectId,
      )
    : undefined;
  const position = sample && view.worldToScreen(sample.positionM.x, sample.positionM.y);
  const w = 147;
  return (
    <g ref={target} className="path-scrubber" aria-hidden="true">
      {lines.map(({ trace, points }) => (
        <polyline
          key={trace.objectId}
          data-object={trace.objectId}
          className="trace-hit"
          points={points}
          fill="none"
          stroke="transparent"
          strokeWidth={view.svgWidth < 480 ? 29 : 24}
          strokeLinecap="round"
          strokeLinejoin="round"
          onPointerDown={(e) => {
            if (e.button !== 0 || pointer.current !== null || !e.isPrimary) return;
            e.preventDefault();
            pointer.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            inspect(e, trace, true);
          }}
          onPointerMove={(e) => {
            if (e.pointerId === pointer.current) inspect(e, trace, true);
            else if (pointer.current === null && e.pointerType === 'mouse' && !playing)
              inspect(e, trace, false);
          }}
          onPointerUp={(e) => {
            if (pointer.current === e.pointerId) {
              inspect(e, trace, true);
              release();
            }
          }}
          onPointerCancel={release}
          onLostPointerCapture={release}
          onPointerLeave={() => {
            if (pointer.current === null) setMark(undefined);
          }}
        />
      ))}
      {position && sample && mark && (
        <g pointerEvents="none" className="trace-hover">
          <line
            x1={position.u}
            y1={position.v}
            x2={position.u}
            y2={view.groundScreenV}
            stroke="#9accff"
            opacity=".5"
            strokeDasharray="4 4"
          />
          <circle
            cx={position.u}
            cy={position.v}
            r={7}
            fill="#101e31"
            stroke={selected === sample.objectId ? '#b5dbff' : '#ffd999'}
            strokeWidth={2}
          />
          <g
            transform={
              'translate(' +
              Math.max(
                view.padLeft + 1,
                Math.min(position.u - w / 2, view.padLeft + view.plotWidth - w - 1),
              ) +
              ' ' +
              (position.v < view.padTop + 75 ? position.v + 20 : position.v - 68) +
              ')'
            }
          >
            <rect width={w} height={48} fill="#0d1723" stroke="#526984" rx={9} />
            <text fill="#e1efff" x={w / 2} y={18} fontSize={12} textAnchor="middle">
              {mark.time.toFixed(2)} s　·　{sample.speedMpS.toFixed(2)} m/s
            </text>
            <text fill="#a7c1dd" x={w / 2} y={35} fontSize={11.5} textAnchor="middle">
              Height {(sample.positionM.y - trajectory.worldBounds.groundHeightM).toFixed(2)} m
            </text>
          </g>
        </g>
      )}
    </g>
  );
}

export function MotionInspection({
  measurements: m,
  summary: s,
  time,
  selected,
  onSeek,
  close,
}: ScrubProps & {
  measurements: SimulationMeasurements;
  summary: ObjectFlightSummary;
  close: () => void;
}) {
  const obj = m.objects.find((o) => o.objectId === selected) ?? m.objects[0]!;
  const points = moments(m, s);
  return (
    <section className="motion-inspection" aria-label="Key moments">
      <div className="moment-tools">
        <div className="moment-points">
          {points.map((point) => (
            <button
              key={point.id + point.label}
              type="button"
              title={point.label + ' at ' + point.time.toFixed(2) + ' s'}
              aria-pressed={Math.abs(point.time - time) < 1e-7 && point.id === obj.objectId}
              onClick={() => onSeek(point.id, point.time)}
            >
              {point.label}
            </button>
          ))}
        </div>
        <div className="moment-values">
          <span>
            Height <strong>{(obj.positionM.y - m.groundHeightM).toFixed(2)} m</strong>
          </span>
          <span>
            Speed <strong>{obj.speedMpS.toFixed(2)} m/s</strong>
          </span>
        </div>
        <button className="moment-close" onClick={close} aria-label="Close key moments">
          <Icon name="close" size={16} />
        </button>
      </div>
      <p>{observation(m, s, time)}</p>
    </section>
  );
}
