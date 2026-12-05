/**
 * ThoughtLab — Frozen Shared Scientific & API Contracts (P0/P1)
 *
 * ONLY the coordinator may modify this file (`src/shared/contracts.ts`) and `src/shared/index.ts`.
 *
 * Units: Strict SI internally:
 *   - Position / height / range: meters (m)
 *   - Time: seconds (s)
 *   - Mass: kilograms (kg)
 *   - Velocity / speed: meters per second (m/s)
 *   - Acceleration / gravity magnitude g: meters per second squared (m/s^2, g > 0)
 *   - Force / weight: newtons (N)
 *   - Energy (kinetic K, gravitational potential U, mechanical E): joules (J)
 *   - User-facing angles in config: degrees (deg), converted to radians (rad) in math.
 *
 * Coordinate Convention:
 *   Right-handed 2D Cartesian inertial frame:
 *     +x : horizontal right (m)
 *     +y : vertical up (m)
 *     groundHeightM : explicit horizontal ground plane y = groundHeightM (default 0 m)
 *     Potential energy reference: U = m * g * (y - groundHeightM), so U(groundHeightM) = 0 J.
 */

export const COORDINATE_CONVENTION = {
  frame: 'cartesian_2d_right_handed',
  xAxisDirection: 'right_positive_m',
  yAxisDirection: 'up_positive_m',
  defaultGroundPlaneY: 0,
  potentialEnergyZeroReference: 'groundHeightM',
  unitSystem: 'SI',
  angleConfigUnit: 'deg',
  angleMathUnit: 'rad',
} as const;

export const PHYSICAL_CONSTANTS = {
  EARTH_GRAVITY_M_S2: 9.81,
  MOON_GRAVITY_M_S2: 1.62,
  MARS_GRAVITY_M_S2: 3.72,
  JUPITER_GRAVITY_M_S2: 24.79,
  STANDARD_AIR_DENSITY_KG_M3: 1.225,
} as const;

/** Monotonic client revision incremented on each committed experiment change. */
export type ExperimentRevision = number;

/** Unique correlation identifier per tutor/speech request. */
export type RequestId = string;

export type PriorityTier = 'P0' | 'P1' | 'P2';

export type ExperimentFamilyId =
  | 'projectile_motion'
  | 'comparative_free_fall'
  | 'inclined_plane';

export type ImplementationStatus = 'implemented' | 'scaffolded' | 'planned';

export type ObjectColorToken = 'primary' | 'secondary' | 'tertiary' | 'quaternary';

export interface ParameterDescriptor {
  readonly key: string;
  readonly label: string;
  readonly symbol: string;
  readonly unit: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly defaultValue: number;
  readonly description: string;
}

export interface ExperimentCapability {
  readonly id: ExperimentFamilyId;
  readonly title: string;
  readonly tier: PriorityTier;
  readonly status: ImplementationStatus;
  readonly summary: string;
  readonly supportedPhenomena: readonly string[];
  readonly modelLimitations: readonly string[];
  readonly parameters: readonly ParameterDescriptor[];
}

export interface PhysicalAssumption {
  readonly id: string;
  readonly label: string;
  readonly mathematicalForm?: string;
  readonly description: string;
  readonly isIdealization: boolean;
}

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export type VectorCategory =
  | 'velocity'
  | 'velocity_component_x'
  | 'velocity_component_y'
  | 'acceleration'
  | 'net_force'
  | 'gravity_force'
  | 'drag_force'
  | 'normal_force'
  | 'friction_force';

/** Authoritative physical vector in SI units. UI applies distinct per-unit visual scales. */
export interface PhysicalVector {
  readonly id: string;
  readonly objectId: string;
  readonly category: VectorCategory;
  readonly symbol: string;
  readonly label: string;
  readonly unit: 'm/s' | 'm/s^2' | 'N';
  /** World-space anchor point (meters). */
  readonly origin: Vec2;
  /** World-space vector components in SI units. */
  readonly components: Vec2;
  /** Authoritative Euclidean magnitude hypot(x, y) in SI units. */
  readonly magnitude: number;
  /** Direction in degrees counterclockwise from +x in [-180, 180]. */
  readonly angleDeg: number;
}

/**
 * Distinguishes active pre-impact flight dynamics from post-landing stopped display.
 * - `pre_impact`: t < impactTimeSec (governed by active equations of motion)
 * - `impact_instant`: |t - impactTimeSec| <= epsilon (instant just prior to ground contact)
 * - `landed_stopped`: t > impactTimeSec (clamped at y = groundHeightM, visualization at rest;
 *   pre-impact impactVelocityMpS / impactSpeedMpS remain available on ObjectFlightSummary)
 */
export type MotionPhase = 'pre_impact' | 'impact_instant' | 'landed_stopped';

export interface ObjectState {
  readonly objectId: string;
  readonly label: string;
  readonly colorToken: ObjectColorToken;
  readonly massKg: number;
  readonly radiusM: number;
  readonly motionPhase: MotionPhase;
  /** Time clamped to [0, impactTimeSec] used to evaluate dynamics up to landing. */
  readonly effectiveTimeSec: number;
  readonly positionM: Vec2;
  readonly velocityMpS: Vec2;
  readonly speedMpS: number;
  readonly accelerationMpS2: Vec2;
  /** Gravitational weight vector (0, -m*g) in N. */
  readonly weightForceN: Vec2;
  /** Drag force vector in N ((0, 0) in ideal vacuum). */
  readonly dragForceN: Vec2;
  /** Authoritative net force vector in N during active motion; (0, 0) once stopped on ground. */
  readonly netForceN: Vec2;
  /** K = 0.5 * m * speed^2 (J). */
  readonly kineticEnergyJ: number;
  /** U = m * g * (y - groundHeightM) referenced to groundHeightM (J). */
  readonly potentialEnergyJ: number;
  /** E = K + U (J). */
  readonly mechanicalEnergyJ: number;
}

/** Per-object whole-trajectory analytical/numerical summary metrics. */
export interface ObjectFlightSummary {
  readonly objectId: string;
  readonly label: string;
  readonly massKg: number;
  readonly initialPositionM: Vec2;
  readonly initialVelocityMpS: Vec2;
  readonly launchSpeedMpS: number;
  readonly launchAngleDeg: number;
  readonly weightMagnitudeN: number;
  readonly impactTimeSec: number;
  readonly apexTimeSec: number;
  /** Maximum world y coordinate reached (m). */
  readonly maxHeightM: number;
  /** Maximum height above groundHeightM: maxHeightM - groundHeightM (m). */
  readonly maxElevationAboveGroundM: number;
  /** Horizontal displacement x(impactTimeSec) - x0 (m). */
  readonly horizontalRangeM: number;
  readonly impactPositionM: Vec2;
  /** Pre-impact velocity immediately before ground contact (m/s). */
  readonly impactVelocityMpS: Vec2;
  readonly impactSpeedMpS: number;
  readonly initialMechanicalEnergyJ: number;
  readonly impactMechanicalEnergyJ: number;
}

export type DragRegime = 'vacuum' | 'quadratic_air_drag';

export interface ProjectileBodyConfig {
  readonly id: string;
  readonly label: string;
  readonly colorToken: ObjectColorToken;
  readonly massKg: number;
  readonly x0M: number;
  readonly y0M: number;
  /** Primary polar specification: launch speed >= 0 (m/s) and angle in [-90, 90] deg. */
  readonly launchSpeedMpS: number;
  readonly launchAngleDeg: number;
  /** Optional velocity input mode; when 'components', vx0MpS and vy0MpS take precedence. */
  readonly velocityMode?: 'polar' | 'components';
  readonly vx0MpS?: number;
  readonly vy0MpS?: number;
  readonly radiusM?: number;
  readonly dragCoeff?: number;
}

export interface ProjectileMotionParams {
  readonly gravityMpS2: number;
  readonly groundHeightM: number;
  readonly dragRegime: DragRegime;
  readonly airDensityKgM3: number;
  /** 1 to 4 independent projectiles (1 for classic launch, 2+ for side-by-side comparison). */
  readonly objects: readonly ProjectileBodyConfig[];
}

export interface FreeFallBodyConfig {
  readonly id: string;
  readonly label: string;
  readonly colorToken: ObjectColorToken;
  readonly massKg: number;
  readonly x0M: number;
  readonly y0M: number;
  readonly vx0MpS?: number;
  readonly vy0MpS: number;
  readonly radiusM: number;
  readonly dragCoeff: number;
}

export interface ComparativeFreeFallParams {
  readonly gravityMpS2: number;
  readonly groundHeightM: number;
  readonly dragRegime: DragRegime;
  readonly airDensityKgM3: number;
  /** 2 to 4 independent bodies for comparative free-fall experiments. */
  readonly objects: readonly FreeFallBodyConfig[];
}

export interface InclinedPlaneParams {
  readonly inclineAngleDeg: number;
  readonly rampLengthM: number;
  readonly groundHeightM: number;
  readonly massKg: number;
  readonly staticFrictionCoeff: number;
  readonly kineticFrictionCoeff: number;
  readonly initialSpeedAlongRampMpS: number;
  readonly gravityMpS2: number;
}

export type ExperimentConfig =
  | {
      readonly familyId: 'projectile_motion';
      readonly title: string;
      readonly params: ProjectileMotionParams;
    }
  | {
      readonly familyId: 'comparative_free_fall';
      readonly title: string;
      readonly params: ComparativeFreeFallParams;
    }
  | {
      readonly familyId: 'inclined_plane';
      readonly title: string;
      readonly params: InclinedPlaneParams;
    };

export interface GoverningEquation {
  readonly id: string;
  readonly title: string;
  readonly latex: string;
  readonly plainText: string;
  readonly substitutedText?: string;
}

export interface ScalarMeasurement {
  readonly key: string;
  readonly label: string;
  readonly symbol: string;
  readonly value: number;
  readonly unit: string;
  readonly objectId?: string;
}

export interface WorldBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly groundHeightM: number;
}

/** Authoritative state & summary computed deterministically at sampleTimeSec. */
export interface SimulationMeasurements {
  readonly familyId: ExperimentConfig['familyId'];
  readonly totalDurationSec: number;
  readonly sampleTimeSec: number;
  readonly gravityMpS2: number;
  readonly groundHeightM: number;
  readonly dragRegime: DragRegime;
  readonly objects: readonly ObjectState[];
  readonly objectSummaries: readonly ObjectFlightSummary[];
  readonly vectors: readonly PhysicalVector[];
  readonly keyMetrics: readonly ScalarMeasurement[];
  readonly equations: readonly GoverningEquation[];
  readonly assumptions: readonly PhysicalAssumption[];
  readonly worldBounds: WorldBounds;
}

/** Sampled time-series point for trails and scientific plots (computed by @physics). */
export interface TrajectorySamplePoint {
  readonly timeSec: number;
  readonly objects: readonly ObjectState[];
}

export interface ExperimentTrajectoryData {
  readonly config: ExperimentConfig;
  readonly totalDurationSec: number;
  readonly objectSummaries: readonly ObjectFlightSummary[];
  readonly worldBounds: WorldBounds;
  readonly samples: readonly TrajectorySamplePoint[];
}

export type GraphKind =
  | 'height_vs_time'
  | 'vertical_velocity_vs_time'
  | 'speed_vs_time'
  | 'energy_vs_time';

export interface VisualizationPreferences {
  readonly showVelocityVectors: boolean;
  readonly showAccelerationVectors: boolean;
  readonly showForceVectors: boolean;
  readonly showVectorComponents: boolean;
  readonly showTrajectoryTrail: boolean;
  readonly showGrid: boolean;
  readonly playbackRate: number;
  readonly activeGraph: GraphKind;
}

/**
 * Allowlisted discriminated action union produced/validated by @intelligence.
 * Never permits arbitrary code, formulas, or unvalidated parameters.
 */
export type ValidatedGeminiAction =
  | {
      readonly type: 'CREATE_EXPERIMENT';
      readonly config: ExperimentConfig;
      readonly resetPlayback: boolean;
    }
  | {
      readonly type: 'UPDATE_EXPERIMENT';
      readonly config: ExperimentConfig;
      readonly changedFields: readonly string[];
      readonly resetPlayback: boolean;
    }
  | {
      readonly type: 'EXPLAIN';
    }
  | {
      readonly type: 'SET_VISUALIZATION';
      readonly visualizationPatch: Partial<VisualizationPreferences>;
    }
  | {
      readonly type: 'SEEK_TIME';
      readonly timeSec: number;
      readonly autoPlay?: boolean;
    }
  | {
      readonly type: 'CLARIFY';
      readonly clarifyingQuestion: string;
    }
  | {
      readonly type: 'UNSUPPORTED_SIMULATION';
      readonly requestedTopic: string;
      readonly reason: string;
      readonly closestSupportedFamilyId?: ExperimentFamilyId;
    };

export type TutorTriggerKind =
  | 'user_question'
  | 'parameter_change'
  | 'followup_question';

export interface ConversationTurn {
  readonly role: 'user' | 'tutor';
  readonly text: string;
  readonly modality: 'text' | 'voice';
  readonly experimentRevision: ExperimentRevision;
  readonly timestampIso: string;
}

/** Compact scientific state sent to server (never includes full trajectory sample arrays). */
export interface TutorScientificContext {
  readonly experimentRevision: ExperimentRevision;
  readonly currentConfig: ExperimentConfig;
  readonly previousCommittedConfig?: ExperimentConfig;
  readonly changedParameterSummary?: readonly string[];
  readonly selectedObjectId?: string;
  readonly simulationTimeSec: number;
  readonly visualization: VisualizationPreferences;
}

export interface TextTutorRequest {
  readonly requestId: RequestId;
  readonly trigger: TutorTriggerKind;
  readonly message: string;
  readonly context: TutorScientificContext;
  readonly history: readonly ConversationTurn[];
  readonly wantSpeech?: boolean;
}

export type SupportedAudioMimeType =
  | 'audio/webm'
  | 'audio/mp4'
  | 'audio/ogg'
  | 'audio/wav';

export interface AudioTutorRequest {
  readonly requestId: RequestId;
  readonly trigger: 'user_question' | 'followup_question';
  readonly audioBase64: string;
  readonly mimeType: SupportedAudioMimeType;
  readonly durationMs?: number;
  readonly context: TutorScientificContext;
  readonly history: readonly ConversationTurn[];
  readonly wantSpeech?: boolean;
}

export interface TutorResponse {
  readonly requestId: RequestId;
  /** Revision this response is anchored to; client drops outdated revisions. */
  readonly baseRevision: ExperimentRevision;
  /** Recognized user speech when input came via /api/tutor/voice. */
  readonly recognizedTranscript?: string;
  /** Grounded scientific explanation using authoritative SI measurements. */
  readonly explanation: string;
  /** Short physical intuition takeaway. */
  readonly keyInsight?: string;
  /** Follow-up curiosity questions or parameter experiments to try next. */
  readonly suggestedPrompts: readonly string[];
  /** Validated structured action. */
  readonly action: ValidatedGeminiAction;
  /** Server-validated resulting config and authoritative recomputed measurements. */
  readonly authoritativeConfig: ExperimentConfig;
  readonly authoritativeMeasurements: SimulationMeasurements;
  /** Explicitly distinguishes simulated physics from theoretical-only explanations. */
  readonly simulationCoverage: 'simulated' | 'conceptual_only';
  /** Optional inline synthesized speech payload when requested and supported. */
  readonly speechAudio?: {
    readonly audioBase64: string;
    readonly mimeType: string;
  };
  /** Token usage telemetry from @google/genai usageMetadata when available. */
  readonly tokenUsage?: {
    readonly promptTokens?: number;
    readonly candidateTokens?: number;
    readonly totalTokens?: number;
    readonly model: string;
  };
}

export interface SpeechSynthesisRequest {
  readonly requestId: RequestId;
  readonly text: string;
}

export interface SpeechSynthesisResponse {
  readonly requestId: RequestId;
  readonly available: boolean;
  readonly audioBase64?: string;
  readonly mimeType?: string;
  readonly fallbackToBrowserSpeech: boolean;
}

export interface CapabilitiesResponse {
  readonly service: 'thoughtlab';
  readonly version: string;
  readonly coordinateConvention: typeof COORDINATE_CONVENTION;
  readonly geminiConfigured: boolean;
  readonly configuredModel: string;
  readonly speechSynthesisMode: 'gemini_or_browser' | 'browser_only';
  readonly experiments: readonly ExperimentCapability[];
}

export interface ApiErrorEnvelope {
  readonly error: {
    readonly code:
      | 'VALIDATION_ERROR'
      | 'RATE_LIMITED'
      | 'CONCURRENCY_LIMIT'
      | 'AI_UNCONFIGURED'
      | 'UPSTREAM_AI_ERROR'
      | 'PAYLOAD_TOO_LARGE'
      | 'NOT_FOUND'
      | 'INTERNAL_ERROR';
    readonly message: string;
    readonly requestId?: string;
  };
}
