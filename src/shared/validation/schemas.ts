import { z } from 'zod';
import type {
  AudioTutorRequest,
  ExperimentConfig,
  SpeechSynthesisRequest,
  TextTutorRequest,
} from '../contracts.js';

/** Strict finite number helper rejecting NaN, Infinity, and -Infinity. */
const finiteNumber = (min: number, max: number) =>
  z
    .number({ invalid_type_error: 'Must be a finite number' })
    .finite({ message: 'Must be finite' })
    .min(min)
    .max(max);

export const ProjectileMotionParamsSchema = z
  .object({
    launchSpeedMpS: finiteNumber(0, 250),
    launchAngleDeg: finiteNumber(-90, 90),
    initialHeightM: finiteNumber(0, 1000),
    massKg: finiteNumber(0.01, 5000),
    gravityMpS2: finiteNumber(0.1, 100),
  })
  .strict();

export const ComparativeFreeFallParamsSchema = z
  .object({
    initialHeightM: finiteNumber(0.5, 1000),
    gravityMpS2: finiteNumber(0.1, 100),
    dragRegime: z.enum(['vacuum', 'quadratic_air_drag']),
    airDensityKgM3: finiteNumber(0, 20),
    objectAMassKg: finiteNumber(0.001, 5000),
    objectARadiusM: finiteNumber(0.005, 5),
    objectADragCoeff: finiteNumber(0.05, 2.5),
    objectAInitialVyMpS: finiteNumber(-100, 100),
    objectBMassKg: finiteNumber(0.001, 5000),
    objectBRadiusM: finiteNumber(0.005, 5),
    objectBDragCoeff: finiteNumber(0.05, 2.5),
    objectBInitialVyMpS: finiteNumber(-100, 100),
  })
  .strict();

export const InclinedPlaneParamsSchema = z
  .object({
    inclineAngleDeg: finiteNumber(0, 85),
    rampLengthM: finiteNumber(0.5, 200),
    massKg: finiteNumber(0.01, 5000),
    staticFrictionCoeff: finiteNumber(0, 2),
    kineticFrictionCoeff: finiteNumber(0, 2),
    initialSpeedAlongRampMpS: finiteNumber(-50, 50),
    gravityMpS2: finiteNumber(0.1, 100),
  })
  .strict()
  .refine((p) => p.kineticFrictionCoeff <= p.staticFrictionCoeff, {
    message: 'Kinetic friction coefficient cannot exceed static friction coefficient',
    path: ['kineticFrictionCoeff'],
  });

export const ExperimentConfigSchema: z.ZodType<ExperimentConfig> = z.discriminatedUnion(
  'familyId',
  [
    z
      .object({
        familyId: z.literal('projectile_motion'),
        title: z.string().trim().min(1).max(120),
        params: ProjectileMotionParamsSchema,
      })
      .strict(),
    z
      .object({
        familyId: z.literal('comparative_free_fall'),
        title: z.string().trim().min(1).max(120),
        params: ComparativeFreeFallParamsSchema,
      })
      .strict(),
    z
      .object({
        familyId: z.literal('inclined_plane'),
        title: z.string().trim().min(1).max(120),
        params: InclinedPlaneParamsSchema,
      })
      .strict(),
  ],
);

export const VisualizationPreferencesSchema = z
  .object({
    showVelocityVectors: z.boolean(),
    showAccelerationVectors: z.boolean(),
    showForceVectors: z.boolean(),
    showVectorComponents: z.boolean(),
    showTrajectoryTrail: z.boolean(),
    showComparisonGhost: z.boolean(),
    playbackRate: finiteNumber(0.1, 4),
  })
  .strict();

export const ConversationTurnSchema = z
  .object({
    role: z.enum(['user', 'tutor']),
    text: z.string().trim().min(1).max(2000),
    modality: z.enum(['text', 'voice']),
    experimentRevision: z.number().int().min(0).max(1_000_000),
    timestampIso: z.string().max(64),
  })
  .strict();

export const TutorScientificContextSchema = z
  .object({
    experimentRevision: z.number().int().min(0).max(1_000_000),
    currentConfig: ExperimentConfigSchema,
    previousCommittedConfig: ExperimentConfigSchema.optional(),
    selectedObjectId: z.string().max(64).optional(),
    simulationTimeSec: finiteNumber(0, 3600),
    visualization: VisualizationPreferencesSchema,
  })
  .passthrough();

export const RequestIdSchema = z
  .string()
  .trim()
  .min(4)
  .max(80)
  .regex(/^[A-Za-z0-9._:-]+$/, 'Invalid requestId characters');

export const TextTutorRequestSchema: z.ZodType<TextTutorRequest> = z
  .object({
    requestId: RequestIdSchema,
    trigger: z.enum(['user_question', 'parameter_change', 'prediction_check']),
    message: z.string().trim().min(1).max(1500),
    context: TutorScientificContextSchema,
    history: z.array(ConversationTurnSchema).max(12),
    wantSpeech: z.boolean().optional(),
  })
  .strict() as z.ZodType<TextTutorRequest>;

export const SupportedAudioMimeSchema = z.enum([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
]);

/** Max ~3.5MB base64 string (~2.6MB raw audio clip) for push-to-talk safety. */
export const AudioTutorRequestSchema: z.ZodType<AudioTutorRequest> = z
  .object({
    requestId: RequestIdSchema,
    trigger: z.literal('user_question'),
    audioBase64: z
      .string()
      .min(16)
      .max(3_600_000)
      .regex(/^[A-Za-z0-9+/=\s]+$/, 'Invalid base64 audio payload'),
    mimeType: SupportedAudioMimeSchema,
    durationMs: finiteNumber(100, 30_000).optional(),
    context: TutorScientificContextSchema,
    history: z.array(ConversationTurnSchema).max(12),
    wantSpeech: z.boolean().optional(),
  })
  .strict() as z.ZodType<AudioTutorRequest>;

export const SpeechSynthesisRequestSchema: z.ZodType<SpeechSynthesisRequest> = z
  .object({
    requestId: RequestIdSchema,
    text: z.string().trim().min(1).max(1200),
  })
  .strict();
