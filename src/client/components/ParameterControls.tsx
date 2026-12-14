import { bodyName } from '../visualization/bodyNames';
import { Icon, Planet } from './LabIcons';
import { useEffect, useRef, useState } from 'react';
import type {
  DragRegime,
  ExperimentConfig,
  FreeFallBodyConfig,
  ProjectileBodyConfig,
} from '../../shared/index.js';
import { RAMP_CONTROLS } from '../../shared/index.js';
import { COLOR_TOKENS } from '../state/labReducer';
import { GRAVITY_PRESETS } from '../state/presets';
import { OBJECT_COLOR_PALETTE } from '../visualization/vectorScaling';

interface NumericSliderFieldProps {
  readonly id: string;
  readonly label: string;
  readonly symbol: string;
  readonly unit: string;
  readonly value: number;
  readonly sliderMin: number;
  readonly sliderMax: number;
  readonly inputMin: number;
  readonly inputMax: number;
  readonly step: number;
  readonly highlighted?: boolean;
  readonly onPreview: (val: number) => void;
  readonly onCommit: (val: number) => void;
}

function NumericSliderField({
  id,
  label,
  symbol,
  unit,
  value,
  sliderMin,
  sliderMax,
  inputMin,
  inputMax,
  step,
  highlighted = false,
  onPreview,
  onCommit,
}: NumericSliderFieldProps) {
  const [draft, setDraft] = useState<string>(() => String(Number(value.toFixed(3))));
  const [editing, setEditing] = useState(false);
  const [localFlash, setLocalFlash] = useState(false);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!editing) {
      setDraft(String(Number(value.toFixed(3))));
    }
  }, [value, editing]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const triggerFlash = () => {
    setLocalFlash(true);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setLocalFlash(false);
      flashTimerRef.current = null;
    }, 1300);
  };

  const commitDraft = () => {
    setEditing(false);
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) {
      setDraft(String(Number(value.toFixed(3))));
      return;
    }
    const clamped = Math.min(inputMax, Math.max(inputMin, parsed));
    setDraft(String(Number(clamped.toFixed(3))));
    if (Math.abs(clamped - value) > 1e-5) {
      triggerFlash();
    }
    onPreview(clamped);
    onCommit(clamped);
  };

  const isHighlighted = highlighted || localFlash;

  return (
    <div className={`param-control-row ${isHighlighted ? 'param-row-changed' : ''}`}>
      <div className="param-label-row">
        <label htmlFor={`${id}-num`} className="param-label">
          {label}{' '}
          <span className="param-symbol tabular">({symbol})</span>
          {isHighlighted && <span className="delta-dot" title="Recently modified parameter" />}
        </label>
        <div className="param-num-group tabular">
          <input
            id={`${id}-num`}
            type="number"
            className="param-number-input tabular"
            min={inputMin}
            max={inputMax}
            step={step}
            value={draft}
            onFocus={() => setEditing(true)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setEditing(false);
                setDraft(String(Number(value.toFixed(3))));
              }
            }}
          />
          <span className="param-unit">{unit}</span>
        </div>
      </div>

      <input
        id={`${id}-range`}
        type="range"
        className="param-range-slider"
        style={{backgroundSize:Math.min(100, Math.max(0,100*(value-sliderMin)/(sliderMax-sliderMin||1)))+'% 4px'}}
        aria-label={`${label} slider`}
        min={sliderMin}
        max={sliderMax}
        step={step}
        value={Math.min(sliderMax, Math.max(sliderMin, value))}
        onChange={(e) => {
          const next = Number(e.target.value);
          if (Number.isFinite(next)) {
            triggerFlash();
            onPreview(next);
          }
        }}
        onPointerUp={(e) => {
          const next = Number(e.currentTarget.value);
          if (Number.isFinite(next)) {
            onCommit(next);
          }
        }}
        onKeyUp={(e) => {
          if (
            e.key === 'ArrowLeft' ||
            e.key === 'ArrowRight' ||
            e.key === 'ArrowUp' ||
            e.key === 'ArrowDown' ||
            e.key === 'Home' ||
            e.key === 'End'
          ) {
            const next = Number(e.currentTarget.value);
            if (Number.isFinite(next)) {
              triggerFlash();
              onCommit(next);
            }
          }
        }}
      />
    </div>
  );
}

export interface ParameterControlsProps {
  readonly simple?: boolean;
  readonly config: ExperimentConfig;
  readonly selectedObjectId: string;
  readonly experimentRevision: number;
  readonly changedParameterSummary?: readonly string[];
  readonly onSelectObject: (objectId: string) => void;
  /** Immediate 60fps local physics update (zero network calls). */
  readonly onPreviewConfig: (nextConfig: ExperimentConfig) => void;
  /** Schedules/commits parameter change for revision increment & Gemini explanation. */
  readonly onScheduleCommit: (nextConfig: ExperimentConfig, immediate?: boolean) => void;
}

function matchesChangedToken(
  summary: readonly string[] | undefined,
  tokens: readonly string[],
): boolean {
  if (!summary || summary.length === 0) return false;
  return summary.some((line) => tokens.some((tok) => line.includes(tok)));
}

export function ParameterControls({
  simple,
  config,
  selectedObjectId,
  experimentRevision,
  changedParameterSummary,
  onSelectObject,
  onPreviewConfig,
  onScheduleCommit,
}: ParameterControlsProps) {
  const [allControls,setAllControls] = useState(false);
  const [advanced,setAdvanced]=useState(false);
  const easy=simple && !allControls;
  const toggle=simple && <button className="more-controls" onClick={()=>setAllControls(!allControls)}>{easy?'Show all controls':'Fewer controls'}</button>;
  if (config.familyId === 'inclined_plane') {
    function withValue(key: typeof RAMP_CONTROLS[number]['key'], value: number) {
      const params = { ...ramp.params, [key]: value };
      params.kineticFrictionCoeff = Math.min(params.staticFrictionCoeff, params.kineticFrictionCoeff);
      return { ...ramp, params };
    }
    const ramp = config;
    return <section className="panel-card">
      <div className="panel-card-header"><h3 className="panel-heading">Ramp settings</h3></div>
      {RAMP_CONTROLS.map(field => {
        const max = field.key === 'kineticFrictionCoeff' ? ramp.params.staticFrictionCoeff : field.max;
        return <NumericSliderField key={field.key} id={field.key} label={easy ? ({inclineAngleDeg:'Tilt',staticFrictionCoeff:'Grip at rest',kineticFrictionCoeff:'Grip while sliding'})[field.key] : field.label} symbol={field.symbol}
          value={ramp.params[field.key]} unit={field.unit} step={field.step}
          sliderMin={field.min} inputMin={field.min} sliderMax={max} inputMax={max}
          onPreview={v => onPreviewConfig(withValue(field.key, v))}
          onCommit={v => onScheduleCommit(withValue(field.key, v), true)} />;
      })}
      {toggle}<p className="muted-note">The block starts from rest. Static friction sets the tipping point for sliding. Kinetic friction controls acceleration once moving.</p>
    </section>;
  }

  const isProjectile = config.familyId === 'projectile_motion';
  const objects = config.params.objects;
  const activeIndex = Math.max(
    0,
    objects.findIndex((o) => o.id === selectedObjectId),
  );
  const canAddObject = objects.length < 4;
  const minObjects = isProjectile ? 1 : 2;
  const canRemoveObject = objects.length > minObjects;

  const updateGravity = (g: number, commit: boolean, immediate = false) => {
    const next: ExperimentConfig =
      config.familyId === 'projectile_motion'
        ? { ...config, params: { ...config.params, gravityMpS2: g } }
        : { ...config, params: { ...config.params, gravityMpS2: g } };
    onPreviewConfig(next);
    if (commit) onScheduleCommit(next, immediate);
  };

  const updateGroundHeight = (groundY: number, commit: boolean) => {
    if (config.familyId === 'projectile_motion') {
      const nextObjects = config.params.objects.map((o) =>
        o.y0M < groundY ? { ...o, y0M: groundY } : o,
      );
      const next: ExperimentConfig = {
        ...config,
        params: { ...config.params, groundHeightM: groundY, objects: nextObjects },
      };
      onPreviewConfig(next);
      if (commit) onScheduleCommit(next);
    } else {
      const nextObjects = config.params.objects.map((o) =>
        o.y0M < groundY ? { ...o, y0M: groundY } : o,
      );
      const next: ExperimentConfig = {
        ...config,
        params: { ...config.params, groundHeightM: groundY, objects: nextObjects },
      };
      onPreviewConfig(next);
      if (commit) onScheduleCommit(next);
    }
  };

  const updateDragRegime = (dragRegime: DragRegime) => {
    const next: ExperimentConfig =
      config.familyId === 'projectile_motion'
        ? { ...config, params: { ...config.params, dragRegime } }
        : { ...config, params: { ...config.params, dragRegime } };
    onPreviewConfig(next);
    onScheduleCommit(next, false);
  };

  const updateAirDensity = (rho: number, commit: boolean) => {
    const next: ExperimentConfig =
      config.familyId === 'projectile_motion'
        ? { ...config, params: { ...config.params, airDensityKgM3: rho } }
        : { ...config, params: { ...config.params, airDensityKgM3: rho } };
    onPreviewConfig(next);
    if (commit) onScheduleCommit(next);
  };

  const handleAddObject = () => {
    if (!canAddObject) return;
    const idx = objects.length;
    const letter = String.fromCharCode(65 + idx);
    const colorToken = COLOR_TOKENS[idx % COLOR_TOKENS.length] ?? 'secondary';

    if (config.familyId === 'projectile_motion') {
      const template = config.params.objects[activeIndex] ?? config.params.objects[0]!;
      const newId = `projectile-${Date.now().toString(36).slice(-4)}`;
      const added: ProjectileBodyConfig = {
        ...template,
        id: newId,
        label: `Projectile ${letter}`,
        colorToken,
        launchAngleDeg: Math.min(
          85,
          Math.max(-45, template.launchAngleDeg + (idx % 2 === 1 ? 15 : -15)),
        ),
      };
      const next: ExperimentConfig = {
        ...config,
        params: {
          ...config.params,
          objects: [...config.params.objects, added],
        },
      };
      onPreviewConfig(next);
      onSelectObject(newId);
      onScheduleCommit(next);
    } else {
      const template = config.params.objects[activeIndex] ?? config.params.objects[0]!;
      const newId = `body-${Date.now().toString(36).slice(-4)}`;
      const added: FreeFallBodyConfig = {
        ...template,
        id: newId,
        label: `Body ${letter}`,
        colorToken,
        x0M: template.x0M + 3.5,
        massKg: Number(Math.max(0.1, template.massKg * 0.5).toFixed(2)),
      };
      const next: ExperimentConfig = {
        ...config,
        params: {
          ...config.params,
          objects: [...config.params.objects, added],
        },
      };
      onPreviewConfig(next);
      onSelectObject(newId);
      onScheduleCommit(next);
    }
  };

  const handleRemoveSelectedObject = () => {
    if (!canRemoveObject) return;
    if (config.familyId === 'projectile_motion') {
      const remaining = config.params.objects.filter((_, i) => i !== activeIndex);
      const next: ExperimentConfig = {
        ...config,
        params: { ...config.params, objects: remaining },
      };
      onPreviewConfig(next);
      if (remaining[0]) onSelectObject(remaining[0].id);
      onScheduleCommit(next);
    } else {
      const remaining = config.params.objects.filter((_, i) => i !== activeIndex);
      const next: ExperimentConfig = {
        ...config,
        params: { ...config.params, objects: remaining },
      };
      onPreviewConfig(next);
      if (remaining[0]) onSelectObject(remaining[0].id);
      onScheduleCommit(next);
    }
  };

  return (
    <div className={easy?'controls-stack easy':'controls-stack'} data-advanced={simple ? allControls : advanced}>
      {toggle}
      <details className="panel-card parameter-section" open>
        <summary className="panel-card-header">
          <h3 className="panel-heading">Parameters</h3>
          <span className="rev-pill tabular" title="Committed experiment revision">
            rev #{experimentRevision}
          </span>
        </summary>

        <div className="object-tabs">
          {objects.map((obj,i) => {
            const palette = OBJECT_COLOR_PALETTE[obj.colorToken];
            const isSelected = obj.id === objects[activeIndex]?.id;
            return (
              <button
                key={obj.id}
                type="button"
                className={`object-tab-btn ${isSelected ? 'active' : ''}`}
                aria-pressed={isSelected}
                onClick={() => onSelectObject(obj.id)}
              >
                <span className="swatch-dot" style={{ background: palette.fill }} />
                <span>{bodyName(obj,i)}</span>
              </button>
            );
          })}
          {canAddObject && (
            <button
              type="button"
              className="object-add-btn"
              onClick={handleAddObject}
              title="Add another object for side-by-side comparison"
            >
              + Compare
            </button>
          )}
          {canRemoveObject && (
            <button
              type="button"
              className="object-remove-btn"
              onClick={handleRemoveSelectedObject}
              title="Remove selected object"
            >
              ×
            </button>
          )}
        </div>

        {config.familyId === 'projectile_motion' ? (
          (() => {
            const body = config.params.objects[activeIndex] ?? config.params.objects[0]!;
            const mode = body.velocityMode ?? 'polar';

            const patchBody = (patch: Partial<ProjectileBodyConfig>, commit: boolean) => {
              const nextObjects = config.params.objects.map((o, i) =>
                i === activeIndex ? { ...o, ...patch } : o,
              );
              const next: ExperimentConfig = {
                ...config,
                params: { ...config.params, objects: nextObjects },
              };
              onPreviewConfig(next);
              if (commit) onScheduleCommit(next);
            };

            const switchVelocityMode = (nextMode: 'polar' | 'components') => {
              if (nextMode === mode) return;
              if (nextMode === 'components') {
                const rad = (body.launchAngleDeg * Math.PI) / 180;
                const vx0 = Number((body.launchSpeedMpS * Math.cos(rad)).toFixed(2));
                const vy0 = Number((body.launchSpeedMpS * Math.sin(rad)).toFixed(2));
                patchBody({ velocityMode: 'components', vx0MpS: vx0, vy0MpS: vy0 }, true);
              } else {
                const vx = body.vx0MpS ?? 14.14;
                const vy = body.vy0MpS ?? 14.14;
                const speed = Number(Math.min(250, Math.hypot(vx, vy)).toFixed(2));
                const angle = Number(
                  Math.min(
                    90,
                    Math.max(-90, (Math.atan2(vy, Math.max(1e-6, vx)) * 180) / Math.PI),
                  ).toFixed(1),
                );
                patchBody({ velocityMode: 'polar', launchSpeedMpS: speed, launchAngleDeg: angle }, true);
              }
            };

            return (
              <div className="param-fields-group">
                <div className="mode-Segmented tabular" role="group" aria-label="Velocity Input Mode">
                  <button
                    type="button"
                    className={`seg-btn ${mode === 'polar' ? 'active' : ''}`}
                    onClick={() => switchVelocityMode('polar')}
                  >
                    Polar (v₀, θ)
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${mode === 'components' ? 'active' : ''}`}
                    onClick={() => switchVelocityMode('components')}
                  >
                    Components
                  </button>
                </div>

                {mode === 'polar' ? (
                  <>
                    <NumericSliderField
                      id="proj-speed"
                      label={easy?'How fast?':'Launch speed'}
                      symbol="v₀"
                      unit="m/s"
                      value={body.launchSpeedMpS}
                      sliderMin={0}
                      sliderMax={80}
                      inputMin={0}
                      inputMax={250}
                      step={0.5}
                      highlighted={matchesChangedToken(changedParameterSummary, ['v0:'])}
                      onPreview={(v) => patchBody({ launchSpeedMpS: v }, false)}
                      onCommit={(v) => patchBody({ launchSpeedMpS: v }, true)}
                    />
                    <NumericSliderField
                      id="proj-angle"
                      label={easy?'Aim upward':'Launch angle'}
                      symbol="θ"
                      unit="deg"
                      value={body.launchAngleDeg}
                      sliderMin={-45}
                      sliderMax={90}
                      inputMin={-90}
                      inputMax={90}
                      step={1}
                      highlighted={matchesChangedToken(changedParameterSummary, ['angle:'])}
                      onPreview={(v) => patchBody({ launchAngleDeg: v }, false)}
                      onCommit={(v) => patchBody({ launchAngleDeg: v }, true)}
                    />
                  </>
                ) : (
                  <>
                    <NumericSliderField
                      id="proj-vx0"
                      label="Horiz. Velocity"
                      symbol="v_x0"
                      unit="m/s"
                      value={body.vx0MpS ?? 14.14}
                      sliderMin={-50}
                      sliderMax={80}
                      inputMin={-250}
                      inputMax={250}
                      step={0.5}
                      highlighted={matchesChangedToken(changedParameterSummary, ['vx0:'])}
                      onPreview={(v) => patchBody({ vx0MpS: v }, false)}
                      onCommit={(v) => patchBody({ vx0MpS: v }, true)}
                    />
                    <NumericSliderField
                      id="proj-vy0"
                      label="Vert. Velocity"
                      symbol="v_y0"
                      unit="m/s"
                      value={body.vy0MpS ?? 14.14}
                      sliderMin={-50}
                      sliderMax={80}
                      inputMin={-250}
                      inputMax={250}
                      step={0.5}
                      highlighted={matchesChangedToken(changedParameterSummary, ['vy0:'])}
                      onPreview={(v) => patchBody({ vy0MpS: v }, false)}
                      onCommit={(v) => patchBody({ vy0MpS: v }, true)}
                    />
                  </>
                )}

                <NumericSliderField
                  id="proj-y0"
                  label={easy?'Start height':'Initial height'}
                  symbol="y₀"
                  unit="m"
                  value={body.y0M}
                  sliderMin={Math.max(-50, config.params.groundHeightM)}
                  sliderMax={Math.max(config.params.groundHeightM + 80, 60)}
                  inputMin={config.params.groundHeightM}
                  inputMax={1000}
                  step={0.5}
                  highlighted={matchesChangedToken(changedParameterSummary, ['y0:'])}
                  onPreview={(v) =>
                    patchBody({ y0M: Math.max(config.params.groundHeightM, v) }, false)
                  }
                  onCommit={(v) =>
                    patchBody({ y0M: Math.max(config.params.groundHeightM, v) }, true)
                  }
                />

                <NumericSliderField
                  id="proj-mass"
                  label="Mass"
                  symbol="m"
                  unit="kg"
                  value={body.massKg}
                  sliderMin={0.1}
                  sliderMax={50}
                  inputMin={0.01}
                  inputMax={5000}
                  step={0.1}
                  highlighted={matchesChangedToken(changedParameterSummary, ['mass:'])}
                  onPreview={(v) => patchBody({ massKg: v }, false)}
                  onCommit={(v) => patchBody({ massKg: v }, true)}
                />

                <NumericSliderField
                  id="proj-x0"
                  label="Horiz. Origin"
                  symbol="x₀"
                  unit="m"
                  value={body.x0M}
                  sliderMin={-25}
                  sliderMax={50}
                  inputMin={-500}
                  inputMax={500}
                  step={0.5}
                  highlighted={matchesChangedToken(changedParameterSummary, ['x0:'])}
                  onPreview={(v) => patchBody({ x0M: v }, false)}
                  onCommit={(v) => patchBody({ x0M: v }, true)}
                />

                {config.params.dragRegime === 'quadratic_air_drag' && (
                  <>
                    <NumericSliderField
                      id="proj-radius"
                      label="Sphere Radius"
                      symbol="r"
                      unit="m"
                      value={body.radiusM ?? 0.1}
                      sliderMin={0.01}
                      sliderMax={0.6}
                      inputMin={0.005}
                      inputMax={5}
                      step={0.01}
                      highlighted={matchesChangedToken(changedParameterSummary, ['radius:'])}
                      onPreview={(v) => patchBody({ radiusM: v }, false)}
                      onCommit={(v) => patchBody({ radiusM: v }, true)}
                    />
                    <NumericSliderField
                      id="proj-cd"
                      label="Drag Coeff"
                      symbol="C_d"
                      unit="—"
                      value={body.dragCoeff ?? 0.47}
                      sliderMin={0.05}
                      sliderMax={1.5}
                      inputMin={0.05}
                      inputMax={2.5}
                      step={0.01}
                      highlighted={matchesChangedToken(changedParameterSummary, ['Cd:'])}
                      onPreview={(v) => patchBody({ dragCoeff: v }, false)}
                      onCommit={(v) => patchBody({ dragCoeff: v }, true)}
                    />
                  </>
                )}
              </div>
            );
          })()
        ) : (
          (() => {
            const body = config.params.objects[activeIndex] ?? config.params.objects[0]!;
            const patchBody = (patch: Partial<FreeFallBodyConfig>, commit: boolean) => {
              const nextObjects = config.params.objects.map((o, i) =>
                i === activeIndex ? { ...o, ...patch } : o,
              );
              const next: ExperimentConfig = {
                ...config,
                params: { ...config.params, objects: nextObjects },
              };
              onPreviewConfig(next);
              if (commit) onScheduleCommit(next);
            };

            return (
              <div className="param-fields-group">
                <NumericSliderField
                  id="ff-mass"
                  label={easy?'Mass':'Body Mass'}
                  symbol="m"
                  unit="kg"
                  value={body.massKg}
                  sliderMin={0.05}
                  sliderMax={50}
                  inputMin={0.005}
                  inputMax={5000}
                  step={0.05}
                  highlighted={matchesChangedToken(changedParameterSummary, ['mass:'])}
                  onPreview={(v) => patchBody({ massKg: v }, false)}
                  onCommit={(v) => patchBody({ massKg: v }, true)}
                />
                <NumericSliderField
                  id="ff-y0"
                  label={easy?'Start height':'Drop Height'}
                  symbol="y₀"
                  unit="m"
                  value={body.y0M}
                  sliderMin={Math.max(config.params.groundHeightM + 1, 1)}
                  sliderMax={Math.max(config.params.groundHeightM + 120, 120)}
                  inputMin={config.params.groundHeightM}
                  inputMax={1000}
                  step={0.5}
                  highlighted={matchesChangedToken(changedParameterSummary, ['y0:'])}
                  onPreview={(v) =>
                    patchBody({ y0M: Math.max(config.params.groundHeightM, v) }, false)
                  }
                  onCommit={(v) =>
                    patchBody({ y0M: Math.max(config.params.groundHeightM, v) }, true)
                  }
                />
                <NumericSliderField
                  id="ff-vy0"
                  label="Initial v_y"
                  symbol="v_y0"
                  unit="m/s"
                  value={body.vy0MpS}
                  sliderMin={-30}
                  sliderMax={30}
                  inputMin={-250}
                  inputMax={250}
                  step={0.5}
                  highlighted={matchesChangedToken(changedParameterSummary, ['vy0:'])}
                  onPreview={(v) => patchBody({ vy0MpS: v }, false)}
                  onCommit={(v) => patchBody({ vy0MpS: v }, true)}
                />
                <NumericSliderField
                  id="ff-radius"
                  label="Radius"
                  symbol="r"
                  unit="m"
                  value={body.radiusM}
                  sliderMin={0.02}
                  sliderMax={0.6}
                  inputMin={0.005}
                  inputMax={5}
                  step={0.01}
                  highlighted={matchesChangedToken(changedParameterSummary, ['radius:'])}
                  onPreview={(v) => patchBody({ radiusM: v }, false)}
                  onCommit={(v) => patchBody({ radiusM: v }, true)}
                />
                <NumericSliderField
                  id="ff-cd"
                  label="Drag Coeff"
                  symbol="C_d"
                  unit="—"
                  value={body.dragCoeff}
                  sliderMin={0.05}
                  sliderMax={1.5}
                  inputMin={0.05}
                  inputMax={2.5}
                  step={0.01}
                  highlighted={matchesChangedToken(changedParameterSummary, ['Cd:'])}
                  onPreview={(v) => patchBody({ dragCoeff: v }, false)}
                  onCommit={(v) => patchBody({ dragCoeff: v }, true)}
                />
              </div>
            );
          })()
        )}
      </details>

      <details className="panel-card parameter-section" open>
        <summary className="panel-card-header"><h3 className="panel-heading">Environment</h3></summary>

        <div className="gravity-presets tabular" role="group" aria-label="Celestial Gravity Presets">
          {GRAVITY_PRESETS.map((gp) => {
            const active = Math.abs(config.params.gravityMpS2 - gp.valueMpS2) < 0.02;
            return (
              <button
                key={gp.id}
                type="button"
                className={`preset-mini-btn ${active ? 'active' : ''}`}
                title={gp.label+' · '+gp.valueMpS2+' m/s²'} aria-pressed={active}
                onClick={() => updateGravity(gp.valueMpS2, true)}
              >
                <Planet name={gp.id}/><span>{gp.label}</span>
              </button>
            );
          })}
        </div>

        <div className="param-fields-group">
          <NumericSliderField
            id="env-gravity"
            label="Gravity"
            symbol="g"
            unit="m/s²"
            value={config.params.gravityMpS2}
            sliderMin={0.5}
            sliderMax={30}
            inputMin={0.1}
            inputMax={100}
            step={0.05}
            highlighted={matchesChangedToken(changedParameterSummary, ['g:'])}
            onPreview={(v) => updateGravity(v, false)}
            onCommit={(v) => updateGravity(v, true)}
          />

          <NumericSliderField
            id="env-ground"
            label="Ground"
            symbol="y_g"
            unit="m"
            value={config.params.groundHeightM}
            sliderMin={-10}
            sliderMax={30}
            inputMin={-50}
            inputMax={500}
            step={0.5}
            highlighted={matchesChangedToken(changedParameterSummary, ['y_ground:'])}
            onPreview={(v) => updateGroundHeight(v, false)}
            onCommit={(v) => updateGroundHeight(v, true)}
          />

          <div className="drag-regime-box">
            <span className="param-label">Medium</span>
            <div className="mode-Segmented tabular" role="group" aria-label="Aerodynamic Drag Regime">
              <button
                type="button"
                className={`seg-btn ${config.params.dragRegime === 'vacuum' ? 'active' : ''}`}
                onClick={() => updateDragRegime('vacuum')}
              >
                Vacuum
              </button>
              <button
                type="button"
                className={`seg-btn ${
                  config.params.dragRegime === 'quadratic_air_drag' ? 'active' : ''
                }`}
                onClick={() => updateDragRegime('quadratic_air_drag')}
              >
                Air Drag
              </button>
            </div>
          </div>

          {config.params.dragRegime === 'quadratic_air_drag' && (
            <NumericSliderField
              id="env-rho"
              label="Air Density"
              symbol="ρ"
              unit="kg/m³"
              value={config.params.airDensityKgM3}
              sliderMin={0.1}
              sliderMax={5}
              inputMin={0}
              inputMax={20}
              step={0.025}
              highlighted={matchesChangedToken(changedParameterSummary, ['airDensity:'])}
              onPreview={(v) => updateAirDensity(v, false)}
              onCommit={(v) => updateAirDensity(v, true)}
            />
          )}
        </div>
      </details>
      {!simple&&<button type="button" aria-expanded={advanced} className="extra-settings" onClick={()=>setAdvanced(!advanced)}>
        <Icon name="presets" size={15}/>Advanced settings <Icon name="down" size={15}/>
      </button>}
    </div>
  );
}
