import { useEffect, useMemo, useState } from 'react';
import { curves, type Curve } from '../../shared/physics/curves.js';
import {
  defaults,
  frame,
  timelines,
  valueAt,
  type Control,
  type Setup,
} from '../../shared/physics/labMotion.js';
import { csv, download } from '../state/discovery';
import { Chart } from './Research';
import { SimulationStage, type Layer } from './SimulationStage';
import { fmt, list } from './scenes/Drawing';
import '../styles/simulations.css';

import type { Shared } from '../state/simulationLinks';
function Slider({ axis, value, change }: { axis: Control; value: number; change: (n: number) => void }) {
  const [name, min, max, , step] = axis;
  return (
    <label className="sim-field">
      <span>
        {name}
        <output>{fmt(value)}</output>
      </span>
      <input
        aria-label={name}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
      />
      <small>
        <span>{min}</span>
        <span>{max}</span>
      </small>
    </label>
  );
}
function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}
function initialTime(m: Curve) {
  // Give ray diagrams a visible path when paused, and start moving bodies at release.
  return timelines[m.name]!.unit === '%' ? 55 : 0;
}
function measurementLabel(name: string, fallback: string) {
  switch (name) {
    case 'Cart collision':
      return 'Cart 1 velocity (m/s)';
    case 'Electric field':
      return 'Field at release (N/C)';
    case 'Entropy':
      return 'Final ΔS (J/K)';
    case 'Time dilation':
      return 'Lab clock (s)';
    default:
      return fallback;
  }
}

export function SimulationLibrary({ initial }: { initial?: Shared }) {
  const [index, setIndex] = useState(initial?.index ?? 0);
  const m = curves[index]!;
  const [layers, setLayers] = useState<Record<Layer, boolean>>({
    Grid: true,
    Labels: true,
    Arrows: true,
    Guides: true,
    Original: true,
  });
  const [rate, setRate] = useState(1);
  const [shared, setShared] = useState(initial);
  function choose(i: number) {
    setShared(undefined);
    setIndex((i + curves.length) % curves.length);
  }
  return (
    <section className="sim-library">
      <div className="sim-selector">
        <select
          aria-label="Simulation experiment"
          value={index}
          onChange={(e) => choose(Number(e.target.value))}
        >
          {[...new Set(curves.map((c) => c.topic))].map((topic) => (
            <optgroup key={topic} label={topic}>
              {curves.map(
                (c, i) =>
                  c.topic === topic && (
                    <option key={i} value={i}>
                      {c.name}
                    </option>
                  ),
              )}
            </optgroup>
          ))}
        </select>
        <button aria-label="Previous experiment" onClick={() => choose(index - 1)}>
          ←
        </button>
        <button aria-label="Next experiment" onClick={() => choose(index + 1)}>
          Next →
        </button>
        <span>
          {m.topic} · {index + 1} of {curves.length}
        </span>
      </div>
      <Experiment key={index} {...{ index, m, layers, setLayers, rate, setRate, shared }} />
    </section>
  );
}

function Experiment({
  index,
  m,
  layers,
  setLayers,
  rate,
  setRate,
  shared,
}: {
  index: number;
  m: Curve;
  layers: Record<Layer, boolean>;
  setLayers: (s: Record<Layer, boolean>) => void;
  rate: number;
  setRate: (s: number) => void;
  shared?: Shared;
}) {
  const clock = timelines[m.name]!;
  const start = defaults(m);
  const [setup, setSetup] = useState<Setup>(
    shared ? { ...start, x: shared.x, p: shared.p, q: shared.q ?? start.q } : start,
  );
  const [base, setBase] = useState(start);
  const [time, setTime] = useState(shared?.t ?? (clock.extra ? shared?.x : undefined) ?? initialTime(m));
  const [play, setPlay] = useState(false);
  const [notice, setNotice] = useState('');
  const [url, setUrl] = useState('');
  const [plot, setPlot] = useState(false);
  useEffect(() => {
    if (plot) document.querySelector('.sim-plot')?.scrollIntoView({ block: 'nearest' });
  }, [plot]);

  const current = frame(m, setup, time);
  const { p, q, x, y, reading } = current;
  const old = frame(m, base, time);
  const changed = p !== base.p || q !== base.q || (!clock.extra && x !== base.x);
  const dragAxis = clock.extra ? m.p : m.x;
  const dragKey = clock.extra ? 'p' : 'x';
  const help = 'Drag left or right to change ' + dragAxis[0].toLowerCase().split(' (')[0] + '.';
  const points = useMemo(() => list(401).map((i) => m.x[1] + ((m.x[2] - m.x[1]) * i) / 400), [m]);
  const values = useMemo(() => points.map((v) => valueAt(m, v, p, q)), [points, m, p, q]);
  // Limit rapid cycles so the moving object stays visible on slower displays.
  const pace =
    m.name === 'Planetary orbit'
      ? Math.min(clock.rate, y * 1.25)
      : m.name === 'Quantum well'
        ? Math.min(clock.rate, 160 / (p * p))
        : m.name === 'Circular motion'
          ? Math.min(1, (3 * p) / (x || 1))
          : clock.rate;
  useEffect(() => {
    if (!play) return;
    let previous = performance.now(),
      id = 0;
    function tick(now: number) {
      const dt = clamp((now - previous) / 1000, 0, 0.065);
      previous = now;
      setTime((v) => Math.min(clock.end, v + dt * rate * pace));
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [play, clock, pace, rate]);
  useEffect(() => {
    if (time >= clock.end) setPlay(false);
  }, [time, clock]);
  function seek(t: number) {
    setPlay(false);
    setTime(clamp(t, 0, clock.end));
    setNotice('');
    setUrl('');
  }
  function change(key: keyof Setup, v: number) {
    setSetup((oldSetup) => ({ ...oldSetup, [key]: v }));
    setNotice('');
    setUrl('');
  }
  function toggle() {
    setNotice('');
    setUrl('');
    if (!play && time >= clock.end) setTime(0);
    setPlay(!play);
  }
  function copy() {
    setPlay(false);
    const link = location.origin + location.pathname + '#curve=' + [index, x, p, time, q].join(',');
    setUrl(link);
    if (!navigator.clipboard) {
      setNotice('Select the link below.');
      return;
    }
    void navigator.clipboard
      .writeText(link)
      .then(() => setNotice('Link copied.'))
      .catch(() => setNotice('Select the link below.'));
  }
  const adjust = (v: number) => {
    const step = dragAxis[4];
    change(
      dragKey,
      Number(
        clamp(dragAxis[1] + Math.round((v - dragAxis[1]) / step) * step, dragAxis[1], dragAxis[2]).toFixed(6),
      ),
    );
  };
  return (
    <>
      <div className="sim-layout">
        <div className="sim-panel">
          <div className="sim-layers" aria-label="Stage layers">
            {(Object.keys(layers) as Layer[]).map(
              (l) =>
                (l !== 'Original' || changed) && (
                  <button
                    key={l}
                    aria-pressed={layers[l]}
                    onClick={() => setLayers({ ...layers, [l]: !layers[l] })}
                  >
                    {l}
                  </button>
                ),
            )}
          </div>
          <SimulationStage
            current={current}
            original={changed ? old : undefined}
            layers={layers}
            relative={setup[dragKey]}
            range={dragAxis[2] - dragAxis[1]}
            drag={adjust}
            help={help}
          />
          <div className="sim-help">{help}</div>
          <div className="sim-transport">
            <button
              className="hot"
              onClick={toggle}
              aria-label={play ? 'Pause simulation' : 'Play simulation'}
            >
              {play ? 'Ⅱ Pause' : time >= clock.end ? '↻ Replay' : '▶ Play'}
            </button>
            <button onClick={() => seek(0)} title="Return to start">
              Reset
            </button>
            <button aria-label="Step back" onClick={() => seek(time - pace / 20)}>
              −
            </button>
            <button aria-label="Step forward" onClick={() => seek(time + pace / 20)}>
              +
            </button>
            <select aria-label="Playback speed" value={rate} onChange={(e) => setRate(+e.target.value)}>
              {[0.25, 0.5, 1, 2].map((r) => (
                <option key={r} value={r}>
                  {r}×
                </option>
              ))}
            </select>
            <div className="sim-time">
              <output>
                {clock.unit === '%' ? 'Progress ' : 't = '}
                {time.toFixed(2)} {clock.unit}
              </output>
              <input
                aria-label="Simulation timeline"
                type="range"
                min="0"
                max={clock.end}
                step="any"
                value={time}
                onChange={(e) => seek(e.target.valueAsNumber)}
              />
            </div>
          </div>
          <div className="sim-metrics">
            {[
              [measurementLabel(m.name, m.y), current.live, old.live, ''],
              [reading[0], reading[1], old.reading[1], reading[2]],
            ].map(([name, v, was, unit]) => (
              <div key={name}>
                <small>{name}</small>
                <output>
                  {fmt(Number(v))} {unit}
                </output>
                {changed && (
                  <small>
                    Original {fmt(Number(was))} {unit}
                  </small>
                )}
              </div>
            ))}
          </div>
        </div>
        <aside className="sim-settings">
          <h3>{m.question}</h3>
          <p>{clock.hint}</p>
          {!clock.extra && <Slider axis={m.x} value={x} change={(v) => change('x', v)} />}
          <Slider axis={m.p} value={p} change={(v) => change('p', v)} />
          {clock.extra && <Slider axis={clock.extra} value={q} change={(v) => change('q', v)} />}
          <div className="lab-row">
            <button disabled={!changed} onClick={() => setBase(setup)}>
              Set as original
            </button>
            <button
              onClick={() => {
                setSetup(start);
                setBase(start);
                seek(0);
              }}
            >
              Defaults
            </button>
          </div>
          <p className="curve-formula">{m.equation}</p>
          <div className="sim-actions">
            <button aria-expanded={plot} onClick={() => setPlot(!plot)}>
              {plot ? 'Hide plot' : 'Show plot'}
            </button>
            <button onClick={copy}>Copy link</button>
            <button
              title="Export the parameter curve"
              onClick={() =>
                download(
                  'curve.csv',
                  csv(
                    points.map((v, i) => ({
                      [m.x[0]]: v,
                      [m.p[0]]: p,
                      ...(clock.extra ? { [clock.extra[0]]: q } : {}),
                      [m.y]: values[i]!,
                    })),
                  ),
                  'text/csv',
                )
              }
            >
              CSV
            </button>
          </div>
          {notice && <p role="status">{notice}</p>}
          {url && notice !== 'Link copied.' && (
            <input readOnly aria-label="Simulation link" value={url} onFocus={(e) => e.target.select()} />
          )}
        </aside>
      </div>
      {plot && (
        <div className="sim-plot">
          <div className="sim-plot-title">
            <strong>
              {m.y} vs {m.x[0]}
            </strong>
            <button
              onClick={() =>
                download(
                  'run.csv',
                  csv(
                    list(241).map((i) => {
                      const f = frame(m, setup, (i * clock.end) / 240);
                      return {
                        [clock.unit === '%' ? 'Progress (%)' : 'Clock (' + clock.unit + ')']: f.t,
                        [m.x[0]]: f.x,
                        [m.p[0]]: p,
                        ...(clock.extra ? { [clock.extra[0]]: q } : {}),
                        [measurementLabel(m.name, m.y)]: f.live,
                        [reading[0] + ' ' + reading[2]]: f.reading[1],
                      };
                    }),
                  ),
                  'text/csv',
                )
              }
            >
              Run CSV
            </button>
          </div>
          <Chart
            points={values}
            label={m.y + ' vs ' + m.x[0]}
            select={(i) => (clock.extra ? seek(points[i]!) : change('x', points[i]!))}
            marker={{ frac: (x - m.x[1]) / (m.x[2] - m.x[1]), current: y }}
          />
          <div className="lab-row axis">
            <span>{m.x[1]}</span>
            <span>
              {m.x[0]} · {fmt(x)}
            </span>
            <span>{m.x[2]}</span>
          </div>
        </div>
      )}
      <details className="sim-scope">
        <summary>Model assumptions &amp; display scale</summary>
        <p>
          {m.scope} Arrow lengths, object sizes and on-screen distances are scaled for clarity.{' '}
          {clock.unit === '%'
            ? 'Progress shows a demonstration sequence.'
            : 'At 1×, each playback second advances ' + fmt(pace) + ' ' + clock.unit + '.'}
        </p>
        <a
          href={'https://openstax.org/books/university-physics-volume-' + m.volume + '/pages/preface'}
          target="_blank"
          rel="noreferrer"
        >
          Further reading · OpenStax University Physics {m.volume} ↗
        </a>
      </details>
    </>
  );
}
