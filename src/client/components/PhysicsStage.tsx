import { useMemo } from 'react';
import type {
  ExperimentTrajectoryData,
  MotionPhase,
  ObjectFlightSummary,
  SimulationMeasurements,
  VisualizationPreferences,
} from '../../shared/index.js';
import { createWorldViewport } from '../visualization/viewport';
import {
  OBJECT_COLOR_PALETTE,
  buildRenderedVectorArrows,
  computeDistinctVectorScales,
} from '../visualization/vectorScaling';

export interface PhysicsStageProps {
  readonly title: string;
  readonly measurements: SimulationMeasurements;
  readonly trajectory: ExperimentTrajectoryData;
  readonly previousTrajectory?: ExperimentTrajectoryData;
  readonly simulationTimeSec: number;
  readonly isPlaying: boolean;
  readonly selectedObjectId: string;
  readonly visualization: VisualizationPreferences;
  readonly onSelectObject: (objectId: string) => void;
  readonly onTogglePlay: () => void;
  readonly onRestart: () => void;
  readonly onStepTime: (deltaSec: number) => void;
  readonly onScrubTime: (timeSec: number) => void;
  readonly onPatchVisualization: (patch: Partial<VisualizationPreferences>) => void;
}

const PLAYBACK_RATES = [0.25, 0.5, 1, 2] as const;

function formatPhaseBadge(phase: MotionPhase): {
  readonly label: string;
  readonly className: string;
} {
  switch (phase) {
    case 'pre_impact':
      return { label: 'IN FLIGHT · PRE-IMPACT', className: 'phase-badge phase-flight' };
    case 'impact_instant':
      return { label: 'IMPACT INSTANT', className: 'phase-badge phase-impact' };
    case 'landed_stopped':
      return { label: 'LANDED · STOPPED AT GROUND', className: 'phase-badge phase-landed' };
  }
}

export function PhysicsStage({
  title,
  measurements,
  trajectory,
  previousTrajectory,
  simulationTimeSec,
  isPlaying,
  selectedObjectId,
  visualization,
  onSelectObject,
  onTogglePlay,
  onRestart,
  onStepTime,
  onScrubTime,
  onPatchVisualization,
}: PhysicsStageProps) {
  const viewport = useMemo(
    () => createWorldViewport(measurements.worldBounds, 920, 460),
    [measurements.worldBounds],
  );

  const vectorScales = useMemo(
    () => computeDistinctVectorScales(measurements),
    [measurements],
  );

  const renderedArrows = useMemo(
    () => buildRenderedVectorArrows(measurements.vectors, vectorScales, visualization),
    [measurements.vectors, vectorScales, visualization],
  );

  const summaryById = useMemo(() => {
    const map = new Map<string, ObjectFlightSummary>();
    for (const s of measurements.objectSummaries) {
      map.set(s.objectId, s);
    }
    return map;
  }, [measurements.objectSummaries]);

  const totalDuration = Math.max(0, measurements.totalDurationSec);
  const clampedTime = totalDuration > 0 ? Math.min(simulationTimeSec, totalDuration) : simulationTimeSec;

  const focusedObject =
    measurements.objects.find((o) => o.objectId === selectedObjectId) ?? measurements.objects[0];
  const focusedSummary = focusedObject ? summaryById.get(focusedObject.objectId) : undefined;
  const focusedPhase = focusedObject ? formatPhaseBadge(focusedObject.motionPhase) : null;

  // Build SVG polyline strings per object (past trace + full predicted trajectory)
  const objectPaths = useMemo(() => {
    if (!visualization.showTrajectoryTrail || trajectory.samples.length < 2) {
      return [];
    }
    return measurements.objects.map((obj) => {
      const fullPts: string[] = [];
      const activePts: string[] = [];
      for (const sample of trajectory.samples) {
        const stateAtT = sample.objects.find((s) => s.objectId === obj.objectId);
        if (!stateAtT) continue;
        const pt = viewport.worldToScreen(stateAtT.positionM.x, stateAtT.positionM.y);
        const formatted = `${pt.u.toFixed(1)},${pt.v.toFixed(1)}`;
        fullPts.push(formatted);
        if (sample.timeSec <= clampedTime + 1e-4) {
          activePts.push(formatted);
        }
      }
      // Always append exact instantaneous object coordinate so active trail meets center of mass cleanly
      const currentScreen = viewport.worldToScreen(obj.positionM.x, obj.positionM.y);
      activePts.push(`${currentScreen.u.toFixed(1)},${currentScreen.v.toFixed(1)}`);

      return {
        objectId: obj.objectId,
        colorToken: obj.colorToken,
        fullPoints: fullPts.join(' '),
        activePoints: activePts.join(' '),
      };
    });
  }, [
    visualization.showTrajectoryTrail,
    trajectory.samples,
    measurements.objects,
    viewport,
    clampedTime,
  ]);

  // Optional previous committed trajectory ghost path for immediate before/after visual comparison
  const ghostPaths = useMemo(() => {
    if (
      !visualization.showTrajectoryTrail ||
      !previousTrajectory ||
      previousTrajectory.samples.length < 2
    ) {
      return [];
    }
    const firstSample = previousTrajectory.samples[0];
    if (!firstSample) return [];
    return firstSample.objects.map((obj) => {
      const pts: string[] = [];
      for (const sample of previousTrajectory.samples) {
        const stateAtT = sample.objects.find((s) => s.objectId === obj.objectId);
        if (!stateAtT) continue;
        const pt = viewport.worldToScreen(stateAtT.positionM.x, stateAtT.positionM.y);
        pts.push(`${pt.u.toFixed(1)},${pt.v.toFixed(1)}`);
      }
      return {
        objectId: obj.objectId,
        points: pts.join(' '),
      };
    });
  }, [visualization.showTrajectoryTrail, previousTrajectory, viewport]);

  const clipId = 'stage-world-clip';

  return (
    <div className="stage-card">
      {/* Stage Top Status Bar */}
      <div className="stage-header-bar">
        <div className="stage-title-cluster">
          <h2 className="stage-scenario-title">{title}</h2>
          <div className="stage-meta-pills tabular">
            <span className="meta-pill">
              g = {measurements.gravityMpS2.toFixed(2)} m/s²
            </span>
            <span className="meta-pill">
              {measurements.dragRegime === 'vacuum'
                ? 'Ideal Vacuum (F_d = 0)'
                : 'Quadratic Air Drag'}
            </span>
            <span className="meta-pill">
              y_ground = {measurements.groundHeightM.toFixed(1)} m
            </span>
          </div>
        </div>

        <div className="stage-phase-cluster tabular">
          {focusedPhase && focusedObject && (
            <span className={focusedPhase.className} title="Active physical motion phase">
              {focusedPhase.label}
            </span>
          )}
          {focusedObject?.motionPhase === 'landed_stopped' && focusedSummary && (
            <span className="impact-readout-pill" title="Pre-impact speed immediately prior to ground contact">
              Pre-impact |v| = {focusedSummary.impactSpeedMpS.toFixed(2)} m/s
            </span>
          )}
        </div>
      </div>

      {/* Vector Legend, Visual Scale Disclosure & Layer Toggles */}
      <div className="vector-toolbar">
        <div className="vector-toggles" role="group" aria-label="Visualization Overlays">
          <button
            type="button"
            className={`toggle-chip ${visualization.showVelocityVectors ? 'active' : ''}`}
            onClick={() =>
              onPatchVisualization({ showVelocityVectors: !visualization.showVelocityVectors })
            }
          >
            <span className="swatch-dot" style={{ background: '#38BDF8' }} />
            Velocity v (m/s)
          </button>

          <button
            type="button"
            className={`toggle-chip ${
              visualization.showVelocityVectors && visualization.showVectorComponents ? 'active' : ''
            }`}
            disabled={!visualization.showVelocityVectors}
            onClick={() =>
              onPatchVisualization({ showVectorComponents: !visualization.showVectorComponents })
            }
          >
            <span className="swatch-dash" style={{ borderColor: '#38BDF8' }} />
            Components v_x, v_y
          </button>

          <button
            type="button"
            className={`toggle-chip ${visualization.showAccelerationVectors ? 'active' : ''}`}
            onClick={() =>
              onPatchVisualization({
                showAccelerationVectors: !visualization.showAccelerationVectors,
              })
            }
          >
            <span className="swatch-dot" style={{ background: '#F59E0B' }} />
            Accel a (m/s²)
          </button>

          <button
            type="button"
            className={`toggle-chip ${visualization.showForceVectors ? 'active' : ''}`}
            onClick={() =>
              onPatchVisualization({ showForceVectors: !visualization.showForceVectors })
            }
          >
            <span className="swatch-dot" style={{ background: '#FB7185' }} />
            <span className="swatch-dot" style={{ background: '#10B981' }} />
            Forces F_g, F_net (N)
          </button>

          <button
            type="button"
            className={`toggle-chip ${visualization.showTrajectoryTrail ? 'active' : ''}`}
            onClick={() =>
              onPatchVisualization({ showTrajectoryTrail: !visualization.showTrajectoryTrail })
            }
          >
            Trails
          </button>

          <button
            type="button"
            className={`toggle-chip ${visualization.showGrid ? 'active' : ''}`}
            onClick={() => onPatchVisualization({ showGrid: !visualization.showGrid })}
          >
            Grid
          </button>
        </div>

        <div
          className="scale-disclosure tabular"
          title="Velocity (m/s), Acceleration (m/s^2), and Force (N) have incompatible SI dimensions and use distinct visual normalization scales."
        >
          {vectorScales.disclosureSummary}
        </div>
      </div>

      {/* Crisp Scientific SVG Stage */}
      <div className="svg-stage-container">
        <svg
          viewBox={`0 0 ${viewport.svgWidth} ${viewport.svgHeight}`}
          className="physics-stage-svg"
          role="img"
          aria-label={`2D Physics Stage for ${title}`}
        >
          <defs>
            <clipPath id={clipId}>
              <rect
                x={viewport.padLeft}
                y={viewport.padTop}
                width={viewport.plotWidth}
                height={viewport.plotHeight}
              />
            </clipPath>
            <pattern
              id="ground-hatch"
              width="12"
              height="12"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="12"
                stroke="rgba(148, 163, 184, 0.14)"
                strokeWidth="2"
              />
            </pattern>
          </defs>

          {/* Plot Background */}
          <rect
            x={viewport.padLeft}
            y={viewport.padTop}
            width={viewport.plotWidth}
            height={viewport.plotHeight}
            fill="#0B101B"
            stroke="rgba(148, 163, 184, 0.2)"
            strokeWidth="1"
          />

          <g clipPath={`url(#${clipId})`}>
            {/* Metric Grid Lines */}
            {visualization.showGrid &&
              viewport.xTicks.map((xVal) => {
                const { u } = viewport.worldToScreen(xVal, 0);
                const isOrigin = Math.abs(xVal) < 1e-6;
                return (
                  <line
                    key={`gx-${xVal}`}
                    x1={u}
                    y1={viewport.padTop}
                    x2={u}
                    y2={viewport.padTop + viewport.plotHeight}
                    stroke={
                      isOrigin ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.07)'
                    }
                    strokeDasharray={isOrigin ? '3 3' : undefined}
                    strokeWidth="1"
                  />
                );
              })}

            {visualization.showGrid &&
              viewport.yTicks.map((yVal) => {
                const { v } = viewport.worldToScreen(0, yVal);
                return (
                  <line
                    key={`gy-${yVal}`}
                    x1={viewport.padLeft}
                    y1={v}
                    x2={viewport.padLeft + viewport.plotWidth}
                    y2={v}
                    stroke="rgba(148, 163, 184, 0.07)"
                    strokeWidth="1"
                  />
                );
              })}

            {/* Subterranean Ground Region & Explicit Ground Line y = groundHeightM */}
            {viewport.groundScreenV < viewport.padTop + viewport.plotHeight && (
              <rect
                x={viewport.padLeft}
                y={Math.max(viewport.padTop, viewport.groundScreenV)}
                width={viewport.plotWidth}
                height={Math.max(
                  0,
                  viewport.padTop + viewport.plotHeight - viewport.groundScreenV,
                )}
                fill="url(#ground-hatch)"
              />
            )}
            <line
              x1={viewport.padLeft}
              y1={viewport.groundScreenV}
              x2={viewport.padLeft + viewport.plotWidth}
              y2={viewport.groundScreenV}
              stroke="#475569"
              strokeWidth="1.75"
            />
            <text
              x={viewport.padLeft + viewport.plotWidth - 8}
              y={viewport.groundScreenV - 6}
              textAnchor="end"
              fill="#94A3B8"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
            >
              ground y = {measurements.groundHeightM.toFixed(1)} m
            </text>

            {/* Previous Committed Trajectory Ghost Overlay (Before/After Comparison) */}
            {ghostPaths.map((gp) => (
              <polyline
                key={`ghost-${gp.objectId}`}
                points={gp.points}
                fill="none"
                stroke="rgba(148, 163, 184, 0.28)"
                strokeWidth="1.5"
                strokeDasharray="5 5"
              />
            ))}

            {/* Predicted + Active Trajectory Trails */}
            {objectPaths.map((path) => {
              const palette = OBJECT_COLOR_PALETTE[path.colorToken];
              return (
                <g key={`trail-${path.objectId}`}>
                  <polyline
                    points={path.fullPoints}
                    fill="none"
                    stroke={palette.trail}
                    strokeOpacity="0.26"
                    strokeWidth="1.5"
                    strokeDasharray="3 4"
                  />
                  <polyline
                    points={path.activePoints}
                    fill="none"
                    stroke={palette.trail}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              );
            })}

            {/* Apex & Ground Impact / Range Markers per Object */}
            {measurements.objectSummaries.map((summary, idx) => {
              const objState = measurements.objects.find(
                (o) => o.objectId === summary.objectId,
              );
              const palette =
                OBJECT_COLOR_PALETTE[objState?.colorToken ?? 'primary'];
              const impactScreen = viewport.worldToScreen(
                summary.impactPositionM.x,
                summary.impactPositionM.y,
              );

              // Find apex sample x coordinate from trajectory samples if available
              let apexX = summary.initialPositionM.x;
              if (trajectory.samples.length > 0) {
                let bestDt = Infinity;
                for (const sample of trajectory.samples) {
                  const dt = Math.abs(sample.timeSec - summary.apexTimeSec);
                  if (dt < bestDt) {
                    const st = sample.objects.find((o) => o.objectId === summary.objectId);
                    if (st) {
                      bestDt = dt;
                      apexX = st.positionM.x;
                    }
                  }
                }
              } else {
                apexX =
                  summary.initialPositionM.x +
                  summary.initialVelocityMpS.x * summary.apexTimeSec;
              }
              const apexScreen = viewport.worldToScreen(apexX, summary.maxHeightM);
              const showApex = summary.maxElevationAboveGroundM > 0.25 && summary.apexTimeSec > 0.02;

              return (
                <g key={`markers-${summary.objectId}`}>
                  {showApex && (
                    <g transform={`translate(${apexScreen.u}, ${apexScreen.v})`}>
                      <circle r="3.2" fill="none" stroke={palette.stroke} strokeWidth="1.4" />
                      <text
                        x="0"
                        y={-8 - idx * 12}
                        textAnchor="middle"
                        fill={palette.stroke}
                        fontSize="10"
                        fontFamily="var(--font-mono)"
                      >
                        apex y={summary.maxHeightM.toFixed(2)} m
                      </text>
                    </g>
                  )}

                  {/* Ground Impact Marker */}
                  <g transform={`translate(${impactScreen.u}, ${impactScreen.v})`}>
                    <line
                      x1="-4.5"
                      y1="-4.5"
                      x2="4.5"
                      y2="4.5"
                      stroke={palette.stroke}
                      strokeWidth="1.6"
                    />
                    <line
                      x1="-4.5"
                      y1="4.5"
                      x2="4.5"
                      y2="-4.5"
                      stroke={palette.stroke}
                      strokeWidth="1.6"
                    />
                    {Math.abs(summary.horizontalRangeM) > 0.2 && (
                      <text
                        x="0"
                        y={14 + idx * 11}
                        textAnchor="middle"
                        fill="#CBD5E1"
                        fontSize="10"
                        fontFamily="var(--font-mono)"
                      >
                        x={summary.impactPositionM.x.toFixed(2)} m ({summary.impactTimeSec.toFixed(2)} s)
                      </text>
                    )}
                  </g>
                </g>
              );
            })}

            {/* Physical Bodies */}
            {measurements.objects.map((obj) => {
              const palette = OBJECT_COLOR_PALETTE[obj.colorToken];
              const screenPos = viewport.worldToScreen(obj.positionM.x, obj.positionM.y);
              const isSelected = obj.objectId === (focusedObject?.objectId ?? selectedObjectId);
              const pixelRadius = Math.max(
                7,
                Math.min(16, obj.radiusM * viewport.pxPerMeter * 0.9 + 7),
              );

              return (
                <g
                  key={`body-${obj.objectId}`}
                  transform={`translate(${screenPos.u}, ${screenPos.v})`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelectObject(obj.objectId)}
                >
                  {isSelected && (
                    <circle
                      r={pixelRadius + 5}
                      fill="none"
                      stroke={palette.stroke}
                      strokeOpacity="0.55"
                      strokeWidth="1.4"
                      strokeDasharray={obj.motionPhase === 'landed_stopped' ? '2 2' : undefined}
                    />
                  )}
                  <circle
                    r={pixelRadius}
                    fill={palette.fill}
                    fillOpacity={obj.motionPhase === 'landed_stopped' ? 0.72 : 0.94}
                    stroke={palette.stroke}
                    strokeWidth="1.8"
                  />
                  {/* Center-of-mass crosshair dot */}
                  <circle r="2" fill="#0A0E17" />
                  <text
                    x={pixelRadius + 6}
                    y={-pixelRadius - 2}
                    fill="#F1F5F9"
                    fontSize="11"
                    fontWeight="600"
                  >
                    {obj.label} ({obj.massKg} kg)
                  </text>
                </g>
              );
            })}

            {/* Authoritative Scaled Vector Arrows */}
            {renderedArrows.map((arrow, idx) => {
              const anchor = viewport.worldToScreen(
                arrow.vector.origin.x,
                arrow.vector.origin.y,
              );
              const startU = anchor.u + arrow.lateralOffsetPx;
              const startV = anchor.v;
              const endU = startU + arrow.pixelDelta.du;
              const endV = startV + arrow.pixelDelta.dv;

              // Compute arrowhead polygon at (endU, endV)
              const angleRad = Math.atan2(arrow.pixelDelta.dv, arrow.pixelDelta.du);
              const headLen = arrow.dashed ? 6.5 : 8.5;
              const headAngle = 0.46;
              const x1 = endU - headLen * Math.cos(angleRad - headAngle);
              const y1 = endV - headLen * Math.sin(angleRad - headAngle);
              const x2 = endU - headLen * Math.cos(angleRad + headAngle);
              const y2 = endV - headLen * Math.sin(angleRad + headAngle);

              // Position vector text label cleanly near tip without colliding
              const labelOffsetU = Math.cos(angleRad) * 8 + (arrow.lateralOffsetPx > 0 ? 6 : arrow.lateralOffsetPx < 0 ? -6 : 0);
              const labelOffsetV = Math.sin(angleRad) * 8 + (idx % 2 === 0 ? -3 : 9);
              const textAnchor =
                arrow.pixelDelta.du > 8
                  ? 'start'
                  : arrow.pixelDelta.du < -8
                    ? 'end'
                    : arrow.lateralOffsetPx < 0
                      ? 'end'
                      : 'start';

              return (
                <g key={arrow.vector.id}>
                  {/* Subtle connector tick when laterally offset from center of mass */}
                  {arrow.lateralOffsetPx !== 0 && (
                    <line
                      x1={anchor.u}
                      y1={anchor.v}
                      x2={startU}
                      y2={startV}
                      stroke="rgba(148, 163, 184, 0.35)"
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                  )}
                  <line
                    x1={startU}
                    y1={startV}
                    x2={endU}
                    y2={endV}
                    stroke={arrow.colorHex}
                    strokeWidth={arrow.dashed ? '1.6' : '2.3'}
                    strokeDasharray={arrow.dashed ? '4 3' : undefined}
                    strokeLinecap="round"
                  />
                  <polygon
                    points={`${endU.toFixed(1)},${endV.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`}
                    fill={arrow.colorHex}
                  />
                  <text
                    x={endU + labelOffsetU}
                    y={endV + labelOffsetV}
                    textAnchor={textAnchor}
                    fill={arrow.colorHex}
                    fontSize="10.2"
                    fontFamily="var(--font-mono)"
                    fontWeight="500"
                  >
                    {arrow.formattedLabel}
                    {arrow.isClamped ? ' (cap)' : ''}
                  </text>
                </g>
              );
            })}
          </g>

          {/* X-Axis Metric Tick Ruler */}
          {viewport.xTicks.map((xVal) => {
            const { u } = viewport.worldToScreen(xVal, 0);
            const axisY = viewport.padTop + viewport.plotHeight;
            return (
              <g key={`xtick-${xVal}`} transform={`translate(${u}, ${axisY})`}>
                <line x1="0" y1="0" x2="0" y2="5" stroke="#64748B" strokeWidth="1" />
                <text
                  x="0"
                  y="17"
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize="10.5"
                  fontFamily="var(--font-mono)"
                >
                  {xVal} m
                </text>
              </g>
            );
          })}

          {/* Y-Axis Metric Tick Ruler */}
          {viewport.yTicks.map((yVal) => {
            const { v } = viewport.worldToScreen(0, yVal);
            if (v < viewport.padTop || v > viewport.padTop + viewport.plotHeight) {
              return null;
            }
            return (
              <g key={`ytick-${yVal}`} transform={`translate(${viewport.padLeft}, ${v})`}>
                <line x1="-5" y1="0" x2="0" y2="0" stroke="#64748B" strokeWidth="1" />
                <text
                  x="-9"
                  y="3.5"
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="10.5"
                  fontFamily="var(--font-mono)"
                >
                  {yVal} m
                </text>
              </g>
            );
          })}

          {/* Coordinate Frame Indicator (+x right, +y up) & Metric Scale Bar */}
          <g transform={`translate(${viewport.padLeft + 16}, ${viewport.padTop + 34})`}>
            <line x1="0" y1="0" x2="22" y2="0" stroke="#94A3B8" strokeWidth="1.4" />
            <polygon points="24,0 19,-2.8 19,2.8" fill="#94A3B8" />
            <text x="27" y="3.5" fill="#94A3B8" fontSize="10" fontFamily="var(--font-mono)">
              +x (m)
            </text>

            <line x1="0" y1="0" x2="0" y2="-22" stroke="#94A3B8" strokeWidth="1.4" />
            <polygon points="0,-24 -2.8,-19 2.8,-19" fill="#94A3B8" />
            <text x="-4" y="-27" fill="#94A3B8" fontSize="10" fontFamily="var(--font-mono)">
              +y (m)
            </text>
          </g>

          {/* Scale Bar Top-Right */}
          <g
            transform={`translate(${
              viewport.padLeft + viewport.plotWidth - viewport.scaleBarPx - 16
            }, ${viewport.padTop + 18})`}
          >
            <line
              x1="0"
              y1="0"
              x2={viewport.scaleBarPx}
              y2="0"
              stroke="#CBD5E1"
              strokeWidth="2"
            />
            <line x1="0" y1="-4" x2="0" y2="4" stroke="#CBD5E1" strokeWidth="1.5" />
            <line
              x1={viewport.scaleBarPx}
              y1="-4"
              x2={viewport.scaleBarPx}
              y2="4"
              stroke="#CBD5E1"
              strokeWidth="1.5"
            />
            <text
              x={viewport.scaleBarPx / 2}
              y="13"
              textAnchor="middle"
              fill="#CBD5E1"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {viewport.scaleBarMeters} m
            </text>
          </g>

          {/* Empty / Scaffold Fallback Notice if physics objects array is empty */}
          {measurements.objects.length === 0 && (
            <text
              x={viewport.padLeft + viewport.plotWidth / 2}
              y={viewport.padTop + viewport.plotHeight / 2}
              textAnchor="middle"
              fill="#94A3B8"
              fontSize="13"
            >
              Awaiting physics state evaluation...
            </text>
          )}
        </svg>
      </div>

      {/* Transport, Scrubber & Playback Speed Bar */}
      <div className="transport-bar">
        <div className="transport-buttons">
          <button
            type="button"
            className="btn-primary-transport"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
          >
            {isPlaying ? 'Pause' : clampedTime >= totalDuration && totalDuration > 0 ? 'Replay' : 'Play'}
          </button>
          <button
            type="button"
            className="btn-transport"
            onClick={onRestart}
            title="Reset simulation clock to t = 0 s"
          >
            Restart
          </button>
          <button
            type="button"
            className="btn-transport tabular"
            onClick={() => onStepTime(-0.05)}
            title="Step backward 0.05 s"
          >
            -0.05s
          </button>
          <button
            type="button"
            className="btn-transport tabular"
            onClick={() => onStepTime(0.05)}
            title="Step forward 0.05 s"
          >
            +0.05s
          </button>
        </div>

        <div className="scrubber-group">
          <label htmlFor="timeline-scrubber" className="scrubber-readout tabular">
            t = <strong>{clampedTime.toFixed(2)} s</strong>
            <span className="muted-slash"> / {(totalDuration || 0).toFixed(2)} s</span>
          </label>
          <input
            id="timeline-scrubber"
            type="range"
            className="timeline-slider"
            min={0}
            max={totalDuration > 0 ? totalDuration : 1}
            step={0.01}
            value={Math.min(clampedTime, totalDuration > 0 ? totalDuration : 1)}
            disabled={totalDuration <= 0}
            onChange={(e) => onScrubTime(Number(e.target.value))}
          />
        </div>

        <div className="speed-selector tabular" role="group" aria-label="Playback Speed">
          <span className="speed-label">Rate</span>
          {PLAYBACK_RATES.map((rate) => (
            <button
              key={rate}
              type="button"
              className={`rate-btn ${
                Math.abs(visualization.playbackRate - rate) < 1e-3 ? 'active' : ''
              }`}
              onClick={() => onPatchVisualization({ playbackRate: rate })}
            >
              {rate}x
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
