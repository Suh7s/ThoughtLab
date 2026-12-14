import { Icon } from './LabIcons';
import { GRAVITY_PRESETS } from '../state/presets';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ExperimentTrajectoryData,
  MotionPhase,
  ObjectFlightSummary,
  SimulationMeasurements,
  VisualizationPreferences,
} from '../../shared/index.js';
import { VectorReadings } from './VectorReadings';
import { MotionInspection, PathScrubber } from './MotionInspection';
import { RampReadout } from './RampReadout';
import { FlightComparison } from './FlightComparison';
import { createWorldViewport } from '../visualization/viewport';
import {
  OBJECT_COLOR_PALETTE,
  REFERENCE_TRAJECTORY_COLOR,
  VECTOR_COLORS,
  buildRenderedVectorArrows,
  computeDistinctVectorScales,
  resolveNonOverlappingLabels,
  type VectorMarkerShape,
} from '../visualization/vectorScaling';

export interface PhysicsStageProps {
  readonly title: string;
  readonly scenario?: string;
  readonly measurements: SimulationMeasurements;
  readonly trajectory: ExperimentTrajectoryData;
  readonly originalTrajectory?: ExperimentTrajectoryData;
  readonly originalMeasurements?: SimulationMeasurements;
  readonly comparisonChanges: readonly string[];
  readonly onGuided?: () => void;
  readonly onSetOriginal: () => void;
  readonly simulationTimeSec: number;
  readonly isPlaying: boolean;
  readonly selectedObjectId: string;
  readonly visualization: VisualizationPreferences;
  readonly onSelectObject: (objectId: string) => void;
  readonly onReleaseRamp: (angle: number) => void;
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
      return { label: 'In flight', className: 'phase-badge phase-flight' };
    case 'impact_instant':
      return { label: 'At impact', className: 'phase-badge phase-impact' };
    case 'landed_stopped':
      return { label: 'Landed', className: 'phase-badge phase-landed' };
  }
}

function renderArrowMarker(
  endU: number,
  endV: number,
  du: number,
  dv: number,
  shape: VectorMarkerShape,
  colorHex: string,
  small = false,
) {
  const angleRad = Math.atan2(dv, du);
  const headLen = small ? 6.5 : 8.5;

  if (shape === 'open_chevron') {
    const spread = 0.52;
    const x1 = endU - headLen * Math.cos(angleRad - spread);
    const y1 = endV - headLen * Math.sin(angleRad - spread);
    const x2 = endU - headLen * Math.cos(angleRad + spread);
    const y2 = endV - headLen * Math.sin(angleRad + spread);
    return (
      <polyline
        points={`${x1.toFixed(1)},${y1.toFixed(1)} ${endU.toFixed(1)},${endV.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`}
        fill="none"
        stroke={colorHex}
        strokeWidth={small ? '1.6' : '2.1'}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }

  if (shape === 'diamond') {
    const half = small ? 4.2 : 5.2;
    const ux = Math.cos(angleRad);
    const uy = Math.sin(angleRad);
    const px = -uy;
    const py = ux;
    const cx = endU - ux * half;
    const cy = endV - uy * half;
    const p1 = `${endU.toFixed(1)},${endV.toFixed(1)}`;
    const p2 = `${(cx + px * half * 0.68).toFixed(1)},${(cy + py * half * 0.68).toFixed(1)}`;
    const p3 = `${(endU - ux * half * 2).toFixed(1)},${(endV - uy * half * 2).toFixed(1)}`;
    const p4 = `${(cx - px * half * 0.68).toFixed(1)},${(cy - py * half * 0.68).toFixed(1)}`;
    return <polygon points={`${p1} ${p2} ${p3} ${p4}`} fill={colorHex} />;
  }

  // filled_triangle (Forces)
  const spread = 0.45;
  const x1 = endU - headLen * Math.cos(angleRad - spread);
  const y1 = endV - headLen * Math.sin(angleRad - spread);
  const x2 = endU - headLen * Math.cos(angleRad + spread);
  const y2 = endV - headLen * Math.sin(angleRad + spread);
  return (
    <polygon
      points={`${endU.toFixed(1)},${endV.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`}
      fill={colorHex}
    />
  );
}

export function PhysicsStage({
  title,
  scenario,
  measurements,
  trajectory,
  originalTrajectory,
  originalMeasurements,
  comparisonChanges,
  onGuided,
  onSetOriginal,
  simulationTimeSec,
  isPlaying,
  selectedObjectId,
  visualization,
  onSelectObject,
  onTogglePlay,
  onReleaseRamp,
  onRestart,
  onStepTime,
  onScrubTime,
  onPatchVisualization,
}: PhysicsStageProps) {
  const [inspecting,setInspecting]=useState(false);
  useEffect(()=>{setInspecting(false);},[measurements.familyId]);
  function inspect(id:string,time:number){
    if(id!==selectedObjectId)onSelectObject(id);
    onScrubTime(time);
    setInspecting(true);
  }
  const [zoomFactor, setZoomFactor] = useState(1);
  const [fbdEnabled, setShowFbdInset] = useState(false);
  const showFbdInset = fbdEnabled && measurements.familyId !== 'inclined_plane';
  const hasVectors = visualization.showVelocityVectors || visualization.showForceVectors || visualization.showAccelerationVectors;
  const savedVectors = useRef({ showVelocityVectors: true, showForceVectors: true, showAccelerationVectors: true });
  function toggleVectors() {
    if (hasVectors) {
      const { showVelocityVectors, showForceVectors, showAccelerationVectors } = visualization;
      savedVectors.current = { showVelocityVectors, showForceVectors, showAccelerationVectors };
      onPatchVisualization({ showVelocityVectors: false, showForceVectors: false, showAccelerationVectors: false });
    } else {
      onPatchVisualization(savedVectors.current);
    }
  }

  const plotContainer = useRef<HTMLDivElement>(null);
  const [plotWidth, setPlotWidth] = useState(860);
  const [plotLimit, setPlotLimit] = useState(476);
  useEffect(() => {
    const container = plotContainer.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setPlotWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(container);
    const fitHeight = () => setPlotLimit(Math.min(476, Math.max(310, window.innerHeight - 453)));
    fitHeight();
    window.addEventListener('resize', fitHeight);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fitHeight);
    };
  }, []);

  const viewport = useMemo(() => {
    const current = trajectory.worldBounds;
    const original = originalTrajectory?.worldBounds;
    const bounds = original ? {
      ...current,
      minX: Math.min(current.minX, original.minX),
      maxX: Math.max(current.maxX, original.maxX),
      minY: Math.min(current.minY, original.minY),
      maxY: Math.max(current.maxY, original.maxY),
    } : current;
    return createWorldViewport(bounds, plotWidth, Math.max(258, Math.min(plotLimit, plotWidth * 0.435)), zoomFactor);
  }, [trajectory, originalTrajectory, plotWidth, plotLimit, zoomFactor]);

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

  const totalDuration = Math.max(0, measurements.totalDurationSec, originalTrajectory?.totalDurationSec ?? 0);
  const clampedTime =
    totalDuration > 0 ? Math.min(simulationTimeSec, totalDuration) : simulationTimeSec;

  const focusedObject =
    measurements.objects.find((o) => o.objectId === selectedObjectId) ?? measurements.objects[0];
  const focusedSummary = focusedObject ? summaryById.get(focusedObject.objectId) : undefined;
  const originalSummary = originalTrajectory?.objectSummaries.find(s => s.objectId === focusedSummary?.objectId)
    ?? (originalTrajectory?.objectSummaries.length === 1 && measurements.objects.length === 1
      ? originalTrajectory.objectSummaries[0] : undefined);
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

  // Previous committed reference trajectory in muted gray dashed (#64748B)
  const ghostPaths = useMemo(() => {
    if (
      !visualization.showTrajectoryTrail ||
      !originalTrajectory ||
      originalTrajectory.samples.length < 2
    ) {
      return [];
    }
    const firstSample = originalTrajectory.samples[0];
    if (!firstSample) return [];
    return firstSample.objects.map((obj) => {
      const pts: string[] = [];
      for (const sample of originalTrajectory.samples) {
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
  }, [visualization.showTrajectoryTrail, originalTrajectory, viewport]);

  // FBD Inset box coordinates (top-right inside plot area)
  const fbdBox = useMemo(() => {
    const width = 166;
    const height = 136;
    const x = viewport.padLeft + viewport.plotWidth - width - 10;
    const y = viewport.padTop + 10;
    return { x, y, width, height };
  }, [viewport.padLeft, viewport.plotWidth, viewport.padTop]);

  const useVectorKey=hasVectors&&(plotWidth<700||measurements.objects.length>1);
  // Keep the original angle visible even when static friction held the block.
  const originalRamp=originalTrajectory?.config.familyId==='inclined_plane'?originalTrajectory.config.params:undefined;
  const originalTop=originalTrajectory?.objectSummaries[0]?.initialPositionM;

  // Deterministic non-overlapping placement for vector & body labels
  const placedVectorLabels = useMemo(() => {
    if(useVectorKey||renderedArrows.length===0)return [];
    const occupied: { x: number; y: number; width: number; height: number }[] = [
      // Reserve coordinate triad + scale bar top-left
      { x: viewport.padLeft + 6, y: viewport.padTop + 4, width: 130, height: 52 },
    ];
    if (showFbdInset) {
      occupied.push(fbdBox);
    }
    // Reserve body circles + body title tags
    for (const obj of measurements.objects) {
      const sp = viewport.worldToScreen(obj.positionM.x, obj.positionM.y);
      occupied.push({ x: sp.u - (sp.u>viewport.svgWidth*.72?148:16), y: sp.v - 28, width:164,height:42 });
      const summary=summaryById.get(obj.objectId);
      if(summary){
        const impact=viewport.worldToScreen(summary.impactPositionM.x,summary.impactPositionM.y);
        occupied.push({x:impact.u-140,y:impact.v-5,width:236,height:28});
        if(summary.apexTimeSec>0){
          const p=trajectory.samples.find(sample=>Math.abs(sample.timeSec-summary.apexTimeSec)<1e-7)?.objects.find(item=>item.objectId===obj.objectId)?.positionM;
          if(p){
            const peak=viewport.worldToScreen(p.x,p.y);
            occupied.push({x:peak.u-48,y:peak.v-56,width:96,height:51});
          }
        }
      }
    }

    occupied.push({x:viewport.padLeft+viewport.plotWidth-120,y:viewport.groundScreenV+18,width:120,height:20});
    const candidates = renderedArrows.map((arrow) => {
      const anchor = viewport.worldToScreen(arrow.vector.origin.x, arrow.vector.origin.y);
      const endU = anchor.u + arrow.lateralOffsetPx + arrow.pixelDelta.du;
      const endV = anchor.v + arrow.pixelDelta.dv;

      let preferredDx = 8;
      let preferredDy = 0;
      if (arrow.vector.category === 'acceleration') {
        preferredDx = -10;
        preferredDy = -16;
      } else if (arrow.vector.category === 'gravity_force') {
        preferredDx = -8;
        preferredDy = 14;
      } else if (arrow.vector.category === 'net_force') {
        preferredDx = 10;
        preferredDy = 12;
      } else if (arrow.vector.category === 'velocity_component_y') {
        preferredDx = -8;
        preferredDy = -8;
      } else if (arrow.vector.category === 'velocity_component_x') {
        preferredDx = 8;
        preferredDy = -12;
      } else {
        preferredDx = arrow.pixelDelta.du >= 0 ? 8 : -8;
        preferredDy = arrow.pixelDelta.dv <= 0 ? -8 : 8;
      }

      const text = arrow.isClamped ? `${arrow.formattedLabel} (cap)` : arrow.formattedLabel;
      return {
        id: arrow.vector.id,
        text,
        colorHex: arrow.colorHex,
        tipX: endU,
        tipY: endV,
        preferredDx,
        preferredDy,
      };
    });

    return resolveNonOverlappingLabels(
      candidates,
      {
        minX: viewport.padLeft,
        maxX: viewport.padLeft + viewport.plotWidth,
        minY: viewport.padTop,
        maxY: viewport.padTop + viewport.plotHeight,
      },
      occupied,
    );
  }, [renderedArrows, viewport, measurements.objects, showFbdInset, fbdBox, useVectorKey, summaryById, trajectory.samples]);

  const ramp = trajectory.config.familyId === 'inclined_plane' ? trajectory.config : undefined;
  const start = focusedSummary?.initialPositionM;
  const rampTop = start && viewport.worldToScreen(start.x, start.y);
  const rampFoot = viewport.worldToScreen(0, measurements.groundHeightM);
  const rampPhase = measurements.totalDurationSec === 0 ? 'Held at rest'
    : clampedTime >= measurements.totalDurationSec ? 'Reached the bottom' : clampedTime === 0 ? 'Ready to slide' : 'Sliding';
  // Round to a clearly higher 5° setting, including at exact threshold angles.
  const criticalAngle = ramp ? Math.atan(ramp.params.staticFrictionCoeff) * 180 / Math.PI : 0;
  const releaseAngle = 5 * (Math.floor((criticalAngle + 1e-9) / 5) + 1);
  const clipId = 'stage-world-clip';
  const planet=GRAVITY_PRESETS.find(item=>Math.abs(item.valueMpS2-measurements.gravityMpS2)<0.01);
  const singleArc=measurements.familyId==='projectile_motion' && measurements.objects.length===1 &&
    !originalTrajectory && !hasVectors && !showFbdInset && visualization.showTrajectoryTrail;
  const angle=focusedSummary?.launchAngleDeg ?? 0;
  const radians=angle*Math.PI/180;

  return (
    <div className={`stage-card motion-scene ${hasVectors || showFbdInset ? 'with-instruments' : 'path-only'}`}>
      {/* Stage Top Status Bar + Zoom Controls */}
      <div className="stage-header-bar">
        <div className="stage-title-cluster">
          <h2 className="stage-scenario-title" title={scenario}>{title}</h2>
          <div className="stage-meta-pills tabular">
            <span className="meta-pill">{planet?planet.label+' · ':''}g = {measurements.gravityMpS2.toFixed(2)} m/s²</span>
            <span className="meta-pill">
              {ramp ? `${ramp.params.inclineAngleDeg}° · released from rest` : measurements.dragRegime === 'vacuum' ? 'Vacuum' : 'Quadratic air drag'}
            </span>
          </div>
        </div>

        <div className="stage-right-cluster tabular">
          {focusedPhase && focusedObject && (
            <span className={focusedPhase.className} title="Active physical motion phase">
              {ramp ? rampPhase : clampedTime === 0 && totalDuration > 0 ? 'Ready' : focusedPhase.label}
            </span>
          )}
          {!ramp && focusedObject?.motionPhase === 'landed_stopped' && focusedSummary && (
            <span
              className="impact-readout-pill"
              title="Pre-impact speed immediately prior to ground contact"
            >
              v_impact = {focusedSummary.impactSpeedMpS.toFixed(2)} m/s
            </span>
          )}

          {/* Zoom Controls */}
          <div className="zoom-control-group" role="group" aria-label="Canvas Zoom Controls">
            <button
              type="button"
              className="zoom-btn"
              onClick={() =>
                setZoomFactor((z) => Math.max(0.6, Number((z / 1.25).toFixed(2))))
              }
              title="Zoom out"
              aria-label="Zoom out"
            >
              −
            </button>
            <button
              type="button"
              className={`zoom-btn zoom-fit ${Math.abs(zoomFactor - 1) < 0.02 ? 'active' : ''}`}
              onClick={() => setZoomFactor(1)}
              title="Reset to 1:1 auto-fit framing"
            >
              {Math.abs(zoomFactor - 1) < 0.02 ? 'Fit' : `${zoomFactor.toFixed(1)}×`}
            </button>
            <button
              type="button"
              className="zoom-btn"
              onClick={() =>
                setZoomFactor((z) => Math.min(2.6, Number((z * 1.25).toFixed(2))))
              }
              title="Zoom in"
              aria-label="Zoom in"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {ramp && measurements.totalDurationSec === 0 && <div className="ramp-release">
        <span>Static friction holds at {ramp.params.inclineAngleDeg}°. Sliding starts above {criticalAngle.toFixed(2)}°.</span>
        <button type="button" className="btn-primary-transport" onClick={() => onReleaseRamp(releaseAngle)}>
          Tilt to {releaseAngle}° and release
        </button>
      </div>}

      {/* Semantic Vector Legend (Color + Line/Head Style), Scale Disclosure & Toggles */}
      <div className="scene-tools">
        <button type="button" className="vector-switch" aria-pressed={hasVectors} onClick={toggleVectors}>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 13 13 3m-6 0h6v6"/></svg>
          Vectors
        </button>
      <details className="overlay-settings"><summary><Icon name="layers" size={16}/>Layers</summary>
      <div className="vector-toolbar">
        <div className="vector-toggles" role="group" aria-label="Visualization Overlays">
          <button
            type="button"
            className={`toggle-chip ${visualization.showForceVectors ? 'active' : ''}`}
            onClick={() =>
              onPatchVisualization({ showForceVectors: !visualization.showForceVectors })
            }
            title="Coral/Red solid shaft with filled triangle arrowhead"
          >
            <span className="legend-glyph" style={{ color: VECTOR_COLORS.gravity_force }}>
              ━━▶
            </span>
            Force F (N)
          </button>

          <button
            type="button"
            className={`toggle-chip ${visualization.showVelocityVectors ? 'active' : ''}`}
            onClick={() =>
              onPatchVisualization({ showVelocityVectors: !visualization.showVelocityVectors })
            }
            title="Green solid shaft with open chevron arrowhead"
          >
            <span className="legend-glyph" style={{ color: VECTOR_COLORS.velocity }}>
              ━━❯
            </span>
            Velocity v (m/s)
          </button>

          <button
            type="button"
            className={`toggle-chip ${
              visualization.showVelocityVectors && visualization.showVectorComponents
                ? 'active'
                : ''
            }`}
            disabled={!visualization.showVelocityVectors}
            onClick={() =>
              onPatchVisualization({ showVectorComponents: !visualization.showVectorComponents })
            }
            title="Orthogonal dashed velocity components v_x and v_y"
          >
            <span className="legend-glyph" style={{ color: VECTOR_COLORS.velocity_component_x }}>
              ╌╌❯
            </span>
            v_x, v_y
          </button>

          <button
            type="button"
            className={`toggle-chip ${visualization.showAccelerationVectors ? 'active' : ''}`}
            onClick={() =>
              onPatchVisualization({
                showAccelerationVectors: !visualization.showAccelerationVectors,
              })
            }
            title="Purple dash-dot shaft with diamond marker"
          >
            <span className="legend-glyph" style={{ color: VECTOR_COLORS.acceleration }}>
              ─·◆
            </span>
            Accel a (m/s²)
          </button>

          <button
            type="button"
            className={`toggle-chip ${visualization.showTrajectoryTrail ? 'active' : ''}`}
            onClick={() =>
              onPatchVisualization({ showTrajectoryTrail: !visualization.showTrajectoryTrail })
            }
          >
            <span className="swatch-dot" style={{ background: '#3B82F6' }} />
            Trails
          </button>

          {!ramp && <button
            type="button"
            className={`toggle-chip ${showFbdInset ? 'active' : ''}`}
            onClick={() => setShowFbdInset(!showFbdInset)}
            title="Toggle isolated point-mass Free-Body Diagram schematic inset"
          >
            FBD Inset
          </button>}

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
          title="Velocity (m/s), Acceleration (m/s^2), and Force (N) use strictly separate SI normalization scales."
        >
          {vectorScales.disclosureSummary}
        </div>
      </div>

      </details>
        <button type="button" className="vector-switch moment-toggle" aria-label="Key moments" aria-expanded={inspecting}
          title="Jump to a key moment" onClick={()=>setInspecting(!inspecting)}><Icon name="timer" size={15}/>Moments</button>
        {visualization.showTrajectoryTrail && measurements.totalDurationSec>0 && <div className="motion-legend" aria-label="Trajectory legend">
          <span>{originalTrajectory ? 'Now · traveled' : 'Traveled'}</span><span>Predicted</span>{originalTrajectory && <span>Original</span>}
          {!originalTrajectory && <small>Drag the path</small>}
        </div>}
      </div>
      <div className="svg-stage-container" ref={plotContainer}>
        <svg
          viewBox={`0 0 ${viewport.svgWidth} ${viewport.svgHeight}`}
          className="physics-stage-svg"
          role="img"
          aria-label={`2D Scientific Simulation Stage for ${title}`}
        >
          <defs>
            <linearGradient id="flight-fill" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#559bff" stopOpacity=".17"/>
              <stop offset="1" stopColor="#559bff" stopOpacity=".012"/>
            </linearGradient>
            <radialGradient id="flight-halo">
              <stop stopColor="#60a5ff" stopOpacity=".44"/>
              <stop offset="1" stopColor="#60a5ff" stopOpacity="0"/>
            </radialGradient>
            {Object.entries(OBJECT_COLOR_PALETTE).map(([token, palette]) => (
              <radialGradient key={token} id={`sphere-${token}`} cx="32%" cy="26%" r="82%">
                <stop offset="0%" stopColor="#edf4ff" />
                <stop offset="38%" stopColor={palette.stroke} />
                <stop offset="82%" stopColor={palette.fill} />
                <stop offset="100%" stopColor={palette.trail} />
              </radialGradient>
            ))}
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
                stroke="rgba(148, 163, 184, 0.11)"
                strokeWidth="1.5"
              />
            </pattern>
          </defs>

          {/* Scientific Plot Frame */}
          <rect
            x={viewport.padLeft}
            y={viewport.padTop}
            width={viewport.plotWidth}
            height={viewport.plotHeight}
            fill="transparent"
            stroke="none"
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

            {/* Subterranean Ground Region & Explicit Ground Plane y = groundHeightM */}
            {viewport.groundScreenV < viewport.padTop + viewport.plotHeight && (
              <rect
                x={viewport.padLeft}
                y={Math.max(viewport.padTop, viewport.groundScreenV)}
                width={viewport.plotWidth}
                height={Math.max(
                  0,
                  viewport.padTop + viewport.plotHeight - viewport.groundScreenV,
                )}
                fill={hasVectors ? 'url(#ground-hatch)' : 'rgba(149, 171, 195, .036)'}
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
              x={viewport.padLeft + viewport.plotWidth - 10}
              y={Math.min(
                viewport.padTop + viewport.plotHeight - 8,
                viewport.groundScreenV + 30,
              )}
              textAnchor="end"
              fill="#9AA6B8"
              fontSize="11.5"
              fontFamily="var(--font-mono)"
            >
              Ground · {measurements.groundHeightM.toFixed(1)} m
            </text>

            {ramp && rampTop && <g role="img" aria-label={`Ramp at ${ramp.params.inclineAngleDeg} degrees`}>
              <polygon points={`${rampFoot.u},${rampFoot.v} ${rampTop.u},${rampTop.v} ${rampTop.u},${rampFoot.v}`} fill="#25394a" fillOpacity=".68" />
              <line x1={rampFoot.u} y1={rampFoot.v} x2={rampTop.u} y2={rampTop.v} stroke="#8ba8bd" strokeWidth="2" />
            </g>}

            {ramp && visualization.showTrajectoryTrail && originalRamp && originalTop && originalRamp.inclineAngleDeg!==ramp.params.inclineAngleDeg &&
              <line x1={rampFoot.u} y1={rampFoot.v}
                x2={viewport.worldToScreen(originalTop.x,originalTop.y).u} y2={viewport.worldToScreen(originalTop.x,originalTop.y).v}
                stroke="#a5b8cd" strokeWidth="1.8" strokeDasharray="6 4"/>}
            {/* Reference / Previous Committed Trajectory (#64748B Muted Gray Dashed) */}
            {!ramp && ghostPaths.map((gp) => (
              <polyline
                key={`ghost-${gp.objectId}`}
                points={gp.points}
                fill="none"
                stroke={REFERENCE_TRAJECTORY_COLOR}
                strokeOpacity="0.95"
                strokeWidth="1.8"
                strokeDasharray="6 4"
              />
            ))}

            {/* Predicted + Active Trajectory Trails (Blue #3B82F6 primary + distinct multi-body dash) */}
            {objectPaths.map((path) => {
              const palette = OBJECT_COLOR_PALETTE[path.colorToken];
              return (
                <g key={`trail-${path.objectId}`}>
                  {singleArc && rampTop && focusedSummary && Math.abs(focusedSummary.horizontalRangeM)>.5 &&
                    <polygon fill="url(#flight-fill)" points={path.fullPoints+' '+rampTop.u+','+viewport.groundScreenV}/>}
                  <polyline
                    points={path.fullPoints}
                    fill="none"
                    stroke={path.colorToken==='primary'?'#78b6ff':palette.trail}
                    strokeOpacity="0.95"
                    strokeWidth="2.25"
                    strokeDasharray="5 6"
                    strokeLinecap="round"
                  />
                  <polyline
                    points={path.activePoints}
                    fill="none"
                    stroke={palette.trail}
                    strokeWidth="2.5"
                    strokeDasharray={palette.trailDash}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              );
            })}

            {visualization.showTrajectoryTrail && originalMeasurements?.objects.map(obj => {
              const point = viewport.worldToScreen(obj.positionM.x, obj.positionM.y);
              if(originalRamp)return <rect key={obj.objectId} x="-13" y="-20" width="26" height="20" rx="3"
                transform={`translate(${point.u} ${point.v}) rotate(${-originalRamp.inclineAngleDeg})`}
                fill="none" stroke="#c9d6e6" strokeWidth="1.8" strokeDasharray="4 3"/>;
              return <circle key={obj.objectId} cx={point.u} cy={point.v} r="10.5"
                fill="none" stroke="#b9c6d6" strokeWidth="2" strokeDasharray="4 2">
                <title>{'Original '+obj.label+' at '+clampedTime.toFixed(2)+' s'}</title>
              </circle>;
            })}

            {singleArc && rampTop && angle>14 && angle<=90 && plotWidth>530 && focusedSummary && focusedSummary.horizontalRangeM*viewport.pxPerMeter>250 &&
              <g transform={`translate(${rampTop.u} ${rampTop.v})`}>
                <path d={`M44 0 A44 44 0 0 0 ${44*Math.cos(radians)} ${-44*Math.sin(radians)}`} stroke="#91bfff" strokeWidth="1.5" fill="none"/>
                <path d={`M0 0L${77*Math.cos(radians)} ${-77*Math.sin(radians)}M0 0H82`} stroke="#7db4ff" strokeOpacity=".68" fill="none"/>
                <text x={61*Math.cos(radians/2)} y={-61*Math.sin(radians/2)+4} fill="#add2ff" textAnchor="middle" fontSize="12">{Number(angle.toFixed(1))}°</text>
              </g>}
            {/* Apex & Ground Impact / Range Markers per Object */}
            {!ramp && measurements.objectSummaries.map((summary, idx) => {
              const objState = measurements.objects.find((o) => o.objectId === summary.objectId);
              const palette = OBJECT_COLOR_PALETTE[objState?.colorToken ?? 'primary'];
              const impactScreen = viewport.worldToScreen(
                summary.impactPositionM.x,
                summary.impactPositionM.y,
              );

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
              const markerNearby = objState && Math.abs(viewport.worldToScreen(objState.positionM.x,objState.positionM.y).u-apexScreen.u)<140
                && Math.abs(viewport.worldToScreen(objState.positionM.x,objState.positionM.y).v-apexScreen.v)<48;
              const showApex =
                summary.maxElevationAboveGroundM > 0.35 && summary.apexTimeSec > 0.04;

              return (
                <g key={`markers-${summary.objectId}`}>
                  {showApex && (
                    <g transform={`translate(${apexScreen.u}, ${apexScreen.v})`}>
                      {singleArc && <line x1="0" x2="0" y1="8" y2={viewport.groundScreenV-apexScreen.v} stroke="#8cbfff" opacity=".46" strokeDasharray="3 5"/>}
                      <circle r="4" fill="#0A111C" stroke={palette.stroke} strokeWidth="1.5" />
                      <text
                        x={Math.max(viewport.padLeft+48-apexScreen.u,Math.min(0,viewport.svgWidth-viewport.padRight-48-apexScreen.u))}
                        y={markerNearby && apexScreen.v-viewport.padTop>52 ? -44 - idx * 14 : -14 - idx * 14}
                        textAnchor="middle"
                        fill={palette.stroke}
                        fontSize="11.5"
                        fontFamily="var(--font-mono)"
                      >
                        Peak · {summary.maxHeightM.toFixed(2)} m
                      </text>
                    </g>
                  )}

                  {/* Ground Impact Marker */}
                  <g transform={`translate(${impactScreen.u}, ${impactScreen.v})`}>
                    <line
                      x1="-4"
                      y1="-4"
                      x2="4"
                      y2="4"
                      stroke={palette.stroke}
                      strokeWidth="1.6"
                    />
                    <line
                      x1="-4"
                      y1="4"
                      x2="4"
                      y2="-4"
                      stroke={palette.stroke}
                      strokeWidth="1.6"
                    />
                    {Math.abs(summary.horizontalRangeM) > 0.35 && (
                      <text
                        x="0"
                        y={14 + idx * 12}
                        textAnchor={impactScreen.u > viewport.svgWidth - 110 ? 'end' : impactScreen.u < 100 ? 'start' : 'middle'}
                        fill="#CBD5E1"
                        fontSize="11.5"
                        fontFamily="var(--font-mono)"
                      >
                        {hasVectors ? `Δx=${summary.horizontalRangeM.toFixed(2)} m (${summary.impactTimeSec.toFixed(2)} s)` : 'Landing'}
                      </text>
                    )}
                  </g>
                </g>
              );
            })}

            {/* Physical Bodies */}
            {measurements.objects.map((obj, idx) => {
              const palette = OBJECT_COLOR_PALETTE[obj.colorToken];
              const screenPos = viewport.worldToScreen(obj.positionM.x, obj.positionM.y);
              const isSelected = obj.objectId === (focusedObject?.objectId ?? selectedObjectId);
              const atLaunch = singleArc && clampedTime === 0;
              const labelLeft = atLaunch ? screenPos.u - viewport.padLeft > 80 :
                screenPos.u > viewport.svgWidth * 0.72 || (measurements.familyId === 'comparative_free_fall' && idx % 2 === 0);
              const launchLabelX = labelLeft ? -10 : Math.max(0, viewport.padLeft + 36 - screenPos.u);
              const compactLabel=plotWidth<510&&measurements.objects.length>1;
              const label=compactLabel?String.fromCharCode(65+idx)+' · '+Number(obj.massKg.toPrecision(4))+' kg':
                obj.label+(hasVectors&&!obj.label.includes('kg')?` (${obj.massKg} kg)`:'');
              const pixelRadius = Math.max(
                7,
                Math.min(15, obj.radiusM * viewport.pxPerMeter * 0.85 + 6.5),
              );

              return (
                <g
                  key={`body-${obj.objectId}`}
                  transform={`translate(${screenPos.u}, ${screenPos.v})`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelectObject(obj.objectId)}
                >
                  {singleArc && <circle r="34" fill="url(#flight-halo)"/>}
                  {!ramp && isSelected && (
                    <circle
                      r={pixelRadius + 4.5}
                      fill="none"
                      stroke={palette.stroke}
                      strokeOpacity="0.6"
                      strokeWidth="1.4"
                      strokeDasharray={obj.motionPhase === 'landed_stopped' ? '2 2' : undefined}
                    />
                  )}
                  {ramp ? <rect x="-13" y="-20" width="26" height="20" rx="3"
                    transform={`rotate(${-ramp.params.inclineAngleDeg})`} fill="#92b9ee" stroke="#d7e8ff" strokeWidth="1.4" /> : <circle
                    r={pixelRadius}
                    fill={`url(#sphere-${obj.colorToken})`}
                    fillOpacity={obj.motionPhase === 'landed_stopped' ? 0.72 : 0.94}
                    stroke={palette.stroke}
                    strokeWidth="1.8"
                  />}

                  <text
                    x={atLaunch ? launchLabelX : (labelLeft ? -1 : 1) * (pixelRadius + 7)}
                    textAnchor={labelLeft ? 'end' : atLaunch ? 'middle' : 'start'}
                    y={atLaunch ? (labelLeft ? -20 : plotWidth < 320 ? -62 : -40) : -pixelRadius - 3 - (idx % 2) * 11}
                    fill="#F4F7FB"
                    fontSize="12"
                    fontWeight="500"
                  >
                    {label}
                  </text>
                </g>
              );
            })}

            {/* Authoritative Vector Shafts + Distinct Non-Color Arrowheads */}
            {renderedArrows.map((arrow) => {
              const anchor = viewport.worldToScreen(
                arrow.vector.origin.x,
                arrow.vector.origin.y,
              );
              const startU = anchor.u + arrow.lateralOffsetPx;
              const startV = anchor.v;
              const endU = startU + arrow.pixelDelta.du;
              const endV = startV + arrow.pixelDelta.dv;

              return (
                <g key={`shaft-${arrow.vector.id}`}>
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
                    strokeWidth={arrow.semanticTag === 'F' ? '2.5' : arrow.dashed ? '1.7' : '2.2'}
                    strokeDasharray={arrow.strokeDasharray}
                    strokeLinecap="round"
                  />
                  {renderArrowMarker(
                    endU,
                    endV,
                    arrow.pixelDelta.du,
                    arrow.pixelDelta.dv,
                    arrow.markerShape,
                    arrow.colorHex,
                    arrow.dashed && arrow.semanticTag === 'v',
                  )}
                </g>
              );
            })}

            {/* Collision-Resolved Vector Value Pills */}
            {placedVectorLabels.map((lbl) => (
              <g key={`lbl-${lbl.id}`}>
                <rect
                  x={lbl.x}
                  y={lbl.y}
                  width={lbl.width}
                  height={lbl.height}
                  rx="3"
                  fill="rgba(10, 17, 28, 0.88)"
                  stroke="rgba(148, 163, 184, 0.22)"
                  strokeWidth="0.8"
                />
                <text
                  x={lbl.x + 5}
                  y={lbl.y + 11.5}
                  fill={lbl.colorHex}
                  fontSize="11.5"
                  fontFamily="var(--font-mono)"
                  fontWeight="500"
                >
                  {lbl.text}
                </text>
              </g>
            ))}

            {visualization.showTrajectoryTrail && measurements.totalDurationSec>0 &&
              <PathScrubber view={viewport} trajectory={trajectory} playing={isPlaying} time={clampedTime}
                selected={selectedObjectId} onSeek={inspect}/>}
            {/* Toggleable Schematic Free-Body Diagram (FBD) Inset */}
            {showFbdInset && focusedObject && (
              <g transform={`translate(${fbdBox.x}, ${fbdBox.y})`}>
                <rect
                  x="0"
                  y="0"
                  width={fbdBox.width}
                  height={fbdBox.height}
                  rx="4"
                  fill="rgba(18, 25, 35, 0.94)"
                  stroke="rgba(148, 163, 184, 0.28)"
                  strokeWidth="1"
                />
                <text
                  x="8"
                  y="14"
                  fill="#9AA6B8"
                  fontSize="8.5"
                  fontFamily="var(--font-mono)"
                  fontWeight="600"
                >
                  SCHEMATIC FBD · {focusedObject.massKg} kg
                </text>
                <text x="8" y="24" fill="#64748B" fontSize="7.8" fontFamily="var(--font-mono)">
                  Normalized forces (non-spatial)
                </text>

                {(() => {
                  const cx = fbdBox.width / 2;
                  const cy = 68;
                  const wMag = Math.hypot(
                    focusedObject.weightForceN.x,
                    focusedObject.weightForceN.y,
                  );
                  const dMag = Math.hypot(focusedObject.dragForceN.x, focusedObject.dragForceN.y);
                  const netMag = Math.hypot(focusedObject.netForceN.x, focusedObject.netForceN.y);
                  const refF = Math.max(1e-3, wMag, dMag);
                  const maxFbdLen = 36;

                  const fgDy = (Math.min(wMag, refF) / refF) * maxFbdLen;
                  const fdLen = dMag > 1e-3 ? Math.max(10, (dMag / refF) * maxFbdLen) : 0;
                  const fdAngle = Math.atan2(
                    -focusedObject.dragForceN.y,
                    focusedObject.dragForceN.x,
                  );
                  const fdDx = fdLen * Math.cos(fdAngle);
                  const fdDy = fdLen * Math.sin(fdAngle);

                  return (
                    <g>
                      {/* Crosshair axes */}
                      <line
                        x1={cx - 42}
                        y1={cy}
                        x2={cx + 42}
                        y2={cy}
                        stroke="rgba(148, 163, 184, 0.16)"
                        strokeDasharray="2 2"
                      />
                      <line
                        x1={cx}
                        y1={cy - 34}
                        x2={cx}
                        y2={cy + 42}
                        stroke="rgba(148, 163, 184, 0.16)"
                        strokeDasharray="2 2"
                      />

                      {/* Weight F_g downward */}
                      {wMag > 1e-3 && (
                        <g>
                          <line
                            x1={cx}
                            y1={cy}
                            x2={cx}
                            y2={cy + fgDy}
                            stroke={VECTOR_COLORS.gravity_force}
                            strokeWidth="2.2"
                          />
                          {renderArrowMarker(
                            cx,
                            cy + fgDy,
                            0,
                            fgDy,
                            'filled_triangle',
                            VECTOR_COLORS.gravity_force,
                            true,
                          )}
                          <text
                            x={cx + 6}
                            y={cy + fgDy - 2}
                            fill={VECTOR_COLORS.gravity_force}
                            fontSize="8.8"
                            fontFamily="var(--font-mono)"
                          >
                            F_g={wMag.toFixed(1)}N
                          </text>
                        </g>
                      )}

                      {/* Aerodynamic Drag F_d when active */}
                      {fdLen > 0 && (
                        <g>
                          <line
                            x1={cx}
                            y1={cy}
                            x2={cx + fdDx}
                            y2={cy + fdDy}
                            stroke={VECTOR_COLORS.drag_force}
                            strokeWidth="2"
                            strokeDasharray="2.5 2.5"
                          />
                          {renderArrowMarker(
                            cx + fdDx,
                            cy + fdDy,
                            fdDx,
                            fdDy,
                            'filled_triangle',
                            VECTOR_COLORS.drag_force,
                            true,
                          )}
                          <text
                            x={cx + fdDx + (fdDx >= 0 ? 5 : -5)}
                            y={cy + fdDy - 4}
                            textAnchor={fdDx >= 0 ? 'start' : 'end'}
                            fill={VECTOR_COLORS.drag_force}
                            fontSize="8.5"
                            fontFamily="var(--font-mono)"
                          >
                            F_d={dMag.toFixed(1)}N
                          </text>
                        </g>
                      )}

                      {/* Isolated Point Mass Node */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r="4.5"
                        fill="#F4F7FB"
                        stroke="#3B82F6"
                        strokeWidth="1.6"
                      />

                      {/* Net Force Footer */}
                      <text
                        x="8"
                        y={fbdBox.height - 8}
                        fill="#CBD5E1"
                        fontSize="8.6"
                        fontFamily="var(--font-mono)"
                      >
                        Σ|F_net| = {netMag.toFixed(2)} N
                      </text>
                    </g>
                  );
                })()}
              </g>
            )}
          </g>

          <g className="scene-axis-titles" fill="#94a4b6" fontFamily="var(--font-sans)" fontSize="11">
            <text x={viewport.padLeft} y={viewport.padTop - 6}>Height (m)</text>
            <text x={viewport.padLeft + viewport.plotWidth} y={viewport.svgHeight - 3} textAnchor="end">Horizontal position (m)</text>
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
                  y="16"
                  textAnchor="middle"
                  fill="#9AA6B8"
                  fontSize="10"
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
            if (v < viewport.padTop + 4 || v > viewport.padTop + viewport.plotHeight - 4) {
              return null;
            }
            return (
              <g key={`ytick-${yVal}`} transform={`translate(${viewport.padLeft}, ${v})`}>
                <line x1="-5" y1="0" x2="0" y2="0" stroke="#64748B" strokeWidth="1" />
                <text
                  x="-8"
                  y="3.5"
                  textAnchor="end"
                  fill="#9AA6B8"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {yVal} m
                </text>
              </g>
            );
          })}

          {/* Coordinate Frame Indicator (+x right, +y up) & Scale Bar Top-Left */}
          <g className="scene-scale-key" transform={`translate(${viewport.padLeft + 14}, ${viewport.padTop + 32})`}>
            <line x1="0" y1="0" x2="20" y2="0" stroke="#9AA6B8" strokeWidth="1.4" />
            <polygon points="22,0 17,-2.6 17,2.6" fill="#9AA6B8" />
            <text x="25" y="3.5" fill="#9AA6B8" fontSize="9.5" fontFamily="var(--font-mono)">
              +x (m)
            </text>

            <line x1="0" y1="0" x2="0" y2="-20" stroke="#9AA6B8" strokeWidth="1.4" />
            <polygon points="0,-22 -2.6,-17 2.6,-17" fill="#9AA6B8" />
            <text x="-3" y="-24" fill="#9AA6B8" fontSize="9.5" fontFamily="var(--font-mono)">
              +y (m)
            </text>

            {/* Metric Scale Bar beside triad */}
            <g transform="translate(68, -4)">
              <line
                x1="0"
                y1="0"
                x2={viewport.scaleBarPx}
                y2="0"
                stroke="#CBD5E1"
                strokeWidth="1.8"
              />
              <line x1="0" y1="-3.5" x2="0" y2="3.5" stroke="#CBD5E1" strokeWidth="1.4" />
              <line
                x1={viewport.scaleBarPx}
                y1="-3.5"
                x2={viewport.scaleBarPx}
                y2="3.5"
                stroke="#CBD5E1"
                strokeWidth="1.4"
              />
              <text
                x={viewport.scaleBarPx / 2}
                y="-6"
                textAnchor="middle"
                fill="#CBD5E1"
                fontSize="9.5"
                fontFamily="var(--font-mono)"
              >
                {viewport.scaleBarMeters} m
              </text>
            </g>
          </g>
        </svg>
      </div>

      {useVectorKey&&<VectorReadings measurements={measurements} visualization={visualization} arrows={renderedArrows}
        selected={selectedObjectId} select={onSelectObject}/>}
      {inspecting && focusedSummary && <MotionInspection summary={focusedSummary} measurements={measurements}
        time={clampedTime} onSeek={inspect} selected={focusedSummary.objectId} close={()=>setInspecting(false)}/>}
      {ramp && <RampReadout config={ramp} now={measurements} original={originalTrajectory?.config}
        before={originalMeasurements} setOriginal={onSetOriginal} />}
      {!ramp && focusedSummary && originalTrajectory && <FlightComparison current={focusedSummary} original={originalSummary} changes={comparisonChanges}
        isFreeFall={measurements.familyId === 'comparative_free_fall'} onSetOriginal={onSetOriginal} />}
      {!ramp && focusedSummary && (!originalTrajectory || !originalSummary) && <dl className="stage-measures" aria-label={`Flight summary for ${focusedSummary.label}`}>
        <div><dt><Icon name="timer" size={16}/>Flight time</dt><dd>{focusedSummary.impactTimeSec.toFixed(2)} <small>s</small></dd></div>
        <div><dt title="Maximum height above ground"><Icon name="height" size={16}/>Peak height</dt><dd>{focusedSummary.maxElevationAboveGroundM.toFixed(2)} <small>m</small></dd></div>
        {measurements.familyId==='comparative_free_fall'?
          <div><dt><Icon name="drop" size={16}/>Impact speed</dt><dd>{focusedSummary.impactSpeedMpS.toFixed(2)} <small>m/s</small></dd></div>:
          <div><dt><Icon name="distance" size={16}/>Range</dt><dd>{focusedSummary.horizontalRangeM.toFixed(2)} <small>m</small></dd></div>}
      </dl>}

      {!inspecting && !originalTrajectory && onGuided && <button className="stage-invitation" onClick={onGuided}>
        <Icon name="compass" size={17}/>
        {ramp?'Find the first angle that makes the block slide':measurements.familyId==='comparative_free_fall'?'Can you make the lighter ball land later?':'Can you land the ball on a 30 m target?'}
        <Icon name="right" size={15}/></button>}

      {/* Prominent Simulation Time Readout, Transport & Scrubber Bar */}
      <div className="transport-bar">
        <div className="transport-buttons">
          <button
            type="button"
            className="btn-primary-transport"
            disabled={totalDuration <= 0}
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
          >
            {isPlaying
              ? 'Pause'
              : clampedTime >= totalDuration && totalDuration > 0
                ? 'Replay'
                : 'Play'}
          </button>
          <button
            type="button"
            className="btn-transport"
            onClick={onRestart}
            title="Reset simulation clock to t = 0 s"
          >
            <Icon name="reset"/><span className="sr-only">Reset</span>
          </button>
          <button
            type="button"
            className="btn-transport tabular"
            disabled={totalDuration <= 0}
            onClick={() => onStepTime(-0.05)}
            title="Step backward 0.05 s"
          >
            <Icon name="back" size={16}/><span className="sr-only">Back 0.05 s</span>
          </button>
          <button
            type="button"
            className="btn-transport tabular"
            disabled={totalDuration <= 0}
            onClick={() => onStepTime(0.05)}
            title="Step forward 0.05 s"
          >
            <Icon name="step" size={16}/><span className="sr-only">Forward 0.05 s</span>
          </button>
        </div>

        <div className="scrubber-group">
          <label htmlFor="timeline-scrubber" className="time-readout-prominent tabular">
            t = <strong>{clampedTime.toFixed(2)} s</strong>
            <span className="muted-slash"> / {(totalDuration || 0).toFixed(2)} s</span>
          </label>
          <input
            id="timeline-scrubber"
            type="range"
            className="timeline-slider" style={{backgroundSize:(totalDuration?100*clampedTime/totalDuration:0)+'% 4px'}}
            min={0}
            max={totalDuration > 0 ? totalDuration : 1}
            step={0.01}
            value={Math.min(clampedTime, totalDuration > 0 ? totalDuration : 1)}
            disabled={totalDuration <= 0}
            onChange={(e) => onScrubTime(Number(e.target.value))}
          />
        </div>

        <select className="lab-rate" value={visualization.playbackRate} aria-label="Playback speed"
          onChange={e=>onPatchVisualization({playbackRate:+e.target.value})}>
          {[...new Set([...PLAYBACK_RATES,visualization.playbackRate])].sort((a,b)=>a-b).map(rate=><option key={rate} value={rate}>{rate}×</option>)}
        </select>
      </div>
    </div>
  );
}
