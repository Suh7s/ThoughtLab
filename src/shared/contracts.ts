/**
 * ThoughtLab — Authoritative Shared Scientific & API Contracts
 *
 * Units: Strict SI internally (m, s, kg, m/s, m/s^2, N, J).
 * User-facing angles in ExperimentConfig are expressed in degrees (deg) and
 * explicitly converted to radians (rad) inside physics solvers.
 *
 * Coordinate Convention:
 * Right-handed 2D Cartesian world frame:
 *   +x : horizontal right (meters)
 *   +y : vertical up (meters)
 *   y = 0 : reference ground plane
 */

export const COORDINATE_CONVENTION = {
  frame: 'cartesian_2d_right_handed',
  xAxisDirection: 'right_positive_m',
  yAxisDirection: 'up_positive_m',
  groundPlaneY: 0,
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

/** Monotonic client/session revision incremented on each committed experiment change. */
export type ExperimentRevision = number;

/** Unique client-generated or server-assigned request correlation ID. */
export type RequestId = string;

/** Priority tier identifiers matching PROJECT_SPEC.md. */
export type PriorityTier = 'P0' | 'P1' | 'P2';

/** All recognized classical-mechanics experiment identifiers across tiers. */
export type ExperimentFamilyId =
  | 'projectile_motion'
  | 'comparative_free_fall'
  | 'inclined_plane'
  | 'collision_1d'
  | 'spring_mass_1d';

/** Implementation readiness state of an experiment family. */
export type ImplementationStatus = 'implemented' | 'scaffolded' | 'planned';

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

/** Supported experiment capability descriptor exposed by engine and /api/capabilities. */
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

/** Explicit physical assumption or idealization active in an experiment. */
export interface PhysicalAssumption {
  readonly id: string;
  readonly label: string;
  readonly mathematicalForm?: string;
  readonly description: string;
  readonly isIdealization: boolean;
}

/** 2D Cartesian vector in SI world units. */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export type VectorCategory =
  | 'velocity'
  | 'acceleration'
  | 'net_force'
  | 'gravity_force'
  | 'drag_force'
  | 'normal_force'
  | 'friction_force'
  | 'spring_force';

/** Physical vector attached to a simulated object at time t. */
export interface PhysicalVector {
  readonly id: string;
  readonly objectId: string;
  readonly category: VectorCategory;
  readonly symbol: string;
  readonly label: string;
  readonly unit: 'm/s' | 'm/s^2' | 'N';
  /** Anchor point in world coordinates (meters). */
  readonly origin: Vec2;
  /** Vector components in world coordinates (SI units). */
  readonly components: Vec2;
  /** Precomputed Euclidean magnitude hypot(x, y) in SI units. */
  readonly magnitude: number;
  /** Angle in degrees from +x axis [-180, 180]. */
  readonly angleDeg: number;
}

/** Instantaneous kinematic & energetic state of one body at simulationTimeSec. */
export interface ObjectState {
  readonly objectId: string;
  readonly label: string;
  readonly massKg: number;
  readonly radiusM: number;
  readonly colorToken: 'primary' | 'secondary';
  readonly positionM: Vec2;
  readonly velocityMpS: Vec2;
  readonly speedMpS: number;
  readonly accelerationMpS2: Vec2;
  readonly netForceN: Vec2;
  readonly kineticEnergyJ: number;
  readonly potentialEnergyJ: number;
  readonly mechanicalEnergyJ: number;
  readonly isGrounded: boolean;
}

export interface ProjectileMotionParams {
  readonly launchSpeedMpS: number;
  readonly launchAngleDeg: number;
  readonly initialHeightM: number;
  readonly massKg: number;
  readonly gravityMpS2: number;
}

export type DragRegime = 'vacuum' | 'quadratic_air_drag';

export interface ComparativeFreeFallParams {
  readonly initialHeightM: number;
  readonly gravityMpS2: number;
  readonly dragRegime: DragRegime;
  readonly airDensityKgM3: number;
  readonly objectAMassKg: number;
  readonly objectARadiusM: number;
  readonly objectADragCoeff: number;
  readonly objectAInitialVyMpS: number;
  readonly objectBMassKg: number;
  readonly objectBRadiusM: number;
  readonly objectBDragCoeff: number;
  readonly objectBInitialVyMpS: number;
}

export interface InclinedPlaneParams {
  readonly inclineAngleDeg: number;
  readonly rampLengthM: number;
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

/** Symbolic + numeric governing equation surfaced in workspace. */
export interface GoverningEquation {
  readonly id: string;
  readonly title: string;
  readonly latex: string;
  readonly plainText: string;
  readonly substitutedText?: string;
}

/** Scalar metric highlighted in the telemetry readout and shared with Gemini. */
export interface ScalarMeasurement {
  readonly key: string;
  readonly label: string;
  readonly symbol: string;
  readonly value: number;
  readonly unit: string;
  readonly objectId?: string;
}

/** Authoritative summary computed deterministically by shared physics engine. */
export interface SimulationMeasurements {
  readonly familyId: ExperimentConfig['familyId'];
  readonly totalDurationSec: number;
  readonly sampleTimeSec: number;
  readonly objects: readonly ObjectState[];
  readonly vectors: readonly PhysicalVector[];
  readonly keyMetrics: readonly ScalarMeasurement[];
  readonly equations: readonly GoverningEquation[];
  readonly assumptions: readonly PhysicalAssumption[];
  readonly worldBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
  };
}

/** Optional UI visualization directives controllable by learner or Gemini. */
export interface VisualizationPreferences {
  readonly showVelocityVectors: boolean;
  readonly showAccelerationVectors: boolean;
  readonly showForceVectors: boolean;
  readonly showVectorComponents: boolean;
  readonly showTrajectoryTrail: boolean;
  readonly showComparisonGhost: boolean;
  readonly playbackRate: number;
}

/**
 * Strictly allowlisted structured actions Gemini may propose.
 * Never allows code execution or unvalidated parameter keys.
 */
export type ValidatedGeminiAction =
  | {
      readonly type: 'configure_experiment';
      readonly config: ExperimentConfig;
      readonly resetPlayback: boolean;
    }
  | {
      readonly type: 'update_parameters';
      readonly familyId: ExperimentConfig['familyId'];
      readonly patchedConfig: ExperimentConfig;
      readonly changedKeys: readonly string[];
      readonly resetPlayback: boolean;
    }
  | {
      readonly type: 'update_visualization';
      readonly preferencesPatch: Partial<VisualizationPreferences>;
    }
  | {
      readonly type: 'explain_only';
      readonly isUnsupportedSimulationTopic: boolean;
      readonly unsupportedReason?: string;
    };

export type TutorTriggerKind =
  | 'user_question'
  | 'parameter_change'
  | 'prediction_check';

export interface ConversationTurn {
  readonly role: 'user' | 'tutor';
  readonly text: string;
  readonly modality: 'text' | 'voice';
  readonly experimentRevision: ExperimentRevision;
  readonly timestampIso: string;
}

/** Compact scientific context sent to backend (never contains full trajectory arrays). */
export interface TutorScientificContext {
  readonly experimentRevision: ExperimentRevision;
  readonly currentConfig: ExperimentConfig;
  readonly previousCommittedConfig?: ExperimentConfig;
  readonly selectedObjectId?: string;
  readonly simulationTimeSec: number;
  readonly clientMeasurements?: SimulationMeasurements;
  readonly visualization: VisualizationPreferences;
}

/** Text tutor request payload (/api/tutor/turn). */
export interface TextTutorRequest {
  readonly requestId: RequestId;
  readonly trigger: TutorTriggerKind;
  readonly message: string;
  readonly context: TutorScientificContext;
  readonly history: readonly ConversationTurn[];
  readonly wantSpeech?: boolean;
}

/** Allowed push-to-talk audio MIME types. */
export type SupportedAudioMimeType =
  | 'audio/webm'
  | 'audio/mp4'
  | 'audio/ogg'
  | 'audio/wav';

/** Audio tutor request payload (/api/tutor/voice). */
export interface AudioTutorRequest {
  readonly requestId: RequestId;
  readonly trigger: 'user_question';
  readonly audioBase64: string;
  readonly mimeType: SupportedAudioMimeType;
  readonly durationMs?: number;
  readonly context: TutorScientificContext;
  readonly history: readonly ConversationTurn[];
  readonly wantSpeech?: boolean;
}

/** Grounded tutor response returned to client. */
export interface TutorResponse {
  readonly requestId: RequestId;
  /** Revision this response corresponds to; client drops stale revisions. */
  readonly baseRevision: ExperimentRevision;
  /** Recognized user speech when input came from /api/tutor/voice. */
  readonly recognizedTranscript?: string;
  /** Concise grounded written explanation. */
  readonly explanation: string;
  /** Optional short intuition takeaway or physical insight highlight. */
  readonly keyInsight?: string;
  /** Suggested next experiments or curiosity prompts. */
  readonly suggestedPrompts: readonly string[];
  /** Validated action applied/proposed by tutor. */
  readonly action: ValidatedGeminiAction;
  /** Server-validated and recomputed authoritative measurements for resulting config. */
  readonly authoritativeConfig: ExperimentConfig;
  readonly authoritativeMeasurements: SimulationMeasurements;
  /** Transparency metadata when user asks about physics outside simulated models. */
  readonly simulationCoverage: 'simulated' | 'conceptual_only';
  /** Token telemetry from @google/genai usageMetadata when available. */
  readonly tokenUsage?: {
    readonly promptTokens?: number;
    readonly candidateTokens?: number;
    readonly totalTokens?: number;
    readonly model: string;
  };
}

/** Optional standalone speech synthesis request (/api/tutor/speech). */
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

/** Contract implemented by deterministic physics solvers in src/shared/physics/. */
export interface PhysicsSolver<TConfig extends ExperimentConfig = ExperimentConfig> {
  readonly familyId: TConfig['familyId'];
  readonly capability: ExperimentCapability;
  computeMeasurements(config: TConfig, sampleTimeSec: number): SimulationMeasurements;
}
