import { bodyName } from '../visualization/bodyNames';
import {
  DEFAULT_FREE_FALL_CONFIG,
  DEFAULT_RAMP_CONFIG,
  RAMP_CONTROLS,
  DEFAULT_PROJECTILE_CONFIG,
  DEFAULT_VISUALIZATION_PREFERENCES,
  ExperimentConfigSchema,
  evaluateExperimentAtTime,
  type ConversationTurn,
  type ExperimentConfig,
  type ExperimentFamilyId,
  type ExperimentRevision,
  type FreeFallBodyConfig,
  type ObjectColorToken,
  type ProjectileBodyConfig,
  type RequestId,
  type TutorResponse,
  type TutorTriggerKind,
  type ValidatedGeminiAction,
  type VisualizationPreferences,
} from '../../shared/index.js';

export const MAX_CONVERSATION_HISTORY = 10;

export const COLOR_TOKENS: readonly ObjectColorToken[] = [
  'primary',
  'secondary',
  'tertiary',
  'quaternary',
];

export interface TutorFeedEntry {
  readonly source?: string;
  readonly id: string;
  readonly role: 'user' | 'tutor';
  readonly modality: 'text' | 'voice';
  readonly trigger?: TutorTriggerKind;
  readonly text: string;
  readonly recognizedTranscript?: string;
  readonly keyInsight?: string;
  readonly suggestedPrompts?: readonly string[];
  readonly action?: ValidatedGeminiAction;
  readonly simulationCoverage?: 'simulated' | 'conceptual_only';
  readonly baseRevision: ExperimentRevision;
  readonly timestampIso: string;
  readonly speechAudio?: {
    readonly audioBase64: string;
    readonly mimeType: string;
  };
  readonly tokenUsage?: TutorResponse['tokenUsage'];
}

export interface TutorErrorState {
  readonly code: string;
  readonly message: string;
  readonly requestId?: string;
}

export interface LabState {
  /** Live configuration driving 60fps local deterministic physics. */
  readonly activeConfig: ExperimentConfig;
  /** Fixed reference for the live comparison within this experiment family. */
  readonly originalConfig: ExperimentConfig;
  /** Latest committed configuration synchronized with experimentRevision. */
  readonly committedConfig: ExperimentConfig;
  /** Prior committed configuration used for before/after comparison & tutor diffing. */
  readonly previousCommittedConfig?: ExperimentConfig;
  /** Human-readable parameter changes from previousCommittedConfig -> committedConfig. */
  readonly changedParameterSummary?: readonly string[];
  /** Monotonic committed revision counter. */
  readonly experimentRevision: ExperimentRevision;
  /** Currently focused object ID in parameter & telemetry panels. */
  readonly selectedObjectId: string;
  /** Current playhead time in seconds [0, totalDurationSec]. */
  readonly simulationTimeSec: number;
  /** Whether animation loop is actively advancing time. */
  readonly isPlaying: boolean;
  /** Visualization toggles, playback rate, and active plot selection. */
  readonly visualization: VisualizationPreferences;
  /** Active tutor request correlation ID (if in-flight). */
  readonly activeRequestId: RequestId | null;
  /** Whether a tutor inference request is in progress. */
  readonly tutorLoading: boolean;
  /** Transparent tutor/API error state (never blocks local physics). */
  readonly tutorError: TutorErrorState | null;
  /** Chronological conversation feed for the Tutor Dock UI. */
  readonly feed: readonly TutorFeedEntry[];
  /** Bounded conversation history (max 10 turns) sent with tutor requests. */
  readonly history: readonly ConversationTurn[];
}

export type LabAction =
  | { type: 'LOAD_RUN'; config: ExperimentConfig; original?: ExperimentConfig; play: boolean }
  | { readonly type: 'SET_ORIGINAL' }
  | {
      readonly type: 'PREVIEW_CONFIG';
      readonly config: ExperimentConfig;
      readonly resetPlayback?: boolean;
    }
  | {
      readonly type: 'COMMIT_CONFIG';
      readonly config?: ExperimentConfig;
      readonly resetPlayback?: boolean;
    }
  | {
      readonly type: 'SWITCH_FAMILY';
      readonly familyId: ExperimentFamilyId;
    }
  | {
      readonly type: 'SELECT_OBJECT';
      readonly objectId: string;
    }
  | {
      readonly type: 'SET_SIMULATION_TIME';
      readonly timeSec: number;
      readonly stopPlaying?: boolean;
    }
  | {
      readonly type: 'STEP_TIME';
      readonly deltaSec: number;
      readonly maxDurationSec: number;
    }
  | {
      readonly type: 'SET_PLAYING';
      readonly isPlaying: boolean;
    }
  | {
      readonly type: 'RESTART_PLAYBACK';
      readonly autoPlay?: boolean;
    }
  | {
      readonly type: 'PATCH_VISUALIZATION';
      readonly patch: Partial<VisualizationPreferences>;
    }
  | {
      readonly type: 'TUTOR_REQUEST_STARTED';
      readonly requestId: RequestId;
      readonly userEntry?: {
        readonly text: string;
        readonly modality: 'text' | 'voice';
        readonly trigger: TutorTriggerKind;
        readonly timestampIso: string;
      };
    }
  | {
      readonly type: 'TUTOR_RESPONSE_RECEIVED';
      readonly source?: string;
      readonly response: TutorResponse;
      readonly modality: 'text' | 'voice';
      readonly trigger: TutorTriggerKind;
      readonly timestampIso: string;
    }
  | {
      readonly type: 'TUTOR_REQUEST_FAILED';
      readonly requestId: RequestId;
      readonly error: TutorErrorState;
    }
  | {
      readonly type: 'TUTOR_REQUEST_ABORTED';
      readonly requestId: RequestId;
    }
  | {
      readonly type: 'CLEAR_TUTOR_ERROR';
    }
  | {
      readonly type: 'CACHE_ENTRY_SPEECH';
      readonly entryId: string;
      readonly speechAudio: {
        readonly audioBase64: string;
        readonly mimeType: string;
      };
    };

export function createRequestId(prefix = 'req'): RequestId {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function clampFinite(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function roundClean(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Sanitizes an ExperimentConfig so all numeric fields stay finite, within schema bounds,
 * and every object's initial height y0M is >= groundHeightM.
 */
export function sanitizeExperimentConfig(config: ExperimentConfig): ExperimentConfig {
  if (config.familyId === 'projectile_motion') {
    const groundHeightM = clampFinite(config.params.groundHeightM, -50, 500, 0);
    const gravityMpS2 = clampFinite(config.params.gravityMpS2, 0.1, 100, 9.81);
    const airDensityKgM3 = clampFinite(config.params.airDensityKgM3, 0, 20, 1.225);

    const sanitizedObjects: ProjectileBodyConfig[] = config.params.objects
      .slice(0, 4)
      .map((obj, index) => {
        const safeY0 = Math.max(groundHeightM, clampFinite(obj.y0M, -50, 1000, groundHeightM));
        let vx0 =
          obj.vx0MpS !== undefined
            ? clampFinite(obj.vx0MpS, -250, 250, 0)
            : obj.velocityMode === 'components'
              ? 14.14
              : undefined;
        let vy0 =
          obj.vy0MpS !== undefined
            ? clampFinite(obj.vy0MpS, -250, 250, 0)
            : obj.velocityMode === 'components'
              ? 14.14
              : undefined;
        if (vx0 !== undefined && vy0 !== undefined) {
          const speed = Math.hypot(vx0, vy0);
          if (speed > 250) {
            const scale = 249.99 / speed;
            vx0 = Number((vx0 * scale).toFixed(3));
            vy0 = Number((vy0 * scale).toFixed(3));
          }
        }
        const base: ProjectileBodyConfig = {
          id: obj.id.trim().slice(0, 40) || `projectile-${index + 1}`,
          label: obj.label.trim().slice(0, 60) || `Projectile ${String.fromCharCode(65 + index)}`,
          colorToken: COLOR_TOKENS[index % COLOR_TOKENS.length] ?? obj.colorToken,
          massKg: clampFinite(obj.massKg, 0.001, 5000, 2),
          x0M: clampFinite(obj.x0M, -500, 500, 0),
          y0M: safeY0,
          launchSpeedMpS: clampFinite(obj.launchSpeedMpS, 0, 250, 20),
          launchAngleDeg: clampFinite(obj.launchAngleDeg, -90, 90, 45),
          ...(obj.velocityMode ? { velocityMode: obj.velocityMode } : {}),
          ...(vx0 !== undefined ? { vx0MpS: vx0 } : {}),
          ...(vy0 !== undefined ? { vy0MpS: vy0 } : {}),
          ...(obj.radiusM !== undefined
            ? { radiusM: clampFinite(obj.radiusM, 0.005, 5, 0.1) }
            : {}),
          ...(obj.dragCoeff !== undefined
            ? { dragCoeff: clampFinite(obj.dragCoeff, 0.05, 2.5, 0.47) }
            : {}),
        };
        return base;
      });

    const candidate: ExperimentConfig = {
      familyId: 'projectile_motion',
      title: config.title.trim().slice(0, 120) || 'Projectile Motion',
      params: {
        gravityMpS2,
        groundHeightM,
        dragRegime: config.params.dragRegime,
        airDensityKgM3,
        objects:
          sanitizedObjects.length > 0
            ? sanitizedObjects
            : DEFAULT_PROJECTILE_CONFIG.params.objects,
      },
    };
    const parsed = ExperimentConfigSchema.safeParse(candidate);
    return parsed.success ? parsed.data : DEFAULT_PROJECTILE_CONFIG;
  }

  if (config.familyId === 'comparative_free_fall') {
    const groundHeightM = clampFinite(config.params.groundHeightM, -50, 500, 0);
    const gravityMpS2 = clampFinite(config.params.gravityMpS2, 0.1, 100, 9.81);
    const airDensityKgM3 = clampFinite(config.params.airDensityKgM3, 0, 20, 1.225);

    const sanitizedObjects: FreeFallBodyConfig[] = config.params.objects
      .slice(0, 4)
      .map((obj, index) => {
        const safeY0 = Math.max(groundHeightM, clampFinite(obj.y0M, -50, 1000, groundHeightM + 25));
        let vx0 = obj.vx0MpS !== undefined ? clampFinite(obj.vx0MpS, -250, 250, 0) : undefined;
        let vy0 = clampFinite(obj.vy0MpS, -250, 250, 0);
        const speed = Math.hypot(vx0 ?? 0, vy0);
        if (speed > 250) {
          const scale = 249.99 / speed;
          if (vx0 !== undefined) vx0 = Number((vx0 * scale).toFixed(3));
          vy0 = Number((vy0 * scale).toFixed(3));
        }
        const base: FreeFallBodyConfig = {
          id: obj.id.trim().slice(0, 40) || `body-${index + 1}`,
          label: obj.label.trim().slice(0, 60) || `Body ${String.fromCharCode(65 + index)}`,
          colorToken: COLOR_TOKENS[index % COLOR_TOKENS.length] ?? obj.colorToken,
          massKg: clampFinite(obj.massKg, 0.001, 5000, 1),
          x0M: clampFinite(obj.x0M, -500, 500, index * 4 - 2),
          y0M: safeY0,
          ...(vx0 !== undefined ? { vx0MpS: vx0 } : {}),
          vy0MpS: vy0,
          radiusM: clampFinite(obj.radiusM, 0.005, 5, 0.12),
          dragCoeff: clampFinite(obj.dragCoeff, 0.05, 2.5, 0.47),
        };
        return base;
      });

    const candidate: ExperimentConfig = {
      familyId: 'comparative_free_fall',
      title: config.title.trim().slice(0, 120) || 'Comparative Free Fall',
      params: {
        gravityMpS2,
        groundHeightM,
        dragRegime: config.params.dragRegime,
        airDensityKgM3,
        objects:
          sanitizedObjects.length >= 2
            ? sanitizedObjects
            : DEFAULT_FREE_FALL_CONFIG.params.objects,
      },
    };
    const parsed = ExperimentConfigSchema.safeParse(candidate);
    return parsed.success ? parsed.data : DEFAULT_FREE_FALL_CONFIG;
  }

  const parsed = ExperimentConfigSchema.safeParse(config);
  return parsed.success ? parsed.data : DEFAULT_PROJECTILE_CONFIG;
}

function differs(a: number | undefined, b: number | undefined, eps = 1e-4): boolean {
  if (a === undefined && b === undefined) return false;
  if (a === undefined || b === undefined) return true;
  return Math.abs(a - b) > eps;
}

/**
 * Computes concise, schema-safe parameter change summaries (<= 16 entries, each <= 120 chars)
 * between two ExperimentConfig snapshots. Empty array means no meaningful physical change.
 */
export function computeChangedParameterSummary(
  prev: ExperimentConfig,
  next: ExperimentConfig,
): readonly string[] {
  const changes: string[] = [];
  const push = (entry: string) => {
    if (changes.length < 16) {
      changes.push(entry.slice(0, 120));
    }
  };

  if (prev.familyId !== next.familyId) {
    push(`experiment family: ${prev.familyId} -> ${next.familyId}`);
    return changes;
  }

  if (prev.title !== next.title) {
    push(`scenario: "${prev.title}" -> "${next.title}"`);
  }

  if (differs(prev.params.gravityMpS2, next.params.gravityMpS2)) {
    push(
      `g: ${roundClean(prev.params.gravityMpS2, 2)} -> ${roundClean(next.params.gravityMpS2, 2)} m/s^2`,
    );
  }
  if (differs(prev.params.groundHeightM, next.params.groundHeightM)) {
    push(
      `y_ground: ${roundClean(prev.params.groundHeightM, 2)} -> ${roundClean(next.params.groundHeightM, 2)} m`,
    );
  }

  if (prev.familyId === 'inclined_plane' && next.familyId === 'inclined_plane') {
    const fields = [...RAMP_CONTROLS, { key: 'rampLengthM', label: 'Ramp length', unit: 'm' },
      { key: 'massKg', label: 'Block mass', unit: 'kg' }] as const;
    for (const { key, label, unit } of fields) {
      if (differs(prev.params[key], next.params[key])) {
        push(`${label}: ${prev.params[key]} -> ${next.params[key]} ${unit}`.trim());
      }
    }
  }
  if (prev.familyId === 'projectile_motion' && next.familyId === 'projectile_motion') {
    if (prev.params.dragRegime !== next.params.dragRegime) {
      push(`dragRegime: ${prev.params.dragRegime} -> ${next.params.dragRegime}`);
    }
    if (differs(prev.params.airDensityKgM3, next.params.airDensityKgM3)) {
      push(
        `airDensity: ${roundClean(prev.params.airDensityKgM3, 3)} -> ${roundClean(next.params.airDensityKgM3, 3)} kg/m^3`,
      );
    }
    if (prev.params.objects.length !== next.params.objects.length) {
      push(`projectile count: ${prev.params.objects.length} -> ${next.params.objects.length}`);
    }
    const count = Math.min(prev.params.objects.length, next.params.objects.length);
    for (let i = 0; i < count; i += 1) {
      const a = prev.params.objects[i];
      const b = next.params.objects[i];
      if (!a || !b) continue;
      const prefix = next.params.objects.length > 1 ? `${bodyName(b,i)} ` : '';
      if (differs(a.launchSpeedMpS, b.launchSpeedMpS)) {
        push(`${prefix}v0: ${roundClean(a.launchSpeedMpS, 2)} -> ${roundClean(b.launchSpeedMpS, 2)} m/s`);
      }
      if (differs(a.launchAngleDeg, b.launchAngleDeg)) {
        push(`${prefix}angle: ${roundClean(a.launchAngleDeg, 1)} -> ${roundClean(b.launchAngleDeg, 1)} deg`);
      }
      if (a.velocityMode !== b.velocityMode) {
        push(`${prefix}velocityMode: ${a.velocityMode ?? 'polar'} -> ${b.velocityMode ?? 'polar'}`);
      }
      if (differs(a.vx0MpS, b.vx0MpS)) {
        push(`${prefix}vx0: ${roundClean(a.vx0MpS ?? 0, 2)} -> ${roundClean(b.vx0MpS ?? 0, 2)} m/s`);
      }
      if (differs(a.vy0MpS, b.vy0MpS)) {
        push(`${prefix}vy0: ${roundClean(a.vy0MpS ?? 0, 2)} -> ${roundClean(b.vy0MpS ?? 0, 2)} m/s`);
      }
      if (differs(a.massKg, b.massKg)) {
        push(`${prefix}mass: ${roundClean(a.massKg, 2)} -> ${roundClean(b.massKg, 2)} kg`);
      }
      if (differs(a.x0M, b.x0M)) {
        push(`${prefix}x0: ${roundClean(a.x0M, 2)} -> ${roundClean(b.x0M, 2)} m`);
      }
      if (differs(a.y0M, b.y0M)) {
        push(`${prefix}y0: ${roundClean(a.y0M, 2)} -> ${roundClean(b.y0M, 2)} m`);
      }
      if (differs(a.radiusM, b.radiusM)) {
        push(`${prefix}radius: ${roundClean(a.radiusM ?? 0.1, 3)} -> ${roundClean(b.radiusM ?? 0.1, 3)} m`);
      }
      if (differs(a.dragCoeff, b.dragCoeff)) {
        push(`${prefix}Cd: ${roundClean(a.dragCoeff ?? 0.47, 2)} -> ${roundClean(b.dragCoeff ?? 0.47, 2)}`);
      }
    }
  } else if (
    prev.familyId === 'comparative_free_fall' &&
    next.familyId === 'comparative_free_fall'
  ) {
    if (prev.params.dragRegime !== next.params.dragRegime) {
      push(`dragRegime: ${prev.params.dragRegime} -> ${next.params.dragRegime}`);
    }
    if (differs(prev.params.airDensityKgM3, next.params.airDensityKgM3)) {
      push(
        `airDensity: ${roundClean(prev.params.airDensityKgM3, 3)} -> ${roundClean(next.params.airDensityKgM3, 3)} kg/m^3`,
      );
    }
    if (prev.params.objects.length !== next.params.objects.length) {
      push(`body count: ${prev.params.objects.length} -> ${next.params.objects.length}`);
    }
    const count = Math.min(prev.params.objects.length, next.params.objects.length);
    for (let i = 0; i < count; i += 1) {
      const a = prev.params.objects[i];
      const b = next.params.objects[i];
      if (!a || !b) continue;
      const prefix = `${bodyName(b,i)} `;
      if (differs(a.massKg, b.massKg)) {
        push(`${prefix}mass: ${roundClean(a.massKg, 2)} -> ${roundClean(b.massKg, 2)} kg`);
      }
      if (differs(a.y0M, b.y0M)) {
        push(`${prefix}y0: ${roundClean(a.y0M, 2)} -> ${roundClean(b.y0M, 2)} m`);
      }
      if (differs(a.x0M, b.x0M)) {
        push(`${prefix}x0: ${roundClean(a.x0M, 2)} -> ${roundClean(b.x0M, 2)} m`);
      }
      if (differs(a.vy0MpS, b.vy0MpS)) {
        push(`${prefix}vy0: ${roundClean(a.vy0MpS, 2)} -> ${roundClean(b.vy0MpS, 2)} m/s`);
      }
      if (differs(a.radiusM, b.radiusM)) {
        push(`${prefix}radius: ${roundClean(a.radiusM, 3)} -> ${roundClean(b.radiusM, 3)} m`);
      }
      if (differs(a.dragCoeff, b.dragCoeff)) {
        push(`${prefix}Cd: ${roundClean(a.dragCoeff, 2)} -> ${roundClean(b.dragCoeff, 2)}`);
      }
    }
  }

  return changes;
}

/**
 * Stale-Response Guard:
 * Rejects any arriving TutorResponse whose baseRevision is older than the client's
 * current committed experimentRevision, or whose requestId was superseded.
 */
export function shouldAcceptTutorResponse(
  response: Pick<TutorResponse, 'requestId' | 'baseRevision'>,
  currentRevision: ExperimentRevision,
  activeRequestId: RequestId | null,
): boolean {
  if (response.baseRevision < currentRevision) {
    return false;
  }
  if (activeRequestId !== null && response.requestId !== activeRequestId) {
    return false;
  }
  return true;
}

function getFirstObjectId(config: ExperimentConfig): string {
  if (config.familyId === 'projectile_motion') {
    return config.params.objects[0]?.id ?? 'projectile-a';
  }
  if (config.familyId === 'comparative_free_fall') {
    return config.params.objects[0]?.id ?? 'body-a';
  }
  return 'ramp-block';
}

function ensureValidSelectedObjectId(config: ExperimentConfig, candidateId: string): string {
  if (config.familyId === 'projectile_motion') {
    const exists = config.params.objects.some((o) => o.id === candidateId);
    return exists ? candidateId : getFirstObjectId(config);
  }
  if (config.familyId === 'comparative_free_fall') {
    const exists = config.params.objects.some((o) => o.id === candidateId);
    return exists ? candidateId : getFirstObjectId(config);
  }
  return getFirstObjectId(config);
}

function appendBoundedHistory(
  history: readonly ConversationTurn[],
  newTurns: readonly ConversationTurn[],
): readonly ConversationTurn[] {
  const validTurns = newTurns
    .map((t) => ({
      ...t,
      text: t.text.trim().slice(0, 1950),
    }))
    .filter((t) => t.text.length > 0);
  const combined = [...history, ...validTurns];
  return combined.slice(-MAX_CONVERSATION_HISTORY);
}

export function createInitialLabState(
  initialConfig: ExperimentConfig = DEFAULT_PROJECTILE_CONFIG,
): LabState {
  const safeConfig = sanitizeExperimentConfig(initialConfig);
  return {
    activeConfig: safeConfig,
    originalConfig: safeConfig,
    committedConfig: safeConfig,
    experimentRevision: 1,
    selectedObjectId: getFirstObjectId(safeConfig),
    simulationTimeSec: 0,
    isPlaying: false,
    visualization: {
      ...DEFAULT_VISUALIZATION_PREFERENCES,
      showVelocityVectors: false,
      showForceVectors: false,
      showAccelerationVectors: false,
    },
    activeRequestId: null,
    tutorLoading: false,
    tutorError: null,
    feed: [],
    history: [],
  };
}

export function labReducer(state: LabState, action: LabAction): LabState {
  switch (action.type) {
    case 'LOAD_RUN': {
      const loaded = createInitialLabState(action.config);
      return {
        ...loaded, visualization: state.visualization, feed: state.feed, history: state.history,
        experimentRevision: state.experimentRevision + 1,
        originalConfig: action.original?.familyId === action.config.familyId ? sanitizeExperimentConfig(action.original) : loaded.activeConfig,
        isPlaying: action.play && evaluateExperimentAtTime(loaded.activeConfig,0).totalDurationSec > 0,
      };
    }
    case 'SET_ORIGINAL': {
      const duration = evaluateExperimentAtTime(state.activeConfig, 0).totalDurationSec;
      return {
        ...state,
        originalConfig: state.activeConfig,
        simulationTimeSec: Math.min(duration, state.simulationTimeSec),
        isPlaying: state.isPlaying && state.simulationTimeSec < duration,
      };
    }

    case 'PREVIEW_CONFIG': {
      const safeConfig = sanitizeExperimentConfig(action.config);
      const selectedObjectId = ensureValidSelectedObjectId(safeConfig, state.selectedObjectId);
      const measurements = evaluateExperimentAtTime(safeConfig, state.simulationTimeSec);
      const maxTime = Math.max(0, measurements.totalDurationSec);
      const nextTime = action.resetPlayback
        ? 0
        : maxTime > 0
          ? Math.min(state.simulationTimeSec, maxTime)
          : 0;
      return {
        ...state,
        activeConfig: safeConfig,
        selectedObjectId,
        simulationTimeSec: nextTime,
        isPlaying: action.resetPlayback ? false : state.isPlaying,
      };
    }

    case 'COMMIT_CONFIG': {
      const targetConfig = sanitizeExperimentConfig(action.config ?? state.activeConfig);
      const changes = computeChangedParameterSummary(state.committedConfig, targetConfig);
      if (changes.length === 0) {
        return {
          ...state,
          activeConfig: targetConfig,
          selectedObjectId: ensureValidSelectedObjectId(targetConfig, state.selectedObjectId),
        };
      }
      const measurements = evaluateExperimentAtTime(targetConfig, state.simulationTimeSec);
      const maxTime = Math.max(0, measurements.totalDurationSec);
      const nextTime = action.resetPlayback
        ? 0
        : maxTime > 0
          ? Math.min(state.simulationTimeSec, maxTime)
          : 0;
      return {
        ...state,
        activeConfig: targetConfig,
        previousCommittedConfig: state.committedConfig,
        originalConfig: state.originalConfig.familyId === targetConfig.familyId ? state.originalConfig : targetConfig,
        committedConfig: targetConfig,
        changedParameterSummary: changes,
        experimentRevision: state.experimentRevision + 1,
        selectedObjectId: ensureValidSelectedObjectId(targetConfig, state.selectedObjectId),
        simulationTimeSec: nextTime,
        activeRequestId: null,
        tutorLoading: false,
      };
    }

    case 'SWITCH_FAMILY': {
      const nextConfig =
        action.familyId === 'comparative_free_fall'
          ? DEFAULT_FREE_FALL_CONFIG
          : action.familyId === 'inclined_plane' ? DEFAULT_RAMP_CONFIG : DEFAULT_PROJECTILE_CONFIG;
      const changes = computeChangedParameterSummary(state.committedConfig, nextConfig);
      if (changes.length === 0) {
        return state;
      }
      return {
        ...state,
        activeConfig: nextConfig,
        previousCommittedConfig: state.committedConfig,
        originalConfig: nextConfig,
        committedConfig: nextConfig,
        changedParameterSummary: changes,
        experimentRevision: state.experimentRevision + 1,
        selectedObjectId: getFirstObjectId(nextConfig),
        simulationTimeSec: 0,
        isPlaying: false,
        activeRequestId: null,
        tutorLoading: false,
      };
    }

    case 'SELECT_OBJECT': {
      return {
        ...state,
        selectedObjectId: ensureValidSelectedObjectId(state.activeConfig, action.objectId),
      };
    }

    case 'SET_SIMULATION_TIME': {
      const clamped = Math.max(0, Number.isFinite(action.timeSec) ? action.timeSec : 0);
      return {
        ...state,
        simulationTimeSec: clamped,
        isPlaying: action.stopPlaying ? false : state.isPlaying,
      };
    }

    case 'STEP_TIME': {
      const limit =
        Number.isFinite(action.maxDurationSec) && action.maxDurationSec > 0
          ? action.maxDurationSec
          : 60;
      const next = clampFinite(state.simulationTimeSec + action.deltaSec, 0, limit, 0);
      return {
        ...state,
        simulationTimeSec: next,
        isPlaying: false,
      };
    }

    case 'SET_PLAYING': {
      return {
        ...state,
        isPlaying: action.isPlaying,
      };
    }

    case 'RESTART_PLAYBACK': {
      return {
        ...state,
        simulationTimeSec: 0,
        isPlaying: Boolean(action.autoPlay),
      };
    }

    case 'PATCH_VISUALIZATION': {
      const nextRate =
        action.patch.playbackRate !== undefined
          ? clampFinite(action.patch.playbackRate, 0.1, 4, state.visualization.playbackRate)
          : state.visualization.playbackRate;
      return {
        ...state,
        visualization: {
          ...state.visualization,
          ...action.patch,
          playbackRate: nextRate,
        },
      };
    }

    case 'TUTOR_REQUEST_STARTED': {
      const nextFeed = [...state.feed];
      let nextHistory = state.history;
      if (action.userEntry && action.userEntry.text.trim().length > 0) {
        const cleanText = action.userEntry.text.trim();
        nextFeed.push({
          id: `user-${action.requestId}`,
          role: 'user',
          modality: action.userEntry.modality,
          trigger: action.userEntry.trigger,
          text: cleanText,
          baseRevision: state.experimentRevision,
          timestampIso: action.userEntry.timestampIso,
        });
        if (action.userEntry.modality === 'text') {
          nextHistory = appendBoundedHistory(state.history, [
            {
              role: 'user',
              text: cleanText,
              modality: 'text',
              experimentRevision: state.experimentRevision,
              timestampIso: action.userEntry.timestampIso,
            },
          ]);
        }
      }
      return {
        ...state,
        activeRequestId: action.requestId,
        tutorLoading: true,
        tutorError: null,
        feed: nextFeed,
        history: nextHistory,
      };
    }

    case 'TUTOR_RESPONSE_RECEIVED': {
      const { response, modality, trigger, timestampIso } = action;
      if (!shouldAcceptTutorResponse(response, state.experimentRevision, state.activeRequestId)) {
        return state;
      }

      const geminiAction = response.action;
      let nextActiveConfig = state.activeConfig;
      let nextCommittedConfig = state.committedConfig;
      let nextPrevConfig = state.previousCommittedConfig;
      let nextChangedSummary = state.changedParameterSummary;
      let nextRevision = state.experimentRevision;
      let nextSelectedObjectId = state.selectedObjectId;
      let nextTimeSec = state.simulationTimeSec;
      let nextIsPlaying = state.isPlaying;
      let nextVisualization = state.visualization;

      switch (geminiAction.type) {
        case 'CREATE_EXPERIMENT': {
          const applied = sanitizeExperimentConfig(
            response.authoritativeConfig ?? geminiAction.config,
          );
          nextPrevConfig = state.committedConfig;
          nextCommittedConfig = applied;
          nextActiveConfig = applied;
          nextChangedSummary = computeChangedParameterSummary(state.committedConfig, applied);
          nextRevision = state.experimentRevision + 1;
          nextSelectedObjectId = getFirstObjectId(applied);
          if (geminiAction.resetPlayback) {
            nextTimeSec = 0;
            nextIsPlaying = true;
          }
          break;
        }

        case 'UPDATE_EXPERIMENT': {
          const applied = sanitizeExperimentConfig(
            response.authoritativeConfig ?? geminiAction.config,
          );
          nextPrevConfig = state.committedConfig;
          nextCommittedConfig = applied;
          nextActiveConfig = applied;
          nextChangedSummary =
            geminiAction.changedFields.length > 0
              ? geminiAction.changedFields
              : computeChangedParameterSummary(state.committedConfig, applied);
          nextRevision = state.experimentRevision + 1;
          nextSelectedObjectId = ensureValidSelectedObjectId(applied, state.selectedObjectId);
          if (geminiAction.resetPlayback) {
            nextTimeSec = 0;
            nextIsPlaying = true;
          } else {
            const dur = Math.max(0, response.authoritativeMeasurements.totalDurationSec);
            if (dur > 0 && nextTimeSec > dur) {
              nextTimeSec = dur;
            }
          }
          break;
        }

        case 'SET_VISUALIZATION': {
          const patch = geminiAction.visualizationPatch;
          nextVisualization = {
            ...state.visualization,
            ...patch,
            playbackRate:
              patch.playbackRate !== undefined
                ? clampFinite(patch.playbackRate, 0.1, 4, state.visualization.playbackRate)
                : state.visualization.playbackRate,
          };
          break;
        }

        case 'SEEK_TIME': {
          const maxDur = Math.max(0, response.authoritativeMeasurements.totalDurationSec);
          nextTimeSec =
            maxDur > 0
              ? clampFinite(geminiAction.timeSec, 0, maxDur, 0)
              : Math.max(0, geminiAction.timeSec);
          nextIsPlaying = Boolean(geminiAction.autoPlay);
          break;
        }

        case 'EXPLAIN':
        case 'CLARIFY':
        case 'UNSUPPORTED_SIMULATION': {
          // Preserve current local simulation untouched; display grounded explanation / clarification / conceptual answer.
          break;
        }
      }

      const updatedFeed = [...state.feed];
      const historyAdditions: ConversationTurn[] = [];

      // If voice turn returned recognizedTranscript, update the placeholder user voice bubble and record history.
      if (modality === 'voice') {
        const transcriptText = response.recognizedTranscript?.trim() || 'Voice physics question';
        const userEntryIdx = updatedFeed.findIndex((e) => e.id === `user-${response.requestId}`);
        if (userEntryIdx >= 0) {
          const existing = updatedFeed[userEntryIdx];
          if (existing) {
            updatedFeed[userEntryIdx] = {
              ...existing,
              text: transcriptText,
              recognizedTranscript: response.recognizedTranscript,
            };
          }
        } else {
          updatedFeed.push({
            id: `user-${response.requestId}`,
            role: 'user',
            modality: 'voice',
            trigger,
            text: transcriptText,
            recognizedTranscript: response.recognizedTranscript,
            baseRevision: response.baseRevision,
            timestampIso,
          });
        }
        historyAdditions.push({
          role: 'user',
          text: transcriptText,
          modality: 'voice',
          experimentRevision: response.baseRevision,
          timestampIso,
        });
      }

      const explanationText =
        geminiAction.type === 'CLARIFY' &&
        geminiAction.clarifyingQuestion &&
        !response.explanation.includes(geminiAction.clarifyingQuestion)
          ? `${response.explanation}\n\n${geminiAction.clarifyingQuestion}`
          : response.explanation;

      const tutorEntry: TutorFeedEntry = {
        source: action.source,
        id: `tutor-${response.requestId}`,
        role: 'tutor',
        modality,
        trigger,
        text: explanationText,
        recognizedTranscript: response.recognizedTranscript,
        keyInsight: response.keyInsight,
        suggestedPrompts: response.suggestedPrompts,
        action: geminiAction,
        simulationCoverage: response.simulationCoverage,
        baseRevision: nextRevision,
        timestampIso,
        speechAudio: response.speechAudio,
        tokenUsage: response.tokenUsage,
      };
      updatedFeed.push(tutorEntry);

      historyAdditions.push({
        role: 'tutor',
        text: explanationText,
        modality: 'text',
        experimentRevision: nextRevision,
        timestampIso,
      });

      return {
        ...state,
        activeConfig: nextActiveConfig,
        originalConfig: state.originalConfig.familyId === nextCommittedConfig.familyId ? state.originalConfig : nextCommittedConfig,
        committedConfig: nextCommittedConfig,
        previousCommittedConfig: nextPrevConfig,
        changedParameterSummary: nextChangedSummary,
        experimentRevision: nextRevision,
        selectedObjectId: nextSelectedObjectId,
        simulationTimeSec: nextTimeSec,
        isPlaying: nextIsPlaying,
        visualization: nextVisualization,
        activeRequestId: null,
        tutorLoading: false,
        tutorError: null,
        feed: updatedFeed.slice(-30),
        history: appendBoundedHistory(state.history, historyAdditions),
      };
    }

    case 'TUTOR_REQUEST_FAILED': {
      if (state.activeRequestId !== null && action.requestId !== state.activeRequestId) {
        return state;
      }
      return {
        ...state,
        activeRequestId: null,
        tutorLoading: false,
        tutorError: action.error,
      };
    }

    case 'TUTOR_REQUEST_ABORTED': {
      if (state.activeRequestId !== action.requestId) {
        return state;
      }
      return {
        ...state,
        activeRequestId: null,
        tutorLoading: false,
      };
    }

    case 'CLEAR_TUTOR_ERROR': {
      return {
        ...state,
        tutorError: null,
      };
    }

    case 'CACHE_ENTRY_SPEECH': {
      return {
        ...state,
        feed: state.feed.map((entry) =>
          entry.id === action.entryId
            ? { ...entry, speechAudio: action.speechAudio }
            : entry,
        ),
      };
    }
  }
}
