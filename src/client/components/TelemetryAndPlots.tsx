import { useEffect, useMemo } from 'react';
import type {
  VisualizationPreferences,
  ExperimentCapability,
  ExperimentTrajectoryData,
  GraphKind,
  SimulationMeasurements,
} from '../../shared/index.js';
import {
  OBJECT_COLOR_PALETTE,
  REFERENCE_TRAJECTORY_COLOR,
  VECTOR_COLORS,
} from '../visualization/vectorScaling';

export interface TelemetryAndPlotsProps {
  readonly onReady?:()=>void;
  readonly reveal?: (patch:Partial<VisualizationPreferences>)=>void;
  readonly measurements: SimulationMeasurements;
  readonly previousMeasurements?: SimulationMeasurements;
  readonly trajectory: ExperimentTrajectoryData;
  readonly previousTrajectory?: ExperimentTrajectoryData;
  readonly simulationTimeSec: number;
  readonly selectedObjectId: string;
  readonly activeGraph: GraphKind;
  readonly activeCapability?: ExperimentCapability;
  readonly onSelectObject: (objectId: string) => void;
  readonly onSelectGraph: (graph: GraphKind) => void;
  readonly onScrubTime: (timeSec: number) => void;
}

// Typeset only the engine's symbolic notation. Substituted values come from the engine verbatim.
function Equation({ text, reveal }: { text: string, reveal: TelemetryAndPlotsProps['reveal'] }) {
  const links:Record<string,[string,Partial<VisualizationPreferences>]> = {
    g:['Show gravitational force',{showForceVectors:true}],
    m:['Show forces on the mass',{showForceVectors:true}],
    a:['Show acceleration',{showAccelerationVectors:true}],
    v:['Show velocity',{showVelocityVectors:true}],
    vy:['Show velocity components',{showVelocityVectors:true,showVectorComponents:true}],
    F_g:['Show weight',{showForceVectors:true}],
    F_net:['Show net force',{showForceVectors:true}],
    F_d:['Show drag',{showForceVectors:true}],
    N:['Show forces',{showForceVectors:true}],
    x:['Show trajectory',{showTrajectoryTrail:true}],
    y:['Show trajectory',{showTrajectoryTrail:true}],
  };
  const subscripts: Record<string, [string, string]> = {
    x0: ['x', '0'], y0: ['y', '0'], vx0: ['v', 'x0'], vy0: ['v', 'y0'],
    vy: ['v', 'y'], F_g: ['F', 'g'], F_d: ['F', 'd'], F_net: ['F', 'net'],
    C_d: ['C', 'd'], v_t: ['v', 't'], groundHeightM: ['y', 'ground'],
  };
  return <>{text.split(/(\b\w+\b|\^2|\*)/).map((token, index) => {
    const sub = subscripts[token];
    const link=links[token];
    if(link && reveal) return <button type="button" className="symbol-link" key={index} title={link[0]} aria-label={(sub?sub.join(''):token)+' · '+link[0]} onClick={()=>reveal(link[1])}>{sub?<>{sub[0]}<sub>{sub[1]}</sub></>:token}</button>;
    if (sub) return <span key={index}>{sub[0]}<sub>{sub[1]}</sub></span>;
    if (token === '^2') return <sup key={index}>2</sup>;
    return ({ '*': '·', rho: 'ρ', pi: 'π', alpha: 'α', g_vec: 'g⃗', sqrt: '√' } as Record<string, string>)[token] ?? token;
  })}</>;
}

const GRAPH_TABS: readonly {
  readonly id: GraphKind;
  readonly label: string;
  readonly unit: string;
}[] = [
  { id: 'height_vs_time', label: 'y(t) Height', unit: 'm' },
  { id: 'vertical_velocity_vs_time', label: 'v_y(t) Vel', unit: 'm/s' },
  { id: 'speed_vs_time', label: '|v|(t) Speed', unit: 'm/s' },
  { id: 'energy_vs_time', label: 'E(t) Energy', unit: 'J' },
];

function fmt(val: number | undefined, digits = 2): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  return val.toFixed(digits);
}

function renderDeltaChip(
  current: number | undefined,
  previous: number | undefined,
  unit: string,
  digits = 2,
) {
  if (
    current === undefined ||
    previous === undefined ||
    !Number.isFinite(current) ||
    !Number.isFinite(previous)
  ) {
    return null;
  }
  const diff = current - previous;
  if (Math.abs(diff) < 1e-3) return null;
  const sign = diff > 0 ? '+' : '';
  return (
    <span className={`delta-chip ${diff > 0 ? 'delta-up' : 'delta-down'}`} title={`Was ${previous.toFixed(digits)} ${unit}`}>
      {sign}
      {diff.toFixed(digits)} {unit}
    </span>
  );
}

export function TelemetryAndPlots({
  onReady,
  reveal,
  measurements,
  previousMeasurements,
  trajectory,
  previousTrajectory,
  simulationTimeSec,
  selectedObjectId,
  activeGraph,
  activeCapability,
  onSelectObject,
  onSelectGraph,
  onScrubTime,
}: TelemetryAndPlotsProps) {
  useEffect(()=>{onReady?.()},[onReady]);
  const focusedObj =
    measurements.objects.find((o) => o.objectId === selectedObjectId) ?? measurements.objects[0];
  const focusedSummary = focusedObj
    ? measurements.objectSummaries.find((s) => s.objectId === focusedObj.objectId)
    : measurements.objectSummaries[0];

  const prevSummary =
    previousMeasurements?.objectSummaries.find((s) => s.objectId === focusedObj?.objectId) ??
    (previousMeasurements?.objects.length === 1 && measurements.objects.length === 1 ? previousMeasurements.objectSummaries[0] : undefined);

  const accelMag = focusedObj
    ? Math.hypot(focusedObj.accelerationMpS2.x, focusedObj.accelerationMpS2.y)
    : undefined;
  const weightMag = focusedObj
    ? Math.hypot(focusedObj.weightForceN.x, focusedObj.weightForceN.y)
    : undefined;
  const dragMag = focusedObj
    ? Math.hypot(focusedObj.dragForceN.x, focusedObj.dragForceN.y)
    : undefined;
  const netForceMag = focusedObj
    ? Math.hypot(focusedObj.netForceN.x, focusedObj.netForceN.y)
    : undefined;

  // Compute SVG Plot Geometry & Series strictly from generateExperimentTrajectory samples
  const plotData = useMemo(() => {
    const W = 500;
    const H = 178;
    const padL = 46;
    const padR = 14;
    const padT = 14;
    const padB = 26;
    const pw = W - padL - padR;
    const ph = H - padT - padB;

    const curMaxT = trajectory.totalDurationSec || measurements.totalDurationSec || 1;
    const prevMaxT = previousTrajectory?.totalDurationSec ?? 0;
    const maxT = Math.max(0.1, curMaxT, prevMaxT);
    const samples = trajectory.samples;

    interface PlotSeries {
      readonly id: string;
      readonly label: string;
      readonly color: string;
      readonly dashed?: string;
      readonly opacity?: number;
      readonly values: readonly { readonly t: number; readonly y: number }[];
    }

    const series: PlotSeries[] = [];

    if (activeGraph === 'energy_vs_time') {
      const targetId = focusedObj?.objectId ?? samples[0]?.objects[0]?.objectId;
      if (targetId) {
        const kVals: { t: number; y: number }[] = [];
        const uVals: { t: number; y: number }[] = [];
        const eVals: { t: number; y: number }[] = [];
        for (const s of samples) {
          const st = s.objects.find((o) => o.objectId === targetId);
          if (!st) continue;
          kVals.push({ t: s.timeSec, y: st.kineticEnergyJ });
          uVals.push({ t: s.timeSec, y: st.potentialEnergyJ });
          eVals.push({ t: s.timeSec, y: st.mechanicalEnergyJ });
        }
        series.push(
          { id: 'energy-E', label: 'Total E = K + U', color: '#3B82F6', values: eVals },
          { id: 'energy-K', label: 'Kinetic K', color: VECTOR_COLORS.velocity, values: kVals },
          {
            id: 'energy-U',
            label: 'Potential U',
            color: VECTOR_COLORS.acceleration,
            dashed: '5 3',
            values: uVals,
          },
        );
      }
    } else {
      // Optional reference curve from previousCommittedConfig in muted gray dashed (#64748B)
      if (previousTrajectory && previousTrajectory.samples.length > 1) {
        const prevObjId = prevSummary?.objectId;
        if (prevObjId) {
          const refVals: { t: number; y: number }[] = [];
          for (const s of previousTrajectory.samples) {
            const st = s.objects.find((o) => o.objectId === prevObjId);
            if (!st) continue;
            const y =
              activeGraph === 'height_vs_time'
                ? st.positionM.y
                : activeGraph === 'vertical_velocity_vs_time'
                  ? st.velocityMpS.y
                  : st.speedMpS;
            refVals.push({ t: s.timeSec, y });
          }
          series.push({
            id: 'ref-prior',
            label: `Original · ${prevSummary?.label}`,
            color: REFERENCE_TRAJECTORY_COLOR,
            dashed: '5 4',
            opacity: 0.72,
            values: refVals,
          });
        }
      }

      const refObjects =
        measurements.objects.length > 0 ? measurements.objects : (samples[0]?.objects ?? []);
      for (const obj of refObjects) {
        const vals: { t: number; y: number }[] = [];
        for (const s of samples) {
          const st = s.objects.find((o) => o.objectId === obj.objectId);
          if (!st) continue;
          const y =
            activeGraph === 'height_vs_time'
              ? st.positionM.y
              : activeGraph === 'vertical_velocity_vs_time'
                ? st.velocityMpS.y
                : st.speedMpS;
          vals.push({ t: s.timeSec, y });
        }
        const pal = OBJECT_COLOR_PALETTE[obj.colorToken];
        const curveColor =
          obj.colorToken === 'primary' && activeGraph !== 'height_vs_time'
            ? VECTOR_COLORS.velocity
            : pal.fill;
        series.push({
          id: obj.objectId,
          label: obj.label,
          color: curveColor,
          dashed: pal.trailDash,
          values: vals,
        });
      }
    }

    let minY = 0;
    let maxY = 10;
    let initialized = false;
    for (const s of series) {
      for (const pt of s.values) {
        if (!Number.isFinite(pt.y)) continue;
        if (!initialized) {
          minY = pt.y;
          maxY = pt.y;
          initialized = true;
        } else {
          minY = Math.min(minY, pt.y);
          maxY = Math.max(maxY, pt.y);
        }
      }
    }
    if (
      activeGraph === 'height_vs_time' ||
      activeGraph === 'speed_vs_time' ||
      activeGraph === 'energy_vs_time'
    ) {
      minY = Math.min(0, minY);
    }
    if (Math.abs(maxY - minY) < 1e-3) {
      maxY = minY + 10;
    } else {
      const margin = (maxY - minY) * 0.09;
      maxY += margin;
      if (minY < 0) minY -= margin;
    }

    const toU = (t: number) => padL + (Math.min(maxT, Math.max(0, t)) / maxT) * pw;
    const toV = (val: number) => padT + ph - ((val - minY) / (maxY - minY)) * ph;

    const polylines = series.map((s) => ({
      ...s,
      points: s.values.map((pt) => `${toU(pt.t).toFixed(1)},${toV(pt.y).toFixed(1)}`).join(' '),
    }));

    const yMid = (minY + maxY) / 2;
    const playheadU = toU(simulationTimeSec);
    const zeroLineV = minY <= 0 && maxY >= 0 ? toV(0) : null;

    return {
      W,
      H,
      padL,
      padT,
      pw,
      ph,
      maxT,
      minY,
      yMid,
      maxY,
      playheadU,
      zeroLineV,
      polylines,
    };
  }, [
    trajectory,
    previousTrajectory,
    prevSummary,
    measurements,
    activeGraph,
    focusedObj,
    simulationTimeSec,
  ]);

  const activeGraphMeta = GRAPH_TABS.find((g) => g.id === activeGraph) ?? GRAPH_TABS[0]!;

  return (
    <section className="analysis-bottom-grid" aria-label="Bottom Scientific Analysis Region">
      {/* Column 1: Live SI Readouts + Whole-Trajectory Summary with Before/After Deltas */}
      <div className="panel-card">
        <div className="panel-card-header">
          <h3 className="panel-heading">
            SI Telemetry {focusedObj ? `· ${focusedObj.label}` : ''}
          </h3>
          <span className="meta-pill tabular">t = {fmt(measurements.sampleTimeSec)} s</span>
        </div>

        <div className="readout-cells tabular">
          <div className="readout-cell">
            <span className="cell-label">Position (x, y)</span>
            <span className="cell-val">
              ({fmt(focusedObj?.positionM.x)}, {fmt(focusedObj?.positionM.y)}) m
            </span>
          </div>
          <div className="readout-cell">
            <span className="cell-label">Velocity (v_x, v_y)</span>
            <span className="cell-val" style={{ color: VECTOR_COLORS.velocity }}>
              ({fmt(focusedObj?.velocityMpS.x)}, {fmt(focusedObj?.velocityMpS.y)}) m/s
            </span>
          </div>
          <div className="readout-cell">
            <span className="cell-label">Speed |v| &amp; Accel |a|</span>
            <span className="cell-val">
              <span style={{ color: VECTOR_COLORS.velocity }}>{fmt(focusedObj?.speedMpS)} m/s</span>
              {' · '}
              <span style={{ color: '#C084FC' }}>{fmt(accelMag)} m/s²</span>
            </span>
          </div>
          <div className="readout-cell">
            <span className="cell-label">Forces |F_g| / |F_net|</span>
            <span className="cell-val" style={{ color: VECTOR_COLORS.gravity_force }}>
              {fmt(weightMag)} N / {fmt(netForceMag)} N
              {measurements.dragRegime === 'quadratic_air_drag'
                ? ` (|F_d|=${fmt(dragMag)})`
                : ''}
            </span>
          </div>
          <div className="readout-cell">
            <span className="cell-label">Kinetic K / Potential U</span>
            <span className="cell-val">
              {fmt(focusedObj?.kineticEnergyJ, 1)} / {fmt(focusedObj?.potentialEnergyJ, 1)} J
            </span>
          </div>
          <div className="readout-cell">
            <span className="cell-label">Mechanical E = K + U</span>
            <span className="cell-val" style={{ color: '#93C5FD' }}>
              {fmt(focusedObj?.mechanicalEnergyJ, 1)} J
            </span>
          </div>
        </div>

        {focusedSummary && measurements.familyId !== 'inclined_plane' && (
          <div className="summary-metrics-grid tabular">
            <div className="summary-metric-item">
              <span className="sm-label">Range Δx</span>
              <span className="sm-val">
                {fmt(focusedSummary.horizontalRangeM)} m{' '}
                {renderDeltaChip(
                  focusedSummary.horizontalRangeM,
                  prevSummary?.horizontalRangeM,
                  'm',
                )}
              </span>
            </div>
            <div className="summary-metric-item">
              <span className="sm-label">Peak y_max</span>
              <span className="sm-val">
                {fmt(focusedSummary.maxHeightM)} m{' '}
                {renderDeltaChip(focusedSummary.maxHeightM, prevSummary?.maxHeightM, 'm')}
              </span>
            </div>
            <div className="summary-metric-item">
              <span className="sm-label">Flight t_impact</span>
              <span className="sm-val">
                {fmt(focusedSummary.impactTimeSec)} s{' '}
                {renderDeltaChip(focusedSummary.impactTimeSec, prevSummary?.impactTimeSec, 's')}
              </span>
            </div>
            <div className="summary-metric-item">
              <span className="sm-label">Impact |v|</span>
              <span className="sm-val">
                {fmt(focusedSummary.impactSpeedMpS)} m/s{' '}
                {renderDeltaChip(
                  focusedSummary.impactSpeedMpS,
                  prevSummary?.impactSpeedMpS,
                  'm/s',
                )}
              </span>
            </div>
          </div>
        )}

        {measurements.objectSummaries.length > 1 && (
          <div className="comparison-table-wrap tabular">
            <table className="comparison-table">
              <thead>
                <tr>
                  <th>Body</th>
                  <th>m</th>
                  <th>t_imp</th>
                  <th>y_max</th>
                  <th>Δx</th>
                  <th>|F_g|</th>
                </tr>
              </thead>
              <tbody>
                {measurements.objectSummaries.map((s) => {
                  const isSel = s.objectId === focusedObj?.objectId;
                  return (
                    <tr
                      key={s.objectId}
                      className={isSel ? 'selected-row' : ''}
                      onClick={() => onSelectObject(s.objectId)}
                    >
                      <td>{s.label}</td>
                      <td>{fmt(s.massKg, 1)}kg</td>
                      <td>{fmt(s.impactTimeSec, 2)}s</td>
                      <td>{fmt(s.maxHeightM, 1)}m</td>
                      <td>{fmt(s.horizontalRangeM, 1)}m</td>
                      <td>{fmt(s.weightMagnitudeN, 1)}N</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Column 2: Governing Equations & Model Scope */}
      <div className="panel-card">
        <div className="panel-card-header">
          <h3 className="panel-heading">Governing Equations &amp; Assumptions</h3>
        </div>
        <small className="eq-help">Select an underlined symbol to show it on stage.</small>
        <div className="equation-list tabular">
          {measurements.equations.map((eq) => (
            <div key={eq.id} className="equation-item">
              <div className="eq-title">{eq.title}</div>
              <div className="eq-formula"><Equation reveal={reveal} text={eq.plainText} /></div>
              {eq.substitutedText && (
                <div className="eq-substituted">{eq.substitutedText}</div>
              )}
            </div>
          ))}
        </div>

        <ul className="assumptions-list">
          {measurements.assumptions.slice(0, 2).map((a) => (
            <li key={a.id}>
              <strong>{a.label}:</strong> {a.description}
            </li>
          ))}
          {activeCapability?.modelLimitations[0] && (
            <li className="limitation-item">
              <span className="limitation-tag">Scope</span>
              {activeCapability.modelLimitations[0]}
            </li>
          )}
        </ul>
      </div>

      {/* Column 3: Synchronized Scientific Time-Series Plot */}
      <div className="panel-card">
        <div className="panel-card-header plot-header">
          <h3 className="panel-heading">Plot ({activeGraphMeta.unit} vs. t)</h3>
          <div className="plot-tabs" role="tablist" aria-label="Scientific Graph Mode">
            {GRAPH_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeGraph === tab.id}
                className={`plot-tab-btn ${activeGraph === tab.id ? 'active' : ''}`}
                onClick={() => onSelectGraph(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <svg
          viewBox={`0 0 ${plotData.W} ${plotData.H}`}
          className="scientific-plot-svg"
          role="img"
          aria-label={`${activeGraphMeta.label} scientific graph`}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width <= 0) return;
            const relU = ((e.clientX - rect.left) / rect.width) * plotData.W;
            const ratio = (relU - plotData.padL) / plotData.pw;
            if (ratio >= 0 && ratio <= 1) {
              onScrubTime(ratio * plotData.maxT);
            }
          }}
        >
          <rect
            x={plotData.padL}
            y={plotData.padT}
            width={plotData.pw}
            height={plotData.ph}
            fill="#0A111C"
            stroke="rgba(148, 163, 184, 0.2)"
          />

          {plotData.zeroLineV !== null && (
            <line
              x1={plotData.padL}
              y1={plotData.zeroLineV}
              x2={plotData.padL + plotData.pw}
              y2={plotData.zeroLineV}
              stroke="rgba(148, 163, 184, 0.24)"
              strokeDasharray="3 3"
            />
          )}

          <text
            x={plotData.padL - 6}
            y={plotData.padT + 8}
            textAnchor="end"
            fill="#9AA6B8"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {plotData.maxY.toFixed(1)}
          </text>
          <text
            x={plotData.padL - 6}
            y={plotData.padT + plotData.ph / 2 + 3}
            textAnchor="end"
            fill="#64748B"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {plotData.yMid.toFixed(1)}
          </text>
          <text
            x={plotData.padL - 6}
            y={plotData.padT + plotData.ph}
            textAnchor="end"
            fill="#9AA6B8"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {plotData.minY.toFixed(1)}
          </text>

          <text
            x={plotData.padL}
            y={plotData.padT + plotData.ph + 16}
            textAnchor="start"
            fill="#9AA6B8"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            0.0 s
          </text>
          <text
            x={plotData.padL + plotData.pw / 2}
            y={plotData.padT + plotData.ph + 16}
            textAnchor="middle"
            fill="#64748B"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {(plotData.maxT / 2).toFixed(2)} s
          </text>
          <text
            x={plotData.padL + plotData.pw}
            y={plotData.padT + plotData.ph + 16}
            textAnchor="end"
            fill="#9AA6B8"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {plotData.maxT.toFixed(2)} s
          </text>

          {plotData.polylines.map((s) =>
            s.points.length > 0 ? (
              <polyline
                key={s.id}
                points={s.points}
                fill="none"
                stroke={s.color}
                strokeOpacity={s.opacity ?? 1}
                strokeWidth="2.1"
                strokeDasharray={s.dashed}
              />
            ) : null,
          )}

          {/* Synchronized Vertical Playhead Cursor */}
          <line
            x1={plotData.playheadU}
            y1={plotData.padT}
            x2={plotData.playheadU}
            y2={plotData.padT + plotData.ph}
            stroke="#F4F7FB"
            strokeOpacity="0.82"
            strokeWidth="1.3"
            strokeDasharray="2 2"
          />
        </svg>

        {plotData.polylines.length > 0 && (
          <div className="plot-series-legend tabular">
            {plotData.polylines.map((s) => (
              <span key={s.id} className="legend-mini-item">
                <span className="swatch-dot" style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
            <span className="plot-hint">Click plot to scrub t</span>
          </div>
        )}
      </div>
    </section>
  );
}
