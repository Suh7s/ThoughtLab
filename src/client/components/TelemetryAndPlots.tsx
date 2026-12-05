import { useMemo } from 'react';
import type {
  ExperimentCapability,
  ExperimentTrajectoryData,
  GraphKind,
  SimulationMeasurements,
} from '../../shared/index.js';
import { OBJECT_COLOR_PALETTE } from '../visualization/vectorScaling';

export interface TelemetryAndPlotsProps {
  readonly measurements: SimulationMeasurements;
  readonly trajectory: ExperimentTrajectoryData;
  readonly simulationTimeSec: number;
  readonly selectedObjectId: string;
  readonly activeGraph: GraphKind;
  readonly activeCapability?: ExperimentCapability;
  readonly onSelectObject: (objectId: string) => void;
  readonly onSelectGraph: (graph: GraphKind) => void;
  readonly onScrubTime: (timeSec: number) => void;
}

const GRAPH_TABS: readonly { readonly id: GraphKind; readonly label: string; readonly unit: string }[] = [
  { id: 'height_vs_time', label: 'y(t) Height', unit: 'm' },
  { id: 'vertical_velocity_vs_time', label: 'v_y(t) Vert. Vel', unit: 'm/s' },
  { id: 'speed_vs_time', label: '|v|(t) Speed', unit: 'm/s' },
  { id: 'energy_vs_time', label: 'K, U, E Energy', unit: 'J' },
];

function fmt(val: number | undefined, digits = 2): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  return val.toFixed(digits);
}

export function TelemetryAndPlots({
  measurements,
  trajectory,
  simulationTimeSec,
  selectedObjectId,
  activeGraph,
  activeCapability,
  onSelectObject,
  onSelectGraph,
  onScrubTime,
}: TelemetryAndPlotsProps) {
  const focusedObj =
    measurements.objects.find((o) => o.objectId === selectedObjectId) ?? measurements.objects[0];
  const focusedSummary = focusedObj
    ? measurements.objectSummaries.find((s) => s.objectId === focusedObj.objectId)
    : measurements.objectSummaries[0];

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
    const W = 520;
    const H = 178;
    const padL = 48;
    const padR = 16;
    const padT = 16;
    const padB = 28;
    const pw = W - padL - padR;
    const ph = H - padT - padB;

    const maxT = Math.max(0.1, trajectory.totalDurationSec || measurements.totalDurationSec || 1);
    const samples = trajectory.samples;

    interface PlotSeries {
      readonly id: string;
      readonly label: string;
      readonly color: string;
      readonly dashed?: boolean;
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
          { id: 'energy-E', label: 'Total E = K + U', color: '#10B981', values: eVals },
          { id: 'energy-K', label: 'Kinetic K', color: '#38BDF8', values: kVals },
          { id: 'energy-U', label: 'Potential U', color: '#F59E0B', dashed: true, values: uVals },
        );
      }
    } else {
      const refObjects = measurements.objects.length > 0 ? measurements.objects : (samples[0]?.objects ?? []);
      for (const obj of refObjects) {
        const vals: { t: number; y: number }[] = [];
        for (const s of samples) {
          const st = s.objects.find((o) => o.objectId === obj.objectId);
          if (!st) continue;
          let y = 0;
          if (activeGraph === 'height_vs_time') y = st.positionM.y;
          else if (activeGraph === 'vertical_velocity_vs_time') y = st.velocityMpS.y;
          else y = st.speedMpS;
          vals.push({ t: s.timeSec, y });
        }
        series.push({
          id: obj.objectId,
          label: obj.label,
          color: OBJECT_COLOR_PALETTE[obj.colorToken].fill,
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
    if (activeGraph === 'height_vs_time' || activeGraph === 'speed_vs_time' || activeGraph === 'energy_vs_time') {
      minY = Math.min(0, minY);
    }
    if (Math.abs(maxY - minY) < 1e-3) {
      maxY = minY + 10;
    } else {
      const margin = (maxY - minY) * 0.08;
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
  }, [trajectory, measurements, activeGraph, focusedObj, simulationTimeSec]);

  const activeGraphMeta = GRAPH_TABS.find((g) => g.id === activeGraph) ?? GRAPH_TABS[0]!;

  // Fallback symbolic formulas when scaffold returns empty equations array
  const fallbackSymbolicEquations =
    measurements.familyId === 'comparative_free_fall'
      ? [
          {
            id: 'ff-y',
            title: 'Vertical Position (Vacuum)',
            plainText: 'y(t) = y_0 + v_{y0} t - (1/2) g t^2',
          },
          {
            id: 'ff-vy',
            title: 'Vertical Velocity',
            plainText: 'v_y(t) = v_{y0} - g t',
          },
          {
            id: 'ff-fg',
            title: 'Gravitational Weight & Net Force',
            plainText: 'F_g = -m g j,  F_net = F_g + F_d',
          },
          {
            id: 'ff-e',
            title: 'Mechanical Energy',
            plainText: 'E = K + U = (1/2) m |v|^2 + m g (y - y_ground)',
          },
        ]
      : [
          {
            id: 'pm-x',
            title: 'Horizontal Kinematics',
            plainText: 'x(t) = x_0 + v_{x0} t',
          },
          {
            id: 'pm-y',
            title: 'Vertical Kinematics',
            plainText: 'y(t) = y_0 + v_{y0} t - (1/2) g t^2',
          },
          {
            id: 'pm-vy',
            title: 'Vertical Velocity',
            plainText: 'v_y(t) = v_{y0} - g t',
          },
          {
            id: 'pm-fg-e',
            title: 'Weight & Mechanical Energy',
            plainText: 'F_g = m g,  E = (1/2) m |v|^2 + m g (y - y_ground)',
          },
        ];

  return (
    <div className="telemetry-grid">
      {/* Live Instantaneous SI Telemetry & Flight Summary */}
      <section className="panel-card" aria-label="Quantitative SI Telemetry">
        <div className="panel-card-header">
          <h3 className="panel-heading">
            Live SI Readouts {focusedObj ? `— ${focusedObj.label}` : ''}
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
            <span className="cell-val" style={{ color: 'var(--vec-velocity)' }}>
              ({fmt(focusedObj?.velocityMpS.x)}, {fmt(focusedObj?.velocityMpS.y)}) m/s
            </span>
          </div>
          <div className="readout-cell">
            <span className="cell-label">Speed |v|</span>
            <span className="cell-val" style={{ color: 'var(--vec-velocity)' }}>
              {fmt(focusedObj?.speedMpS)} m/s
            </span>
          </div>
          <div className="readout-cell">
            <span className="cell-label">Accel |a|</span>
            <span className="cell-val" style={{ color: 'var(--vec-acceleration)' }}>
              {fmt(accelMag)} m/s²
            </span>
          </div>
          <div className="readout-cell">
            <span className="cell-label">Weight |F_g| = mg</span>
            <span className="cell-val" style={{ color: 'var(--vec-gravity)' }}>
              {fmt(weightMag)} N
            </span>
          </div>
          <div className="readout-cell">
            <span className="cell-label">
              {measurements.dragRegime === 'quadratic_air_drag' ? 'Drag |F_d| / |F_net|' : 'Net Force |F_net|'}
            </span>
            <span className="cell-val" style={{ color: 'var(--vec-force)' }}>
              {measurements.dragRegime === 'quadratic_air_drag'
                ? `${fmt(dragMag)} / ${fmt(netForceMag)} N`
                : `${fmt(netForceMag)} N`}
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
            <span className="cell-val" style={{ color: '#10B981' }}>
              {fmt(focusedObj?.mechanicalEnergyJ, 1)} J
            </span>
          </div>
        </div>

        {/* Trajectory Summary Row */}
        {focusedSummary && (
          <div className="summary-strip tabular">
            <span>
              <strong>t_impact:</strong> {fmt(focusedSummary.impactTimeSec)} s
            </span>
            <span>
              <strong>t_apex:</strong> {fmt(focusedSummary.apexTimeSec)} s
            </span>
            <span>
              <strong>y_max:</strong> {fmt(focusedSummary.maxHeightM)} m
            </span>
            <span>
              <strong>Range Δx:</strong> {fmt(focusedSummary.horizontalRangeM)} m
            </span>
            <span>
              <strong>v_impact:</strong> {fmt(focusedSummary.impactSpeedMpS)} m/s
            </span>
          </div>
        )}

        {/* Side-by-Side Comparison Table when 2+ Objects Exist */}
        {measurements.objectSummaries.length > 1 && (
          <div className="comparison-table-wrap tabular">
            <table className="comparison-table">
              <thead>
                <tr>
                  <th>Object</th>
                  <th>m (kg)</th>
                  <th>t_impact (s)</th>
                  <th>y_max (m)</th>
                  <th>Δx (m)</th>
                  <th>v_impact (m/s)</th>
                  <th>|F_g| (N)</th>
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
                      <td>{fmt(s.massKg, 2)}</td>
                      <td>{fmt(s.impactTimeSec, 2)}</td>
                      <td>{fmt(s.maxHeightM, 2)}</td>
                      <td>{fmt(s.horizontalRangeM, 2)}</td>
                      <td>{fmt(s.impactSpeedMpS, 2)}</td>
                      <td>{fmt(s.weightMagnitudeN, 1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Synchronized Scientific SVG Plot */}
      <section className="panel-card" aria-label="Synchronized Time-Series Plot">
        <div className="panel-card-header plot-header">
          <h3 className="panel-heading">Time-Series Plot ({activeGraphMeta.unit} vs. s)</h3>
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
            fill="#0B101B"
            stroke="rgba(148, 163, 184, 0.18)"
          />

          {/* Zero reference horizontal line when domain spans 0 */}
          {plotData.zeroLineV !== null && (
            <line
              x1={plotData.padL}
              y1={plotData.zeroLineV}
              x2={plotData.padL + plotData.pw}
              y2={plotData.zeroLineV}
              stroke="rgba(148, 163, 184, 0.25)"
              strokeDasharray="3 3"
            />
          )}

          {/* Y-Axis Min / Mid / Max Labels */}
          <text
            x={plotData.padL - 6}
            y={plotData.padT + 8}
            textAnchor="end"
            fill="#94A3B8"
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
            fill="#94A3B8"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {plotData.minY.toFixed(1)}
          </text>

          {/* X-Axis Time Labels */}
          <text
            x={plotData.padL}
            y={plotData.padT + plotData.ph + 16}
            textAnchor="start"
            fill="#94A3B8"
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
            fill="#94A3B8"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {plotData.maxT.toFixed(2)} s
          </text>

          {/* Data Curves */}
          {plotData.polylines.map((s) =>
            s.points.length > 0 ? (
              <polyline
                key={s.id}
                points={s.points}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeDasharray={s.dashed ? '4 3' : undefined}
              />
            ) : null,
          )}

          {/* Synchronized Vertical Playhead Cursor */}
          <line
            x1={plotData.playheadU}
            y1={plotData.padT}
            x2={plotData.playheadU}
            y2={plotData.padT + plotData.ph}
            stroke="#F8FAFC"
            strokeOpacity="0.78"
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
            <span className="plot-hint">Click graph to scrub t</span>
          </div>
        )}
      </section>

      {/* Governing Equations & Scientific Assumptions */}
      <section className="panel-card equations-assumptions-card" aria-label="Governing Equations and Physical Assumptions">
        <div className="eq-column">
          <h3 className="panel-heading">Governing Equations</h3>
          <div className="equation-list tabular">
            {(measurements.equations.length > 0
              ? measurements.equations
              : fallbackSymbolicEquations
            ).map((eq) => (
              <div key={eq.id} className="equation-item">
                <div className="eq-title">{eq.title}</div>
                <div className="eq-formula">{eq.plainText}</div>
                {'substitutedText' in eq && eq.substitutedText && (
                  <div className="eq-substituted">{eq.substitutedText}</div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="assumptions-column">
          <h3 className="panel-heading">Physical Assumptions &amp; Model Scope</h3>
          <ul className="assumptions-list">
            {measurements.assumptions.map((a) => (
              <li key={a.id}>
                <strong>{a.label}</strong>
                {a.mathematicalForm ? (
                  <span className="tabular eq-inline"> ({a.mathematicalForm})</span>
                ) : null}
                : {a.description}
              </li>
            ))}
            {activeCapability?.modelLimitations.map((lim) => (
              <li key={lim} className="limitation-item">
                <span className="limitation-tag">Boundary</span> {lim}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
